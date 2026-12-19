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
| 2026-12-19 | Firmware con la configuración oficial de LILYGO (`board = esp32s3box`, PSRAM OPI) y el fork de TinyGSM de LILYGO fijado a un commit | El TinyGSM oficial no soporta el SIM7670G; copiar el env probado por el fabricante evita fallas de arranque por flash/PSRAM mal configuradas |
| 2026-12-19 | RC522 en un bus SPI propio (GPIO 16/15/7, SS 39, RST 40), los mismos que LILYGO asigna al SimShield | Pines que llegan a los headers y no chocan con módem, SD ni LED; no compartir el bus con la SD evita interferencias |
| 2026-12-19 | Dos programas de firmware (`gate` y `gnss`) como envs de PlatformIO, no un modo dentro del mismo programa | El GNSS solo se usa para grabar la ruta de la demo; separarlo deja el portón simple y sin el módem GNSS encendido |
| 2026-12-19 | Portón por WiFi (hotspot) en la demo; 4G queda como env `gate-4g` | En el piso -1 no hay señal LTE ni antena LTE. Se descarta Bluetooth: el ESP32-S3 solo tiene BLE y haría falta un celular que reenvíe; por WiFi la placa llega directo al backend con el mismo contrato |
| 2026-12-19 | El portón por WiFi valida el certificado del backend contra raíces fijas (GTS, ISRG, SSL.com) en vez de `setInsecure()` | El token viaja en el header y la red de la demo es un hotspot compartido; las raíces cubren las CA que Cloudflare rota |
| 2026-12-19 | El grabador imprime cada fix como una línea `POINT {json}` con `ts` UTC del GNSS | Un script convierte la captura en `data/routes/real.json` (mismo formato que `late-rebar.json`) sin depender del reloj del PC |
| 2026-12-19 | Avisos a terceros reciben `proposal_id` y leen ventana y cuadrilla del plan aprobado | El agente no puede avisar algo distinto de lo aprobado aunque el modelo se equivoque; Claude solo redacta el texto |
| 2026-12-19 | A tiempo = antes del inicio de la ventana (no del fin) | Con el fin, un atraso de 37 min dentro de una ventana de 1 h contaría como cumplido y el puntaje no mediría nada |
| 2026-12-19 | Agente con el SDK oficial `@anthropic-ai/sdk` (no el `claude.ts` con fetch de `feat/agente`); Gmail sí se reutiliza | Tipos y errores del SDK, reintentos y respaldo ante rechazos sin código propio; funciona en Workers. Gmail no tiene SDK equivalente liviano |
| 2026-12-19 | Solo Claude (`claude-opus-5-5`, esfuerzo medio); sin Gemini | Un proveedor, una clave y un punto de falla menos para la demo; la rama `feat/obra-agent` queda como referencia |
| 2026-12-19 | Herramientas por disparador: alertas solo proponen, decisiones solo avisan | La regla "nunca avisa sin aprobación" se refuerza también en qué herramientas ve el modelo, no solo en el bloqueo de B7 |
| 2026-12-19 | Sin credenciales de Gmail, los correos quedan como `mail_dry_run`; `MAIL_TO_OVERRIDE` redirige todo a un correo de prueba | La demo no se cae si falla el OAuth, y nunca se escribe a direcciones del seed |
| 2026-12-19 | Cron `window_check` no corre con un replay cargado | El reloj de la demo se congela al final de la ruta y el cron lanzaría alertas no ensayadas de las ventanas siguientes durante el pitch |
| 2026-12-19 | El token de aprobación nunca sale en el dashboard ni en `events`; `/api/admin/proposals` (ADMIN_TOKEN) entrega los enlaces | El token es la credencial para aprobar y el dashboard es público |
| 2026-12-19 | La llegada se confirma con un QR que el chofer recibe por enlace y el bodeguero escanea (`GATE_TOKEN` en su celular); el portón RFID queda opcional | Nada que instalar ni tarjetas que repartir: abarata el piloto; solo el celular con el token confirma, así el chofer no puede marcar "llegué" desde la ruta. La foto de la patente queda como verificación opcional (U9) |
| 2026-12-19 | Sin grabación de ruta real (F4): la ruta de demo se ajusta a calles reales con OSRM manteniendo la distancia en línea recta de cada punto, y el panel muestra un mapa (Leaflet + OSM) | No se puede salir a grabar; la ETA usa la distancia en línea recta, así que los tiempos del guion (en riesgo 08:40–08:43, llega 37 min tarde) no cambian y el mapa ya no muestra un camión cruzando edificios |
