import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { createMiddleware } from 'hono/factory';
import { runAgent, type AgentEnv, type AgentEvent } from './agent/run.ts';
import {
  advanceDay, createComplaint, decideNoiseProposal, getNeighborView, getNoiseDashboard, getNoiseProposal, ingestNoise, markFalseAlarm,
  neighborLinks, parseComplaint, parseConfigPatch, parseDecision, parseNoise, patchConfig,
} from './lib/noise.ts';
import { resetNoise } from './lib/noise-reset.ts';

export type Bindings = AgentEnv & {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Demo operator and site manager: reset, jobs, config. The repo is public, so these must not be open. */
  ADMIN_TOKEN: string;
  /** Noise sensors (phone page /sensor or the ESP32): POST /api/noise. */
  NOISE_TOKEN: string;
};

const app = new Hono<{ Bindings: Bindings }>();

/** Bearer check against a secret. Fail closed: an unset secret rejects everyone. */
const tokenAuth = (secret: 'ADMIN_TOKEN' | 'NOISE_TOKEN') =>
  createMiddleware<{ Bindings: Bindings }>(async (c, next) => {
    const token = c.env[secret];
    if (!token) return c.json({ ok: false, error: `${secret} not configured` }, 503);
    return bearerAuth<{ Bindings: Bindings }>({ token })(c, next);
  });

const now = () => Math.floor(Date.now() / 1000);

/** Runs the agent after the response (waitUntil). It never blocks or fails the request. */
function agentLater(env: Bindings, ctx: { waitUntil(p: Promise<unknown>): void }, event: AgentEvent) {
  ctx.waitUntil(runAgent(env, event, now()).catch((e) => console.error('runAgent', e)));
}

// Chained so AppType carries every route for the typed client in web/.
const routes = app
  .get('/api/health', async (c) => {
    const row = await c.env.DB.prepare('SELECT COUNT(*) AS tables FROM sqlite_master WHERE type = ?')
      .bind('table')
      .first<{ tables: number }>();
    return c.json({ ok: true, tables: row?.tables ?? 0 });
  })
  // Sin token: panel de solo lectura con datos ficticios.
  .get('/api/ruido', async (c) => c.json(await getNoiseDashboard(c.env.DB, now())))
  .post('/api/noise', tokenAuth('NOISE_TOKEN'), async (c) => {
    const input = parseNoise(await c.req.json().catch(() => null), now());
    if (typeof input === 'string') return c.json({ ok: false as const, error: input }, 400);
    const r = await ingestNoise(c.env.DB, input, now());
    if (!r) return c.json({ ok: false as const, error: 'unknown sensor_id' }, 404);
    if (r.alert_id && (r.action === 'open' || r.action === 'escalate'))
      agentLater(c.env, c.executionCtx, { trigger: 'noise_exceedance', alert_id: r.alert_id, escalated: r.action === 'escalate' });
    return c.json({ ok: true as const, ...r });
  })
  // El token del enlace /vecino/<token> es la credencial del receptor: ve el calendario y reporta ruido.
  .get('/api/vecino/:token', async (c) => {
    const v = await getNeighborView(c.env.DB, c.req.param('token'));
    if (!v) return c.json({ ok: false as const, error: 'not found' }, 404);
    return c.json({ ok: true as const, ...v });
  })
  .post('/api/vecino/:token/reclamo', async (c) => {
    const input = parseComplaint(await c.req.json().catch(() => null));
    if (typeof input === 'string') return c.json({ ok: false as const, error: input }, 400);
    const r = await createComplaint(c.env.DB, c.req.param('token'), input, now());
    if (!r) return c.json({ ok: false as const, error: 'not found' }, 404);
    agentLater(c.env, c.executionCtx, { trigger: 'complaint', complaint_id: r.complaint_id });
    return c.json({ ok: true as const, ...r });
  })
  // Operador de la demo y jefe de obra (ADMIN_TOKEN).
  .post('/api/admin/day/advance', tokenAuth('ADMIN_TOKEN'), async (c) => c.json({ ok: true as const, ...(await advanceDay(c.env.DB, now())) }))
  .post('/api/admin/run/:job', tokenAuth('ADMIN_TOKEN'), async (c) => {
    const job = c.req.param('job');
    if (job !== 'weekly' && job !== 'daily') return c.json({ ok: false as const, error: 'job: weekly | daily' }, 400);
    agentLater(c.env, c.executionCtx, { trigger: job === 'weekly' ? 'weekly_lookahead' : 'daily_plan' });
    return c.json({ ok: true as const, job });
  })
  .post('/api/admin/config', tokenAuth('ADMIN_TOKEN'), async (c) => {
    const patch = parseConfigPatch(await c.req.json().catch(() => null));
    if (typeof patch === 'string') return c.json({ ok: false as const, error: patch }, 400);
    return c.json({ ok: true as const, config: await patchConfig(c.env.DB, patch, now()) });
  })
  .post('/api/admin/alerts/:id/false', tokenAuth('ADMIN_TOKEN'), async (c) => {
    const ok = await markFalseAlarm(c.env.DB, Number(c.req.param('id')), now());
    return ok ? c.json({ ok: true as const }) : c.json({ ok: false as const, error: 'not found' }, 404);
  })
  .get('/api/admin/links', tokenAuth('ADMIN_TOKEN'), async (c) => {
    const base = c.env.APP_URL || new URL(c.req.url).origin;
    return c.json({ ok: true as const, vecinos: await neighborLinks(c.env.DB, base), sensor: `${base.replace(/\/$/, '')}/sensor/cierro-norte` });
  })
  .post('/api/reset', tokenAuth('ADMIN_TOKEN'), async (c) => {
    const statements = await resetNoise(c.env.DB, now());
    return c.json({ ok: true as const, statements });
  })
  // Demo operator without Gmail (dry run): the approval links of pending proposals.
  .get('/api/admin/proposals', tokenAuth('ADMIN_TOKEN'), async (c) => {
    const base = (c.env.APP_URL || new URL(c.req.url).origin).replace(/\/$/, '');
    const { results } = await c.env.DB.prepare("SELECT id, kind, token FROM proposals WHERE status = 'pending' ORDER BY id DESC").all<{
      id: number; kind: string; token: string;
    }>();
    return c.json({ ok: true as const, proposals: results.map(({ token, ...p }) => ({ ...p, approve_url: `${base}/approve/${token}` })) });
  })
  // The token (random UUID in the mail link) is the credential: GET only shows, POST decides (mail scanners open links).
  .get('/api/proposals/:token', async (c) => {
    const proposal = await getNoiseProposal(c.env.DB, c.req.param('token'));
    if (!proposal) return c.json({ ok: false as const, error: 'not found' }, 404);
    return c.json({ ok: true as const, proposal });
  })
  .post('/api/proposals/:token', async (c) => {
    const body = await c.req.json().catch(() => null);
    const decision = parseDecision(body);
    if (typeof decision === 'string') return c.json({ ok: false as const, error: decision }, 400);
    const n = await decideNoiseProposal(c.env.DB, c.req.param('token'), decision, now());
    if (n.kind === 'not_found') return c.json({ ok: false as const, error: 'not found' }, 404);
    if (n.kind === 'already_decided') return c.json({ ok: false as const, error: `already ${n.status}` }, 409);
    if (n.needs_sending) agentLater(c.env, c.executionCtx, { trigger: 'noise_decision', proposal_id: n.proposal_id });
    return c.json({ ok: true as const, status: n.status, proposal_id: n.proposal_id });
  });

export type AppType = typeof routes;

export default app;
