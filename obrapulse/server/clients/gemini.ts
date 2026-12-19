import { loadEnv } from '../env.ts';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const FALLBACK_GEMINI_MODEL = 'gemini-flash-latest';

const RETRYABLE_HTTP_STATUS = new Set([429, 500, 502, 503, 504]);
const DEFAULT_TIMEOUT_MS = 18_000;
const DEFAULT_MAX_RETRIES = 1;
const CIRCUIT_BREAKER_COOLDOWN_MS = 5 * 60 * 1000;

const modelCooldownUntil = new Map<string, number>();

function isModelInCooldown(model: string): boolean {
  const until = modelCooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

function tripCircuitBreaker(model: string, cooldownMs = CIRCUIT_BREAKER_COOLDOWN_MS): void {
  modelCooldownUntil.set(model, Date.now() + cooldownMs);
}

export type GeminiInlineMimeType =
  | 'image/png'
  | 'image/jpeg'
  | 'audio/webm'
  | 'audio/mp3'
  | 'audio/wav';

export interface GeminiTextPart {
  text: string;
  thoughtSignature?: string;
  [key: string]: unknown;
}

export interface GeminiInlineDataPart {
  inlineData: {
    mimeType: GeminiInlineMimeType;
    data: string;
  };
  [key: string]: unknown;
}

export interface GeminiFunctionCall {
  name: string;
  args?: Record<string, unknown>;
  id?: string;
}

export interface GeminiFunctionCallPart {
  functionCall: GeminiFunctionCall;
  thoughtSignature?: string;
  [key: string]: unknown;
}

export interface GeminiFunctionResponsePart {
  functionResponse: {
    name: string;
    response: Record<string, unknown>;
    id?: string;
  };
  [key: string]: unknown;
}

export type GeminiPart =
  | GeminiTextPart
  | GeminiInlineDataPart
  | GeminiFunctionCallPart
  | GeminiFunctionResponsePart;

export interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

export interface GeminiFunctionDeclaration {
  name: string;
  description: string;
  parameters?: Record<string, unknown>;
}

export interface GeminiTool {
  functionDeclarations: GeminiFunctionDeclaration[];
}

export interface GeminiGenerationConfig {
  temperature?: number;
  topP?: number;
  topK?: number;
  maxOutputTokens?: number;
  responseMimeType?: string;
  responseSchema?: Record<string, unknown>;
}

export interface GeminiGenerateRequest {
  contents: GeminiContent[];
  systemInstruction?: {
    parts: GeminiTextPart[];
  };
  tools?: GeminiTool[];
  toolConfig?: {
    functionCallingConfig?: {
      mode: 'AUTO' | 'ANY' | 'NONE';
      allowedFunctionNames?: string[];
    };
  };
  generationConfig?: GeminiGenerationConfig;
}

export interface GeminiCandidate {
  content?: GeminiContent;
  finishReason?: string;
  index?: number;
}

export interface GeminiUsageMetadata {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}

export interface GeminiGenerateResponse {
  candidates?: GeminiCandidate[];
  usageMetadata?: GeminiUsageMetadata;
  modelVersion?: string;
}

export interface GeminiClientOptions {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  maxRetries?: number;
}

export interface GeminiToolCallRecord {
  step: number;
  name: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

export type GeminiToolExecutor = (
  name: string,
  args: Record<string, unknown>
) => Promise<Record<string, unknown>> | Record<string, unknown>;

export interface GeminiAgentLoopInput {
  systemPrompt?: string;
  initialContents: GeminiContent[];
  tools: GeminiFunctionDeclaration[];
  executeTool: GeminiToolExecutor;
  generationConfig?: GeminiGenerationConfig;
  maxSteps?: number;
  options?: GeminiClientOptions;
}

export interface GeminiAgentLoopResult {
  text: string;
  model: string;
  steps: number;
  toolCalls: GeminiToolCallRecord[];
  contents: GeminiContent[];
  lastResponse: GeminiGenerateResponse;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveGeminiConfig(options?: GeminiClientOptions): {
  apiKey: string;
  model: string;
  timeoutMs: number;
  maxRetries: number;
} {
  loadEnv();
  const apiKey = (options?.apiKey ?? process.env.GEMINI_API_KEY ?? '').trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is required in .env to call Gemini API.');
  }
  const model = (
    options?.model ??
    process.env.GEMINI_MODEL ??
    DEFAULT_GEMINI_MODEL
  ).trim();
  return {
    apiKey,
    model,
    timeoutMs: options?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxRetries: options?.maxRetries ?? DEFAULT_MAX_RETRIES,
  };
}

export function createInlineDataPart(
  mimeType: GeminiInlineMimeType,
  base64Data: string
): GeminiInlineDataPart {
  return {
    inlineData: {
      mimeType,
      data: base64Data,
    },
  };
}

export function extractGeminiText(response: GeminiGenerateResponse): string {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter(
      (part): part is GeminiTextPart =>
        'text' in part && typeof part.text === 'string'
    )
    .map((part) => part.text)
    .join('\n')
    .trim();
}

export function extractGeminiFunctionCalls(
  response: GeminiGenerateResponse
): GeminiFunctionCall[] {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter(
      (part): part is GeminiFunctionCallPart =>
        'functionCall' in part && typeof part.functionCall === 'object' && part.functionCall !== null
    )
    .map((part) => part.functionCall);
}

export async function generateGeminiContent(
  request: GeminiGenerateRequest,
  options?: GeminiClientOptions
): Promise<{ model: string; response: GeminiGenerateResponse }> {
  const { apiKey, model, timeoutMs, maxRetries } = resolveGeminiConfig(options);
  const rawCandidates =
    model === FALLBACK_GEMINI_MODEL ? [model] : [model, FALLBACK_GEMINI_MODEL];
  const healthyCandidates = rawCandidates.filter((m) => !isModelInCooldown(m));
  const candidateModels = healthyCandidates.length > 0 ? healthyCandidates : rawCandidates;

  let lastError: Error | null = null;

  for (let mIdx = 0; mIdx < candidateModels.length; mIdx++) {
    const activeModel = candidateModels[mIdx];
    const url = `${GEMINI_API_BASE}/${encodeURIComponent(activeModel)}:generateContent`;
    const attemptsForModel = mIdx === 0 ? maxRetries + 1 : 2;

    for (let attempt = 0; attempt < attemptsForModel; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'x-goog-api-key': apiKey,
            'content-type': 'application/json',
          },
          body: JSON.stringify(request),
          signal: AbortSignal.timeout(mIdx === 0 ? timeoutMs : 30_000),
        });

        if (res.ok) {
          modelCooldownUntil.delete(activeModel);
          const response = (await res.json()) as GeminiGenerateResponse;
          return { model: activeModel, response };
        }

        const errorText = (await res.text()).slice(0, 600);
        const err = new Error(`Gemini API (${activeModel}) returned HTTP ${res.status}: ${errorText}`);
        if (RETRYABLE_HTTP_STATUS.has(res.status)) {
          lastError = err;
          if (res.status === 429) {
            const isPerMinute = /per minute/i.test(errorText);
            tripCircuitBreaker(activeModel, isPerMinute ? 35_000 : CIRCUIT_BREAKER_COOLDOWN_MS);
            break;
          }
          if (attempt + 1 < attemptsForModel) {
            await sleep(400 * 2 ** attempt);
            continue;
          }
          tripCircuitBreaker(activeModel);
          break;
        }

        throw err;
      } catch (error) {
        const normalized = error instanceof Error ? error : new Error(String(error));
        const isTransient =
          normalized.name === 'TimeoutError' ||
          normalized.name === 'AbortError' ||
          normalized instanceof TypeError;

        if (isTransient) {
          lastError = normalized;
          if (attempt + 1 < attemptsForModel) {
            await sleep(400 * 2 ** attempt);
            continue;
          }
          tripCircuitBreaker(activeModel);
          break;
        }

        throw normalized;
      }
    }

    if (mIdx + 1 < candidateModels.length) {
      console.warn(
        `[gemini] ${activeModel} en cooldown/no disponible (${lastError?.message ?? 'transient'}); usando fallback ${candidateModels[mIdx + 1]}`
      );
    }
  }

  throw lastError ?? new Error('Gemini API request failed after retries.');
}

