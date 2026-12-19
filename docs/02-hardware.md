# Hardware

Propósito: el sensor de ruido. **Sin balanzas ni HX711.**

## Plan B (P0, la demo): celular
La página `/sensor/<id>` usa el micrófono del celular (Web Audio, sin control automático de ganancia ni supresión de ruido) y envía el Leq de 10 s a `POST /api/noise` con `NOISE_TOKEN`. La calibración es un offset que se ajusta contra un sonómetro de referencia.

## Plan A (P1, no construido): ESP32
| Componente | Uso |
|---|---|
| LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G) | Envía el Leq por 4G, sin depender del wifi de la obra |
| Micrófono I2S INMP441 | Captura de audio |
| Batería 18650 + SIM con datos | Alimentación y conectividad |

Firmware por escribir (PlatformIO + TinyGSM, fork de LILYGO para el SIM7670G). Mismo contrato que el celular.

## Advertencia
El sensor es **indicativo y preventivo**. No reemplaza la medición oficial (SMA/ETFA bajo DS 38).
