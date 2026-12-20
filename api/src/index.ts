import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { createMiddleware } from 'hono/factory';
import { runAgent, type AgentEnv, type AgentEvent } from './agent/run.ts';
import {
  advanceDay, createComplaint, decideNoiseProposal, getConfig, getEventLog, getGanttView, getHistory, getNeighborView, getNoiseDashboard, getNoiseProposal, ingestNoise, markFalseAlarm,
  neighborLinks, parseComplaint, parseConfigPatch, parseDecision, parseNoise, patchConfig,
} from './lib/noise.ts';
import { resetNoise } from './lib/noise-reset.ts';
import {
  createCommunityComplaint, createCommunityNotice, getCommunityInfo, listCommunityComplaints,
  parseCommunityComplaint, parseCommunityNotice, parseComplaintPatch, updateCommunityComplaint,
} from './lib/comunidad.ts';
import {
  approveAntiparalisisAction, getAntiparalisisBoard, isValidSimKind, simulateHardwareEvent,
} from './lib/antiparalisis.ts';
import { adminAuth, checkCredentials, endSession, hasSession, parseLogin, startSession } from './lib/auth.ts';

export type Bindings = AgentEnv & {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Demo operator and site manager: reset, jobs, config. The repo is public, so these must not be open. */
  ADMIN_TOKEN: string;
  /** Dashboard login (POST /api/login). The session cookie is signed with ADMIN_TOKEN. */
  ADMIN_USER?: string;
  ADMIN_PASSWORD?: string;
  /** Noise sensors (phone page /sensor or the ESP32): POST /api/noise. */
  NOISE_TOKEN: string;
};

const app = new Hono<{ Bindings: Bindings }>();

/** Bearer check against a secret. Fail closed: an unset secret rejects everyone. */
const tokenAuth = (secret: 'NOISE_TOKEN') =>
  createMiddleware<{ Bindings: Bindings }>(async (c, next) => {
    const token = c.env[secret];
    if (!token) return c.json({ ok: false, error: `${secret} not configured` }, 503);
    return bearerAuth<{ Bindings: Bindings }>({ token })(c, next);
  });

