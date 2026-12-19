// All 10 deterministic D1-backed tools for ObraPulse (docs/03-agente.md & docs/04-api.md).
// Enforces hard guardrails in code (B7): notifications FAIL without an approved proposal,
// and proponer_plan validates window availability, resource match, duration and unload_cutoff.
import type { ClaudeToolDefinition } from './claude.ts';
import {
  delayMin,
  detectConflicts,
  estimateEta,
  findFreeWindows,
  type Position,
  type Window as EtaWindow,
} from '../lib/eta.ts';
import { sendGmail, type GmailEnv } from '../mail/gmail.ts';
import {
  renderForemanNoticeEmail,
  renderProposalEmail,
  renderSupplierNoticeEmail,
} from '../mail/templates.ts';

export type ToolsEnv = GmailEnv & {
  DB: D1Database;
  PUBLIC_URL?: string;
};

const nowUnix = () => Math.floor(Date.now() / 1000);

function formatLocalHHMM(unixSeconds: number): string {
  // December in Chile is UTC-3.
  const d = new Date((unixSeconds - 3 * 3600) * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

async function logEvent(
  db: D1Database,
  actor: 'agent' | 'human' | 'device' | 'system',
  type: string,
  detail: Record<string, unknown>
): Promise<void> {
  await db
    .prepare('INSERT INTO events (ts, actor, type, detail_json) VALUES (?, ?, ?, ?)')
    .bind(nowUnix(), actor, type, JSON.stringify(detail))
    .run();
}

export const AGENT_TOOL_DEFINITIONS: ClaudeToolDefinition[] = [
  {
    name: 'calcular_eta',
    description: 'Calcula la ETA del camión desde sus últimas posiciones GPS reales (código puro Haversine).',
    input_schema: {
      type: 'object',
      properties: { truck_id: { type: 'string' } },
      required: ['truck_id'],
    },
  },
  {
    name: 'detectar_conflicto',
    description: 'Detecta choques de la ETA con la ventana comprometida, grúa torre, partida y cuadrilla (HH en riesgo).',
    input_schema: {
      type: 'object',
      properties: { order_id: { type: 'string' } },
      required: ['order_id'],
    },
  },
  {
    name: 'buscar_ventana_libre',
    description: 'Devuelve únicamente ventanas libres válidas del recurso solicitado antes del corte municipal.',
    input_schema: {
      type: 'object',
      properties: {
        date: { type: 'string', description: 'Fecha YYYY-MM-DD (referencia).' },
        resource: { type: 'string', enum: ['crane', 'gate'] },
      },
      required: ['resource'],
    },
  },
  {
    name: 'proponer_plan',
    description: 'Guarda un plan propuesto en proposals (status=pending, token único). Valida en código que la ventana esté libre y bajo corte municipal.',
    input_schema: {
      type: 'object',
      properties: {
        order_id: { type: 'string' },
        new_window_id: { type: 'number' },
        crew_changes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              crew_id: { type: 'string' },
              activity_id: { type: 'string' },
            },
            required: ['crew_id', 'activity_id'],
          },
        },
        summary: { type: 'string' },
      },
      required: ['order_id', 'summary'],
    },
  },
  {
    name: 'enviar_correo_aprobacion',
    description: 'Envía el correo de aprobación al jefe de obra con enlace a /approve/:token (POST seguro, nunca GET).',
    input_schema: {
      type: 'object',
      properties: { proposal_id: { type: 'number' } },
      required: ['proposal_id'],
    },
  },
  {
    name: 'notificar_proveedor',
    description: 'Envía correo oficial al proveedor informando la nueva ventana. BLOQUEADO EN CÓDIGO si no existe propuesta aprobada.',
    input_schema: {
      type: 'object',
      properties: {
        order_id: { type: 'string' },
        new_window_id: { type: 'number' },
        note: { type: 'string' },
      },
      required: ['order_id', 'new_window_id'],
    },
  },
  {
    name: 'notificar_capataz',
    description: 'Envía correo operativo al capataz sobre el cambio aprobado. BLOQUEADO EN CÓDIGO si no existe propuesta aprobada.',
    input_schema: {
      type: 'object',
      properties: {
        crew_id: { type: 'string' },
        change: { type: 'string' },
      },
      required: ['crew_id', 'change'],
    },
  },
  {
    name: 'liberar_restriccion',
    description: 'Marca la restricción Last Planner de la orden como released al llegar al portón.',
    input_schema: {
      type: 'object',
      properties: { order_id: { type: 'string' } },
      required: ['order_id'],
    },
  },
  {
    name: 'registrar_cumplimiento',
    description: 'Registra la llegada real del camión en arrivals indicando puntualidad y minutos de atraso.',
    input_schema: {
      type: 'object',
      properties: { truck_id: { type: 'string' } },
      required: ['truck_id'],
    },
  },
  {
    name: 'actualizar_puntaje_proveedor',
    description: 'Recalcula el porcentaje histórico de puntualidad del proveedor (alerta bajo 85%).',
    input_schema: {
      type: 'object',
      properties: { supplier_id: { type: 'string' } },
      required: ['supplier_id'],
    },
  },
];

