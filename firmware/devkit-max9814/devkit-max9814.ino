/*
  Monitor de ruido por WiFi · ESP32 DevKit V1 + micrófono MAX9814

  Mismo esquema que ruido-lte (INMP441 en la T-SIM7670G-S3), para tener dos
  mediciones con micrófonos distintos. Muestrea la salida analógica del
  MAX9814 con el ADC1 por DMA a 20 kHz, la pasa a voltios con la calibración
  del eFuse, comprime cada bloque de 3 s con IMA ADPCM, lo cifra con
  AES-128-GCM y lo publica por MQTT (o por el cable USB, ver "Envío por USB").
  El PC (pc/analizador.py) lo convierte a dB SPL con la sensibilidad de la
  cápsula y la ganancia del MAX9814, y lo compara con los umbrales (DS 594
  laboral o DS 38).

  Cableado (MAX9814 → DevKit)
    VDD  -> 3V3     GND -> GND     OUT -> GPIO34 (ADC1, el ADC2 no anda con WiFi)
    GAIN -> 3V3     40 dB (a GND = 50 dB, suelto = 60 dB): si se cambia, cambiar
                    ganancia_db en pc/config.toml y GANANCIA_DB acá
    AR   -> suelto  (ataque/relajación del AGC 1:4000)

  Cableado (BME280 → DevKit), opcional: temperatura, humedad y presión
    VCC -> 3V3   GND -> GND   SDA -> GPIO32   SCL -> GPIO33   (CSB/SDO sueltos)
    (antes en GPIO21/22; se movió el 2026-12-20 para descartar los contactos de esa fila)

  LED según qué tan fuerte es el sonido (la placa calcula su propio dB(A))
    azul (< 80 dB(A))  GPIO25 -> 47-100 Ω -> LED -> GND
    amarillo (80-85)   GPIO26 -> 220 Ω -> LED -> GND
    rojo (≥ 85, peligro auditivo) GPIO27 -> 220 Ω -> LED -> GND
    El azul cae ~3 V y con los 3,3 V de un pin queda poco margen: por eso su
    resistencia es más baja.

  El MAX9814 tiene control automático de ganancia: sobre ~80-85 dB SPL (con
  50 dB de ganancia) comprime, así que lo fuerte va a medir de menos. Bajo
  ese umbral la respuesta es lineal.
*/

#include <WiFi.h>
#include <Wire.h>
#include <Adafruit_BME280.h>
#include <PubSubClient.h>
#include <esp_random.h>
#include <esp_task_wdt.h>
#include <mbedtls/gcm.h>
#include "esp_adc/adc_cali.h"
#include "esp_adc/adc_cali_scheme.h"
#include "esp_adc/adc_continuous.h"

#include "secrets.h"     // WiFi, broker, tópico y clave. Copiar de secrets.example.h
#include "adpcm.h"

#ifndef WIFI_PASS
#define WIFI_PASS ""
#endif

// ── Audio ───────────────────────────────────────────────────────────────────
constexpr uint8_t PIN_MIC = 34;
constexpr adc_channel_t CANAL_ADC = ADC_CHANNEL_6;   // GPIO34
constexpr uint32_t ADC_HZ = 20000;                   // mínimo del ADC por DMA en el ESP32
// Ciclo por WiFi (cicloWifi): muestrear un bloque con la radio dormida, pausa,
// enviarlo con la radio despierta, pausa. Muestreo y transmisión nunca van a la
// vez: baja el consumo que se suma al pico de la radio, que en esta placa hacía
// caer el voltaje. Queda cubierto ~45 % del tiempo, en tramos de 3 s.
constexpr uint32_t BLOQUE_MS = 3000;
constexpr uint32_t PAUSA_MS = 500;
// Al reanudar, el filtro de continua y la ponderación A arrancan de cero: lo
// primero que entra pasa por los filtros pero no se guarda.
constexpr uint32_t CALENTAR_MS = 150;
constexpr uint32_t MUESTRAS = ADC_HZ * BLOQUE_MS / 1000;
constexpr uint32_t ADC_ARRANQUE_MS = 300;
// Cada unidad de las muestras de 16 bits vale 100 µV: ±3,2 V de rango, de
// sobra para los 2 Vpp del MAX9814, y bajo el escalón del ADC (~0,8 mV).
constexpr uint8_t UV_POR_LSB = 100;
// Filtro de continua de un polo: corte ~13 Hz a 20 kHz. Quita los ~1,25 V de
// polarización de la salida del MAX9814.
constexpr float DC_POLO = 0.996f;
// La salida en reposo del MAX9814 ronda 1,25 V; fuera de esto es cableado.
constexpr float REPOSO_MIN_MV = 900, REPOSO_MAX_MV = 1600;
// Sin PSRAM, cada bloque ocupa 30 KB de RAM interna.
constexpr int N_BLOQUES = 3;   // por USB se graba uno mientras sale el anterior

// ── LED ─────────────────────────────────────────────────────────────────────
constexpr uint8_t LED_AZUL = 25;
constexpr uint8_t LED_AMARILLO = 26;
constexpr uint8_t LED_ROJO = 27;
// Modo "veredicto": sin veredicto del PC por más de esto, el azul parpadea lento.
constexpr uint32_t VEREDICTO_VIGENTE_MS = 10000;

// ── Nivel en la placa (para los LED) ────────────────────────────────────────
// Misma cadena de medición que pc/config.toml: si se calibra allá, copiar acá
// (o ajustar en vivo con el comando "cal").
constexpr float SENSIBILIDAD_DBV = -44.0f;
constexpr float GANANCIA_DB = 40.0f;
// Umbrales en dB(A), los mismos del semáforo laboral de la página (DS 594):
// sobre 85 es peligro auditivo. Se cambian en vivo con "umbral <amarillo> <rojo>".
constexpr float UMBRAL_AMARILLO_DB = 80.0f;
constexpr float UMBRAL_ROJO_DB = 85.0f;
constexpr float HISTERESIS_DB = 2.0f;      // para bajar de color hay que quedar 2 dB bajo el umbral
constexpr uint32_t SOSTENER_MS = 1000;     // un golpe fuerte deja el color al menos 1 s
// Ponderación A a 20000 Hz: b0, b1, b2, a1, a2 por sección (generado por pc/coeficientes_a.py).
// Error < 0,3 dB hasta 4 kHz; sobre eso mide de menos (-2 dB a 6,3 kHz).
constexpr float PONDERACION_A[3][5] = {
    {0.474400512f, 0.948801025f, 0.474400512f, 0.628005286f, 0.0985976597f},
    {1.0f, -2.0f, 1.0f, -1.75901258f, 0.765921192f},
    {1.0f, -2.0f, 1.0f, -1.98709901f, 0.987140621f},
};
// Respuesta "Fast" de un sonómetro: media exponencial de la energía con τ = 125 ms.
constexpr float ALFA_FAST = 1.0f / (0.125f * ADC_HZ);
constexpr uint32_t MUESTRAS_NIVEL = ADC_HZ / 10;   // un nivel nuevo cada 100 ms

