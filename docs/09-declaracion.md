# Declaración

Propósito: declarar trabajo previo, servicios externos y materiales, según las reglas del evento.

## Trabajo previo
- Hardware comprado antes del evento, sin integrar. Durante el evento quedó como **opcional**: la demo confirma llegadas por QR.
- Idea y stack definidos antes del evento (la idea cambió durante el evento; ver [decisiones.md](decisiones.md)).
- **Todo el software se construye desde cero durante el evento.**

## Hardware
| Componente | Uso |
|---|---|
| LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G + GNSS) + 18650 + SIM con datos + antena GPS | Portón RFID opcional (`firmware/`); el GNSS se probó, pero no se pudo grabar la ruta afuera |
| RC522 ×2 + 10 tarjetas Mifare S50 | Lector del portón opcional |
| Celulares | Correo y aprobación del jefe de obra; QR del chofer; escaneo y confirmación del bodeguero |

## APIs y servicios externos
| Servicio | Uso |
|---|---|
| Anthropic Claude API | Agente con herramientas |
| Gmail API (OAuth; respaldo SMTP) | Propuestas con Aprobar/Rechazar y avisos a proveedor y capataz |
| Cloudflare Workers + D1 | App y base de datos |
| Red móvil 4G (SIM Claro) | Conectividad del portón opcional en obra (env `gate-4g`) |
| WiFi (hotspot de celular) | Conectividad del portón opcional en la sala: el piso -1 no tiene señal LTE |
| API de flota GPS de proveedores | No se usa una real en el evento: se simula con replay de una ruta sintética sobre calles reales (diseño del adaptador en [04-api.md](04-api.md)) |
| Mosaicos de OpenStreetMap (tile.openstreetmap.org) | Mapa de seguimiento del panel (U6), con atribución |
| OSRM, servidor de demostración (router.project-osrm.org) | Solo al generar la ruta de demo (`scripts/snap_route.py`), con coordenadas ficticias; la app no lo llama |

## Librerías open source
| Librería | Uso |
|---|---|
| TinyGSM (fork de LILYGO, `lewisxhe/TinyGSM-fork`) | Módem SIM7670G, GNSS y TLS por 4G |
| MFRC522 (Arduino) | Lector RFID |
| Hono | API en Cloudflare Workers |
| @anthropic-ai/sdk | Cliente oficial de la API de Claude para el agente |
| SvelteKit + adapter-static | Panel, aprobación y página del camionero |
| shadcn-svelte, bits-ui, Tailwind CSS v4, tailwind-variants, tw-animate-css, Lucide (íconos), Barlow y Barlow Condensed (fuentes, SIL OFL, vía @fontsource) | Componentes y estilos del panel, páginas móviles y correos |
| qrcode (npm) | Dibuja en el navegador el QR del despacho que el chofer muestra en el portón (U8) |
| Leaflet | Mapa de seguimiento del camión en el panel (U6) |
| Svelte, Vite, TypeScript, Wrangler | Herramientas de desarrollo y despliegue |

## Agentes de IA para programar
Claude Code (Anthropic). Completar si el equipo usó otros.

## Material de respaldo
- Estudio Gemines/CChC 2026 sobre proveedores (informe y presentación).
- Res. Ex. SII N° 144 (23-10-2026).

## Datos
Todas las personas, empresas, obras y proveedores son ficticios.
