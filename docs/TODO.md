# Pendientes — Testigo

Propósito: tareas por persona, en orden. Primero end-to-end, después features. Contratos en [04-api.md](04-api.md); si cambias uno, avisa.

Prioridad: **P1** imprescindible · **P2** si va bien · **P3** si sobra tiempo

Roles: **HW** hardware · **BA** backend/agente · **PC** panel/correo · **PD** pitch/datos

## Hitos
- **Sáb 08:00**: compras hechas (DS18B20, 4,7 kΩ, yeso). Esquema D1 migrado y seed cargado.
- **Sáb 12:00 (P1 end-to-end)**: guía con visión → probetas asociadas → replay de temperatura → madurez vs banda → "en observación" → correo Aprobar/Rechazar → PDF de laboratorio → reclamo + nota del proveedor. Todo en D1 con panel mínimo. **Listo para el control de avance.**
- **Sáb 18:00**: sonda real en vivo por 4G (P2).
- **Sáb 22:00**: congelar alcance; grabar video de respaldo.
- **Dom 02:00**: congelar código; solo demo, video y ficha.

## Plan por bloques hasta el sábado 12:00
| Bloque | HW | BA | PC | PD |
|---|---|---|---|---|
| Vie 23:00–02:00 | Pinout oficial LILYGO; RC522 leyendo UID por serial | Merge de `feat/agente`; app SvelteKit + D1 desplegada; migración del esquema | Página `/proposals/:id` + POST con token | Mezcla G25 ilustrativa (a, b, tol, k7) y series `normal`/`bajo_banda` en CSV |
| Sáb 08:00–10:00 | Comprar sonda/yeso; DS18B20 por serial; probar yeso | `calcular_madurez` + `evaluar_vs_banda` con test; `POST /api/temperature`; replay | Correo de propuesta con Gmail (reutiliza `agent/gmail.ts`) | Guías (2 imágenes) y PDFs de laboratorio (2); seed de hormigoneras y elementos |
| Sáb 10:00–12:00 | `POST /api/rfid` por 4G (o hotspot) al backend desplegado | `runAgent` con tools: `leer_guia`, `asignar_probetas`, `leer_informe_lab`, `evaluar_cumplimiento`, `abrir_reclamo` | Panel mínimo: elemento (curva + banda), trazabilidad, bandeja de propuestas | Ensayo del flujo P1 completo; anotar fallas |

---

## HW — Hardware y firmware
| # | P | Tarea | Hecho cuando | Para |
|---|---|---|---|---|
| H1 | P1 | Pinout oficial T-SIM7670G-S3: pines libres vs módem/GNSS/SD | Tabla en `02-hardware.md` | Vie 24:00 |
| H2 | P1 | Confirmar board/PSRAM en `platformio.ini`; cambiar librerías (quitar HX711; agregar TinyGSM, OneWire, DallasTemperature) | Compila y sube | Vie 24:00 |
| H3 | P1 | RC522 lee UID | UID hex mayúsculas por serial | Sáb 02:00 |
| H4 | P1 | Comprar DS18B20, 4,7 kΩ, yeso, vasos | Materiales en la mesa | **Sáb 08:00** |
| H5 | P1 | DS18B20 por serial + offset de calibración | Lectura estable, offset anotado | Sáb 10:00 |
| H6 | P1 | `POST /api/rfid` y `/api/temperature` por 4G con `DEVICE_TOKEN` | `200` del backend desplegado (fallback hotspot) | Sáb 12:00 |
| H7 | P2 | Buffer offline (lotes, reenvío en orden) | Corte de red de 2 min sin perder lecturas | Sáb 18:00 |
| H8 | P2 | Prueba de yeso: cuánto sube y en cuánto tiempo | Datos en `02-hardware.md` | Sáb 14:00 |
| H9 | P3 | Montaje de demo (sonda en vaso, lector y probetas visibles) | Listo para el escenario | Sáb 22:00 |