// ── BME280 ──────────────────────────────────────────────────────────────────
constexpr uint8_t BME_SDA = 32;
constexpr uint8_t BME_SCL = 33;

// ── Mensaje ─────────────────────────────────────────────────────────────────
// "RM3" | nonce (12) | AES-GCM(cabecera + ADPCM) | tag (16). La magia va como
// dato autenticado. Mismo formato que ruido-lte salvo la magia, los campos
// uv_por_lsb / dbv_z y lo que va al final (BME280 y dB(A) de la placa);
// pc/protocolo.py desempaqueta exactamente esto.
// "RN1" | nonce (12) | AES-GCM(cabecera) | tag (16) es la misma cabecera sin el
// audio: sale cuando la red no deja pasar los 20 KB del bloque.
struct __attribute__((packed)) Cabecera {
  uint32_t seq;           // correlativo; un salto = bloque perdido
  uint32_t t_ms;          // millis() al empezar el bloque
  uint16_t hz;
  uint16_t muestras;
  uint8_t uv_por_lsb;     // µV por unidad de muestra
  uint8_t csq;            // siempre 99: no hay módem
  int16_t adpcm_pred;     // estado del codificador al empezar el bloque: cada
  uint8_t adpcm_indice;   // bloque se decodifica sin los anteriores
  uint8_t flags;          // bit0 WiFi · bit1 micrófono sin señal
  uint16_t perdidos;      // bloques descartados por cola llena, acumulado
  uint16_t saturadas;     // muestras con el ADC en un extremo
  float dbv_z;            // nivel sin ponderar a la salida del MAX9814, dBV
  float temp_c;           // BME280, última lectura; NaN sin sensor
  float hr;               // humedad relativa, %
  float presion_hpa;
  float laeq_dbv;         // ponderado A en la placa, todo el bloque, dBV a la salida del MAX9814
  float lamax_dbv;        // máximo de la respuesta Fast en el bloque, dBV
};
static_assert(sizeof(Cabecera) == 46, "pc/protocolo.py desempaqueta 46 bytes");

struct __attribute__((packed)) Bloque {
  Cabecera cab;
  uint8_t adpcm[MUESTRAS / 2];
};

constexpr uint8_t MAGIA[3] = {'R', 'M', '3'};
constexpr uint8_t MAGIA_NIVELES[3] = {'R', 'N', '1'};
constexpr size_t LARGO_NIVELES = sizeof(MAGIA_NIVELES) + 12 + sizeof(Cabecera) + 16;
// Si el audio no pasa por la red, se mandan solo los niveles por este tiempo
// y después se vuelve a probar con audio.
constexpr uint32_t SOLO_NIVELES_MS = 10UL * 60 * 1000;
// Un bloque que no pudo salir (sin red, o en modo solo niveles) deja su
// cabecera en esta cola: un corte de red de varios minutos no pierde niveles,
// que llegan tarde pero con su hora (t_ms).
constexpr int N_NIVELES_PENDIENTES = 150;
constexpr size_t OFF_NONCE = sizeof(MAGIA);
constexpr size_t OFF_CIFRADO = OFF_NONCE + 12;
constexpr size_t LARGO_MENSAJE = OFF_CIFRADO + sizeof(Bloque) + 16;
constexpr size_t TROZO_TCP = 1024;
constexpr uint32_t ENVIO_MAX_MS = 8000;   // un bloque que tarda más que esto se da por perdido

// ── Envío por USB ───────────────────────────────────────────────────────────
// Mientras pc/puente_usb.py mande "via usb" (lo repite cada 10 s), el WiFi se
// apaga y cada bloque sale por la consola serie como una trama binaria
//   00 FF 'A' 'U' | largo (2 bytes, little-endian) | mensaje cifrado
// que el puente publica en el broker con la red del PC. Sin noticias del
// puente por 30 s se vuelve al WiFi. La consola va a 921600 para que los
// 10 KB/s de audio entren con margen junto con los logs.
constexpr uint32_t BAUDIOS_CONSOLA = 921600;
constexpr uint32_t PUENTE_VIGENTE_MS = 30000;
constexpr size_t LARGO_MARCA_USB = 6;

// Veredicto que devuelve el PC en MQTT_TOPICO "/estado":
// "RE1" | nonce (12) | AES-GCM(código (1) + seq del bloque (4)) | tag (16)
constexpr uint8_t MAGIA_ESTADO[3] = {'R', 'E', '1'};
constexpr size_t LARGO_ESTADO = sizeof(MAGIA_ESTADO) + 12 + 5 + 16;
enum Veredicto : uint8_t { MIDIENDO = 0, DENTRO = 1, CERCA = 2, SUPERA = 3 };

constexpr uint8_t FLAG_WIFI = 1;
constexpr uint8_t FLAG_MIC_MUDO = 2;

WiFiClient red;
PubSubClient mqtt(red);

adc_continuous_handle_t adc = nullptr;
float mvPorLsb = 0.8f, mvOrigen = 140.0f;   // recta de calibración; se pisa con la del eFuse

QueueHandle_t colaLibres;   // Bloque* vacíos
QueueHandle_t colaListos;   // Bloque* completos, en orden de grabación
volatile uint16_t perdidos = 0;
volatile uint32_t muestrasLeidas = 0;
// Resumen del último bloque cerrado, para ver el micrófono aunque no haya red.
volatile uint32_t micBloques = 0;
volatile float micDbv = 0, micReposoMv = 0;
volatile bool micMudo = false;
volatile uint16_t micSaturadas = 0;
// dB(A) "Fast" calculado en la placa cada 100 ms; lo usan los LED.
volatile float nivelDba = NAN;
// −13 dB contra el INMP441 con ruido rosa (pc/calibrar.py), igual que pc/config.toml.
// Válida bajo ~74 dB(A): sobre eso el AGC comprime, así que los LED son solo referencia.
volatile float calibracionDb = -13.0f;
volatile float umbralAmarillo = UMBRAL_AMARILLO_DB, umbralRojo = UMBRAL_ROJO_DB;

// Última lectura del BME280; la tarea de audio la copia en cada bloque.
volatile float ambTemp = NAN, ambHr = NAN, ambPresion = NAN;

Adafruit_BME280 bme;
bool bmeOk = false;
uint32_t ultimoBme = 0, ultimoBuscarBme = 0;

mbedtls_gcm_context gcm;
// El mensaje se arma justo después del lugar de la marca USB: así la trama
// sale en una sola llamada a Serial.write y ningún log de otra tarea queda
// metido en medio, sin reservar otro buffer de 20 KB.
uint8_t trama[LARGO_MARCA_USB + LARGO_MENSAJE];
uint8_t* const mensaje = trama + LARGO_MARCA_USB;

volatile uint32_t ultimoPuente = 0;
uint32_t enviados = 0, ultimoTx = 0;   // bloques que salieron (por red o USB) y cuándo salió el último
bool usbActivo = false;

