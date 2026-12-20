/*
  Monitor de ruido por LTE · LilyGO T-SIM7670G-S3 + micrófono INMP441

  Graba el INMP441 a 16 kHz, comprime cada bloque de 2 s con IMA ADPCM
  (4 bits por muestra, 16 KB por bloque), lo cifra con AES-128-GCM y lo
  publica por MQTT. El PC (pc/analizador.py) se suscribe al mismo tópico,
  descifra, calcula dB(A) y lo compara con el DS 38. La placa no pondera ni
  compara nada: manda el audio y un nivel sin ponderar para contrastar.

  Por qué MQTT: ni la placa (red celular con CGNAT) ni el PC (detrás del
  router) son alcanzables desde afuera, así que los dos se conectan hacia un
  broker público.

  Cableado (INMP441 → placa)
    VDD -> 3V3   GND -> GND   SCK -> GPIO38   WS -> GPIO39   SD -> GPIO40
    L/R -> GND   (canal izquierdo; suelto, el canal queda indefinido)

  Cableado (SGP41 → placa), opcional: índices de VOC y NOx de Sensirion
    VIN -> 3V3   GND -> GND   SDA -> GPIO2   SCL -> GPIO1   (como en Prognos)

  Transporte: LTE. Si secrets.h define WIFI_SSID va por WiFi y el módem no se
  enciende (sirve para probar sin SIM).
*/

#include <ESP_I2S.h>
#include <NOxGasIndexAlgorithm.h>
#include <SensirionI2CSgp41.h>
#include <VOCGasIndexAlgorithm.h>
#include <Wire.h>
#include <driver/gpio.h>
#include <esp_random.h>
#include <mbedtls/base64.h>
#include <mbedtls/gcm.h>

#include "utilities.h"   // pines de la placa y TINY_GSM_MODEM_SIM7670G
#include "secrets.h"     // APN, broker, tópico y clave. Copiar de secrets.example.h
#include "adpcm.h"

#ifdef WIFI_SSID
#include <WiFi.h>
#ifndef WIFI_PASS
#define WIFI_PASS ""
#endif
#if defined(WIFI_SSID_2) && !defined(WIFI_PASS_2)
#define WIFI_PASS_2 ""
#endif
#else
#include <TinyGsmClient.h>   // fork github.com/lewisxhe/TinyGSM, ver README
#endif
#include <PubSubClient.h>

#ifndef APN_USER
#define APN_USER ""
#endif
#ifndef APN_PASS
#define APN_PASS ""
#endif

// ── Audio ───────────────────────────────────────────────────────────────────
constexpr uint8_t MIC_SCK = 38;
constexpr uint8_t MIC_WS = 39;
constexpr uint8_t MIC_SD = 40;
constexpr uint32_t MIC_HZ = 16000;
constexpr uint32_t BLOQUE_MS = 2000;
constexpr uint32_t MUESTRAS = MIC_HZ * BLOQUE_MS / 1000;
// El INMP441 entrega audio recién tras 2^18 ciclos de SCK: ~256 ms a 1 MHz.
constexpr uint32_t MIC_ARRANQUE_MS = 500;
// De 24 a 16 bits descartando 6 bits en vez de 8: +12 dB de ganancia. El tope
// baja de 120 a ~108 dB SPL y el escalón de cuantización queda por debajo del
// ruido propio del micrófono (~33 dB(A) SPL).
constexpr uint8_t BITS_DESCARTADOS = 6;
// Filtro de continua de un polo: corte ~13 Hz a 16 kHz.
constexpr float DC_POLO = 0.995f;
// Bloques de 2 s en cola mientras la red se atrasa.
constexpr int N_BLOQUES = 6;

// ── SGP41 ───────────────────────────────────────────────────────────────────
constexpr uint8_t SGP_SDA = 2;
constexpr uint8_t SGP_SCL = 1;
constexpr uint8_t SGP41_DIR = 0x59;
// Al encenderlo, 10 s de "conditioning" calientan la placa de NOx (el datasheet
// pide no pasar de 10 s). El algoritmo de Sensirion espera una muestra por segundo.
constexpr uint8_t CONDICIONAMIENTO_S = 10;
// Un corte más largo que esto (sensor desconectado) reinicia el aprendizaje:
// la línea base que tenía ya no representa el lugar.
constexpr uint32_t SGP_OLVIDAR_MS = 10UL * 60 * 1000;

