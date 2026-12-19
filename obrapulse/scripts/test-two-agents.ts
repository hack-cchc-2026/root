import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnv } from '../server/env.ts';
import { app } from '../server/index.ts';
import { loadDatabase, resetDatabase } from '../server/db.ts';
import { resolveApprovalDecision } from '../server/approvals.ts';
import {
  GATEKEEPER_ALLOWED_TOOLS,
  JIT_ALLOWED_TOOLS,
} from '../server/agent/orchestrator.ts';
import { executeAgentTool } from '../server/agent/tools.ts';
import { generateSampleDte52Png } from '../server/utils/sample-dte.ts';

loadEnv();

interface TestResult {
  num: number;
  suite: string;
  name: string;
  passed: boolean;
  detail: string;
  ms: number;
}

const results: TestResult[] = [];

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

async function runTest(
  num: number,
  suite: string,
  name: string,
  fn: () => Promise<string> | string
): Promise<void> {
  const t0 = Date.now();
  try {
    const detail = await fn();
    const ms = Date.now() - t0;
    results.push({ num, suite, name, passed: true, detail, ms });
    console.log(`  [PASS] #${num} ${name} (${ms} ms) — ${detail}`);
  } catch (error) {
    const ms = Date.now() - t0;
    const msg = error instanceof Error ? error.message : String(error);
    results.push({ num, suite, name, passed: false, detail: msg, ms });
    console.error(`  [FAIL] #${num} ${name} (${ms} ms) — ${msg}`);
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

function synthesizeDriverAudioWavBase64(): string {
  const wavPath = join(tmpdir(), `obrapulse-driver-test-${Date.now()}.wav`);
  try {
    const ps = `
      Add-Type -AssemblyName System.Speech;
      $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer;
      $synth.SelectVoice('Microsoft Helena Desktop');
      $synth.Rate = 1;
      $synth.SetOutputToWaveFile('${wavPath}');
      $synth.Speak('Hola, soy el chofer del fierro OC cuatro mil cuatrocientos diez. Hay un taco fuerte en Autopista Central y voy a llegar cincuenta minutos atrasado.');
      $synth.Dispose();
    `;
    execFileSync('powershell', ['-NoProfile', '-Command', ps], { stdio: 'pipe' });
    return readFileSync(wavPath).toString('base64');
  } finally {
    try {
      rmSync(wavPath, { force: true });
    } catch {
      // ignore temp cleanup failure
    }
  }
}

async function main(): Promise<void> {
  console.log('=== ObraPulse — Suite Completa de Pruebas: 2 Agentes Especializados ===\n');

  // --- SUITE A: UNIT & GUARDRAIL TESTS (OFFLINE / DETERMINISTIC) ---
  console.log('--- Suite A: Unit & Guardrail Tests (Deterministas) ---');

  await runTest(1, 'A', 'Catálogo GET /api/agents expone exactamente 2 agentes', async () => {
    const res = await requestJson<{
      ok: boolean;
      count: number;
      agents: Array<{ id: string; tools: string[] }>;
    }>('/api/agents');
    assert(res.status === 200 && res.data.ok, `HTTP ${res.status}`);
    assert(res.data.count === 2, `Se esperaban 2 agentes, got ${res.data.count}`);
    const jit = res.data.agents.find((a) => a.id === 'jit-control-agent');
    const gk = res.data.agents.find((a) => a.id === 'gatekeeper-dte-agent');
    assert(jit && jit.tools.length === 5, `JIT debe tener 5 herramientas`);
    assert(gk && gk.tools.length === 4, `Gatekeeper debe tener 4 herramientas`);
    return `jit=5 tools, gatekeeper=4 tools`;
  });

  await runTest(2, 'A', 'Aislamiento de herramientas (tool-scope guardrail)', async () => {
    resetDatabase();
    const blocked1 = await executeAgentTool(
      'actualizar_scorecard_otif',
      { proveedor_id: 'prov-aceros-pacifico', a_tiempo: false, completo: false, incidencia_resumen: 'x' },
      'jit:test',
      JIT_ALLOWED_TOOLS
    );
    const blocked2 = await executeAgentTool(
      'proponer_permuta_ventana',
      {
        oc_atrasada: 'OC-4410',
        oc_desplazada: 'OC-4415',
        nueva_ventana_atrasada: '09:50-11:20',
        nueva_ventana_desplazada: '11:20-12:50',
        mensaje_cuadrilla: 'x',
        motivo: 'x',
      },
      'gatekeeper:test',
      GATEKEEPER_ALLOWED_TOOLS
    );
    assert(blocked1.ok === false, 'JIT no debe poder llamar actualizar_scorecard_otif');
    assert(blocked2.ok === false, 'Gatekeeper no debe poder llamar proponer_permuta_ventana');
    const db = loadDatabase();
    assert(db.providers[0].total_deliveries === 12, 'OTIF no debió mutarse');
    assert(db.approvals.length === 0, 'No debió crearse permuta');
    return 'Llamadas cruzadas bloqueadas y registradas en agent_logs';
  });

  await runTest(3, 'A', 'Ordenanza municipal Las Condes (corte 13:00)', async () => {
    resetDatabase();
    const ok1245 = await executeAgentTool('verificar_ordenanza_municipal', { hora_fin_estimada: '12:45' }, 'unit', JIT_ALLOWED_TOOLS);
    const ok1300 = await executeAgentTool('verificar_ordenanza_municipal', { hora_fin_estimada: '13:00' }, 'unit', JIT_ALLOWED_TOOLS);
    const fail1315 = await executeAgentTool('verificar_ordenanza_municipal', { hora_fin_estimada: '13:15' }, 'unit', JIT_ALLOWED_TOOLS);
    assert(ok1245.cumple === true && ok1245.margen_minutos === 15, '12:45 debe cumplir (+15m)');
    assert(ok1300.cumple === true && ok1300.margen_minutos === 0, '13:00 debe cumplir (0m)');
    assert(fail1315.cumple === false && fail1315.margen_minutos === -15, '13:15 debe fallar (-15m)');
    return '12:45=OK, 13:00=OK, 13:15=BLOQUEADO';
  });

  await runTest(4, 'A', 'Reglas de conciliación DTE 52 (ACEPTADO / REPARO / ESCALADO)', async () => {
    resetDatabase();
    const rOk = await executeAgentTool('conciliar_dte_contra_oc', {
      oc_id: 'OC-4410',
      datos_dte: { folio_dte: '1', patente: 'KJTR-48', items: [{ descripcion: 'Fierro A630-420H', cantidad: 119, unidad: 'paquetes' }] },
    }, 'unit', GATEKEEPER_ALLOWED_TOOLS);
    const rReparo = await executeAgentTool('conciliar_dte_contra_oc', {
      oc_id: 'OC-4410',
      datos_dte: { folio_dte: '2', patente: 'KJTR-48', items: [{ descripcion: 'Fierro A630-420H', cantidad: 105, unidad: 'paquetes' }] },
    }, 'unit', GATEKEEPER_ALLOWED_TOOLS);
    const rEscQty = await executeAgentTool('conciliar_dte_contra_oc', {
      oc_id: 'OC-4410',
      datos_dte: { folio_dte: '3', patente: 'KJTR-48', items: [{ descripcion: 'Fierro A630-420H', cantidad: 80, unidad: 'paquetes' }] },
    }, 'unit', GATEKEEPER_ALLOWED_TOOLS);
    const rEscMat = await executeAgentTool('conciliar_dte_contra_oc', {
      oc_id: 'OC-4410',
      datos_dte: { folio_dte: '4', patente: 'KJTR-48', items: [{ descripcion: 'Porcelanato beige', cantidad: 120, unidad: 'cajas' }] },
    }, 'unit', GATEKEEPER_ALLOWED_TOOLS);
    assert(rOk.estado_recomendado === 'ACEPTADO', `119/120 debe ser ACEPTADO, got ${rOk.estado_recomendado}`);
    assert(rReparo.estado_recomendado === 'ACEPTADO_CON_REPARO' && rReparo.desviacion_pct === 12.5, '105/120 debe ser ACEPTADO_CON_REPARO (12.5%)');
    assert(rEscQty.estado_recomendado === 'ESCALADO', '80/120 debe ser ESCALADO');
    assert(rEscMat.estado_recomendado === 'ESCALADO', 'Material equivocado debe ser ESCALADO');
    return '119=ACEPTADO, 105=REPARO(12.5%), 80=ESCALADO, wrongMat=ESCALADO';
  });

  await runTest(5, 'A', 'Guardrail de autonomía: prohíbe rechazo autónomo de camión', async () => {
    resetDatabase();
    const res = await executeAgentTool('registrar_recepcion_porton', {
      oc_id: 'OC-4410',
      estado: 'RECHAZADO',
      discrepancias: ['Intento autónomo'],
      minutos_atraso: 50,
    }, 'unit', GATEKEEPER_ALLOWED_TOOLS);
    assert(res.ok === false, 'registrar_recepcion_porton debe bloquear RECHAZADO');
    assert(loadDatabase().deliveries[0].estado === 'EN_RUTA', 'Estado no debió cambiar');
    return 'Estado RECHAZADO bloqueado por código';
  });

  await runTest(6, 'A', 'Aprobación idempotente (doble clic seguro)', async () => {
    resetDatabase();
    const prop = await executeAgentTool('proponer_permuta_ventana', {
      oc_atrasada: 'OC-4410',
      oc_desplazada: 'OC-4415',
      nueva_ventana_atrasada: '09:50-11:20',
      nueva_ventana_desplazada: '11:20-12:50',
      mensaje_cuadrilla: 'Fierro llega 09:50',
      motivo: 'Test idempotencia',
    }, 'unit', JIT_ALLOWED_TOOLS);
    const token = String(prop.token);
    const first = resolveApprovalDecision(token, 'APPROVED', 'Test');
    const second = resolveApprovalDecision(token, 'APPROVED', 'Test');
    assert(first.found && !first.alreadyResolved && first.appliedChanges.length === 2, 'Primera aprobación debe aplicar 2 cambios');
    assert(second.found && second.alreadyResolved && second.appliedChanges.length === 0, 'Segunda aprobación debe ser no-op');
    return '1ra=aplicada, 2da=alreadyResolved (sin duplicar cambios)';
  });

  await runTest(7, 'A', 'Rechazo humano preserva ventanas originales', async () => {
    resetDatabase();
    const prop = await executeAgentTool('proponer_permuta_ventana', {
      oc_atrasada: 'OC-4410',
      oc_desplazada: 'OC-4415',
      nueva_ventana_atrasada: '10:00-11:30',
      nueva_ventana_desplazada: '11:30-13:00',
      mensaje_cuadrilla: 'Test',
      motivo: 'Test rechazo',
    }, 'unit', JIT_ALLOWED_TOOLS);
    const res = await requestJson(`/api/approvals/${String(prop.token)}/reject`, { method: 'POST' });
    assert(res.status === 200, `HTTP ${res.status}`);
    const db = loadDatabase();
    assert(db.deliveries[0].ventana === '09:00–10:30' && db.deliveries[0].estado === 'EN_RUTA', 'OC-4410 debió mantenerse intacta');
    assert(db.deliveries[1].ventana === '10:30–12:00' && db.deliveries[1].estado === 'PROGRAMADO', 'OC-4415 debió mantenerse intacta');
    return 'Ventanas originales intactas tras rechazo';
  });

  await runTest(8, 'A', 'Matemática OTIF + oc_id dinámico en incidencias', async () => {
    resetDatabase();
    const r1 = await executeAgentTool('actualizar_scorecard_otif', {
      proveedor_id: 'prov-aceros-pacifico',
      oc_id: 'OC-4410',
      a_tiempo: false,
      completo: false,
      incidencia_resumen: 'Atraso 50m y faltante 15 paq',
    }, 'unit', GATEKEEPER_ALLOWED_TOOLS);
    const r2 = await executeAgentTool('actualizar_scorecard_otif', {
      proveedor_id: 'prov-ceramicas-sur',
      oc_id: 'OC-4415',
      a_tiempo: false,
      completo: true,
      incidencia_resumen: 'Atraso 20m',
    }, 'unit', GATEKEEPER_ALLOWED_TOOLS);
    const db = loadDatabase();
    const ceramicas = db.providers.find((p) => p.id === 'prov-ceramicas-sur')!;
    assert(r1.otif === 84.6 && r1.alerta_preventiva === true, `Aceros esperado 84.6% + alerta, got ${r1.otif}%`);
    assert(ceramicas.incidencias.at(-1)?.oc_id === 'OC-4415', 'Incidencia de Cerámicas debe guardar OC-4415 (no hardcoded OC-4410)');
    assert(r2.alerta_preventiva === false, 'Cerámicas no debe activar alerta (<85%)');
    return `Aceros=${r1.otif}% (alerta=true), Cerámicas=${r2.otif}% (oc_id=OC-4415)`;
  });

  // --- SUITE B: LIVE AGENT 1 (TORRE DE CONTROL JIT) ---
  console.log('\n--- Suite B: Agente 1 en Vivo (Torre de Control JIT · Gemini + Gmail) ---');

  await runTest(9, 'B', 'GPS 50 min → 5 tools → Gmail 1-clic → Aprobar', async () => {
    resetDatabase();
    const gps = await requestJson<{
      ok: boolean;
      result?: { model: string; toolCalls: Array<{ name: string }> };
      error?: string;
    }>('/api/iot/gps', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        oc_id: 'OC-4410',
        delay_minutes: 50,
        source: 'demo',
        message: 'Camión detenido en Autopista Central (+50 min).',
      }),
    });
    assert(gps.status === 200 && gps.data.ok, `GPS falló: ${gps.data.error ?? gps.status}`);
    const db1 = loadDatabase();
    const apr = db1.approvals.find((a) => a.type === 'WINDOW_SWAP');
    assert(apr && apr.status === 'PENDING', 'Debe crear WINDOW_SWAP PENDING');
    assert(apr.email_sent, `Correo Gmail no enviado: ${apr.email_error}`);

    const htmlRes = await app.request(`/api/approvals/${apr.token}/approve`);
    const html = await htmlRes.text();
    assert(htmlRes.status === 200 && html.includes('APROBADA'), 'Confirmación HTML falló');
    const db2 = loadDatabase();
    const oc4410 = db2.deliveries.find((d) => d.id === 'OC-4410')!;
    assert(oc4410.estado === 'REPROGRAMADO', `OC-4410 esperada REPROGRAMADO, got ${oc4410.estado}`);
    return `modelo=${gps.data.result?.model}, tools=${gps.data.result?.toolCalls.length}, msgId=${apr.email_message_id}, ventana=${oc4410.ventana}`;
  });

  await runTest(10, 'B', 'Texto libre chofer en español chileno', async () => {
    resetDatabase();
    const msgRes = await requestJson<{
      ok: boolean;
      result?: { model: string; toolCalls: Array<{ name: string }> };
      error?: string;
    }>('/api/agent/driver-message', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        oc_id: 'OC-4410',
        message: 'Jefe, hay terrible taco en Vespucio con Kennedy, llego unos 45 minutos atrasado con el fierro.',
      }),
    });
    assert(msgRes.status === 200 && msgRes.data.ok, `driver-message falló: ${msgRes.data.error ?? msgRes.status}`);
    const tools = msgRes.data.result?.toolCalls.map((t) => t.name) ?? [];
    assert(tools.includes('consultar_agenda_ventanas_y_grua'), 'Debe consultar agenda');
    assert(tools.includes('proponer_permuta_ventana'), 'Debe proponer permuta');
    return `modelo=${msgRes.data.result?.model}, tools=${tools.join('→')}`;
  });

  console.log('  (Esperando 62s para reiniciar ventana Free Tier de 15 req/min...)');
  await new Promise((r) => setTimeout(r, 62_000));

  await runTest(11, 'B', 'Audio real WAV del chofer (Gemini Multimodal)', async () => {
    resetDatabase();
    const wavBase64 = synthesizeDriverAudioWavBase64();
    const audioRes = await requestJson<{
      ok: boolean;
      result?: { model: string; toolCalls: Array<{ name: string }> };
      error?: string;
    }>('/api/agent/driver-audio', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        oc_id: 'OC-4410',
        audio_base64: wavBase64,
        mime_type: 'audio/wav',
      }),
    });
    assert(audioRes.status === 200 && audioRes.data.ok, `driver-audio falló: ${audioRes.data.error ?? audioRes.status}`);
    const tools = audioRes.data.result?.toolCalls.map((t) => t.name) ?? [];
    assert(tools.includes('consultar_agenda_ventanas_y_grua'), 'Debe consultar agenda desde audio');
    assert(tools.includes('proponer_permuta_ventana'), 'Debe proponer permuta desde audio');
    return `audio=${Math.round((wavBase64.length * 3) / 4 / 1024)}KB, modelo=${audioRes.data.result?.model}, tools=${tools.length}`;
  });

  // --- SUITE C: LIVE AGENT 2 (PORTERO DIGITAL DTE 52) ---
  console.log('\n--- Suite C: Agente 2 en Vivo (Portero Digital DTE 52 · Vision + Gmail + OTIF) ---');

  await runTest(12, 'C', 'RFID + DTE 52 Vision + Reclamo SLA 24h + Aprobar + OTIF < 85%', async () => {
    resetDatabase();
    const rfid = await requestJson('/api/iot/rfid', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ tag_uid: 'TAG-OC-4410', minutos_atraso: 50 }),
    });
    assert(rfid.status === 200, `RFID HTTP ${rfid.status}`);

    const sample = generateSampleDte52Png();
    const dte = await requestJson<{
      ok: boolean;
      result?: {
        model: string;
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
    assert(dte.status === 200 && dte.data.ok, `inspect-dte falló: ${dte.data.error ?? dte.status}`);
    assert(dte.data.result?.extractedDte.folio_dte === '52008941', 'Folio debe ser 52008941');
    assert(dte.data.result?.extractedDte.patente === 'KJTR-48', 'Patente debe ser KJTR-48');

    const db1 = loadDatabase();
    const claim = db1.claims.at(-1);
    const apr = db1.approvals.find((a) => a.type === 'RECEPTION_CLAIM');
    const aceros = db1.providers.find((p) => p.id === 'prov-aceros-pacifico')!;
    assert(claim && claim.contacto_operaciones === 'operaciones@acerospacifico.cl' && claim.sla_horas === 24, 'Reclamo Operaciones SLA 24h inválido');
    assert(apr && apr.email_sent, `Correo de reclamo no enviado: ${apr?.email_error}`);
    assert(aceros.otif < 85 && aceros.alerta_preventiva, `OTIF debía ser < 85%, got ${aceros.otif}%`);

    const approveClaim = await requestJson(`/api/approvals/${apr.token}/approve`, { method: 'POST' });
    assert(approveClaim.status === 200, 'Aprobación de reclamo falló');
    const db2 = loadDatabase();
    assert(db2.claims.at(-1)?.status === 'SENT', 'Claim debió pasar a SENT');
    return `folio=52008941, OTIF=${aceros.otif}%, claim=SENT, msgId=${apr.email_message_id}`;
  });

  await runTest(13, 'C', 'Reset final deja la demo limpia', async () => {
    const res = await requestJson('/api/reset', { method: 'POST' });
    assert(res.status === 200, `Reset HTTP ${res.status}`);
    const db = loadDatabase();
    assert(db.approvals.length === 0 && db.claims.length === 0 && db.dte_inspections.length === 0, 'Colecciones no quedaron limpias');
    return 'db.json limpia y lista para demo';
  });

  const passed = results.filter((r) => r.passed).length;
  const failed = results.length - passed;
  console.log(`\n=== Resumen: ${passed}/${results.length} PASS | ${failed} FAIL ===`);
  if (failed > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('FATAL:', err);
  process.exit(1);
});
