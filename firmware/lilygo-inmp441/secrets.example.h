#pragma once

// Copiar a secrets.h y rellenar. secrets.h está en .gitignore.
// Broker, tópico y clave tienen que ser los mismos que en pc/config.toml.

// APN del chip SIM. Claro Chile de consumo (validado en Prognos el 2026-09-03):
// bam.clarochile.cl con usuario/clave clarochile (PAP). Una SIM IoT/M2M puede
// traer otro APN: pedírselo al proveedor, no asumirlo.
#define APN       "bam.clarochile.cl"
#define APN_USER  "clarochile"
#define APN_PASS  "clarochile"

// Broker MQTT público. La placa y el PC se conectan los dos hacia él, así que
// no hace falta abrir puertos en ningún lado.
#define MQTT_HOST   "broker.emqx.io"
#define MQTT_PORT   1883
// Cualquiera puede suscribirse a un broker público: el tópico conviene que no
// sea adivinable, pero lo que protege el audio es la clave de abajo.
#define MQTT_TOPICO "ruido-lte/CAMBIAR/audio"

// Clave AES-128 en hexadecimal (32 caracteres).
// Generar con: python3 -c "import os; print(os.urandom(16).hex())"
#define CLAVE_AES_HEX "00000000000000000000000000000000"

// Descomentar para mandar por WiFi en vez de LTE (pruebas sin SIM o sin
// cobertura). El módem ni se enciende.
// #define WIFI_SSID "mi-red"
// #define WIFI_PASS "mi-clave"
// Red de respaldo opcional: se usa si la primera no está a la vista.
// #define WIFI_SSID_2 "otra-red"
// #define WIFI_PASS_2 "su-clave"
