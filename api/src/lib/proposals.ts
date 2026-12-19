// Proposal lookup & human decision handling (docs/04-api.md §2).
// Decisions happen ONLY via POST from /approve/:token, never via GET.
import { runAgent, type AgentEnv } from '../agent/run.ts';

export type ProposalDetail = {
  id: number;
  order_id: string;
  kind: string;
  status: 'pending' | 'approved' | 'rejected';
  subject: string;
  body: string;
  token: string;
  plan: {
    old_window_id?: number;
    old_window_local?: string;
    new_window_id?: number | null;
    new_window_local?: string | null;
    summary?: string;
  };
  supplier_name: string;
  material: string;
  quantity: number;
  unit: string;
  created_at: number;
  decided_at: number | null;
  comment: string | null;
};

export async function getProposalByToken(db: D1Database, token: string): Promise<ProposalDetail | null> {
  const row = await db
    .prepare(
      `SELECT p.id, p.order_id, p.kind, p.status, p.subject, p.body, p.token, p.plan_json,
              p.created_at, p.decided_at, p.comment,
              s.name AS supplier_name, o.material, o.quantity, o.unit
       FROM proposals p
       JOIN orders o ON o.id = p.order_id
       JOIN suppliers s ON s.id = o.supplier_id
       WHERE p.token = ?`
    )
    .bind(token)
    .first<{
      id: number;
      order_id: string;
      kind: string;
      status: 'pending' | 'approved' | 'rejected';
      subject: string;
      body: string;
      token: string;
      plan_json: string;
      created_at: number;
      decided_at: number | null;
      comment: string | null;
      supplier_name: string;
      material: string;
      quantity: number;
      unit: string;
    }>();

  if (!row) return null;
  let plan: ProposalDetail['plan'] = {};
  try {
    plan = JSON.parse(row.plan_json) as ProposalDetail['plan'];
  } catch {
    plan = {};
  }

  return {
    id: row.id,
    order_id: row.order_id,
    kind: row.kind,
    status: row.status,
    subject: row.subject,
    body: row.body,
    token: row.token,
    plan,
    supplier_name: row.supplier_name,
    material: row.material,
    quantity: row.quantity,
    unit: row.unit,
    created_at: row.created_at,
    decided_at: row.decided_at,
    comment: row.comment,
  };
}

export type DecideResult =
  | { kind: 'not_found' }
  | { kind: 'already_decided'; status: 'approved' | 'rejected' }
  | { kind: 'decided'; status: 'approved' | 'rejected'; proposal_id: number; order_id: string; agent_triggered: boolean };

/**
 * Applies a human approval/rejection idempotently.
 * - Approve: swaps window atomically in D1 and optionally triggers runAgent({ trigger: 'decision' }).
 * - Reject: preserves windows and bumps supplier alert_margin_min (+5, max 30) — task B9.
 */
export async function decideProposal(
  env: AgentEnv,
  token: string,
  decision: 'approve' | 'reject',
  comment?: string,
  options?: { triggerAgent?: boolean }
): Promise<DecideResult> {
  const prop = await getProposalByToken(env.DB, token);
  if (!prop) return { kind: 'not_found' };
  if (prop.status !== 'pending') {
    return { kind: 'already_decided', status: prop.status };
  }

  const now = Math.floor(Date.now() / 1000);
  const newStatus: 'approved' | 'rejected' = decision === 'approve' ? 'approved' : 'rejected';

  // Atomic conditional update so concurrent POSTs cannot double-apply.
  const claim = await env.DB
    .prepare("UPDATE proposals SET status = ?, decided_at = ?, comment = ? WHERE id = ? AND status = 'pending'")
    .bind(newStatus, now, comment ?? null, prop.id)
    .run();
  if ((claim.meta.changes ?? 0) !== 1) {
    const latest = await getProposalByToken(env.DB, token);
    const resolved = latest && latest.status !== 'pending' ? latest.status : 'approved';
    return { kind: 'already_decided', status: resolved };
  }

  if (decision === 'approve') {
    const writes: D1PreparedStatement[] = [];
    if (prop.plan.old_window_id != null && prop.plan.new_window_id != null) {
      writes.push(
        env.DB.prepare("UPDATE windows SET status = 'free' WHERE id = ?").bind(prop.plan.old_window_id),
        env.DB.prepare("UPDATE windows SET status = 'booked' WHERE id = ?").bind(prop.plan.new_window_id),
        env.DB.prepare('UPDATE orders SET window_id = ? WHERE id = ?').bind(prop.plan.new_window_id, prop.order_id)
      );
    }
    writes.push(
      env.DB
        .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'human', 'proposal_approved', ?)")
        .bind(now, JSON.stringify({ proposal_id: prop.id, order_id: prop.order_id, comment: comment ?? null }))
    );
    await env.DB.batch(writes);

    const shouldRunAgent = options?.triggerAgent !== false &&
      Boolean(env.ANTHROPIC_API_KEY?.trim() || env.GEMINI_API_KEY?.trim());
    if (shouldRunAgent) {
      await runAgent(env, { trigger: 'decision', proposal_id: prop.id }).catch(() => {});
    }

    return {
      kind: 'decided',
      status: 'approved',
      proposal_id: prop.id,
      order_id: prop.order_id,
      agent_triggered: shouldRunAgent,
    };
  }

  // Reject: never change windows; adjust supplier alert_margin_min (+5, cap 30).
  const orderRow = await env.DB
    .prepare('SELECT supplier_id FROM orders WHERE id = ?')
    .bind(prop.order_id)
    .first<{ supplier_id: string }>();

  const rejectWrites: D1PreparedStatement[] = [
    env.DB
      .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'human', 'proposal_rejected', ?)")
      .bind(now, JSON.stringify({ proposal_id: prop.id, order_id: prop.order_id, comment: comment ?? null })),
  ];
  if (orderRow?.supplier_id) {
    rejectWrites.push(
      env.DB
        .prepare('UPDATE suppliers SET alert_margin_min = MIN(30, alert_margin_min + 5) WHERE id = ?')
        .bind(orderRow.supplier_id)
    );
  }
  await env.DB.batch(rejectWrites);

  return {
    kind: 'decided',
    status: 'rejected',
    proposal_id: prop.id,
    order_id: prop.order_id,
    agent_triggered: false,
  };
}
