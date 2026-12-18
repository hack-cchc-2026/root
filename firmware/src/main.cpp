// StockSense firmware — LILYGO T-SIM7670G-S3
// Skeleton only. See docs/02-hardware.md for pinout and calibration.
#include <Arduino.h>

void setup() {
  Serial.begin(115200);
  // TODO: init 3x HX711 (tare + scale factor per tray)
  // TODO: init RC522 over SPI
  // TODO: init 4G modem and network
}

void loop() {
  // TODO: read RFID card, remember last UID
  // TODO: read each scale, detect stable weight change
  // TODO: POST JSON to backend /api/readings with DEVICE_TOKEN
}
