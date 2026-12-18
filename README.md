# Root

Repositorio del equipo **Root** en el Hack 2026 CChC (18 al 20 de diciembre de 2026).

**Track:** Agentes para la obra

---

# StockSense — Bodega Inteligente con Agente Autónomo

Proyecto desarrollado para la **Hack 2026 CChC** (Track: *Agentes para la Obra*).

StockSense conecta balanzas IoT (**ESP32-S3 + 4G + 4 celdas de carga HX711 + 2 lectores RFID RC522**) con un backend serverless en **Cloudflare Workers + Hono + D1**, un agente autónomo con **Claude API** y alertas con aprobación en 1 clic vía **Gmail**.

## Estructura del repositorio

```text
Hack CCHC 2026/
├── worker/                 # API Cloudflare Workers (TypeScript + Hono + D1)
│   ├── .dev.vars.example   # Plantilla de variables de entorno / secretos locales
│   ├── package.json
│   ├── tsconfig.json
│   ├── wrangler.toml       # Configuración de Worker y binding D1 (DB)
│   └── src/
│       ├── index.ts        # Punto de entrada Hono (/ y /health)
│       ├── types.ts        # Tipos Env y modelos de D1
│       └── db/
│           ├── schema.sql  # Esquema SQLite para Cloudflare D1
│           └── seed.sql    # Datos realistas de obra en Chile
├── web/                    # Dashboard web (próxima etapa)
├── firmware/               # Firmware ESP32-S3 + HX711 + RC522 (próxima etapa)
└── docs/                   # Documentación y diagramas
```

## Requisitos previos

- **Node.js** 20+ (verificado con v24) y **npm**.
- Cuenta de Cloudflare (solo necesaria para desplegar o crear D1 remoto).

## Puesta en marcha local

Todos los comandos siguientes se ejecutan en **PowerShell** desde la carpeta `worker/`:

### 1. Instalar dependencias

```powershell
cd worker
npm install
```

### 2. Configurar variables de entorno locales

Copia la plantilla y completa tus credenciales (el archivo `.dev.vars` está ignorado por `.gitignore`):

```powershell
Copy-Item .dev.vars.example .dev.vars
```

Variables requeridas:

- `ANTHROPIC_API_KEY`
- `GMAIL_CLIENT_ID`
- `GMAIL_CLIENT_SECRET`
- `GMAIL_REFRESH_TOKEN`
- `GMAIL_FROM`
- `APPROVER_EMAIL`
- `APP_BASE_URL` (por defecto `http://127.0.0.1:8787` en local)
- `SIGNING_SECRET`
- `IOT_API_KEY`

### 3. Crear y poblar Cloudflare D1 local

Aplica el esquema SQL y carga los datos semilla en la base D1 local (`stocksense-db`):

```powershell
# Aplicar esquema (crea tablas e índices)
npm run db:schema:local
# Equivalente directo:
# npx wrangler d1 execute stocksense-db --local --file=./src/db/schema.sql

# Cargar datos de prueba (idempotente)
npm run db:seed:local
# Equivalente directo:
# npx wrangler d1 execute stocksense-db --local --file=./src/db/seed.sql
```

Para reiniciar esquema + seed en un solo paso:

```powershell
npm run db:reset:local
```

### 4. Inspeccionar la base de datos D1 local

```powershell
npx wrangler d1 execute stocksense-db --local --command="SELECT id, scale_channel, sku, name, current_units, current_weight_grams FROM materials ORDER BY scale_channel;"
npx wrangler d1 execute stocksense-db --local --command="SELECT (SELECT COUNT(*) FROM materials) AS materials, (SELECT COUNT(*) FROM workers) AS workers, (SELECT COUNT(*) FROM stock_events) AS stock_events;"
```

### 5. Levantar el entorno de desarrollo

```powershell
npm run dev
```

Luego verifica que el Worker y D1 respondan correctamente:

```powershell
Invoke-RestMethod http://127.0.0.1:8787/
Invoke-RestMethod http://127.0.0.1:8787/health
```

Respuesta esperada de `/health`:

```json
{
  "status": "ok",
  "database": "connected",
  "counts": {
    "materials": 4,
    "workers": 5,
    "stock_events": 8
  }
}
```

### 6. Verificación de tipos

```powershell
npm run typecheck
```

## Despliegue remoto en Cloudflare D1 (referencia)

Cuando quieras crear la base D1 en la nube:

```powershell
cd worker
npx wrangler login
npx wrangler d1 create stocksense-db
```

Actualiza `database_id` en `worker/wrangler.toml` con el UUID entregado y ejecuta:

```powershell
# Esquema y seed remotos
npm run db:schema:remote
npm run db:seed:remote

# Cargar secretos en producción
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put GMAIL_CLIENT_ID
npx wrangler secret put GMAIL_CLIENT_SECRET
npx wrangler secret put GMAIL_REFRESH_TOKEN
npx wrangler secret put SIGNING_SECRET
npx wrangler secret put IOT_API_KEY

# Desplegar el Worker
npm run deploy
```

## Datos iniciales incluidos (`seed.sql`)

- **4 materiales** mapeados a canales `1–4` de balanzas HX711:
  1. `MAT-TDW-001` — Tornillos drywall 6x1" (2.5 g/u, 180 u)
  2. `MAT-TRG-002` — Tarugos nylon 8mm (1.8 g/u, 140 u)
  3. `MAT-DCM-003` — Discos de corte metal 4.5" (28 g/u, 12 u)
  4. `MAT-ABR-004` — Abrazaderas metálicas (15 g/u, 65 u)
- **5 trabajadores** con UIDs RFID de ejemplo y cuadrillas (`Tabiquería`, `Eléctrica`, `Terminaciones`, `Gasfitería`, `Bodega`).
- **8 eventos de retiro** distribuidos en las últimas 6 horas para cálculo de tasa de consumo (*burn rate*).
