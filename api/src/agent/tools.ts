// Agent tools (docs/03-agente.md). Numbers come from code (eta.ts); Claude decides, proposes and drafts.
import type Anthropic from '@anthropic-ai/sdk';
import { delayMin, detectConflicts, estimateEta, findFreeWindows, type Position, type Window } from '../lib/eta.ts';
import { createProposal, sendApprovalEmail, type PlanInput } from '../lib/proposals.ts';
import { notifyForeman, notifySupplier, type SendMail } from './notify.ts';
import { hhmm } from '../lib/time.ts';

export type ToolContext = { db: D1Database; send: SendMail; now: number; appUrl: string };


const obj = (properties: Record<string, unknown>, required: string[]) => ({
  type: 'object' as const,
  properties,
  required,
  additionalProperties: false,
});

export const TOOLS = {
  calcular_eta: {
    description: 'ETA del camión desde sus últimas posiciones GPS, distancia restante, velocidad y atraso contra el inicio de su ventana.',
    input_schema: obj({ truck_id: { type: 'string' } }, ['truck_id']),
  },
  detectar_conflicto: {
    description:
      'Choques de la ETA de una OC con su ventana, con otras ventanas de grúa y con la partida que espera el material (HH en riesgo). Si la cuadrilla queda esperando, trae crew_alternatives: tareas del día sin material pendiente a las que se puede reasignar.',
    input_schema: obj({ order_id: { type: 'string' } }, ['order_id']),
  },
  buscar_ventana_libre: {
    description: 'Ventanas libres del mismo recurso (grúa/portón) que empiezan después de la ETA, caben en la duración de la descarga y terminan antes del corte municipal.',
    input_schema: obj({ order_id: { type: 'string' } }, ['order_id']),
  },
  proponer_plan: {
    description:
      'Guarda una propuesta para que el jefe de obra la apruebe: mover la descarga a una ventana libre y/o reasignar cuadrillas mientras llega el material. No cambia nada todavía. Una sola propuesta pendiente por OC.',
    input_schema: obj(
      {
        order_id: { type: 'string' },
        new_window_id: { type: ['integer', 'null'], description: 'id de una ventana libre de buscar_ventana_libre, o null' },
        crew_changes: {
          type: 'array',
          items: obj({ crew_id: { type: 'string' }, activity_id: { type: 'string' } }, ['crew_id', 'activity_id']),
          description: 'cuadrillas a reasignar mientras tanto (puede ir vacío)',
        },
        summary: {
          type: 'string',
          description:
            'Para el jefe de obra, 2-3 frases: qué choca (grúa, partida, cuadrilla) y por qué este plan. No repitas ETA, horas de ventana ni minutos de atraso: el correo ya los trae actualizados.',
        },
      },
      ['order_id', 'new_window_id', 'crew_changes', 'summary'],
    ),
  },
  enviar_correo_aprobacion: {
    description: 'Envía al jefe de obra el correo con la propuesta y el enlace para aprobar o rechazar.',
    input_schema: obj({ proposal_id: { type: 'integer' } }, ['proposal_id']),
  },
  notificar_proveedor: {
    description: 'Avisa al proveedor la nueva ventana de la propuesta aprobada. Falla si la propuesta no está aprobada. La ventana sale del plan aprobado; tú solo redactas el mensaje.',
    input_schema: obj(
      { proposal_id: { type: 'integer' }, message: { type: 'string', description: 'Texto breve y formal al proveedor con la nueva hora de descarga.' } },
      ['proposal_id', 'message'],
    ),
  },
  notificar_capataz: {
    description: 'Avisa al capataz de una cuadrilla incluida en la propuesta aprobada su cambio de tarea. Falla si no está aprobada o la cuadrilla no está en el plan.',
    input_schema: obj(
      {
        proposal_id: { type: 'integer' },
        crew_id: { type: 'string' },
        message: { type: 'string', description: 'Texto breve al capataz: qué hace ahora y hasta cuándo.' },
      },
      ['proposal_id', 'crew_id', 'message'],
    ),
  },
} satisfies Record<string, Omit<Anthropic.Tool, 'name'>>;

