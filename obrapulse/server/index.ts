import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { loadEnv } from './env.ts';
import {
  appendAgentLog,
  findDeliveryById,
  loadDatabase,
  resetDatabase,
  saveDatabase,
} from './db.ts';
import { renderApprovalHtmlPage, resolveApprovalDecision } from './approvals.ts';
import {
  AGENTS_CATALOG,
  runGatekeeperDteAgent,
  runJitControlAgent,
} from './agent/orchestrator.ts';
import { generateSampleDte52Png } from './utils/sample-dte.ts';
import { DEFAULT_GEMINI_MODEL, type GeminiInlineMimeType } from './clients/gemini.ts';

loadEnv();

export const app = new Hono();

app.use('/api/*', cors());

app.get('/api/health', (c) => {
  const db = loadDatabase();
  return c.json({
    ok: true,
    service: 'ObraPulse API',
    model: process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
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

app.get('/api/agents', (c) => {
  return c.json({
    ok: true,
    count: AGENTS_CATALOG.length,
    agents: AGENTS_CATALOG,
  });
});

app.get('/api/state', (c) => {
  return c.json(loadDatabase());
});

app.post('/api/reset', (c) => {
  const db = resetDatabase();
  return c.json({ ok: true, state: db });
});

app.get('/api/sample-dte', (c) => {
  const sample = generateSampleDte52Png();
  return c.json({
    ok: true,
    mime_type: sample.mimeType,
    image_base64: sample.base64,
    data_url: sample.dataUrl,
    data: sample.data,
  });
});

app.post('/api/iot/gps', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    oc_id?: string;
    delay_minutes?: number;
    message?: string;
    source?: string;
    lat?: number;
    lng?: number;
  };

  const expectedToken = (process.env.DEVICE_TOKEN ?? '').trim();
  const providedToken = (c.req.header('x-device-token') ?? '').trim();
  const isDemoSource = body.source === 'demo';

  if (!isDemoSource && expectedToken && providedToken !== expectedToken) {
    return c.json({ ok: false, error: 'Unauthorized device token (x-device-token).' }, 401);
  }

  try {
    const result = await runJitControlAgent({
      trigger: 'gps',
      ocId: body.oc_id ?? 'OC-4410',
      delayMinutes: typeof body.delay_minutes === 'number' ? body.delay_minutes : 50,
      message: body.message,
      metadata: { source: body.source ?? 'iot', lat: body.lat, lng: body.lng },
    });
    return c.json({ ok: true, result, state: loadDatabase() });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    appendAgentLog({
      level: 'ERROR',
      source: 'api:iot/gps',
      action: 'agent_error',
      message,
      metadata: { oc_id: body.oc_id },
    });
    return c.json({ ok: false, error: message }, 500);
  }
});

app.post('/api/iot/rfid', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    tag_uid?: string;
    timestamp?: string;
    minutos_atraso?: number;
  };

  const tagUid = (body.tag_uid ?? '').trim();
  if (!tagUid) {
    return c.json({ ok: false, error: 'tag_uid is required.' }, 400);
  }

  const db = loadDatabase();
  const delivery = findDeliveryById(db, tagUid);
  if (!delivery) {
    return c.json({ ok: false, error: `No delivery matches tag_uid "${tagUid}".` }, 404);
  }

  const arrivalIso = body.timestamp ? new Date(body.timestamp).toISOString() : new Date().toISOString();
  delivery.estado = 'EN_PORTERIA';
  delivery.llegada_porton_at = arrivalIso;
  if (typeof body.minutos_atraso === 'number' && Number.isFinite(body.minutos_atraso)) {
    delivery.minutos_atraso = body.minutos_atraso;
  }
  delivery.updated_at = new Date().toISOString();
  saveDatabase(db);

  appendAgentLog({
    level: 'INFO',
    source: 'iot:rfid',
    action: 'gate_arrival',
    message: `Llegada física RFID detectada: ${delivery.oc_number} (${delivery.rfid_tag}), atraso=${delivery.minutos_atraso} min.`,
    metadata: {
      tag_uid: tagUid,
      oc_id: delivery.oc_number,
      llegada_porton_at: arrivalIso,
      minutos_atraso: delivery.minutos_atraso,
    },
  });

  return c.json({
    ok: true,
    delivery,
    state: loadDatabase(),
  });
});