// ── Mensaje ─────────────────────────────────────────────────────────────────
// "RL2" | nonce (12) | AES-GCM(cabecera + ADPCM) | tag (16). "RL2" va como
// dato autenticado. pc/protocolo.py desempaqueta exactamente esto.
struct __attribute__((packed)) Cabecera {
  uint32_t seq;           // correlativo; un salto = bloque perdido
  uint32_t t_ms;          // millis() al empezar el bloque
  uint16_t hz;
  uint16_t muestras;
  uint8_t bits_descartados;
  uint8_t csq;            // calidad de señal LTE 0-31; 99 = sin dato o WiFi
  int16_t adpcm_pred;     // estado del codificador al empezar el bloque: cada
  uint8_t adpcm_indice;   // bloque se decodifica sin los anteriores
  uint8_t flags;          // bit0 WiFi · bit1 micrófono sin señal · bit2 hay SGP41
  uint16_t perdidos;      // bloques descartados por cola llena, acumulado
  uint16_t saturadas;     // muestras que no cupieron en 16 bits
  float dbfs_z;           // nivel sin ponderar con los 24 bits (dBFS de seno)
  uint16_t voc_index;     // SGP41, índices de Sensirion (1-500); 0 = sin sensor o
  uint16_t nox_index;     // todavía en el arranque del algoritmo (~45 s)
};
static_assert(sizeof(Cabecera) == 30, "pc/protocolo.py desempaqueta 30 bytes");

struct __attribute__((packed)) Bloque {
  Cabecera cab;
  uint8_t adpcm[MUESTRAS / 2];
};

constexpr uint8_t MAGIA[3] = {'R', 'L', '2'};
constexpr size_t OFF_NONCE = sizeof(MAGIA);
constexpr size_t OFF_CIFRADO = OFF_NONCE + 12;
constexpr size_t LARGO_MENSAJE = OFF_CIFRADO + sizeof(Bloque) + 16;
// TinyGSM manda cada write() en un AT+CIPSEND, que acepta hasta 1500 bytes.
constexpr size_t TROZO_TCP = 1024;
constexpr uint32_t ENVIO_MAX_MS = 8000;   // un bloque que tarda más que esto se da por perdido

constexpr uint8_t FLAG_WIFI = 1;
constexpr uint8_t FLAG_MIC_MUDO = 2;
constexpr uint8_t FLAG_SGP41 = 4;

// ── Red ─────────────────────────────────────────────────────────────────────
#ifdef WIFI_SSID
constexpr bool VIA_WIFI = true;
WiFiClient red;
#else
constexpr bool VIA_WIFI = false;
// A 115200 el UART del módem mueve ~10 KB/s y un bloque pesa 16 KB: no
// alcanza para uno cada 2 s. AT+IPR cambia la velocidad hasta el próximo
// reset del módem (la permanente es AT+IPREX, que no se usa).
constexpr uint32_t MODEM_BAUD_RAPIDO = 921600;
TinyGsm modem(SerialAT);
TinyGsmClient red(modem, 0);
uint32_t baudModem = MODEM_BAUDRATE;
#endif
PubSubClient mqtt(red);

I2SClass mic;
QueueHandle_t colaLibres;   // Bloque* vacíos
QueueHandle_t colaListos;   // Bloque* completos, en orden de grabación
volatile uint16_t perdidos = 0;
volatile uint8_t csqActual = 99;
// Resumen del último bloque cerrado, para ver el micrófono aunque no haya red.
volatile uint32_t micBloques = 0;
volatile float micDbfs = 0;
volatile bool micMudo = false;
volatile uint16_t micSaturadas = 0;

// Último índice del SGP41 (0 = sin dato); los escribe tareaSgp.
volatile bool sgpOk = false;
volatile uint16_t ambVoc = 0, ambNox = 0;
uint16_t sgpCrudoVoc = 0, sgpCrudoNox = 0;   // para el log de estado
uint32_t sgpCaidas = 0;
SensirionI2CSgp41 sgp41;
VOCGasIndexAlgorithm algVoc;
NOxGasIndexAlgorithm algNox;

mbedtls_gcm_context gcm;
uint8_t mensaje[LARGO_MENSAJE];

