# Flujo completo y estado (sáb 19 dic)

Propósito: mostrar el recorrido completo de un despacho crítico, desde el proveedor hasta la obra, marcando qué está listo, qué está a medias y qué falta. Al final, los casos (camino feliz y alternativos) con su estado. Arquitectura general en [01-arquitectura.md](01-arquitectura.md); tareas en [TODO.md](TODO.md).

Leyenda: ✅ listo y probado · 🟡 hecho, falta probar o una parte · ⬜ falta

---

## 1. Flujo con estado

```mermaid
flowchart TD
  classDef listo fill:#d1fae5,stroke:#059669,color:#064e3b
  classDef parcial fill:#fef3c7,stroke:#d97706,color:#78350f
  classDef falta fill:#f3f4f6,stroke:#9ca3af,color:#6b7280,stroke-dasharray:4 3

  subgraph PROV[Proveedor]
    FLOTA["API de flota GPS real<br/>⬜ B11 (P3)"]:::falta
    CHOFER["Enlace del chofer<br/>⬜ B12 (P3)"]:::falta
    REPLAY["Flota simulada: replay late-rebar<br/>✅ B6"]:::listo
    RUTA["Ruta sobre calles reales (OSRM)<br/>✅ reemplaza F4"]:::listo
  end

  subgraph OP[ObraPulse · Worker + D1]
    SEED["Carga del día: OC, ventanas,<br/>partidas, cuadrillas · ✅ seed"]:::listo
    POS["POST /api/positions<br/>✅ B3"]:::listo
    ETA["ETA + conflicto en código<br/>✅ B4"]:::listo
    CRON["Revisión antes de la ventana<br/>(camión sin posición) · ✅ B10"]:::listo
    AG["Agente Claude: analiza, propone<br/>✅ B5 (probado en producción)"]:::listo
    MAIL["Correo de aprobación<br/>✅ U3 + U1 (llegó por Gmail)"]:::listo
    DEC["POST /api/proposals/:token<br/>aplica el plan · ✅ backend"]:::listo
    AVISOS["Agente: avisos proveedor y capataz<br/>✅ U4 (probado en producción)"]:::listo
    ARR["POST /api/arrivals: libera restricción<br/>y puntaje · ✅ B8 (local)"]:::listo
    PANEL["Panel en proyector<br/>🟡 U5 (mapa, propuestas y puntaje; falta proyector)"]:::parcial
  end

  subgraph OBRA[Obra]
    APPROVE["Página /approve en el celular<br/>✅ U2 (local)"]:::listo
    JEFE[Jefe de obra]
    PROVMAIL[Proveedor recibe nueva ventana]
    CAPMAIL[Capataz recibe cambio de tarea]
    QRCHOFER["Chofer muestra el QR de su enlace /d/&lt;token&gt;<br/>✅ U8 (local)"]:::listo
    QRBODE["Bodeguero escanea y confirma /arrive/&lt;token&gt;<br/>con GATE_TOKEN · ✅ U8 (local)"]:::listo
    PORTON["Portón RFID (opcional)<br/>lee UID ✅ F1 · POST 🟡 F3"]:::parcial
  end

  FLOTA -.-> POS
  CHOFER -.-> POS
  RUTA --> REPLAY
  REPLAY --> POS
  SEED --> ETA
  POS --> ETA
  ETA -- en riesgo --> AG
  CRON -- camión silencioso --> AG
  AG --> MAIL --> JEFE
  JEFE --> APPROVE --> DEC
  DEC -- aprobada --> AVISOS
  DEC -- rechazada: margen +5 min --> ETA
  AVISOS --> PROVMAIL
  AVISOS --> CAPMAIL
  QRCHOFER --> QRBODE --> ARR
  PORTON -.-> ARR
  ARR --> PANEL
  ETA --> PANEL
  DEC --> PANEL
```

## 2. Paso a paso

| # | Paso | Estado | Qué hay | Qué falta |
|---|---|---|---|---|
| 1 | Carga del día (OC, ventanas, partidas, cuadrillas) | ✅ | `data/seed.sql` sintético, se recarga con "Reiniciar" | Importar OC reales (iConstruye/ERP): fuera del MVP |
| 2 | Posición del camión | ✅ | Replay `late-rebar` sobre calles reales por `POST /api/positions`, igual que una flota real; mapa de seguimiento en el panel (U6) | API de flota real (B11) y enlace del chofer (B12) son P3 |
| 3 | ETA y conflicto (código) | ✅ | ETA, choque con ventana, grúa y partida con HH en riesgo; 31 tests | — |
| 4 | Agente propone y envía el correo | ✅ | Probado en producción: propuso la ventana de 12:00 y llegó el correo | — |
| 5 | Jefe de obra decide | ✅ | Página `/approve/[token]` + backend probados en local: aprobar mueve ventana y cuadrillas; rechazar sube el margen; doble clic da 409 | Deploy y abrir el enlace del correo real en el celular |
| 6 | Avisos al proveedor y al capataz | ✅ | Agente `decision` + bloqueo B7; probado en producción: correo al proveedor (nueva ventana) y al capataz (cambio de tarea al prearmado) | — |
| 7 | Llegada en la obra | ✅ | QR (U8): el chofer muestra el QR, el bodeguero lo escanea y confirma; probado en producción con dos celulares. Puntualidad contra la ventana comprometida. Portón RFID como opcional | — |
| 8 | Puntaje del proveedor | ✅ | Se actualiza en cada llegada (`on_time` / `late`) y se ve en el panel con el margen de alerta (U7) | — |
| — | Panel en el proyector | 🟡 | Agenda, camión, restricciones, propuestas del agente, puntualidad de proveedores, bitácora, iniciar/reiniciar | Verlo en el proyector; mapa (U6, P2) |

