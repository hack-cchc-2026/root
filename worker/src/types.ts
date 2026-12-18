export interface Env {
  DB: D1Database;
  ANTHROPIC_API_KEY: string;
  GMAIL_CLIENT_ID: string;
  GMAIL_CLIENT_SECRET: string;
  GMAIL_REFRESH_TOKEN: string;
  GMAIL_FROM: string;
  APPROVER_EMAIL: string;
  APP_BASE_URL: string;
  SIGNING_SECRET: string;
  IOT_API_KEY: string;
}

export type StockEventType = 'withdrawal' | 'restock' | 'unauthorized_withdrawal';

export type PurchaseOrderUrgency = 'normal' | 'critical';

export type PurchaseOrderStatus = 'pending' | 'approved' | 'rejected';

export interface Material {
  id: number;
  sku: string;
  name: string;
  unit_weight_grams: number;
  current_weight_grams: number;
  current_units: number;
  min_threshold_units: number;
  reorder_qty: number;
  unit_cost_clp: number;
  supplier_name: string;
  supplier_email: string;
  lead_time_hours: number;
  scale_channel: number;
}

export interface Worker {
  id: number;
  rfid_uid: string;
  full_name: string;
  role: string;
  crew_name: string;
}

export interface StockEvent {
  id: number;
  material_id: number;
  worker_id: number | null;
  delta_weight_grams: number;
  delta_units: number;
  units_after: number;
  event_type: StockEventType;
  device_id: string;
  created_at: string;
}

export interface PurchaseOrder {
  id: number;
  material_id: number;
  requested_qty: number;
  estimated_cost_clp: number;
  urgency: PurchaseOrderUrgency;
  ai_reasoning: string;
  status: PurchaseOrderStatus;
  approval_token: string;
  created_at: string;
  resolved_at: string | null;
}

export interface AgentLog {
  id: number;
  trigger_event_id: number | null;
  tool_name: string;
  input_json: string;
  output_json: string;
  reasoning: string;
  created_at: string;
}
