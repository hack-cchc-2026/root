import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { createMiddleware } from 'hono/factory';
import { runAgent, type AgentEnv, type AgentEvent } from './agent/run.ts';
import { getArrivalPass, isArrivalToken, parseArrival, registerArrival } from './lib/arrivals.ts';
import { getDashboard } from './lib/dashboard.ts';
import { ingestPosition, parsePosition } from './lib/positions.ts';
import { decideProposal, getProposal, parseDecision } from './lib/proposals.ts';
import { demoNow, ROUTES, resetDemo, startReplay, tickReplay } from './lib/replay.ts';
import { runWindowChecks } from './lib/window-check.ts';

export type Bindings = AgentEnv & {
  DB: D1Database;
  ASSETS: Fetcher;
  /** shortcut: one token for every position source; switch to one per supplier when a real fleet API is connected. */
  POSITIONS_TOKEN: string;
  /** Demo operator: start replay and reset. The repo is public, so these must not be open. */
  ADMIN_TOKEN: string;
  /** Whoever confirms arrivals: the gate keeper's phone (QR, U8) or the RFID gate. POST /api/arrivals. */
  GATE_TOKEN: string;
};

const app = new Hono<{ Bindings: Bindings }>();

/** Bearer check against a secret. Fail closed: an unset secret rejects everyone. */
const tokenAuth = (secret: 'POSITIONS_TOKEN' | 'ADMIN_TOKEN' | 'GATE_TOKEN') =>
  createMiddleware<{ Bindings: Bindings }>(async (c, next) => {
    const token = c.env[secret];
    if (!token) return c.json({ ok: false, error: `${secret} not configured` }, 503);
    return bearerAuth<{ Bindings: Bindings }>({ token })(c, next);
  });

const now = () => Math.floor(Date.now() / 1000);

/** Runs the agent after the response (waitUntil), on the demo clock. It never blocks or fails the request. */
function agentLater(env: Bindings, ctx: { waitUntil(p: Promise<unknown>): void }, event: AgentEvent) {
  ctx.waitUntil(demoNow(env.DB, now()).then((t) => runAgent(env, event, t)).catch((e) => console.error('runAgent', e)));
}

// Chained so AppType carries every route for the typed client in web/.
const routes = app
  .get('/api/health', async (c) => {
    const row = await c.env.DB.prepare('SELECT COUNT(*) AS tables FROM sqlite_master WHERE type = ?')
      .bind('table')
      .first<{ tables: number }>();
    return c.json({ ok: true, tables: row?.tables ?? 0 });
  })
  // No token: read-only, synthetic demo data for the projector panel.
  .get('/api/dashboard', async (c) => c.json(await getDashboard(c.env.DB, now())))
  .post('/api/positions', tokenAuth('POSITIONS_TOKEN'), async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = parsePosition(body, now());
    if (typeof input === 'string') return c.json({ ok: false as const, error: input }, 400);
    const result = await ingestPosition(c.env.DB, input);
    if (!result) return c.json({ ok: false as const, error: 'unknown vehicle_id' }, 404);
    if (result.became_at_risk) agentLater(c.env, c.executionCtx, { trigger: 'eta_changed', truck_id: result.truck_id });
    return c.json({ ok: true as const, ...result });
  })
  .post('/api/arrivals', tokenAuth('GATE_TOKEN'), async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = parseArrival(body);
    if (typeof input === 'string') return c.json({ ok: false as const, error: input }, 400);
    const result = await registerArrival(c.env.DB, input, now(), ROUTES);
    if (!result) return c.json({ ok: false as const, error: input.token != null ? 'unknown token' : 'unknown card' }, 404);
    // Release and score are code (B8): no agent call on arrival.
    return c.json({ ok: true as const, ...result });
  })
  // No token: the QR token only shows its own dispatch; confirming (POST above) needs GATE_TOKEN.
  .get('/api/arrivals/:token', async (c) => {
    const token = c.req.param('token');
    const pass = isArrivalToken(token) ? await getArrivalPass(c.env.DB, token) : null;
    if (!pass) return c.json({ ok: false as const, error: 'not found' }, 404);
    return c.json({ ok: true as const, pass });
  })
  .post('/api/replay/start', tokenAuth('ADMIN_TOKEN'), async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { route?: unknown; speed?: unknown };
    const route = typeof body.route === 'string' ? body.route : 'late-rebar';
    const speed = typeof body.speed === 'number' && body.speed >= 1 && body.speed <= 600 ? body.speed : 30;
    const started = await startReplay(c.env.DB, route, speed, now());
    if (!started) return c.json({ ok: false as const, error: `unknown route; use one of: ${Object.keys(ROUTES).join(', ')}` }, 400);
    return c.json({ ok: true as const, ...started });
  })
  // No token: it only advances an already started replay according to the clock (the panel calls it while polling).
  .post('/api/replay/tick', async (c) => {
    const result = await tickReplay(c.env.DB, now());
    if (result.active && result.result?.became_at_risk)
      agentLater(c.env, c.executionCtx, { trigger: 'eta_changed', truck_id: result.result.truck_id });
    return c.json({ ok: true as const, ...result });
  })
  .post('/api/reset', tokenAuth('ADMIN_TOKEN'), async (c) => {
    const statements = await resetDemo(c.env.DB);
    return c.json({ ok: true as const, statements });
  })
  // Demo operator without Gmail (dry run): the approval links of pending proposals.
  .get('/api/admin/proposals', tokenAuth('ADMIN_TOKEN'), async (c) => {
    const base = (c.env.APP_URL || new URL(c.req.url).origin).replace(/\/$/, '');
    const { results } = await c.env.DB.prepare("SELECT id, order_id, token FROM proposals WHERE status = 'pending' ORDER BY id DESC").all<{
      id: number; order_id: string; token: string;
    }>();
    return c.json({ ok: true as const, proposals: results.map(({ token, ...p }) => ({ ...p, approve_url: `${base}/approve/${token}` })) });
  })
  // The token (random UUID in the mail link) is the credential: GET only shows, POST decides (mail scanners open links).
  .get('/api/proposals/:token', async (c) => {
    const proposal = await getProposal(c.env.DB, c.req.param('token'));
    if (!proposal) return c.json({ ok: false as const, error: 'not found' }, 404);
    return c.json({ ok: true as const, proposal });
  })
  .post('/api/proposals/:token', async (c) => {
    const body = await c.req.json().catch(() => null);
    const decision = parseDecision(body);
    if (typeof decision === 'string') return c.json({ ok: false as const, error: decision }, 400);
    const result = await decideProposal(c.env.DB, c.req.param('token'), decision, await demoNow(c.env.DB, now()));
    if (result.kind === 'not_found') return c.json({ ok: false as const, error: 'not found' }, 404);
    if (result.kind === 'already_decided') return c.json({ ok: false as const, error: `already ${result.status}` }, 409);
    if (result.status === 'approved') agentLater(c.env, c.executionCtx, { trigger: 'decision', proposal_id: result.proposal_id });
    return c.json({ ok: true as const, status: result.status, proposal_id: result.proposal_id });
  });

export type AppType = typeof routes;

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Bindings, ctx: ExecutionContext) {
    // Skipped while a replay is loaded: the demo clock freezes at the end of the route and the cron would raise
    // unscripted alerts for the next windows in the middle of the pitch. Real days run on real time.
    const t = now();
    if ((await demoNow(env.DB, t)) !== t) return;
    const windows = await runWindowChecks(env.DB, t);
    for (const window_id of windows) ctx.waitUntil(runAgent(env, { trigger: 'window_check', window_id }, t));
  },
} satisfies ExportedHandler<Bindings>;