// ── Captura (tarea aparte, núcleo 0) ────────────────────────────────────────
// Lee el I2S, quita la continua, baja a 16 bits y codifica en ADPCM sobre el
// bloque en curso. Sigue grabando mientras loop() espera al módem; si la cola
// se llena descarta el bloque recién cerrado y lo cuenta en `perdidos`.
void tareaAudio(void*) {
  static int32_t crudo[256];
  Bloque* b;
  xQueueReceive(colaLibres, &b, portMAX_DELAY);

  const uint32_t inicio = millis();
  while (millis() - inicio < MIC_ARRANQUE_MS) mic.readBytes(reinterpret_cast<char*>(crudo), sizeof(crudo));

  ImaAdpcm cod;
  uint32_t seq = 0, n = 0;
  float x1 = 0, y1 = 0;
  bool primera = true;
  double sumaCuad = 0;
  uint16_t saturadas = 0;
  int32_t minimo = INT32_MAX, maximo = INT32_MIN;

  auto empezar = [&]() {
    b->cab.seq = seq++;
    b->cab.t_ms = millis();
    b->cab.adpcm_pred = cod.pred;
    b->cab.adpcm_indice = cod.indice;
    n = 0;
    sumaCuad = 0;
    saturadas = 0;
    minimo = INT32_MAX;
    maximo = INT32_MIN;
  };
  empezar();

  for (;;) {
    const size_t leidas = mic.readBytes(reinterpret_cast<char*>(crudo), sizeof(crudo)) / sizeof(int32_t);
    for (size_t i = 0; i < leidas; i++) {
      // Cada muestra trae 24 bits alineados arriba en 32.
      const int32_t v24 = crudo[i] >> 8;
      if (v24 < minimo) minimo = v24;
      if (v24 > maximo) maximo = v24;

      const float x = v24;
      if (primera) {
        x1 = x;
        primera = false;
      }
      const float y = x - x1 + DC_POLO * y1;
      x1 = x;
      y1 = y;
      sumaCuad += static_cast<double>(y) * y;

      int32_t m = lroundf(y / (1 << BITS_DESCARTADOS));
      if (m > INT16_MAX) { m = INT16_MAX; saturadas++; }
      else if (m < INT16_MIN) { m = INT16_MIN; saturadas++; }

      const uint8_t c = cod.codificar(static_cast<int16_t>(m));
      if (n & 1) b->adpcm[n >> 1] |= c << 4;
      else b->adpcm[n >> 1] = c;

      if (++n < MUESTRAS) continue;

      const double rms = sqrt(sumaCuad / MUESTRAS);
      b->cab.hz = MIC_HZ;
      b->cab.muestras = MUESTRAS;
      b->cab.bits_descartados = BITS_DESCARTADOS;
      b->cab.csq = csqActual;
      b->cab.flags = (VIA_WIFI ? FLAG_WIFI : 0) | (minimo == maximo ? FLAG_MIC_MUDO : 0);
      b->cab.perdidos = perdidos;
      b->cab.saturadas = saturadas;
      // dBFS referido a un seno de fondo de escala, como la sensibilidad del INMP441.
      b->cab.dbfs_z = rms > 0 ? 20.0 * log10(rms / 8388608.0) + 3.0103 : -200.0f;
      b->cab.voc_index = ambVoc;
      b->cab.nox_index = ambNox;
      if (sgpOk) b->cab.flags |= FLAG_SGP41;
      micDbfs = b->cab.dbfs_z;
      micMudo = minimo == maximo;
      micSaturadas = saturadas;
      micBloques = micBloques + 1;

      Bloque* siguiente;
      if (xQueueReceive(colaLibres, &siguiente, 0) == pdTRUE) {
        xQueueSend(colaListos, &b, 0);
        b = siguiente;
      } else {
        perdidos = perdidos + 1;   // la red va atrasada: este bloque se pisa con el siguiente
      }
      empezar();
    }
  }
}

// ── SGP41 (tarea aparte) ────────────────────────────────────────────────────
// Entrega señales crudas; el algoritmo de Sensirion las convierte en índices
// relativos a lo que aprendió del lugar (VOC 100 = lo habitual de las últimas
// horas, NOx 1 = sin eventos), no en ppm. Sin BME280 en esta placa, la
// compensación va con los valores por defecto (50 % y 25 °C).
uint32_t ultimoSgp = 0, ultimoBuscarSgp = 0, sgpPerdidoDesde = 0;
// Cada falla duplica la espera antes de volver a buscarlo (10 s a 2 min).
uint32_t sgpEsperaMs = 10000;
uint8_t sgpCondicionando = 0;

void buscarSgp() {
  static bool avisado = false;
  Wire.beginTransmission(SGP41_DIR);
  if (Wire.endTransmission() != 0) {
    if (!avisado) {
      Serial.printf("[sgp41] no responde en 0x%02X: revisar VIN -> 3V3, GND, SDA -> GPIO%d, SCL -> GPIO%d\n",
                    SGP41_DIR, SGP_SDA, SGP_SCL);
      avisado = true;
    }
    return;
  }
  avisado = false;
  sgp41.begin(Wire);
  uint16_t serie[3], resultado = 0;
  if (sgp41.getSerialNumber(serie) == 0) {
    Serial.printf("[sgp41] en 0x%02X · serie %04X%04X%04X\n", SGP41_DIR, serie[0], serie[1], serie[2]);
  }
  // Bits 0 (VOC) y 1 (NOx) en 1 = píxel dañado.
  if (sgp41.executeSelfTest(resultado) == 0) {
    Serial.printf("[sgp41] autoprueba · VOC %s · NOx %s\n", (resultado & 1) ? "FALLA" : "ok",
                  (resultado & 2) ? "FALLA" : "ok");
  }
  if (sgpPerdidoDesde != 0 && millis() - sgpPerdidoDesde > SGP_OLVIDAR_MS) {
    algVoc.reset();
    algNox.reset();
  }
  sgpPerdidoDesde = 0;
  sgpCondicionando = CONDICIONAMIENTO_S;
  ultimoSgp = millis();
  sgpOk = true;
}

