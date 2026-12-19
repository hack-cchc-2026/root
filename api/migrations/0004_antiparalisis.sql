-- Equipo de 3 Agentes Antiparálisis: telemetría climática + propuestas accionables con cadena de 3 roles.
CREATE TABLE climate_telemetry (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  temp_c REAL NOT NULL,
  uv_index INTEGER NOT NULL,
  rain_prob_pct INTEGER NOT NULL,
  condition TEXT NOT NULL,
  peak_window TEXT NOT NULL,
  alert_level TEXT NOT NULL CHECK (alert_level IN ('normal','precaucion','critico')),
  updated_at INTEGER NOT NULL
);

CREATE TABLE antiparalisis_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  agent TEXT NOT NULL CHECK (agent IN ('ruido','clima','comunidades')),
  severity TEXT NOT NULL CHECK (severity IN ('critico','alto','medio')),
  title TEXT NOT NULL,
  pattern_summary TEXT NOT NULL,
  recommended_action TEXT NOT NULL,
  affected_task TEXT NOT NULL,
  role_terreno_msg TEXT NOT NULL,
  role_capataz_msg TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pendiente','aprobada','descartada')) DEFAULT 'pendiente',
  approved_by TEXT,
  approved_at INTEGER,
  dispatched_roles_json TEXT,
  source_ref TEXT,
  created_at INTEGER NOT NULL
);

CREATE INDEX antiparalisis_actions_agent_idx ON antiparalisis_actions(agent, status);

INSERT INTO climate_telemetry (
  id, temp_c, uv_index, rain_prob_pct, condition, peak_window, alert_level, updated_at
) VALUES (
  1,
  31.5,
  10,
  5,
  'Calor y radiación UV muy alta en Ñuñoa',
  '13:00 – 15:30 hrs',
  'precaucion',
  1766170000
);

INSERT INTO antiparalisis_actions (
  agent, severity, title, pattern_summary, recommended_action, affected_task,
  role_terreno_msg, role_capataz_msg, status, source_ref, created_at
) VALUES
  (
    'ruido',
    'critico',
    'Patrón recurrente 12:00–13:00 en Sector Norte',
    'En los últimos 3 días el cierro norte superó el límite D.S. 38/11 entre 12:00 y 13:00 hrs. Posible equipo defectuoso o faena de corte fuera de ventana.',
    'Inspeccionar maquinaria/sierra en cierro norte, cerrar pantalla acústica y mover corte puntual antes de fiscalización municipal.',
    'Excavación y hormigonado pilas de socalzado',
    'Reprogramar corte ruidoso fuera del bloque 12:00–13:00 y validar cierre acústico en cierro norte.',
    'Inspeccionar sierra y vibrador; mantener biombo acústico cerrado antes de reanudar.',
    'pendiente',
    'trend-3d-norte',
    1766170300
  ),
  (
    'clima',
    'alto',
    'Peak radiación UV índice 10 (13:00–15:30)',
    'Pronóstico térmico de 31,5 °C y radiación UV muy alta en Ñuñoa entre 13:00 y 15:30 hrs.',
    'Mover faena expuesta a zona techada/subterráneo durante el peak UV y activar pausas de hidratación cada 45 min.',
    'Obra gruesa / Frente expuesto sur-oriente',
    'Trasladar cuadrilla expuesta a sector techado de 13:00 a 15:30 sin frenar avance del día.',
    'Reasignar tareas bajo losa, exigir protección UV y asegurar punto de hidratación.',
    'pendiente',
    'climate-uv-10',
    1766170200
  ),
  (
    'comunidades',
    'alto',
    'Quejas vecinales activas (COM-001 Ruido · COM-002 Camiones)',
    'Cruce automático con reportes del QR /comunidad: se repite molestia por golpes metálicos en cierro norte y espera de camión en acceso.',
    'Cruzar con nodo de ruido cierro norte, publicar aviso horario en /comunidad y mantener señalero permanente en acceso norte.',
    'Cierro perimetral y acceso norte',
    'Confirmar ventana de descarga ordenada y verificar medición del cierro norte.',
    'Ubicar señalero fijo en acceso norte y despejar salida del edificio colindante.',
    'pendiente',
    'COM-001',
    1766170100
  );
