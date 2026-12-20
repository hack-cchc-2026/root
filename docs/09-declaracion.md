# Declaración

Propósito: declarar trabajo previo, servicios externos y materiales, según las reglas del evento.

## Trabajo previo
- Hardware comprado antes del evento (LILYGO y lector RFID), sin integrar.
- Stack definido antes del evento. La idea cambió durante el evento: despachos (ObraPulse), planner desde la Gantt y finalmente agente de ruido y vecinos (ver [decisiones.md](decisiones.md)).
- **Todo el software se construye desde cero durante el evento**, incluido todo el código de la idea de ruido.
- El firmware de los sensores (`firmware/`) se escribió en el evento (19–20 dic). Reutiliza pines y APN validados en un proyecto anterior de un integrante, y la definición de pines de la LILYGO (`utilities.h`) viene de los ejemplos oficiales de LILYGO.

## Hardware
| Componente | Uso |
|---|---|
| LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G + GNSS) + 18650 + SIM con datos + antena GPS | Sensor de ruido fijo (P1). Se usó en la idea anterior (despachos); ese firmware se eliminó |
| Celulares | Sensor de ruido plan B (micrófono del celular vía navegador), aprobación del jefe de obra y página del vecino |
| Micrófono I2S INMP441 (o MAX4466) | Sensor de ruido fijo con la LILYGO (P1). TODO: indicar si se compró durante la hackathon |
| ESP32 DevKit V1 + micrófono MAX9814 | Segundo sensor, solo de referencia para comparar micrófonos (su ganancia automática comprime sobre ~74 dB(A)) |
| Sensor Sensirion SGP41 | Índices de VOC y NOx en la LILYGO (opcional) |
| BME280 | Temperatura, humedad y presión en la DevKit (opcional) |
| LED azul, amarillo y rojo | Semáforo local de la DevKit según el dB(A) que calcula la placa |

## APIs y servicios externos
| Servicio | Uso |
|---|---|
| Anthropic Claude API | Agente con herramientas |
| Gmail API (OAuth; respaldo SMTP) | Avisos a vecinos y municipio, respuestas, avisos y reporte diario al jefe de terreno, escalamiento al jefe de obra |
| WhatsApp Cloud API (Meta) | Instrucciones del agente al capataz. Sin credenciales queda en modo prueba (bitácora) |
| Telegram Bot API | Solo pruebas, mientras se configura WhatsApp: si `TELEGRAM_BOT_TOKEN` y `TELEGRAM_CHAT_ID` existen, los mensajes al capataz van a un chat de prueba |
| Web Audio API y getUserMedia (API del navegador, no servicio externo) | Medición de nivel sonoro en el celular (sensor plan B); no se graba audio |
| Cloudflare Workers + D1 | App y base de datos |
| Red móvil 4G (SIM Claro) | Conectividad del sensor fijo en obra (P1) |
| Broker MQTT público EMQX (`broker.emqx.io`) | Transporte del audio de las placas al analizador del PC, cifrado con AES-128-GCM |
| WiFi (hotspot de celular) | Conectividad en la sala: el piso -1 no tiene señal LTE |
| Mosaicos de OpenStreetMap (tile.openstreetmap.org) | Mapa del panel, con atribución |
| OSRM, servidor de demostración (router.project-osrm.org) | Solo en la idea anterior (despachos), para generar una ruta ficticia; ya no está en el repo |

## Librerías open source
| Librería | Uso |
|---|---|
| TinyGSM (fork de LILYGO, `lewisxhe/TinyGSM-fork`) | Módem SIM7670G por 4G (`firmware/lilygo-inmp441`) |
| Arduino-ESP32 (core 3.x, incluye mbedTLS) | Base del firmware de las dos placas; AES-GCM para cifrar el audio |
| PubSubClient | Cliente MQTT de las placas |
| Adafruit BME280, Adafruit BusIO, Adafruit Unified Sensor | BME280 de la DevKit |
| Sensirion I2C SGP41, Sensirion Core, Sensirion Gas Index Algorithm | SGP41 y cálculo de los índices VOC/NOx en la LILYGO |
| Hono | API en Cloudflare Workers |
| @anthropic-ai/sdk | Cliente oficial de la API de Claude para el agente |
| SvelteKit + adapter-static | Panel, sensor del celular, página del vecino y aprobación |
| shadcn-svelte, bits-ui, Tailwind CSS v4, tailwind-variants, tw-animate-css, Lucide (íconos), Barlow y Barlow Condensed (fuentes, SIL OFL, vía @fontsource) | Componentes y estilos del panel, páginas móviles y correos |
| Leaflet | Mapa de la obra, el sensor y los receptores en el panel |
| Svelte, Vite, TypeScript, Wrangler | Herramientas de desarrollo y despliegue |
| openpyxl (Python) | Importador de la Carta Gantt (`scripts/import_gantt.py`) |
| qrcode (npm, CLI vía `npx`, una sola vez) | Generar `web/static/qr-comunidad.svg`, el QR de la página pública `/comunidad`; no es dependencia de la app |

## Trabajo del equipo reutilizado
- Página pública `/comunidad` (QR, categorías de reclamo, avance y medidas): diseño tomado de la rama `feat/comunidades-antiparalisis` (gabmarinh) y conectado al flujo de reclamos con expediente y aprobación.

## Agentes de IA para programar
Claude Code (Anthropic). Completar si el equipo usó otros.

## Material de respaldo
- Paquete de documentación tipo de la CChC para la Hack 2026 (ficticio): Carta Gantt y presupuesto de la obra A, Edificio Mirador Los Aromos.
- Fuentes de cifras y normas de ruido en [fuentes.md](fuentes.md).
- De las ideas anteriores: estudio Gemines/CChC 2026 sobre proveedores y Res. Ex. SII N° 144.

## Datos
Todas las personas, empresas, obras y proveedores son ficticios.
