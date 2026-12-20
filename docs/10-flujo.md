# Flujo completo

Propósito: qué pasa, en orden, desde que se carga la Gantt hasta que se responde un reclamo o se ajusta el plan del día. Quién actúa, qué decide el código, qué hace cada agente y dónde se aprueba.

Regla de fondo:
- **Los números los calcula el código**: días hábiles, dB, Leq, plazos, patrones y riesgos de clima.
- **El agente decide y redacta.**
- **Lo que sale a vecinos o al municipio lo aprueba el jefe de obra**, y el bloqueo está en el código, no en el prompt.

## Vista general: un equipo de 3 agentes anti-paralización

```mermaid
flowchart LR
  subgraph Entradas
    G[Carta Gantt<br/>Excel obra A]
    ESP[Sensor ESP32<br/>cada 10 s]
    QR[Vecino<br/>QR /comunidad o enlace]
    CL[Pronóstico del día<br/>escenario sintético]
    H[Historia de ruido<br/>últimos días]
  end
  subgraph Agentes["Equipo de agentes (un loop de Claude con herramientas por evento)"]
    AR[Agente de ruido<br/>avisos · alertas · tendencias]
    AC[Agente de comunidad<br/>reclamos y respuestas]
    AK[Agente de clima<br/>plan del día]
  end
  G --> AR
  ESP --> AR
  H --> AR
  QR --> AC
  CL --> AK
  AR --> JO{Jefe de obra<br/>aprueba}
  AC --> JO
  JO -->|aprobado| OUT[Vecinos y municipio]
  AR --> CAP[Capataz<br/>ejecuta]
  AC --> CAP
  AK --> CAP
  AR --> JT[Jefe de terreno<br/>informado]
  AC --> JT
  AK --> JT
  AR --> INS[Tarjeta Insights<br/>del panel]
  AK --> INS
```

En el panel, la pestaña **Agentes** muestra este catálogo y cada ejecución paso a paso (cada paso lleva el `run` de su ejecución en `events`).

Los tres "agentes" son el mismo loop (`api/src/agent/run.ts`) con otro evento, otras instrucciones y otro set de herramientas. Así se comparten el bloqueo, la bitácora y los tests.

## Cómo funciona un agente (cualquier evento)

```mermaid
sequenceDiagram
  participant E as Evento (botón, sensor, QR)
  participant R as runAgent (código)
  participant C as Claude
  participant T as Herramientas (código + D1)
  participant P as Personas (correo)
  E->>R: trigger + ids
  R->>R: hechos del evento y herramientas permitidas para ese trigger
  loop hasta 8 turnos
    R->>C: prompt + hechos + herramientas
    C-->>R: tool_use (qué herramienta, con qué texto)
    R->>R: ¿herramienta permitida? (se revisa de nuevo en código)
    R->>T: ejecuta
    T-->>R: datos calculados o error (p. ej. notification_blocked)
    T->>P: correo, solo si la herramienta lo hace y pasa sus reglas
    R->>R: registra cada paso en events (bitácora)
  end
  C-->>R: resumen en una frase → agent_done
```

| Evento | Agente | Lo dispara | Herramientas |
|---|---|---|---|
| `weekly_lookahead` | Ruido | Botón "Revisión semanal" | listar_faenas_ruidosas, proponer_aviso_vecinos, proponer_reclasificacion |
| `daily_plan` | Ruido | Botón "Plan del día" | faenas_ruidosas_hoy, notificar_capataz |
| `noise_exceedance` | Ruido | El código abre o escala una alerta | contexto_alerta, notificar_capataz, escalar_jefe_obra |
| `trend_review` | Ruido | Botón "Analizar tendencias" | tendencias_ruido, registrar_insight, notificar_capataz, notificar_jefe_terreno |
| `complaint` | Comunidad | Reclamo desde el QR o desde el enlace del vecino | armar_expediente, proponer_respuesta_vecino, notificar_capataz, notificar_jefe_terreno |
| `climate_review` | Clima | Botón "Revisar clima" | pronostico_clima, registrar_insight, notificar_capataz, notificar_jefe_terreno |
| `daily_report` | Reportes | Botón "Reporte del día" o 18:00 en modo automático | datos_reporte_dia, enviar_reporte_jefe_terreno |
| `noise_decision` | Comunidad | El jefe de obra aprueba en la pestaña Aprobaciones | notificar_vecinos, notificar_municipio |

