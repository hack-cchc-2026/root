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

## Placa y firmware
- T-SIM7670G-S3: ESP32-S3-WROOM-1, flash 16 MB (QSPI), PSRAM 8 MB (OPI). En PlatformIO, `board = esp32s3box`, igual que el env `T-SIM7670G` de [LilyGo-Modem-Series](https://github.com/Xinyuan-LilyGO/LilyGo-Modem-Series).
- TinyGSM: se usa el fork de LILYGO (`lewisxhe/TinyGSM-fork`, commit fijo) con `TINY_GSM_MODEM_SIM7670G`; el TinyGSM oficial no soporta este módem. El fork trae cliente TLS (`TinyGsmClientSecure`) para F3.
- Programas, uno por env de PlatformIO (la placa corre uno a la vez):
  - `cd firmware && pio run -e gate -t upload -t monitor` → portón por **WiFi** (demo): lee la tarjeta y la envía ([`src/gate/`](../firmware/src/gate/main.cpp)).
  - `cd firmware && pio run -e gate-4g -t upload -t monitor` → mismo portón por **4G** (obra real; necesita antena LTE).
  - `cd firmware && pio run -e gnss -t upload -t monitor` → grabador de ruta: GNSS del módem ([`src/gnss/`](../firmware/src/gnss/main.cpp)).
- Si no sube, mantener **BOOT** apretado al conectar el USB-C.
- Verificado: el firmware del portón y el ejemplo `GPS_BuiltIn` de LILYGO compilan con esta configuración.

## Pinout
Fuente: `utilities.h` (bloque `LILYGO_T_SIM7670G_S3`) y la tabla de pines del README de la placa en LilyGo-Modem-Series. Constantes en [`firmware/include/board.h`](../firmware/include/board.h).

**Ocupados por la placa**

| Uso | GPIO |
|---|---|
| Módem TX / RX (`Serial1`) | 11 / 10 |
| Módem PWRKEY / RESET / DTR / RING | 18 / 17 / 9 / 3 |
| LED azul (junto a RST, enciende en `LOW`) | 12 |
| ADC batería / panel solar | 4 / 5 |
| SD: SCK / MISO / MOSI / CS | 21 / 47 / 14 / 13 |
| PSRAM OPI (no usar) | 35, 36, 37 |
| Strapping (evitar) | 0, 3, 45, 46 |

**RC522**: bus SPI propio con los pines que LILYGO asigna al SPI del SimShield. Llegan a los headers y no chocan con el módem, la SD ni el LED.

| Señal RC522 | GPIO LILYGO |
|---|---|
| SDA (SS) | 39 |
| SCK | 16 |
| MOSI | 15 |
| MISO | 7 |
| RST | 40 |
| IRQ | sin conectar |
| VCC | 3V3 (el RC522 **no** tolera 5 V) |
| GND | GND |

Al arrancar, el firmware lee el registro de versión del RC522: imprime `RC522 OK (version 0x..)` o `RC522 no responde` si el cableado está mal.

**Probado con la placa (sáb 19 dic)**: arranca sin errores de PSRAM, el RC522 responde `version 0x92` (MFRC522 original) y lee las 11 tarjetas y llaveros.

| UID leído | Tipo |
|---|---|
| 7B19A296 | Llavero |
| F0DD30F5, 004A06F5, 206EA6F5, 60BD04F5, D0E08CF5 | Tarjeta Mifare S50 |
| 30778BF5, 9089A1F5, 5073C6F5, 707185F5, 80394DF5 | Tarjeta Mifare S50 |

Una tarjeta en el borde del campo se lee varias veces seguidas: el firmware ignora el mismo UID hasta que pasen 2,5 s sin verlo (`REPEAT_WINDOW_MS`). Una tarjeta distinta se lee de inmediato.

## Portón conectado
- Al pasar una tarjeta: leer UID → `POST /api/arrivals` con `GATE_TOKEN` (contrato en [04-api.md](04-api.md)). Imprime el código HTTP, la respuesta y cuánto tardó.
- Configuración en `firmware/include/secrets.h` (no se sube; copiar de `secrets.example.h`): `GATE_ID`, `API_BASE_URL`, `GATE_TOKEN`, `WIFI_SSID`/`WIFI_PASSWORD` y `NETWORK_APN`.
- **WiFi (env `gate`, demo)**: hotspot de un celular en **2,4 GHz** (en iPhone, "Maximizar compatibilidad"); el WiFi de un evento puede tener portal de login. El certificado del backend se valida contra las raíces de Google Trust Services, Let's Encrypt y SSL.com ([`include/root_ca.h`](../firmware/include/root_ca.h)); hoy la cadena es WE1 → GTS Root R4.
- **4G (env `gate-4g`, obra)**: cliente HTTPS del propio módem. Solo admite **un** header propio, que se usa para `Authorization`. La SIM es Claro (APN `bam.clarochile.cl`).
- Probado sáb 19 dic por WiFi: tarjeta → `POST /api/arrivals` al backend desplegado en ~1,9 s, certificado validado (`401` con token de relleno).
- Probado sáb 19 dic: en el piso -1 el módem ve la SIM (`+CPIN: READY`) pero no hay señal (`+CSQ: 99,99`, `+CPSI: NO SERVICE`) sin antena LTE; por eso la demo va por WiFi.
- Feedback al bodeguero: LED azul de la placa (GPIO 12) o buzzer al recibir `200`.
- Sin señal: guardar la lectura con su hora y reenviar. TODO: tamaño de la cola.

## Grabar la ruta de la demo (GNSS)
- Programa `gnss`: enciende el módem, activa el GNSS (GPS + GLONASS + GALILEO + BDS) y cada 5 s imprime una línea por serial:
  `POINT {"ts":1797683415,"lat":-33.408512,"lon":-70.567701,"speed_kmh":18.5,"sats":17}` (`ts` en UTC desde el GNSS). Sin posición imprime `GNSS sin fix (Ns)`.
- La primera vez que hay fix imprime también la línea `RAW` del módem (`AT+CGNSSINFO`) para revisar el orden de los campos. El parser acepta grados decimales o `ddmm.mmmm` y lo probamos en el PC con líneas de ejemplo de ambos formatos.
- La antena GPS se enciende con el GPIO 4 **del módem** (`AT+CGDRT=4,1`, `AT+CGSETV=4,1`); el firmware lo hace al partir. Sin eso no hay posición (README de LILYGO).
- La antena GPS va en el conector GNSS de la placa, no en el de LTE.
- Probado bajo techo (sáb 19 dic): módem `SIM7670G-MNGV` responde y el GNSS queda encendido; falta el fix con cielo abierto.
- El GNSS necesita cielo abierto: **no funciona en el piso -1**. Grabar el sábado temprano, afuera (punto cercano → "obra").
