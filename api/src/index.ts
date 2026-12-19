import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { createMiddleware } from 'hono/factory';
import { listPlateCaptures, recordPlateCapture, type CameraSource } from './lib/gate-yolo.ts';
import { ingestPosition, parsePosition } from './lib/positions.ts';
import { decideProposal, getProposalByToken } from './lib/proposals.ts';
import { ROUTES, resetDemo, startReplay, tickReplay } from './lib/replay.ts';
import { generateSampleDte52Png, getSampleDte52Payload } from './lib/sample-dte.ts';
import { runAgent, type AgentEnv } from './agent/run.ts';
import {
  HYBRID_ROUTING_POLICY,
  analyzeDriverAudioHybrid,
  extractDte52Hybrid,
  extractPlateHybrid,
} from './agent/router.ts';

export type Bindings = AgentEnv & {
  ASSETS: Fetcher;
  /** shortcut: one token for every position source; switch to one per supplier when a real fleet API is connected. */
  POSITIONS_TOKEN: string;
  /** Demo operator: start replay and reset. The repo is public, so these must not be open. */
  ADMIN_TOKEN: string;
  GATE_TOKEN?: string;
};

const app = new Hono<{ Bindings: Bindings }>();

/** Bearer check against a secret. Fail closed: an unset secret rejects everyone. */
const tokenAuth = (secret: 'POSITIONS_TOKEN' | 'ADMIN_TOKEN') =>
  createMiddleware<{ Bindings: Bindings }>(async (c, next) => {
    const token = c.env[secret];
    if (!token) return c.json({ ok: false, error: `${secret} not configured` }, 503);
    return bearerAuth<{ Bindings: Bindings }>({ token })(c, next);
  });

/** Gate camera accepts either POSITIONS_TOKEN (edge YOLO service) or ADMIN_TOKEN (UI browser capture). */
const gateAuth = createMiddleware<{ Bindings: Bindings }>(async (c, next) => {
  const allowed = [c.env.POSITIONS_TOKEN, c.env.ADMIN_TOKEN].filter((t): t is string => Boolean(t?.trim()));
  if (allowed.length === 0) return c.json({ ok: false, error: 'POSITIONS_TOKEN or ADMIN_TOKEN not configured' }, 503);
  const auth = c.req.header('authorization') ?? '';
  const match = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!match || !allowed.includes(match)) {
    return c.json({ ok: false, error: 'Unauthorized' }, 401);
  }
  await next();
});

const now = () => Math.floor(Date.now() / 1000);

function triggerAgentAsync(
  c: { env: Bindings; executionCtx?: { waitUntil: (promise: Promise<unknown>) => void } },
  event: Parameters<typeof runAgent>[1]
): void {
  const hasAnyLlm = Boolean(c.env.ANTHROPIC_API_KEY?.trim() || c.env.GEMINI_API_KEY?.trim());
  if (!hasAnyLlm) return;
  const promise = runAgent(c.env, event).catch(() => {});
  try {
    c.executionCtx?.waitUntil(promise);
  } catch {
    // executionCtx may be absent in direct app.request() unit tests.
  }
}

