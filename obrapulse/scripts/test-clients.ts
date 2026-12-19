import { existsSync } from 'node:fs';
import { loadEnv } from '../server/env.ts';
import { DB_PATH, loadDatabase, resetDatabase } from '../server/db.ts';
import { extractGeminiText, generateGeminiContent } from '../server/clients/gemini.ts';
import { sendApprovalEmail } from '../server/clients/gmail.ts';

loadEnv();

async function testDatabaseSeed(): Promise<void> {
  console.log('\n[1/3] Verificando seed de persistencia JSON (server/db.ts)...');
  const seeded = resetDatabase();
  const loaded = loadDatabase();

  if (!existsSync(DB_PATH)) {
    throw new Error(`No se generó ${DB_PATH}`);
  }

  const requiredCollections = [
    'site',
    'deliveries',
    'providers',
    'approvals',
    'claims',
    'agent_logs',
    'dte_inspections',
  ] as const;

  for (const key of requiredCollections) {
    if (!(key in loaded)) {
      throw new Error(`Falta la colección "${key}" en db.json`);
    }
  }

  if (loaded.deliveries.length !== 3 || loaded.providers.length !== 3) {
    throw new Error(
      `Seed inesperado: deliveries=${loaded.deliveries.length}, providers=${loaded.providers.length}`
    );
  }

  console.log(`  OK — ${DB_PATH}`);
  console.log(
    `  Obra: ${seeded.site.name} (${seeded.site.commune}, ${seeded.site.city}) | Corte municipal: ${seeded.site.municipal_cutoff_time} | Recurso crítico: ${seeded.site.critical_resource}`
  );
  for (const d of loaded.deliveries) {
    console.log(
      `  - ${d.oc_number} | ${d.proveedor} | ${d.ventana} | critica=${d.ruta_critica} | grua=${d.requiere_grua} | ${d.estado}`
    );
  }
  for (const p of loaded.providers) {
    console.log(
      `  - OTIF ${p.name}: on_time=${p.on_time}, in_full=${p.in_full}, otif=${p.otif}, total=${p.total_deliveries}`
    );
  }
}

async function testGeminiClient(): Promise<void> {
  console.log('\n[2/3] Probando Gemini API (server/clients/gemini.ts)...');
  const start = Date.now();
  const { model, response } = await generateGeminiContent({
    contents: [
      {
        role: 'user',
        parts: [{ text: 'Responde únicamente con la palabra exacta: OK' }],
      },
    ],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 256,
    },
  });
  const elapsedMs = Date.now() - start;
  const text = extractGeminiText(response);

  console.log(`  OK (${elapsedMs} ms) — modelo: ${model}`);
  console.log(`  Respuesta: "${text}"`);
  if (!text.toUpperCase().includes('OK')) {
    throw new Error(`Se esperaba "OK" en la respuesta de Gemini, recibido: "${text}"`);
  }
}

async function testGmailClient(): Promise<void> {
  const adminEmail = (process.env.ADMIN_EMAIL ?? '').trim();
  console.log(`\n[3/3] Probando Gmail REST API (server/clients/gmail.ts) -> ${adminEmail}...`);
  const start = Date.now();
  const result = await sendApprovalEmail({
    to: adminEmail,
    token: 'test-phase1-token',
    deliveryId: 'OC-4410',
    subject: '[ObraPulse][Fase 1] Prueba de clientes Gemini + Gmail',
    summary:
      'Correo de verificación de la Fase 1 de ObraPulse: Portero Digital JIT. Los botones de ejemplo apuntan a los endpoints locales de aprobación.',
    details: [
      { label: 'Obra', value: 'Edificio Apoquindo Norte (Las Condes)' },
      { label: 'Despacho de referencia', value: 'OC-4410 — Aceros Pacífico S.A.' },
      { label: 'Recurso crítico', value: 'Grúa Torre #1 (corte municipal 13:00 hrs)' },
      { label: 'Timestamp UTC', value: new Date().toISOString() },
    ],
  });
  const elapsedMs = Date.now() - start;

  if (!result.ok) {
    throw new Error(`Fallo al enviar correo de prueba: ${result.error}`);
  }

  console.log(`  OK (${elapsedMs} ms) — messageId: ${result.messageId}`);
  if (result.threadId) {
    console.log(`  threadId: ${result.threadId}`);
  }
  console.log(`  Destinatario: ${result.to}`);
}

async function main(): Promise<void> {
  console.log('=== ObraPulse — Verificación Fase 1 (db + gemini + gmail) ===');
  await testDatabaseSeed();
  await testGeminiClient();
  await testGmailClient();
  console.log('\nTodos los clientes y el seed de Fase 1 pasaron correctamente.');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nError en test-clients: ${message}`);
  process.exit(1);
});
