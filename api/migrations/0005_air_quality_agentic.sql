-- Calidad del Aire (PM10/PM2.5 + viento) + Bitácora de Orquestación Multi-Agente en vivo.
ALTER TABLE climate_telemetry ADD COLUMN pm10_ugm3 REAL NOT NULL DEFAULT 138;
ALTER TABLE climate_telemetry ADD COLUMN pm25_ugm3 REAL NOT NULL DEFAULT 42;
ALTER TABLE climate_telemetry ADD COLUMN wind_kmh REAL NOT NULL DEFAULT 18;
ALTER TABLE climate_telemetry ADD COLUMN wind_dir TEXT NOT NULL DEFAULT 'Norte (hacia vecinos)';
ALTER TABLE climate_telemetry ADD COLUMN air_zone TEXT NOT NULL DEFAULT 'Excavaciones / Perímetro Norte';
ALTER TABLE climate_telemetry ADD COLUMN air_history_json TEXT NOT NULL DEFAULT '[{"day":"Hace 2 días","pm10":118,"pm25":34,"wind_kmh":14},{"day":"Ayer","pm10":132,"pm25":39,"wind_kmh":17},{"day":"Hoy","pm10":138,"pm25":42,"wind_kmh":18}]';

CREATE TABLE agent_orchestration_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  agent_label TEXT NOT NULL,
  message TEXT NOT NULL,
  step_order INTEGER NOT NULL DEFAULT 1,
  correlation_key TEXT
);

CREATE INDEX agent_orchestration_ts_idx ON agent_orchestration_log(id DESC);

INSERT INTO agent_orchestration_log (ts, agent_label, message, step_order, correlation_key) VALUES
  (1766170301, 'Agente Aire & Clima', 'Detectó tendencia PM10 al alza (118 → 132 → 138 µg/m³) con viento 18 km/h hacia el norte en Excavaciones.', 1, 'boot-handoff'),
  (1766170302, 'Agente Ruido & Gantt', 'Cruzó faena crítica activa (pilas de socalzado · 0 holgura) con 3 días de ruido alto entre 08:00–10:00 en cierro norte.', 2, 'boot-handoff'),
  (1766170303, 'Agente Comunidades', 'Vinculó reportes COM-001/COM-002 del QR y preparó aviso preventivo en Compromiso PRO + orden de humectación.', 3, 'boot-handoff'),
  (1766170304, 'Guardrail Humano', 'Esperando aprobación 1-clic del Administrador de Obra para despachar a Jefe de Terreno y Capataz.', 4, 'boot-handoff');
