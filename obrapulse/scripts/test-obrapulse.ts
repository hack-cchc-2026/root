import { loadEnv } from '../server/env.ts';
import { app } from '../server/index.ts';
import { loadDatabase } from '../server/db.ts';
import { generateSampleDte52Png } from '../server/utils/sample-dte.ts';

loadEnv();

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

async function requestJson<T = Record<string, unknown>>(
  path: string,
  init?: RequestInit
): Promise<{ status: number; data: T }> {
  const res = await app.request(path, init);
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

async function main(): Promise<void> {
  const startedAt = Date.now();
  const deviceToken = (process.env.DEVICE_TOKEN ?? '').trim();

  console.log('=== ObraPulse — Suite E2E Final (test-obrapulse.ts) ===');

  // 1. Reset
  console.log('\n[1/5] POST /api/reset');
  const reset = await requestJson('/api/reset', { method: 'POST' });
  assert(reset.status === 200, `Reset falló: HTTP ${reset.status}`);
  console.log('  OK — DB restaurada a Edificio Apoquindo Norte (3 entregas, 3 proveedores).');

  // 2. GPS 50 min delay
  console.log('\n[2/5] POST /api/iot/gps (atraso 50 min OC-4410)');
  const gpsT0 = Date.now();
  const gps = await requestJson<{
    ok: boolean;
    result?: { model: string; steps: number; toolCalls: Array<{ name: string }> };
    error?: string;
  }>('/api/iot/gps', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(deviceToken ? { 'x-device-token': deviceToken } : {}),
    },
    body: JSON.stringify({
      oc_id: 'OC-4410',
      delay_minutes: 50,
      ...(deviceToken ? {} : { source: 'demo' }),
      message: 'Camión detenido en Autopista Central (+50 min).',
    }),
  });
  assert(gps.status === 200 && gps.data.ok, `GPS falló: ${gps.data.error ?? gps.status}`);
  let db = loadDatabase();
  const swapApr = db.approvals.find((a) => a.type === 'WINDOW_SWAP');
  assert(swapApr, 'No se creó aprobación WINDOW_SWAP');
  assert(swapApr.status === 'PENDING', 'La permuta debe iniciar PENDING');
  console.log(
    `  OK (${Date.now() - gpsT0} ms) — modelo=${gps.data.result?.model} | tools=${gps.data.result?.toolCalls.map((t) => t.name).join(' -> ')}`
  );
  console.log(
    `  Aprobación=${swapApr.id} | email_sent=${swapApr.email_sent} | msgId=${swapApr.email_message_id ?? 'n/a'}`
  );

  // 3. Approve swap (1-click Gmail)
  console.log(`\n[3/5] GET /api/approvals/${swapApr.token}/approve`);
  const aprRes = await app.request(`/api/approvals/${swapApr.token}/approve`);
  const aprHtml = await aprRes.text();
  assert(aprRes.status === 200 && aprHtml.includes('APROBADA'), 'Fallo al aprobar permuta por HTML 1-clic');
  db = loadDatabase();
  const oc4410Swap = db.deliveries.find((d) => d.id === 'OC-4410')!;
  assert(oc4410Swap.estado === 'REPROGRAMADO', `OC-4410 debía estar REPROGRAMADO, quedó ${oc4410Swap.estado}`);
  console.log(`  OK — OC-4410 reprogramada a ventana ${oc4410Swap.ventana}.`);

  // 4. RFID scan
  console.log('\n[4/5] POST /api/iot/rfid (TAG-OC-4410)');
  const rfid = await requestJson('/api/iot/rfid', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(deviceToken ? { 'x-device-token': deviceToken } : {}),
    },
    body: JSON.stringify({
      tag_uid: 'TAG-OC-4410',
      minutos_atraso: 50,
    }),
  });
  assert(rfid.status === 200, `RFID falló: HTTP ${rfid.status}`);
  console.log('  OK — OC-4410 registrada EN_PORTERIA (atraso 50 min).');

  // 5. DTE 52 Vision inspection (105/120 = 12.5% shortage) -> OTIF < 85%
  console.log('\n[5/5] POST /api/agent/inspect-dte (Guía DTE 52 105/120 -> faltante 12,5%)');
  const dteT0 = Date.now();
  const sample = generateSampleDte52Png();
  const dte = await requestJson<{
    ok: boolean;
    result?: {
      model: string;
      steps: number;
      extractedDte: { folio_dte: string; patente: string; items: Array<{ cantidad: number }> };
      toolCalls: Array<{ name: string }>;
    };
    error?: string;
  }>('/api/agent/inspect-dte', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      oc_id: 'OC-4410',
      image_base64: sample.base64,
      mime_type: sample.mimeType,
      minutos_atraso: 50,
    }),
  });
  assert(dte.status === 200 && dte.data.ok, `DTE Vision falló: ${dte.data.error ?? dte.status}`);
  db = loadDatabase();
  const inspection = db.dte_inspections.at(-1);
  const claim = db.claims.at(-1);
  const aceros = db.providers.find((p) => p.id === 'prov-aceros-pacifico')!;
  const oc4410Final = db.deliveries.find((d) => d.id === 'OC-4410')!;

  assert(inspection, 'Falta registro en dte_inspections');
  assert(inspection.desviacion_pct === 12.5, `Desviación esperada 12.5%, obtenida ${inspection.desviacion_pct}%`);
  assert(claim && claim.contacto_operaciones === 'operaciones@acerospacifico.cl', 'Falta ticket directo a Operaciones');
  assert(oc4410Final.estado === 'ACEPTADO_CON_REPARO', `Estado esperado ACEPTADO_CON_REPARO, obtenido ${oc4410Final.estado}`);
  assert(aceros.otif < 85 && aceros.alerta_preventiva, `OTIF debía ser < 85% con alerta preventiva (actual ${aceros.otif}%)`);

  console.log(
    `  OK (${Date.now() - dteT0} ms) — modelo=${dte.data.result?.model} | folio=${inspection.folio_dte} | patente=${inspection.patente_detectada} | desv=${inspection.desviacion_pct}%`
  );
  console.log(`  Ticket Operaciones: ${claim.id} -> ${claim.contacto_operaciones} (SLA ${claim.sla_horas}h)`);
  console.log(
    `  Scorecard Aceros Pacífico: On-Time=${aceros.on_time}% | In-Full=${aceros.in_full}% | OTIF=${aceros.otif}% | alerta_preventiva=${aceros.alerta_preventiva}`
  );
  console.log(`\nE2E COMPLETO OK en ${((Date.now() - startedAt) / 1000).toFixed(1)} s (${db.agent_logs.length} agent_logs).`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nERROR EN E2E: ${message}`);
  process.exit(1);
});
