# Hardware

Propósito: componentes, conexiones y cómo grabar la ruta GPS para la demo. **Sin balanzas ni HX711.**

## Componentes
| Componente | Cant. | Uso |
|---|---|---|
| LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G + GNSS) | 1 | "Camión del proveedor": GPS por 4G |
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

Nota: en la demo el lector del portón puede ir en la misma LILYGO o en otra placa; decidir tras revisar pines.

## GPS
- Librería TinyGSM (módem SIM7670G con GNSS). Confirmar board/PSRAM en `platformio.ini` con los ejemplos de LILYGO.
- El GNSS necesita cielo abierto: **no funciona en el piso -1**.
- Sáb temprano: grabar una ruta real afuera (punto cercano → "obra") y guardarla en `data/routes/` para el replay.

## Envío
- `POST /api/positions` cada 10 s en movimiento (contrato en [04-api.md](04-api.md)).
- Sin señal: guardar en RAM y reenviar. TODO: tamaño de la cola.
