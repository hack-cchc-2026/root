import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeDriverAudioHybrid,
  extractDte52Hybrid,
  runHybridToolLoop,
} from './router.ts';
import { executeD1Tool, TRIGGER_ALLOWED_TOOLS } from './tools.ts';
import { decideProposal } from '../lib/proposals.ts';
import { listPlateCaptures, normalizePlate, recordPlateCapture } from '../lib/gate-yolo.ts';
import { generateSampleDte52Png, getSampleDte52Data } from '../lib/sample-dte.ts';

type FakeState = {
  windows: Array<{ id: number; site_id: string; resource: 'crane' | 'gate'; start_at: number; end_at: number; status: 'free' | 'booked' }>;
  orders: Array<{ id: string; supplier_id: string; window_id: number; activity_id: string; needs_crane: number; material: string; quantity: number; unit: string }>;
  suppliers: Array<{ id: string; name: string; email: string; on_time: number; late: number; alert_margin_min: number }>;
  crews: Array<{ id: string; name: string; foreman: string; email: string }>;
  activities: Array<{ id: string; crew_id: string; name: string; start_at: number; hh_at_risk_per_hour: number }>;
  proposals: Array<{ id: number; order_id: string; kind: string; plan_json: string; subject: string; body: string; token: string; status: 'pending' | 'approved' | 'rejected'; created_at: number; decided_at: number | null; comment: string | null }>;
  plate_captures: Array<{ id: string; site_id: string; order_id: string | null; plate: string; vehicle_class: string | null; confidence: number; bbox_json: string | null; camera_source: string; photo_data_url: string; annotated_photo_data_url: string | null; captured_at: string }>;
  events: Array<{ type: string; detail: string }>;
  nextProposalId: number;
};

function createFakeState(): FakeState {
  const base = 1_766_100_000;
  return {
    windows: [
      { id: 1, site_id: 'site-1', resource: 'crane', start_at: base + 9 * 3600, end_at: base + 10 * 3600, status: 'booked' },
      { id: 2, site_id: 'site-1', resource: 'crane', start_at: base + 10 * 3600 + 1800, end_at: base + 11 * 3600 + 1800, status: 'booked' },
      { id: 5, site_id: 'site-1', resource: 'crane', start_at: base + 12 * 3600, end_at: base + 13 * 3600, status: 'free' },
      { id: 7, site_id: 'site-1', resource: 'crane', start_at: base + 17 * 3600, end_at: base + 18 * 3600, status: 'free' }, // past 17:00 cutoff
    ],
    orders: [
      { id: 'OC-1001', supplier_id: 'sup-ace', window_id: 1, activity_id: 'act-losa-8', needs_crane: 1, material: 'Fierro A630', quantity: 4.5, unit: 't' },
    ],
    suppliers: [
      { id: 'sup-ace', name: 'Aceros del Sur', email: 'despacho@aceros.example.com', on_time: 6, late: 4, alert_margin_min: 10 },
    ],
    crews: [
      { id: 'crew-a', name: 'Enfierradores A', foreman: 'Juan Pérez', email: 'capataz@obra.example.com' },
    ],
    activities: [
      { id: 'act-losa-8', crew_id: 'crew-a', name: 'Losa piso 8', start_at: base + 10 * 3600, hh_at_risk_per_hour: 8 },
    ],
    proposals: [],
    plate_captures: [],
    events: [],
    nextProposalId: 1,
  };
}

