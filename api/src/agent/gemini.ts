// Zero-dependency Google Gemini client for Cloudflare Workers and Node 24.
// Primary model for multimodal tasks (DTE 52 Vision OCR and native driver audio).
// Also serves as automatic fallback for tool-use orchestration when ANTHROPIC_API_KEY is unset.

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const FALLBACK_GEMINI_MODEL = 'gemini-flash-latest';

const RETRYABLE_HTTP_STATUS = new Set([429, 500, 502, 503, 504]);
const DEFAULT_TIMEOUT_MS = 18_000;
const CIRCUIT_BREAKER_RPD_MS = 5 * 60 * 1000;
const CIRCUIT_BREAKER_RPM_MS = 35_000;

const modelCooldownUntil = new Map<string, number>();

export type GeminiInlineMimeType =
  | 'image/png'
  | 'image/jpeg'
  | 'image/webp'
  | 'audio/wav'
  | 'audio/webm'
  | 'audio/mp3';

export type GeminiPart =
  | { text: string; thoughtSignature?: string; [key: string]: unknown }
  | { inlineData: { mimeType: GeminiInlineMimeType; data: string }; [key: string]: unknown }
  | { functionCall: { name: string; args?: Record<string, unknown>; id?: string }; thoughtSignature?: string; [key: string]: unknown }
  | { functionResponse: { name: string; response: Record<string, unknown>; id?: string }; [key: string]: unknown };

export type GeminiContent = {
  role: 'user' | 'model';
  parts: GeminiPart[];
};

export type GeminiGenerateRequest = {
  contents: GeminiContent[];
  systemInstruction?: { parts: Array<{ text: string }> };
  tools?: Array<{
    functionDeclarations: Array<{
      name: string;
      description: string;
      parameters?: Record<string, unknown>;
    }>;
  }>;
  generationConfig?: {
    temperature?: number;
    maxOutputTokens?: number;
    responseMimeType?: string;
  };
};

export type GeminiGenerateResponse = {
  candidates?: Array<{ content?: GeminiContent; finishReason?: string }>;
};

export type GeminiClientConfig = {
  apiKey: string;
  model?: string;
  timeoutMs?: number;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isInCooldown(model: string): boolean {
  const until = modelCooldownUntil.get(model);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(model);
    return false;
  }
  return true;
}

/** Converts standard JSON Schema (used by Claude input_schema) into Gemini OpenAPI uppercase schema. */
export function jsonSchemaToGeminiSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema)) {
    if (k === 'type' && typeof v === 'string') {
      out.type = v.toUpperCase();
    } else if (k === 'properties' && v && typeof v === 'object') {
      const props: Record<string, unknown> = {};
      for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
        props[pk] =
          pv && typeof pv === 'object'
            ? jsonSchemaToGeminiSchema(pv as Record<string, unknown>)
            : pv;
      }
      out.properties = props;
    } else if (k === 'items' && v && typeof v === 'object') {
      out.items = jsonSchemaToGeminiSchema(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function extractGeminiText(response: GeminiGenerateResponse): string {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter((p): p is { text: string } => 'text' in p && typeof p.text === 'string')
    .map((p) => p.text)
    .join('\n')
    .trim();
}

export function extractGeminiFunctionCalls(
  response: GeminiGenerateResponse
): Array<{ name: string; args?: Record<string, unknown>; id?: string }> {
  const parts = response.candidates?.[0]?.content?.parts ?? [];
  return parts
    .filter(
      (p): p is { functionCall: { name: string; args?: Record<string, unknown>; id?: string } } =>
        'functionCall' in p && typeof p.functionCall === 'object' && p.functionCall !== null
    )
    .map((p) => p.functionCall);
}

export async function generateGeminiContent(
  config: GeminiClientConfig,
  request: GeminiGenerateRequest
): Promise<{ model: string; response: GeminiGenerateResponse }> {
  if (!config.apiKey.trim()) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const primary = (config.model ?? DEFAULT_GEMINI_MODEL).trim();
  const candidates = primary === FALLBACK_GEMINI_MODEL ? [primary] : [primary, FALLBACK_GEMINI_MODEL];
  const healthy = candidates.filter((m) => !isInCooldown(m));
  const ordered = healthy.length > 0 ? healthy : candidates;
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  let lastError: Error | null = null;

  for (let i = 0; i < ordered.length; i++) {
    const model = ordered[i];
    const url = `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;

    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'x-goog-api-key': config.apiKey,
            'content-type': 'application/json',
          },
          body: JSON.stringify(request),
          signal: AbortSignal.timeout(i === 0 ? timeoutMs : 28_000),
        });

        if (res.ok) {
          modelCooldownUntil.delete(model);
          return { model, response: (await res.json()) as GeminiGenerateResponse };
        }

        const errorText = (await res.text()).slice(0, 500);
        const err = new Error(`Gemini API (${model}) returned HTTP ${res.status}: ${errorText}`);
        if (RETRYABLE_HTTP_STATUS.has(res.status)) {
          lastError = err;
          if (res.status === 429) {
            const isPerMinute = /per minute/i.test(errorText);
            modelCooldownUntil.set(
              model,
              Date.now() + (isPerMinute ? CIRCUIT_BREAKER_RPM_MS : CIRCUIT_BREAKER_RPD_MS)
            );
            break;
          }
          if (attempt === 0) {
            await sleep(400);
            continue;
          }
          modelCooldownUntil.set(model, Date.now() + CIRCUIT_BREAKER_RPD_MS);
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
          if (attempt === 0) {
            await sleep(400);
            continue;
          }
          modelCooldownUntil.set(model, Date.now() + CIRCUIT_BREAKER_RPD_MS);
          break;
        }
        throw normalized;
      }
    }
  }

  throw lastError ?? new Error('Gemini API request failed after retries');
}
