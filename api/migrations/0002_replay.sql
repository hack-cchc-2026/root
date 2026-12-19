-- Estado del replay de la demo (una sola fila). El replay avanza "perezoso": cada tick ingiere los puntos que ya tocan.
CREATE TABLE replay (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  route TEXT NOT NULL,
  vehicle_id TEXT NOT NULL,
  started_at INTEGER NOT NULL, -- hora real (Unix) en que se inició
  sim_start INTEGER NOT NULL,  -- hora simulada (Unix) del primer punto
  speed REAL NOT NULL,         -- segundos simulados por segundo real
  next_index INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL
);