function makeFakeD1(state: FakeState): D1Database {
  const cutoff = 1_766_100_000 + 17 * 3600;

  const execStmt = (sql: string, params: unknown[]) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    const run = async () => {
      if (s.startsWith('INSERT INTO events')) {
        const type = s.includes("'gate:yolo_detected'")
          ? 'gate:yolo_detected'
          : String(params[2] ?? params[1]);
        state.events.push({ type, detail: String(params.at(-1)) });
        return { success: true, meta: { changes: 1, last_row_id: state.events.length } };
      }
      if (s.startsWith('INSERT INTO proposals')) {
        const id = state.nextProposalId++;
        state.proposals.push({
          id,
          order_id: String(params[0]),
          kind: 'reschedule',
          plan_json: String(params[1]),
          subject: String(params[2]),
          body: String(params[3]),
          token: String(params[4]),
          status: 'pending',
          created_at: Number(params[5]),
          decided_at: null,
          comment: null,
        });
        return { success: true, meta: { changes: 1, last_row_id: id } };
      }
      if (s.startsWith("UPDATE proposals SET status = ?, decided_at = ?, comment = ? WHERE id = ? AND status = 'pending'")) {
        const p = state.proposals.find((x) => x.id === params[3] && x.status === 'pending');
        if (!p) return { success: true, meta: { changes: 0 } };
        p.status = params[0] as 'approved' | 'rejected';
        p.decided_at = Number(params[1]);
        p.comment = params[2] as string | null;
        return { success: true, meta: { changes: 1 } };
      }
      if (s.startsWith("UPDATE windows SET status = 'free'")) {
        const w = state.windows.find((x) => x.id === params[0]);
        if (w) w.status = 'free';
        return { success: true, meta: { changes: w ? 1 : 0 } };
      }
      if (s.startsWith("UPDATE windows SET status = 'booked'")) {
        const w = state.windows.find((x) => x.id === params[0]);
        if (w) w.status = 'booked';
        return { success: true, meta: { changes: w ? 1 : 0 } };
      }
      if (s.startsWith('UPDATE orders SET window_id = ?')) {
        const o = state.orders.find((x) => x.id === params[1]);
        if (o) o.window_id = Number(params[0]);
        return { success: true, meta: { changes: o ? 1 : 0 } };
      }
      if (s.startsWith('UPDATE suppliers SET alert_margin_min = MIN(30, alert_margin_min + 5)')) {
        const sup = state.suppliers.find((x) => x.id === params[0]);
        if (sup) sup.alert_margin_min = Math.min(30, sup.alert_margin_min + 5);
        return { success: true, meta: { changes: sup ? 1 : 0 } };
      }
      if (s.startsWith('INSERT INTO plate_captures')) {
        state.plate_captures.push({
          id: String(params[0]),
          site_id: String(params[1]),
          order_id: (params[2] as string | null) ?? null,
          plate: String(params[3]),
          vehicle_class: (params[4] as string | null) ?? null,
          confidence: Number(params[5]),
          bbox_json: (params[6] as string | null) ?? null,
          camera_source: String(params[7]),
          photo_data_url: String(params[8]),
          annotated_photo_data_url: (params[9] as string | null) ?? null,
          captured_at: String(params[10]),
        });
        return { success: true, meta: { changes: 1, last_row_id: state.plate_captures.length } };
      }
      return { success: true, meta: { changes: 0 } };
    };

    const first = async () => {
      if (s.includes('FROM orders o JOIN windows w') && s.includes('unload_cutoff')) {
        const o = state.orders.find((x) => x.id === params[0]);
        if (!o) return null;
        const w = state.windows.find((x) => x.id === o.window_id)!;
        return { id: o.id, needs_crane: o.needs_crane, window_id: o.window_id, supplier_id: o.supplier_id, cur_start: w.start_at, cur_end: w.end_at, cur_resource: w.resource, unload_cutoff: cutoff };
      }
      if (s.includes("FROM proposals WHERE order_id = ? AND status = 'pending'")) {
        return state.proposals.find((p) => p.order_id === params[0] && p.status === 'pending') ?? null;
      }
      if (s.includes("FROM proposals WHERE order_id = ? AND status = 'approved'")) {
        return state.proposals.find((p) => p.order_id === params[0] && p.status === 'approved') ?? null;
      }
      if (s.includes('FROM windows WHERE id = ?')) {
        return state.windows.find((w) => w.id === params[0]) ?? null;
      }
      if (s.includes('FROM orders o JOIN suppliers s ON s.id = o.supplier_id LEFT JOIN windows w')) {
        const o = state.orders.find((x) => x.id === params[1]);
        if (!o) return null;
        const sup = state.suppliers.find((x) => x.id === o.supplier_id)!;
        const w = state.windows.find((x) => x.id === params[0]);
        return { supplier_name: sup.name, supplier_email: sup.email, start_at: w?.start_at ?? null, end_at: w?.end_at ?? null };
      }
      if (s.includes('FROM crews c LEFT JOIN activities a')) {
        const crew = state.crews.find((c) => c.id === params[0]);
        if (!crew) return null;
        const act = state.activities.find((a) => a.crew_id === crew.id);
        const order = act ? state.orders.find((o) => o.activity_id === act.id) : undefined;
        const prop = order ? state.proposals.find((p) => p.order_id === order.id && p.status === 'approved') : undefined;
        if (!prop) return null;
        return { proposal_id: prop.id, crew_name: crew.name, foreman: crew.foreman, email: crew.email };
      }
      if (s.includes('FROM proposals p JOIN orders o ON o.id = p.order_id') && s.includes('WHERE p.token = ?')) {
        const p = state.proposals.find((x) => x.token === params[0]);
        if (!p) return null;
        const o = state.orders.find((x) => x.id === p.order_id)!;
        const sup = state.suppliers.find((x) => x.id === o.supplier_id)!;
        return { ...p, supplier_name: sup.name, material: o.material, quantity: o.quantity, unit: o.unit };
      }
      if (s.startsWith('SELECT supplier_id FROM orders WHERE id = ?')) {
        const o = state.orders.find((x) => x.id === params[0]);
        return o ? { supplier_id: o.supplier_id } : null;
      }
      if (s.startsWith('SELECT id AS truck_id, order_id, vehicle_id, supplier_id FROM trucks WHERE id = ?')) {
        if (params[0] === 'truck-1') {
          return { truck_id: 'truck-1', order_id: 'OC-1001', vehicle_id: 'PROV-ACE-07', supplier_id: 'sup-ace' };
        }
        return null;
      }
      return null;
    };

    const all = async () => {
      if (s.includes('FROM plate_captures')) {
        const ordered = [...state.plate_captures].sort((a, b) => b.captured_at.localeCompare(a.captured_at));
        return { results: ordered.slice(0, Number(params[0] ?? 40)) };
      }
      return { results: [] };
    };
    return { run, first, all, bind: (...next: unknown[]) => execStmt(sql, next) };
  };

  return {
    prepare: (sql: string) => execStmt(sql, []),
    batch: async (stmts: Array<{ run: () => Promise<unknown> }>) => {
      const out = [];
      for (const st of stmts) out.push(await st.run());
      return out;
    },
  } as unknown as D1Database;
}