export const TRIGGER_ALLOWED_TOOLS: Record<
  'eta_changed' | 'window_check' | 'decision' | 'arrival',
  ReadonlySet<string>
> = {
  eta_changed: new Set([
    'calcular_eta',
    'detectar_conflicto',
    'buscar_ventana_libre',
    'proponer_plan',
    'enviar_correo_aprobacion',
  ]),
  window_check: new Set([
    'calcular_eta',
    'detectar_conflicto',
    'buscar_ventana_libre',
    'proponer_plan',
    'enviar_correo_aprobacion',
  ]),
  decision: new Set(['notificar_proveedor', 'notificar_capataz']),
  arrival: new Set(['registrar_cumplimiento', 'liberar_restriccion', 'actualizar_puntaje_proveedor']),
};

export function getToolsForTrigger(
  trigger: 'eta_changed' | 'window_check' | 'decision' | 'arrival'
): ClaudeToolDefinition[] {
  const allowed = TRIGGER_ALLOWED_TOOLS[trigger];
  return AGENT_TOOL_DEFINITIONS.filter((t) => allowed.has(t.name));
}

async function handleCalcularEta(db: D1Database, args: Record<string, unknown>) {
  const truckId = String(args.truck_id ?? '');
  const ctx = await db
    .prepare(
      `SELECT t.id AS truck_id, t.vehicle_id, t.order_id, t.eta_ts,
              w.start_at AS window_start, w.end_at AS window_end,
              si.lat, si.lon, si.geofence_m
       FROM trucks t
       JOIN orders o ON o.id = t.order_id
       JOIN windows w ON w.id = o.window_id
       JOIN sites si ON si.id = w.site_id
       WHERE t.id = ? OR t.vehicle_id = ?`
    )
    .bind(truckId, truckId)
    .first<{
      truck_id: string;
      vehicle_id: string;
      order_id: string;
      eta_ts: number | null;
      window_start: number;
      window_end: number;
      lat: number;
      lon: number;
      geofence_m: number;
    }>();

  if (!ctx) return { ok: false, error: `Unknown truck_id: ${truckId}` };

  const { results } = await db
    .prepare('SELECT ts, lat, lon, speed_kmh FROM positions WHERE vehicle_id = ? ORDER BY ts DESC LIMIT 5')
    .bind(ctx.vehicle_id)
    .all<Position>();
  const positions = [...results].reverse();
  const refTs = positions.at(-1)?.ts ?? nowUnix();
  const eta = estimateEta(positions, ctx, refTs);

  if (!eta) {
    return {
      ok: true,
      truck_id: ctx.truck_id,
      order_id: ctx.order_id,
      eta_ts: ctx.eta_ts,
      window_start: ctx.window_start,
      window_start_local: formatLocalHHMM(ctx.window_start),
      delay_min: ctx.eta_ts ? delayMin(ctx.eta_ts, ctx.window_start) : 0,
      has_positions: false,
    };
  }

  return {
    ok: true,
    truck_id: ctx.truck_id,
    order_id: ctx.order_id,
    eta_ts: eta.eta_ts,
    eta_local: formatLocalHHMM(eta.eta_ts),
    distance_km: Math.round(eta.distance_km * 100) / 100,
    speed_kmh: Math.round(eta.speed_kmh * 10) / 10,
    window_start: ctx.window_start,
    window_start_local: formatLocalHHMM(ctx.window_start),
    delay_min: delayMin(eta.eta_ts, ctx.window_start),
    arrived: eta.arrived,
  };
}

