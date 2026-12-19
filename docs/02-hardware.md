# Hardware

Propósito: componentes y conexiones del **portón conectado** y cómo grabar la ruta GPS de la demo. **Sin balanzas ni HX711.** La posición del camión viene de la API de flota del proveedor, no de nuestro hardware (ver [01-arquitectura.md](01-arquitectura.md) §5).

## Componentes
| Componente | Cant. | Uso |
|---|---|---|
| LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G + GNSS) | 1 | Portón conectado: envía llegadas por 4G. GNSS solo para grabar la ruta de la demo |
| Batería 18650 + power bank | 1 + 1 | Alimentación |
| SIM con datos activos + antena GPS | 1 | Conectividad y posición |
| RC522 | 2 | Lector del portón (+1 repuesto) |
| Tarjetas Mifare S50 13,56 MHz | 10 | Una por camión/guía ficticia |
| Celular | 1 | Mostrar el correo de aprobación (y foto de guía, opcional) |
| Camión de juguete o caja, cables USB de datos | — | Maqueta de la demo |

## Pinout
TODO: verificar GPIO libres contra el pinout oficial de la T-SIM7670G-S3 (módem, GNSS y SD usan varios pines). No asumir.

| Señal | GPIO LILYGO |
|---|---|
| RC522 SS / SCK / MOSI / MISO / RST | TODO |
| RC522 VCC | 3V3 (el RC522 **no** tolera 5 V) |


## Portón conectado
- Al pasar una tarjeta: leer UID → `POST /api/arrivals` por 4G con `GATE_TOKEN` (contrato en [04-api.md](04-api.md)).
- Feedback al bodeguero: LED o buzzer al recibir `200` (TODO: confirmar si la placa trae LED usable).
- Sin señal: guardar la lectura con su hora y reenviar. TODO: tamaño de la cola.
- Librería TinyGSM para el módem SIM7670G. Confirmar board/PSRAM en `platformio.ini` con los ejemplos de LILYGO.

## Grabar la ruta de la demo (GNSS)
- Modo aparte del firmware: leer GNSS cada 5 s y enviarlo (o imprimirlo por serial) para guardarlo en `data/routes/real.json`.
- El GNSS necesita cielo abierto: **no funciona en el piso -1**. Grabar el sábado temprano, afuera (punto cercano → "obra").
