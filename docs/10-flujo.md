# Flujo completo

Propósito: qué pasa, en orden, desde que se carga la Gantt hasta que se responde un reclamo. Quién actúa, qué decide el código, qué hace el agente y dónde se aprueba.

Regla de fondo: **los números los calcula el código** (días hábiles, dB, Leq, plazos); **el agente decide y redacta**; **lo que sale a vecinos o al municipio lo aprueba el jefe de obra**, y el bloqueo está en el código, no en el prompt.

## Vista general

```mermaid
flowchart LR
  G[Carta Gantt<br/>Excel obra A] -->|import_gantt.py| S[seed + D1]
  S -->|reset| C[Clasificación de ruido<br/>y plazos de aviso<br/>código]
  C --> F1[1. Aviso a vecinos]
  ESP[Sensor ESP32] -->|POST /api/noise cada 10 s| F2[2. Excedencia en vivo]
  V[Vecino /vecino/token] -->|Reportar ruido| F3[3. Reclamo]
  F1 --> J{Jefe de obra<br/>/approve/token}
  F3 --> J
  J -->|aprueba| OUT[Vecinos y municipio]
  F2 --> CAP[Capataz<br/>sin aprobación]
  F2 -->|sigue a los 15 min| JO[Jefe de obra<br/>sin aprobación]
```

## 0. Preparación (una vez)

| Paso | Quién | Qué pasa | Dónde |
|---|---|---|---|
| Importar la Gantt | Equipo | `scripts/import_gantt.py` lee el Excel y genera el seed: 113 actividades, 133 dependencias, 38 feriados, equipo, receptores y sensor | `data/seed_ruido.sql` |
| Reset | Operador (botón "Reiniciar") | Carga el seed y, en código, clasifica cada faena (alto, medio o bajo, con dB esperado) y calcula la fecha límite de aviso = inicio − 10 días hábiles | `POST /api/reset` → `classifyAndPlan` |
| Reloj de la demo | Código | "Hoy" = jue 25-mar-2027. La hora del día es la real (Santiago) | `demo_state` |

Resultado: 26 avisos planificados. Los de faenas que ya empezaron quedan como `enviado`. El de la **excavación masiva** (parte vie 9-abr) **vence hoy**: el panel lo muestra en rojo.

## 1. Aviso a vecinos antes de la faena ruidosa

```mermaid
sequenceDiagram
  participant Op as Operador (botón Revisión semanal)
  participant Ag as Agente
  participant DB as D1 (código)
  participant JO as Jefe de obra
  participant Vec as Vecinos y municipio
  Op->>Ag: weekly_lookahead
  Ag->>DB: listar_faenas_ruidosas
  DB-->>Ag: faenas, fechas límite, estado del aviso
  Ag->>DB: proponer_aviso_vecinos (texto)
  Note over DB: aviso → propuesto
  Ag->>JO: enviar_correo_aprobacion (enlace /approve)
  JO->>DB: Aprobar (POST /api/proposals/token)
  Note over DB: propuesta → approved, aviso → aprobado
  DB->>Ag: noise_decision
  Ag->>Vec: notificar_vecinos (texto aprobado + enlace /vecino)
  Ag->>Vec: notificar_municipio
  Note over DB: aviso → enviado
```

- El agente redacta el texto (máx. 5 líneas, español de obra). Las fechas y el plazo vienen del código.
- `notificar_vecinos` envía **el texto aprobado tal cual**; el modelo no lo puede cambiar. Sin propuesta `approved`, el código responde `notification_blocked`.
- Si el jefe rechaza, el aviso vuelve a `pendiente` y no sale nada.
- El agente también puede **proponer una reclasificación** si una faena quedó con el nivel equivocado (`proponer_reclasificacion`); la aprueba el jefe y es interna.

Estados del aviso: `pendiente` → `propuesto` → `aprobado` → `enviado`.

## 2. Excedencia en vivo: capataz en el minuto, jefe a los 15 min