export type ToolName = keyof typeof TOOLS;

/** Which tools each trigger may use: decisions can only notify; alerts can only propose. */
export const TOOLS_BY_TRIGGER: Record<'eta_changed' | 'window_check' | 'decision', ToolName[]> = {
  eta_changed: ['calcular_eta', 'detectar_conflicto', 'buscar_ventana_libre', 'proponer_plan', 'enviar_correo_aprobacion'],
  window_check: ['calcular_eta', 'detectar_conflicto', 'buscar_ventana_libre', 'proponer_plan', 'enviar_correo_aprobacion'],
  decision: ['notificar_proveedor', 'notificar_capataz'],
};

export function toolDefs(names: ToolName[]): Anthropic.Tool[] {
  return names.map((name) => ({ name, ...TOOLS[name], strict: true }));
}

type OrderRow = {
  order_id: string; truck_id: string | null; eta_ts: number | null; needs_crane: number; alert_margin_min: number;
  site_id: string; unload_cutoff: number | null; window_id: number; resource: 'crane' | 'gate'; start_at: number; end_at: number;
  w_status: 'free' | 'booked'; activity_id: string | null; activity: string | null; activity_start: number | null;
  hh_at_risk_per_hour: number | null; crew_id: string | null; crew: string | null;
};

const ORDER_SQL = `SELECT o.id AS order_id, t.id AS truck_id, t.eta_ts, o.needs_crane, s.alert_margin_min,
        w.site_id, si.unload_cutoff, w.id AS window_id, w.resource, w.start_at, w.end_at, w.status AS w_status,
        a.id AS activity_id, a.name AS activity, a.start_at AS activity_start, a.hh_at_risk_per_hour,
        c.id AS crew_id, c.name AS crew
 FROM orders o JOIN suppliers s ON s.id = o.supplier_id JOIN windows w ON w.id = o.window_id JOIN sites si ON si.id = w.site_id
 LEFT JOIN trucks t ON t.order_id = o.id LEFT JOIN activities a ON a.id = o.activity_id LEFT JOIN crews c ON c.id = a.crew_id
 WHERE o.id = ?`;

