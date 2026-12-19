import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { createMiddleware } from 'hono/factory';
import { parseArrival, registerArrival } from './lib/arrivals.ts';
import { getDashboard } from './lib/dashboard.ts';
import { ingestPosition, parsePosition } from './lib/positions.ts';
import { ROUTES, resetDemo, startReplay, tickReplay } from './lib/replay.ts';

export type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
  /** shortcut: one token for every position source; switch to one per supplier when a real fleet API is connected. */
  POSITIONS_TOKEN: string;
  /** Demo operator: start replay and reset. The repo is public, so these must not be open. */
  ADMIN_TOKEN: string;
  /** Connected gate (LILYGO + RC522): POST /api/arrivals. */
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
    // TODO(B5): if result.became_at_risk → runAgent({ trigger: 'eta_changed', truck_id }) via c.executionCtx.waitUntil
    return c.json({ ok: true as const, ...result });
  })
  .post('/api/arrivals', tokenAuth('GATE_TOKEN'), async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = parseArrival(body);
    if (typeof input === 'string') return c.json({ ok: false as const, error: input }, 400);
    const result = await registerArrival(c.env.DB, input, now(), ROUTES);
    if (!result) return c.json({ ok: false as const, error: 'unknown card' }, 404);
    // TODO(B5): if !result.duplicate → runAgent({ trigger: 'arrival', truck_id }) via c.executionCtx.waitUntil
    return c.json({ ok: true as const, ...result });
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
    // TODO(B5): if result.result?.became_at_risk → runAgent({ trigger: 'eta_changed', truck_id })
    return c.json({ ok: true as const, ...result });
  })
  .post('/api/reset', tokenAuth('ADMIN_TOKEN'), async (c) => {
    const statements = await resetDemo(c.env.DB);
    return c.json({ ok: true as const, statements });
  });

export type AppType = typeof routes;

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, _env: Bindings, _ctx: ExecutionContext) {
    // TODO: window_check antes de cada ventana (docs/03-agente.md)
  },
} satisfies ExportedHandler<Bindings>;
