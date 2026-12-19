# Cómo funciona ObraPulse

Propósito: explicar por secciones qué resuelve ObraPulse y cómo funciona. Los diagramas usan Mermaid (se ven en GitHub y en la vista previa de VS Code).

---

## 1. Qué resuelve

En obra nadie sabe dónde viene el material ni si va a llegar a tiempo. La OC ya es digital, pero el despacho se sigue por correo (93%) y WhatsApp (88%). El atraso se descubre cuando la cuadrilla y la grúa ya están esperando.

| Hoy | Con ObraPulse |
|---|---|
| Solo 5% tiene trazabilidad del pedido en tiempo real | Cada despacho crítico tiene posición y hora estimada de llegada |
| 84% ha tenido problemas por no saber dónde venía su pedido | El agente avisa antes del atraso, no después |
| 67% no logra coordinar despachos con el avance real | El atraso se cruza con la ventana, la grúa, la partida y la cuadrilla |
| 15% de la jornada semanal se va en problemas con proveedores | El agente arma el plan y redacta los mensajes; el jefe de obra solo decide |
| Solo 28% tiene política formal; lo aprendido no vuelve al proveedor | Cada llegada actualiza el puntaje de puntualidad del proveedor |

Cifras: estudio Gemines/CChC 2026 (43 mandantes socias de la CChC).

## 2. Para quién

| Rol | Qué hace con ObraPulse |
|---|---|
| Jefe de obra / oficina técnica | **Dueño.** Recibe el plan por correo y aprueba o rechaza |
| Bodeguero | Escanea el QR del chofer y confirma la llegada |
| Chofer | Recibe un enlace con el QR de su despacho |
| Capataz | Recibe el cambio de tarea aprobado |
| Proveedor | Recibe la nueva ventana; su puntualidad queda registrada |

## 3. Vista general

```mermaid
flowchart LR
  subgraph Proveedor
    F[API de flota GPS<br/>del proveedor]
    CH[Chofer sin GPS de flota<br/>enlace o aviso]
  end
  subgraph Obra
    P["Bodeguero<br/>escanea el QR del chofer"]
    J[Jefe de obra]
    C[Capataz]
  end
  subgraph ObraPulse[ObraPulse · Cloudflare Workers + D1]
    AD[Adaptador de flota]
    ETA[Cálculo de ETA<br/>y conflictos · código]
    AG[Agente<br/>Claude + herramientas]
    DB[(D1)]
    PN[Panel]
  end
  F -- posición cada 1 min --> AD
  CH -. respaldo .-> AD
  AD --> ETA
  ETA -- hay riesgo --> AG
  AG <--> DB
  AG -- plan por correo --> J
  J -- Aprobar / Rechazar --> AG
  AG -- aviso nueva ventana --> F2[Proveedor]
  AG -- cambio de tarea --> C
  P -- confirma llegada --> DB
  DB --> PN
```

## 4. Paso a paso

1. **Carga del día**: OC, ventanas (grúa/portón), partidas y cuadrillas. Cada material crítico es una **restricción** de su partida (Last Planner).
2. **Camión en ruta**: ObraPulse lee la posición desde la API de flota del proveedor (ver sección 5).
3. **ETA y conflicto** (código): distancia restante ÷ velocidad reciente. Si la ETA pasa la ventana más el margen del proveedor, revisa el choque con grúa, partida y cuadrilla.
4. **Plan** (agente): busca una ventana libre, propone mover el despacho y, si la cuadrilla quedaría esperando, reasignarla a una tarea sin material pendiente; lo envía por correo al jefe de obra.
5. **Decisión**: el jefe de obra aprueba desde el celular. Recién entonces se avisa al proveedor (nueva ventana) y al capataz (cambio de tarea).
6. **Llegada**: el chofer muestra el QR de su enlace y el bodeguero lo escanea con la cámara del celular. Se registra la hora real y la restricción se libera.
7. **Puntaje**: la puntualidad del proveedor se actualiza contra la ventana que comprometió (no la reprogramada).

```mermaid
sequenceDiagram
  autonumber
  participant FL as API de flota
  participant OP as ObraPulse (código)
  participant AG as Agente (Claude)
  participant JO as Jefe de obra
  participant PR as Proveedor
  participant CA as Capataz
  participant BO as Bodeguero (QR)

  loop cada 1 min
    OP->>FL: posición del camión de OC-1001
    FL-->>OP: lat, lon, velocidad
    OP->>OP: ETA y choque con ventana
  end
  OP->>AG: ETA 09:40, ventana 09:00 (en riesgo)
  AG->>OP: detectar_conflicto · buscar_ventana_libre
  OP-->>AG: choca con hormigón en grúa 10:30; libre 12:00
  AG->>JO: correo: "fierro a 12:00, enfierradores al prearmado piso 9"
  JO->>OP: Aprobar (página + botón)
  OP->>AG: propuesta aprobada
  AG->>PR: nueva ventana 12:00
  AG->>CA: cambio de tarea
  BO->>OP: escanea el QR del chofer (hora real)
  OP->>OP: libera restricción · puntaje del proveedor
```