test('hybrid router prefers Claude for orchestration when ANTHROPIC_API_KEY is present', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.ok(String(url).includes('api.anthropic.com'), `expected Anthropic URL, got ${url}`);
    return new Response(
      JSON.stringify({
        id: 'msg_1',
        role: 'assistant',
        model: 'claude-sonnet-5-5',
        content: [{ type: 'text', text: 'Plan listo con Claude' }],
        stop_reason: 'end_turn',
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };
  try {
    const res = await runHybridToolLoop(
      { ANTHROPIC_API_KEY: 'test-anthropic-key', GEMINI_API_KEY: 'test-gemini-key' },
      { task: 'orchestration', systemPrompt: 's', userPrompt: 'u', tools: [], executeTool: async () => ({}) }
    );
    assert.equal(res.provider, 'claude');
    assert.equal(res.fallbackUsed, false);
    assert.equal(res.text, 'Plan listo con Claude');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('hybrid router falls back to Gemini automatically when ANTHROPIC_API_KEY is missing', async () => {
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url) => {
    assert.ok(String(url).includes('generativelanguage.googleapis.com'), `expected Gemini URL, got ${url}`);
    return new Response(
      JSON.stringify({
        candidates: [{ content: { role: 'model', parts: [{ text: 'Plan con Gemini fallback' }] } }],
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };
  try {
    const res = await runHybridToolLoop(
      { GEMINI_API_KEY: 'test-gemini-key' },
      { task: 'formal_redaction', systemPrompt: 's', userPrompt: 'u', tools: [], executeTool: async () => ({}) }
    );
    assert.equal(res.provider, 'gemini');
    assert.equal(res.fallbackUsed, true);
    assert.equal(res.text, 'Plan con Gemini fallback');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('hybrid router uses Gemini as primary for DTE 52 Vision and native driver audio', async () => {
  const origFetch = globalThis.fetch;
  const calledUrls: string[] = [];
  globalThis.fetch = async (url) => {
    calledUrls.push(String(url));
    const isVision = calledUrls.length === 1;
    const text = isVision
      ? JSON.stringify({ folio_dte: '52008941', patente: 'KJTR-48', chofer_nombre: 'Carlos', chofer_rut: '1-9', rut_transportista: '2-7', fecha_emision: '2026-12-19', items: [{ descripcion: 'Fierro', cantidad: 105, unidad: 'paq' }] })
      : JSON.stringify({ transcript: 'Taco en Autopista', delay_minutes: 45, reason: 'tráfico' });
    return new Response(
      JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text }] } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  };
  try {
    const v = await extractDte52Hybrid(
      { ANTHROPIC_API_KEY: 'test-a', GEMINI_API_KEY: 'test-g' },
      'AAAA',
      'image/png'
    );
    assert.equal(v.provider, 'gemini');
    assert.equal(v.extracted.folio_dte, '52008941');

    const a = await analyzeDriverAudioHybrid(
      { ANTHROPIC_API_KEY: 'test-a', GEMINI_API_KEY: 'test-g' },
      'BBBB',
      'audio/wav'
    );
    assert.equal(a.provider, 'gemini');
    assert.equal(a.delayMinutes, 45);
    assert.equal(calledUrls.length, 2);
    assert.ok(calledUrls.every((u) => u.includes('generativelanguage.googleapis.com')));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('B7 guardrail blocks supplier/foreman notifications until proposal is approved', async () => {
  const state = createFakeState();
  const db = makeFakeD1(state);
  const env = { DB: db };

  // Create pending proposal on valid free window #5 (12:00-13:00).
  const prop = await executeD1Tool(
    env,
    'proponer_plan',
    { order_id: 'OC-1001', new_window_id: 5, summary: 'Mover a 12:00–13:00' },
    TRIGGER_ALLOWED_TOOLS.eta_changed
  );
  assert.equal(prop.ok, true);

  // While pending, BOTH notifications MUST be hard-blocked.
  const b1 = await executeD1Tool(env, 'notificar_proveedor', { order_id: 'OC-1001', new_window_id: 5 }, TRIGGER_ALLOWED_TOOLS.decision);
  const b2 = await executeD1Tool(env, 'notificar_capataz', { crew_id: 'crew-a', change: 'Nuevo horario' }, TRIGGER_ALLOWED_TOOLS.decision);
  assert.equal(b1.ok, false);
  assert.equal(b1.blocked, true);
  assert.equal(b2.ok, false);
  assert.equal(b2.blocked, true);

  // Approve proposal -> idempotency check (second returns already_decided).
  const d1 = await decideProposal(env, String(prop.token), 'approve', 'OK', { triggerAgent: false });
  const d2 = await decideProposal(env, String(prop.token), 'approve', 'Dup', { triggerAgent: false });
  assert.equal(d1.kind, 'decided');
  assert.equal(d2.kind, 'already_decided');
  assert.equal(state.orders[0].window_id, 5);
  assert.equal(state.windows.find((w) => w.id === 1)?.status, 'free');
  assert.equal(state.windows.find((w) => w.id === 5)?.status, 'booked');
});

test('proponer_plan validates window availability, cutoff and prevents duplicates', async () => {
  const state = createFakeState();
  const db = makeFakeD1(state);
  const env = { DB: db };

  const booked = await executeD1Tool(env, 'proponer_plan', { order_id: 'OC-1001', new_window_id: 2, summary: 'bad' });
  assert.equal(booked.ok, false);

  const pastCutoff = await executeD1Tool(env, 'proponer_plan', { order_id: 'OC-1001', new_window_id: 7, summary: 'bad' });
  assert.equal(pastCutoff.ok, false);

  const first = await executeD1Tool(env, 'proponer_plan', { order_id: 'OC-1001', new_window_id: 5, summary: 'valid' });
  const dup = await executeD1Tool(env, 'proponer_plan', { order_id: 'OC-1001', new_window_id: 5, summary: 'dup' });
  assert.equal(first.ok, true);
  assert.equal(dup.already_pending, true);
});

test('B9 rejecting a proposal keeps windows intact and bumps alert_margin_min by +5 (capped at 30)', async () => {
  const state = createFakeState();
  const db = makeFakeD1(state);
  const env = { DB: db };

  const prop = await executeD1Tool(env, 'proponer_plan', { order_id: 'OC-1001', new_window_id: 5, summary: 'move' });
  const res = await decideProposal(env, String(prop.token), 'reject', 'Muy tarde', { triggerAgent: false });
  assert.equal(res.kind, 'decided');
  assert.equal(state.orders[0].window_id, 1);
  assert.equal(state.suppliers[0].alert_margin_min, 15);
});

test('sample DTE 52 pure-TS PNG generator produces valid PNG bytes and SII 144 sample data', async () => {
  const data = getSampleDte52Data();
  assert.equal(data.folio_dte, '52008941');
  assert.equal(data.patente, 'KJTR-48');
  assert.equal(data.items[0].cantidad, 105);
  assert.equal(data.expected_qty, 120);

  const bytes = await generateSampleDte52Png();
  assert.ok(bytes.byteLength > 1000, `expected PNG > 1000 bytes, got ${bytes.byteLength}`);
  assert.deepEqual(
    Array.from(bytes.subarray(0, 8)),
    [137, 80, 78, 71, 13, 10, 26, 10],
    'must start with PNG signature'
  );
});

test('YOLO gate plate capture matches OC-1001, stores photograph in D1, and logs unscheduled visitors', async () => {
  const state = createFakeState();
  const db = makeFakeD1(state);

  assert.equal(normalizePlate('kjtr48'), 'KJTR-48');

  const matched = await recordPlateCapture(db, {
    site_id: 'site-1',
    plate: 'kjtr48',
    vehicle_class: 'truck',
    confidence: 0.94,
    bbox: [10, 20, 300, 240],
    camera_source: 'notebook_webcam',
    photo_data_url: 'data:image/jpeg;base64,AAAA',
    annotated_photo_data_url: 'data:image/jpeg;base64,BBBB',
    detected_at: '2026-12-19T12:00:00.000Z',
  });
  assert.equal(matched.capture.plate, 'KJTR-48');
  assert.equal(matched.capture.order_id, 'OC-1001');
  assert.equal(matched.matched?.truck_id, 'truck-1');

  const visitor = await recordPlateCapture(db, {
    site_id: 'site-1',
    plate: 'ZZXX-99',
    vehicle_class: 'car',
    confidence: 0.81,
    camera_source: 'mobile_camera',
    photo_data_url: 'data:image/jpeg;base64,CCCC',
    detected_at: '2026-12-19T12:01:00.000Z',
  });
  assert.equal(visitor.capture.order_id, null);
  assert.equal(visitor.label, 'Vehículo no programado / visita');

  const list = await listPlateCaptures(db, 10);
  assert.equal(list.length, 2);
  assert.equal(list[0].plate, 'ZZXX-99');
  assert.equal(list[1].plate, 'KJTR-48');
  assert.equal(state.events.filter((e) => e.type === 'gate:yolo_detected').length, 2);
});
