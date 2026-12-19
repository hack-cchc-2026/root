-- Esquema de docs/04-api.md §5
CREATE TABLE sites (id TEXT PRIMARY KEY, name TEXT, address TEXT,
  lat REAL, lon REAL, geofence_m INTEGER DEFAULT 150, unload_cutoff INTEGER /* corte municipal de descargas */);
CREATE TABLE suppliers (id TEXT PRIMARY KEY, name TEXT, email TEXT,
  on_time INTEGER DEFAULT 0, late INTEGER DEFAULT 0, alert_margin_min INTEGER DEFAULT 10);
CREATE TABLE crews (id TEXT PRIMARY KEY, name TEXT, foreman TEXT, email TEXT);
CREATE TABLE activities (id TEXT PRIMARY KEY, site_id TEXT REFERENCES sites(id), name TEXT,
  start_at INTEGER, crew_id TEXT REFERENCES crews(id), hh_at_risk_per_hour REAL);
CREATE TABLE windows (id INTEGER PRIMARY KEY, site_id TEXT REFERENCES sites(id),
  resource TEXT CHECK (resource IN ('crane','gate')), start_at INTEGER, end_at INTEGER,
  status TEXT CHECK (status IN ('free','booked')) DEFAULT 'free');
CREATE TABLE orders (id TEXT PRIMARY KEY, supplier_id TEXT REFERENCES suppliers(id),
  material TEXT, quantity REAL, unit TEXT,
  window_id INTEGER REFERENCES windows(id), activity_id TEXT REFERENCES activities(id),
  critical INTEGER DEFAULT 0, needs_crane INTEGER DEFAULT 0);
CREATE TABLE restrictions (id INTEGER PRIMARY KEY, order_id TEXT REFERENCES orders(id),
  activity_id TEXT REFERENCES activities(id),
  status TEXT CHECK (status IN ('open','at_risk','released')) DEFAULT 'open', updated_at INTEGER);
CREATE TABLE trucks (id TEXT PRIMARY KEY, vehicle_id TEXT UNIQUE, rfid_uid TEXT UNIQUE,
  order_id TEXT REFERENCES orders(id), supplier_id TEXT REFERENCES suppliers(id),
  eta_ts INTEGER);
CREATE TABLE positions (id INTEGER PRIMARY KEY, vehicle_id TEXT, ts INTEGER,
  lat REAL, lon REAL, speed_kmh REAL);
CREATE INDEX positions_vehicle_ts ON positions(vehicle_id, ts);
CREATE TABLE proposals (id INTEGER PRIMARY KEY, order_id TEXT REFERENCES orders(id),
  kind TEXT, plan_json TEXT, subject TEXT, body TEXT, token TEXT UNIQUE,
  status TEXT CHECK (status IN ('pending','approved','rejected')) DEFAULT 'pending',
  created_at INTEGER, decided_at INTEGER, comment TEXT);
CREATE TABLE arrivals (id INTEGER PRIMARY KEY, truck_id TEXT REFERENCES trucks(id),
  ts INTEGER, on_time INTEGER, delay_min INTEGER);
CREATE TABLE events (id INTEGER PRIMARY KEY, ts INTEGER,
  actor TEXT CHECK (actor IN ('agent','human','device','system')), type TEXT, detail_json TEXT);
