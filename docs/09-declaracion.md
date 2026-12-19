# Declaración

Propósito: declarar trabajo previo, servicios externos y materiales, según las reglas del evento.

## Trabajo previo
- Hardware comprado antes del evento, sin integrar.
- Idea y stack definidos antes del evento (la idea cambió durante el evento; ver [decisiones.md](decisiones.md)).
- **Todo el software se construye desde cero durante el evento.**

## Hardware
| Componente | Uso |
|---|---|
| LILYGO T-SIM7670G-S3 (ESP32-S3 + 4G + GNSS) + 18650 + SIM con datos + antena GPS | "Camión del proveedor" |
| RC522 ×2 + 10 tarjetas Mifare S50 | Portón de obra |
| Celular | Correo de aprobación |

## APIs y servicios externos
| Servicio | Uso |
|---|---|
| Anthropic Claude API | Agente con herramientas |
| Gmail API (OAuth; respaldo SMTP) | Propuestas con Aprobar/Rechazar y avisos a proveedor y capataz |
| Cloudflare Workers + D1 | App y base de datos |
| Red móvil 4G (SIM) | Conectividad de la LILYGO |

## Librerías open source
| Librería | Uso |
|---|---|
| TinyGSM | Módem SIM7670G y GNSS |
| MFRC522 (Arduino) | Lector RFID |
| SvelteKit + adapter-cloudflare | App web (API, panel, aprobación) |
| TODO | — |

## Agentes de IA para programar
Claude Code. TODO: listar otros si se usan.

## Material de respaldo
- Estudio Gemines/CChC 2026 sobre proveedores (informe y presentación).
- Res. Ex. SII N° 144 (23-10-2026).

## Datos
Todas las personas, empresas, obras y proveedores son ficticios.
