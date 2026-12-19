-- Datos sintéticos de la demo (docs/05-datos-sinteticos.md). Todo es ficticio.
-- Repo público: correos solo @example.com (nunca se entregan). Los reales de prueba van fuera del repo.
-- Horas relativas al día local de Chile: medianoche local = 'now' -3 h, inicio del día, +3 h (UTC-3 en diciembre).
-- Uso: npm run db:seed:local -w api  (borra y vuelve a cargar todo)

DELETE FROM replay;
DELETE FROM events;
DELETE FROM arrivals;
DELETE FROM proposals;
DELETE FROM positions;
DELETE FROM trucks;
DELETE FROM restrictions;
DELETE FROM orders;
DELETE FROM windows;
DELETE FROM activities;
DELETE FROM crews;
DELETE FROM suppliers;
DELETE FROM sites;

-- TODO: reemplazar lat/lon por el punto final de la ruta real grabada (data/routes/real.json).
INSERT INTO sites (id, name, address, lat, lon, geofence_m, unload_cutoff, manager_email) VALUES
  ('site-1', 'Edificio Los Aromos (ficticio)', 'Av. Los Aromos 1234, Las Condes (ficticia)', -33.4100, -70.5680, 150,
   strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 17 * 3600, 'jefe.obra@obra-los-aromos.example.com');

INSERT INTO suppliers (id, name, email, on_time, late, alert_margin_min) VALUES
  ('sup-ace', 'Aceros del Sur (ficticio)', 'despacho@aceros-sur.example.com', 6, 4, 10),
  ('sup-hor', 'Hormigones Cordillera (ficticio)', 'despacho@hormigones-cordillera.example.com', 9, 1, 10),
  ('sup-cer', 'Cerámicas Andinas (ficticio)', 'despacho@ceramicas-andinas.example.com', 7, 3, 10),
  ('sup-mol', 'Moldajes Pacífico (ficticio)', 'despacho@moldajes-pacifico.example.com', 8, 2, 10);

INSERT INTO crews (id, name, foreman, email) VALUES
  ('crew-a', 'Enfierradores A', 'Juan Pérez (ficticio)', 'capataz.a@obra-los-aromos.example.com'),
  ('crew-b', 'Hormigonado B', 'Luis Rojas (ficticio)', 'capataz.b@obra-los-aromos.example.com'),
  ('crew-c', 'Terminaciones C', 'Ana Muñoz (ficticia)', 'capataz.c@obra-los-aromos.example.com'),
  ('crew-d', 'Carpinteros D', 'Pedro Soto (ficticio)', 'capataz.d@obra-los-aromos.example.com');

-- La partida parte cuando termina la descarga de su material.
INSERT INTO activities (id, site_id, name, start_at, crew_id, hh_at_risk_per_hour) VALUES
  ('act-losa-8', 'site-1', 'Losa piso 8 (enfierradura)', strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 10 * 3600, 'crew-a', 8),
  ('act-muros-7', 'site-1', 'Muros piso 7 (hormigonado)', strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 11 * 3600 + 1800, 'crew-b', 6),
  ('act-term-3', 'site-1', 'Terminaciones piso 3 (porcelanato)', strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 13 * 3600, 'crew-c', 4),
  ('act-losa-7', 'site-1', 'Losa piso 7 (moldaje)', strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 15 * 3600, 'crew-d', 5),
  -- Sin material pendiente: tarea a la que el agente puede reasignar una cuadrilla que queda esperando.
  ('act-prearmado-9', 'site-1', 'Prearmado de fierro piso 9 (en patio)', strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 8 * 3600, NULL, 0);

-- 4 ventanas ocupadas + 2 libres de grúa (12:00 y 15:30) para buscar_ventana_libre.
INSERT INTO windows (id, site_id, resource, start_at, end_at, status) VALUES
  (1, 'site-1', 'crane', strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 9 * 3600,         strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 10 * 3600,        'booked'),
  (2, 'site-1', 'crane', strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 10 * 3600 + 1800, strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 11 * 3600 + 1800, 'booked'),
  (3, 'site-1', 'gate',  strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 12 * 3600,        strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 13 * 3600,        'booked'),
  (4, 'site-1', 'crane', strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 14 * 3600,        strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 15 * 3600,        'booked'),
  (5, 'site-1', 'crane', strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 12 * 3600,        strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 13 * 3600,        'free'),
  (6, 'site-1', 'crane', strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 15 * 3600 + 1800, strftime('%s', 'now', '-3 hours', 'start of day', '+3 hours') + 16 * 3600 + 1800, 'free');

INSERT INTO orders (id, supplier_id, material, quantity, unit, window_id, activity_id, critical, needs_crane) VALUES
  ('OC-1001', 'sup-ace', 'Fierro A630 Ø12', 4.5, 't', 1, 'act-losa-8', 1, 1),
  ('OC-1002', 'sup-hor', 'Hormigón G30', 7, 'm3', 2, 'act-muros-7', 1, 1),
  ('OC-1003', 'sup-cer', 'Porcelanato 60x60', 120, 'm2', 3, 'act-term-3', 0, 0),
  ('OC-1004', 'sup-mol', 'Paneles de moldaje', 40, 'u', 4, 'act-losa-7', 0, 1);

INSERT INTO restrictions (order_id, activity_id, status, updated_at) VALUES
  ('OC-1001', 'act-losa-8', 'open', strftime('%s', 'now')),
  ('OC-1002', 'act-muros-7', 'open', strftime('%s', 'now')),
  ('OC-1003', 'act-term-3', 'open', strftime('%s', 'now')),
  ('OC-1004', 'act-losa-7', 'open', strftime('%s', 'now'));

-- vehicle_id = id del camión en la flota (simulada) del proveedor.
-- TODO: reemplazar rfid_uid por el UID real de cada tarjeta (hex mayúsculas) al leerlas con el RC522.
-- arrival_token: QR of the driver's link (/d/<token>). Public on purpose (demo data): confirming needs GATE_TOKEN.
INSERT INTO trucks (id, vehicle_id, rfid_uid, arrival_token, order_id, supplier_id) VALUES
  ('truck-1', 'PROV-ACE-07', 'PENDING-UID-1', 'qr-oc1001-k7m2x9', 'OC-1001', 'sup-ace'),
  ('truck-2', 'PROV-HOR-12', 'PENDING-UID-2', 'qr-oc1002-p4t8w3', 'OC-1002', 'sup-hor'),
  ('truck-3', 'PROV-CER-03', 'PENDING-UID-3', 'qr-oc1003-z6n1r5', 'OC-1003', 'sup-cer'),
  ('truck-4', 'PROV-MOL-05', 'PENDING-UID-4', 'qr-oc1004-h2v7c8', 'OC-1004', 'sup-mol');
