-- Tareas del día (lo que los agentes pidieron al capataz) que el jefe de obra marca como cumplidas.
CREATE TABLE tasks (id INTEGER PRIMARY KEY, fecha TEXT NOT NULL, ts INTEGER NOT NULL, agente TEXT NOT NULL, responsable TEXT NOT NULL,
  texto TEXT NOT NULL, estado TEXT NOT NULL CHECK (estado IN ('pendiente','cumplida','no_cumplida')) DEFAULT 'pendiente', nota TEXT, updated_at INTEGER);
CREATE INDEX tasks_fecha ON tasks(fecha);
-- Reporte diario: datos calculados en código + resumen del agente; se envía al jefe de terreno.
CREATE TABLE reports (id INTEGER PRIMARY KEY, fecha TEXT NOT NULL, ts INTEGER NOT NULL, resumen TEXT NOT NULL, datos_json TEXT NOT NULL);
