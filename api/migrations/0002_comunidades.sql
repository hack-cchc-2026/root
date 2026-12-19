-- Módulo Comunidades: ficha pública de obra, avisos proactivos y quejas de vecinos vía QR.
CREATE TABLE community_site_info (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  project_name TEXT NOT NULL,
  address TEXT NOT NULL,
  estimated_end_date TEXT NOT NULL,
  current_phase TEXT NOT NULL,
  progress_pct INTEGER NOT NULL,
  work_hours_weekday TEXT NOT NULL,
  work_hours_saturday TEXT NOT NULL,
  work_hours_note TEXT NOT NULL,
  mitigation_measures_json TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  contact_email TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE community_notices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('ruido','transito','polvo','general')),
  scheduled_for TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE community_complaints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  folio TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL CHECK (category IN ('ruido','polvo','transito_camiones','horarios','seguridad','otro')),
  description TEXT NOT NULL,
  neighbor_name TEXT,
  neighbor_contact TEXT,
  status TEXT NOT NULL CHECK (status IN ('nueva','en_revision','resuelta')) DEFAULT 'nueva',
  obra_response TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX community_complaints_status_idx ON community_complaints(status);
CREATE INDEX community_complaints_created_idx ON community_complaints(created_at DESC);

-- Seed inicial coherente con Edificio Mirador Los Aromos (hito 9.4: 2028-09-26).
INSERT INTO community_site_info (
  id, project_name, address, estimated_end_date, current_phase, progress_pct,
  work_hours_weekday, work_hours_saturday, work_hours_note,
  mitigation_measures_json, contact_name, contact_email, contact_phone, updated_at
) VALUES (
  1,
  'Edificio Mirador Los Aromos',
  'Av. Los Aromos 1180, Ñuñoa, Santiago',
  '2028-09-26',
  'Excavación y hormigonado pilas de socalzado',
  18,
  'Lunes a Viernes 08:00 – 18:00',
  'Sábados 09:00 – 13:00',
  'Domingos y festivos sin faenas',
  '["Pantallas acústicas perimetrales de 3,6 m en cierro norte","Monitoreo continuo de ruido D.S. 38/11 en tiempo real","Humectación anti-polvo y lavado de ruedas en portón","Limpieza diaria de veredas colindantes y control de camiones"]',
  'Patricio Lagos (Jefe de Obra)',
  'comunidad@miradorlosaromos.cl',
  '+56 2 2840 1180',
  1766170000
);

INSERT INTO community_notices (title, body, category, scheduled_for, active, created_at) VALUES
  (
    'Hormigonado pilas de socalzado — ruido puntual controlado',
    'Se realizará vaciado con camión mixer y vibrado de inmersión. Las pantallas acústicas estarán desplegadas en el cierro norte durante toda la maniobra.',
    'ruido',
    'Mañana 12:00 – 12:20 hrs',
    1,
    1766170300
  ),
  (
    'Descarga de fierro estructural por acceso norte',
    'Ingreso coordinado de 2 camiones con apoyo de señalero en vereda. Se solicita precaución al transitar frente al portón norte.',
    'transito',
    'Viernes 09:00 – 11:00 hrs',
    1,
    1766170200
  ),
  (
    'Inicio programado de excavación masiva por etapas',
    'Aviso anticipado de 10 días hábiles: comenzará retiro de material con humectación continua de tolvas y lavado de neumáticos antes de salir a la calle.',
    'polvo',
    'Próximo lunes 09 de abril',
    1,
    1766170100
  );

INSERT INTO community_complaints (
  folio, category, description, neighbor_name, neighbor_contact, status, obra_response, created_at, updated_at
) VALUES
  (
    'COM-001',
    'ruido',
    'Se escuchan golpes metálicos fuertes hacia el edificio colindante cerca de las 08:15 hrs.',
    'María José Vera',
    'Depto 402 · Ed. Los Aromos 1180',
    'en_revision',
    'Revisamos el registro del sensor en cierro norte y reforzamos el cierre de la pantalla acústica junto a la pila norte.',
    1766168000,
    1766169200
  ),
  (
    'COM-002',
    'transito_camiones',
    'Un camión tolva quedó detenido unos minutos ocupando parte de la salida del estacionamiento.',
    NULL,
    NULL,
    'nueva',
    NULL,
    1766169500,
    1766169500
  ),
  (
    'COM-003',
    'polvo',
    'Polvo acumulado en la vereda oriente después del retiro de tierra del martes.',
    'Roberto Salazar',
    'rsalazar@vecinosaromos.cl',
    'resuelta',
    'Se envió cuadrilla de aseo y riego de vereda a las 17:30 hrs. Se aumentó la frecuencia de lavado de ruedas.',
    1766162000,
    1766165000
  );
