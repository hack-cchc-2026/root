#pragma once
// SIM7670G power-on, shared by the gate and gnss programs.
// Sequence from LILYGO's examples for the T-SIM7670G-S3.
#include <Arduino.h>

#include "board.h"

inline void pulsePwrKey() {
  digitalWrite(MODEM_PWRKEY_PIN, LOW);
  delay(100);
  digitalWrite(MODEM_PWRKEY_PIN, HIGH);
  delay(MODEM_POWERON_PULSE_MS);
  digitalWrite(MODEM_PWRKEY_PIN, LOW);
}

// Resets and powers the modem, opens Serial1 to it and waits until it answers AT.
template <typename Modem>
void startModem(Modem &modem, HardwareSerial &serialAT) {
  pinMode(MODEM_RESET_PIN, OUTPUT);
  digitalWrite(MODEM_RESET_PIN, !MODEM_RESET_LEVEL);
  delay(100);
  digitalWrite(MODEM_RESET_PIN, MODEM_RESET_LEVEL);
  delay(2600);
  digitalWrite(MODEM_RESET_PIN, !MODEM_RESET_LEVEL);

  // DTR low keeps the modem awake.
  pinMode(MODEM_DTR_PIN, OUTPUT);
  digitalWrite(MODEM_DTR_PIN, LOW);

  pinMode(MODEM_PWRKEY_PIN, OUTPUT);
  pulsePwrKey();

  serialAT.begin(MODEM_BAUDRATE, SERIAL_8N1, MODEM_RX_PIN, MODEM_TX_PIN);
  delay(3000);

  int retry = 0;
  while (!modem.testAT(1000)) {
    Serial.print('.');
    if (++retry % 30 == 0) pulsePwrKey();
  }
  Serial.println();
  modem.sendAT("E0");  // no command echo
  modem.waitResponse();
}