```mermaid
sequenceDiagram
  participant ESP as Sensor ESP32
  participant W as Worker (código)
  participant Ag as Agente
  participant Cap as Capataz
  participant JO as Jefe de obra
  loop cada 10 s
    ESP->>W: POST /api/noise {sensor_id, leq_10s}
    W->>W: Leq 1 min + offset de calibración, reglas
  end
  W->>W: 3 min > 60 dB (en horario) o 1 min > 55 (fuera de horario)
  Note over W: abre alerta, atribuye faena activa y su capataz
  W->>Ag: noise_exceedance
  Ag->>W: contexto_alerta
  Ag->>Cap: notificar_capataz (medida concreta)
  W->>W: sigue sobre el límite a los 15 min
  W->>Ag: noise_exceedance (escalado)
  Ag->>JO: escalar_jefe_obra
  W->>W: primer minuto bajo el límite → cierra alerta
```

- Las reglas viven en `noise_rules.ts`: umbral, minutos seguidos, tolerancia fuera de horario y escalamiento son configuración (`POST /api/admin/config`).
- La faena responsable es la ruidosa en curso con más dB esperados. El capataz sale del responsable de esa faena en la Gantt.
- Capataz y jefe de obra son internos: **no requieren aprobación**, pero el código exige una alerta real (y `escalado = 1` para el jefe).
- En el panel: el medidor se pone rojo, aparece la alerta con el botón "Falsa alarma" y el sensor del mapa cambia a rojo.
- La medición es **indicativa y preventiva**, no oficial (eso es SMA/ETFA bajo DS 38).

Plan del día (`daily_plan`, botón "Plan del día"): el agente revisa las faenas ruidosas de hoy y manda a cada capataz sus medidas antes de partir (`faenas_ruidosas_hoy`, `notificar_capataz`).

## 3. Reclamo de un vecino: expediente y respuesta

```mermaid
sequenceDiagram
  participant Vec as Vecino
  participant W as Worker (código)
  participant Ag as Agente
  participant JO as Jefe de obra
  Vec->>W: Reportar ruido (/vecino/token): cuándo + comentario
  Note over W: reclamo → nuevo
  W->>Ag: complaint
  Ag->>W: armar_expediente
  W-->>Ag: medición ±30 min, faena activa, aviso previo, alertas, medidas
  Ag->>W: proponer_respuesta_vecino (texto)
  Note over W: reclamo → propuesto
  Ag->>JO: enviar_correo_aprobacion
  JO->>W: Aprobar (ve el expediente en /approve/token)
  W->>Ag: noise_decision
  Ag->>Vec: notificar_vecinos (respuesta aprobada)
  Note over W: reclamo → respondido
```

El expediente lo arma el código (`assembleDossier`), no el modelo:
- **Medición**: Leq máximo y promedio, minutos sobre el límite, en la ventana de ±30 min alrededor de la hora reportada.
- **Faena**: la ruidosa activa a esa hora y su nivel.
- **Aviso previo**: si se envió y si fue a tiempo.
- **Alertas y medidas**: qué se le dijo al capataz y al jefe, y a qué hora.

El vecino ve la respuesta en su misma página, en "Sus reportes", recién cuando se envió.

## Bloqueos en código

| Acción | Requisito | Si no se cumple |
|---|---|---|
| `notificar_vecinos` | Propuesta `approved` de aviso o de respuesta | `notification_blocked` en la bitácora; no sale nada |
| `notificar_municipio` | Propuesta `approved` de aviso (no de respuesta) | Igual |
| `notificar_capataz` | Rol de capataz | Error |
| `escalar_jefe_obra` | Alerta abierta y ya escalada por el código | Error |
| Herramientas por trigger | Cada evento solo ve sus herramientas, y el código lo revisa de nuevo | `tool not allowed` |
| `POST /api/noise` | `NOISE_TOKEN` | 401, o 503 si el secreto no está |
| Botones del operador | `ADMIN_TOKEN` | 401, o 503 |

## Guion de la demo en 4 pasos

1. **Panel** (`/`): jue 25-mar, pilas de socalzado en curso, aviso de la excavación masiva que **vence hoy**.
2. **Revisión semanal** → llega el correo al jefe → **Aprobar** en el celular → la bitácora muestra el envío a vecinos y municipio; el aviso pasa a `Enviado`.
3. **Sensor** sobre el límite → alerta en rojo → correo al capataz con la medida, con nombre y faena.
4. **Vecino** reporta ruido desde su enlace → el jefe recibe la respuesta con el expediente → Aprobar → el vecino ve la respuesta.

Detalle del guion y plan B en [06-demo.md](06-demo.md). Herramientas y triggers en [03-agente.md](03-agente.md). Endpoints en [04-api.md](04-api.md).
