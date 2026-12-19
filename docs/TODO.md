# Pendientes

Propósito: tareas por persona, en orden. Primero end-to-end, después features. Contratos en [04-api.md](04-api.md); si cambias uno, avisa.

Prioridad: **P1** imprescindible · **P2** si va bien · **P3** si sobra tiempo

Roles: **HW** hardware/firmware · **BE** backend/agente · **UI** panel/correo · **PD** pitch/datos. TODO: poner nombres.

## Estado (actualizado sáb 03:00)
Leyenda: ✅ listo · 🟡 en curso / parcial · ⬜ pendiente · ⛔ bloqueado

**Listo**
- App desplegada en un Worker: `api/` (Hono + D1) y `web/` (SvelteKit 3 estático) → https://obrapulse.mmoraga-m3.workers.dev
- Esquema D1 migrado y seed cargado (local y remoto).
- `POST /api/positions`: valida, guarda, recalcula la ETA y pasa la restricción a "en riesgo" (con token, desplegado).
- ETA, conflictos (ventana, grúa, partida con HH) y ventanas libres, con tests.
- Ruta sintética `late-rebar` y replay + reset desplegados (en riesgo a las 08:43, llega 37 min tarde).
- 🟡 Panel mínimo (U5): `GET /api/dashboard` + panel shadcn-svelte (agenda grúa/portón, camión, restricciones, bitácora, iniciar/reiniciar). Desplegado; falta verlo en el proyector. Local: `npm run dev` desde la raíz.

**Siguiente en el camino crítico**
1. **Backend completo en local** (agente, propuestas, aprobación, avisos, cron, llegada). Desplegado con secretos; alerta → propuesta → correo probado en producción. Falta probar aprobar → avisos y la llegada con tarjeta.
2. ✅ U2 página `/approve/[token]` desplegada; aprobación desde el celular probada en producción.
3. ✅ **U8 llegada por QR** lista en local; falta migración 0004 + seed remotos y deploy.
4. Propuestas en el panel (U5).

**Necesita al equipo**
- Secretos: Anthropic y Gmail (`wrangler secret put`); correos de prueba ficticios; nombres por rol; avisar a gabmarinh.
- Avisar al equipo que la llegada pasa a QR (U8) y el portón RFID queda opcional.
- F4 descartado: no se puede grabar afuera; la ruta de demo es sintética sobre calles reales (`scripts/snap_route.py`).

## Hitos
- ✅ **Sáb 03:00**: app desplegada con esquema, seed y `POST /api/positions` respondiendo (logrado 02:00).
- **Sáb 08:00**: ruta real grabada afuera (HW).
- **Sáb 12:00**: end-to-end con replay: posición → ETA → choque → propuesta → correo → aprobación → avisos → panel mínimo.
- **Control de avance (sáb)**: mostrar el end-to-end.
- **Sáb 20:00**: portón conectado en vivo y congelar alcance.
- **Dom 02:00**: congelar código; solo demo, video y ficha.
- **Dom 09:00**: ficha cerrada.

## Plan por bloques hasta el sábado 12:00
| Bloque | HW | BE | UI | PD |
|---|---|---|---|---|
| **Sáb 00:30–03:00** | F1 pinout + RC522 leyendo UID, F2 GNSS por serial | B1 esqueleto `api/` (Hono + D1) + `web/` desplegado, B2 esquema, B3 `/api/positions` | U1 traer clientes de `feat/agente` a `api/`, probar envío | D1 datos sintéticos + seed, D2 rutas sintéticas |
| **Sáb 03:00–05:00** (dormir por turnos) | F3 `POST /api/arrivals` por 4G | B4 ETA + `detectar_conflicto` + test | U2 página `/approve/:token` + POST | D3 guion de demo |
| **Sáb 07:00–09:00** | F4 grabar ruta real afuera → `data/routes/real.json` | B5 `runAgent` con herramientas y prompt | U3 correo de propuesta con enlace | D4 ruta `late-rebar` desde la real |
| **Sáb 09:00–11:00** | F5 portón completo (LED/buzzer, cola sin señal) | B6 replay `/api/replay/start` + disparador `eta_changed` | U4 avisos proveedor/capataz tras aprobar, U5 panel mínimo | D5 preguntas al mentor |
| **Sáb 11:00–12:00** | Apoyo integración | **Integración end-to-end** | **Integración end-to-end** | Ensayo del guion |

---

