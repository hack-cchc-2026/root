# Hardware

Propósito: el sensor de ruido. **Sin balanzas ni HX711.**

## Plan B (P0, la demo): celular
La página `/sensor/<id>` usa el micrófono del celular (Web Audio, sin control automático de ganancia ni supresión de ruido) y envía el Leq de 10 s a `POST /api/noise` con `NOISE_TOKEN`. La calibración es un offset que se ajusta contra un sonómetro de referencia.

## Plan A (P1): ESP32
| Componente | Uso |
|---|---|
| LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G) | Envía el Leq por 4G, sin depender del wifi de la obra |
| Micrófono I2S INMP441 | Captura de audio |
| Batería 18650 + SIM con datos | Alimentación y conectividad |

Firmware en [`firmware/`](../firmware/README.md) (Arduino; 4G con TinyGSM o WiFi). Además hay una DevKit con micrófono MAX9814 como referencia y un SGP41 (VOC/NOx) en la LILYGO.

## Advertencia
El sensor es **indicativo y preventivo**. No reemplaza la medición oficial (SMA/ETFA bajo DS 38).
