# Hardware

Propósito: componentes, conexiones y montaje para la sonda de temperatura y el lector de probetas.

## Componentes
| Componente | Cant. | Uso | Estado |
|---|---|---|---|
| LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G + GNSS) | 1 | Lee sonda y RFID, envía HTTPS/JSON por 4G | Comprado |
| Batería 18650 | 1 | Alimentación | Comprado |
| RC522 | 2 | Lector RFID 13,56 MHz | Comprado |
| Tarjetas/tags Mifare S50 | 10 | Tags en tapas de probetas | Comprado |
| Sonda DS18B20 sumergible | 2–3 | Temperatura en la losa (o vaso de yeso) | **Comprar sáb temprano** |
| Resistencia 4,7 kΩ | 2–3 | Pull-up del bus OneWire | **Comprar sáb temprano** |
| Yeso + vasos | — | Demo de calor de hidratación en vivo | **Comprar sáb temprano** |
| NTC 10 kΩ + resistencia 10 kΩ | 1 | Alternativa si no hay DS18B20 (ADC) | Opcional |
| HX711 + celdas de carga | — | **Fuera del MVP** | — |

## Pinout
**No asumir pines.** Revisar el pinout oficial de la T-SIM7670G-S3 y qué usan el módem, el GNSS y la SD antes de cablear.

| Señal | GPIO LILYGO |
|---|---|
| DS18B20 DATA (pull-up 4,7 kΩ a 3V3) | TODO |
| RC522 SS / SCK / MOSI / MISO / RST | TODO |
| VCC sonda y RC522 | 3V3 (el RC522 **no** tolera 5 V) |

## Firmware
- Librerías: TinyGSM (módem), OneWire + DallasTemperature (DS18B20), MFRC522.
- `platformio.ini`: confirmar board/flash/PSRAM con los ejemplos de LILYGO.
- Lectura de temperatura cada 60 s (configurable); envío en lotes.
- **Buffer offline**: si no hay red, guardar lecturas (RAM o flash) y reenviar en orden al reconectar.
- RFID: al leer un tag, enviar el UID de inmediato.

## Demo con yeso
- Mezclar yeso con agua en un vaso, sonda sumergida: la temperatura sube por la hidratación.
- TODO: probar antes cuánto sube y en cuánto tiempo (anotar aquí).

## Calibración de la sonda
- Comparar contra agua con hielo (0 °C) y temperatura ambiente; anotar offset. TODO: offset medido.
