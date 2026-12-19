import {
  createInlineDataPart,
  extractGeminiText,
  generateGeminiContent,
  runGeminiAgentLoop,
} from '../clients/gemini.ts';
import { appendAgentLog, findDeliveryById, loadDatabase } from '../db.ts';
import type { AgentRunResult } from './jit-control-agent.ts';
import { GATEKEEPER_TOOL_DECLARATIONS, executeAgentTool } from './tools.ts';

export const GATEKEEPER_ALLOWED_TOOLS: ReadonlySet<string> = new Set(
  GATEKEEPER_TOOL_DECLARATIONS.map((t) => t.name)
);

export const GATEKEEPER_DTE_AGENT_INFO = {
  id: 'gatekeeper-dte-agent',
  name: 'Portero Digital DTE 52',
  momento: 'En portón (al llegar el camión)',
  description:
    'Lee Guías de Despacho Electrónicas DTE 52 (Res. Ex. SII Nº 144) con Gemini Vision, concilia contra la OC, abre tickets directos a Operaciones (SLA 24h) y actualiza el Scorecard OTIF.',
  triggers: ['rfid', 'dte_52_photo'],
  tools: GATEKEEPER_TOOL_DECLARATIONS.map((t) => t.name),
  humanBoundary:
    'Nunca rechaza un camión de forma autónoma ni despacha reclamos vinculantes sin aprobación humana.',
} as const;

export interface ExtractedDte52 {
  folio_dte: string;
  patente: string;
  chofer_nombre: string;
  chofer_rut: string;
  rut_transportista: string;
  fecha_emision: string;
  items: Array<{
    descripcion: string;
    cantidad: number;
    unidad: string;
  }>;
}

export interface GatekeeperInput {
  ocId: string;
  imageBase64: string;
  mimeType: 'image/png' | 'image/jpeg';
  minutosAtraso?: number;
}

export interface GatekeeperRunResult extends AgentRunResult {
  extractedDte: ExtractedDte52;
}

export const GATEKEEPER_SYSTEM_PROMPT = `Eres el Agente 2 de ObraPulse: "Portero Digital DTE 52" (Resolución Exenta SII Nº 144) de la obra "Edificio Apoquindo Norte" (Las Condes, Santiago).

REGLAS DE OPERACIÓN ESTRICTAS:
1. SIEMPRE invoca \`conciliar_dte_contra_oc\` pasando los datos extraídos del DTE 52 contra la OC correspondiente.
2. Luego invoca \`registrar_recepcion_porton\` usando exactamente el estado recomendado:
   - ACEPTADO (desviación <= 2%)
   - ACEPTADO_CON_REPARO (desviación > 2% y <= 20%)
   - ESCALADO (desviación > 20% o material equivocado)
   JAMÁS rechaces un camión de forma autónoma.
3. Si hay faltante, discrepancia o estado distinto de ACEPTADO, aplica la Regla CChC–Gemines: invoca \`crear_reclamo_operaciones_y_reposicion\` directo al correo de Operaciones/Post-venta del proveedor (SLA 24 horas) sin pasar por el vendedor comercial.
4. SIEMPRE invoca \`actualizar_scorecard_otif\` pasando el \`oc_id\` exacto para recalcular On-Time, In-Full y OTIF del proveedor:
   - \`a_tiempo = (minutos_atraso <= 15)\`
   - \`completo = (desviacion_pct <= 2)\`
5. Entrega un resumen ejecutivo final en español con folio DTE, patente, faltante detectado, estado en portón, ticket a Operaciones y nuevo OTIF (indicando si se activó alerta preventiva < 85%).`;

function stripJsonFence(text: string): string {
  const trimmed = text.trim();
  if (trimmed.startsWith('```')) {
    return trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/, '')
      .trim();
  }
  return trimmed;
}