async function handleDetectarConflicto(db: D1Database, args: Record<string, unknown>) {
  const orderId = String(args.order_id ?? '');
  const order = await db
    .prepare(
      `SELECT o.id AS order_id, o.needs_crane, o.window_id,
              s.alert_margin_min, t.eta_ts,
              a.id AS activity_id, a.name AS activity_name, a.start_at AS activity_start, a.hh_at_risk_per_hour,
              a.crew_id
       FROM orders o
       JOIN suppliers s ON s.id = o.supplier_id
       LEFT JOIN trucks t ON t.order_id = o.id
       LEFT JOIN activities a ON a.id = o.activity_id
       WHERE o.id = ?`
    )
    .bind(orderId)
    .first<{
      order_id: string;
      needs_crane: number;
      window_id: number;
      alert_margin_min: number;
      eta_ts: number | null;
      activity_id: string | null;
      activity_name: string | null;
      activity_start: number | null;
      hh_at_risk_per_hour: number | null;
      crew_id: string | null;
    }>();

  if (!order) return { ok: false, error: `Unknown order_id: ${orderId}` };

  const { results: allWindows } = await db
    .prepare('SELECT id, resource, start_at, end_at, status FROM windows')
    .all<EtaWindow>();
  const currentWindow = allWindows.find((w) => w.id === order.window_id);
  if (!currentWindow || order.eta_ts == null) {
    return { ok: true, order_id: orderId, conflicts: [] };
  }

  const conflicts = detectConflicts(
    {
      eta_ts: order.eta_ts,
      window: currentWindow,
      needs_crane: Boolean(order.needs_crane),
      margin_min: order.alert_margin_min,
      activity: order.activity_id
        ? {
            id: order.activity_id,
            name: order.activity_name ?? '',
            start_at: order.activity_start ?? 0,
            hh_at_risk_per_hour: order.hh_at_risk_per_hour,
          }
        : undefined,
    },
    allWindows
  );

  return {
    ok: true,
    order_id: orderId,
    crew_id: order.crew_id,
    eta_ts: order.eta_ts,
    eta_local: formatLocalHHMM(order.eta_ts),
    current_window_id: currentWindow.id,
    current_window_local: `${formatLocalHHMM(currentWindow.start_at)}–${formatLocalHHMM(currentWindow.end_at)}`,
    conflicts,
  };
}

async function handleBuscarVentanaLibre(db: D1Database, args: Record<string, unknown>) {
  const resource = (args.resource === 'gate' ? 'gate' : 'crane') as 'crane' | 'gate';
  const site = await db
    .prepare('SELECT unload_cutoff FROM sites LIMIT 1')
    .first<{ unload_cutoff: number | null }>();
  const { results: allWindows } = await db
    .prepare('SELECT id, resource, start_at, end_at, status FROM windows')
    .all<EtaWindow>();

  const free = findFreeWindows(allWindows, resource, 0, 3600, site?.unload_cutoff ?? null);
  return {
    ok: true,
    resource,
    unload_cutoff_local: site?.unload_cutoff ? formatLocalHHMM(site.unload_cutoff) : null,
    windows: free.map((w) => ({
      id: w.id,
      start_at: w.start_at,
      end_at: w.end_at,
      local: `${formatLocalHHMM(w.start_at)}–${formatLocalHHMM(w.end_at)}`,
    })),
  };
}