uint8_t veredicto = MIDIENDO;
uint32_t ultimoVeredicto = 0;

// ── ADC ─────────────────────────────────────────────────────────────────────
bool iniciarAdc() {
  adc_continuous_handle_cfg_t manejo = {};
  manejo.max_store_buf_size = 8192;   // ~200 ms de colchón si la tarea se atrasa
  manejo.conv_frame_size = 1024;      // 512 muestras por lectura
  if (adc_continuous_new_handle(&manejo, &adc) != ESP_OK) return false;

  adc_digi_pattern_config_t patron = {};
  patron.atten = ADC_ATTEN_DB_12;     // rango ~0,15-2,45 V
  patron.channel = CANAL_ADC;
  patron.unit = ADC_UNIT_1;
  patron.bit_width = SOC_ADC_DIGI_MAX_BITWIDTH;
  adc_continuous_config_t config = {};
  config.pattern_num = 1;
  config.adc_pattern = &patron;
  config.sample_freq_hz = ADC_HZ;
  config.conv_mode = ADC_CONV_SINGLE_UNIT_1;
  config.format = ADC_DIGI_OUTPUT_FORMAT_TYPE1;
  if (adc_continuous_config(adc, &config) != ESP_OK) return false;

  // La calibración del eFuse es una recta: se evalúa una vez y por muestra
  // queda una multiplicación.
  adc_cali_line_fitting_config_t cal = {};
  cal.unit_id = ADC_UNIT_1;
  cal.atten = ADC_ATTEN_DB_12;
  cal.bitwidth = ADC_BITWIDTH_12;
  cal.default_vref = 1100;
  adc_cali_handle_t calibracion;
  if (adc_cali_create_scheme_line_fitting(&cal, &calibracion) == ESP_OK) {
    int a = 0, b = 0;
    adc_cali_raw_to_voltage(calibracion, 1000, &a);
    adc_cali_raw_to_voltage(calibracion, 3000, &b);
    mvPorLsb = (b - a) / 2000.0f;
    mvOrigen = a - 1000 * mvPorLsb;
    adc_cali_delete_scheme_line_fitting(calibracion);
  } else {
    Serial.println("[adc]   sin calibración de eFuse: se usa la nominal");
  }
  Serial.printf("[adc]   %.3f mV por cuenta, origen %.0f mV\n", mvPorLsb, mvOrigen);
  return true;   // el ADC arranca en tareaAudio
}

// ── Captura (tarea aparte, núcleo 0) ────────────────────────────────────────
// Graba un bloque cada vez que loop() lo pide (pedirBloque). Entre pedido y
// pedido las muestras se leen y se descartan sin procesar: mientras la radio
// transmite no hay filtrado ni codificación. El DMA del ADC no se detiene:
// pararlo y volver a arrancarlo dejaba al ESP32 sin entregar muestras. Por el
// puente USB loop() pide uno tras otro y la captura queda casi continua.
TaskHandle_t tareaAudioId = nullptr;

void pedirBloque() { xTaskNotifyGive(tareaAudioId); }

void tareaAudio(void*) {
  static uint8_t crudo[1024];
  ImaAdpcm cod;
  float ponderacion[3][2];   // estado de cada sección (forma directa II transpuesta)
  uint32_t seq = 0;
  adc_continuous_start(adc);

  for (;;) {
    while (ulTaskNotifyTake(pdTRUE, 0) == 0) {
      uint32_t largo;
      adc_continuous_read(adc, crudo, sizeof(crudo), &largo, 100);
    }
    Bloque* b;
    if (xQueueReceive(colaLibres, &b, 0) != pdTRUE) {   // loop() libera antes de pedir: no debería pasar
      perdidos = perdidos + 1;
      continue;
    }

    memset(ponderacion, 0, sizeof(ponderacion));
    float energiaFast = 0, maxFast = 0, x1 = 0, y1 = 0;
    bool primera = true;
    double sumaCuad = 0, sumaMv = 0, sumaA = 0;
    uint16_t saturadas = 0;
    uint32_t vistas = 0, n = 0, paraNivel = 0;
    const uint32_t calentar = ADC_HZ * CALENTAR_MS / 1000;
    b->cab.seq = seq++;

    while (n < MUESTRAS) {
      uint32_t largo;
      if (adc_continuous_read(adc, crudo, sizeof(crudo), &largo, 1000) != ESP_OK) continue;
      for (uint32_t i = 0; i + SOC_ADC_DIGI_RESULT_BYTES <= largo && n < MUESTRAS; i += SOC_ADC_DIGI_RESULT_BYTES) {
        const auto* d = reinterpret_cast<const adc_digi_output_data_t*>(crudo + i);
        if (d->type1.channel != CANAL_ADC) continue;
        const uint16_t cuenta = d->type1.data;
        muestrasLeidas = muestrasLeidas + 1;

        const float mv = cuenta * mvPorLsb + mvOrigen;
        if (primera) {
          x1 = mv;
          primera = false;
        }
        const float y = mv - x1 + DC_POLO * y1;
        x1 = mv;
        y1 = y;

        float ya = y;   // mV ponderados A
        for (int k = 0; k < 3; k++) {
          const float* c = PONDERACION_A[k];
          float* z = ponderacion[k];
          const float salida = c[0] * ya + z[0];
          z[0] = c[1] * ya - c[3] * salida + z[1];
          z[1] = c[2] * ya - c[4] * salida;
          ya = salida;
        }
        energiaFast += ALFA_FAST * (ya * ya - energiaFast);
        if (vistas++ < calentar) continue;

        if (n == 0) {
          b->cab.t_ms = millis();
          b->cab.adpcm_pred = cod.pred;
          b->cab.adpcm_indice = cod.indice;
        }
        if (cuenta <= 2 || cuenta >= 4093) saturadas++;
        sumaMv += mv;
        sumaCuad += static_cast<double>(y) * y;
        sumaA += static_cast<double>(ya) * ya;
        if (++paraNivel >= MUESTRAS_NIVEL) {
          paraNivel = 0;
          if (energiaFast > maxFast) maxFast = energiaFast;
          // mV² → dBV a la salida del MAX9814 → dB SPL en la cápsula
          nivelDba = 10.0f * log10f(fmaxf(energiaFast, 1e-12f) / 1e6f) - GANANCIA_DB - SENSIBILIDAD_DBV + 94.0f + calibracionDb;
        }

        int32_t m = lroundf(y * 1000.0f / UV_POR_LSB);
        if (m > INT16_MAX) m = INT16_MAX;
        if (m < INT16_MIN) m = INT16_MIN;
        const uint8_t c = cod.codificar(static_cast<int16_t>(m));
        if (n & 1) b->adpcm[n >> 1] |= c << 4;
        else b->adpcm[n >> 1] = c;
        n++;
      }
    }
    const double rmsMv = sqrt(sumaCuad / MUESTRAS);
    const float reposo = sumaMv / MUESTRAS;
    const bool mudo = reposo < REPOSO_MIN_MV || reposo > REPOSO_MAX_MV || rmsMv < 0.05;
    b->cab.hz = ADC_HZ;
    b->cab.muestras = MUESTRAS;
    b->cab.uv_por_lsb = UV_POR_LSB;
    b->cab.csq = 99;
    b->cab.flags = FLAG_WIFI | (mudo ? FLAG_MIC_MUDO : 0);
    b->cab.perdidos = perdidos;
    b->cab.saturadas = saturadas;
    b->cab.dbv_z = rmsMv > 0 ? 20.0 * log10(rmsMv / 1000.0) : -200.0f;
    b->cab.temp_c = ambTemp;
    b->cab.hr = ambHr;
    b->cab.presion_hpa = ambPresion;
    // mV² → dBV (1 V = 1000 mV)
    b->cab.laeq_dbv = sumaA > 0 ? 10.0 * log10(sumaA / MUESTRAS / 1e6) : -200.0f;
    b->cab.lamax_dbv = maxFast > 0 ? 10.0f * log10f(maxFast / 1e6f) : -200.0f;
    micDbv = b->cab.dbv_z;
    micReposoMv = reposo;
    micMudo = mudo;
    micSaturadas = saturadas;
    micBloques = micBloques + 1;
    xQueueSend(colaListos, &b, 0);
  }
}

