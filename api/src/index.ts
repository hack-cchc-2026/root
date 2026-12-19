import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { createMiddleware } from 'hono/factory';
import { ingestPosition, parsePosition } from './lib/positions.ts';

export type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
  /** shortcut: one token for every position source; switch to one per supplier when a real fleet API is connected. */
  POSITIONS_TOKEN: string;
};

const app = new Hono<{ Bindings: Bindings }>();

// Fail closed: without a configured token no source can post positions.
const positionsAuth = createMiddleware<{ Bindings: Bindings }>(async (c, next) => {
  if (!c.env.POSITIONS_TOKEN) return c.json({ ok: false, error: 'POSITIONS_TOKEN not configured' }, 503);
  return bearerAuth<{ Bindings: Bindings }>({ token: c.env.POSITIONS_TOKEN })(c, next);
});

// Chained so AppType carries every route for the typed client in web/.
const routes = app
  .get('/api/health', async (c) => {
    const row = await c.env.DB.prepare('SELECT COUNT(*) AS tables FROM sqlite_master WHERE type = ?')
      .bind('table')
      .first<{ tables: number }>();
    return c.json({ ok: true, tables: row?.tables ?? 0 });
  })
  .post('/api/positions', positionsAuth, async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = parsePosition(body, Math.floor(Date.now() / 1000));
    if (typeof input === 'string') return c.json({ ok: false as const, error: input }, 400);
    const result = await ingestPosition(c.env.DB, input);
    if (!result) return c.json({ ok: false as const, error: 'unknown vehicle_id' }, 404);
    // TODO(B5): if result.became_at_risk → runAgent({ trigger: 'eta_changed', truck_id }) via c.executionCtx.waitUntil
    return c.json({ ok: true as const, ...result });
  });

export type AppType = typeof routes;

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, _env: Bindings, _ctx: ExecutionContext) {
    // TODO: window_check antes de cada ventana (docs/03-agente.md)
  },
} satisfies ExportedHandler<Bindings>;