// Una muestra por segundo, a paso fijo: el algoritmo cuenta el tiempo en muestras.
void leerSgp() {
  if (!sgpOk) {
    if (ultimoBuscarSgp != 0 && millis() - ultimoBuscarSgp < sgpEsperaMs) return;
    ultimoBuscarSgp = millis();
    buscarSgp();
    return;
  }
  if (millis() - ultimoSgp < 1000) return;
  ultimoSgp = millis() - ultimoSgp > 3000 ? millis() : ultimoSgp + 1000;

  uint16_t crudoVoc = 0, crudoNox = 0, error;
  if (sgpCondicionando > 0) {
    error = sgp41.executeConditioning(0x8000, 0x6666, crudoVoc);
    if (error == 0 && --sgpCondicionando == 0) {
      Serial.println("[sgp41] placa NOx caliente: midiendo VOC y NOx");
      sgpEsperaMs = 10000;
    }
  } else {
    error = sgp41.measureRawSignals(0x8000, 0x6666, crudoVoc, crudoNox);
  }
  if (error != 0) {
    char mensaje[64];
    errorToString(error, mensaje, sizeof(mensaje));
    ultimoBuscarSgp = millis();
    sgpCaidas++;
    sgpEsperaMs = sgpEsperaMs >= 60000 ? 120000 : sgpEsperaMs * 2;
    Serial.printf("[sgp41] dejó de responder (%s): se vuelve a buscar en %lu s\n", mensaje,
                  static_cast<unsigned long>(sgpEsperaMs / 1000));
    // Responde al buscarlo pero falla al encender el calefactor: en la DevKit
    // pasó con la alimentación del módulo floja.
    if (sgpCondicionando == CONDICIONAMIENTO_S) {
      Serial.println("[sgp41]   falló al encender su calefactor: revisar VIN -> 3V3 y GND firmes");
    }
    sgpOk = false;
    sgpPerdidoDesde = millis();
    ambVoc = ambNox = 0;
    return;
  }
  sgpCrudoVoc = crudoVoc;
  sgpCrudoNox = crudoNox;
  // Durante el conditioning no hay NOx; el algoritmo igual descarta los primeros 45 s.
  ambVoc = static_cast<uint16_t>(algVoc.process(crudoVoc));
  ambNox = static_cast<uint16_t>(algNox.process(crudoNox));
}

void tareaSgp(void*) {
  for (;;) {
    leerSgp();
    vTaskDelay(pdMS_TO_TICKS(50));
  }
}

// ── LTE ─────────────────────────────────────────────────────────────────────
#ifndef WIFI_SSID
const char* textoRegistro(RegStatus r) {
  switch (r) {
    case REG_UNREGISTERED: return "sin registrar";
    case REG_SEARCHING: return "buscando red";
    case REG_DENIED: return "registro RECHAZADO (SIM/APN/plan)";
    case REG_OK_HOME: return "registrado";
    case REG_OK_ROAMING: return "registrado (roaming)";
    default: return "desconocido";
  }
}

void pulsoPwrkey() {
  digitalWrite(BOARD_PWRKEY_PIN, HIGH);
  delay(MODEM_POWERON_PULSE_WIDTH_MS);
  digitalWrite(BOARD_PWRKEY_PIN, LOW);
}

void encenderModem() {
  pinMode(MODEM_DTR_PIN, OUTPUT);
  digitalWrite(MODEM_DTR_PIN, LOW);   // nunca dormido

  // Reset por hardware: deja el módem en un estado conocido, a 115200 aunque
  // un arranque anterior lo haya subido de velocidad.
  pinMode(MODEM_RESET_PIN, OUTPUT);
  digitalWrite(MODEM_RESET_PIN, !MODEM_RESET_LEVEL);
  delay(100);
  digitalWrite(MODEM_RESET_PIN, MODEM_RESET_LEVEL);
  delay(2600);
  digitalWrite(MODEM_RESET_PIN, !MODEM_RESET_LEVEL);

  pinMode(BOARD_PWRKEY_PIN, OUTPUT);
  digitalWrite(BOARD_PWRKEY_PIN, LOW);
  delay(100);
  pulsoPwrkey();

  SerialAT.setRxBufferSize(2048);
  SerialAT.begin(MODEM_BAUDRATE, SERIAL_8N1, MODEM_RX_PIN, MODEM_TX_PIN);

  // Si el reset no lo devolvió a 115200, contesta a la velocidad rápida: se
  // prueban las dos por turno.
  Serial.print("[modem] esperando AT");
  for (int intento = 1;; intento++) {
    baudModem = (intento % 2) ? MODEM_BAUDRATE : MODEM_BAUD_RAPIDO;
    SerialAT.updateBaudRate(baudModem);
    if (modem.testAT(1000)) break;
    Serial.print(".");
    if (intento % 30 == 0) pulsoPwrkey();   // re-pulsa PWRKEY si no despierta
  }
  Serial.printf(" ok a %lu\n", static_cast<unsigned long>(baudModem));

  if (!modem.init()) Serial.println("[modem] init() falló; se sigue igual");
  Serial.printf("[modem] %s\n", modem.getModemName().c_str());

  if (baudModem != MODEM_BAUD_RAPIDO) {
    modem.sendAT(GF("+IPR="), MODEM_BAUD_RAPIDO);
    if (modem.waitResponse() == 1) {
      SerialAT.flush();
      delay(50);
      SerialAT.updateBaudRate(MODEM_BAUD_RAPIDO);
      bool responde = false;
      for (int i = 0; i < 5 && !responde; i++) responde = modem.testAT(500);
      if (responde) {
        baudModem = MODEM_BAUD_RAPIDO;
      } else {
        SerialAT.updateBaudRate(MODEM_BAUDRATE);   // el módem no aceptó el cambio
      }
    }
  }
  Serial.printf("[modem] UART a %lu baudios%s\n", static_cast<unsigned long>(baudModem),
                baudModem == MODEM_BAUD_RAPIDO ? "" : " — NO alcanza para un bloque cada 2 s, se van a perder bloques");
}

