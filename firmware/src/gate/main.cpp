// ObraPulse gate: LILYGO T-SIM7670G-S3 + RC522.
// F1: read the card UID. F3: send it to POST /api/arrivals over HTTPS.
// Network: WiFi by default (env gate, demo in the basement); 4G with -DGATE_USE_4G
// (env gate-4g, a real site without WiFi).
#include <Arduino.h>
#include <SPI.h>
#include <MFRC522.h>

#include "board.h"

#ifdef GATE_USE_4G
#include <TinyGsmClient.h>
#include "modem_power.h"
#else
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include "root_ca.h"
#endif

#if __has_include("secrets.h")
#include "secrets.h"
#else
#error "Copy include/secrets.example.h to include/secrets.h and fill in GATE_TOKEN"
#endif

static MFRC522 rfid(RC522_SS_PIN, RC522_RST_PIN);

// The same card read again before this much time passes without seeing it is the same
// pass (a card at the edge of the field gets read over and over).
static const unsigned long REPEAT_WINDOW_MS = 2500;
static String lastUid;
static unsigned long lastSeenMs = 0;

// Uppercase hex without separators, as POST /api/arrivals expects (e.g. 04A1B2C3).
static String uidToHex(const MFRC522::Uid &uid) {
  static const char digits[] = "0123456789ABCDEF";
  String out;
  out.reserve(uid.size * 2);
  for (byte i = 0; i < uid.size; i++) {
    out += digits[uid.uidByte[i] >> 4];
    out += digits[uid.uidByte[i] & 0x0F];
  }
  return out;
}

static void startRfid() {
  SPI.begin(RC522_SCK_PIN, RC522_MISO_PIN, RC522_MOSI_PIN, RC522_SS_PIN);
  rfid.PCD_Init();
  delay(10);
  const byte version = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  if (version == 0x00 || version == 0xFF) {
    Serial.println("RC522 no responde: revisar cableado y alimentacion 3V3");
  } else {
    Serial.printf("RC522 OK (version 0x%02X)\n", version);
  }
}

static String arrivalsUrl() { return String(API_BASE_URL) + "/api/arrivals"; }

static String arrivalBody(const String &uid) {
  return String("{\"gate\":\"") + GATE_ID + "\",\"uid\":\"" + uid + "\"}";
}

#ifdef GATE_USE_4G
static TinyGsm modem(Serial1);

// SIM ready, registered on LTE and data session open. Blocks until done.
static void connectNetwork() {
  Serial.println("Encendiendo modem...");
  startModem(modem, Serial1);

  Serial.print("SIM...");
  while (modem.getSimStatus() != SIM_READY) {
    Serial.print('.');
    delay(1000);
  }
  Serial.println(" lista");

  if (strlen(NETWORK_APN) > 0) modem.setNetworkAPN(NETWORK_APN);

  Serial.println("Registrando en la red...");
  RegStatus status = modem.getRegistrationStatus();
  while (status != REG_OK_HOME && status != REG_OK_ROAMING) {
    if (status == REG_DENIED) Serial.println("  rechazado: revisar APN");
    Serial.printf("  senal %d (99 = sin senal: revisar antena LTE)\n", modem.getSignalQuality());
    delay(5000);
    status = modem.getRegistrationStatus();
  }
  Serial.println(status == REG_OK_ROAMING ? "  registrado (roaming)" : "  registrado");

  while (!modem.setNetworkActive(NETWORK_APN)) {
    Serial.println("No se pudo abrir la sesion de datos, reintento en 3 s");
    delay(3000);
  }
  Serial.printf("4G OK, IP %s\n", modem.getLocalIP().c_str());
}

static bool networkUp() { return modem.isNetworkConnected(); }

// POST with the modem's built-in HTTPS client. Returns the HTTP status or -1 if the
// request did not reach the server.
static int postArrival(const String &uid) {
  if (!modem.https_begin()) return -1;
  int status = -1;
  // The modem keeps a single custom header (USERDATA): it must be Authorization,
  // so no User-Agent or other extra headers after it.
  if (modem.https_set_url(arrivalsUrl()) && modem.https_set_content_type("application/json") &&
      modem.https_add_header("Authorization", String("Bearer ") + GATE_TOKEN)) {
    status = modem.https_post(arrivalBody(uid));
    if (status > 0) Serial.printf("  %s\n", modem.https_body().c_str());
  }
  modem.https_end();
  return status;
}

#else

// Joins the WiFi network. Blocks until connected; WiFi reconnects by itself afterwards.
static void connectNetwork() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.printf("WiFi %s", WIFI_SSID);
  unsigned long waited = 0;
  while (WiFi.status() != WL_CONNECTED) {
    Serial.print('.');
    delay(500);
    waited += 500;
    if (waited % 20000 == 0) Serial.print(" [revisar SSID, clave y que sea 2,4 GHz] ");
  }
  Serial.printf(" OK, IP %s, RSSI %d dBm\n", WiFi.localIP().toString().c_str(), WiFi.RSSI());
}

static bool networkUp() { return WiFi.status() == WL_CONNECTED; }

// POST over WiFi; the server certificate is checked against ROOT_CAS. Returns the
// HTTP status, or a negative HTTPClient error if the request did not reach the server.
static int postArrival(const String &uid) {
  WiFiClientSecure tls;
  tls.setCACert(ROOT_CAS);
  HTTPClient http;
  if (!http.begin(tls, arrivalsUrl())) return -1;
  http.setTimeout(10000);
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", String("Bearer ") + GATE_TOKEN);
  const int status = http.POST(arrivalBody(uid));
  if (status > 0) {
    Serial.printf("  %s\n", http.getString().c_str());
  } else {
    Serial.printf("  error: %s\n", http.errorToString(status).c_str());
  }
  http.end();
  return status;
}
#endif

void setup() {
  Serial.begin(115200);
  // USB CDC: give the serial monitor a moment to attach so the banner is not lost.
  const unsigned long start = millis();
  while (!Serial && millis() - start < 3000) delay(10);

  startRfid();
  connectNetwork();
  Serial.printf("Porton %s listo. Acerca una tarjeta.\n", GATE_ID);
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) {
    delay(50);
    return;
  }
  const String uid = uidToHex(rfid.uid);
  // Halt the card: it is read again only after it leaves the field and comes back.
  rfid.PICC_HaltA();

  const unsigned long now = millis();
  const bool repeated = uid == lastUid && now - lastSeenMs < REPEAT_WINDOW_MS;
  lastUid = uid;
  lastSeenMs = now;
  if (repeated) return;

  Serial.printf("UID %s -> POST /api/arrivals\n", uid.c_str());
  if (!networkUp()) {
    Serial.println("  sin red: llegada no enviada");
    return;
  }
  const unsigned long sentAt = millis();
  const int status = postArrival(uid);
  Serial.printf("  HTTP %d en %lu ms\n", status, millis() - sentAt);
}
