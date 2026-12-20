# Firmware de los sensores de ruido

Dos placas, cada una con su sketch de Arduino. El cableado completo y el formato del mensaje están al inicio de cada `.ino`.

| Carpeta | Placa | Sensores | Rol |
|---|---|---|---|
| `lilygo-inmp441/` | LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G) | Micrófono I2S INMP441 + SGP41 (VOC/NOx, opcional) | Sensor principal |
| `devkit-max9814/` | ESP32 DevKit V1 | Micrófono analógico MAX9814 + BME280 (opcional) + 3 LED | Solo referencia |

## Cómo funciona
- La placa graba audio en bloques (2 s la LILYGO, 3 s la DevKit), lo comprime con IMA ADPCM, lo cifra con AES-128-GCM y lo publica por MQTT en un broker público (`broker.emqx.io`). El broker lo puede leer cualquiera: lo que protege el audio es la clave.
- Un analizador en el PC (no está en esta carpeta) descifra el audio, calcula LAeq y LAmax en dB(A) y manda la ventana de 10 s a `POST /api/noise`.
- LILYGO: va por 4G (TinyGSM) o por WiFi si `secrets.h` define `WIFI_SSID`; con `WIFI_SSID_2` usa una segunda red si la primera no está a la vista. El SGP41 entrega índices relativos de Sensirion (VOC 100 = lo habitual del lugar, NOx 1 = sin eventos), no ppm.
- DevKit: va por WiFi o por el cable USB (un puente en el PC reenvía al broker). Calcula su propio dB(A) para encender los LED: azul < 80, amarillo 80–85, rojo ≥ 85 (DS 594).
- El MAX9814 tiene control automático de ganancia. Calibrado contra el INMP441 con ruido rosa (−13 dB), comprime sobre ~74 dB(A) y no sirve para detectar peligro auditivo: por eso queda como referencia.

El sensor es **indicativo y preventivo**: no reemplaza la medición oficial (SMA/ETFA bajo DS 38).

## Pines principales
| Placa | Sensor | Pines |
|---|---|---|
| LILYGO | INMP441 | VDD 3V3, GND, SCK IO38, WS IO39, SD IO40, L/R a GND |
| LILYGO | SGP41 | VIN 3V3, GND, SDA IO2, SCL IO1 |
| DevKit | MAX9814 | VDD 3V3, GND, OUT GPIO34, GAIN a 3V3 (40 dB) |
| DevKit | BME280 | VCC 3V3, GND, SDA GPIO32, SCL GPIO33 |
| DevKit | LED | azul GPIO25, amarillo GPIO26, rojo GPIO27 (cada uno con su resistencia a GND) |

## Compilar y cargar
1. Copiar `secrets.example.h` a `secrets.h` en cada carpeta y completar red, tópico y clave. `secrets.h` está en `.gitignore`: **nunca** subirlo.
2. Core Arduino-ESP32 3.x y librerías: PubSubClient, Adafruit BME280 (con Adafruit BusIO y Adafruit Unified Sensor), Sensirion I2C SGP41 (con Sensirion Core) y Sensirion Gas Index Algorithm. Para 4G, el fork de TinyGSM de LILYGO (`lewisxhe/TinyGSM-fork`).
3. Compilar y cargar:

```sh
arduino-cli compile --fqbn "esp32:esp32:esp32s3:CDCOnBoot=cdc,PSRAM=opi,FlashSize=16M,PartitionScheme=app3M_fat9M_16MB" lilygo-inmp441
arduino-cli upload -p /dev/ttyACM0 --fqbn "esp32:esp32:esp32s3:CDCOnBoot=cdc,PSRAM=opi,FlashSize=16M,PartitionScheme=app3M_fat9M_16MB" lilygo-inmp441

arduino-cli compile --fqbn "esp32:esp32:esp32:UploadSpeed=921600" devkit-max9814
arduino-cli upload -p /dev/ttyUSB0 --fqbn "esp32:esp32:esp32:UploadSpeed=921600" devkit-max9814
```

La consola de la LILYGO va a 115200 y la de la DevKit a 921600.
