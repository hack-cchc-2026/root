# Declaración

Propósito: declarar trabajo previo, servicios externos, librerías y materiales, según las reglas del evento.

## Trabajo previo
- Hardware LILYGO, RC522 y tags comprados antes del evento, sin integrar.
- Idea y stack definidos antes del evento (la idea cambió a Testigo durante el evento; ver [decisiones.md](decisiones.md)).
- **Todo el software se construye durante el evento.** Se usan librerías open source y agentes de IA para programar.

## APIs y servicios externos
| Servicio | Uso |
|---|---|
| Anthropic Claude API | Agente con tool use, visión (guía de despacho) y lectura de PDF (informe de laboratorio) |
| Gmail API (OAuth) | Envío de propuestas con Aprobar/Rechazar y recepción del PDF del laboratorio (fallback: SMTP) |
| Cloudflare Workers + D1 | Backend y base de datos |
| Red móvil 4G (SIM) | Conectividad de la LILYGO |
| TODO | Transcripción de audio del capataz (si se implementa) |
| TODO | Almacenamiento de fotos/PDF (R2), si se usa |

## Librerías open source
| Librería | Uso |
|---|---|
| TinyGSM | Módem 4G SIM7670G |
| OneWire + DallasTemperature | Sonda DS18B20 |
| MFRC522 (Arduino) | Lector RFID |
| SvelteKit + adapter-cloudflare | App web (API, panel, aprobación) |
| TODO | Gráficos del panel |

## Materiales nuevos
| Material | Uso |
|---|---|
| Sonda DS18B20 sumergible (2–3) | Temperatura de la losa / vaso de yeso |
| Resistencia 4,7 kΩ | Pull-up del bus OneWire |
| Yeso + vasos | Demo de calor de hidratación en vivo |
| NTC 10 kΩ (alternativa) | Si no hay DS18B20 |

## Fuentes
- Estudio Gemines/CChC 2026 (cifras de trazabilidad y resolución de problemas). TODO: decidir si los PDF van al repo.
- Método de madurez: ASTM C1074 (referencia; la curva de la demo es ilustrativa).
- NCh1998: solo como inspiración de una regla **simplificada**; no se replica su criterio.

## Datos
Todas las personas, obras, hormigoneras y laboratorios son ficticios.