async function handleProponerPlan(db: D1Database, args: Record<string, unknown>) {
  const orderId = String(args.order_id ?? '');
  const summary = String(args.summary ?? '').trim();
  const newWindowId = args.new_window_id != null ? Number(args.new_window_id) : null;
  const crewChanges = Array.isArray(args.crew_changes) ? args.crew_changes : [];

  const order = await db
    .prepare(
      `SELECT o.id, o.needs_crane, o.window_id, o.supplier_id,
              w.start_at AS cur_start, w.end_at AS cur_end, w.resource AS cur_resource,
              si.unload_cutoff
       FROM orders o
       JOIN windows w ON w.id = o.window_id
       JOIN sites si ON si.id = w.site_id
       WHERE o.id = ?`
    )
    .bind(orderId)
    .first<{
      id: string;
      needs_crane: number;
      window_id: number;
      supplier_id: string;
      cur_start: number;
      cur_end: number;
      cur_resource: 'crane' | 'gate';
      unload_cutoff: number | null;
    }>();

  if (!order) return { ok: false, error: `Unknown order_id: ${orderId}` };

  // Prevent duplicate pending proposals for the same OC (docs/03-agente.md).
  const existing = await db
    .prepare("SELECT id, token FROM proposals WHERE order_id = ? AND status = 'pending' LIMIT 1")
    .bind(orderId)
    .first<{ id: number; token: string }>();
  if (existing) {
    return {
      ok: true,
      already_pending: true,
      proposal_id: existing.id,
      token: existing.token,
    };
  }

  // Hard validation of the proposed window in code (never trust LLM text alone).
  let newWindowLocal: string | null = null;
  if (newWindowId !== null) {
    const target = await db
      .prepare('SELECT id, resource, start_at, end_at, status FROM windows WHERE id = ?')
      .bind(newWindowId)
      .first<EtaWindow>();
    if (!target) {
      return { ok: false, error: `Window ${newWindowId} does not exist` };
    }
    if (target.status !== 'free') {
      return { ok: false, error: `Window ${newWindowId} is already booked; call buscar_ventana_libre first` };
    }
    if (order.needs_crane && target.resource !== 'crane') {
      return { ok: false, error: `Order ${orderId} requires a crane window` };
    }
    const requiredDuration = order.cur_end - order.cur_start;
    if (target.end_at - target.start_at < requiredDuration) {
      return { ok: false, error: `Window ${newWindowId} is shorter than required unload duration` };
    }
    if (order.unload_cutoff != null && target.end_at > order.unload_cutoff) {
      return { ok: false, error: `Window ${newWindowId} exceeds municipal unload cutoff` };
    }
    newWindowLocal = `${formatLocalHHMM(target.start_at)}–${formatLocalHHMM(target.end_at)}`;
  }

  const token = `prop-${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const planJson = JSON.stringify({
    order_id: orderId,
    old_window_id: order.window_id,
    old_window_local: `${formatLocalHHMM(order.cur_start)}–${formatLocalHHMM(order.cur_end)}`,
    new_window_id: newWindowId,
    new_window_local: newWindowLocal,
    crew_changes: crewChanges,
    summary,
  });

  const subject = `Propuesta de reprogramación — ${orderId}${newWindowLocal ? ` (${newWindowLocal})` : ''}`;
  const res = await db
    .prepare(
      `INSERT INTO proposals (order_id, kind, plan_json, subject, body, token, status, created_at)
       VALUES (?, 'reschedule', ?, ?, ?, ?, 'pending', ?)`
    )
    .bind(orderId, planJson, subject, summary, token, nowUnix())
    .run();

  const proposalId = Number(res.meta.last_row_id);
  return {
    ok: true,
    proposal_id: proposalId,
    token,
    new_window_id: newWindowId,
    new_window_local: newWindowLocal,
  };
}

async function handleEnviarCorreoAprobacion(env: ToolsEnv, args: Record<string, unknown>) {
  const proposalId = Number(args.proposal_id);
  const prop = await dbGetProposal(env.DB, proposalId);
  if (!prop) return { ok: false, error: `Proposal ${proposalId} not found` };

  const baseUrl = (env.PUBLIC_URL ?? 'http://localhost:5173').replace(/\/+$/, '');
  const approveUrl = `${baseUrl}/approve/${encodeURIComponent(prop.token)}`;
  const mail = renderProposalEmail({
    orderId: prop.order_id,
    supplierName: prop.supplier_name,
    summary: prop.body,
    approveUrl,
  });

  const to = (env.APPROVER_EMAIL ?? '').trim();
  const sent = await sendGmail(env, { to, ...mail });
  return sent.ok
    ? { ok: true, message_id: sent.messageId, approve_url: approveUrl, delivered_to: sent.deliveredTo }
    : { ok: false, error: sent.error, approve_url: approveUrl };
}

async function dbGetProposal(db: D1Database, id: number) {
  return db
    .prepare(
      `SELECT p.id, p.order_id, p.body, p.token, p.status, s.name AS supplier_name
       FROM proposals p
       JOIN orders o ON o.id = p.order_id
       JOIN suppliers s ON s.id = o.supplier_id
       WHERE p.id = ?`
    )
    .bind(id)
    .first<{
      id: number;
      order_id: string;
      body: string;
      token: string;
      status: string;
      supplier_name: string;
    }>();
}

async function handleNotificarProveedor(env: ToolsEnv, args: Record<string, unknown>) {
  const orderId = String(args.order_id ?? '');
  const newWindowId = Number(args.new_window_id);
  const note = String(args.note ?? 'Por favor confirmar recepción de la nueva ventana horaria.');

  // HARD CODE GUARDRAIL (B7): Never notify supplier without an approved proposal.
  const approved = await env.DB
    .prepare("SELECT id FROM proposals WHERE order_id = ? AND status = 'approved' ORDER BY decided_at DESC LIMIT 1")
    .bind(orderId)
    .first<{ id: number }>();

  if (!approved) {
    const err = `Blocked (B7): cannot notify supplier for ${orderId} without an approved proposal.`;
    await logEvent(env.DB, 'agent', 'guardrail_blocked', { tool: 'notificar_proveedor', order_id: orderId, reason: err });
    return { ok: false, blocked: true, error: err };
  }

  const info = await env.DB
    .prepare(
      `SELECT s.name AS supplier_name, s.email AS supplier_email, w.start_at, w.end_at
       FROM orders o
       JOIN suppliers s ON s.id = o.supplier_id
       LEFT JOIN windows w ON w.id = ?
       WHERE o.id = ?`
    )
    .bind(newWindowId, orderId)
    .first<{ supplier_name: string; supplier_email: string; start_at: number | null; end_at: number | null }>();

  if (!info) return { ok: false, error: `Order ${orderId} not found` };
  const newWindowText =
    info.start_at != null && info.end_at != null
      ? `${formatLocalHHMM(info.start_at)}–${formatLocalHHMM(info.end_at)}`
      : `Ventana #${newWindowId}`;

  const mail = renderSupplierNoticeEmail({
    orderId,
    supplierName: info.supplier_name,
    newWindowText,
    note,
  });
  const sent = await sendGmail(env, { to: info.supplier_email, ...mail });
  return sent.ok
    ? { ok: true, message_id: sent.messageId, delivered_to: sent.deliveredTo, redirected: sent.redirected }
    : { ok: false, error: sent.error };
}

