-- StockSense D1 Seed (datos realistas de obra en Chile)
-- Idempotente: limpia en orden seguro respecto a claves foráneas antes de insertar.

DELETE FROM agent_logs;
DELETE FROM purchase_orders;
DELETE FROM stock_events;
DELETE FROM workers;
DELETE FROM materials;

-- 4 materiales mapeados a los canales 1-4 de las celdas de carga HX711
-- current_weight_grams = current_units * unit_weight_grams
INSERT INTO materials (
  id, sku, name, unit_weight_grams, current_weight_grams, current_units,
  min_threshold_units, reorder_qty, unit_cost_clp, supplier_name, supplier_email,
  lead_time_hours, scale_channel
) VALUES
  (1, 'MAT-TDW-001', 'Tornillos drywall 6x1"',      2.5,  450.0, 180, 150, 1000,   18, 'Ferretería Industrial Imperial S.A.', 'ventas.obra@imperial-demo.cl',         24, 1),
  (2, 'MAT-TRG-002', 'Tarugos nylon 8mm',           1.8,  252.0, 140, 100,  500,   35, 'Construmart Empresas',                'despacho.empresas@construmart-demo.cl', 24, 2),
  (3, 'MAT-DCM-003', 'Discos de corte metal 4.5"', 28.0,  336.0,  12,  10,   50, 1450, 'Sodimac Constructor',                 'constructor@sodimac-demo.cl',           12, 3),
  (4, 'MAT-ABR-004', 'Abrazaderas metálicas',      15.0,  975.0,  65,  40,  200,  420, 'Distribuidora Eléctrica Gobantes',    'pedidos.obra@gobantes-demo.cl',         36, 4);

-- 5 trabajadores con UIDs RFID de ejemplo y cuadrillas de obra
INSERT INTO workers (id, rfid_uid, full_name, role, crew_name) VALUES
  (1, 'A1:B2:C3:D4', 'Carlos Muñoz Soto',          'Maestro Primera',       'Tabiquería'),
  (2, 'E5:F6:12:34', 'Juan Pablo Rojas Díaz',      'Maestro Eléctrico',     'Eléctrica'),
  (3, '9A:8B:7C:6D', 'María Fernanda Lagos Pino',  'Maestra Terminaciones', 'Terminaciones'),
  (4, '4F:3E:2D:1C', 'Pedro Ignacio Vera Morales', 'Maestro Gasfíter',      'Gasfitería'),
  (5, '77:88:99:AA', 'Luis Alberto Castro Fuentes','Jefe de Bodega',        'Bodega');

-- Historial inicial de 8 eventos de retiro en las últimas horas para cálculo de burn rate
INSERT INTO stock_events (
  id, material_id, worker_id, delta_weight_grams, delta_units, units_after,
  event_type, device_id, created_at
) VALUES
  (1, 1, 1, -200.0, -80, 320, 'withdrawal', 'esp32-bodega-01', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-360 minutes')),
  (2, 2, 3,  -90.0, -50, 180, 'withdrawal', 'esp32-bodega-01', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-300 minutes')),
  (3, 3, 4, -140.0,  -5,  16, 'withdrawal', 'esp32-bodega-01', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-270 minutes')),
  (4, 1, 3, -150.0, -60, 260, 'withdrawal', 'esp32-bodega-01', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-240 minutes')),
  (5, 4, 2, -375.0, -25,  65, 'withdrawal', 'esp32-bodega-01', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-180 minutes')),
  (6, 2, 2,  -72.0, -40, 140, 'withdrawal', 'esp32-bodega-01', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-120 minutes')),
  (7, 3, 1, -112.0,  -4,  12, 'withdrawal', 'esp32-bodega-01', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-90 minutes')),
  (8, 1, 1, -200.0, -80, 180, 'withdrawal', 'esp32-bodega-01', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-45 minutes'));
