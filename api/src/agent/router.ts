// Hybrid Multi-Model Router for ObraPulse (Cloudflare Workers + Node 24).
// Routes each workload to the model where it performs best, with automatic resilient fallback.
import {
  DEFAULT_CLAUDE_MODEL,
  createClaudeMessage,
  extractClaudeText,
  type ClaudeContentBlock,
  type ClaudeMessage,
  type ClaudeToolDefinition,
  type ClaudeToolResultBlock,
  type ClaudeToolUseBlock,
} from './claude.ts';
import {
  DEFAULT_GEMINI_MODEL,
  extractGeminiFunctionCalls,
  extractGeminiText,
  generateGeminiContent,
  jsonSchemaToGeminiSchema,
  type GeminiContent,
  type GeminiInlineMimeType,
} from './gemini.ts';

export type HybridEnv = {
  ANTHROPIC_API_KEY?: string;
  ANTHROPIC_MODEL?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
};

export type LLMProvider = 'claude' | 'gemini';

export type HybridToolCallRecord = {
  step: number;
  name: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
};

export type HybridToolLoopInput = {
  task: 'orchestration' | 'formal_redaction';
  systemPrompt: string;
  userPrompt: string;
  tools: ClaudeToolDefinition[];
  executeTool: (name: string, args: Record<string, unknown>) => Promise<Record<string, unknown>>;
  maxSteps?: number;
};

export type HybridToolLoopResult = {
  text: string;
  provider: LLMProvider;
  model: string;
  fallbackUsed: boolean;
  steps: number;
  toolCalls: HybridToolCallRecord[];
};

export type ExtractedDte52 = {
  folio_dte: string;
  patente: string;
  chofer_nombre: string;
  chofer_rut: string;
  rut_transportista: string;
  fecha_emision: string;
  items: Array<{ descripcion: string; cantidad: number; unidad: string }>;
};

export const HYBRID_ROUTING_POLICY = {
  orchestration: {
    primary: 'claude',
    primaryModel: DEFAULT_CLAUDE_MODEL,
    fallback: 'gemini',
    fallbackModel: DEFAULT_GEMINI_MODEL,
    rationale:
      'Claude sobresale en seguimiento estricto de instrucciones, guardrails y JSON Schema estándar; Gemini actúa como respaldo si falta ANTHROPIC_API_KEY o hay fallo transitorio.',
  },
  formal_redaction: {
    primary: 'claude',
    primaryModel: DEFAULT_CLAUDE_MODEL,
    fallback: 'gemini',
    fallbackModel: DEFAULT_GEMINI_MODEL,
    rationale:
      'Claude logra redacción corporativa en español chileno más natural y formal para correos a proveedores y capataces.',
  },
  multimodal_vision_dte: {
    primary: 'gemini',
    primaryModel: DEFAULT_GEMINI_MODEL,
    fallback: 'claude',
    fallbackModel: DEFAULT_CLAUDE_MODEL,
    rationale:
      'Gemini Flash-Lite ofrece OCR rápido y ~8-10x menor costo en Guías DTE 52 (Res. Ex. SII Nº 144); Claude Vision respalda si falta GEMINI_API_KEY.',
  },
  multimodal_audio_driver: {
    primary: 'gemini',
    primaryModel: DEFAULT_GEMINI_MODEL,
    fallback: null,
    fallbackModel: null,
    rationale:
      'Gemini procesa audio nativo (WAV/WebM/MP3) en 1 sola llamada sin agregar Whisper ni Deepgram; Claude no soporta audio nativo.',
  },
} as const;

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

async function runClaudeLoop(
  env: HybridEnv,
  input: HybridToolLoopInput
): Promise<Omit<HybridToolLoopResult, 'fallbackUsed'>> {
  const apiKey = (env.ANTHROPIC_API_KEY ?? '').trim();
  const model = (env.ANTHROPIC_MODEL ?? DEFAULT_CLAUDE_MODEL).trim();
  const maxSteps = input.maxSteps ?? 8;
  const messages: ClaudeMessage[] = [{ role: 'user', content: input.userPrompt }];
  const toolCalls: HybridToolCallRecord[] = [];
  let lastText = '';
  let effectiveModel = model;

  for (let step = 1; step <= maxSteps; step++) {
    const response = await createClaudeMessage(
      { apiKey, model },
      {
        system: input.systemPrompt,
        messages,
        tools: input.tools.length > 0 ? input.tools : undefined,
        max_tokens: 1800,
        temperature: 0.1,
      }
    );
    effectiveModel = response.model || model;
    messages.push({ role: 'assistant', content: response.content });

    const uses = response.content.filter(
      (b): b is ClaudeToolUseBlock => b.type === 'tool_use'
    );
    if (uses.length === 0) {
      lastText = extractClaudeText(response);
      return {
        text: lastText,
        provider: 'claude',
        model: effectiveModel,
        steps: step,
        toolCalls,
      };
    }

    const toolResults: ClaudeToolResultBlock[] = [];
    for (const use of uses) {
      const args = (use.input ?? {}) as Record<string, unknown>;
      const result = await input.executeTool(use.name, args);
      toolCalls.push({ step, name: use.name, args, result });
      toolResults.push({
        type: 'tool_result',
        tool_use_id: use.id,
        content: JSON.stringify(result),
        is_error: result.ok === false,
      });
    }
    messages.push({ role: 'user', content: toolResults as ClaudeContentBlock[] });
  }

  return {
    text: lastText,
    provider: 'claude',
    model: effectiveModel,
    steps: maxSteps,
    toolCalls,
  };
}