async function handleNotificarCapataz(env: ToolsEnv, args: Record<string, unknown>) {
  const crewId = String(args.crew_id ?? '');
  const change = String(args.change ?? '');

  // HARD CODE GUARDRAIL (B7): Require an approved proposal linked to this crew's activity/order.
  const approved = await env.DB
    .prepare(
      `SELECT p.id AS proposal_id, c.name AS crew_name, c.foreman, c.email
       FROM crews c
       LEFT JOIN activities a ON a.crew_id = c.id
       LEFT JOIN orders o ON o.activity_id = a.id
       LEFT JOIN proposals p ON p.order_id = o.id AND p.status = 'approved'
       WHERE c.id = ? AND p.id IS NOT NULL
       ORDER BY p.decided_at DESC LIMIT 1`
    )
    .bind(crewId)
    .first<{ proposal_id: number; crew_name: string; foreman: string; email: string }>();

  if (!approved) {
    const err = `Blocked (B7): cannot notify foreman for crew ${crewId} without an approved proposal.`;
    await logEvent(env.DB, 'agent', 'guardrail_blocked', { tool: 'notificar_capataz', crew_id: crewId, reason: err });
    return { ok: false, blocked: true, error: err };
  }

  const mail = renderForemanNoticeEmail({
    foremanName: approved.foreman,
    crewName: approved.crew_name,
    change,
  });
  const sent = await sendGmail(env, { to: approved.email, ...mail });
  return sent.ok
    ? { ok: true, message_id: sent.messageId, delivered_to: sent.deliveredTo, redirected: sent.redirected }
    : { ok: false, error: sent.error };
}

async function handleLiberarRestriccion(db: D1Database, args: Record<string, unknown>) {
  const orderId = String(args.order_id ?? '');
  await db
    .prepare("UPDATE restrictions SET status = 'released', updated_at = ? WHERE order_id = ?")
    .bind(nowUnix(), orderId)
    .run();
  return { ok: true, order_id: orderId, status: 'released' };
}

