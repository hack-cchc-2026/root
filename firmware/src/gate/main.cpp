// ObraPulse gate: LILYGO T-SIM7670G-S3 + RC522.
// F1: read the card UID and print it over serial.
#include <Arduino.h>
#include <SPI.h>
#include <MFRC522.h>

#include "board.h"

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

void setup() {
  Serial.begin(115200);
  // USB CDC: give the serial monitor a moment to attach so the banner is not lost.
  const unsigned long start = millis();
  while (!Serial && millis() - start < 3000) delay(10);

  SPI.begin(RC522_SCK_PIN, RC522_MISO_PIN, RC522_MOSI_PIN, RC522_SS_PIN);
  rfid.PCD_Init();
  delay(10);

  const byte version = rfid.PCD_ReadRegister(MFRC522::VersionReg);
  if (version == 0x00 || version == 0xFF) {
    Serial.println("RC522 no responde: revisar cableado y alimentacion 3V3");
  } else {
    Serial.printf("RC522 OK (version 0x%02X). Acerca una tarjeta.\n", version);
  }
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

  Serial.printf("UID %s\n", uid.c_str());
}