async function loadOrder(db: D1Database, order_id: string) {
  const o = await db.prepare(ORDER_SQL).bind(order_id).first<OrderRow>();
  if (!o) return null;
  const windows = (await db.prepare('SELECT id, resource, start_at, end_at, status FROM windows WHERE site_id = ?').bind(o.site_id).all<Window>()).results;
  const window: Window = { id: o.window_id, resource: o.resource, start_at: o.start_at, end_at: o.end_at, status: o.w_status };
  return { o, windows, window };
}

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** Runs one tool call. Errors come back as { error } so Claude can read them and adjust. */
export async function runTool(name: string, input: Record<string, unknown>, ctx: ToolContext): Promise<Record<string, unknown>> {
  const { db } = ctx;
  switch (name as ToolName) {
    case 'calcular_eta': {
      const t = await db
        .prepare(
          `SELECT t.id, t.vehicle_id, si.lat, si.lon, si.geofence_m, w.start_at FROM trucks t JOIN orders o ON o.id = t.order_id
           JOIN windows w ON w.id = o.window_id JOIN sites si ON si.id = w.site_id WHERE t.id = ?`,
        )
        .bind(str(input.truck_id))
        .first<{ vehicle_id: string; lat: number; lon: number; geofence_m: number; start_at: number }>();
      if (!t) return { error: `unknown truck ${input.truck_id}` };
      const recent = (
        await db.prepare('SELECT ts, lat, lon, speed_kmh FROM positions WHERE vehicle_id = ? ORDER BY ts DESC LIMIT 5').bind(t.vehicle_id).all<Position>()
      ).results.reverse();
      const last = recent.at(-1);
      if (!last) return { error: 'truck has no positions yet' };
      const eta = estimateEta(recent, t, last.ts)!;
      return {
        eta_ts: eta.eta_ts, eta: hhmm(eta.eta_ts), distance_km: Math.round(eta.distance_km * 10) / 10, speed_kmh: Math.round(eta.speed_kmh),
        arrived: eta.arrived, window_start: hhmm(t.start_at), delay_min: delayMin(eta.eta_ts, t.start_at),
      };
    }
    case 'detectar_conflicto': {
      const l = await loadOrder(db, str(input.order_id));
      if (!l) return { error: `unknown order ${input.order_id}` };
      if (l.o.eta_ts == null) return { error: 'order has no ETA yet' };
      const activity = l.o.activity_id
        ? { id: l.o.activity_id, name: l.o.activity!, start_at: l.o.activity_start!, hh_at_risk_per_hour: l.o.hh_at_risk_per_hour }
        : undefined;
      const conflicts = detectConflicts(
        { eta_ts: l.o.eta_ts, window: l.window, needs_crane: !!l.o.needs_crane, margin_min: l.o.alert_margin_min, activity },
        l.windows,
      );
      const byId = new Map(l.windows.map((w) => [w.id, w]));
      // Crew waiting: offer today's activities with no open restriction (they can start now).
      const crew_alternatives = conflicts.some((c) => c.type === 'activity')
        ? (
            await db
              .prepare(
                `SELECT a.id AS activity_id, a.name AS activity FROM activities a
                 WHERE a.site_id = ? AND a.id != ?
                   AND NOT EXISTS (SELECT 1 FROM restrictions r WHERE r.activity_id = a.id AND r.status != 'released')
                 ORDER BY a.start_at`,
              )
              .bind(l.o.site_id, l.o.activity_id)
              .all<{ activity_id: string; activity: string }>()
          ).results
        : [];
      return {
        eta: hhmm(l.o.eta_ts),
        window: `${hhmm(l.window.start_at)}–${hhmm(l.window.end_at)}`,
        conflicts: conflicts.map((c) =>
          c.type === 'activity'
            ? { ...c, activity: l.o.activity, activity_start: hhmm(l.o.activity_start), crew_id: l.o.crew_id, crew: l.o.crew }
            : { ...c, window: `${hhmm(byId.get(c.window_id)?.start_at)}–${hhmm(byId.get(c.window_id)?.end_at)}` },
        ),
        crew_alternatives,
      };
    }
    case 'buscar_ventana_libre': {
      const l = await loadOrder(db, str(input.order_id));
      if (!l) return { error: `unknown order ${input.order_id}` };
      const from = l.o.eta_ts ?? ctx.now;
      const free = findFreeWindows(l.windows, l.window.resource, from, l.window.end_at - l.window.start_at, l.o.unload_cutoff);
      return { resource: l.window.resource, after: hhmm(from), windows: free.map((w) => ({ id: w.id, start: hhmm(w.start_at), end: hhmm(w.end_at) })) };
    }
    case 'proponer_plan': {
      const crew_changes = Array.isArray(input.crew_changes) ? (input.crew_changes as PlanInput['crew_changes']) : [];
      const new_window_id = typeof input.new_window_id === 'number' ? input.new_window_id : null;
      const r = await createProposal(db, { order_id: str(input.order_id), new_window_id, crew_changes, summary: str(input.summary) }, ctx.now);
      // Never the token: it is the approval credential, and tool results are logged in the public `events`.
      return r.ok ? { ok: true, proposal_id: r.proposal_id } : r;
    }
    case 'enviar_correo_aprobacion':
      return sendApprovalEmail(db, ctx.send, Number(input.proposal_id), ctx.appUrl, ctx.now);
    case 'notificar_proveedor':
      return notifySupplier(db, ctx.send, { proposal_id: Number(input.proposal_id), message: str(input.message) }, ctx.now);
    case 'notificar_capataz':
      return notifyForeman(db, ctx.send, { proposal_id: Number(input.proposal_id), crew_id: str(input.crew_id), message: str(input.message) }, ctx.now);
    default:
      return { error: `unknown tool ${name}` };
  }
}
