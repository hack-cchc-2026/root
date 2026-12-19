// Zero-dependency Anthropic Claude client for Cloudflare Workers and Node 24.
// Primary model for agentic tool orchestration and formal executive redaction.

export const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
export const ANTHROPIC_API_VERSION = '2023-06-01';
export const DEFAULT_CLAUDE_MODEL = 'claude-sonnet-5-5';

const RETRYABLE_HTTP_STATUS = new Set([429, 500, 502, 503, 529]);
const DEFAULT_TIMEOUT_MS = 25_000;
const DEFAULT_MAX_RETRIES = 1;

export type ClaudeTextBlock = {
  type: 'text';
  text: string;
};

export type ClaudeImageBlock = {
  type: 'image';
  source: {
    type: 'base64';
    media_type: 'image/jpeg' | 'image/png' | 'image/gif' | 'image/webp';
    data: string;
  };
};

export type ClaudeToolUseBlock = {
  type: 'tool_use';
  id: string;
  name: string;
  input: Record<string, unknown>;
};

export type ClaudeToolResultBlock = {
  type: 'tool_result';
  tool_use_id: string;
  content: string;
  is_error?: boolean;
};

export type ClaudeContentBlock =
  | ClaudeTextBlock
  | ClaudeImageBlock
  | ClaudeToolUseBlock
  | ClaudeToolResultBlock;

export type ClaudeMessage = {
  role: 'user' | 'assistant';
  content: string | ClaudeContentBlock[];
};

export type ClaudeToolDefinition = {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
};

export type ClaudeClientConfig = {
  apiKey: string;
  model?: string;
  timeoutMs?: number;
  maxRetries?: number;
};

export type ClaudeResponse = {
  id: string;
  role: 'assistant';
  model: string;
  content: ClaudeContentBlock[];
  stop_reason: string | null;
  usage?: {
    input_tokens: number;
    output_tokens: number;
  };
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function createClaudeMessage(
  config: ClaudeClientConfig,
  input: {
    system?: string;
    messages: ClaudeMessage[];
    tools?: ClaudeToolDefinition[];
    max_tokens: number;
    temperature?: number;
  }
): Promise<ClaudeResponse> {
  if (!config.apiKey.trim()) {
    throw new Error('ANTHROPIC_API_KEY is not configured');
  }

  const model = (config.model ?? DEFAULT_CLAUDE_MODEL).trim();
  const maxRetries = config.maxRetries ?? DEFAULT_MAX_RETRIES;
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const payload = {
    model,
    max_tokens: input.max_tokens,
    ...(input.system !== undefined ? { system: input.system } : {}),
    ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
    ...(input.tools && input.tools.length > 0 ? { tools: input.tools } : {}),
    messages: input.messages,
  };

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(ANTHROPIC_MESSAGES_URL, {
        method: 'POST',
        headers: {
          'x-api-key': config.apiKey,
          'anthropic-version': ANTHROPIC_API_VERSION,
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (res.ok) {
        return (await res.json()) as ClaudeResponse;
      }

      const errorText = (await res.text()).slice(0, 500);
      const err = new Error(`Claude API (${model}) returned HTTP ${res.status}: ${errorText}`);
      if (RETRYABLE_HTTP_STATUS.has(res.status) && attempt < maxRetries) {
        lastError = err;
        await sleep(500 * 2 ** attempt);
        continue;
      }
      throw err;
    } catch (error) {
      const normalized = error instanceof Error ? error : new Error(String(error));
      const isTransient =
        normalized.name === 'TimeoutError' ||
        normalized.name === 'AbortError' ||
        normalized instanceof TypeError;

      if (isTransient && attempt < maxRetries) {
        lastError = normalized;
        await sleep(500 * 2 ** attempt);
        continue;
      }
      throw normalized;
    }
  }

  throw lastError ?? new Error('Claude API request failed after retries');
}

export function extractClaudeText(response: ClaudeResponse): string {
  return response.content
    .filter((block): block is ClaudeTextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('\n')
    .trim();
}