// Chained so AppType carries every route for the typed client in web/.
const routes = app
  .get('/api/health', async (c) => {
    const row = await c.env.DB.prepare('SELECT COUNT(*) AS tables FROM sqlite_master WHERE type = ?')
      .bind('table')
      .first<{ tables: number }>();
    return c.json({ ok: true, tables: row?.tables ?? 0 });
  })
  .get('/api/agents/routing', (c) => {
    return c.json({
      ok: true,
      configured: {
        claude: Boolean(c.env.ANTHROPIC_API_KEY?.trim()),
        gemini: Boolean(c.env.GEMINI_API_KEY?.trim()),
        gmail: Boolean(
          c.env.GMAIL_CLIENT_ID?.trim() &&
            c.env.GMAIL_CLIENT_SECRET?.trim() &&
            c.env.GMAIL_REFRESH_TOKEN?.trim() &&
            c.env.GMAIL_FROM?.trim()
        ),
      },
      policy: HYBRID_ROUTING_POLICY,
    });
  })
  .get('/api/dashboard', async (c) => {
    const [
      siteRes,
      ordersRes,
      windowsRes,
      trucksRes,
      positionsRes,
      proposalsRes,
      restrictionsRes,
      suppliersRes,
      arrivalsRes,
      eventsRes,
      replayRes,
    ] = await c.env.DB.batch([
      c.env.DB.prepare('SELECT id, name, address, lat, lon, geofence_m, unload_cutoff FROM sites LIMIT 1'),
      c.env.DB.prepare(
        `SELECT o.id, o.supplier_id, s.name AS supplier_name, o.material, o.quantity, o.unit,
                o.window_id, o.activity_id, a.name AS activity_name, a.start_at AS activity_start,
                a.crew_id, cr.name AS crew_name, cr.foreman, a.hh_at_risk_per_hour,
                o.critical, o.needs_crane
         FROM orders o
         JOIN suppliers s ON s.id = o.supplier_id
         LEFT JOIN activities a ON a.id = o.activity_id
         LEFT JOIN crews cr ON cr.id = a.crew_id
         ORDER BY o.id ASC`
      ),
      c.env.DB.prepare('SELECT id, site_id, resource, start_at, end_at, status FROM windows ORDER BY start_at ASC'),
      c.env.DB.prepare('SELECT id, vehicle_id, order_id, supplier_id, eta_ts FROM trucks ORDER BY id ASC'),
      c.env.DB.prepare('SELECT id, vehicle_id, ts, lat, lon, speed_kmh FROM positions ORDER BY ts DESC LIMIT 20'),
      c.env.DB.prepare(
        `SELECT p.id, p.order_id, p.kind, p.plan_json, p.subject, p.body, p.token,
                p.status, p.created_at, p.decided_at, p.comment,
                s.name AS supplier_name, o.material, o.quantity, o.unit
         FROM proposals p
         JOIN orders o ON o.id = p.order_id
         JOIN suppliers s ON s.id = o.supplier_id
         ORDER BY p.created_at DESC LIMIT 30`
      ),
      c.env.DB.prepare('SELECT id, order_id, activity_id, status, updated_at FROM restrictions ORDER BY order_id ASC'),
      c.env.DB.prepare('SELECT id, name, email, on_time, late, alert_margin_min FROM suppliers ORDER BY id ASC'),
      c.env.DB.prepare(
        `SELECT a.id, a.truck_id, t.order_id, t.supplier_id, s.name AS supplier_name, a.ts, a.on_time, a.delay_min
         FROM arrivals a
         LEFT JOIN trucks t ON t.id = a.truck_id
         LEFT JOIN suppliers s ON s.id = t.supplier_id
         ORDER BY a.ts DESC LIMIT 30`
      ),
      c.env.DB.prepare('SELECT id, ts, actor, type, detail_json FROM events ORDER BY id DESC LIMIT 60'),
      c.env.DB.prepare('SELECT route, vehicle_id, started_at, sim_start, speed, next_index, total FROM replay WHERE id = 1'),
    ]);

    const proposals = (proposalsRes.results as Array<Record<string, unknown>>).map((p) => {
      let plan: Record<string, unknown> = {};
      try {
        plan = JSON.parse(String(p.plan_json ?? '{}')) as Record<string, unknown>;
      } catch {
        plan = {};
      }
      return { ...p, plan };
    });

    const events = (eventsRes.results as Array<Record<string, unknown>>).map((ev) => {
      let detail: Record<string, unknown> = {};
      try {
        detail = JSON.parse(String(ev.detail_json ?? '{}')) as Record<string, unknown>;
      } catch {
        detail = {};
      }
      return { ...ev, detail };
    });

    return c.json({
      ok: true as const,
      server_now: now(),
      site: (siteRes.results[0] as Record<string, unknown> | undefined) ?? null,
      orders: ordersRes.results,
      windows: windowsRes.results,
      trucks: trucksRes.results,
      positions: positionsRes.results,
      proposals,
      restrictions: restrictionsRes.results,
      suppliers: suppliersRes.results,
      arrivals: arrivalsRes.results,
      events,
      replay: (replayRes.results[0] as Record<string, unknown> | undefined) ?? null,
    });
  })
  .get('/api/dte/sample', async (c) => {
    if (c.req.query('format') === 'png') {
      const bytes = await generateSampleDte52Png();
      const body = new Uint8Array(bytes.byteLength);
      body.set(bytes);
      return new Response(body, {
        headers: { 'content-type': 'image/png', 'cache-control': 'no-store' },
      });
    }
    const payload = await getSampleDte52Payload();
    return c.json({ ok: true as const, ...payload });
  })
  .post('/api/positions', tokenAuth('POSITIONS_TOKEN'), async (c) => {
    const body = await c.req.json().catch(() => null);
    const input = parsePosition(body, now());
    if (typeof input === 'string') return c.json({ ok: false as const, error: input }, 400);
    const result = await ingestPosition(c.env.DB, input);
    if (!result) return c.json({ ok: false as const, error: 'unknown vehicle_id' }, 404);
    if (result.became_at_risk) {
      triggerAgentAsync(c, { trigger: 'eta_changed', truck_id: result.truck_id });
    }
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
    if (result.active && result.result?.became_at_risk) {
      triggerAgentAsync(c, { trigger: 'eta_changed', truck_id: result.result.truck_id });
    }
    return c.json({ ok: true as const, ...result });
  })
  .post('/api/reset', tokenAuth('ADMIN_TOKEN'), async (c) => {
    const statements = await resetDemo(c.env.DB);
    return c.json({ ok: true as const, statements });
  })
  .get('/api/proposals/:token', async (c) => {
    const proposal = await getProposalByToken(c.env.DB, c.req.param('token'));
    if (!proposal) return c.json({ ok: false as const, error: 'proposal not found' }, 404);
    return c.json({ ok: true as const, proposal });
  })
  .post('/api/proposals/:token', async (c) => {
    const body = (await c.req.json().catch(() => null)) as { decision?: unknown; comment?: unknown } | null;
    if (!body || (body.decision !== 'approve' && body.decision !== 'reject')) {
      return c.json({ ok: false as const, error: 'decision must be "approve" or "reject"' }, 400);
    }
    const comment = typeof body.comment === 'string' ? body.comment.trim() || undefined : undefined;
    const res = await decideProposal(c.env, c.req.param('token'), body.decision, comment);
    if (res.kind === 'not_found') return c.json({ ok: false as const, error: 'proposal not found' }, 404);
    if (res.kind === 'already_decided') {
      return c.json({ ok: false as const, error: 'proposal already decided', status: res.status }, 409);
    }
    return c.json({ ok: true as const, ...res });
  })
  .post('/api/dte/inspect', async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      order_id?: unknown;
      image_base64?: unknown;
      mime_type?: unknown;
    } | null;
    if (!body || typeof body.image_base64 !== 'string' || typeof body.order_id !== 'string') {
      return c.json({ ok: false as const, error: 'order_id and image_base64 are required' }, 400);
    }
    const mimeType =
      body.mime_type === 'image/jpeg' || body.mime_type === 'image/webp' ? body.mime_type : 'image/png';
    const base64 = body.image_base64.replace(/^data:[^;]+;base64,/, '');
    try {
      const vision = await extractDte52Hybrid(c.env, base64, mimeType);
      const orderRow = await c.env.DB
        .prepare('SELECT id, material, quantity, unit, supplier_id FROM orders WHERE id = ?')
        .bind(body.order_id)
        .first<{ id: string; material: string; quantity: number; unit: string; supplier_id: string }>();

      const firstItem = vision.extracted.items?.[0];
      const deliveredQty = typeof firstItem?.cantidad === 'number' ? firstItem.cantidad : 0;
      const deliveredUnit = (firstItem?.unidad ?? '').toLowerCase();
      // For the demo DTE 52 sample (105 paquetes vs 120 paquetes expected), reconcile in paquetes.
      const expectedQty =
        deliveredUnit.includes('paq') && body.order_id === 'OC-1001'
          ? 120
          : orderRow?.quantity ?? 120;
      const expectedUnit =
        deliveredUnit.includes('paq') && body.order_id === 'OC-1001'
          ? 'paquetes'
          : orderRow?.unit ?? (firstItem?.unidad || 'u');
      const diff = deliveredQty - expectedQty;
      const deviationPct = expectedQty > 0 ? Math.round((Math.abs(diff) / expectedQty) * 1000) / 10 : 0;
      const verdict: 'ACEPTADO' | 'ACEPTADO_CON_REPARO' | 'ESCALADO' =
        deviationPct <= 2 ? 'ACEPTADO' : deviationPct <= 20 ? 'ACEPTADO_CON_REPARO' : 'ESCALADO';
      const reconciliation = {
        order_id: body.order_id,
        expected_material: orderRow?.material ?? firstItem?.descripcion ?? '',
        expected_qty: expectedQty,
        expected_unit: expectedUnit,
        delivered_qty: deliveredQty,
        delivered_unit: firstItem?.unidad ?? expectedUnit,
        diff_qty: diff,
        deviation_pct: deviationPct,
        verdict,
      };

      await c.env.DB
        .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'agent', 'dte_inspected', ?)")
        .bind(
          now(),
          JSON.stringify({
            order_id: body.order_id,
            provider: vision.provider,
            model: vision.model,
            extracted: vision.extracted,
            reconciliation,
          })
        )
        .run();
      return c.json({ ok: true as const, ...vision, reconciliation });
    } catch (error) {
      return c.json({ ok: false as const, error: error instanceof Error ? error.message : String(error) }, 502);
    }
  })
  .post('/api/driver/audio', async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      vehicle_id?: unknown;
      audio_base64?: unknown;
      mime_type?: unknown;
    } | null;
    if (!body || typeof body.audio_base64 !== 'string') {
      return c.json({ ok: false as const, error: 'audio_base64 is required' }, 400);
    }
    const mimeType =
      body.mime_type === 'audio/webm' || body.mime_type === 'audio/mp3' ? body.mime_type : 'audio/wav';
    const base64 = body.audio_base64.replace(/^data:[^;]+;base64,/, '');
    try {
      const audio = await analyzeDriverAudioHybrid(c.env, base64, mimeType);
      await c.env.DB
        .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'agent', 'driver_audio', ?)")
        .bind(now(), JSON.stringify({ vehicle_id: body.vehicle_id ?? null, ...audio }))
        .run();
      return c.json({ ok: true as const, ...audio });
    } catch (error) {
      return c.json({ ok: false as const, error: error instanceof Error ? error.message : String(error) }, 502);
    }
  })
  .post('/api/gate/yolo', gateAuth, async (c) => {
    const body = (await c.req.json().catch(() => null)) as {
      site_id?: unknown;
      plate?: unknown;
      vehicle_class?: unknown;
      confidence?: unknown;
      bbox?: unknown;
      camera_source?: unknown;
      photo_data_url?: unknown;
      annotated_photo_data_url?: unknown;
      detected_at?: unknown;
    } | null;

    if (!body || typeof body.photo_data_url !== 'string' || !body.photo_data_url.startsWith('data:image/')) {
      return c.json({ ok: false as const, error: 'photo_data_url (data:image/...) is required' }, 400);
    }

    const siteId = typeof body.site_id === 'string' && body.site_id.trim() ? body.site_id.trim() : 'site-1';
    const rawSource = String(body.camera_source ?? 'notebook_webcam');
    const cameraSource: CameraSource =
      rawSource === 'mobile_camera' || rawSource === 'upload' || rawSource === 'sim'
        ? rawSource
        : 'notebook_webcam';

    let plate = typeof body.plate === 'string' && body.plate.trim() ? body.plate.trim() : '';
    let vehicleClass = typeof body.vehicle_class === 'string' && body.vehicle_class.trim() ? body.vehicle_class.trim() : 'plate_card';
    let confidence = typeof body.confidence === 'number' && Number.isFinite(body.confidence) ? body.confidence : 0;
    let ocrFallbackUsed = false;

    // Fallback: if Python YOLO edge service was offline and no plate arrived, read it via Gemini Vision in Worker.
    if (!plate) {
      try {
        const mimeMatch = body.photo_data_url.match(/^data:(image\/(?:jpeg|png|webp));base64,/);
        const mimeType = (mimeMatch?.[1] ?? 'image/jpeg') as 'image/jpeg' | 'image/png' | 'image/webp';
        const base64 = body.photo_data_url.replace(/^data:[^;]+;base64,/, '');
        const ocr = await extractPlateHybrid(c.env, base64, mimeType);
        plate = ocr.plate ?? 'DESCONOCIDA';
        vehicleClass = ocr.vehicleClass || vehicleClass;
        confidence = ocr.confidence;
        ocrFallbackUsed = true;
      } catch {
        plate = 'DESCONOCIDA';
        confidence = 0;
      }
    }

    const saved = await recordPlateCapture(c.env.DB, {
      site_id: siteId,
      plate,
      vehicle_class: vehicleClass,
      confidence,
      bbox: Array.isArray(body.bbox) ? body.bbox.map((v) => Number(v)) : null,
      camera_source: cameraSource,
      photo_data_url: body.photo_data_url,
      annotated_photo_data_url:
        typeof body.annotated_photo_data_url === 'string' ? body.annotated_photo_data_url : null,
      detected_at: typeof body.detected_at === 'string' ? body.detected_at : undefined,
    });

    if (saved.matched) {
      triggerAgentAsync(c, { trigger: 'arrival', truck_id: saved.matched.truck_id });
    }

    return c.json({
      ok: true as const,
      ...saved,
      ocr_fallback_used: ocrFallbackUsed,
      agent_triggered: Boolean(saved.matched),
    });
  })
  .get('/api/gate/captures', async (c) => {
    const limitParam = Number(c.req.query('limit') ?? '40');
    const captures = await listPlateCaptures(c.env.DB, Number.isFinite(limitParam) ? limitParam : 40);
    return c.json({ ok: true as const, captures });
  });

export type AppType = typeof routes;

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, _env: Bindings, _ctx: ExecutionContext) {
    // TODO: window_check antes de cada ventana (docs/03-agente.md)
  },
} satisfies ExportedHandler<Bindings>;
