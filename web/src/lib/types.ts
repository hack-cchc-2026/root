export type SiteRow = {
  id: string;
  name: string;
  address: string;
  lat: number;
  lon: number;
  geofence_m: number;
  unload_cutoff: number | null;
};

export type OrderRow = {
  id: string;
  supplier_id: string;
  supplier_name: string;
  material: string;
  quantity: number;
  unit: string;
  window_id: number;
  activity_id: string | null;
  activity_name: string | null;
  activity_start: number | null;
  crew_id: string | null;
  crew_name: string | null;
  foreman: string | null;
  hh_at_risk_per_hour: number | null;
  critical: number;
  needs_crane: number;
};

export type WindowRow = {
  id: number;
  site_id: string;
  resource: 'crane' | 'gate';
  start_at: number;
  end_at: number;
  status: 'free' | 'booked';
};

export type TruckRow = {
  id: string;
  vehicle_id: string;
  order_id: string;
  supplier_id: string;
  eta_ts: number | null;
};

export type PositionRow = {
  id: number;
  vehicle_id: string;
  ts: number;
  lat: number;
  lon: number;
  speed_kmh: number | null;
};

export type ProposalRow = {
  id: number;
  order_id: string;
  kind: string;
  subject: string;
  body: string;
  token: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: number;
  decided_at: number | null;
  comment: string | null;
  supplier_name: string;
  material: string;
  quantity: number;
  unit: string;
  plan: {
    old_window_local?: string;
    new_window_local?: string | null;
    summary?: string;
    new_window_id?: number | null;
  };
};

export type RestrictionRow = {
  id: number;
  order_id: string;
  activity_id: string | null;
  status: 'open' | 'at_risk' | 'released';
  updated_at: number;
};

export type SupplierRow = {
  id: string;
  name: string;
  email: string;
  on_time: number;
  late: number;
  alert_margin_min: number;
};

export type ArrivalRow = {
  id: number;
  truck_id: string;
  order_id: string | null;
  supplier_id: string | null;
  supplier_name: string | null;
  ts: number;
  on_time: number;
  delay_min: number;
};

export type EventRow = {
  id: number;
  ts: number;
  actor: 'agent' | 'human' | 'device' | 'system';
  type: string;
  detail_json: string;
  detail: Record<string, unknown>;
};

export type ReplayRow = {
  route: string;
  vehicle_id: string;
  started_at: number;
  sim_start: number;
  speed: number;
  next_index: number;
  total: number;
};

export type DashboardData = {
  ok: true;
  server_now: number;
  site: SiteRow | null;
  orders: OrderRow[];
  windows: WindowRow[];
  trucks: TruckRow[];
  positions: PositionRow[];
  proposals: ProposalRow[];
  restrictions: RestrictionRow[];
  suppliers: SupplierRow[];
  arrivals: ArrivalRow[];
  events: EventRow[];
  replay: ReplayRow | null;
};

export type RoutingStatus = {
  ok: true;
  configured: {
    claude: boolean;
    gemini: boolean;
    gmail: boolean;
  };
  policy: Record<
    string,
    {
      primary: string;
      primaryModel: string;
      fallback: string | null;
      fallbackModel: string | null;
      rationale: string;
    }
  >;
};

export type DteInspectResult = {
  ok: true;
  provider: 'claude' | 'gemini';
  model: string;
  fallbackUsed: boolean;
  extracted: {
    folio_dte: string;
    patente: string;
    chofer_nombre: string;
    chofer_rut: string;
    rut_transportista: string;
    fecha_emision: string;
    items: Array<{ descripcion: string; cantidad: number; unidad: string }>;
  };
  reconciliation: {
    order_id: string;
    expected_material: string;
    expected_qty: number;
    expected_unit: string;
    delivered_qty: number;
    delivered_unit: string;
    diff_qty: number;
    deviation_pct: number;
    verdict: 'ACEPTADO' | 'ACEPTADO_CON_REPARO' | 'ESCALADO';
  };
};

export type DriverAudioResult = {
  ok: true;
  provider: 'gemini';
  model: string;
  transcript: string;
  delayMinutes: number | null;
  reason: string;
};

export function formatHHMM(unixSeconds: number | null | undefined): string {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) return '—';
  // December in Chile is UTC-3.
  const d = new Date((unixSeconds - 3 * 3600) * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatTimeWithSec(unixSeconds: number | null | undefined): string {
  if (!unixSeconds || !Number.isFinite(unixSeconds)) return '—';
  const d = new Date((unixSeconds - 3 * 3600) * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const ss = String(d.getUTCSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function delayMinutes(etaTs: number | null, windowStart: number): number {
  if (!etaTs) return 0;
  return Math.round((etaTs - windowStart) / 60);
}