async function runGeminiLoop(
  env: HybridEnv,
  input: HybridToolLoopInput
): Promise<Omit<HybridToolLoopResult, 'fallbackUsed'>> {
  const apiKey = (env.GEMINI_API_KEY ?? '').trim();
  const model = (env.GEMINI_MODEL ?? DEFAULT_GEMINI_MODEL).trim();
  const maxSteps = input.maxSteps ?? 8;
  const contents: GeminiContent[] = [{ role: 'user', parts: [{ text: input.userPrompt }] }];
  const toolCalls: HybridToolCallRecord[] = [];
  const geminiTools =
    input.tools.length > 0
      ? [
          {
            functionDeclarations: input.tools.map((t) => ({
              name: t.name,
              description: t.description,
              parameters: jsonSchemaToGeminiSchema(t.input_schema),
            })),
          },
        ]
      : undefined;

  let effectiveModel = model;
  let lastText = '';

  for (let step = 1; step <= maxSteps; step++) {
    const { model: usedModel, response } = await generateGeminiContent(
      { apiKey, model },
      {
        systemInstruction: { parts: [{ text: input.systemPrompt }] },
        contents,
        tools: geminiTools,
        generationConfig: { temperature: 0.1, maxOutputTokens: 1800 },
      }
    );
    effectiveModel = usedModel;

    // Preserve exact model parts (including thoughtSignature) for multi-turn tool calling.
    const modelParts = response.candidates?.[0]?.content?.parts ?? [];
    if (modelParts.length > 0) {
      contents.push({ role: 'model', parts: modelParts });
    }

    const calls = extractGeminiFunctionCalls(response);
    if (calls.length === 0) {
      lastText = extractGeminiText(response);
      return {
        text: lastText,
        provider: 'gemini',
        model: effectiveModel,
        steps: step,
        toolCalls,
      };
    }

    const responseParts: GeminiContent['parts'] = [];
    for (const call of calls) {
      const args = call.args ?? {};
      const result = await input.executeTool(call.name, args);
      toolCalls.push({ step, name: call.name, args, result });
      responseParts.push({
        functionResponse: {
          name: call.name,
          response: result,
          ...(call.id ? { id: call.id } : {}),
        },
      });
    }
    contents.push({ role: 'user', parts: responseParts });
  }

  return {
    text: lastText,
    provider: 'gemini',
    model: effectiveModel,
    steps: maxSteps,
    toolCalls,
  };
}

/**
 * Runs agentic tool-use orchestration with Claude as primary and Gemini as resilient fallback
 * (used automatically if ANTHROPIC_API_KEY is unset or Anthropic fails transiently).
 */
export async function runHybridToolLoop(
  env: HybridEnv,
  input: HybridToolLoopInput
): Promise<HybridToolLoopResult> {
  const hasClaude = Boolean(env.ANTHROPIC_API_KEY?.trim());
  const hasGemini = Boolean(env.GEMINI_API_KEY?.trim());

  if (!hasClaude && !hasGemini) {
    throw new Error('Neither ANTHROPIC_API_KEY nor GEMINI_API_KEY is configured');
  }

  if (hasClaude) {
    try {
      const result = await runClaudeLoop(env, input);
      return { ...result, fallbackUsed: false };
    } catch (error) {
      if (!hasGemini) throw error;
      const fallback = await runGeminiLoop(env, input);
      return { ...fallback, fallbackUsed: true };
    }
  }

  const fallback = await runGeminiLoop(env, input);
  return { ...fallback, fallbackUsed: true };
}

/**
 * Extracts Res. Ex. SII Nº 144 fields from a DTE 52 photo.
 * Primary: Gemini Flash-Lite (fast & low-cost OCR). Fallback: Claude Vision.
 */