## 3. Casos

| # | Caso | Disparador | Qué hace ObraPulse | Estado | Cómo se probó |
|---|---|---|---|---|---|
| C1 | **Camino feliz con atraso** | Replay: fierro OC-1001 cae en un taco | Restricción en riesgo → agente propone 12:00 → correo → aprobación → avisos → llegada libera la restricción → puntaje | ✅ | Completo en producción: propuesta con reasignación al prearmado, aprobación en el celular, avisos al proveedor y al capataz, llegada por QR |
| C2 | Sin choque | Camión con ETA dentro de la ventana + margen | Solo actualiza el panel; no llama al agente | ✅ | Tests de ETA; en el replay, antes de las 08:43 no pasa nada |
| C3 | Rechazo | Jefe de obra rechaza | No avisa a nadie; sube el margen del proveedor 5 min (tope 30) | ✅ | Local: margen 10 → 15 |
| C4 | Doble decisión | Dos clics o enlace abierto dos veces | La segunda responde 409; el plan se aplica una vez | ✅ | Local |
| C5 | Ya hay una propuesta pendiente | Otra alerta para la misma OC | `proponer_plan` falla y el agente termina sin duplicar el correo | ✅ | Herramienta contra D1 local |
| C6 | Ventana propuesta no válida | El modelo elige una ventana ocupada o de otro recurso | El código rechaza el plan y el agente debe elegir otra | ✅ | Tests de `validatePlan` |
| C7 | Aviso sin aprobación | El agente intenta avisar con la propuesta pendiente | Bloqueado en código; queda `notification_blocked` en la bitácora | ✅ | Tests B7 + herramienta contra D1 local |
| C8 | Camión silencioso | Sin posición 15 min y su ventana empieza en < 1 h | El cron marca en riesgo y llama al agente | ✅ | Tests; no corre con replay cargado (evita alertas no ensayadas en la demo) |
| C9 | Llegada atrasada | Se confirma después del inicio de la ventana comprometida (aunque la aprobación la haya movido) | Restricción liberada, `late +1`, evento en bitácora | ✅ | Local: 37 min tarde contra la ventana original de 09:00 |
| C10 | Llegada a tiempo | Se confirma antes del inicio de la ventana | Restricción liberada, `on_time +1` | ✅ | Tests de `arrivalOutcome` |
| C11 | QR repetido | El bodeguero lo escanea y confirma dos veces | Devuelve la primera llegada con `duplicate: true`; no suma | ✅ | Local |
| C12 | QR desconocido | Token que no existe | La página dice "no corresponde a ningún despacho"; el POST da 404 | ✅ | Local |
| C13 | Gmail no configurado o caído | Faltan credenciales | El correo queda como "simulado" en la bitácora y la demo sigue | ✅ | Local (dry run) |
| C14 | Sin clave de Anthropic | Falta `ANTHROPIC_API_KEY` | El agente queda "omitido" en la bitácora; el resto funciona | ✅ | Local |
| C15 | Proveedor sin GPS de flota | — | ETA desde el enlace o aviso del chofer | ⬜ | B12 (P3): se cuenta en el pitch, no se muestra |
| C16 | El chofer confirma su propia llegada | Abre su QR y entra a `/arrive` desde la ruta | Sin `GATE_TOKEN` en su celular el POST da 401: solo el bodeguero confirma | ✅ | Local |
| C17 | Celular del bodeguero sin token o con uno malo | Primera vez o token rotado | Pide el token; si es inválido lo borra y avisa | ✅ | Revisado en código |

## 4. Lo que falta, en orden

1. ~~Página `/approve/[token]` (U2)~~ ✅ en local: falta deploy.
2. **Probar aprobar → avisos en producción** (U4).
3. ~~Llegada por QR (U8)~~ ✅ en local: falta migración 0004 + seed remotos y deploy.
4. **Propuestas y puntaje en el panel** (U5, U7).
5. ~~Ruta real (F4)~~: reemplazada por la ruta sintética sobre calles reales y el mapa (U6).
6. P2/P3: mapa (U6), API de flota real (B11), enlace del chofer (B12).