const now = () => Math.floor(Date.now() / 1000);
/** Dashboard (session cookie) or scripts (Bearer ADMIN_TOKEN). */
const admin = adminAuth(now);
const LOGIN_MAX_FAILS = 10; // per IP in 15 min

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
  // ---- Login del dashboard (usuario + contraseña → cookie HttpOnly firmada).
  .post('/api/login', async (c) => {
    const input = parseLogin(await c.req.json().catch(() => null));
    if (typeof input === 'string') return c.json({ ok: false as const, error: input }, 400);
    const ip = c.req.header('CF-Connecting-IP') ?? 'local';
    const fails = await c.env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE type = 'login_failed' AND ts > ? AND json_extract(detail_json, '$.ip') = ?")
      .bind(now() - 900, ip)
      .first<{ n: number }>();
    if ((fails?.n ?? 0) >= LOGIN_MAX_FAILS) return c.json({ ok: false as const, error: 'demasiados intentos; espera 15 min' }, 429);
    if (!(await checkCredentials(c.env, input.usuario, input.password))) {
      await c.env.DB.prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'system', 'login_failed', ?)").bind(now(), JSON.stringify({ ip })).run();
      return c.json({ ok: false as const, error: 'usuario o contraseña incorrectos' }, 401);
    }
    await startSession(c, now());
    return c.json({ ok: true as const, usuario: input.usuario });
  })
  .post('/api/logout', (c) => {
    endSession(c);
    return c.json({ ok: true as const });
  })
  .get('/api/session', async (c) => c.json({ ok: true as const, logged_in: await hasSession(c, now()), usuario: c.env.ADMIN_USER ?? null }))
  // ---- Dashboard (solo admin).
  .get('/api/ruido', admin, async (c) => c.json(await getNoiseDashboard(c.env.DB, now())))
  .get('/api/admin/gantt', admin, async (c) => c.json({ ok: true as const, ...(await getGanttView(c.env.DB)) }))
  .get('/api/admin/history', admin, async (c) => c.json({ ok: true as const, ...(await getHistory(c.env.DB)) }))
  .get('/api/admin/events', admin, async (c) => c.json({ ok: true as const, events: await getEventLog(c.env.DB) }))
  .get('/api/admin/config', admin, async (c) => c.json({ ok: true as const, config: await getConfig(c.env.DB) }))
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
  .post('/api/admin/day/advance', admin, async (c) => c.json({ ok: true as const, ...(await advanceDay(c.env.DB, now())) }))
  .post('/api/admin/run/:job', admin, async (c) => {
    const job = c.req.param('job');
    const jobs = { weekly: 'weekly_lookahead', daily: 'daily_plan', trends: 'trend_review' } as const;
    const trigger = Object.hasOwn(jobs, job) ? jobs[job as keyof typeof jobs] : null;
    if (!trigger) return c.json({ ok: false as const, error: 'job: weekly | daily | trends' }, 400);
    agentLater(c.env, c.executionCtx, { trigger });
    return c.json({ ok: true as const, job });
  })
  .post('/api/admin/config', admin, async (c) => {
    const patch = parseConfigPatch(await c.req.json().catch(() => null));
    if (typeof patch === 'string') return c.json({ ok: false as const, error: patch }, 400);
    return c.json({ ok: true as const, config: await patchConfig(c.env.DB, patch, now()) });
  })
  .post('/api/admin/alerts/:id/false', admin, async (c) => {
    const ok = await markFalseAlarm(c.env.DB, Number(c.req.param('id')), now());
    return ok ? c.json({ ok: true as const }) : c.json({ ok: false as const, error: 'not found' }, 404);
  })
  .get('/api/admin/links', admin, async (c) => {
    const base = c.env.APP_URL || new URL(c.req.url).origin;
    return c.json({ ok: true as const, vecinos: await neighborLinks(c.env.DB, base), sensor: `${base.replace(/\/$/, '')}/sensor/cierro-norte` });
  })
  .post('/api/reset', admin, async (c) => {
    const statements = await resetNoise(c.env.DB, now());
    return c.json({ ok: true as const, statements });
  })
  // Demo operator without Gmail (dry run): the approval links of pending proposals.
  .get('/api/admin/proposals', admin, async (c) => {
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
  // ---- Comunidades (QR público vecinos + gestión desde dashboard).
  .get('/api/comunidad/info', async (c) => {
    const info = await getCommunityInfo(c.env.DB);
    return c.json({ ok: true as const, ...info });
  })
  .post('/api/comunidad/quejas', async (c) => {
    const input = parseCommunityComplaint(await c.req.json().catch(() => null));
    if (typeof input === 'string') return c.json({ ok: false as const, error: input }, 400);
    const complaint = await createCommunityComplaint(c.env.DB, input, now());
    return c.json({ ok: true as const, id: complaint.id, folio: complaint.folio, complaint });
  })
  .get('/api/comunidad/quejas', admin, async (c) => {
    const data = await listCommunityComplaints(c.env.DB);
    return c.json({ ok: true as const, ...data });
  })
  .patch('/api/comunidad/quejas/:id', admin, async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ ok: false as const, error: 'id inválido' }, 400);
    const patch = parseComplaintPatch(await c.req.json().catch(() => null));
    if (typeof patch === 'string') return c.json({ ok: false as const, error: patch }, 400);
    const complaint = await updateCommunityComplaint(c.env.DB, id, patch, now());
    if (!complaint) return c.json({ ok: false as const, error: 'not found' }, 404);
    return c.json({ ok: true as const, complaint });
  })
  .post('/api/comunidad/avisos', admin, async (c) => {
    const input = parseCommunityNotice(await c.req.json().catch(() => null));
    if (typeof input === 'string') return c.json({ ok: false as const, error: input }, 400);
    const notice = await createCommunityNotice(c.env.DB, input, now());
    return c.json({ ok: true as const, notice });
  })
  // ---- Equipo de 3 Agentes Antiparálisis (Ruido, Clima UV, Comunidades) + 3 roles + respaldo ESP32.
  .get('/api/antiparalisis/board', admin, async (c) => {
    const board = await getAntiparalisisBoard(c.env.DB, now());
    return c.json({ ok: true as const, ...board });
  })
  .post('/api/antiparalisis/actions/:id/approve', admin, async (c) => {
    const id = Number(c.req.param('id'));
    if (!Number.isInteger(id) || id <= 0) return c.json({ ok: false as const, error: 'id inválido' }, 400);
    const approver = c.env.ADMIN_USER ?? 'Administrador de Obra';
    const res = await approveAntiparalisisAction(c.env.DB, id, approver, now());
    if (res.kind === 'not_found') return c.json({ ok: false as const, error: 'not found' }, 404);
    if (res.kind === 'already_approved') return c.json({ ok: true as const, already: true, action: res.action });
    return c.json({ ok: true as const, action: res.action });
  })
  .post('/api/antiparalisis/simulate/:kind', admin, async (c) => {
    const kind = c.req.param('kind');
    if (!isValidSimKind(kind)) return c.json({ ok: false as const, error: 'kind: noise_spike | climate_uv | air_quality_pm10 | community_complaint' }, 400);
    const res = await simulateHardwareEvent(c.env.DB, kind, now());
    return c.json(res);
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
