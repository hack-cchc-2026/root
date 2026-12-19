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

async function callJson<T = Record<string, unknown>>(
  path: string,
  init?: RequestInit
): Promise<{ status: number; data: T }> {
  const res = await app.request(path, init);
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

async function main(): Promise<void> {
  console.log('=== ObraPulse — Verificación End-to-End Fase 2 (Agente + Vision + Gmail + OTIF) ===');

  // 1. Reset DB
  console.log('\n[1/4] Restaurando base de datos inicial (POST /api/reset)...');
  const reset = await callJson('/api/reset', { method: 'POST' });
  assert(reset.status === 200, `POST /api/reset returned ${reset.status}`);
  let db = loadDatabase();
  assert(db.deliveries.length === 3, 'Se esperan 3 despachos iniciales');
  assert(db.approvals.length === 0, 'approvals debe partir vacío');
  console.log('  OK — DB limpia con 3 despachos y 3 proveedores OTIF.');

  // 2. GPS delay 50 min on OC-4410 -> JIT Agent + Approval + Gmail
  console.log('\n[2/4] Simulando atraso GPS de 50 min en OC-4410 (POST /api/iot/gps)...');
  const gpsStart = Date.now();
  const gpsRes = await callJson<{
    ok: boolean;
    result?: { summary: string; model: string; steps: number; toolCalls: Array<{ name: string; args: Record<string, unknown>; result: Record<string, unknown> }> };
    error?: string;
  }>('/api/iot/gps', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      oc_id: 'OC-4410',
      delay_minutes: 50,
      source: 'demo',
      message: 'Camión detenido por congestión en Autopista Central; ETA actualizado +50 min.',
    }),
  });
  const gpsMs = Date.now() - gpsStart;
  assert(gpsRes.status === 200 && gpsRes.data.ok, `GPS failed: ${gpsRes.data.error ?? gpsRes.status}`);

  const jitTools = gpsRes.data.result?.toolCalls.map((t) => t.name) ?? [];
  console.log(`  OK (${gpsMs} ms) — modelo: ${gpsRes.data.result?.model}, steps: ${gpsRes.data.result?.steps}`);
  console.log(`  Herramientas invocadas: ${jitTools.join(' -> ')}`);
  console.log(`  Resumen agente: ${gpsRes.data.result?.summary}`);

  db = loadDatabase();
  const swapApproval = db.approvals.find((a) => a.type === 'WINDOW_SWAP');
  assert(swapApproval, 'El agente debía crear una aprobación WINDOW_SWAP en db.approvals');
  assert(swapApproval.status === 'PENDING', 'La permuta debe quedar PENDING hasta aprobación humana');
  assert(swapApproval.email_sent, `Se esperaba correo Gmail enviado (error: ${swapApproval.email_error})`);
  console.log(
    `  Aprobación creada: ${swapApproval.id} (token=${swapApproval.token}) | email_sent=${swapApproval.email_sent} | msgId=${swapApproval.email_message_id}`
  );

  // 3. Approve swap via GET /api/approvals/:token/approve (1-click Gmail)
  console.log(`\n[3/4] Aprobando permuta vía 1-clic Gmail (GET /api/approvals/${swapApproval.token}/approve)...`);
  const approveRes = await app.request(`/api/approvals/${swapApproval.token}/approve`);
  const approveHtml = await approveRes.text();
  assert(approveRes.status === 200, `GET approve returned ${approveRes.status}`);
  assert(approveHtml.includes('APROBADA'), 'La página HTML debe confirmar aprobación');

  db = loadDatabase();
  const oc4410AfterSwap = db.deliveries.find((d) => d.id === 'OC-4410')!;
  const swappedTarget = db.deliveries.find(
    (d) => d.id === String(swapApproval.payload.oc_desplazada)
  );
  console.log(`  OK — HTML de confirmación generado (${approveHtml.length} bytes).`);
  console.log(`  OC-4410 nueva ventana: ${oc4410AfterSwap.ventana} (estado=${oc4410AfterSwap.estado})`);
  if (swappedTarget) {
    console.log(`  ${swappedTarget.oc_number} nueva ventana: ${swappedTarget.ventana} (estado=${swappedTarget.estado})`);
  }
  assert(oc4410AfterSwap.estado === 'REPROGRAMADO', 'OC-4410 debe quedar REPROGRAMADO tras aprobar');

  // 4. RFID arrival + DTE 52 Vision inspection (105/120 shortage) + OTIF drop < 85%
  console.log('\n[4/4] Simulando llegada RFID TAG-OC-4410 + Inspección DTE 52 (Gemini Vision)...');
  const rfidRes = await callJson('/api/iot/rfid', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      tag_uid: 'TAG-OC-4410',
      minutos_atraso: 50,
    }),
  });
  assert(rfidRes.status === 200, `RFID failed: ${rfidRes.status}`);
  console.log('  RFID OK — OC-4410 marcada EN_PORTERIA (atraso=50 min).');

  const samplePng = generateSampleDte52Png();
  console.log(`  PNG DTE 52 generado en memoria (${Math.round((samplePng.base64.length * 3) / 4 / 1024)} KB).`);

  const dteStart = Date.now();
  const dteRes = await callJson<{
    ok: boolean;
    result?: {
      summary: string;
      model: string;
      steps: number;
      extractedDte: Record<string, unknown>;
      toolCalls: Array<{ name: string; result: Record<string, unknown> }>;
    };
    error?: string;
  }>('/api/agent/inspect-dte', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      oc_id: 'OC-4410',
      image_base64: samplePng.base64,
      mime_type: samplePng.mimeType,
      minutos_atraso: 50,
    }),
  });
  const dteMs = Date.now() - dteStart;
  assert(dteRes.status === 200 && dteRes.data.ok, `inspect-dte failed: ${dteRes.data.error ?? dteRes.status}`);

  const dteTools = dteRes.data.result?.toolCalls.map((t) => t.name) ?? [];
  console.log(`  OK (${dteMs} ms) — modelo: ${dteRes.data.result?.model}, steps: ${dteRes.data.result?.steps}`);
  console.log(`  DTE extraído por Vision: ${JSON.stringify(dteRes.data.result?.extractedDte)}`);
  console.log(`  Herramientas invocadas: ${dteTools.join(' -> ')}`);
  console.log(`  Resumen Portero: ${dteRes.data.result?.summary}`);

  db = loadDatabase();
  const aceros = db.providers.find((p) => p.id === 'prov-aceros-pacifico')!;
  const latestInspection = db.dte_inspections.at(-1);
  const latestClaim = db.claims.at(-1);
  const oc4410Final = db.deliveries.find((d) => d.id === 'OC-4410')!;

  assert(latestInspection, 'Debe existir una inspección en dte_inspections');
  assert(latestClaim, 'Debe existir un reclamo a Operaciones en claims');
  assert(
    oc4410Final.estado === 'ACEPTADO_CON_REPARO',
    `OC-4410 debía quedar ACEPTADO_CON_REPARO, quedó ${oc4410Final.estado}`
  );
  assert(
    aceros.otif < 85 && aceros.alerta_preventiva,
    `Aceros Pacífico debía bajar de 85% OTIF con alerta_preventiva=true (actual: ${aceros.otif}%, alerta=${aceros.alerta_preventiva})`
  );

  console.log('\n=== Estado final verificado en db.json ===');
  console.log(`  OC-4410 estado: ${oc4410Final.estado} | ventana: ${oc4410Final.ventana} | discrepancias: ${JSON.stringify(oc4410Final.discrepancias)}`);
  console.log(`  DTE inspección: folio=${latestInspection.folio_dte} | desviacion=${latestInspection.desviacion_pct}% | estado=${latestInspection.estado_recepcion}`);
  console.log(`  Claim Operaciones: ${latestClaim.id} -> ${latestClaim.contacto_operaciones} (SLA ${latestClaim.sla_horas}h, status=${latestClaim.status})`);
  console.log(`  Scorecard Aceros Pacífico: on_time=${aceros.on_time}% | in_full=${aceros.in_full}% | otif=${aceros.otif}% | total=${aceros.total_deliveries} | alerta_preventiva=${aceros.alerta_preventiva}`);
  console.log(`  Total agent_logs registrados: ${db.agent_logs.length}`);
  console.log('\nFlujo completo de Fase 2 verificado EXITOSAMENTE.');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nError en test-agent-flow: ${message}`);
  process.exit(1);
});