uint32_t inicioRegistro = 0;

bool levantarRed() {
  if (modem.getSimStatus() != SIM_READY) {
    Serial.println("[sim]   no está lista: revisar que el chip esté bien insertado (contactos hacia la placa)");
    return false;
  }
  const RegStatus reg = modem.getRegistrationStatus();
  if (reg != REG_OK_HOME && reg != REG_OK_ROAMING) {
    if (inicioRegistro == 0) inicioRegistro = millis();
    const uint32_t s = (millis() - inicioRegistro) / 1000;
    Serial.printf("[lte]   %s · CSQ %d · %lu s esperando\n", textoRegistro(reg), modem.getSignalQuality(),
                  static_cast<unsigned long>(s));
    if (s > 180) {   // 3 min sin registro: reiniciar el módem desde cero
      Serial.println("[lte]   reiniciando el módem");
      encenderModem();
      inicioRegistro = 0;
    }
    return false;
  }
  inicioRegistro = 0;

  if (!modem.isGprsConnected()) {
    Serial.printf("[lte]   %s · operador %s · CSQ %d · activando datos con APN %s\n", textoRegistro(reg),
                  modem.getOperator().c_str(), modem.getSignalQuality(), APN);
    // gprsConnect() mandaría CGAUTH sin autenticación (tipo 0); Claro pide PAP (1).
    if (strlen(APN_USER) > 0 || strlen(APN_PASS) > 0) {
      modem.sendAT(GF("+CGAUTH=1,1,\""), APN_USER, GF("\",\""), APN_PASS, GF("\""));
      modem.waitResponse();
    }
    if (!modem.gprsConnect(APN)) {
      Serial.println("[lte]   no se activaron los datos (NETOPEN): revisar APN y saldo/plan de la SIM");
      return false;
    }
  }
  Serial.printf("[lte]   datos OK · IP %s\n", modem.getLocalIP().c_str());
  return true;
}

void leerCsq() { csqActual = modem.getSignalQuality(); }

#else
// ── WiFi ────────────────────────────────────────────────────────────────────
// Redes en orden de preferencia; la segunda (WIFI_SSID_2) es opcional. Se usa
// la primera que esté a la vista: si el teléfono apaga el hotspot, la placa
// sigue por la red de respaldo en vez de quedarse sin mandar.
struct RedWifi {
  const char* ssid;
  const char* clave;
};
const RedWifi REDES[] = {
    {WIFI_SSID, WIFI_PASS},
#ifdef WIFI_SSID_2
    {WIFI_SSID_2, WIFI_PASS_2},
#endif
};

// Índice en REDES de la primera red a la vista; -1 si no se ve ninguna.
int elegirRed() {
  const int n = WiFi.scanNetworks();
  int elegida = -1;
  for (int r = 0; r < static_cast<int>(sizeof(REDES) / sizeof(REDES[0])) && elegida < 0; r++) {
    for (int i = 0; i < n; i++) {
      if (WiFi.SSID(i) == REDES[r].ssid) {
        elegida = r;
        break;
      }
    }
  }
  WiFi.scanDelete();
  return elegida;
}