## BA — Backend y agente
| # | P | Tarea | Hecho cuando | Para |
|---|---|---|---|---|
| B1 | P1 | Traer `agent/claude.ts`, `agent/gmail.ts`, `.env.example` desde `feat/agente` | En la rama de trabajo, funcionando | Vie 24:00 |
| B2 | P1 | SvelteKit + adapter-cloudflare + D1 desplegado; migración del esquema de `04-api.md` | URL pública responde; tablas en D1 remoto | Sáb 02:00 |
| B3 | P1 | Madurez Nurse-Saul + resistencia estimada + banda, con test | Test: serie normal → `en_banda`; bajo_banda → `bajo_banda` | Sáb 10:00 |
| B4 | P1 | `POST /api/temperature` (idempotente) + `POST /api/replay` | Replay acelerado llena lecturas y dispara evaluación | Sáb 10:00 |
| B5 | P1 | `runAgent` + `leer_guia` (visión) + `POST /api/deliveries` | Foto de guía crea la entrega con agua agregada | Sáb 11:00 |
| B6 | P1 | `asignar_probetas` + `POST /api/rfid` + `/api/specimens/assign` | Probetas ligadas a entrega y elemento | Sáb 11:00 |
| B7 | P1 | `marcar_en_observacion` + `proponer_accion` (una abierta por elemento/tipo) | Bajo banda crea propuesta `ensayo_temprano` | Sáb 11:30 |
| B8 | P1 | `leer_informe_lab` (PDF) + `evaluar_cumplimiento` + `abrir_reclamo` + `actualizar_nota_proveedor` tras aprobación | PDF no cumple → reclamo pendiente → aprobado → nota baja | **Sáb 12:00** |
| B9 | P2 | Ajuste de `tol` por rechazos y resultados contradictorios | Rechazo cambia la banda; queda en `events` | Sáb 18:00 |
| B10 | P2 | Audio del capataz → transcripción → elemento | "Losa piso 6" asigna `losa-p6-cd` | Sáb 20:00 |
| B11 | P2 | Propuesta `liberar_descimbre` cuando la curva va normal y se acerca la fecha | Serie normal genera propuesta de liberar | Sáb 20:00 |
| B12 | P3 | Lectura del PDF directo desde Gmail (polling) | Correo con PDF dispara el flujo | — |

## PC — Panel y correo
| # | P | Tarea | Hecho cuando | Para |
|---|---|---|---|---|
| C1 | P1 | `/proposals/:id?token=` (GET con evidencia) + `POST /api/proposals/:id` | Aprobar desde el correo cambia el estado | Sáb 02:00 |
| C2 | P1 | Plantilla de correo de propuesta y de reclamo (Gmail API) | Llega con enlace funcional y evidencia | Sáb 10:00 |
| C3 | P1 | Panel mínimo: curva de temperatura, madurez vs banda, estado del elemento, advertencia "curva ilustrativa / no certifica" | Se ve en el proyector | Sáb 12:00 |
| C4 | P1 | Trazabilidad: camión → elemento → probetas → resultado | Una vista por elemento | Sáb 12:00 |
| C5 | P1 | Bandeja de propuestas con estado | Se actualiza tras aprobar | Sáb 12:00 |
| C6 | P2 | Curva en vivo (refresco/polling) para la demo del yeso | La curva sube sola en pantalla | Sáb 18:00 |
| C7 | P3 | Ranking de hormigoneras | Nota visible y cambia tras reclamo | Sáb 22:00 |

## PD — Pitch y datos
| # | P | Tarea | Hecho cuando | Para |
|---|---|---|---|---|
| D1 | P1 | Mezcla G25 ilustrativa (a, b, tol, k7) en `data/` | Valores en `05-datos-sinteticos.md` sin TODO | Vie 24:00 |
| D2 | P1 | Series de temperatura `normal.csv` y `bajo_banda.csv` (3 días) | B3 las clasifica bien | Sáb 02:00 |
| D3 | P1 | Seed: obra, elementos, hormigoneras con historial, tags | Seed carga en D1 | Sáb 08:00 |
| D4 | P1 | 2 guías de despacho en imagen (normal / agua agregada), ficticias | `leer_guia` extrae bien ambas | Sáb 10:00 |
| D5 | P1 | 2 PDFs de laboratorio a 7 días (cumple / no cumple), ficticios | `leer_informe_lab` extrae bien ambos | Sáb 10:00 |
| D6 | P1 | Preparar control de avance del sábado | Guion de 2 min del estado actual | Sáb 12:00 |
| D7 | P1 | Mentoría con Cristóbal López (`08-mentorias.md`) | Notas registradas | Sáb |
| D8 | P1 | Pitch y láminas (`07-pitch.md`) con las advertencias | Ensayado | Dom 01:00 |

## Todos
| # | P | Tarea | Para |
|---|---|---|---|
| T1 | P1 | Ensayo de demo completa (`06-demo.md`) | Sáb 22:00 |
| T2 | P1 | Video de respaldo | Dom 03:00 |
| T3 | P1 | Ficha + `decisiones.md` + `09-declaracion.md` al día | **Dom 09:00** |
| T4 | P2 | Decidir si los PDF Gemines/CChC van al repo | Sáb |