async function handleRegistrarCumplimiento(db: D1Database, args: Record<string, unknown>) {
  const truckId = String(args.truck_id ?? '');
  const ts = nowUnix();
  const ctx = await db
    .prepare(
      `SELECT t.id AS truck_id, w.start_at, w.end_at
       FROM trucks t
       JOIN orders o ON o.id = t.order_id
       JOIN windows w ON w.id = o.window_id
       WHERE t.id = ?`
    )
    .bind(truckId)
    .first<{ truck_id: string; start_at: number; end_at: number }>();

  if (!ctx) return { ok: false, error: `Unknown truck_id: ${truckId}` };
  const onTime = ts <= ctx.end_at ? 1 : 0;
  const delay = delayMin(ts, ctx.start_at);
  const res = await db
    .prepare('INSERT INTO arrivals (truck_id, ts, on_time, delay_min) VALUES (?, ?, ?, ?)')
    .bind(truckId, ts, onTime, delay)
    .run();
  return { ok: true, arrival_id: Number(res.meta.last_row_id), delay_min: delay, on_time: Boolean(onTime) };
}

async function handleActualizarPuntajeProveedor(db: D1Database, args: Record<string, unknown>) {
  const supplierId = String(args.supplier_id ?? '');
  const latest = await db
    .prepare(
      `SELECT a.on_time
       FROM arrivals a
       JOIN trucks t ON t.id = a.truck_id
       WHERE t.supplier_id = ?
       ORDER BY a.ts DESC LIMIT 1`
    )
    .bind(supplierId)
    .first<{ on_time: number }>();
  const col = latest && latest.on_time === 0 ? 'late' : 'on_time';
  await db
    .prepare(`UPDATE suppliers SET ${col} = ${col} + 1 WHERE id = ?`)
    .bind(supplierId)
    .run();
  const sup = await db
    .prepare('SELECT on_time, late FROM suppliers WHERE id = ?')
    .bind(supplierId)
    .first<{ on_time: number; late: number }>();
  if (!sup) return { ok: false, error: `Unknown supplier_id: ${supplierId}` };
  const total = sup.on_time + sup.late;
  const pct = total > 0 ? Math.round((sup.on_time / total) * 1000) / 10 : 0;
  return { ok: true, supplier_id: supplierId, on_time_pct: pct, preventive_alert: pct < 85 };
}

export async function executeD1Tool(
  env: ToolsEnv,
  name: string,
  args: Record<string, unknown>,
  allowedTools?: ReadonlySet<string>
): Promise<Record<string, unknown>> {
  if (allowedTools && !allowedTools.has(name)) {
    const error = `Tool "${name}" is not allowed in this trigger scope`;
    await logEvent(env.DB, 'agent', 'tool_blocked', { name, args, error });
    return { ok: false, blocked: true, error };
  }

  let result: Record<string, unknown>;
  switch (name) {
    case 'calcular_eta':
      result = await handleCalcularEta(env.DB, args);
      break;
    case 'detectar_conflicto':
      result = await handleDetectarConflicto(env.DB, args);
      break;
    case 'buscar_ventana_libre':
      result = await handleBuscarVentanaLibre(env.DB, args);
      break;
    case 'proponer_plan':
      result = await handleProponerPlan(env.DB, args);
      break;
    case 'enviar_correo_aprobacion':
      result = await handleEnviarCorreoAprobacion(env, args);
      break;
    case 'notificar_proveedor':
      result = await handleNotificarProveedor(env, args);
      break;
    case 'notificar_capataz':
      result = await handleNotificarCapataz(env, args);
      break;
    case 'liberar_restriccion':
      result = await handleLiberarRestriccion(env.DB, args);
      break;
    case 'registrar_cumplimiento':
      result = await handleRegistrarCumplimiento(env.DB, args);
      break;
    case 'actualizar_puntaje_proveedor':
      result = await handleActualizarPuntajeProveedor(env.DB, args);
      break;
    default:
      result = { ok: false, error: `Unknown tool: ${name}` };
  }

  await logEvent(env.DB, 'agent', `tool:${name}`, { args, result });
  return result;
}
