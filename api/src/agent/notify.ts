// notificar_proveedor / notificar_capataz (docs/03-agente.md): third parties are only told what a human approved.
// The guard lives here, in code, not in the prompt. Data (window, crew) comes from the approved plan, never from
// the model's input, so the agent cannot announce something different from what was approved.

import type { MailContent } from '../mail/template.ts';

/** textBody always goes; `html` is the structured HTML version (without it the mailer wraps textBody). */
export type SendMail = (input: { to: string; subject: string; textBody: string; html?: MailContent }) => Promise<{ messageId: string }>;

export type Plan = { new_window_id?: number; crew_changes?: { crew_id: string; activity_id: string }[]; summary?: string };

export type NotifyResult = { ok: true; message_id: string } | { ok: false; error: string };

type ProposalRow = { id: number; status: string; order_id: string; plan_json: string | null; to_email: string | null };

/** The rule itself: null = allowed, otherwise the reason it is refused. */
export function notificationBlocked(p: ProposalRow | null, target: { kind: 'supplier' } | { kind: 'crew'; crew_id: string }): string | null {
  if (!p) return 'proposal not found';
  if (p.status !== 'approved') return `proposal ${p.id} is ${p.status}: notifications need an approved proposal`;
  const plan = JSON.parse(p.plan_json ?? '{}') as Plan;
  if (target.kind === 'supplier' && plan.new_window_id == null) return `proposal ${p.id} does not move the window`;
  if (target.kind === 'crew' && !plan.crew_changes?.some((c) => c.crew_id === target.crew_id))
    return `crew ${target.crew_id} is not part of proposal ${p.id}`;
  if (!p.to_email) return 'recipient has no email';
  return null;
}

async function notify(
  db: D1Database,
  send: SendMail,
  sql: string,
  params: unknown[],
  target: Parameters<typeof notificationBlocked>[1],
  subject: (p: ProposalRow) => string,
  message: string,
  now: number,
): Promise<NotifyResult> {
  const p = await db.prepare(sql).bind(...params).first<ProposalRow>();
  const blocked = notificationBlocked(p, target);
  const type = target.kind === 'supplier' ? 'notify_supplier' : 'notify_foreman';
  if (blocked) {
    await db
      .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'system', 'notification_blocked', ?)")
      .bind(now, JSON.stringify({ type, params, reason: blocked }))
      .run();
    return { ok: false, error: blocked };
  }
  const { messageId } = await send({ to: p!.to_email!, subject: subject(p!), textBody: message });
  await db
    .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'agent', ?, ?)")
    .bind(now, type, JSON.stringify({ proposal_id: p!.id, order_id: p!.order_id, ...target, message_id: messageId }))
    .run();
  return { ok: true, message_id: messageId };
}

/** notificar_proveedor: new window of an approved proposal to the order's supplier. `message` is drafted by Claude. */
export function notifySupplier(db: D1Database, send: SendMail, input: { proposal_id: number; message: string }, now: number) {
  return notify(
    db,
    send,
    `SELECT p.id, p.status, p.order_id, p.plan_json, s.email AS to_email
     FROM proposals p JOIN orders o ON o.id = p.order_id JOIN suppliers s ON s.id = o.supplier_id WHERE p.id = ?`,
    [input.proposal_id],
    { kind: 'supplier' },
    (p) => `Nueva ventana de descarga ${p.order_id}`,
    input.message,
    now,
  );
}

/** notificar_capataz: task change of an approved proposal to one crew's foreman. `message` is drafted by Claude. */
export function notifyForeman(db: D1Database, send: SendMail, input: { proposal_id: number; crew_id: string; message: string }, now: number) {
  return notify(
    db,
    send,
    `SELECT p.id, p.status, p.order_id, p.plan_json, c.email AS to_email
     FROM proposals p LEFT JOIN crews c ON c.id = ? WHERE p.id = ?`,
    [input.crew_id, input.proposal_id],
    { kind: 'crew', crew_id: input.crew_id },
    (p) => `Cambio de tarea por ${p.order_id}`,
    input.message,
    now,
  );
}
