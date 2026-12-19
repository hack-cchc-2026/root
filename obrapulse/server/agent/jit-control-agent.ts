import {
  createInlineDataPart,
  runGeminiAgentLoop,
  type GeminiContent,
  type GeminiInlineMimeType,
  type GeminiToolCallRecord,
} from '../clients/gemini.ts';
import { appendAgentLog, findDeliveryById, loadDatabase, saveDatabase } from '../db.ts';
import { JIT_TOOL_DECLARATIONS, executeAgentTool } from './tools.ts';

export const JIT_ALLOWED_TOOLS: ReadonlySet<string> = new Set(
  JIT_TOOL_DECLARATIONS.map((t) => t.name)
);

export const JIT_CONTROL_AGENT_INFO = {
  id: 'jit-control-agent',
  name: 'Torre de Control JIT',
  momento: 'En ruta (antes de llegar a portón)',
  description:
    'Analiza atrasos detectados por GPS, texto o audio del chofer, protege la Grúa Torre #1 y el corte municipal 13:00, y propone permutas con aprobación humana 1-clic vía Gmail.',
  triggers: ['gps', 'driver_message', 'driver_audio'],
  tools: JIT_TOOL_DECLARATIONS.map((t) => t.name),
  humanBoundary:
    'Nunca reprograma ventanas horarias de forma definitiva sin aprobación humana en Gmail o panel web.',
} as const;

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

export const JIT_SYSTEM_PROMPT = `Eres el Agente 1 de ObraPulse: "Torre de Control JIT" para la obra "Edificio Apoquindo Norte" (Las Condes, Santiago).
Corte municipal obligatorio de descargas: 13:00 hrs. Recurso crítico compartido: Grúa Torre #1.

REGLAS DE OPERACIÓN ESTRICTAS:
1. SIEMPRE llama primero a \`consultar_agenda_ventanas_y_grua\`.
2. Evalúa la criticidad de la entrega atrasada con \`evaluar_impacto_ruta_critica\`.
3. Calcula la nueva hora de término estimada y valídala con \`verificar_ordenanza_municipal\`.
4. Propón una permuta de ventanas que proteja la ruta crítica y cumpla el corte municipal 13:00 usando \`proponer_permuta_ventana\`.
5. NUNCA cambies las ventanas directamente sin aprobación humana: SIEMPRE llama a \`solicitar_aprobacion_humana_gmail\` con el \`approval_id\` devuelto por \`proponer_permuta_ventana\`.
6. Responde al final en español claro, conciso y ejecutivo para el Administrador de Obra.`;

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
      agent_id: JIT_CONTROL_AGENT_INFO.id,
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
    executeTool: (name, args) =>
      executeAgentTool(name, args, `jit:${input.trigger}`, JIT_ALLOWED_TOOLS),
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
      agent_id: JIT_CONTROL_AGENT_INFO.id,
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
