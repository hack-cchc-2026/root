// runAgent (docs/04-api.md §4): one manual tool loop per event. Runs in waitUntil; every step lands in `events`.
import Anthropic from '@anthropic-ai/sdk';
import { mailer, type MailEnv } from '../mail/send.ts';
import { SYSTEM_PROMPT } from './prompt.ts';
import { runTool, toolDefs, TOOLS_BY_TRIGGER, type ToolContext } from './tools.ts';
import { hhmm } from '../lib/time.ts';

export type AgentEvent =
  | { trigger: 'eta_changed'; truck_id: string }
  | { trigger: 'window_check'; window_id: number }
  | { trigger: 'decision'; proposal_id: number };

export type AgentEnv = MailEnv & { ANTHROPIC_API_KEY?: string; APP_URL?: string };

const MODEL = 'claude-opus-5-5';
const MAX_TURNS = 8; // a full alert needs ~5 tool calls; stop runaway loops


async function log(db: D1Database, ts: number, type: string, detail: unknown) {
  await db.prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'agent', ?, ?)").bind(ts, type, JSON.stringify(detail)).run();
}

/** Facts of the event for the first user message. null = nothing to do. */
async function describeEvent(db: D1Database, e: AgentEvent): Promise<string | null> {
  if (e.trigger === 'decision') {
    const p = await db
      .prepare(
        `SELECT p.id, p.order_id, p.status, p.plan_json, nw.start_at, nw.end_at FROM proposals p
         LEFT JOIN windows nw ON nw.id = json_extract(p.plan_json, '$.new_window_id') WHERE p.id = ?`,
      )
      .bind(e.proposal_id)
      .first<{ id: number; order_id: string; status: string; plan_json: string; start_at: number | null; end_at: number | null }>();
    if (!p || p.status !== 'approved') return null;
    const plan = JSON.parse(p.plan_json) as { crew_changes: { crew_id: string; activity_id: string }[]; summary: string };
    return [
      `El jefe de obra APROBÓ la propuesta ${p.id} de ${p.order_id}.`,
      p.start_at != null ? `Nueva ventana de descarga: ${hhmm(p.start_at)}–${hhmm(p.end_at)}.` : 'La ventana no cambia.',
      plan.crew_changes.length ? `Cuadrillas del plan: ${plan.crew_changes.map((c) => `${c.crew_id} → ${c.activity_id}`).join(', ')}.` : 'Sin cambios de cuadrilla.',
      `Resumen del plan: ${plan.summary}`,
      'Envía los avisos que correspondan.',
    ].join('\n');
  }
  const where = e.trigger === 'eta_changed' ? 't.id = ?' : 'o.window_id = ?';
  const key = e.trigger === 'eta_changed' ? e.truck_id : e.window_id;
  const o = await db
    .prepare(
      `SELECT t.id AS truck_id, o.id AS order_id, o.material, s.name AS supplier, t.eta_ts, w.start_at, w.end_at
       FROM orders o JOIN suppliers s ON s.id = o.supplier_id JOIN windows w ON w.id = o.window_id
       LEFT JOIN trucks t ON t.order_id = o.id WHERE ${where}`,
    )
    .bind(key)
    .first<{ truck_id: string | null; order_id: string; material: string; supplier: string; eta_ts: number | null; start_at: number; end_at: number }>();
  if (!o) return null;
  const head =
    e.trigger === 'eta_changed'
      ? `El camión ${o.truck_id} quedó EN RIESGO.`
      : `Revisión antes de la ventana: el camión ${o.truck_id ?? '(sin asignar)'} no reporta posición reciente.`;
  return [
    head,
    `OC ${o.order_id}: ${o.material} de ${o.supplier}. Ventana ${hhmm(o.start_at)}–${hhmm(o.end_at)}. ETA registrada: ${hhmm(o.eta_ts)}.`,
    'Evalúa los choques y, si corresponde, propone un plan y envía el correo de aprobación.',
  ].join('\n');
}

export async function runAgent(env: AgentEnv & { DB: D1Database }, event: AgentEvent, now: number): Promise<{ actions: string[] }> {
  const db = env.DB;
  const actions: string[] = [];
  if (!env.ANTHROPIC_API_KEY) {
    await log(db, now, 'agent_skipped', { event, reason: 'ANTHROPIC_API_KEY not configured' });
    return { actions };
  }
  const facts = await describeEvent(db, event);
  if (!facts) return { actions };

  const allowed = new Set<string>(TOOLS_BY_TRIGGER[event.trigger]);
  const ctx: ToolContext = { db, send: mailer(env, () => now), now, appUrl: env.APP_URL ?? '' };
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: facts }];

  let finished = false;
  try {
    for (let turn = 0; turn < MAX_TURNS && !finished; turn++) {
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        system: SYSTEM_PROMPT,
        tools: toolDefs(TOOLS_BY_TRIGGER[event.trigger]),
        messages,
        output_config: { effort: 'medium' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      });
      messages.push({ role: 'assistant', content: response.content });

      if (response.stop_reason === 'refusal') {
        await log(db, now, 'agent_error', { event, error: 'refusal', category: response.stop_details?.category ?? null });
        finished = true;
        break;
      }
      const calls = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
      if (response.stop_reason !== 'tool_use' || calls.length === 0) {
        const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim();
        await log(db, now, 'agent_done', { event, summary: text.slice(0, 500), actions });
        finished = true;
        break;
      }

      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const call of calls) {
        // The tool list already limits this; check again so a decision can never reach proponer_plan and vice versa.
        const result = allowed.has(call.name)
          ? await runTool(call.name, call.input as Record<string, unknown>, ctx)
          : { error: `tool ${call.name} not allowed for ${event.trigger}` };
        const failed = 'error' in result || result.ok === false;
        actions.push(`${call.name}:${failed ? 'error' : 'ok'}`);
        await log(db, now, 'agent_tool', { tool: call.name, input: call.input, result });
        results.push({ type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(result), is_error: failed });
      }
      messages.push({ role: 'user', content: results });
    }
    if (!finished) await log(db, now, 'agent_error', { event, error: `stopped after ${MAX_TURNS} turns`, actions });
  } catch (err) {
    const error = err instanceof Anthropic.APIError ? `API ${err.status}: ${err.message}` : err instanceof Error ? err.message : String(err);
    await log(db, now, 'agent_error', { event, error: error.slice(0, 500) });
  }
  return { actions };
}