// ── BME280 ──────────────────────────────────────────────────────────────────
uint8_t idChip(uint8_t direccion) {
  Wire.beginTransmission(direccion);
  Wire.write(0xD0);   // registro "id"
  if (Wire.endTransmission() != 0) return 0;
  if (Wire.requestFrom(direccion, static_cast<uint8_t>(1)) != 1) return 0;
  return Wire.read();
}

String escanearI2c() {
  String encontrados;
  for (uint8_t direccion = 0x08; direccion < 0x78; direccion++) {
    Wire.beginTransmission(direccion);
    if (Wire.endTransmission() == 0) encontrados += " 0x" + String(direccion, HEX);
  }
  return encontrados;
}

// Sin BME280: en qué estado están los cables y qué hay en el bus. Los
// módulos BME280 traen pull-ups propios, así que alimentado y conectado deja
// las dos líneas en alto aunque el ESP32 tire hacia abajo. Solo se escanea si
// hay algo del otro lado: con las líneas al aire cada dirección espera su
// timeout y el escaneo bloqueaba el envío de audio.
uint32_t ultimoDiagnostico = 0;

void diagnosticarI2c() {
  if (ultimoDiagnostico != 0 && millis() - ultimoDiagnostico < 60000) return;
  ultimoDiagnostico = millis();

  Wire.end();
  bool hayModulo = true;
  for (const uint8_t pin : {BME_SDA, BME_SCL}) {
    pinMode(pin, INPUT_PULLDOWN);
    delay(2);
    const int conPullDown = digitalRead(pin);
    pinMode(pin, INPUT_PULLUP);
    delay(2);
    const int conPullUp = digitalRead(pin);
    const char* estado = conPullDown ? "alta: hay un módulo alimentado del otro lado"
                         : conPullUp ? "al aire: el cable no llega, o el módulo no tiene VCC/GND"
                                     : "sostenida en bajo: corto a GND o sensor colgado";
    if (!conPullDown) hayModulo = false;
    Serial.printf("[i2c]   %s (GPIO%d) %s\n", pin == BME_SDA ? "SDA" : "SCL", pin, estado);
  }
  if (hayModulo) {
    Wire.begin(BME_SCL, BME_SDA);   // ¿cables cruzados?
    Wire.setTimeOut(20);
    const String cruzados = escanearI2c();
    Wire.end();
    Wire.begin(BME_SDA, BME_SCL);
    Wire.setTimeOut(20);
    const String encontrados = escanearI2c();
    if (encontrados.length() > 0) {
      Serial.printf("[i2c]   en el bus responden:%s (ninguno es un BME280)\n", encontrados.c_str());
    } else if (cruzados.length() > 0) {
      Serial.printf("[i2c]   con SDA y SCL invertidos responden:%s -> los cables están cruzados\n", cruzados.c_str());
    } else {
      Serial.println("[i2c]   las líneas tienen pull-up pero nadie contesta: ¿CSB a GND (modo SPI)?");
    }
  } else {
    Wire.begin(BME_SDA, BME_SCL);
  }
  Wire.setTimeOut(50);
}

void iniciarI2c(bool invertido) {
  Wire.end();
  Wire.begin(invertido ? BME_SCL : BME_SDA, invertido ? BME_SDA : BME_SCL);
  Wire.setTimeOut(50);
}

// Prueba SDA/SCL como dice el cableado y, si no contesta, al revés: con los
// cables cruzados igual funciona y el log lo avisa.
void buscarBme() {
  for (const bool invertido : {false, true}) {
    iniciarI2c(invertido);
    for (const uint8_t direccion : {0x76, 0x77}) {
      const uint8_t id = idChip(direccion);
      if (id == 0) continue;
      // Muchos módulos vendidos como BME280 traen un BMP280, que no mide humedad.
      if (id == 0x58) {
        Serial.printf("[bme]   en 0x%02X hay un BMP280 (sin humedad), no un BME280\n", direccion);
        iniciarI2c(false);
        return;
      }
      if (id != 0x60) {
        Serial.printf("[bme]   en 0x%02X responde un chip con ID 0x%02X: no es un BME280\n", direccion, id);
        iniciarI2c(false);
        return;
      }
      if (!bme.begin(direccion, &Wire)) continue;
      // Modo forzado a 1x: mide solo cuando se le pide. Midiendo en continuo el
      // sensor se calienta solo y marca temperatura de más.
      bme.setSampling(Adafruit_BME280::MODE_FORCED, Adafruit_BME280::SAMPLING_X1, Adafruit_BME280::SAMPLING_X1,
                      Adafruit_BME280::SAMPLING_X1, Adafruit_BME280::FILTER_OFF);
      bmeOk = true;
      Serial.printf("[bme]   BME280 en 0x%02X%s\n", direccion,
                    invertido ? " con SDA y SCL cruzados: se usan así" : "");
      return;
    }
  }
  iniciarI2c(false);
  Serial.printf("[bme]   no responde en 0x76 ni 0x77: revisar VCC -> 3V3, GND, SDA -> GPIO%d, SCL -> GPIO%d\n",
                BME_SDA, BME_SCL);
  diagnosticarI2c();
}

