-- StockSense D1 Schema (SQLite / Cloudflare D1)
-- Compatible con ejecución local y remota.

CREATE TABLE IF NOT EXISTS materials (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  unit_weight_grams REAL NOT NULL CHECK (unit_weight_grams > 0),
  current_weight_grams REAL NOT NULL DEFAULT 0 CHECK (current_weight_grams >= 0),
  current_units INTEGER NOT NULL DEFAULT 0 CHECK (current_units >= 0),
  min_threshold_units INTEGER NOT NULL CHECK (min_threshold_units >= 0),
  reorder_qty INTEGER NOT NULL CHECK (reorder_qty > 0),
  unit_cost_clp INTEGER NOT NULL CHECK (unit_cost_clp >= 0),
  supplier_name TEXT NOT NULL,
  supplier_email TEXT NOT NULL,
  lead_time_hours INTEGER NOT NULL CHECK (lead_time_hours > 0),
  scale_channel INTEGER NOT NULL UNIQUE CHECK (scale_channel BETWEEN 1 AND 4)
);

CREATE TABLE IF NOT EXISTS workers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rfid_uid TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL,
  crew_name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stock_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  worker_id INTEGER REFERENCES workers(id) ON DELETE SET NULL,
  delta_weight_grams REAL NOT NULL,
  delta_units INTEGER NOT NULL,
  units_after INTEGER NOT NULL CHECK (units_after >= 0),
  event_type TEXT NOT NULL CHECK (event_type IN ('withdrawal', 'restock', 'unauthorized_withdrawal')),
  device_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  material_id INTEGER NOT NULL REFERENCES materials(id) ON DELETE RESTRICT,
  requested_qty INTEGER NOT NULL CHECK (requested_qty > 0),
  estimated_cost_clp INTEGER NOT NULL CHECK (estimated_cost_clp >= 0),
  urgency TEXT NOT NULL DEFAULT 'normal' CHECK (urgency IN ('normal', 'critical')),
  ai_reasoning TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  approval_token TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS agent_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trigger_event_id INTEGER REFERENCES stock_events(id) ON DELETE SET NULL,
  tool_name TEXT NOT NULL,
  input_json TEXT NOT NULL,
  output_json TEXT NOT NULL,
  reasoning TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_stock_events_material_created
  ON stock_events(material_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_stock_events_worker
  ON stock_events(worker_id);

CREATE INDEX IF NOT EXISTS idx_purchase_orders_material_status
  ON purchase_orders(material_id, status);

CREATE INDEX IF NOT EXISTS idx_agent_logs_trigger
  ON agent_logs(trigger_event_id, created_at DESC);
