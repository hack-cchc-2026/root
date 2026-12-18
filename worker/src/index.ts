import { Hono } from 'hono';
import type { Env } from './types';

const app = new Hono<{ Bindings: Env }>();

app.get('/', (c) => {
  return c.json({
    service: 'StockSense API',
    status: 'ok',
    version: '0.1.0',
  });
});

app.get('/health', async (c) => {
  try {
    const counts = await c.env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM materials) AS materials,
        (SELECT COUNT(*) FROM workers) AS workers,
        (SELECT COUNT(*) FROM stock_events) AS stock_events`
    ).first<{ materials: number; workers: number; stock_events: number }>();

    return c.json({
      status: 'ok',
      database: 'connected',
      counts,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Database health check failed';
    return c.json(
      {
        status: 'error',
        database: 'disconnected',
        error: message,
      },
      500
    );
  }
});

export default app;