## 5. De dónde viene la posición del camión

El camión es del proveedor o de su transportista, no de la obra. ObraPulse **no instala nada en el camión**: se conecta al GPS de flota que el proveedor ya tiene.

```mermaid
flowchart TD
  Q{¿El proveedor tiene<br/>GPS de flota con API?}
  Q -- sí --> A1[1 · Adaptador de flota<br/>consulta la API cada 1 min<br/>o recibe webhook]
  Q -- no --> Q2{¿El chofer tiene celular?}
  Q2 -- sí --> A2[2 · Enlace de seguimiento<br/>el navegador comparte la ubicación]
  Q2 -- no --> A3[3 · Aviso manual<br/>correo o mensaje con hora estimada]
  A1 --> I[Misma entrada:<br/>POST /api/positions]
  A2 --> I
  A3 --> I
  I --> E[ETA y conflictos]
```

- Por qué el proveedor comparte el dato: el estudio le recomienda dar "aviso de despacho, hora estimada y alerta temprana de atraso", la puntualidad pesa 4,9 de 5 al elegir proveedor, y para materiales críticos la constructora puede pedirlo como condición de la OC.
- Cada plataforma de flota tiene su API: se escribe un adaptador por plataforma que normaliza a `{ lat, lon, speed_kmh, ts }`.
- **En la demo** usamos una "flota simulada": un replay de una ruta sintética ajustada a calles reales (Colina → Las Condes por la Ruta 5), entregado por la misma entrada. Cambiarlo por una API real es cambiar el adaptador, no el agente.

## 6. Llegada a la obra: QR del chofer

```mermaid
flowchart LR
  CH[Chofer<br/>enlace /d/&lt;token&gt;] -- muestra el QR --> BO[Celular del bodeguero<br/>cámara]
  BO -- "/arrive/&lt;token&gt; + GATE_TOKEN" --> W[ObraPulse<br/>POST /api/arrivals]
  RF[Portón RFID opcional<br/>LILYGO + RC522] -. misma entrada .-> W
```

- **Rol en obra**: registra la hora real de llegada, que es el dato que libera la restricción y mide al proveedor.
- **Por qué QR**: no hay nada que instalar en la obra ni tarjetas que repartir; el chofer ya tiene celular y el bodeguero confirma en un segundo.
- **Quién confirma**: solo un celular con el `GATE_TOKEN` (el del bodeguero). El chofer no puede marcar "llegué" desde la ruta con su propio enlace.
- **Hardware opcional**: el portón RFID (LILYGO 4G + RC522, `firmware/`) usa la misma entrada con el UID de una tarjeta. A futuro, la patente leída por cámara (la Res. Ex. SII N° 144 la exige en la guía desde mayo de 2027) podría confirmar sola.

## 7. Qué decide el agente y qué no

| El agente hace solo | Solo con aprobación del jefe de obra |
|---|---|
| Seguir el camión y calcular la ETA | Mover una ventana de grúa o portón |
| Detectar choques con ventana, grúa, partida y cuadrilla | Avisar al proveedor |
| Buscar ventanas libres y armar el plan | Avisar al capataz o reasignar una cuadrilla |
| Redactar y enviar el correo de aprobación | |
| Liberar la restricción al llegar y actualizar el puntaje | |

Los números (ETA, choques, puntaje) los calcula el código; Claude decide, propone y redacta. Los avisos a terceros están bloqueados en código si la propuesta no está aprobada.

## 8. Estados de una restricción

```mermaid
stateDiagram-v2
  [*] --> abierta: OC cargada
  abierta --> en_riesgo: ETA pasa la ventana
  en_riesgo --> abierta: plan aprobado (nueva ventana)
  en_riesgo --> en_riesgo: plan rechazado (sube el margen)
  abierta --> liberada: llegada confirmada (QR)
  en_riesgo --> liberada: llegada confirmada (atrasada)
  liberada --> [*]
```

## 9. Cómo se corrige y aprende

- Cada aprobación o rechazo queda registrado en `events` con comentario opcional.
- Un rechazo sube el margen de alerta de ese proveedor: menos falsas alarmas.
- Cada llegada suma o resta a la puntualidad del proveedor, visible en la próxima OC.

## 10. Qué necesita en una empresa real

- OC desde iConstruye o el ERP.
- Programa de obra o lookahead (ventanas, partidas, cuadrillas).
- Acceso a la API de flota de cada proveedor crítico (o enlace de seguimiento del chofer).
- Correo corporativo.
- Celular del bodeguero con el token de la obra (o portón conectado, opcional).
- Una política de qué decisiones requieren aprobación.

Decisiones: ver [decisiones.md](decisiones.md). Contratos: ver [04-api.md](04-api.md).