export async function extractDte52Hybrid(
  env: HybridEnv,
  imageBase64: string,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp'
): Promise<{ provider: LLMProvider; model: string; fallbackUsed: boolean; extracted: ExtractedDte52 }> {
  const prompt = `Extrae exclusivamente este objeto JSON válido (sin markdown) desde la Guía de Despacho Electrónica DTE 52 (Res. Ex. SII Nº 144):
{
  "folio_dte": "string",
  "patente": "string",
  "chofer_nombre": "string",
  "chofer_rut": "string",
  "rut_transportista": "string",
  "fecha_emision": "YYYY-MM-DD",
  "items": [{ "descripcion": "string", "cantidad": number, "unidad": "string" }]
}`;

  const hasGemini = Boolean(env.GEMINI_API_KEY?.trim());
  const hasClaude = Boolean(env.ANTHROPIC_API_KEY?.trim());
  if (!hasGemini && !hasClaude) {
    throw new Error('Neither GEMINI_API_KEY nor ANTHROPIC_API_KEY is configured for DTE 52 Vision');
  }

  if (hasGemini) {
    try {
      const { model, response } = await generateGeminiContent(
        { apiKey: env.GEMINI_API_KEY!, model: env.GEMINI_MODEL },
        {
          systemInstruction: {
            parts: [{ text: 'Eres un extractor OCR especializado en DTE 52 (Chile). Responde solo JSON válido.' }],
          },
          contents: [
            {
              role: 'user',
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: imageBase64 } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            maxOutputTokens: 1024,
            responseMimeType: 'application/json',
          },
        }
      );
      const extracted = JSON.parse(stripJsonFence(extractGeminiText(response))) as ExtractedDte52;
      return { provider: 'gemini', model, fallbackUsed: false, extracted };
    } catch (error) {
      if (!hasClaude) throw error;
    }
  }

  const res = await createClaudeMessage(
    { apiKey: env.ANTHROPIC_API_KEY!, model: env.ANTHROPIC_MODEL },
    {
      system: 'Eres un extractor OCR especializado en DTE 52 (Chile). Responde solo JSON válido.',
      max_tokens: 1024,
      temperature: 0,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mimeType, data: imageBase64 } },
            { type: 'text', text: prompt },
          ],
        },
      ],
    }
  );
  const extracted = JSON.parse(stripJsonFence(extractClaudeText(res))) as ExtractedDte52;
  return { provider: 'claude', model: res.model, fallbackUsed: hasGemini, extracted };
}

/**
 * Transcribes and interprets a driver's Chilean Spanish audio report natively using Gemini.
 * Claude does not support native audio input.
 */
export async function analyzeDriverAudioHybrid(
  env: HybridEnv,
  audioBase64: string,
  mimeType: Extract<GeminiInlineMimeType, 'audio/wav' | 'audio/webm' | 'audio/mp3'>
): Promise<{
  provider: 'gemini';
  model: string;
  transcript: string;
  delayMinutes: number | null;
  reason: string;
}> {
  if (!env.GEMINI_API_KEY?.trim()) {
    throw new Error('GEMINI_API_KEY is required for native driver audio analysis (Claude does not support native audio)');
  }

  const { model, response } = await generateGeminiContent(
    { apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL },
    {
      systemInstruction: {
        parts: [{ text: 'Escuchas audios de choferes de obra en español chileno. Responde solo JSON válido.' }],
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: 'Transcribe el audio y estima el atraso. Devuelve JSON exacto: {"transcript":"string","delay_minutes":number|null,"reason":"string"}',
            },
            { inlineData: { mimeType, data: audioBase64 } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 512,
        responseMimeType: 'application/json',
      },
    }
  );

  const parsed = JSON.parse(stripJsonFence(extractGeminiText(response))) as {
    transcript?: string;
    delay_minutes?: number | null;
    reason?: string;
  };
  return {
    provider: 'gemini',
    model,
    transcript: parsed.transcript ?? '',
    delayMinutes: typeof parsed.delay_minutes === 'number' ? parsed.delay_minutes : null,
    reason: parsed.reason ?? '',
  };
}

/**
 * Fallback Chilean license plate OCR using Gemini Vision when the edge Python YOLO service
 * is offline (supports notebook webcam frames and mobile camera snapshots directly via the Worker).
 */
export async function extractPlateHybrid(
  env: HybridEnv,
  imageBase64: string,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
): Promise<{
  provider: 'gemini';
  model: string;
  plate: string | null;
  vehicleClass: string;
  confidence: number;
}> {
  if (!env.GEMINI_API_KEY?.trim()) {
    throw new Error('GEMINI_API_KEY is required for fallback plate OCR');
  }

  const { model, response } = await generateGeminiContent(
    { apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL },
    {
      systemInstruction: {
        parts: [{ text: 'Eres un lector de patentes chilenas en porton de obra. Responde solo JSON valido.' }],
      },
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: 'Identifica la patente chilena (formatos ABCD-12, ABCD12 o AB-1234) y el tipo de objeto visible (truck, car, bus, cell phone o plate_card). Devuelve JSON exacto: {"plate":"ABCD-12"|null,"vehicle_class":"string","confidence":0.0}',
            },
            { inlineData: { mimeType, data: imageBase64 } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 256,
        responseMimeType: 'application/json',
      },
    }
  );

  const parsed = JSON.parse(stripJsonFence(extractGeminiText(response))) as {
    plate?: string | null;
    vehicle_class?: string;
    confidence?: number;
  };
  return {
    provider: 'gemini',
    model,
    plate: typeof parsed.plate === 'string' && parsed.plate.trim() ? parsed.plate.trim() : null,
    vehicleClass: parsed.vehicle_class ?? 'plate_card',
    confidence: typeof parsed.confidence === 'number' ? Math.max(0, Math.min(1, parsed.confidence)) : 0.8,
  };
}
