import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DEFAULT_CLAUDE_MODEL,
  createClaudeMessage,
  extractTextContent,
} from '../agent/claude.ts';
import { sendGmailMessage } from '../agent/gmail.ts';

function loadDotEnvIfPresent(): void {
  const envPath = resolve(process.cwd(), '.env');
  if (!existsSync(envPath)) {
    return;
  }

  const content = readFileSync(envPath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined || process.env[key] === '') {
      process.env[key] = value;
    }
  }
}

function getMissingEnvVars(names: string[]): string[] {
  return names.filter((name) => !process.env[name] || !process.env[name]!.trim());
}

function stripJsonCodeFence(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

async function testClaudeApi(): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY!;
  const model = process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_CLAUDE_MODEL;

  console.log(`\n[1/2] Probando Claude API (${model})...`);
  const start = Date.now();

  const response = await createClaudeMessage(
    { apiKey, model },
    {
      system:
        'Eres el agente de abastecimiento StockSense para una bodega de obra en Chile. Responde únicamente con un objeto JSON válido, sin bloques de código ni texto adicional.',
      max_tokens: 180,
      temperature: 0,
      messages: [
        {
          role: 'user',
          content:
            'Responde exactamente con este esquema JSON: {"status":"ok","system":"StockSense","summary":"<frase breve en español confirmando que estás operativo>"}',
        },
      ],
    }
  );

  const latencyMs = Date.now() - start;
  const rawText = extractTextContent(response);
  const parsed = JSON.parse(stripJsonCodeFence(rawText)) as {
    status?: string;
    system?: string;
    summary?: string;
  };

  if (parsed.status !== 'ok') {
    throw new Error(`Respuesta JSON inesperada de Claude: ${rawText}`);
  }

  console.log(`  OK (${latencyMs} ms)`);
  console.log(`  Modelo efectivo: ${response.model}`);
  console.log(`  stop_reason: ${response.stop_reason}`);
  console.log(
    `  Tokens: input=${response.usage.input_tokens}, output=${response.usage.output_tokens}`
  );
  console.log(`  JSON recibido: ${JSON.stringify(parsed)}`);
}

async function testGmailApi(): Promise<void> {
  const clientId = process.env.GMAIL_CLIENT_ID!;
  const clientSecret = process.env.GMAIL_CLIENT_SECRET!;
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN!;
  const from = process.env.GMAIL_FROM!;
  const to = process.env.ADMIN_EMAIL!;
  const timestamp = new Date().toISOString();

  console.log(`\n[2/2] Probando Gmail REST API (${from} -> ${to})...`);
  const start = Date.now();

  const result = await sendGmailMessage(
    { clientId, clientSecret, refreshToken, from },
    {
      to,
      subject: '[StockSense][Prueba A1] Verificación de alertas de bodega',
      textBody: [
        'Hola Administrador de Obra,',
        '',
        'Este es un correo de prueba de la tarea A1 de StockSense.',
        'La integración con Gmail REST API (OAuth2 + fetch nativo) está operativa.',
        '',
        `Timestamp UTC: ${timestamp}`,
        '',
        '— StockSense (Equipo Root, Hack CChC 2026)',
      ].join('\n'),
      htmlBody: [
        '<div style="font-family: Arial, sans-serif; line-height: 1.5; color: #1f2937;">',
        '<h2 style="margin: 0 0 8px; color: #0f766e;">StockSense — Prueba A1 exitosa</h2>',
        '<p>Hola Administrador de Obra,</p>',
        '<p>La integración con <strong>Gmail REST API (OAuth2 + fetch nativo)</strong> está operativa y lista para enviar alertas de reposición con enlaces de aprobación en 1 clic.</p>',
        `<p style="font-size: 12px; color: #6b7280;">Timestamp UTC: ${timestamp}</p>`,
        '<hr style="border: 0; border-top: 1px solid #e5e7eb; margin: 16px 0;" />',
        '<p style="font-size: 12px; color: #6b7280;">StockSense · Equipo Root · Hack CChC 2026 (Track: Agentes para la obra)</p>',
        '</div>',
      ].join('\n'),
    }
  );

  const latencyMs = Date.now() - start;
  console.log(`  OK (${latencyMs} ms)`);
  console.log(`  messageId: ${result.messageId}`);
  if (result.threadId) {
    console.log(`  threadId: ${result.threadId}`);
  }
  console.log(`  Destinatario: ${to}`);
}

async function main(): Promise<void> {
  loadDotEnvIfPresent();

  const args = new Set(process.argv.slice(2));
  const claudeOnly = args.has('--claude-only');
  const gmailOnly = args.has('--gmail-only');

  if (claudeOnly && gmailOnly) {
    console.error('Error: no uses --claude-only y --gmail-only al mismo tiempo.');
    process.exit(1);
  }

  const runClaude = !gmailOnly;
  const runGmail = !claudeOnly;

  const required: string[] = [];
  if (runClaude) {
    required.push('ANTHROPIC_API_KEY');
  }
  if (runGmail) {
    required.push(
      'GMAIL_CLIENT_ID',
      'GMAIL_CLIENT_SECRET',
      'GMAIL_REFRESH_TOKEN',
      'GMAIL_FROM',
      'ADMIN_EMAIL'
    );
  }

  const missing = getMissingEnvVars(required);
  if (missing.length > 0) {
    console.error('Faltan variables de entorno requeridas para ejecutar la prueba A1:');
    for (const name of missing) {
      console.error(`  - ${name}`);
    }
    console.error('\nPasos para completarlas:');
    console.error('  1. Copy-Item .env.example .env');
    console.error('  2. Completa los valores en .env (archivo ignorado por Git)');
    console.error('  3. Ejecuta: node scripts/test-a1.ts');
    process.exit(1);
  }

  if (runClaude) {
    await testClaudeApi();
  }
  if (runGmail) {
    await testGmailApi();
  }

  console.log('\nPrueba A1 completada correctamente.');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`\nError en prueba A1: ${message}`);
  process.exit(1);
});
