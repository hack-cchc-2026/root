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

export interface ApprovalRecord {
  id: string;
  token: string;
  type: 'WINDOW_SWAP' | 'RECEPTION_CLAIM';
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

export interface ObraPulseState {
  site: SiteInfo;
  deliveries: DeliveryRecord[];
  providers: ProviderRecord[];
  approvals: ApprovalRecord[];
  claims: ClaimRecord[];
  agent_logs: AgentLogRecord[];
  dte_inspections: DteInspectionRecord[];
}

export interface SampleDteResponse {
  ok: boolean;
  mime_type: 'image/png';
  image_base64: string;
  data_url: string;
  data: Record<string, unknown>;
}
