# Registro de decisiones

Propósito: trazabilidad de cada decisión técnica y su motivo (25% de la rúbrica).

| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-12-18 | Software desde cero en el evento | Regla de avance construido (30%); se usan librerías open source y agentes de IA |
| 2026-12-18 | LILYGO T-SIM7670G-S3 con 4G | Obras y camiones no tienen WiFi; 4G hace la solución realista |
| 2026-12-18 | Solo SvelteKit (sin Hono) en Cloudflare Workers + D1 | Una sola app para API, panel y página de aprobación: un despliegue, un dominio |
| 2026-12-18 | Correo (Gmail) en vez de Telegram para aprobación y avisos | El jefe de obra y los proveedores ya trabajan por correo; deja registro formal y permite enlaces Aprobar/Rechazar |
| 2026-12-18 | Aprobación por página con POST, no por enlace GET directo | Gmail y los antivirus abren los enlaces solos y aprobarían planes sin que nadie los vea |
| 2026-12-18 | Gmail API con `fetch` y OAuth, sin SDK (rama `feat/agente`) | Compatible con Workers, sin dominio propio; SMTP queda de respaldo |
| 2026-12-19 | **Pivote a ObraPulse** (seguimiento de despachos críticos como restricciones) | StockSense fue objetado: recepción e inventario de bodega ya están cubiertos. ObraPulse calza con los dos ejemplos oficiales del Track 2 y con el estudio Gemines/CChC 2026 (79% plazos, 5% trazabilidad) |
| 2026-12-19 | Descartar Testigo (hormigón) | Detección temprana no validada técnicamente, defecto poco frecuente (~2–3%), ya hay soluciones en Chile y el mentor no puede validarla |
| 2026-12-19 | Sacar HX711 y todo pesaje del MVP | Reactiva la objeción del jurado y no sirve para pesar camiones |
| 2026-12-19 | Eliminar la cifra "13% de HH perdidas por falta de materiales" | No tiene respaldo verificable; se reemplaza por cifras del estudio Gemines/CChC 2026 |
| 2026-12-19 | Posición del camión desde la API de flota GPS del proveedor, no desde hardware propio | El camión es del proveedor; muchos ya tienen GPS de flota. No instalar nada en el camión responde la objeción "¿quién le pone el GPS?" y escala a cualquier proveedor con un adaptador |
| 2026-12-19 | Nuestro hardware (LILYGO 4G + RC522) va en el portón de obra | La hora real de llegada libera la restricción y mide al proveedor; el portón no suele tener WiFi |
| 2026-12-19 | Replay de ruta GPS grabada como modo de demo | El GNSS no tiene señal en el piso -1 de la CChC; la ruta real se graba afuera con la LILYGO y se entrega como "flota simulada" |
| 2026-12-19 | ETA, choques y puntaje calculados en código; Claude decide, propone y redacta | Resultado auditable y repetible; el LLM no inventa números |
| 2026-12-19 | Avisos a terceros bloqueados en código sin propuesta aprobada | La regla "nunca actúa solo" no depende del prompt |
| 2026-12-19 | Margen de alerta por proveedor (no por proveedor×material) en el MVP | Menos datos y misma demo; se separa si hay tiempo |
| 2026-12-19 | **Reemplaza "Solo SvelteKit (sin Hono)"**: monorepo con `api/` en Hono y `web/` en SvelteKit estático, servidos por un solo Worker | Cron nativo (`scheduled`) para la revisión antes de cada ventana; API independiente del panel para fuentes externas (flota, portón, chofer); trabajo en paralelo con tipos compartidos por el RPC de Hono; sigue siendo un despliegue y un dominio, sin CORS. Se renuncia al render en servidor, que la demo no necesita |
| 2026-12-19 | Migrar la lógica y la UI de `feat/obrapulse-1b` a Hono en Workers + SvelteKit estático + D1 + Claude, con mejoras (ETA desde posiciones, aprobación por POST, validación de ventanas en código, avisos reales) | Mantener el stack decidido y desplegable en Workers, reutilizando lo ya construido. Detalle en [10-estructura.md](10-estructura.md) |
| 2026-12-19 | Panel con shadcn-svelte y alias `#lib/*` en `components.json` | SvelteKit 3 eliminó `$lib`; la CLI de shadcn-svelte resuelve alias `#` desde `imports` de `package.json`, así que no hace falta reactivar `$lib` (opción obsoleta) |
| 2026-12-19 | `GET /api/dashboard` sin token | Solo lectura y datos ficticios; el proyector no tiene que guardar secretos. Las acciones (iniciar, reiniciar) siguen con `ADMIN_TOKEN` |
| 2026-12-19 | Con replay activo, la llegada al portón usa la hora simulada | La ventana y la ETA viven en el reloj simulado; con la hora real, la demo mostraría horas de atraso falsas |
