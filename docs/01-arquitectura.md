# Arquitectura

Propósito: mostrar cómo fluye un dato desde la balanza hasta la aprobación de compra.

## Diagrama

```mermaid
flowchart LR
  subgraph Bodega
    B1[Balanza 1<br/>tornillos] --> H[HX711 x3]
    B2[Balanza 2<br/>tarugos] --> H
    B3[Balanza 3<br/>discos] --> H
    R[RC522<br/>tarjetas RFID] --> L
    H --> L[LILYGO T-SIM7670G-S3]
  end
  L -- HTTPS/JSON por 4G --> W[SvelteKit<br/>Cloudflare Workers]
  W <--> D[(D1)]
  W --> A[Agente<br/>Claude API + herramientas]
  A <--> D
  A --> G[Gmail API]
  G --> M[Administrador de obra]
  M -- Aprobar / Rechazar --> W
  P[Panel de bodega] <--> W
  C[Cámara: guía de despacho] -. visión .-> A
```

## Flujo
1. La LILYGO envía cada lectura estable de peso (y el último UID RFID leído) al Worker.
2. El Worker convierte peso → unidades y registra el movimiento en D1.
3. Con cada retiro y en la revisión antes del cierre diario, el agente proyecta quiebres.
4. Si hay riesgo, redacta la solicitud y la envía por correo con enlaces Aprobar/Rechazar.
5. La respuesta del administrador vuelve al Worker y ajusta umbrales.

## Decisiones
Ver [decisiones.md](decisiones.md).

## Pendiente
TODO: autenticación del dispositivo, manejo sin conectividad (buffer en el ESP32), cron de revisión diaria.
