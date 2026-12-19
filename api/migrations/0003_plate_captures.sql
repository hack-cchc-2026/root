-- Capturas fotograficas de patentes detectadas por camara de porton (YOLO + Gemini Vision)
CREATE TABLE plate_captures (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL,
  order_id TEXT,
  plate TEXT NOT NULL,
  vehicle_class TEXT,
  confidence REAL NOT NULL,
  bbox_json TEXT,
  camera_source TEXT NOT NULL,
  photo_data_url TEXT NOT NULL,
  annotated_photo_data_url TEXT,
  captured_at TEXT NOT NULL
);

CREATE INDEX plate_captures_captured_at ON plate_captures(captured_at DESC);
