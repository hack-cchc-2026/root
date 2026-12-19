import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';

const currentDir = dirname(fileURLToPath(import.meta.url));
export const DB_PATH = resolve(currentDir, '..', 'data', 'db.json');

export type DeliveryStatus =
  | 'PROGRAMADO'
  | 'EN_RUTA'
  | 'EN_PORTERIA'
  | 'DESCARGANDO'
  | 'ACEPTADO'
  | 'ACEPTADO_CON_REPARO'
  | 'ESCALADO'
  | 'COMPLETADO'
  | 'RECHAZADO'
  | 'REPROGRAMADO'
  | 'INCIDENCIA';

export interface SiteInfo {
  name: string;
  commune: string;
  city: string;
  municipal_cutoff_time: string;
  critical_resource: string;
}

export interface DeliveryRecord {
  id: string;
  oc_number: string;
  proveedor: string;
  material: string;
  cantidad: number;
  unidad: string;
  descripcion: string;
  ventana_inicio: string;
  ventana_fin: string;
  ventana: string;
  ruta_critica: boolean;
  impacto_obra: string;
  requiere_grua: boolean;
  rfid_tag: string;
  patente_esperada: string;
  contacto_operaciones: string;
  estado: DeliveryStatus;
  minutos_atraso: number;
  llegada_porton_at: string | null;
  discrepancias: string[];
  cuadrilla_afectada: string;
  horas_hombre_riesgo_por_hora: number;
  mensaje_cuadrilla: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProviderIncidence {
  fecha: string;
  oc_id: string;
  resumen: string;
}

export interface ProviderRecord {
  id: string;
  name: string;
  contacto_operaciones: string;
  on_time: number;
  in_full: number;
  otif: number;
  total_deliveries: number;
  alerta_preventiva: boolean;
  incidencias: ProviderIncidence[];
  updated_at: string;
}

export type ApprovalType = 'WINDOW_SWAP' | 'RECEPTION_CLAIM';

export interface ApprovalRecord {
  id: string;
  token: string;
  type: ApprovalType;
  delivery_id: string;
  destinatario_rol: string;
  title: string;
  summary: string;
  payload: Record<string, unknown>;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  email_sent: boolean;
  email_message_id: string | null;
  email_error: string | null;
  created_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
  comment: string | null;
}

export interface ClaimRecord {
  id: string;
  delivery_id: string;
  provider_name: string;
  contacto_operaciones: string;
  detalle_faltante: string;
  sla_horas: number;
  approval_id: string | null;
  status: 'PENDING_APPROVAL' | 'SENT' | 'REJECTED' | 'RESOLVED';
  created_at: string;
}

export interface AgentLogRecord {
  id: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  source: string;
  action: string;
  message: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface DteItemRecord {
  descripcion: string;
  cantidad: number;
  unidad: string;
}

export interface DteInspectionRecord {
  id: string;
  delivery_id: string | null;
  folio_dte: string | null;
  patente_detectada: string | null;
  chofer_nombre: string | null;
  chofer_rut: string | null;
  rut_transportista: string | null;
  fecha_emision: string | null;
  items_detectados: DteItemRecord[];
  desviacion_pct: number | null;
  estado_recepcion: 'PENDING' | 'ACEPTADO' | 'ACEPTADO_CON_REPARO' | 'ESCALADO';
  discrepancias: string[];
  raw_extraction: Record<string, unknown> | null;
  created_at: string;
}

export interface ObraPulseDatabase {
  site: SiteInfo;
  deliveries: DeliveryRecord[];
  providers: ProviderRecord[];
  approvals: ApprovalRecord[];
  claims: ClaimRecord[];
  agent_logs: AgentLogRecord[];
  dte_inspections: DteInspectionRecord[];
}

function buildSeedDatabase(): ObraPulseDatabase {
  const now = new Date().toISOString();

  return {
    site: {
      name: 'Edificio Apoquindo Norte',
      commune: 'Las Condes',
      city: 'Santiago',
      municipal_cutoff_time: '13:00',
      critical_resource: 'Grúa Torre #1',
    },
    deliveries: [
      {
        id: 'OC-4410',
        oc_number: 'OC-4410',
        proveedor: 'Aceros Pacífico S.A.',
        material: 'Fierro A630-420H (12 mm)',
        cantidad: 120,
        unidad: 'paquetes',
        descripcion: '120 paquetes de Fierro A630-420H (12 mm)',
        ventana_inicio: '09:00',
        ventana_fin: '10:30',
        ventana: '09:00–10:30',
        ruta_critica: true,
        impacto_obra: 'Losa Piso 6, cuadrilla de 8 enfierradores esperando',
        requiere_grua: true,
        rfid_tag: 'TAG-OC-4410',
        patente_esperada: 'KJTR-48',
        contacto_operaciones: 'operaciones@acerospacifico.cl',
        estado: 'EN_RUTA',
        minutos_atraso: 0,
        llegada_porton_at: null,
        discrepancias: [],
        cuadrilla_afectada: 'Cuadrilla de 8 enfierradores (Losa Piso 6)',
        horas_hombre_riesgo_por_hora: 8,
        mensaje_cuadrilla: null,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'OC-4415',
        oc_number: 'OC-4415',
        proveedor: 'Cerámicas del Sur Ltda.',
        material: 'Porcelanato 60x60',
        cantidad: 80,
        unidad: 'cajas',
        descripcion: '80 cajas porcelanato 60x60',
        ventana_inicio: '10:30',
        ventana_fin: '12:00',
        ventana: '10:30–12:00',
        ruta_critica: false,
        impacto_obra: 'Terminaciones Piso 2, holgura 3 días',
        requiere_grua: false,
        rfid_tag: 'TAG-OC-4415',
        patente_esperada: 'PLXZ-92',
        contacto_operaciones: 'despachos@ceramicasdelsur.cl',
        estado: 'PROGRAMADO',
        minutos_atraso: 0,
        llegada_porton_at: null,
        discrepancias: [],
        cuadrilla_afectada: 'Cuadrilla de 4 instaladores (Terminaciones Piso 2)',
        horas_hombre_riesgo_por_hora: 4,
        mensaje_cuadrilla: null,
        created_at: now,
        updated_at: now,
      },
      {
        id: 'OC-4422',
        oc_number: 'OC-4422',
        proveedor: 'Moldajes Andinos SpA',
        material: 'Paneles de moldaje',
        cantidad: 40,
        unidad: 'paneles',
        descripcion: '40 paneles de moldaje',
        ventana_inicio: '12:00',
        ventana_fin: '13:00',
        ventana: '12:00–13:00',
        ruta_critica: false,
        impacto_obra: 'Prioridad Media, Muros Piso 6',
        requiere_grua: true,
        rfid_tag: 'TAG-OC-4422',
        patente_esperada: 'RTGH-15',
        contacto_operaciones: 'logistica@moldajesandinos.cl',
        estado: 'PROGRAMADO',
        minutos_atraso: 0,
        llegada_porton_at: null,
        discrepancias: [],
        cuadrilla_afectada: 'Cuadrilla de 6 carpinteros (Muros Piso 6)',
        horas_hombre_riesgo_por_hora: 6,
        mensaje_cuadrilla: null,
        created_at: now,
        updated_at: now,
      },
    ],
    providers: [
      {
        id: 'prov-aceros-pacifico',
        name: 'Aceros Pacífico S.A.',
        contacto_operaciones: 'operaciones@acerospacifico.cl',
        on_time: 92,
        in_full: 92,
        otif: 92,
        total_deliveries: 12,
        alerta_preventiva: false,
        incidencias: [],
        updated_at: now,
      },
      {
        id: 'prov-ceramicas-sur',
        name: 'Cerámicas del Sur Ltda.',
        contacto_operaciones: 'despachos@ceramicasdelsur.cl',
        on_time: 96,
        in_full: 96,
        otif: 96,
        total_deliveries: 15,
        alerta_preventiva: false,
        incidencias: [],
        updated_at: now,
      },
      {
        id: 'prov-moldajes-andinos',
        name: 'Moldajes Andinos SpA',
        contacto_operaciones: 'logistica@moldajesandinos.cl',
        on_time: 89,
        in_full: 90,
        otif: 89,
        total_deliveries: 9,
        alerta_preventiva: false,
        incidencias: [],
        updated_at: now,
      },
    ],
    approvals: [],
    claims: [],
    agent_logs: [],
    dte_inspections: [],
  };
}

function ensureDataDirectory(): void {
  const dir = dirname(DB_PATH);
  if (!existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

export function saveDatabase(db: ObraPulseDatabase): void {
  ensureDataDirectory();
  writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}

export function resetDatabase(): ObraPulseDatabase {
  const seeded = buildSeedDatabase();
  saveDatabase(seeded);
  return seeded;
}

export function loadDatabase(): ObraPulseDatabase {
  if (!existsSync(DB_PATH)) {
    return resetDatabase();
  }

  const raw = readFileSync(DB_PATH, 'utf8');
  return JSON.parse(raw) as ObraPulseDatabase;
}

export function appendAgentLog(
  entry: Omit<AgentLogRecord, 'id' | 'created_at'>
): AgentLogRecord {
  const db = loadDatabase();
  const record: AgentLogRecord = {
    id: `log-${randomUUID().slice(0, 8)}`,
    created_at: new Date().toISOString(),
    ...entry,
  };
  db.agent_logs.push(record);
  saveDatabase(db);
  return record;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function findDeliveryById(
  db: ObraPulseDatabase,
  ocId: string
): DeliveryRecord | undefined {
  const target = normalizeText(ocId);
  return db.deliveries.find(
    (d) =>
      normalizeText(d.id) === target ||
      normalizeText(d.oc_number) === target ||
      normalizeText(d.rfid_tag) === target
  );
}

export function findProviderByIdOrName(
  db: ObraPulseDatabase,
  providerIdOrName: string
): ProviderRecord | undefined {
  const target = normalizeText(providerIdOrName);
  return db.providers.find(
    (p) =>
      normalizeText(p.id) === target ||
      normalizeText(p.name) === target ||
      normalizeText(p.name).includes(target) ||
      target.includes(normalizeText(p.name))
  );
}
