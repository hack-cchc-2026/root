-- Contactos editables desde el panel (no son secretos). El reinicio de la demo no los borra.
-- Vacío = se usa la variable de entorno DEMO_EMAIL_* / DEMO_WHATSAPP_CAPATAZ como respaldo.
CREATE TABLE contacts (rol TEXT PRIMARY KEY, email TEXT, whatsapp TEXT, updated_at INTEGER);
