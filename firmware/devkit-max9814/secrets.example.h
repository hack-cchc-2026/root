#pragma once

// Copiar a secrets.h y rellenar. secrets.h está en .gitignore.
// Broker, tópico y clave tienen que ser los mismos que en pc/config.toml.

// Red WiFi de 2,4 GHz (el ESP32 no se conecta a 5 GHz).
#define WIFI_SSID "mi-red"
#define WIFI_PASS "mi-clave"

// Broker MQTT público: la placa y el PC se conectan los dos hacia él.
#define MQTT_HOST   "broker.emqx.io"
#define MQTT_PORT   1883
// Cualquiera puede suscribirse a un broker público: el tópico conviene que no
// sea adivinable, pero lo que protege el audio es la clave de abajo.
#define MQTT_TOPICO "ruido-max9814/CAMBIAR/audio"

// Clave AES-128 en hexadecimal (32 caracteres).
// Generar con: python3 -c "import os; print(os.urandom(16).hex())"
#define CLAVE_AES_HEX "00000000000000000000000000000000"
