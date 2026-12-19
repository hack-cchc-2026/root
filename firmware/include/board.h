#pragma once
// Pins of the LILYGO T-SIM7670G-S3.
// Source: LilyGo-Modem-Series, examples/*/utilities.h (LILYGO_T_SIM7670G_S3 block)
// and docs/en/esp32s3/sim7670g-s3/README.MD (Pins Map). Table in docs/02-hardware.md.

// SIM7670G modem on Serial1 (used from F2/F3 on).
#define MODEM_BAUDRATE 115200
#define MODEM_TX_PIN 11
#define MODEM_RX_PIN 10
#define MODEM_PWRKEY_PIN 18
#define MODEM_RESET_PIN 17
#define MODEM_RESET_LEVEL LOW
#define MODEM_DTR_PIN 9
#define MODEM_RING_PIN 3
#define MODEM_POWERON_PULSE_MS 100

// GPIO of the modem (not the ESP32) that powers the GPS antenna. Without it there is no fix.
#define MODEM_GPS_ENABLE_GPIO 4
#define MODEM_GPS_ENABLE_LEVEL 1

// Blue on-board LED (next to RST), active LOW.
#define BOARD_LED_PIN 12
#define BOARD_LED_ON LOW

// RC522 on its own SPI bus. These are the pins LILYGO assigns to the SimShield
// SPI, so they reach the headers and do not clash with modem, SD card or LED.
// The SD card keeps its own bus (SCK 21, MISO 47, MOSI 14, CS 13).
#define RC522_SCK_PIN 16
#define RC522_MISO_PIN 7
#define RC522_MOSI_PIN 15
#define RC522_SS_PIN 39
#define RC522_RST_PIN 40
