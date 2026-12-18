# Hardware

Propósito: lista de componentes, conexiones, montaje y calibración de las balanzas.

## Componentes
| Componente | Cant. | Uso |
|---|---|---|
| LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G) | 1 | Lectura de sensores y envío HTTPS |
| Batería 18650 | 1 | Alimentación |
| Celda de carga barra 5 kg | 3 (+1) | Una por bandeja |
| HX711 | 3 (+1) | Amplificador/ADC por celda |
| RC522 | 1 (+1) | Lector RFID 13,56 MHz |
| Tarjetas Mifare S50 | 10 | Trabajadores y herramientas ficticios |
| Placas MDF, pernos M4/M5, golillas, potes | — | Maqueta y bandejas |

## Pinout
TODO: verificar GPIO libres contra el pinout oficial de la T-SIM7670G-S3 (el módem y la SD usan varios pines).

| Señal | GPIO LILYGO |
|---|---|
| HX711 #1 DOUT / SCK | TODO |
| HX711 #2 DOUT / SCK | TODO |
| HX711 #3 DOUT / SCK | TODO |
| RC522 SS / SCK / MOSI / MISO / RST | TODO |
| HX711 y RC522 VCC | 3V3 (el RC522 **no** tolera 5 V) |

## Montaje de balanzas (voladizo)
- Celda fijada por un extremo a la base de MDF con pernos M4/M5; bandeja en el extremo libre.
- Golillas como separadores para que la celda flecte sin tocar la base.
- Respetar la flecha grabada en la celda (sentido de la carga).
- TODO: fotos y medidas.

## Calibración
1. Tara con la bandeja vacía.
2. Pesar una masa conocida → factor de escala por balanza.
3. Pesar N unidades del material → peso unitario.
4. Guardar factores (TODO: en firmware o en backend).
TODO: tabla de factores medidos por balanza.
