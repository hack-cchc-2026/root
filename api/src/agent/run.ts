// runAgent (docs/03-agente.md): one manual tool loop per event. Runs in waitUntil; every step lands in `events`.
import Anthropic from '@anthropic-ai/sdk';
import { mailer, type MailEnv } from '../mail/send.ts';
import { whatsapper, type WhatsAppEnv } from '../mail/whatsapp.ts';
import { agentOf, NOISE_PROMPT, NOISE_TOOLS_BY_TRIGGER, noiseToolDefs, runNoiseTool, type NoiseTrigger } from './noise-tools.ts';
import { fmtDate, getConfig } from '../lib/noise.ts';
import { loadContacts, type ContactsEnv } from '../lib/contacts.ts';

export type AgentEvent =
  | { trigger: 'weekly_lookahead' }
  | { trigger: 'daily_plan' }
  | { trigger: 'noise_exceedance'; alert_id: number; escalated: boolean }
  | { trigger: 'complaint'; complaint_id: number }
  | { trigger: 'noise_decision'; proposal_id: number }
  | { trigger: 'trend_review' }
  | { trigger: 'climate_review' }
  | { trigger: 'daily_report' };

export type AgentEnv = MailEnv & WhatsAppEnv & ContactsEnv & { ANTHROPIC_API_KEY?: string; APP_URL?: string };

// Ruido corre seguido (cada excedencia del sensor) y su tarea es acotada: Sonnet baja costo y latencia.
const MODEL_BY_AGENT: Record<string, string> = { ruido: 'claude-sonnet-5-5' };
const modelFor = (agente: string) => MODEL_BY_AGENT[agente] ?? 'claude-opus-5-5';
const MAX_TURNS = 8; // a full alert needs ~5 tool calls; stop runaway loops

async function log(db: D1Database, ts: number, type: string, detail: unknown) {
  await db.prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'agent', ?, ?)").bind(ts, type, JSON.stringify(detail)).run();
}

/** Facts of the event for the first user message. null = nothing to do. */
async function describeEvent(db: D1Database, e: AgentEvent): Promise<string | null> {
  const s = await db.prepare('SELECT today FROM demo_state WHERE id = 1').first<{ today: string }>();
  if (!s) return null;
  const hoy = `Hoy en la obra: ${fmtDate(s.today)}.`;
  switch (e.trigger) {
    case 'weekly_lookahead':
      return `Evento weekly_lookahead. ${hoy} Revisa las faenas ruidosas que vienen y prepara los avisos que vencen.`;
    case 'daily_plan':
      return `Evento daily_plan, 07:30. ${hoy} Manda a cada capataz sus medidas de ruido del día.`;
    case 'noise_exceedance':
      return e.escalated
        ? `Evento noise_exceedance. ${hoy} La alerta ${e.alert_id} sigue sobre el límite y ya cumplió el tiempo para escalar al jefe de obra.`
        : `Evento noise_exceedance. ${hoy} Se abrió la alerta de ruido ${e.alert_id}. Avisa al capataz de la faena con una medida concreta.`;
    case 'complaint': {
      const c = await db.prepare('SELECT categoria FROM complaints WHERE id = ?').bind(e.complaint_id).first<{ categoria: string }>();
      return `Evento complaint. ${hoy} Llegó el reclamo ${e.complaint_id} de un vecino (categoría: ${c?.categoria ?? 'ruido'}). Arma el expediente y propone la respuesta.`;
    }
    case 'trend_review':
      return `Evento trend_review. ${hoy} Analiza el ruido de los últimos días, busca franjas que se repiten sobre el límite y recomienda cambios al programa.`;
    case 'climate_review':
      return `Evento climate_review, 07:30. ${hoy} Cruza el pronóstico de hoy con las faenas y ajusta el plan del día.`;
    case 'daily_report':
      return `Evento daily_report, cierre del día. ${hoy} Arma el reporte del día y mándalo al jefe de terreno.`;
    case 'noise_decision': {
      const p = await db.prepare("SELECT id, kind, status FROM proposals WHERE id = ?").bind(e.proposal_id).first<{ id: number; kind: string; status: string }>();
      if (!p || p.status !== 'approved') return null;
      return `Evento noise_decision. ${hoy} El jefe de obra APROBÓ la propuesta ${p.id} (${p.kind === 'neighbor_notice' ? 'aviso a vecinos' : 'respuesta a un reclamo'}). Envíala.`;
    }
  }
}

export async function runAgent(env: AgentEnv & { DB: D1Database }, event: AgentEvent, now: number): Promise<{ actions: string[] }> {
  const db = env.DB;
  const actions: string[] = [];
  const run = crypto.randomUUID().slice(0, 8); // agrupa los pasos de esta ejecución en la bitácora
  if (!env.ANTHROPIC_API_KEY) {
    await log(db, now, 'agent_skipped', { run, event, reason: 'ANTHROPIC_API_KEY not configured' });
    return { actions };
  }
  if ((await getConfig(db)).agents_off.includes(agentOf(event.trigger))) {
    await log(db, now, 'agent_skipped', { run, event, reason: `agente ${agentOf(event.trigger)} apagado` });
    return { actions };
  }
  const facts = await describeEvent(db, event);
  if (!facts) return { actions };

  const names = NOISE_TOOLS_BY_TRIGGER[event.trigger as NoiseTrigger];
  const allowed = new Set<string>(names);
  const contacts = await loadContacts(db, env);
  const ctx = { db, send: mailer(env, () => now), wa: whatsapper(env, () => now), whatsappOf: contacts.whatsapp, now, appUrl: env.APP_URL ?? '', emails: contacts.emails, agente: agentOf(event.trigger) };
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: facts }];

  let finished = false;
  try {
    for (let turn = 0; turn < MAX_TURNS && !finished; turn++) {
      const response = await client.beta.messages.create({
        model: modelFor(agentOf(event.trigger)),
        max_tokens: 16000,
        system: NOISE_PROMPT,
        tools: noiseToolDefs(names),
        messages,
        output_config: { effort: 'medium' },
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      });
      messages.push({ role: 'assistant', content: response.content });

      if (response.stop_reason === 'refusal') {
        await log(db, now, 'agent_error', { run, event, error: 'refusal', category: response.stop_details?.category ?? null });
        finished = true;
        break;
      }
      const calls = response.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
      if (response.stop_reason !== 'tool_use' || calls.length === 0) {
        const text = response.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('\n').trim();
        await log(db, now, 'agent_done', { run, event, summary: text.slice(0, 500), actions });
        finished = true;
        break;
      }

      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const call of calls) {
        // The tool list already limits this; check again so e.g. a complaint can never reach notificar_vecinos.
        const result = allowed.has(call.name)
          ? await runNoiseTool(call.name, call.input as Record<string, unknown>, ctx)
          : { error: `tool ${call.name} not allowed for ${event.trigger}` };
        const failed = 'error' in result || result.ok === false;
        actions.push(`${call.name}:${failed ? 'error' : 'ok'}`);
        await log(db, now, 'agent_tool', { run, tool: call.name, input: call.input, result });
        results.push({ type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(result), is_error: failed });
      }
      messages.push({ role: 'user', content: results });
    }
    if (!finished) await log(db, now, 'agent_error', { run, event, error: `stopped after ${MAX_TURNS} turns`, actions });
  } catch (err) {
    const error = err instanceof Anthropic.APIError ? `API ${err.status}: ${err.message}` : err instanceof Error ? err.message : String(err);
    await log(db, now, 'agent_error', { run, event, error: error.slice(0, 500) });
  }
  return { actions };
}