export async function extractDte52WithVision(
  imageBase64: string,
  mimeType: 'image/png' | 'image/jpeg'
): Promise<{ model: string; extracted: ExtractedDte52 }> {
  const { model, response } = await generateGeminiContent({
    systemInstruction: {
      parts: [
        {
          text: 'Eres un extractor OCR especializado en Guías de Despacho Electrónicas chilenas (DTE 52, Resolución Exenta SII Nº 144). Responde exclusivamente un objeto JSON válido sin bloques markdown.',
        },
      ],
    },
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: `Extrae exactamente este JSON desde la imagen del DTE 52:
{
  "folio_dte": "string",
  "patente": "string",
  "chofer_nombre": "string",
  "chofer_rut": "string",
  "rut_transportista": "string",
  "fecha_emision": "YYYY-MM-DD",
  "items": [{ "descripcion": "string", "cantidad": number, "unidad": "string" }]
}`,
          },
          createInlineDataPart(mimeType, imageBase64),
        ],
      },
    ],
    generationConfig: {
      temperature: 0,
      maxOutputTokens: 1024,
      responseMimeType: 'application/json',
    },
  });

  const rawText = extractGeminiText(response);
  const parsed = JSON.parse(stripJsonFence(rawText)) as ExtractedDte52;

  appendAgentLog({
    level: 'INFO',
    source: 'gatekeeper:vision',
    action: 'dte_52_extracted',
    message: `DTE 52 extraído con Gemini Vision (${model}): folio=${parsed.folio_dte}, patente=${parsed.patente}`,
    metadata: {
      agent_id: GATEKEEPER_DTE_AGENT_INFO.id,
      model,
      extracted: parsed,
    },
  });

  return { model, extracted: parsed };
}

export async function runGatekeeperDteAgent(
  input: GatekeeperInput
): Promise<GatekeeperRunResult> {
  const db = loadDatabase();
  const delivery = findDeliveryById(db, input.ocId);
  const minutosAtraso =
    typeof input.minutosAtraso === 'number' && Number.isFinite(input.minutosAtraso)
      ? input.minutosAtraso
      : (delivery?.minutos_atraso ?? 0);

  appendAgentLog({
    level: 'INFO',
    source: 'gatekeeper:dte52',
    action: 'agent_started',
    message: `Iniciando inspección Portero Digital DTE 52 para ${input.ocId} (atraso: ${minutosAtraso} min)`,
    metadata: {
      agent_id: GATEKEEPER_DTE_AGENT_INFO.id,
      ocId: input.ocId,
      mimeType: input.mimeType,
      minutosAtraso,
    },
  });

  const { extracted } = await extractDte52WithVision(input.imageBase64, input.mimeType);

  const prompt = `Inspección de llegada en portón para la orden ${input.ocId}.
Minutos de atraso registrados en portón (RFID): ${minutosAtraso}.
Proveedor esperado: ${delivery?.proveedor ?? 'desconocido'}.
Contacto directo Operaciones/Post-venta: ${delivery?.contacto_operaciones ?? 'desconocido'}.
Datos extraídos desde la foto del DTE 52 (Res. Ex. SII Nº 144):
${JSON.stringify(extracted, null, 2)}

Ejecuta en orden:
1. \`conciliar_dte_contra_oc\`
2. \`registrar_recepcion_porton\` (usando minutos_atraso=${minutosAtraso})
3. Si existe faltante o discrepancia (estado != ACEPTADO), \`crear_reclamo_operaciones_y_reposicion\` con sla_horas=24 al contacto directo de Operaciones
4. \`actualizar_scorecard_otif\` pasando oc_id="${input.ocId}" (a_tiempo=${minutosAtraso <= 15}, completo solo si desviación <= 2%)
Entrega un resumen ejecutivo breve en español.`;

  const loopResult = await runGeminiAgentLoop({
    systemPrompt: GATEKEEPER_SYSTEM_PROMPT,
    initialContents: [{ role: 'user', parts: [{ text: prompt }] }],
    tools: GATEKEEPER_TOOL_DECLARATIONS,
    executeTool: (name, args) =>
      executeAgentTool(name, args, 'gatekeeper:dte52', GATEKEEPER_ALLOWED_TOOLS),
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 2048,
    },
    maxSteps: 10,
  });

  appendAgentLog({
    level: 'INFO',
    source: 'gatekeeper:dte52',
    action: 'agent_completed',
    message: loopResult.text || 'Inspección DTE 52 completada.',
    metadata: {
      agent_id: GATEKEEPER_DTE_AGENT_INFO.id,
      model: loopResult.model,
      steps: loopResult.steps,
      tools_invoked: loopResult.toolCalls.map((t) => t.name),
    },
  });

  return {
    summary: loopResult.text,
    model: loopResult.model,
    steps: loopResult.steps,
    toolCalls: loopResult.toolCalls,
    extractedDte: extracted,
  };
}
