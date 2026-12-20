# Pendientes

Propósito: estado real del agente de ruido y vecinos, en el orden del handoff. Primero end-to-end, después features.

Leyenda: ✅ listo · 🟡 en curso · ⬜ pendiente · ⛔ bloqueado

## Estado (sáb 19-dic, noche)
- ✅ Backend P0 probado de punta a punta en local: reset → aviso propuesto → aprobación → envío a vecinos y municipio; excedencia → capataz; reclamo → expediente y respuesta.
- ✅ ObraPulse eliminado del repo (código, migraciones, rutas, firmware). Worker y D1 renombrados a `root-ruido`; esquema en una sola migración `0001_init.sql`.
- Rama de trabajo: `dev/planner`. Los commits los hace el equipo: el agente no puede commitear (hook).

## P0 — imprescindible (línea de corte: desplegado y probado antes de P1)
| # | Estado | Tarea | Hecho cuando |
|---|---|---|---|
| 1 | ✅ | Importador → `data/seed_ruido.sql` (actividades, predecesoras, feriados, equipo, receptores) | Seed carga en D1; tests del parser |
| 2 | ✅ | Migración `0001_init.sql` (Gantt, ruido, vecinos, propuestas, bitácora) | Tablas en D1 local; falta remoto (D1 nueva `root-ruido`) |
| 3 | ✅ | `noise_classify.ts`: palabras clave → nivel y dB esperado | Test: las 113 actividades caen en alguna regla |
| 4 | ✅ | `workdays.ts`: `fechaLimiteAviso = inicio − 10 dh` | Test: excavación masiva (9-abr-2027) → 25-mar-2027, salta Viernes Santo |
| 5 | ✅ | `POST /api/noise` con `NOISE_TOKEN` (fail-closed) + Leq de 1 min | Test de la media energética; 401 sin token |
| 6 | ✅ | `noise_rules.ts`: excedencia ≥ 3 min, fuera de horario > 55, faena → capataz, escalamiento a los 15 min | Tests con series sintéticas |
| 7 | ✅ | Agente: triggers y herramientas de `03-agente.md`; bloqueo de vecinos/municipio | Test: `notificar_vecinos` falla sin aprobación; expediente armado. Falta probar `daily_plan` |
| 8 | ➖ | ~~Sensor plan B `/sensor/[id]` en el celular~~ | Descartado: se mide con el sensor ESP32 (firmware lo ve otra parte del equipo, contrato en `04-api.md`) |
| 9 | ✅ | Vecino `/vecino/[token]`: calendario 3 semanas, avisos recibidos, "Reportar ruido" (ahora o hace 15/30/60 min) y sus reportes con la respuesta | Probado en local: el reclamo llega al panel y dispara `complaint` |
| 10 | ✅ | Panel `/`: medidor + última hora con umbral, faena y capataz, avisos con fecha límite, alertas y reclamos, mapa, bitácora, botones de operador | Probado en local con muestras sintéticas; falta verlo en el proyector |
| 11 | ✅ | Reloj simulado + `/api/admin/day/advance`, `/api/admin/run/{weekly,daily}`, `/api/reset` | Reset deja el 25-mar-2027 |
| — | ✅ | `/approve/[token]` para avisos, respuestas (con expediente) y reclasificación | svelte-check sin errores |
| — | ✅ | Desplegar en `root-ruido`: D1 migrada, 12 secretos, deploy y reset (https://root-ruido.mmoraga-m3.workers.dev) | `/api/noise` responde con token y 401 sin él |
| — | ✅ | Flujo completo en producción con correos reales (sáb 19-dic 17:30): revisión semanal → aprobación → vecinos y municipio; excedencia → capataz → escalamiento a los 15 min → cierre; reclamo → expediente → respuesta → vecino la ve; plan del día. 0 errores del agente | Sensor simulado con curl (mismo contrato) |
| — | ✅ | Dashboard con login de admin (usuario + contraseña, cookie HttpOnly 8 h): Resumen, Avisos y Gantt, Alertas y reclamos, Bitácora y config (modo demo) | Desplegado; `/api/ruido` y `/api/admin/*` piden sesión o Bearer |
| — | ✅ | Comunidad y equipo anti-paralización (reutiliza la página `/comunidad` de `feat/comunidades-antiparalisis`): QR público con reclamo por categoría → expediente + respuesta aprobada + mitigación al capataz; jefa de terreno informada (3 roles); agente de clima con escenario sintético → insights | Desplegado y probado en producción (19-dic) con Claude y correos reales: QR de polvo → expediente, respuesta por aprobar, capataz y jefa de terreno; clima → 3 insights. 0 errores. Demo reiniciada limpia |
| — | ✅ | Pestaña Agentes: catálogo de los 3 agentes (eventos, herramientas, botón Ejecutar), ejecuciones paso a paso y insights | Probado en local con 2 agentes en el mismo segundo (pasos separados por `run`) |
| — | ✅ | Aprobaciones en la app (sin correo), tareas del día con cumplimiento, WhatsApp al capataz (Meta Cloud API, modo prueba sin credenciales), reporte diario al jefe de terreno (pestaña Reportes + correo), modo automático (cron, apagado por defecto) | Probado en local con Claude real: aviso aprobado en la app → vecinos y municipio; QR → WhatsApp + tarea → marcada → reporte |
| — | ✅ | Contactos editables en Bitácora y config (correo por rol, WhatsApp por capataz), respaldo en variables de entorno | Probado en local: guardar, validación, WhatsApp al número del rol |
| — | ✅ | Tareas del día según la Gantt (jefe de obra) + importar Gantt desde la app (pegar desde Excel o CSV) | Probado en local: reinicio → 4 tareas; importar las 113 actividades reproduce fechas del Excel (test) |
| — | ✅ | Tareas en kanban (Pendientes / Cumplidas / No cumplidas) con check para marcar cumplida y panel lateral con detalle, nota y "no cumplida"; sin arrastrar | Desplegado 20-dic; no probado en celular |
| — | ✅ | Avisos en vivo (componente Alert, arriba a la derecha): tarea nueva del agente, propuesta por aprobar, alerta de ruido, reclamo, reporte, nuevo día, error del agente | `GET /api/admin/events?since=<id>` cada 10 s; desplegado 20-dic |
| — | ✅ | Prueba en vivo con el sensor real (menú ⋮): sube el límite sobre el ruido de la sala, alerta en 1 min, escala en 2 min y restaura la configuración al terminar | Desplegado 20-dic; no probado con ruido real |
| — | ✅ | Límite diario de lecturas D1 agotado (20-dic): índices (migración 0006), refrescos más lentos y plan Workers Paid | D1 responde y la 0006 aplicada |
| — | ✅ | Interruptor por agente en la pestaña Agentes (`agents_off` en la configuración); un agente apagado queda como omitido en la bitácora | Probado en local: clima apagado → agent_skipped |
| — | ✅ | Botón **Simular demo**: corre el guion completo (aviso, aprobación humana, ruido simulado, QR, tendencias, clima, reporte) | Probado en local el ruido simulado → alerta → agente |
| — | 🟡 | Telegram como canal de prueba del capataz (desplegado; falta crear el bot y cargar los secretos) | Mensaje recibido en Telegram |
| — | ⬜ | Credenciales de WhatsApp (app en Meta, número de prueba, token) y probar con el celular del capataz | Mensaje real recibido |
| — | ⬜ | Repetir el paso del sensor con el ESP32 real | Alerta abierta por el hardware |

## P1 — sensor físico y reprogramación
| # | Estado | Tarea |
|---|---|---|
| 12 | 🟡 | Firmware del sensor desde cero (otra parte del equipo) (INMP441 I2S, Leq 10 s, ponderación A IIR, LTE/WiFi, buffer) |
| 13 | ✅ | Insights de tendencia: `trends.ts` detecta franjas repetidas sobre el límite; evento `trend_review` publica insights (tarjeta en Resumen) y avisa al capataz; usa holgura y ruta crítica de la Gantt. Historia sintética de 3 días en el reinicio. Desplegado (migración 0002). Falta probarlo en producción y la propuesta formal de cambio de Gantt con aprobación |
| 14 | ⬜ | Informe mensual imprimible (avisos, excedencias, reclamos y respuestas) |

## P2
| # | Estado | Tarea |
|---|---|---|
| 15 | ✅ | Calor/UV/viento/PM10 con el mismo motor (`climate_review`, escenario sintético); falta conectar una API de pronóstico real (declararla) |

## Docs que faltan
- `02-hardware.md`: pinout I2S del micrófono (P1).
- Verificar en el PDF de la Ordenanza 45 el plazo de 10 dh y el horario del art. 146 ([fuentes.md](fuentes.md)).
