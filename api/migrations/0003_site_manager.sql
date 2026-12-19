-- Destinatario del correo de aprobación (jefe de obra). En la demo, MAIL_TO_OVERRIDE redirige todo a un correo de prueba.
ALTER TABLE sites ADD COLUMN manager_email TEXT;
