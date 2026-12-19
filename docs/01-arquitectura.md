# Cómo funciona ObraPulse

Propósito: explicar por secciones qué resuelve ObraPulse, cómo funciona y dónde entra nuestro hardware. Los diagramas usan Mermaid (se ven en GitHub y en la vista previa de VS Code).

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
| Bodeguero | Opera el portón: pasa la tarjeta cuando llega el camión |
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
    P["Portón conectado<br/>LILYGO 4G + RC522<br/>(nuestro hardware)"]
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
  P -- llegada RFID por 4G --> DB
  DB --> PN
```

## 4. Paso a paso

1. **Carga del día**: OC, ventanas (grúa/portón), partidas y cuadrillas. Cada material crítico es una **restricción** de su partida (Last Planner).
2. **Camión en ruta**: ObraPulse lee la posición desde la API de flota del proveedor (ver sección 5).
3. **ETA y conflicto** (código): distancia restante ÷ velocidad reciente. Si la ETA pasa la ventana más el margen del proveedor, revisa el choque con grúa, partida y cuadrilla.
4. **Plan** (agente): busca una ventana libre, propone mover el despacho y reasignar la cuadrilla, y lo envía por correo al jefe de obra.
5. **Decisión**: el jefe de obra aprueba desde el celular. Recién entonces se avisa al proveedor (nueva ventana) y al capataz (cambio de tarea).
6. **Llegada**: el bodeguero pasa la tarjeta del camión en el portón conectado. Se registra la hora real y la restricción se libera.
7. **Puntaje**: la puntualidad del proveedor se actualiza para la próxima OC.

```mermaid
sequenceDiagram
  autonumber
  participant FL as API de flota
  participant OP as ObraPulse (código)
  participant AG as Agente (Claude)
  participant JO as Jefe de obra
  participant PR as Proveedor
  participant CA as Capataz
  participant PT as Portón (LILYGO + RC522)

  loop cada 1 min
    OP->>FL: posición del camión de OC-1001
    FL-->>OP: lat, lon, velocidad
    OP->>OP: ETA y choque con ventana
  end
  OP->>AG: ETA 09:40, ventana 09:00 (en riesgo)
  AG->>OP: detectar_conflicto · buscar_ventana_libre
  OP-->>AG: choca con hormigón en grúa 10:30; libre 12:00
  AG->>JO: correo: "fierro a 12:00, carpinteros a losa piso 7"
  JO->>OP: Aprobar (página + botón)
  OP->>AG: propuesta aprobada
  AG->>PR: nueva ventana 12:00
  AG->>CA: cambio de tarea
  PT->>OP: tarjeta del camión (hora real)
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
- **En la demo** usamos una "flota simulada": un replay de la ruta real que grabamos con nuestra LILYGO, entregado por el mismo adaptador. Cambiarlo por una API real es cambiar el adaptador, no el agente.

## 6. Nuestro hardware: el portón conectado

```mermaid
flowchart LR
  T[Tarjeta Mifare<br/>del camión] -- 13,56 MHz --> R[RC522]
  R -- SPI --> L[LILYGO T-SIM7670G-S3<br/>ESP32-S3 + 4G]
  L -- "POST /api/arrivals<br/>por 4G" --> W[ObraPulse]
  L -. GNSS: grabó la ruta de la demo .-> RT[(data/routes/real.json)]
```

- **Rol en obra**: registra la hora real de llegada en el portón, que es el dato que libera la restricción y mide al proveedor. Sin este dato el sistema depende de que alguien anote la llegada.
- **Por qué 4G**: el portón de una obra rara vez tiene WiFi estable.
- **Por qué RFID**: el bodeguero pasa una tarjeta en un segundo, sin escribir nada. En una obra real puede ser un tag en el camión o la lectura de patente de la guía (la Res. Ex. SII N° 144 la exige desde mayo de 2027).
- **GNSS de la LILYGO**: lo usamos el sábado para grabar una ruta real afuera (el GPS no tiene señal en el piso -1). Esa ruta alimenta la flota simulada de la demo.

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
  abierta --> liberada: llegada en portón
  en_riesgo --> liberada: llegada en portón (atrasada)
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
- Portón conectado (LILYGO + lector) en cada obra.
- Una política de qué decisiones requieren aprobación.

Decisiones: ver [decisiones.md](decisiones.md). Contratos: ver [04-api.md](04-api.md).