## Hardware / firmware (HW)
| # | Estado | P | Tarea | Hecho cuando |
|---|---|---|---|---|
| F1 | ✅ | P1 | Confirmar board/PSRAM en `platformio.ini`, quitar HX711, agregar TinyGSM; pinout libre para RC522; leer UID | Compila un ejemplo de LILYGO; UID por serial; tabla en `02-hardware.md` — probado en la placa: RC522 `0x92`, 11 UID leídos (lista en `02-hardware.md`) |
| F2 | 🟡 | P1 | Leer GNSS por serial | Lat/lon válidos con cielo abierto — programa `gnss` probado bajo techo (módem y GNSS encendidos, sin fix); falta probarlo afuera |
| F3 | 🟡 | P3 | (Opcional, reemplazado por U8) Portón: `POST /api/arrivals` por 4G con `GATE_TOKEN` | Pasar la tarjeta da `200` del backend desplegado — demo por WiFi (env `gate`), 4G en env `gate-4g` (sin señal en el piso -1). Probado: la tarjeta llega al backend desplegado por WiFi + HTTPS en ~1,9 s (`401` con token de relleno). Falta el valor de `GATE_TOKEN` en `secrets.h` y un UID real en D1 |
| F4 | ⛔ | P3 | Grabar ruta real afuera (punto cercano → obra) | Descartado: no se puede salir a grabar. Reemplazo: `late-rebar` ajustada a calles reales con `scripts/snap_route.py` (mismos tiempos) |
| F5 | ⬜ | P3 | Feedback LED/buzzer + cola de llegadas sin señal | Corte de 1 min sin perder la llegada |
| F6 | ⬜ | P2 | Maqueta: portón rotulado, camión de juguete con su QR (y patente ficticia si se hace U9) | Lista para demo |

## Backend / agente (BE)
| # | Estado | P | Tarea | Hecho cuando |
|---|---|---|---|---|
| B1 | ✅ | P1 | Esqueleto: workspaces, `api/` (Hono + D1) y `web/` (SvelteKit estático) en un Worker, desplegado | `/` y `/api/health` responden en la URL pública — https://obrapulse.mmoraga-m3.workers.dev |
| B2 | ✅ | P1 | Migración con el esquema de `04-api.md` | Tablas en D1 remoto |
| B3 | ✅ | P1 | `ingestPosition` + `POST /api/positions` (entrada única para flota, replay y chofer) | `curl` actualiza `trucks.eta_ts` — token `POSITIONS_TOKEN` en producción; ETA respecto al `ts` (replay con reloj simulado) |
| B4 | ✅ | P1 | `calcular_eta`, `detectar_conflicto`, `buscar_ventana_libre` + test | Ruta `late-rebar` da ~40 min de atraso y choque con la grúa — `api/src/lib/eta.ts` + 7 tests; escenario del guion inline (el archivo `late-rebar.json` es D2) |
| B5 | ✅ | P1 | `runAgent` con tool use (cliente de `feat/agente`) + prompt (rol, autonomía, formato) | Con el choque, crea una propuesta coherente — `api/src/agent/` con SDK oficial; probado en producción: detecta el choque, propone la ventana de 12:00 y envía el correo |
| B6 | ✅ | P1 | `/api/replay/start` + `/api/reset` | Demo repetible sin hardware — replay perezoso + reset con `ADMIN_TOKEN`, desplegado (migración 0002 remota) |
| B7 | ✅ | P1 | Bloqueo en código de avisos sin propuesta aprobada | Test: `notificar_proveedor` falla con propuesta `pending` — `api/src/agent/notify.ts` + 5 tests; envío inyectado, falta conectar Gmail (U1) |
| B8 | ✅ | P1 | `/api/arrivals`: llegada, liberar restricción, puntaje | Tarjeta → restricción `released` — `api/src/lib/arrivals.ts` + 3 tests; probado en local (37 min tarde, `late` +1, repetida no suma). Falta `wrangler secret put GATE_TOKEN` y deploy |
| B9 | ✅ | P2 | Rechazo ajusta `alert_margin_min` | Rechazo cambia el margen — +5 min, tope 30; probado en local |
| B10 | ✅ | P2 | Cron antes de cada ventana | Camión sin posición genera alerta — `lib/window-check.ts` + tests; no corre con replay cargado |
| B11 | ⬜ | P3 | Adaptador de una API de flota real (cron cada 1 min) | Posición real entra por `ingestPosition` |
| B12 | ⬜ | P3 | Enlace del chofer `/track/:token` o aviso por correo | Posición/hora del chofer actualiza la ETA |