Roles:
- El **jefe de obra** (administrador de obra) aprueba lo que sale.
- El **jefe de terreno** queda informado.
- El **capataz** ejecuta.

## 0. Preparación (una vez)

| Paso | Quién | Qué pasa | Dónde |
|---|---|---|---|
| Importar la Gantt | Equipo | `scripts/import_gantt.py` lee el Excel y genera el seed: 113 actividades, 133 dependencias, 38 feriados, equipo (con jefa de terreno), receptores (con el receptor del QR, sin token) y sensor | `data/seed_ruido.sql` |
| Reinicio | Operador ("Reiniciar demo") | Carga el seed. En código: clasifica cada faena (nivel y dB esperado), calcula la fecha límite de aviso (inicio − 10 días hábiles) y siembra 3 días de historia de ruido (08:30–10:00 sobre el límite) | `POST /api/reset` |
| Reloj de la demo | Código | "Hoy" es el jue 25-mar-2027; la hora del día es la real (Santiago) | `demo_state` |

Resultado: 26 avisos planificados. El de la **excavación masiva** (parte el vie 9-abr) **vence hoy** y el panel lo muestra en rojo.

## 1. Aviso a vecinos antes de la faena ruidosa (agente de ruido)

```mermaid
sequenceDiagram
  participant Op as Operador
  participant Ag as Agente de ruido
  participant DB as D1 (código)
  participant JO as Jefe de obra
  participant Vec as Vecinos y municipio
  Op->>Ag: weekly_lookahead
  Ag->>DB: listar_faenas_ruidosas
  DB-->>Ag: faenas, fechas límite, estado del aviso
  Ag->>DB: proponer_aviso_vecinos (texto)
  Note over DB: queda en la pestaña Aprobaciones (contador en el menú)
  JO->>DB: Aprobar en la app
  DB->>Ag: noise_decision
  Ag->>Vec: notificar_vecinos y notificar_municipio (texto aprobado tal cual)
  Note over DB: aviso → enviado (también aparece en /comunidad)
```

- Estados del aviso: `pendiente` → `propuesto` → `aprobado` → `enviado`.
- Si no hay una propuesta `approved`, el código responde `notification_blocked` y no sale nada.
- Si el jefe rechaza, el aviso vuelve a `pendiente`.

## 2. Excedencia en vivo (agente de ruido)

```mermaid
sequenceDiagram
  participant ESP as Sensor ESP32
  participant W as Worker (código)
  participant Ag as Agente de ruido
  participant Cap as Capataz
  participant JO as Jefe de obra
  loop cada 10 s
    ESP->>W: POST /api/noise {sensor_id, leq_10s}
    W->>W: Leq 1 min + calibración, reglas
  end
  W->>W: 3 min > 60 dB (en horario) o 1 min > 55 (fuera)
  Note over W: abre alerta, atribuye faena activa y capataz
  W->>Ag: noise_exceedance
  Ag->>Cap: notificar_capataz (medida concreta)
  W->>Ag: sigue sobre el límite a los 15 min → escalado
  Ag->>JO: escalar_jefe_obra
  W->>W: primer minuto bajo el límite → cierra la alerta
```

- Umbral, minutos seguidos y escalamiento son configuración. En la demo, el "Modo demo" los baja a 1 y 2 min.
- La medición es **indicativa y preventiva**, no oficial: la medición legal la hacen la SMA o una ETFA bajo el DS 38.

## 3. Reclamo por QR o enlace (agente de comunidad)

```mermaid
sequenceDiagram
  participant Vec as Vecino (QR /comunidad)
  participant W as Worker (código)
  participant Ag as Agente de comunidad
  participant Cap as Capataz
  participant JT as Jefe de terreno
  participant JO as Jefe de obra
  Vec->>W: categoría (ruido, polvo, camiones, horario, seguridad, otro) + texto
  W-->>Vec: folio COM-0001
  W->>Ag: complaint
  Ag->>W: armar_expediente
  W-->>Ag: medición ±30 min, faena, aviso previo, alertas, medidas
  Ag->>Cap: notificar_capataz por WhatsApp (mitigación según categoría) → tarea del día
  Ag->>JT: notificar_jefe_terreno
  Ag->>W: proponer_respuesta_vecino
  Note over W: queda en Aprobaciones con el expediente
  JO->>W: Aprobar en la app
  W->>Ag: noise_decision
  Ag->>Vec: notificar_vecinos (respuesta aprobada)
```