app.post('/api/agent/driver-message', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    oc_id?: string;
    message?: string;
    delay_minutes?: number;
  };

  const message = (body.message ?? '').trim();
  if (!message) {
    return c.json({ ok: false, error: 'message is required.' }, 400);
  }

  try {
    const result = await runJitControlAgent({
      trigger: 'driver_message',
      ocId: body.oc_id,
      delayMinutes: body.delay_minutes,
      message,
    });
    return c.json({ ok: true, result, state: loadDatabase() });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    return c.json({ ok: false, error: errMsg }, 500);
  }
});

app.post('/api/agent/driver-audio', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    oc_id?: string;
    audio_base64?: string;
    mime_type?: GeminiInlineMimeType;
  };

  if (!body.audio_base64 || !body.mime_type) {
    return c.json({ ok: false, error: 'audio_base64 and mime_type are required.' }, 400);
  }

  try {
    const result = await runJitControlAgent({
      trigger: 'driver_audio',
      ocId: body.oc_id,
      audioBase64: body.audio_base64,
      audioMimeType: body.mime_type,
    });
    return c.json({ ok: true, result, state: loadDatabase() });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    return c.json({ ok: false, error: errMsg }, 500);
  }
});

app.post('/api/agent/inspect-dte', async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    oc_id?: string;
    image_base64?: string;
    mime_type?: 'image/png' | 'image/jpeg';
    use_sample?: boolean;
    minutos_atraso?: number;
  };

  const ocId = (body.oc_id ?? 'OC-4410').trim();
  let imageBase64 = (body.image_base64 ?? '').replace(/^data:[^;]+;base64,/, '');
  let mimeType: 'image/png' | 'image/jpeg' = body.mime_type ?? 'image/png';

  if (body.use_sample || !imageBase64) {
    const sample = generateSampleDte52Png();
    imageBase64 = sample.base64;
    mimeType = sample.mimeType;
  }

  try {
    const result = await runGatekeeperDteAgent({
      ocId,
      imageBase64,
      mimeType,
      minutosAtraso: body.minutos_atraso,
    });
    return c.json({ ok: true, result, state: loadDatabase() });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    appendAgentLog({
      level: 'ERROR',
      source: 'api:agent/inspect-dte',
      action: 'agent_error',
      message: errMsg,
      metadata: { oc_id: ocId },
    });
    return c.json({ ok: false, error: errMsg }, 500);
  }
});

app.get('/api/approvals/:token/approve', (c) => {
  const token = c.req.param('token');
  const result = resolveApprovalDecision(token, 'APPROVED', 'Administrador de Obra (Gmail 1-clic)');
  return c.html(renderApprovalHtmlPage(result), result.found ? 200 : 404);
});

app.get('/api/approvals/:token/reject', (c) => {
  const token = c.req.param('token');
  const result = resolveApprovalDecision(token, 'REJECTED', 'Administrador de Obra (Gmail 1-clic)');
  return c.html(renderApprovalHtmlPage(result), result.found ? 200 : 404);
});

app.post('/api/approvals/:token/approve', async (c) => {
  const token = c.req.param('token');
  const body = (await c.req.json().catch(() => ({}))) as {
    resolved_by?: string;
    comment?: string;
  };
  const result = resolveApprovalDecision(
    token,
    'APPROVED',
    body.resolved_by ?? 'Administrador de Obra (Dashboard)',
    body.comment
  );
  return c.json({ ok: result.found, ...result, state: loadDatabase() }, result.found ? 200 : 404);
});

app.post('/api/approvals/:token/reject', async (c) => {
  const token = c.req.param('token');
  const body = (await c.req.json().catch(() => ({}))) as {
    resolved_by?: string;
    comment?: string;
  };
  const result = resolveApprovalDecision(
    token,
    'REJECTED',
    body.resolved_by ?? 'Administrador de Obra (Dashboard)',
    body.comment
  );
  return c.json({ ok: result.found, ...result, state: loadDatabase() }, result.found ? 200 : 404);
});

const isMainModule =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  const port = Number(process.env.PORT || 3001);
  serve({ fetch: app.fetch, port }, (info) => {
    console.log(`ObraPulse server listening on http://localhost:${info.port}`);
  });
}
