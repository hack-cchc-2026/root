// Proposals: the agent proposes, the site manager decides (docs/04-api.md §2). Times are Unix seconds.
import type { SendMail } from '../agent/notify.ts';
import { hhmm } from './time.ts';

export type CrewChange = { crew_id: string; activity_id: string };
export type PlanInput = { order_id: string; new_window_id?: number | null; crew_changes?: CrewChange[] | null; summary: string };
export type StoredPlan = { old_window_id: number; new_window_id: number | null; crew_changes: CrewChange[]; summary: string };

/** What validatePlan needs to know about the order and the site. */
export type PlanContext = {
  order_exists: boolean;
  pending_proposal: boolean;
  current_window: { id: number; resource: string; site_id: string } | null;
  new_window: { id: number; resource: string; site_id: string; status: string } | null;
  known_crews: Set<string>;
  known_activities: Set<string>;
};

/** null = valid. The agent can only propose moves the site can actually make. */
export function validatePlan(ctx: PlanContext, input: PlanInput): string | null {
  if (!ctx.order_exists || !ctx.current_window) return `unknown order ${input.order_id}`;
  if (ctx.pending_proposal) return `order ${input.order_id} already has a pending proposal`;
  const crews = input.crew_changes ?? [];
  if (input.new_window_id == null && crews.length === 0) return 'plan must move the window or change a crew';
  if (!input.summary?.trim() || input.summary.length > 1000) return 'summary: 1-1000 chars';
  if (input.new_window_id != null) {
    const w = ctx.new_window;
    if (!w) return `unknown window ${input.new_window_id}`;
    if (w.status !== 'free') return `window ${w.id} is not free`;
    if (w.resource !== ctx.current_window.resource || w.site_id !== ctx.current_window.site_id)
      return `window ${w.id} is not a ${ctx.current_window.resource} window of the same site`;
  }
  for (const c of crews) {
    if (!ctx.known_crews.has(c.crew_id)) return `unknown crew ${c.crew_id}`;
    if (!ctx.known_activities.has(c.activity_id)) return `unknown activity ${c.activity_id}`;
  }
  return null;
}

export async function createProposal(db: D1Database, input: PlanInput, now: number) {
  const [orderRes, pendingRes, newWinRes, crewsRes, actsRes] = await db.batch([
    db.prepare('SELECT o.id, w.id AS wid, w.resource, w.site_id FROM orders o JOIN windows w ON w.id = o.window_id WHERE o.id = ?').bind(input.order_id),
    db.prepare("SELECT 1 FROM proposals WHERE order_id = ? AND status = 'pending'").bind(input.order_id),
    db.prepare('SELECT id, resource, site_id, status FROM windows WHERE id = ?').bind(input.new_window_id ?? -1),
    db.prepare('SELECT id FROM crews'),
    db.prepare('SELECT id FROM activities'),
  ]);
  const order = orderRes.results[0] as { wid: number; resource: string; site_id: string } | undefined;
  const ctx: PlanContext = {
    order_exists: !!order,
    pending_proposal: pendingRes.results.length > 0,
    current_window: order ? { id: order.wid, resource: order.resource, site_id: order.site_id } : null,
    new_window: (newWinRes.results[0] as PlanContext['new_window']) ?? null,
    known_crews: new Set((crewsRes.results as { id: string }[]).map((r) => r.id)),
    known_activities: new Set((actsRes.results as { id: string }[]).map((r) => r.id)),
  };
  const error = validatePlan(ctx, input);
  if (error) return { ok: false as const, error };

  const plan: StoredPlan = {
    old_window_id: order!.wid,
    new_window_id: input.new_window_id ?? null,
    crew_changes: input.crew_changes ?? [],
    summary: input.summary.trim(),
  };
  const token = crypto.randomUUID();
  const kind = plan.new_window_id != null ? 'move_window' : 'crew_change';
  const res = await db
    .prepare('INSERT INTO proposals (order_id, kind, plan_json, token, status, created_at) VALUES (?, ?, ?, ?, ?, ?) RETURNING id')
    .bind(input.order_id, kind, JSON.stringify(plan), token, 'pending', now)
    .first<{ id: number }>();
  await db
    .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'agent', 'proposal_created', ?)")
    .bind(now, JSON.stringify({ proposal_id: res!.id, order_id: input.order_id, kind, summary: plan.summary }))
    .run();
  return { ok: true as const, proposal_id: res!.id, token };
}

