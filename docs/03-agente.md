# Agente

Propósito: qué hace el agente, con qué herramientas y hasta dónde llega solo.

Regla de oro: **todos los números (dB, Leq, fechas, días hábiles, duraciones) salen de código**. Claude decide qué proponer y redacta. Mensajes en español de obra, máximo 5 líneas.

## Disparadores
| Trigger | Cuándo | Qué hace |
|---|---|---|
| `weekly_lookahead` | Una vez por semana (y a pedido del operador) | Revisa las faenas ruidosas de los próximos 15 días hábiles y propone los avisos a vecinos que vencen |
| `daily_plan` | 07:30 | Plan del día de faenas ruidosas por capataz, con medidas concretas |
| `noise_exceedance` | Cuando el código detecta una excedencia (umbral o fuera de horario) | Avisa al capataz de la faena; escala al jefe si sigue después de 15 min |
| `complaint` | Cuando un vecino reporta desde su enlace o desde el QR público (`/comunidad`, con categoría: ruido, polvo, camiones, horario, seguridad, otro) | Arma el expediente y propone la respuesta; si no es ruido, pide la mitigación al capataz e informa al jefe de terreno |
| `trend_review` | A pedido (menú ⋮ → Analizar tendencias) | Busca franjas horarias que se repiten sobre el límite en los últimos días y publica insights con el cambio de programa recomendado |
| `climate_review` | A pedido (menú ⋮ → Revisar clima); en producción 07:30 | Cruza el pronóstico por hora con las faenas de hoy, publica insights con el ajuste del plan, avisa al capataz e informa al jefe de terreno |
| `daily_report` | Cierre del día (botón "Reporte del día" o modo automático 18:00) | Reporte completo al jefe de terreno |
| `decision` | Cuando el jefe de obra aprueba en la pestaña Aprobaciones | Envía lo aprobado (aviso a vecinos, respuesta, informe al municipio) |

La detección de excedencias es código, no agente (`noise_rules.ts`): Leq de 1 min sobre el umbral (60 dB(A) indicativo + offset de calibración) durante ≥ 3 min seguidos, o cualquier Leq > 55 dB(A) fuera del horario de faenas (45 dB(A) de 21 a 07 h, DS 38 Zona II nocturno).

## Herramientas
| Herramienta | Trigger | Qué hace | Calcula |
|---|---|---|---|
| `listar_faenas_ruidosas(dias_habiles=15)` | weekly_lookahead | Faenas ruidosas por venir con nivel, dB esperado y fecha límite de aviso (inicio − 10 dh) | Código |
| `proponer_aviso_vecinos(activity_id, texto)` | weekly_lookahead | Guarda el aviso (qué, cuándo, horario, medidas, contacto) como propuesta | Claude redacta |
| `faenas_ruidosas_hoy()` | daily_plan | Faenas ruidosas en curso hoy, con capataz y medidas sugeridas | Código |
| `notificar_capataz(capataz, mensaje)` | daily_plan, noise_exceedance, complaint, trend_review, climate_review | Instrucción al capataz por **WhatsApp** (Meta Cloud API; sin aprobación). Queda como tarea del día que el jefe marca cumplida | Claude redacta |
| `contexto_alerta(alert_id)` | noise_exceedance | Serie de dB, faena activa, capataz y minutos sobre el umbral | Código |
| `escalar_jefe_obra(alert_id, mensaje)` | noise_exceedance | Aviso al jefe de obra (falla si la excedencia dura menos de 15 min) | Claude redacta |
| `armar_expediente(complaint_id)` | complaint | Serie de dB ±30 min de la hora reportada, faena activa, aviso enviado y su fecha, alertas y medidas | Código |
| `proponer_respuesta_vecino(complaint_id, texto)` | complaint | Guarda la respuesta como propuesta | Claude redacta |
| `proponer_reclasificacion(activity_id, nivel, motivo)` | weekly_lookahead | Sugiere cambiar el nivel de ruido de una faena dudosa; el jefe confirma | Claude propone |
| `tendencias_ruido()` | trend_review | Por hora y día: minutos sobre el límite y Leq; patrones (misma hora con ≥ 15 min sobre el límite en ≥ 2 días, horas contiguas juntas) y faena en curso con holgura, ruta crítica y capataz (`trends.ts`) | Código |
| `registrar_insight(titulo, hallazgo, recomendacion)` | trend_review | Publica el hallazgo en la tarjeta Insights del Resumen (interno) | Claude redacta |
| `pronostico_clima()` | climate_review | Pronóstico por hora (escenario sintético en la demo), franjas sobre los umbrales y faenas de hoy con capataz, ruta crítica y holgura (`climate.ts`) | Código |
| `notificar_jefe_terreno(asunto, mensaje)` | complaint, trend_review, climate_review | Aviso interno al jefe de terreno (informado, sin aprobación) | Claude redacta |
| `datos_reporte_dia()` | daily_report | Alertas, reclamos por categoría, avisos enviados, tareas con su estado, insights y aprobaciones pendientes del día (`ops.ts`) | Código |
| `enviar_reporte_jefe_terreno(resumen)` | daily_report | Guarda el reporte (pestaña Reportes) y lo manda completo por correo al jefe de terreno | Claude redacta el resumen |
| `notificar_vecinos(proposal_id, mensaje)` | decision | Envía el aviso o la respuesta aprobada | Bloqueado sin aprobación |
| `notificar_municipio(proposal_id, mensaje)` | decision | Envía al municipio lo aprobado | Bloqueado sin aprobación |