bool levantarRed() {
  if (WiFi.status() == WL_CONNECTED) return true;
  // Un begin() con una conexión todavía en curso falla ("sta is connecting"):
  // se corta la anterior antes de empezar otra.
  WiFi.disconnect(true);
  delay(100);
  WiFi.mode(WIFI_STA);
  const int indice = elegirRed();
  if (indice < 0) {
    Serial.print("[wifi]  no se ve ninguna red conocida:");
    for (const RedWifi& r : REDES) Serial.printf(" %s", r.ssid);
    Serial.println();
    return false;
  }
  const RedWifi& elegida = REDES[indice];
  Serial.printf("[wifi]  conectando a %s", elegida.ssid);
  // Con el ahorro de energía la radio duerme entre beacons y los ACK del TCP
  // llegan tarde: con el broker a ~200 ms, un bloque tardaba casi los 2 s en salir.
  WiFi.setSleep(false);
  WiFi.begin(elegida.ssid, elegida.clave);
  for (int i = 0; i < 30 && WiFi.status() != WL_CONNECTED; i++) {
    delay(500);
    Serial.print(".");
  }
  if (WiFi.status() != WL_CONNECTED) {
    Serial.printf("\n[wifi]  no conectó a %s (estado %d): revisar su clave en secrets.h\n", elegida.ssid,
                  WiFi.status());
    return false;
  }
  Serial.printf(" ok · IP %s · RSSI %d dBm\n", WiFi.localIP().toString().c_str(), WiFi.RSSI());
  return true;
}

void leerCsq() {}
#endif

// ── MQTT ────────────────────────────────────────────────────────────────────
String idCliente() {
  char id[32];
  snprintf(id, sizeof(id), "ruido-lte-%08lx", static_cast<unsigned long>(ESP.getEfuseMac() >> 16));
  return id;
}

bool conectarMqtt() {
  Serial.printf("[mqtt]  conectando a %s:%d", MQTT_HOST, MQTT_PORT);
  const uint32_t t0 = millis();
  if (!mqtt.connect(idCliente().c_str())) {
    Serial.printf(" falló (estado %d)\n", mqtt.state());
    return false;
  }
  Serial.printf(" ok en %lu ms\n", static_cast<unsigned long>(millis() - t0));
  return true;
}

// Arma en `mensaje` el bloque cifrado, listo para MQTT o USB.
bool cifrar(const Bloque* b) {
  memcpy(mensaje, MAGIA, sizeof(MAGIA));
  esp_fill_random(mensaje + OFF_NONCE, 12);
  const int r = mbedtls_gcm_crypt_and_tag(&gcm, MBEDTLS_GCM_ENCRYPT, sizeof(Bloque), mensaje + OFF_NONCE, 12,
                                          MAGIA, sizeof(MAGIA), reinterpret_cast<const uint8_t*>(b),
                                          mensaje + OFF_CIFRADO, 16, mensaje + OFF_CIFRADO + sizeof(Bloque));
  if (r != 0) Serial.printf("[!!]    AES-GCM falló (%d)\n", r);
  return r == 0;
}

bool publicar(const Bloque* b) {
  if (!cifrar(b)) return false;

  // beginPublish + write por trozos: PubSubClient no necesita un buffer del
  // tamaño del mensaje y cada trozo cabe en un AT+CIPSEND.
  if (!mqtt.beginPublish(MQTT_TOPICO, LARGO_MENSAJE, false)) return false;
  // Por WiFi, write() de NetworkClient se rinde tras 10 reintentos seguidos con
  // el buffer TCP lleno, antes de que vuelvan los ACK si el broker está lejos
  // (hotspot del celular). Se reintenta con pausas hasta ENVIO_MAX_MS.
  const uint32_t inicio = millis();
  for (size_t enviado = 0; enviado < LARGO_MENSAJE;) {
    const size_t n = min(TROZO_TCP, LARGO_MENSAJE - enviado);
    const size_t escrito = mqtt.write(mensaje + enviado, n);
    if (escrito > 0) {
      enviado += escrito;
      continue;
    }
    if (!red.connected() || millis() - inicio > ENVIO_MAX_MS) return false;
    delay(20);
  }
  return mqtt.endPublish();
}

// ── setup / loop ────────────────────────────────────────────────────────────
bool leerClave(uint8_t clave[16]) {
  const char* hex = CLAVE_AES_HEX;
  if (strlen(hex) != 32) return false;
  for (int i = 0; i < 16; i++) {
    const char par[3] = {hex[2 * i], hex[2 * i + 1], 0};
    char* fin;
    clave[i] = strtoul(par, &fin, 16);
    if (*fin != 0) return false;
  }
  return true;
}

