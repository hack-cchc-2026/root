export const ANTHROPIC_MESSAGES_URL = 'https://api.anthropic.com/v1/messages';
export const ANTHROPIC_API_VERSION = '2023-06-01';
export const DEFAULT_CLAUDE_MODEL = 'claude-sonnet-5-5';

const RETRYABLE_HTTP_STATUS = new Set([429, 500, 502, 503, 529]);
const DEFAULT_TIMEOUT_MS = 25_000;
const DEFAULT_MAX_RETRIES = 2;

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
  content: string | Array<ClaudeTextBlock | ClaudeImageBlock>;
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
  anthropicVersion?: string;
  timeoutMs?: number;
  maxRetries?: number;
};

export type ClaudeCreateMessageInput = {
  system?: string;
  messages: ClaudeMessage[];
  tools?: ClaudeToolDefinition[];
  tool_choice?:
    | { type: 'auto' }
    | { type: 'any' }
    | { type: 'tool'; name: string };
  max_tokens: number;
  temperature?: number;
  model?: string;
};

export type ClaudeUsage = {
  input_tokens: number;
  output_tokens: number;
};

export type ClaudeResponse = {
  id: string;
  type: 'message';
  role: 'assistant';
  model: string;
  content: ClaudeContentBlock[];
  stop_reason: 'end_turn' | 'max_tokens' | 'stop_sequence' | 'tool_use' | 'pause_turn' | 'refusal' | null;
  stop_sequence: string | null;
  usage: ClaudeUsage;
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRetryDelayMs(attempt: number, retryAfterHeader: string | null): number {
  if (retryAfterHeader) {
    const parsedSeconds = Number(retryAfterHeader);
    if (Number.isFinite(parsedSeconds) && parsedSeconds > 0 && parsedSeconds <= 10) {
      return parsedSeconds * 1000;
    }
  }
  return 500 * 2 ** attempt;
}

export async function createClaudeMessage(
  config: ClaudeClientConfig,
  input: ClaudeCreateMessageInput
): Promise<ClaudeResponse> {
  if (!config.apiKey || !config.apiKey.trim()) {
    throw new Error('ANTHROPIC_API_KEY is required to call Claude API.');
  }

  const maxRetries = config.maxRetries ?? DEFAULT_MAX_RETRIES;
  const timeoutMs = config.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const payload = {
    model: input.model ?? config.model ?? DEFAULT_CLAUDE_MODEL,
    max_tokens: input.max_tokens,
    ...(input.system !== undefined ? { system: input.system } : {}),
    ...(input.temperature !== undefined ? { temperature: input.temperature } : {}),
    ...(input.tools && input.tools.length > 0 ? { tools: input.tools } : {}),
    ...(input.tool_choice ? { tool_choice: input.tool_choice } : {}),
    messages: input.messages,
  };

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch(ANTHROPIC_MESSAGES_URL, {
        method: 'POST',
        headers: {
          'x-api-key': config.apiKey,
          'anthropic-version': config.anthropicVersion ?? ANTHROPIC_API_VERSION,
          'content-type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.ok) {
        return (await response.json()) as ClaudeResponse;
      }

      const errorText = (await response.text()).slice(0, 500);
      const isRetryable = RETRYABLE_HTTP_STATUS.has(response.status) && attempt < maxRetries;
      if (isRetryable) {
        await sleep(getRetryDelayMs(attempt, response.headers.get('retry-after')));
        continue;
      }

      throw new Error(`Claude API returned HTTP ${response.status}: ${errorText}`);
    } catch (error) {
      const normalized = error instanceof Error ? error : new Error(String(error));
      const isNetworkOrTimeout =
        normalized.name === 'TimeoutError' ||
        normalized.name === 'AbortError' ||
        normalized instanceof TypeError;

      if (isNetworkOrTimeout && attempt < maxRetries) {
        lastError = normalized;
        await sleep(getRetryDelayMs(attempt, null));
        continue;
      }

      throw normalized;
    }
  }

  throw lastError ?? new Error('Claude API request failed after retries.');
}

export function extractTextContent(response: ClaudeResponse): string {
  return response.content
    .filter((block): block is ClaudeTextBlock => block.type === 'text')
    .map((block) => block.text)
    .join('\n')
    .trim();
}