// Una lectura cada 2 s, una por bloque. Sin sensor se busca cada 10 s, así
// que se puede conectar con la placa encendida.
void leerBme() {
  if (!bmeOk) {
    if (ultimoBuscarBme != 0 && millis() - ultimoBuscarBme < 10000) return;
    ultimoBuscarBme = millis();
    buscarBme();
    if (!bmeOk) return;
  }
  if (millis() - ultimoBme < 2000) return;
  ultimoBme = millis();
  const bool medido = bme.takeForcedMeasurement();
  const float t = bme.readTemperature(), h = bme.readHumidity(), p = bme.readPressure() / 100.0f;
  // Si el sensor perdió la alimentación un instante vuelve a su configuración
  // de fábrica y la humedad sale NaN: se descarta y se lo vuelve a configurar.
  if (!medido || !(t > -40 && t < 85) || !(h >= 0 && h <= 100) || !(p > 300 && p < 1100)) {
    Serial.println("[bme]   lectura inválida: se vuelve a buscar el sensor");
    bmeOk = false;
    ambTemp = ambHr = ambPresion = NAN;
    return;
  }
  // Un BME280 que perdió la alimentación un instante vuelve a fábrica y la
  // librería calcula 23,63 °C · 74,29 % · 717,86 hPa: plausibles e inventados
  // (visto también en Prognos). Tres lecturas idénticas seguidas = sensor pegado.
  static float tAnterior = NAN, hAnterior = NAN, pAnterior = NAN;
  static int iguales = 0;
  iguales = (t == tAnterior && h == hAnterior && p == pAnterior) ? iguales + 1 : 0;
  tAnterior = t;
  hAnterior = h;
  pAnterior = p;
  if ((fabsf(p - 717.86f) < 0.5f && fabsf(t - 23.63f) < 0.1f) || iguales >= 2) {
    Serial.printf("[bme]   se RESETEÓ o quedó pegado (%.2f °C · %.2f %% · %.2f hPa): se reconfigura\n", t, h, p);
    bmeOk = false;
    iguales = 0;
    ambTemp = ambHr = ambPresion = NAN;
    return;
  }
  ambTemp = t;
  ambHr = h;
  ambPresion = p;
}

// ── LED ─────────────────────────────────────────────────────────────────────
// Corre dentro de mqtt.loop(), en la misma tarea que publicar(): comparten el
// contexto AES sin pisarse. Lo que no descifra con la clave se ignora.
void alRecibir(char*, uint8_t* datos, unsigned int largo) {
  if (largo != LARGO_ESTADO || memcmp(datos, MAGIA_ESTADO, sizeof(MAGIA_ESTADO)) != 0) return;
  const uint8_t* nonce = datos + sizeof(MAGIA_ESTADO);
  const uint8_t* cifrado = nonce + 12;
  uint8_t claro[5];
  if (mbedtls_gcm_auth_decrypt(&gcm, sizeof(claro), nonce, 12, MAGIA_ESTADO, sizeof(MAGIA_ESTADO),
                               cifrado + sizeof(claro), 16, cifrado, claro) != 0) return;
  if (claro[0] > SUPERA) return;
  if (claro[0] != veredicto || ultimoVeredicto == 0) {
    static const char* nombres[] = {"midiendo", "dentro del límite", "cerca del límite", "SUPERA el límite"};
    Serial.printf("[led]   %s\n", nombres[claro[0]]);
  }
  veredicto = claro[0];
  ultimoVeredicto = millis();
}

// Azul fijo = dentro · amarillo = cerca · rojo = supera · azul parpadeando
// rápido = el PC todavía junta el primer medio minuto · azul parpadeando lento
// = no llega veredicto del PC.
// Modos de los LED, por la consola serie:
//   "led nivel" (por defecto)  según el dB(A) que mide la placa y los umbrales
//   "led veredicto"            según el DS 38 que calcula el PC (LAeq de 1 min)
//   "led rojo|amarillo|azul"   fijo, para probar el cableado
//   "umbral 60 70"             dB(A) desde donde se pasa a amarillo y a rojo
//   "cal -15"                  dB que se suman al nivel de la placa
enum ModoLed : uint8_t { POR_NIVEL, POR_VEREDICTO, FIJO };
volatile ModoLed modoLed = POR_NIVEL;
volatile uint8_t ledFijo = LED_ROJO;
String comando;

void ayudaComandos() {
  Serial.println("[cmd]   led nivel | led veredicto | led rojo | led amarillo | led azul | umbral <amarillo> <rojo> | cal <dB>");
}

void leerComandos() {
  while (Serial.available()) {
    const char c = Serial.read();
    if (c != '\n' && c != '\r') {
      if (comando.length() < 40) comando += c;
      continue;
    }
    comando.trim();
    float a, b;
    if (comando == "led nivel" || comando == "led auto") {
      modoLed = POR_NIVEL;
      Serial.printf("[led]   según el nivel: azul < %.0f ≤ amarillo < %.0f ≤ rojo dB(A)\n", umbralAmarillo, umbralRojo);
    } else if (comando == "led veredicto") {
      modoLed = POR_VEREDICTO;
      Serial.println("[led]   según el veredicto DS 38 del PC");
    } else if (comando == "led rojo" || comando == "led amarillo" || comando == "led azul") {
      ledFijo = comando == "led rojo" ? LED_ROJO : comando == "led amarillo" ? LED_AMARILLO : LED_AZUL;
      modoLed = FIJO;
      Serial.printf("[led]   fijo en %s\n", comando.substring(4).c_str());
    } else if (sscanf(comando.c_str(), "umbral %f %f", &a, &b) == 2 && a < b) {
      umbralAmarillo = a;
      umbralRojo = b;
      Serial.printf("[led]   umbrales: amarillo desde %.1f, rojo desde %.1f dB(A)\n", a, b);
    } else if (sscanf(comando.c_str(), "cal %f", &a) == 1) {
      calibracionDb = a;
      Serial.printf("[led]   calibración de la placa %+.1f dB\n", a);
    } else if (comando == "via usb") {
      ultimoPuente = millis();
    } else if (comando == "via wifi") {
      ultimoPuente = 0;
    } else if (comando.length() > 0) {
      ayudaComandos();
    }
    comando = "";
  }
}

// 0 azul · 1 amarillo · 2 rojo. Subir de color es inmediato; bajar exige
// quedar HISTERESIS_DB bajo el umbral y que haya pasado SOSTENER_MS.
uint8_t colorPorNivel(float nivel) {
  static uint8_t actual = 0;
  static uint32_t sostenerHasta = 0;
  if (isnan(nivel)) return 0;
  const uint8_t objetivo = nivel >= umbralRojo ? 2 : nivel >= umbralAmarillo ? 1 : 0;
  if (objetivo > actual) {
    actual = objetivo;
    sostenerHasta = millis() + SOSTENER_MS;
  } else if (objetivo < actual && millis() > sostenerHasta) {
    const float umbralActual = actual == 2 ? umbralRojo : umbralAmarillo;
    if (nivel < umbralActual - HISTERESIS_DB) actual = objetivo;
  }
  return actual;
}

