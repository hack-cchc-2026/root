# Arquitectura

Propósito: mostrar cómo fluye cada evidencia hasta la propuesta y el reclamo.

## Diagrama

```mermaid
flowchart LR
  subgraph Obra
    S[Sonda DS18B20<br/>en la losa] --> L[LILYGO T-SIM7670G-S3]
    R[RC522<br/>tags en probetas] --> L
    F[Foto guía mixer] -.-> W
    AU[Audio capataz] -.-> W
  end
  L -- HTTPS/JSON por 4G<br/>buffer offline --> W[SvelteKit<br/>Cloudflare Workers]
  RP[scripts/ replay] -. series grabadas .-> W
  W <--> D[(D1)]
  W --> A[Agente<br/>Claude API: tools, visión, PDF]
  A <--> D
  A --> G[Gmail API]
  G --> J[Jefe de obra]
  J -- Aprobar / Rechazar --> W
  LAB[Laboratorio: PDF 7 días] --> G
  P[Panel] <--> W
```

## Flujo
1. **Recepción**: se sube la foto de la guía → `leer_guia` crea la entrega. Se escanean las probetas (RFID) y se asignan a un elemento (texto o audio).
2. **Monitoreo**: la LILYGO envía lecturas de temperatura en lotes (o el replay las inyecta). El backend calcula madurez y resistencia estimada en código.
3. **Evaluación periódica**: con cada lote, el agente compara contra la banda. Bajo la banda → marca "en observación" y envía una propuesta (`ensayo_temprano` / `bloquear_descimbre`) con Aprobar/Rechazar.
4. **Cierre**: llega el PDF del laboratorio → `leer_informe_lab` + `evaluar_cumplimiento`. Si no cumple, propone el reclamo; al aprobarlo se envía y baja la nota del proveedor.
5. Cada acción queda en `events` (auditoría).

## Decisiones
Ver [decisiones.md](decisiones.md).

## Pendiente
TODO: autenticación del dispositivo, lectura del correo del laboratorio (polling Gmail vs subida manual), cron de evaluación.
