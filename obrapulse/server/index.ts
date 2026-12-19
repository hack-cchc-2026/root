import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { loadEnv } from './env.ts';
import { loadDatabase } from './db.ts';

loadEnv();

const app = new Hono();

app.get('/api/health', (c) => {
  const db = loadDatabase();
  return c.json({
    ok: true,
    service: 'ObraPulse API',
    site: db.site.name,
    counts: {
      deliveries: db.deliveries.length,
      providers: db.providers.length,
      approvals: db.approvals.length,
      claims: db.claims.length,
      agent_logs: db.agent_logs.length,
      dte_inspections: db.dte_inspections.length,
    },
  });
});

const port = Number(process.env.PORT || 3001);

serve({ fetch: app.fetch, port }, (info) => {
  console.log(`ObraPulse server listening on http://localhost:${info.port}`);
});