// Tarea propia: loop() puede quedarse segundos esperando a la red y los LED
// no se congelan. También atiende los comandos.
void tareaLeds(void*) {
  static const char* nombres[] = {"azul", "amarillo", "rojo"};
  uint8_t anterior = 255;
  uint32_t ultimoLog = 0;
  for (;;) {
    leerComandos();
    bool azul = false, amarillo = false, rojo = false;
    if (modoLed == FIJO) {
      azul = ledFijo == LED_AZUL;
      amarillo = ledFijo == LED_AMARILLO;
      rojo = ledFijo == LED_ROJO;
    } else if (modoLed == POR_NIVEL) {
      const uint8_t color = colorPorNivel(nivelDba);
      azul = color == 0;
      amarillo = color == 1;
      rojo = color == 2;
      if (color != anterior || millis() - ultimoLog > 5000) {
        Serial.printf("[nivel] %.1f dB(A) · %s\n", nivelDba, nombres[color]);
        anterior = color;
        ultimoLog = millis();
      }
    } else {
      const bool vigente = ultimoVeredicto != 0 && millis() - ultimoVeredicto < VEREDICTO_VIGENTE_MS;
      if (!vigente) azul = (millis() / 1000) % 2;
      else if (veredicto == MIDIENDO) azul = (millis() / 250) % 2;
      else if (veredicto == DENTRO) azul = true;
      else if (veredicto == CERCA) amarillo = true;
      else rojo = true;
    }
    digitalWrite(LED_AZUL, azul);
    digitalWrite(LED_AMARILLO, amarillo);
    digitalWrite(LED_ROJO, rojo);
    vTaskDelay(pdMS_TO_TICKS(50));
  }
}

// El BME280 va en su propia tarea: un bus I2C trabado (cables movidos con la
// placa encendida) frenaba loop() y con eso el envío del audio.
void tareaBme(void*) {
  for (;;) {
    const uint32_t t0 = millis();
    leerBme();
    const uint32_t ms = millis() - t0;
    if (ms > 500) Serial.printf("[bme]   el bus I2C tardó %lu ms en responder\n", static_cast<unsigned long>(ms));
    vTaskDelay(pdMS_TO_TICKS(200));
  }
}

// ── Red ─────────────────────────────────────────────────────────────────────
bool levantarRed() {
  if (WiFi.status() == WL_CONNECTED) return true;
  Serial.printf("[wifi]  conectando a %s", WIFI_SSID);
  // Un begin() con una conexión todavía en curso falla ("sta is connecting"):
  // se corta la anterior antes de empezar otra.
  WiFi.disconnect(true);
  delay(100);
  WiFi.mode(WIFI_STA);
  // Con el ahorro de energía la radio duerme entre beacons y los ACK del TCP
  // llegan tarde: con el broker a ~200 ms, un bloque no alcanzaba a salir en 2 s.
  WiFi.setSleep(false);
  WiFi.begin(WIFI_SSID, WIFI_PASS);
  // Menos potencia = picos de corriente más bajos al transmitir. Con el
  // hotspot a pocos metros sobra señal.
  WiFi.setTxPower(WIFI_POWER_11dBm);
  for (int i = 0; i < 30 && WiFi.status() != WL_CONNECTED; i++) {
    delay(500);
    Serial.print(".");
  }
  if (WiFi.status() != WL_CONNECTED) {
    Serial.printf("\n[wifi]  no conectó (estado %d): revisar WIFI_SSID/WIFI_PASS (la red tiene que ser de 2,4 GHz)\n",
                  WiFi.status());
    return false;
  }
  Serial.printf(" ok · IP %s · RSSI %d dBm · AP %s canal %d\n", WiFi.localIP().toString().c_str(), WiFi.RSSI(),
                WiFi.BSSIDstr().c_str(), WiFi.channel());
  return true;
}

String idCliente() {
  char id[32];
  snprintf(id, sizeof(id), "ruido-max9814-%08lx", static_cast<unsigned long>(ESP.getEfuseMac() >> 16));
  return id;
}

bool conectarMqtt() {
  Serial.printf("[mqtt]  conectando a %s:%d", MQTT_HOST, MQTT_PORT);
  const uint32_t t0 = millis();
  if (!mqtt.connect(idCliente().c_str())) {
    IPAddress ip;
    const bool resuelto = WiFi.hostByName(MQTT_HOST, ip);
    Serial.printf(" falló (estado %d) · DNS %s · RSSI %d dBm\n", mqtt.state(),
                  resuelto ? ip.toString().c_str() : "no resuelve", WiFi.RSSI());
    return false;
  }
  Serial.printf(" ok en %lu ms\n", static_cast<unsigned long>(millis() - t0));
  if (!mqtt.subscribe(MQTT_TOPICO "/estado")) Serial.println("[mqtt]  no se pudo suscribir al veredicto: los LED no van a cambiar");
  return true;
}

// Arma en `mensaje` el bloque cifrado, para MQTT o para el puente USB.
bool cifrar(const Bloque* b) {
  memcpy(mensaje, MAGIA, sizeof(MAGIA));
  esp_fill_random(mensaje + OFF_NONCE, 12);
  const int r = mbedtls_gcm_crypt_and_tag(&gcm, MBEDTLS_GCM_ENCRYPT, sizeof(Bloque), mensaje + OFF_NONCE, 12,
                                          MAGIA, sizeof(MAGIA), reinterpret_cast<const uint8_t*>(b),
                                          mensaje + OFF_CIFRADO, 16, mensaje + OFF_CIFRADO + sizeof(Bloque));
  if (r != 0) Serial.printf("[!!]    AES-GCM falló (%d)\n", r);
  return r == 0;
}

uint8_t mensajeNiveles[LARGO_NIVELES];
Cabecera nivelesPendientes[N_NIVELES_PENDIENTES];
int nivelesInicio = 0, nivelesCantidad = 0;
uint32_t nivelesDescartados = 0;

bool publicarNiveles(const Cabecera* cab) {
  memcpy(mensajeNiveles, MAGIA_NIVELES, sizeof(MAGIA_NIVELES));
  esp_fill_random(mensajeNiveles + 3, 12);
  if (mbedtls_gcm_crypt_and_tag(&gcm, MBEDTLS_GCM_ENCRYPT, sizeof(Cabecera), mensajeNiveles + 3, 12, MAGIA_NIVELES,
                                sizeof(MAGIA_NIVELES), reinterpret_cast<const uint8_t*>(cab), mensajeNiveles + 15,
                                16, mensajeNiveles + 15 + sizeof(Cabecera)) != 0) return false;
  return mqtt.publish(MQTT_TOPICO, mensajeNiveles, LARGO_NIVELES);
}

// Deja la cabecera (los niveles) de un bloque para mandarla cuando se pueda.
void guardarCabecera(const Cabecera& cab) {
  if (nivelesCantidad == N_NIVELES_PENDIENTES) {   // llena: se pisa la más vieja
    nivelesInicio = (nivelesInicio + 1) % N_NIVELES_PENDIENTES;
    nivelesCantidad--;
    nivelesDescartados++;
  }
  nivelesPendientes[(nivelesInicio + nivelesCantidad) % N_NIVELES_PENDIENTES] = cab;
  nivelesCantidad++;
}

