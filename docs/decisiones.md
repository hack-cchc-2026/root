# Registro de decisiones

Propósito: dejar trazabilidad de cada decisión técnica y su motivo (25% de la rúbrica).

| Fecha | Decisión | Motivo |
|---|---|---|
| 2026-12-18 | Correo (Gmail) en vez de Telegram para alertas y aprobación | El administrador de obra ya vive en el correo; deja registro formal y permite enlaces Aprobar/Rechazar |
| 2026-12-18 | Solo módulo bodega | Alcance acotado para lograr demo end-to-end en el fin de semana |
| 2026-12-18 | Software desde cero en el evento | Regla de avance construido (30% de la rúbrica); se usan librerías open source y agentes de IA |
| 2026-12-18 | LILYGO T-SIM7670G-S3 con 4G | Las bodegas de obra no siempre tienen WiFi; 4G hace la solución realista |
| 2026-12-18 | Solo SvelteKit (sin Hono) en Cloudflare Workers + D1 | Una sola app para API, panel y página de aprobación: un despliegue y un dominio; los `+server.ts` cubren lo que haría Hono |
| 2026-12-18 | Aprobación por página con POST, no por enlace GET directo | Gmail y los antivirus abren los enlaces solos y aprobarían compras sin que nadie las vea |
| 2026-12-18 | Proyección de quiebre calculada en código; Claude orquesta y redacta | Resultado auditable y repetible; el LLM no inventa números |
| 2026-12-18 | Balanzas con MDF y pernos (sin impresión 3D) | Materiales disponibles y rápidos de montar; montaje en voladizo es estándar para celdas tipo barra |
