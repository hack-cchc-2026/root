import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assembleDossier, externalBlocked, notifyExternal, parseComplaint, parseConfigPatch, parseNoise } from './noise.ts';
import type { SendMail } from '../mail/send.ts';

test('vecinos y municipio: bloqueados sin propuesta aprobada', () => {
  for (const status of ['pending', 'rejected']) {
    assert.match(externalBlocked({ id: 1, status, kind: 'neighbor_notice' }, 'vecinos')!, new RegExp(status));
    assert.ok(externalBlocked({ id: 1, status, kind: 'neighbor_notice' }, 'municipio'));
  }
  assert.equal(externalBlocked(null, 'vecinos'), 'proposal not found');
});

test('aprobada: el aviso va a vecinos y municipio; la respuesta solo al vecino; la reclasificación a nadie', () => {
  assert.equal(externalBlocked({ id: 1, status: 'approved', kind: 'neighbor_notice' }, 'vecinos'), null);
  assert.equal(externalBlocked({ id: 1, status: 'approved', kind: 'neighbor_notice' }, 'municipio'), null);
  assert.equal(externalBlocked({ id: 2, status: 'approved', kind: 'complaint_reply' }, 'vecinos'), null);
  assert.ok(externalBlocked({ id: 2, status: 'approved', kind: 'complaint_reply' }, 'municipio'));
  assert.ok(externalBlocked({ id: 3, status: 'approved', kind: 'reclassify' }, 'vecinos'));
});

test('notifyExternal con propuesta pendiente no envía nada y deja el bloqueo en la bitácora', async () => {
  const writes: unknown[][] = [];
  const row = { id: 7, token: 't', kind: 'neighbor_notice', plan_json: '{"notice_id":1,"texto":"x"}', status: 'pending', created_at: 0, decided_at: null, comment: null };
  const db = {
    prepare: (sql: string) => ({ bind: (...args: unknown[]) => ({ first: async () => row, run: async () => (writes.push([sql, ...args]), { meta: { changes: 1 } }) }) }),
  } as unknown as D1Database;
  const sent: unknown[] = [];
  const send: SendMail = async (m) => (sent.push(m), { messageId: 'x' });
  const r = await notifyExternal(db, send, () => 'vecinos@example.com', { proposal_id: 7, target: 'vecinos' }, 'https://x', 0);
  assert.equal(r.ok, false);
  assert.equal(sent.length, 0);
  assert.equal(writes[0][3], 'notification_blocked');
});

test('expediente: medición alrededor del reclamo, faena, aviso a tiempo, alertas y medidas', () => {
  const t = Date.UTC(2026, 11, 20, 19, 50) / 1000; // 16:50 en Chile
  const m0 = Math.floor(t / 60);
  const d = assembleDossier({
    complaint: { ts_reportado: t, texto: 'Ruido fuerte', receptor: 'Comunidad Edificio Los Aromos 1180' },
    minutes: [55, 72, 74, 58].map((leq, i) => ({ minute: m0 - 2 + i, leq, lmax: leq + 5, n: 6 })),
    limite: 60,
    faena: { nombre: 'Excavación y hormigonado pilas de socalzado', nivel: 'alto', db_esperado: 88 },
    notice: { estado: 'enviado', enviado_at: Date.parse('2027-03-04T12:00:00Z') / 1000, fecha_envio_limite: '2027-03-04' },
    alerts: [{ ts_inicio: t - 60, ts_fin: t + 60, leq_max: 74, escalado: 0, capataz: 'capataz_tierras' }],
    measures: [{ ts: t + 30, a: 'Luis Morales', mensaje: 'Instalar biombo acústico' }],
  });
  assert.equal(d.reclamo.hora, '16:50');
  assert.equal(d.medicion.ventana, '16:20–17:20');
  assert.equal(d.medicion.leq_max_db, 74);
  assert.equal(d.medicion.minutos_sobre_limite, 2);
  assert.equal(d.aviso_previo?.a_tiempo, true);
  assert.equal(d.aviso_previo?.enviado, 'jue 4-mar');
  assert.equal(d.alertas.length, 1);
  assert.equal(d.medidas_registradas[0].a, 'Luis Morales');
});

test('expediente sin mediciones lo dice en vez de inventar', () => {
  const d = assembleDossier({ complaint: { ts_reportado: 0, texto: null, receptor: 'x' }, minutes: [], limite: 60, faena: null, notice: null, alerts: [], measures: [] });
  assert.equal(d.medicion.sin_datos, true);
  assert.equal(d.medicion.leq_max_db, null);
});

test('validación de entradas no confiables', () => {
  const now = 1_800_000_000;
  assert.deepEqual(parseNoise({ sensor_id: 'cierro-norte', leq_10s: 65.2 }, now), { sensor_id: 'cierro-norte', ts: now, leq_10s: 65.2, lmax: null });
  for (const bad of [null, { sensor_id: 'x y', leq_10s: 60 }, { sensor_id: 'a', leq_10s: 200 }, { sensor_id: 'a', leq_10s: 60, ts: now - 7200 }])
    assert.equal(typeof parseNoise(bad, now), 'string', JSON.stringify(bad));
  assert.deepEqual(parseComplaint({ texto: ' muy fuerte ' }), { texto: 'muy fuerte', minutos_atras: 0 });
  assert.equal(typeof parseComplaint({ minutos_atras: -1 }), 'string');
  assert.deepEqual(parseConfigPatch({ threshold_db: 65, calibration_offset: -3 }), { threshold_db: 65, calibration_offset: -3 });
  assert.equal(typeof parseConfigPatch({ threshold_db: 500 }), 'string');
});