- El expediente lo arma el código (`assembleDossier`). Si la categoría no es ruido, los dB del expediente son solo contexto.
- `/comunidad` es pública:
  - muestra la fase, el avance según programa, el horario, las medidas de hoy y los avisos enviados;
  - no muestra datos personales ni tokens;
  - acepta hasta 20 reportes cada 10 minutos.

## 4. Tendencias: aprender de los días anteriores (agente de ruido)

```mermaid
flowchart LR
  H[Leq por minuto<br/>3 días] -->|trends.ts| P[Patrón: misma hora<br/>≥ 15 min sobre el límite<br/>en ≥ 2 días]
  P --> T[tendencias_ruido<br/>+ faena, ruta crítica, holgura]
  T --> A{Claude decide}
  A -->|sin holgura| M[Mover lo ruidoso<br/>a otra franja del día]
  A -->|con holgura| R[Correr la faena<br/>sin tocar la ruta crítica]
  M --> I[registrar_insight → tarjeta Insights]
  R --> I
  I --> C[notificar_capataz + jefe de terreno]
```

Ejemplo real de la prueba: "3 días seguidos 8:00–10:00 sobre el límite en pilas de socalzado". Como la faena es ruta crítica y no tiene holgura, la recomendación fue dejar la excavación y el vibrado para después de las 10:00.

## 5. Clima: ajustar el plan del día (agente de clima)

```mermaid
flowchart LR
  F[Pronóstico por hora<br/>temp, UV, viento, lluvia, PM10] -->|climate.ts| K[Franjas sobre umbral<br/>PM10 8–10 · UV 13–15 · viento 15–17]
  G[Faenas de hoy<br/>capataz, ruta crítica, holgura] --> A
  K --> A{Claude cruza<br/>riesgo × faena}
  A --> I[registrar_insight<br/>agente de clima]
  A --> C[notificar_capataz<br/>humectar, pausas, adelantar izajes]
  A --> J[notificar_jefe_terreno<br/>resumen]
```

- La demo corre en 2027, así que el pronóstico es un **escenario sintético** y la herramienta lo dice. En producción vendría de una API de pronóstico, que habría que declarar.
- Los umbrales son indicativos y están por verificar ([fuentes.md](fuentes.md)).

## 6. Tareas del día y reporte al jefe de terreno

```mermaid
flowchart LR
  A[Agentes<br/>ruido · comunidad · clima] -->|notificar_capataz| W[WhatsApp al capataz]
  A -->|mismo mensaje| T[Tarea del día<br/>pestaña Tareas]
  JO[Jefe de obra recorre la obra] -->|cumplida / no cumplida + nota| T
  T --> R[datos_reporte_dia<br/>código]
  AL[Alertas, reclamos,<br/>avisos, insights] --> R
  R --> AR[Agente de reportes<br/>escribe el resumen]
  AR -->|correo completo| JT[Jefe de terreno]
  AR --> P[Pestaña Reportes]
```

- Cada `notificar_capataz` manda el WhatsApp y crea la tarea en el mismo paso, en código.
- Sin credenciales de Meta, el WhatsApp queda en la bitácora como `whatsapp_dry_run`. La tarea se crea igual.
- Meta solo permite texto libre dentro de las 24 h desde que el capataz le escribió al número de la obra; fuera de esa ventana hace falta una plantilla aprobada.

## Bloqueos en código

| Acción | Requisito | Si no se cumple |
|---|---|---|
| `notificar_vecinos` | Propuesta `approved` de aviso o de respuesta | `notification_blocked`; no sale nada |
| `notificar_municipio` | Propuesta `approved` de aviso | Igual |
| `notificar_capataz` | Rol de capataz | Error |
| `escalar_jefe_obra` | Alerta abierta y ya escalada por el código | Error |
| Herramientas por evento | Cada evento solo ve las suyas, y el código lo revisa de nuevo | `tool not allowed` |
| `POST /api/noise` | `NOISE_TOKEN` | 401, o 503 si falta el secreto |
| Decidir una propuesta | Sesión de admin; una sola decisión por propuesta | 409 si ya se decidió |
| Panel y botones | Sesión de admin o `ADMIN_TOKEN` | 401, o 503 si falta el secreto |
| `POST /api/comunidad/reclamo` | Categoría válida, texto de 5 a 500 caracteres, tope de 20 cada 10 min | 400 o 429 |

Guion de la demo (máx. 5 min) en [06-demo.md](06-demo.md). Herramientas en [03-agente.md](03-agente.md). Endpoints en [04-api.md](04-api.md).
