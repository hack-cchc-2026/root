-- D1 gratis cobra filas leídas: sin estos índices, el resumen (muestras de la última hora) y la pestaña Agentes
-- (eventos por tipo) recorrían la tabla completa en cada refresco y se agotó el límite diario (20-dic).
CREATE INDEX noise_samples_ts ON noise_samples(ts);
CREATE INDEX events_type ON events(type, id);
