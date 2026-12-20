-- Reclamos por QR público con categoría (ruido, polvo, camiones, horario, seguridad, otro) y contacto opcional.
ALTER TABLE complaints ADD COLUMN categoria TEXT NOT NULL DEFAULT 'ruido';
ALTER TABLE complaints ADD COLUMN contacto TEXT;
-- Qué agente del equipo publicó el insight: ruido o clima.
ALTER TABLE insights ADD COLUMN agente TEXT NOT NULL DEFAULT 'ruido';