void setup() {
  Serial.begin(115200);
  // El USB-Serial/JTAG del S3 pierde líneas si su cola se llena.
  Serial.setTxBufferSize(4096);
  delay(1500);
  Serial.println("\nMonitor de ruido LTE · T-SIM7670G-S3 + INMP441");
  Serial.printf("[cfg]   %s · broker %s:%d · tópico %s · bloque %lu ms a %lu Hz (%u bytes)\n",
                VIA_WIFI ? "WiFi" : "LTE", MQTT_HOST, MQTT_PORT, MQTT_TOPICO, static_cast<unsigned long>(BLOQUE_MS),
                static_cast<unsigned long>(MIC_HZ), static_cast<unsigned>(LARGO_MENSAJE));

  uint8_t clave[16];
  if (!leerClave(clave)) {
    Serial.println("[!!]    CLAVE_AES_HEX debe tener 32 caracteres hexadecimales: revisar secrets.h");
    for (;;) delay(1000);
  }
  mbedtls_gcm_init(&gcm);
  mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, clave, 128);

  colaLibres = xQueueCreate(N_BLOQUES, sizeof(Bloque*));
  colaListos = xQueueCreate(N_BLOQUES, sizeof(Bloque*));
  for (int i = 0; i < N_BLOQUES; i++) {
    Bloque* b = static_cast<Bloque*>(malloc(sizeof(Bloque)));
    if (b == nullptr) {
      Serial.println("[!!]    sin memoria para los bloques de audio");
      for (;;) delay(1000);
    }
    xQueueSend(colaLibres, &b, 0);
  }

  mic.setPins(MIC_SCK, MIC_WS, -1, MIC_SD);
  if (!mic.begin(I2S_MODE_STD, MIC_HZ, I2S_DATA_BIT_WIDTH_32BIT, I2S_SLOT_MODE_MONO, I2S_STD_SLOT_LEFT)) {
    Serial.println("[!!]    el driver I2S no arrancó");
    for (;;) delay(1000);
  }
  // La hoja de datos del INMP441 pide un pull-down en SD: el micrófono deja
  // la línea en alta impedancia fuera de su canal.
  gpio_pulldown_en(static_cast<gpio_num_t>(MIC_SD));
  xTaskCreatePinnedToCore(tareaAudio, "audio", 4096, nullptr, 5, nullptr, 0);

  Wire.begin(SGP_SDA, SGP_SCL);
  Wire.setTimeOut(50);
  xTaskCreatePinnedToCore(tareaSgp, "sgp41", 6144, nullptr, 1, nullptr, 0);

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setKeepAlive(30);
  mqtt.setSocketTimeout(15);

#ifndef WIFI_SSID
  encenderModem();
#endif
}

bool redOk = false;
uint32_t ultimoIntentoRed = 0, ultimoIntentoMqtt = 0, ultimoEstado = 0, ultimoCsq = 0;
// Cada intento de red fallido duplica la espera (5 s a 1 min): los AP Cisco de
// la red del evento castigan a los equipos que se reconectan muy seguido.
uint32_t esperaRedMs = 5000;
int fallosMqtt = 0;
uint32_t enviados = 0, msEnvioTotal = 0, micMudoAvisado = 0, ultimoTx = 0, ultimoMic = 0;

// Mientras no salen bloques, el nivel del micrófono se informa igual cada 5 s:
// así se puede revisar el cableado sin depender de la red.
void reportarMic() {
  if (millis() - ultimoTx < 5000 || millis() - ultimoMic < 5000) return;
  ultimoMic = millis();
  if (micBloques == 0) {
    Serial.println("[mic]   arrancando...");
  } else if (micMudo) {
    Serial.printf("[mic]   SIN SEÑAL, todas las muestras iguales: revisar VDD 3V3, GND, SD -> GPIO%d, "
                  "SCK -> GPIO%d, WS -> GPIO%d y L/R -> GND\n", MIC_SD, MIC_SCK, MIC_WS);
  } else {
    Serial.printf("[mic]   OK · %.1f dBFS (~%.0f dB SPL sin ponderar) · saturadas %u · sin red: el audio no sale\n",
                  micDbfs, micDbfs + 120.0, micSaturadas);
  }
}

// Cada 30 s, con o sin red: así el SGP41 se puede revisar aunque no haya WiFi.
void reportarEstado() {
  if (millis() - ultimoEstado <= 30000) return;
  ultimoEstado = millis();
  Serial.printf("[estado] %s%s · CSQ %u · enviados %lu · envío medio %lu ms · perdidos %u · heap %u\n",
                VIA_WIFI ? "WiFi" : "LTE", redOk ? "" : " (sin red)", csqActual, static_cast<unsigned long>(enviados),
                static_cast<unsigned long>(enviados ? msEnvioTotal / enviados : 0), perdidos,
                static_cast<unsigned>(ESP.getFreeHeap()));
  if (sgpOk) {
    Serial.printf("[sgp41] índice VOC %u · NOx %u%s (crudo %u / %u)\n", ambVoc, ambNox,
                  ambVoc == 0 ? " (arrancando)" : "", sgpCrudoVoc, sgpCrudoNox);
  }
  if (sgpCaidas) Serial.printf("[sgp41] caído %lu veces desde el arranque\n", static_cast<unsigned long>(sgpCaidas));
}