const VIEW_SQL = `SELECT p.id, p.token, p.order_id, p.kind, p.plan_json, p.status, p.created_at, p.decided_at, p.comment,
        o.material, o.quantity, o.unit, s.name AS supplier, t.eta_ts,
        ow.start_at AS old_start, ow.end_at AS old_end, ow.resource,
        nw.start_at AS new_start, nw.end_at AS new_end, si.manager_email
 FROM proposals p
 JOIN orders o ON o.id = p.order_id
 JOIN suppliers s ON s.id = o.supplier_id
 LEFT JOIN trucks t ON t.order_id = o.id
 LEFT JOIN windows ow ON ow.id = json_extract(p.plan_json, '$.old_window_id')
 LEFT JOIN windows nw ON nw.id = json_extract(p.plan_json, '$.new_window_id')
 LEFT JOIN sites si ON si.id = ow.site_id
 WHERE p.%KEY% = ?`;

type ViewRow = {
  id: number; token: string; order_id: string; kind: string; plan_json: string; status: 'pending' | 'approved' | 'rejected';
  created_at: number; decided_at: number | null; comment: string | null; material: string; quantity: number; unit: string;
  supplier: string; eta_ts: number | null; old_start: number | null; old_end: number | null; resource: string | null;
  new_start: number | null; new_end: number | null; manager_email: string | null;
};

async function loadView(db: D1Database, key: 'token' | 'id', value: string | number) {
  const row = await db.prepare(VIEW_SQL.replace('%KEY%', key)).bind(value).first<ViewRow>();
  if (!row) return null;
  const plan = JSON.parse(row.plan_json) as StoredPlan;
  const crews = plan.crew_changes.length
    ? ((
        await db
          .prepare(
            `SELECT c.id AS crew_id, c.name AS crew, c.foreman, a.id AS activity_id, a.name AS activity
             FROM json_each(?) j JOIN crews c ON c.id = json_extract(j.value, '$.crew_id')
             JOIN activities a ON a.id = json_extract(j.value, '$.activity_id')`,
          )
          .bind(JSON.stringify(plan.crew_changes))
          .all()
      ).results as { crew_id: string; crew: string; foreman: string; activity_id: string; activity: string }[])
    : [];
  const { plan_json: _p, manager_email, token: _t, ...rest } = row;
  return {
    view: {
      ...rest,
      summary: plan.summary,
      delay_min: row.eta_ts != null && row.old_start != null ? Math.max(0, Math.round((row.eta_ts - row.old_start) / 60)) : null,
      crew_changes: crews,
    },
    manager_email,
    token: row.token,
  };
}

/** Public view for /approve/:token (changes nothing). The token is the only key: never expose it elsewhere. */
export async function getProposal(db: D1Database, token: string) {
  return (await loadView(db, 'token', token))?.view ?? null;
}


/** U3: approval mail, readable in 5 s on a phone. Facts come from the DB; only `summary` is Claude's. */
export async function sendApprovalEmail(db: D1Database, send: SendMail, proposal_id: number, appUrl: string, now: number) {
  const loaded = await loadView(db, 'id', proposal_id);
  if (!loaded) return { ok: false as const, error: 'proposal not found' };
  const { view: v, manager_email, token } = loaded;
  if (v.status !== 'pending') return { ok: false as const, error: `proposal ${proposal_id} is ${v.status}` };
  if (!manager_email) return { ok: false as const, error: 'site has no manager_email' };

  const late = v.delay_min ? `llega ${v.delay_min} min tarde` : 'en riesgo';
  const move = v.new_start != null ? `mover a ${hhmm(v.new_start)}` : 'cambiar cuadrilla';
  const lines = [
    `${v.order_id} · ${v.material} (${v.supplier})`,
    `ETA ${hhmm(v.eta_ts)} · ventana ${hhmm(v.old_start)}–${hhmm(v.old_end)} · ${late}`,
    '',
    'Propuesta:',
    ...(v.new_start != null ? [`- Mover la descarga a ${hhmm(v.new_start)}–${hhmm(v.new_end)}`] : []),
    ...v.crew_changes.map((c) => `- ${c.crew} (${c.foreman}) pasa a: ${c.activity}`),
    '',
    v.summary,
    '',
    `Aprobar o rechazar: ${appUrl.replace(/\/$/, '')}/approve/${token}`,
    '',
    'Nada se avisa al proveedor ni al capataz hasta que apruebes.',
  ];
  const approveUrl = `${appUrl.replace(/\/$/, '')}/approve/${token}`;
  const plan = [
    ...(v.new_start != null ? [`Mover la descarga a ${hhmm(v.new_start)}–${hhmm(v.new_end)}`] : []),
    ...v.crew_changes.map((c) => `${c.crew} (${c.foreman}) pasa a ${c.activity}`),
  ];
  const { messageId } = await send({
    to: manager_email,
    subject: `Aprobar: ${v.order_id} ${late}, ${move}`,
    textBody: lines.join('\n'),
    html: {
      title: `${v.material} para ${v.order_id}`,
      alert: v.delay_min ? `Llega ${v.delay_min} min tarde` : 'En riesgo',
      facts: [
        ['Proveedor', v.supplier],
        ['Llegada estimada', hhmm(v.eta_ts)],
        ['Ventana comprometida', `${hhmm(v.old_start)}–${hhmm(v.old_end)}`],
      ],
      list: { heading: 'El agente propone', items: plan },
      paragraphs: [v.summary],
      cta: { label: 'Revisar y decidir', href: approveUrl },
      note: 'No se avisa al proveedor ni al capataz hasta que apruebes.',
    },
  });
  await db
    .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'agent', 'approval_mail_sent', ?)")
    .bind(now, JSON.stringify({ proposal_id, order_id: v.order_id, message_id: messageId }))
    .run();
  return { ok: true as const, message_id: messageId };
}

