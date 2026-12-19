# Arquitectura

Propósito: mostrar cómo fluye un dato desde el GPS del camión hasta la aprobación del jefe de obra y la llegada al portón.

## Diagrama

```mermaid
flowchart LR
  subgraph Camion[Camión del proveedor]
    L[LILYGO T-SIM7670G-S3<br/>GNSS + 4G]
  end
  subgraph Porton[Portón de obra]
    R[RC522 + tarjetas]
  end
  RP[scripts/ replay<br/>ruta grabada] -. demo .-> W
  L -- POST /api/positions --> W[SvelteKit<br/>Cloudflare Workers]
  R -- POST /api/arrivals --> W
  W <--> D[(D1)]
  W --> A[Agente<br/>Claude API + herramientas]
  A <--> D
  A --> G[Gmail API]
  G --> J[Jefe de obra]
  J -- Aprobar / Rechazar --> W
  W --> G2[Avisos: proveedor y capataz]
  P[Panel] <--> W
```

## Flujo
1. La LILYGO (o el replay) envía la posición cada N segundos; el Worker la guarda en `positions`.
2. El Worker calcula la ETA en código y, si cambió más que el margen del proveedor, llama al agente.
3. El agente consulta conflictos (ventana, grúa, partida, cuadrilla) y, si hay riesgo, propone un plan y lo envía por correo.
4. El jefe de obra abre el enlace y confirma; el Worker aplica el plan y el agente redacta los avisos al proveedor y al capataz.
5. Al pasar la tarjeta en el portón, el Worker registra la llegada, libera la restricción y actualiza el puntaje del proveedor.
6. Un cron revisa cada ventana a una hora fija antes de su inicio (camión sin posición = riesgo).

## Decisiones
Ver [decisiones.md](decisiones.md).

## Pendiente
TODO: token por dispositivo, buffer de posiciones sin señal en el ESP32, frecuencia del cron.
