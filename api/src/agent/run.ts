// Main agent entrypoint matching docs/04-api.md §4.
// Uses the Hybrid Router: Claude (primary for orchestration/redaction) + Gemini (multimodal & fallback).
import { SYSTEM_PROMPTS } from './prompt.ts';
import { runHybridToolLoop, type HybridEnv, type LLMProvider } from './router.ts';
import { TRIGGER_ALLOWED_TOOLS, executeD1Tool, getToolsForTrigger, type ToolsEnv } from './tools.ts';

export type AgentEnv = ToolsEnv & HybridEnv;

export type AgentEvent =
  | { trigger: 'eta_changed'; truck_id: string }
  | { trigger: 'window_check'; window_id: number }
  | { trigger: 'arrival'; truck_id: string }
  | { trigger: 'decision'; proposal_id: number };

export type RunAgentResult = {
  actions: string[];
  provider: LLMProvider;
  model: string;
  fallbackUsed: boolean;
  summary: string;
};

async function buildUserPrompt(env: AgentEnv, event: AgentEvent): Promise<string> {
  if (event.trigger === 'eta_changed') {
    const row = await env.DB
      .prepare('SELECT order_id, vehicle_id FROM trucks WHERE id = ?')
      .bind(event.truck_id)
      .first<{ order_id: string; vehicle_id: string }>();
    return `Evento \`eta_changed\`: el camión ${event.truck_id} (vehicle_id=${row?.vehicle_id ?? 'desconocido'}, order_id=${row?.order_id ?? 'desconocida'}) pasó a estado at_risk. Ejecuta calcular_eta → detectar_conflicto → buscar_ventana_libre → proponer_plan → enviar_correo_aprobacion.`;
  }

  if (event.trigger === 'window_check') {
    const row = await env.DB
      .prepare('SELECT o.id AS order_id, t.id AS truck_id FROM orders o LEFT JOIN trucks t ON t.order_id = o.id WHERE o.window_id = ?')
      .bind(event.window_id)
      .first<{ order_id: string; truck_id: string | null }>();
    return `Evento \`window_check\`: revisión preventiva para ventana ${event.window_id} (order_id=${row?.order_id ?? 'ninguna'}, truck_id=${row?.truck_id ?? 'sin asignar'}). Evalúa riesgo y solo propón plan si hay atraso o falta de posición.`;
  }

  if (event.trigger === 'arrival') {
    const row = await env.DB
      .prepare('SELECT order_id, supplier_id FROM trucks WHERE id = ?')
      .bind(event.truck_id)
      .first<{ order_id: string; supplier_id: string }>();
    return `Evento \`arrival\`: llegó el camión ${event.truck_id} (order_id=${row?.order_id ?? ''}, supplier_id=${row?.supplier_id ?? ''}) al portón RFID. Registra cumplimiento, libera la restricción y actualiza puntaje del proveedor.`;
  }

  const prop = await env.DB
    .prepare(
      `SELECT p.id, p.order_id, p.plan_json, o.supplier_id, a.crew_id
       FROM proposals p
       JOIN orders o ON o.id = p.order_id
       LEFT JOIN activities a ON a.id = o.activity_id
       WHERE p.id = ?`
    )
    .bind(event.proposal_id)
    .first<{ id: number; order_id: string; plan_json: string; supplier_id: string; crew_id: string | null }>();

  return `Evento \`decision\`: el jefe de obra APROBÓ la propuesta #${event.proposal_id} para ${prop?.order_id ?? ''}. Plan aprobado: ${prop?.plan_json ?? '{}'}. Envía los avisos oficiales usando \`notificar_proveedor\` (order_id="${prop?.order_id ?? ''}") y \`notificar_capataz\` (crew_id="${prop?.crew_id ?? ''}").`;
}

export async function runAgent(env: AgentEnv, event: AgentEvent): Promise<RunAgentResult> {
  const userPrompt = await buildUserPrompt(env, event);
  const task = event.trigger === 'decision' ? 'formal_redaction' : 'orchestration';

  const result = await runHybridToolLoop(env, {
    task,
    systemPrompt: SYSTEM_PROMPTS[event.trigger],
    userPrompt,
    tools: getToolsForTrigger(event.trigger),
    executeTool: (name, args) => executeD1Tool(env, name, args, TRIGGER_ALLOWED_TOOLS[event.trigger]),
    maxSteps: 8,
  });

  await env.DB
    .prepare('INSERT INTO events (ts, actor, type, detail_json) VALUES (?, ?, ?, ?)')
    .bind(
      Math.floor(Date.now() / 1000),
      'agent',
      `run:${event.trigger}`,
      JSON.stringify({
        provider: result.provider,
        model: result.model,
        fallback_used: result.fallbackUsed,
        steps: result.steps,
        actions: result.toolCalls.map((t) => t.name),
      })
    )
    .run();

  return {
    actions: result.toolCalls.map((t) => t.name),
    provider: result.provider,
    model: result.model,
    fallbackUsed: result.fallbackUsed,
    summary: result.text,
  };
}
