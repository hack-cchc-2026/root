# Declaración

Propósito: declarar trabajo previo y servicios externos, según las reglas del evento.

## Trabajo previo
- Hardware comprado antes del evento, sin integrar.
- Idea y stack definidos antes del evento.
- **Todo el software se construye desde cero durante el evento.** Se usan librerías open source y agentes de IA para programar.

## APIs y servicios externos
| Servicio | Uso |
|---|---|
| Anthropic Claude API | Agente con herramientas y visión |
| Cloudflare Workers + D1 | Backend y base de datos |
| Gmail API (o SMTP) | Envío de solicitudes con Aprobar/Rechazar |
| Red móvil 4G (SIM) | Conectividad de la LILYGO |

## Librerías open source
| Librería | Uso |
|---|---|
| HX711 (Arduino) | Lectura de celdas de carga |
| MFRC522 (Arduino) | Lector RFID |
| SvelteKit + adapter-cloudflare | App web (API, panel, aprobación) |
| TODO | — |

## Datos
Todos los trabajadores, empresas y proveedores son ficticios.