// Manda hasta 10 cabeceras pendientes por vuelta de loop(). false si la red falló.
bool publicarNivelesPendientes() {
  for (int i = 0; i < 10 && nivelesCantidad > 0; i++) {
    const Cabecera& cab = nivelesPendientes[nivelesInicio];
    if (!publicarNiveles(&cab)) {
      Serial.printf("[!!]    falló el envío de niveles del bloque #%lu (%d pendientes)\n",
                    static_cast<unsigned long>(cab.seq), nivelesCantidad);
      return false;
    }
    nivelesInicio = (nivelesInicio + 1) % N_NIVELES_PENDIENTES;
    nivelesCantidad--;
    enviados++;
    ultimoTx = millis();
  }
  return true;
}

bool publicar(const Bloque* b) {
  if (!cifrar(b)) return false;
  // En trozos de 1 KB, como ruido-lte: de una vez, con segmentos TCP del tamaño
  // máximo, el envío se trababa en la red del evento después de los primeros
  // ~5,7 KB (los paquetes chicos pasaban y los grandes no).
  if (!mqtt.beginPublish(MQTT_TOPICO, LARGO_MENSAJE, false)) {
    Serial.printf("[!!]    beginPublish falló (estado %d)\n", mqtt.state());
    return false;
  }
  // write() de NetworkClient reintenta 10 veces seguidas sin esperar y se
  // rinde con el buffer TCP lleno: con el broker a 200-400 ms (hotspot, o la
  // red del evento de noche) abandonaba antes de que volvieran los ACK. Acá se
  // reintenta con pausas hasta ENVIO_MAX_MS.
  const uint32_t inicio = millis();
  for (size_t enviado = 0; enviado < LARGO_MENSAJE;) {
    const size_t n = min(TROZO_TCP, LARGO_MENSAJE - enviado);
    const size_t escrito = mqtt.write(mensaje + enviado, n);
    if (escrito > 0) {
      enviado += escrito;
      continue;
    }
    if (!red.connected() || millis() - inicio > ENVIO_MAX_MS) {
      Serial.printf("[!!]    se escribieron %u de %u bytes en %lu ms · heap %u\n", static_cast<unsigned>(enviado),
                    static_cast<unsigned>(LARGO_MENSAJE), static_cast<unsigned long>(millis() - inicio),
                    static_cast<unsigned>(ESP.getFreeHeap()));
      return false;
    }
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
  Serial.begin(BAUDIOS_CONSOLA);
  delay(500);
  Serial.println("\nMonitor de ruido WiFi · ESP32 DevKit V1 + MAX9814");
  Serial.printf("[cfg]   broker %s:%d · tópico %s · bloque %lu ms a %lu Hz (%u bytes)\n", MQTT_HOST, MQTT_PORT,
                MQTT_TOPICO, static_cast<unsigned long>(BLOQUE_MS), static_cast<unsigned long>(ADC_HZ),
                static_cast<unsigned>(LARGO_MENSAJE));

  uint8_t clave[16];
  if (!leerClave(clave)) {
    Serial.println("[!!]    CLAVE_AES_HEX debe tener 32 caracteres hexadecimales: revisar secrets.h");
    for (;;) delay(1000);
  }
  mbedtls_gcm_init(&gcm);
  mbedtls_gcm_setkey(&gcm, MBEDTLS_CIPHER_ID_AES, clave, 128);

  // Los bloques se reservan antes de levantar el WiFi, que también pide RAM.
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

  buscarBme();
  ultimoBuscarBme = millis();

  if (!iniciarAdc()) {
    Serial.println("[!!]    el ADC por DMA no arrancó");
    for (;;) delay(1000);
  }
  xTaskCreatePinnedToCore(tareaAudio, "audio", 4096, nullptr, 5, &tareaAudioId, 0);
  xTaskCreatePinnedToCore(tareaBme, "bme", 4096, nullptr, 1, nullptr, 0);
  xTaskCreatePinnedToCore(tareaLeds, "leds", 4096, nullptr, 2, nullptr, 0);

  // Prueba al encender: rojo, amarillo y azul medio segundo cada uno, para ver
  // que los tres están bien cableados aunque todavía no haya veredicto.
  for (const uint8_t pin : {LED_ROJO, LED_AMARILLO, LED_AZUL}) {
    pinMode(pin, OUTPUT);
    digitalWrite(pin, HIGH);
    delay(500);
    digitalWrite(pin, LOW);
  }

  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(alRecibir);
  mqtt.setKeepAlive(30);
  mqtt.setSocketTimeout(15);

  // Si loop() se cuelga (por ejemplo el bus I2C trabado al mover cables con la
  // placa encendida), el perro guardián la reinicia. 30 s cubren lo más largo
  // que puede tardar legítimamente: conectar al WiFi o un envío lento.
  esp_task_wdt_config_t perro = {};
  perro.timeout_ms = 30000;
  perro.trigger_panic = true;
  if (esp_task_wdt_reconfigure(&perro) != ESP_OK) esp_task_wdt_init(&perro);
  enableLoopWDT();
}

const char* motivoReinicio() {
  switch (esp_reset_reason()) {
    case ESP_RST_POWERON: return "encendido";
    case ESP_RST_EXT: return "botón EN";
    case ESP_RST_SW: return "software (subida de firmware)";
    case ESP_RST_PANIC: return "excepción";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT: return "perro guardián (loop colgado)";
    case ESP_RST_BROWNOUT: return "caída de voltaje (brownout)";
    default: return "otro";
  }
}

bool redOk = false;
uint32_t soloNivelesDesde = 0;   // 0 = se intenta con audio

bool porUsb() { return ultimoPuente != 0 && millis() - ultimoPuente < PUENTE_VIGENTE_MS; }

bool grabandoUsb = false;

// Por el cable: captura continua (se pide el siguiente apenas llega uno).
void cicloUsb() {
  if (!usbActivo) {
    mqtt.disconnect();
    WiFi.disconnect(true);
    WiFi.mode(WIFI_OFF);
    usbActivo = true;
    Serial.println("[usb]   el audio sale por el cable, continuo; WiFi apagado");
  }
  if (!grabandoUsb) {
    pedirBloque();
    grabandoUsb = true;
  }
  Bloque* b;
  if (xQueueReceive(colaListos, &b, pdMS_TO_TICKS(50)) != pdTRUE) return;
  pedirBloque();   // el siguiente se graba mientras este sale
  if (cifrar(b)) {
    const uint8_t marca[LARGO_MARCA_USB] = {0x00, 0xFF, 'A', 'U', LARGO_MENSAJE & 0xFF, LARGO_MENSAJE >> 8};
    memcpy(trama, marca, sizeof(marca));
    Serial.write(trama, sizeof(trama));
    enviados++;
    ultimoTx = millis();
  }
  xQueueSend(colaLibres, &b, 0);
}

void dejarUsb() {
  usbActivo = false;
  redOk = false;
  // Si quedó un bloque grabándose, se recoge para no dejar la cola sin libres.
  Bloque* b;
  if (grabandoUsb && xQueueReceive(colaListos, &b, pdMS_TO_TICKS(BLOQUE_MS + 1000)) == pdTRUE) xQueueSend(colaLibres, &b, 0);
  grabandoUsb = false;
  Serial.println("[usb]   sin noticias del puente: se vuelve al WiFi");
}

uint32_t ultimoIntentoRed = 0, ultimoIntentoMqtt = 0, ultimoEstado = 0, ultimoMic = 0;
uint32_t msEnvioTotal = 0, muestrasAntes = 0, msAntes = 0;
int fallosMqtt = 0, fallosWifi = 0;

// Mientras no salen bloques, el micrófono se informa igual cada 5 s.
void reportarMic() {
  if (millis() - ultimoTx < 5000 || millis() - ultimoMic < 5000) return;
  ultimoMic = millis();
  if (micBloques == 0) {
    Serial.println("[mic]   arrancando...");
  } else if (micMudo) {
    Serial.printf("[mic]   SIN SEÑAL · reposo %.0f mV (se espera ~1250) · revisar VDD -> 3V3, GND, OUT -> GPIO%d\n",
                  micReposoMv, PIN_MIC);
  } else {
    Serial.printf("[mic]   OK · reposo %.0f mV · %.1f dBV sin ponderar · ADC saturado %u · sin red: el audio no sale\n",
                  micReposoMv, micDbv, micSaturadas);
  }
}

// Una sola oportunidad de conectar por llamada; respeta los tiempos de espera
// entre intentos. true si el broker está conectado.
bool conectar() {
  if (redOk && WiFi.status() != WL_CONNECTED) redOk = false;
  if (!redOk) {
    // Reintentos cada vez más espaciados: los AP del evento (Cisco) dejan
    // afuera por un rato a un cliente que se reconecta demasiadas veces.
    const uint32_t espera = min(60000UL, 5000UL << min(fallosWifi, 4));
    if (ultimoIntentoRed != 0 && millis() - ultimoIntentoRed < espera) return false;
    ultimoIntentoRed = millis();
    redOk = levantarRed();
    fallosWifi = redOk ? 0 : fallosWifi + 1;
    if (!redOk) return false;
  }
  if (mqtt.connected()) return true;
  if (ultimoIntentoMqtt != 0 && millis() - ultimoIntentoMqtt < 5000) return false;
  ultimoIntentoMqtt = millis();
  if (conectarMqtt()) {
    fallosMqtt = 0;
    return true;
  }
  if (++fallosMqtt >= 3) {   // tres seguidos: el WiFi puede estar asociado pero sin tráfico
    Serial.println("[wifi]  3 fallos seguidos con el broker: se reconecta el WiFi");
    fallosMqtt = 0;
    redOk = false;
    WiFi.disconnect();
  }
  return false;
}

// Pausa que igual atiende al broker (pings, veredicto de los LED).
void pausa(uint32_t ms) {
  const uint32_t inicio = millis();
  while (millis() - inicio < ms) {
    if (mqtt.connected()) mqtt.loop();
    delay(10);
  }
}

void enviarBloque(const Bloque* b) {
  if (!conectar()) {   // sin red: los niveles quedan para después
    guardarCabecera(b->cab);
    return;
  }
  mqtt.loop();
  // Lo pendiente sale antes que lo nuevo.
  if (nivelesCantidad > 0 && !publicarNivelesPendientes()) {
    red.stop();
    guardarCabecera(b->cab);
    return;
  }
  const bool soloNiveles = soloNivelesDesde != 0 && millis() - soloNivelesDesde < SOLO_NIVELES_MS;
  if (soloNiveles) {
    guardarCabecera(b->cab);
    if (!publicarNivelesPendientes()) red.stop();
    return;
  }
  const uint32_t t0 = millis();
  if (!publicar(b)) {
    Serial.printf("[!!]    falló el envío del bloque #%lu\n", static_cast<unsigned long>(b->cab.seq));
    soloNivelesDesde = millis();
    Serial.println("[tx]    el audio no pasa por esta red: solo niveles por 10 min, después se vuelve a probar");
    red.stop();   // el stream MQTT quedó a medias: hay que abrir otro
    guardarCabecera(b->cab);
    return;
  }
  const uint32_t ms = millis() - t0;
  ultimoTx = millis();
  enviados++;
  msEnvioTotal += ms;
  Serial.printf("[tx]    #%lu · %u B en %lu ms · %.1f dBV · ADC sat %u%s\n", static_cast<unsigned long>(b->cab.seq),
                static_cast<unsigned>(LARGO_MENSAJE), static_cast<unsigned long>(ms), b->cab.dbv_z, b->cab.saturadas,
                (b->cab.flags & FLAG_MIC_MUDO) ? " · MIC SIN SEÑAL" : "");
}

// Muestrear con la radio dormida → pausa → enviar con la radio despierta → pausa.
void cicloWifi() {
  WiFi.setSleep(true);
  pedirBloque();
  Bloque* b;
  const uint32_t inicio = millis();
  while (xQueueReceive(colaListos, &b, pdMS_TO_TICKS(100)) != pdTRUE) {
    if (mqtt.connected()) mqtt.loop();
    if (millis() - inicio > BLOQUE_MS + 3000) {
      Serial.println("[!!]    el ADC no entregó el bloque a tiempo");
      return;
    }
  }
  pausa(PAUSA_MS);
  WiFi.setSleep(false);
  enviarBloque(b);
  xQueueSend(colaLibres, &b, 0);
  pausa(PAUSA_MS);
}

void loop() {
  reportarMic();

  if (millis() - ultimoEstado > 30000) {
    const uint32_t ahora = millis(), muestras = muestrasLeidas;
    const float hz = msAntes ? (muestras - muestrasAntes) * 1000.0f / (ahora - msAntes) : 0;
    muestrasAntes = muestras;
    msAntes = ahora;
    ultimoEstado = ahora;
    Serial.printf("[estado] arrancó por %s hace %lu s · WiFi %s (%d dBm) · ADC %.0f muestras/s en promedio · enviados %lu · envío medio %lu ms · niveles pendientes %d · heap %u\n",
                  motivoReinicio(), static_cast<unsigned long>(ahora / 1000),
                  WiFi.status() == WL_CONNECTED ? "ok" : "caído", WiFi.RSSI(), hz, static_cast<unsigned long>(enviados),
                  static_cast<unsigned long>(enviados ? msEnvioTotal / enviados : 0), nivelesCantidad,
                  static_cast<unsigned>(ESP.getFreeHeap()));
    if (bmeOk) Serial.printf("[bme]   %.1f °C · %.0f %% HR · %.1f hPa\n", ambTemp, ambHr, ambPresion);
  }

  if (porUsb()) {
    cicloUsb();
    return;
  }
  if (usbActivo) dejarUsb();
  cicloWifi();
}