export async function runGeminiAgentLoop(
  input: GeminiAgentLoopInput
): Promise<GeminiAgentLoopResult> {
  const maxSteps = input.maxSteps ?? 6;
  const contents: GeminiContent[] = [...input.initialContents];
  const toolCalls: GeminiToolCallRecord[] = [];
  let lastModel = DEFAULT_GEMINI_MODEL;
  let lastResponse: GeminiGenerateResponse = {};

  for (let step = 1; step <= maxSteps; step++) {
    const request: GeminiGenerateRequest = {
      contents,
      ...(input.systemPrompt
        ? { systemInstruction: { parts: [{ text: input.systemPrompt }] } }
        : {}),
      ...(input.tools.length > 0
        ? { tools: [{ functionDeclarations: input.tools }] }
        : {}),
      ...(input.generationConfig ? { generationConfig: input.generationConfig } : {}),
    };

    const { model, response } = await generateGeminiContent(request, input.options);
    lastModel = model;
    lastResponse = response;

    const modelParts = response.candidates?.[0]?.content?.parts ?? [];
    if (modelParts.length > 0) {
      contents.push({ role: 'model', parts: modelParts });
    }

    const calls = extractGeminiFunctionCalls(response);
    if (calls.length === 0) {
      return {
        text: extractGeminiText(response),
        model: lastModel,
        steps: step,
        toolCalls,
        contents,
        lastResponse,
      };
    }

    const responseParts: GeminiFunctionResponsePart[] = [];
    for (const call of calls) {
      const args = call.args ?? {};
      let result: Record<string, unknown>;
      try {
        result = await input.executeTool(call.name, args);
      } catch (error) {
        result = {
          error: error instanceof Error ? error.message : String(error),
        };
      }

      toolCalls.push({
        step,
        name: call.name,
        args,
        result,
      });

      responseParts.push({
        functionResponse: {
          name: call.name,
          response: result,
          ...(call.id ? { id: call.id } : {}),
        },
      });
    }

    contents.push({
      role: 'user',
      parts: responseParts,
    });
  }

  return {
    text: extractGeminiText(lastResponse),
    model: lastModel,
    steps: maxSteps,
    toolCalls,
    contents,
    lastResponse,
  };
}