## Panel / correo (UI)
| # | Estado | P | Tarea | Hecho cuando |
|---|---|---|---|---|
| U1 | ✅ | P1 | Integrar `agent/claude.ts` y `agent/gmail.ts` de `feat/agente` en `api/src/` | Correo de prueba sale desde el Worker — Gmail en `api/src/mail/`, Claude con SDK; correo real recibido en producción (vía `MAIL_TO_OVERRIDE`) |
| U2 | ✅ | P1 | Vista `web/` `approve/[token]` + `GET/POST /api/proposals/:token` | Aprobar desde el celular cambia el estado — página shadcn-svelte (detalle, comentario, Aprobar/Rechazar, estado ya decidido) probada en local (aprobar 200, segundo intento 409, rechazar 200, token desconocido 404) y desplegada; aprobación real desde el celular en producción |
| U3 | ✅ | P1 | Plantilla del correo de propuesta | Se entiende en 5 s en un celular — `sendApprovalEmail` en `lib/proposals.ts` |
| U4 | 🟡 | P1 | Avisos al proveedor y al capataz tras aprobar | Llegan dos correos — agente `decision` + B7; en producción llegó el del proveedor (ventana 12:00–13:00). El del capataz no salió porque el plan no reasignaba la cuadrilla (correcto según B7): ahora `detectar_conflicto` ofrece tareas sin material pendiente (Prearmado de fierro piso 9) y el prompt pide reasignar; falta deploy y ensayo |
| U5 | 🟡 | P1 | Panel mínimo (`/api/dashboard`): ventanas, restricciones, propuestas | Se ve en el proyector — `GET /api/dashboard` + panel shadcn-svelte (agenda, camión, restricciones, bitácora, iniciar/reiniciar); desplegado; tarjeta «Propuestas del agente» (estado, nueva ventana, cambios de cuadrilla, resumen, comentario; la pendiente resaltada) probada en local; falta deploy y verlo en el proyector |
| U6 | ✅ | P2 | Mapa con el camión y su ETA | El camión se mueve en el replay — tarjeta «Seguimiento» con Leaflet + OSM en gris: ruta planificada, tramo recorrido (rojo si está en riesgo), camión con OC y ETA, obra con su geocerca; probado en local con el replay; falta deploy |
| U7 | ✅ | P2 | Puntaje por proveedor | Cambia tras la llegada — tarjeta «Puntualidad de proveedores» (% a tiempo, barra roja bajo 70%, a tiempo/tarde, margen de alerta); probado en local: llegada por QR sube 6→7 a tiempo; falta deploy |
| U8 | ✅ | P1 | Llegada por QR: token por camión (migración + seed), `POST /api/arrivals` acepta el token además del UID, `/d/<token>` muestra el QR al chofer, `/arrive/<token>` confirma solo con `GATE_TOKEN` en el celular del bodeguero; dependencia `qrcode` declarada | Escanear el QR del chofer y confirmar libera la restricción y suma al puntaje — probado en local: sin token 401, confirmar 200, repetido `duplicate`, token desconocido 404, restricción `released`; el QR decodificado abre `/arrive/<token>`. Falta migración 0004 remota, seed remoto y deploy |
| U9 | ⬜ | P3 | Foto de la patente al confirmar: Claude lee la patente, el código la compara con la esperada; si no coincide avisa, no bloquea; se guarda el texto, no la imagen | La bitácora anota "patente coincide / no coincide" |

## Pitch / datos (PD)
| # | Estado | P | Tarea | Hecho cuando |
|---|---|---|---|---|
| D1 | 🟡 | P1 | Datos sintéticos + seed (`05-datos-sinteticos.md` sin TODO) | Seed carga en D1 — `data/seed.sql` cargado en local y remoto; faltan coords reales de la obra, UID de tarjetas y correos de prueba (fuera del repo) |
| D2 | ✅ | P1 | Ruta sintética `late-rebar` | Replay produce el choque del guion — `data/routes/late-rebar.json`: 08:25 a tiempo, taco 08:40–09:10, llega 09:37 (37 min tarde); en riesgo a las 08:43. Ajustada a calles reales desde Colina por la Ruta 5 (`scripts/snap_route.py`): mismos tiempos, verificado |
| D3 | ⬜ | P1 | Guion y ensayo (`06-demo.md`) | Demo en 3 min |
| D4 | ⬜ | P1 | Mentoría con Cristóbal López (`08-mentorias.md`) | Notas escritas |
| D5 | ⬜ | P1 | Láminas del pitch con cifras Gemines | Revisadas por el equipo |
| D6 | ⬜ | P1 | Video de respaldo | Archivo local |
| D7 | ⬜ | P1 | Ficha + `decisiones.md` + `09-declaracion.md` al día | **Dom 09:00** |
| D8 | ⬜ | P3 | Guías de despacho impresas (correcta y con faltante) | Listas para foto en portón |
