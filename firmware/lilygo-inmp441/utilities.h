#pragma once

// Pines de la LilyGO T-SIM7670G-S3 (ESP32-S3 + módem LTE Cat-1 SIM7670G).
// Tomados del bloque LILYGO_T_SIM7670G_S3 de
// https://github.com/Xinyuan-LilyGO/LilyGO-T-A76XX/blob/main/examples/HttpsBuiltlnPost/utilities.h
// (los mismos que usa Prognos/firmware/esp32-02-lte).

#define TINY_GSM_MODEM_SIM7670G

#define MODEM_BAUDRATE       (115200)
#define MODEM_DTR_PIN        (9)
#define MODEM_TX_PIN         (11)
#define MODEM_RX_PIN         (10)
#define BOARD_PWRKEY_PIN     (18)
#define MODEM_RING_PIN       (3)
#define MODEM_RESET_PIN      (17)
#define MODEM_RESET_LEVEL    LOW
#define SerialAT             Serial1

// Secuencia de encendido del SIM7670G: pulso de 100 ms en PWRKEY.
#define MODEM_POWERON_PULSE_WIDTH_MS  (100)
