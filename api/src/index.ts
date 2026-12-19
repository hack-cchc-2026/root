import { Hono } from 'hono';

export type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
};

const app = new Hono<{ Bindings: Bindings }>();

// Chained so AppType carries every route for the typed client in web/.
const routes = app.get('/api/health', async (c) => {
  const row = await c.env.DB.prepare('SELECT COUNT(*) AS tables FROM sqlite_master WHERE type = ?')
    .bind('table')
    .first<{ tables: number }>();
  return c.json({ ok: true, tables: row?.tables ?? 0 });
});

export type AppType = typeof routes;

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, _env: Bindings, _ctx: ExecutionContext) {
    // TODO: window_check antes de cada ventana (docs/03-agente.md)
  },
} satisfies ExportedHandler<Bindings>;