// ── Grabación por USB ───────────────────────────────────────────────────────
// "grabar N" por la consola serie manda los próximos N bloques como líneas
// "AUDIO <base64 del mensaje cifrado>" en vez de por la red. Lo usa
// pc/grabar_usb.py para escuchar el micrófono sin LTE ni WiFi.
uint32_t usbRestantes = 0;
char base64[(LARGO_MENSAJE + 2) / 3 * 4 + 1];
String comando;

void leerComandos() {
  while (Serial.available()) {
    const char c = Serial.read();
    if (c != '\n' && c != '\r') {
      if (comando.length() < 32) comando += c;
      continue;
    }
    if (comando.startsWith("grabar")) {
      const long n = comando.length() > 7 ? comando.substring(7).toInt() : 0;
      usbRestantes = n > 0 ? n : 30;
      // Lo que quedó en cola es audio viejo que no salió por falta de red.
      Bloque* b;
      while (xQueueReceive(colaListos, &b, 0) == pdTRUE) xQueueSend(colaLibres, &b, 0);
      Serial.printf("[usb]   grabando %lu bloques de %lu ms\n", static_cast<unsigned long>(usbRestantes),
                    static_cast<unsigned long>(BLOQUE_MS));
    }
    comando = "";
  }
}

// Mientras hay una grabación por USB en curso, la red espera.
bool atenderUsb() {
  if (usbRestantes == 0) return false;
  Bloque* b;
  if (xQueueReceive(colaListos, &b, 0) != pdTRUE) return true;
  if (cifrar(b)) {
    size_t largo = 0;
    mbedtls_base64_encode(reinterpret_cast<uint8_t*>(base64), sizeof(base64), &largo, mensaje, LARGO_MENSAJE);
    Serial.print("AUDIO ");
    Serial.write(reinterpret_cast<const uint8_t*>(base64), largo);
    Serial.println();
  }
  xQueueSend(colaLibres, &b, 0);
  if (--usbRestantes == 0) Serial.println("[usb]   grabación terminada");
  return true;
}

void loop() {
  leerComandos();
  if (atenderUsb()) {
    delay(2);
    return;
  }
  reportarMic();
  reportarEstado();

  if (!redOk) {
    if (ultimoIntentoRed != 0 && millis() - ultimoIntentoRed < esperaRedMs) return;
    ultimoIntentoRed = millis();
    redOk = levantarRed();
    esperaRedMs = redOk ? 5000 : (esperaRedMs >= 30000 ? 60000 : esperaRedMs * 2);
    if (!redOk) return;
  }

  if (!mqtt.connected()) {
    if (ultimoIntentoMqtt != 0 && millis() - ultimoIntentoMqtt < 5000) return;
    ultimoIntentoMqtt = millis();
    if (!conectarMqtt()) {
      if (++fallosMqtt >= 3) {   // tres seguidos: puede ser la red, revisarla
        fallosMqtt = 0;
        redOk = false;
      }
      return;
    }
    fallosMqtt = 0;
  }
  mqtt.loop();

  Bloque* b;
  if (xQueuePeek(colaListos, &b, 0) == pdTRUE) {
    const uint32_t t0 = millis();
    if (!publicar(b)) {
      Serial.printf("[!!]    falló el envío del bloque #%lu; se reconecta y se reintenta\n",
                    static_cast<unsigned long>(b->cab.seq));
      red.stop();   // el stream MQTT quedó a medias: hay que abrir otro
      return;
    }
    const uint32_t ms = millis() - t0;
    ultimoTx = millis();
    enviados++;
    msEnvioTotal += ms;
    xQueueReceive(colaListos, &b, 0);
    const bool mudo = b->cab.flags & FLAG_MIC_MUDO;
    Serial.printf("[tx]    #%lu · %u B en %lu ms · %.1f dBFS (~%.0f dB SPL Z) · sat %u · cola %u · perdidos %u\n",
                  static_cast<unsigned long>(b->cab.seq), static_cast<unsigned>(LARGO_MENSAJE),
                  static_cast<unsigned long>(ms), b->cab.dbfs_z, b->cab.dbfs_z + 120.0, b->cab.saturadas,
                  static_cast<unsigned>(uxQueueMessagesWaiting(colaListos)), b->cab.perdidos);
    if (mudo && millis() - micMudoAvisado > 10000) {
      micMudoAvisado = millis();
      Serial.printf("[mic]   todas las muestras iguales: revisar VDD 3V3, GND, SD -> GPIO%d, SCK -> GPIO%d, "
                    "WS -> GPIO%d y L/R -> GND\n", MIC_SD, MIC_SCK, MIC_WS);
    }
    xQueueSend(colaLibres, &b, 0);
  }

  // Los AT del módem van entre envíos, nunca en medio de un CIPSEND.
  if (millis() - ultimoCsq > 10000) {
    ultimoCsq = millis();
    leerCsq();
  }
  delay(5);
}