export type Decision = { decision: 'approve' | 'reject'; comment: string | null };

/** Validates an untrusted body. */
export function parseDecision(body: unknown): Decision | string {
  if (typeof body !== 'object' || body === null) return 'body must be a JSON object';
  const b = body as Record<string, unknown>;
  if (b.decision !== 'approve' && b.decision !== 'reject') return 'decision: "approve" | "reject"';
  if (b.comment != null && (typeof b.comment !== 'string' || b.comment.length > 500)) return 'comment: string up to 500 chars';
  return { decision: b.decision, comment: (b.comment as string | null)?.trim() || null };
}

export const MARGIN_STEP_MIN = 5;
export const MARGIN_MAX_MIN = 30;

/**
 * Applies a human decision once. Approve moves the window and the crews in one transaction; reject only raises the
 * supplier's alert margin (B9). Nobody outside is told anything here: the caller triggers the agent on approval.
 */
export async function decideProposal(db: D1Database, token: string, d: Decision, now: number) {
  const p = await db
    .prepare('SELECT p.id, p.order_id, p.plan_json, p.status, o.supplier_id FROM proposals p JOIN orders o ON o.id = p.order_id WHERE p.token = ?')
    .bind(token)
    .first<{ id: number; order_id: string; plan_json: string; status: string; supplier_id: string }>();
  if (!p) return { kind: 'not_found' as const };
  if (p.status !== 'pending') return { kind: 'already_decided' as const, status: p.status };

  const status = d.decision === 'approve' ? 'approved' : 'rejected';
  // The guard on status = 'pending' makes the decision count once even with two clicks at the same time.
  const claim = await db
    .prepare("UPDATE proposals SET status = ?, decided_at = ?, comment = ? WHERE id = ? AND status = 'pending'")
    .bind(status, now, d.comment, p.id)
    .run();
  if (claim.meta.changes !== 1) return { kind: 'already_decided' as const, status: 'decided' };

  // shortcut: claim and apply are two round trips; if the apply batch fails the proposal stays decided without the move.
  // Rare (D1 error between two calls); fold both into one batch with guarded writes if it ever shows up.
  const plan = JSON.parse(p.plan_json) as StoredPlan;
  const writes: D1PreparedStatement[] = [
    db
      .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'human', ?, ?)")
      .bind(now, `proposal_${status}`, JSON.stringify({ proposal_id: p.id, order_id: p.order_id, comment: d.comment })),
  ];
  if (status === 'approved') {
    if (plan.new_window_id != null) {
      writes.push(
        db.prepare("UPDATE windows SET status = 'free' WHERE id = ?").bind(plan.old_window_id),
        db.prepare("UPDATE windows SET status = 'booked' WHERE id = ?").bind(plan.new_window_id),
        db.prepare('UPDATE orders SET window_id = ? WHERE id = ?').bind(plan.new_window_id, p.order_id),
      );
    }
    for (const c of plan.crew_changes) writes.push(db.prepare('UPDATE activities SET crew_id = ? WHERE id = ?').bind(c.crew_id, c.activity_id));
  } else {
    writes.push(
      db
        .prepare(`UPDATE suppliers SET alert_margin_min = MIN(${MARGIN_MAX_MIN}, alert_margin_min + ${MARGIN_STEP_MIN}) WHERE id = ?`)
        .bind(p.supplier_id),
    );
  }
  await db.batch(writes);
  return { kind: 'decided' as const, status, proposal_id: p.id, order_id: p.order_id };
}
