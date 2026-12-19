import {
  createInlineDataPart,
  extractGeminiText,
  generateGeminiContent,
  runGeminiAgentLoop,
  type GeminiContent,
  type GeminiInlineMimeType,
  type GeminiToolCallRecord,
} from '../clients/gemini.ts';
import { appendAgentLog, findDeliveryById, loadDatabase, saveDatabase } from '../db.ts';
import {
  GATEKEEPER_TOOL_DECLARATIONS,
  JIT_TOOL_DECLARATIONS,
  executeAgentTool,
} from './tools.ts';

export interface JitAgentInput {
  trigger: 'gps' | 'driver_message' | 'driver_audio';
  ocId?: string;
  delayMinutes?: number;
  message?: string;
  audioBase64?: string;
  audioMimeType?: GeminiInlineMimeType;
  metadata?: Record<string, unknown>;
}

export interface AgentRunResult {
  summary: string;
  model: string;
  steps: number;
  toolCalls: GeminiToolCallRecord[];
}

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

const JIT_SYSTEM_PROMPT = `Eres ObraPulse, el agente autónomo de Torre de Control JIT para la obra "Edificio Apoquindo Norte" (Las Condes, Santiago).
Corte municipal obligatorio de descargas: 13:00 hrs. Recurso crítico compartido: Grúa Torre #1.

REGLAS DE OPERACIÓN ESTRICTAS:
1. SIEMPRE llama primero a \`consultar_agenda_ventanas_y_grua\`.
2. Evalúa la criticidad de la entrega atrasada con \`evaluar_impacto_ruta_critica\`.
3. Calcula la nueva hora de término estimada y valídala con \`verificar_ordenanza_municipal\`.
4. Propón una permuta de ventanas que proteja la ruta crítica y cumpla el corte municipal 13:00 usando \`proponer_permuta_ventana\`.
5. NUNCA cambies las ventanas directamente sin aprobación humana: SIEMPRE llama a \`solicitar_aprobacion_humana_gmail\` con el \`approval_id\` devuelto por \`proponer_permuta_ventana\`.
6. Responde al final en español claro, conciso y ejecutivo para el Administrador de Obra.`;

const GATEKEEPER_SYSTEM_PROMPT = `Eres ObraPulse, el agente Portero Digital DTE 52 (Resolución Exenta SII Nº 144) de la obra "Edificio Apoquindo Norte" (Las Condes, Santiago).

REGLAS DE OPERACIÓN ESTRICTAS:
1. SIEMPRE invoca \`conciliar_dte_contra_oc\` pasando los datos extraídos del DTE 52 contra la OC correspondiente.
2. Luego invoca \`registrar_recepcion_porton\` usando exactamente el estado recomendado:
   - ACEPTADO (desviación <= 2%)
   - ACEPTADO_CON_REPARO (desviación > 2% y <= 20%)
   - ESCALADO (desviación > 20% o material equivocado)
   JAMÁS rechaces un camión de forma autónoma.
3. Si hay faltante, discrepancia o estado distinto de ACEPTADO, aplica la Regla CChC–Gemines: invoca \`crear_reclamo_operaciones_y_reposicion\` directo al correo de Operaciones/Post-venta del proveedor (SLA 24 horas) sin pasar por el vendedor comercial.
4. SIEMPRE invoca \`actualizar_scorecard_otif\` para recalcular On-Time, In-Full y OTIF del proveedor:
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

export async function runJitControlAgent(input: JitAgentInput): Promise<AgentRunResult> {
  if (input.ocId && typeof input.delayMinutes === 'number' && Number.isFinite(input.delayMinutes)) {
    const db = loadDatabase();
    const delivery = findDeliveryById(db, input.ocId);
    if (delivery) {
      delivery.minutos_atraso = input.delayMinutes;
      delivery.updated_at = new Date().toISOString();
      saveDatabase(db);
    }
  }

  appendAgentLog({
    level: 'INFO',
    source: `jit:${input.trigger}`,
    action: 'agent_started',
    message: `Iniciando Agente Torre de Control JIT (trigger: ${input.trigger})`,
    metadata: {
      ocId: input.ocId ?? null,
      delayMinutes: input.delayMinutes ?? null,
      hasAudio: Boolean(input.audioBase64),
      messagePreview: input.message?.slice(0, 160) ?? null,
    },
  });

  const parts: GeminiContent['parts'] = [];
  if (input.trigger === 'driver_audio' && input.audioBase64 && input.audioMimeType) {
    parts.push({
      text: `Escucha este audio real del chofer (contexto OC sugerida: ${input.ocId ?? 'identificar desde el audio'}). Extrae el motivo y minutos de atraso en español chileno, y ejecuta el flujo completo de Torre de Control JIT (agenda, impacto, ordenanza 13:00, propuesta de permuta y correo de aprobación 1-clic).`,
    });
    parts.push(createInlineDataPart(input.audioMimeType, input.audioBase64));
  } else if (input.trigger === 'gps') {
    parts.push({
      text: `Alerta GPS/IoT recibida: la entrega ${input.ocId ?? 'OC-4410'} presenta un atraso estimado de ${input.delayMinutes ?? 50} minutos respecto de su ventana programada. ${input.message ?? ''} Ejecuta el flujo completo de Torre de Control JIT: consulta agenda, evalúa impacto en ruta crítica, verifica ordenanza municipal 13:00, propón permuta de ventanas y solicita aprobación humana por Gmail.`,
    });
  } else {
    parts.push({
      text: `Mensaje del chofer (${input.ocId ?? 'identificar OC desde el mensaje'}): "${input.message ?? ''}". Ejecuta el flujo completo de Torre de Control JIT: consulta agenda, evalúa impacto en ruta crítica, verifica ordenanza municipal 13:00, propón permuta de ventanas y solicita aprobación humana por Gmail.`,
    });
  }

  const loopResult = await runGeminiAgentLoop({
    systemPrompt: JIT_SYSTEM_PROMPT,
    initialContents: [{ role: 'user', parts }],
    tools: JIT_TOOL_DECLARATIONS,
    executeTool: (name, args) => executeAgentTool(name, args, `jit:${input.trigger}`),
    generationConfig: {
      temperature: 0.1,
      maxOutputTokens: 2048,
    },
    maxSteps: 10,
  });

  appendAgentLog({
    level: 'INFO',
    source: `jit:${input.trigger}`,
    action: 'agent_completed',
    message: loopResult.text || 'Agente JIT completado.',
    metadata: {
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
  };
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
      model,
      extracted: parsed,
    },
  });

  return { model, extracted: parsed };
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
    metadata: { ocId: input.ocId, mimeType: input.mimeType, minutosAtraso },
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
4. \`actualizar_scorecard_otif\` (a_tiempo=${minutosAtraso <= 15}, completo solo si desviación <= 2%)
Entrega un resumen ejecutivo breve en español.`;

  const loopResult = await runGeminiAgentLoop({
    systemPrompt: GATEKEEPER_SYSTEM_PROMPT,
    initialContents: [{ role: 'user', parts: [{ text: prompt }] }],
    tools: GATEKEEPER_TOOL_DECLARATIONS,
    executeTool: (name, args) => executeAgentTool(name, args, 'gatekeeper:dte52'),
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