Cada trigger solo ve sus herramientas. Además, `notificar_vecinos` y `notificar_municipio` fallan en código si la propuesta no está `approved`, y leen destinatario y datos de la propuesta aprobada, no del modelo.

Roles: el **jefe de obra** (administrador de obra) aprueba lo que sale **en la app** (pestaña Aprobaciones, sin correo), el **jefe de terreno** queda informado y el **capataz** ejecuta. Los insights llevan el agente que los generó (ruido o clima); el equipo anti-paralización es un solo loop con herramientas por evento.

## Automáticos y programados
- **Siempre automáticos**: `noise_exceedance` (sensor), `complaint` (QR o enlace) y `noise_decision` (aprobación).
- **Programados**: `daily_plan` y `climate_review` a las 07:30, `trend_review` y `daily_report` a las 18:00, `weekly_lookahead` los lunes 08:00. Corren solos solo con el **modo automático** activo (Bitácora y config; cron del Worker). Apagado, se ejecutan con los botones. En la demo queda apagado porque el reloj de la obra es simulado.

## Reglas de autonomía
- **Puede solo**: clasificar faenas, medir, detectar excedencias, avisar al capataz, escalar al jefe de obra, redactar avisos, respuestas y expedientes.
- **No puede sin aprobación del jefe de obra**: escribir a vecinos ni al municipio, ni cambiar la Gantt (la reprogramación de P1 también es una propuesta).
- Una propuesta pendiente por faena o reclamo a la vez.
- Todo queda en `events`.

## Corrección
- El jefe edita la tabla faena → nivel de ruido (`noise_profiles` y `activity_noise`, con origen regla/agente/manual).
- Marca falsas alarmas y ajusta el umbral y el offset de calibración.
- Cada aprobación, rechazo y edición queda en `events`.

## Las 5 preguntas del jurado
1. **Dueño**: el jefe de obra, que aprueba todo lo que sale a terceros. El capataz recibe las alertas de su faena.
2. **Cuándo actúa**: (a) lookahead semanal de faenas ruidosas, con avisos que cumplan los 10 días hábiles; (b) 07:30, plan del día por capataz; (c) en tiempo real, cuando el Leq supera el umbral o hay ruido fuera de horario; (d) cuando llega un reclamo.
3. **Hasta dónde llega solo**: clasifica, mide, alerta al capataz y escala al jefe si el exceso dura más de 15 min; redacta avisos, respuestas y expedientes. Nada sale a vecinos ni al municipio, ni cambia la Gantt, sin aprobación.
4. **Cómo se corrige**: el jefe edita la tabla faena → ruido, marca falsas alarmas y ajusta umbral y calibración; todo queda registrado.
5. **Qué necesita en una empresa real**: la Gantt (Excel o MS Project), 1-3 sensores (o un celular), un sonómetro de referencia para calibrar, la lista de receptores (vecinos, colegio, junta de vecinos) y un correo corporativo.
