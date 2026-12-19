-- Agente de ruido y vecinos (docs/03-agente.md). Fechas 'YYYY-MM-DD' (días hábiles de la Gantt), ts en Unix s.
-- Bitácora: todo lo que hace el agente, el sensor y el jefe de obra.
CREATE TABLE events (id INTEGER PRIMARY KEY, ts INTEGER,
  actor TEXT CHECK (actor IN ('agent','human','device','system')), type TEXT, detail_json TEXT);
-- Propuestas que aprueba el jefe de obra. token = credencial del enlace /approve/<token>.
CREATE TABLE proposals (id INTEGER PRIMARY KEY,
  kind TEXT CHECK (kind IN ('neighbor_notice','complaint_reply','reclassify')), plan_json TEXT, token TEXT UNIQUE,
  status TEXT CHECK (status IN ('pending','approved','rejected')) DEFAULT 'pending',
  created_at INTEGER, decided_at INTEGER, comment TEXT);

CREATE TABLE gantt_activities (id INTEGER PRIMARY KEY, edt TEXT, nombre TEXT, dur INTEGER, inicio TEXT, fin TEXT,
  critica INTEGER DEFAULT 0, holgura INTEGER, responsable_role TEXT);
CREATE TABLE gantt_deps (pred INTEGER REFERENCES gantt_activities(id), succ INTEGER REFERENCES gantt_activities(id), lag INTEGER DEFAULT 0);
CREATE TABLE holidays (fecha TEXT PRIMARY KEY);
-- Equipo de obra (ficticio). Correo por rol desde DEMO_EMAIL_* en el Worker, nunca en la base.
CREATE TABLE people (rol TEXT PRIMARY KEY, nombre TEXT, cargo TEXT);

-- Tabla editable patrón -> nivel (el jefe de obra la corrige). orden = prioridad.
CREATE TABLE noise_profiles (id INTEGER PRIMARY KEY, orden INTEGER, patron TEXT, nivel TEXT CHECK (nivel IN ('alto','medio','bajo')),
  db_esperado REAL, medidas TEXT);
CREATE TABLE activity_noise (activity_id INTEGER PRIMARY KEY REFERENCES gantt_activities(id),
  nivel TEXT CHECK (nivel IN ('alto','medio','bajo')), db_esperado REAL, medidas TEXT,
  origen TEXT CHECK (origen IN ('regla','agente','manual')) DEFAULT 'regla');

-- Receptores: vecinos, colegio, junta, municipio. token = credencial del enlace /vecino/<token>.
CREATE TABLE receptors (id INTEGER PRIMARY KEY, nombre TEXT, tipo TEXT CHECK (tipo IN ('vecino','colegio','junta','municipio')),
  lat REAL, lng REAL, token TEXT UNIQUE);
CREATE TABLE notices (id INTEGER PRIMARY KEY, activity_id INTEGER REFERENCES gantt_activities(id) UNIQUE,
  fecha_envio_limite TEXT, estado TEXT CHECK (estado IN ('pendiente','propuesto','aprobado','enviado')) DEFAULT 'pendiente',
  texto TEXT, enviado_at INTEGER);

CREATE TABLE sensors (id TEXT PRIMARY KEY, nombre TEXT, lat REAL, lng REAL);
CREATE TABLE noise_samples (id INTEGER PRIMARY KEY, sensor_id TEXT, ts INTEGER, leq_10s REAL, lmax REAL);
CREATE INDEX noise_samples_sensor_ts ON noise_samples(sensor_id, ts);
CREATE TABLE noise_alerts (id INTEGER PRIMARY KEY, sensor_id TEXT, ts_inicio INTEGER, ts_fin INTEGER, leq_max REAL,
  activity_id INTEGER REFERENCES gantt_activities(id), capataz TEXT /* rol en people */, fuera_horario INTEGER DEFAULT 0,
  estado TEXT CHECK (estado IN ('abierta','cerrada','falsa_alarma')) DEFAULT 'abierta', escalado INTEGER DEFAULT 0);
CREATE TABLE complaints (id INTEGER PRIMARY KEY, receptor_id INTEGER REFERENCES receptors(id), ts_reportado INTEGER,
  texto TEXT, expediente_json TEXT, respuesta TEXT,
  estado TEXT CHECK (estado IN ('nuevo','propuesto','respondido')) DEFAULT 'nuevo');

-- Configuración (una fila): umbrales, calibración, plazo de aviso y horario de faenas (JSON). Editable por el jefe.
CREATE TABLE noise_config (id INTEGER PRIMARY KEY CHECK (id = 1), config_json TEXT NOT NULL);
-- Reloj de la demo: "hoy" de la obra (la hora del día es la real).
CREATE TABLE demo_state (id INTEGER PRIMARY KEY CHECK (id = 1), today TEXT NOT NULL);
