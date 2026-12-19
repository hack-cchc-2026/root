// Gmail API over fetch + OAuth refresh token (from branch feat/agente, agent/gmail.ts). Workers-compatible, no SDK.
const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const DEFAULT_TIMEOUT_MS = 15_000;

export type GmailConfig = {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  from: string;
  timeoutMs?: number;
};

export type GmailSendInput = {
  to: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
  replyTo?: string;
};

export type GmailSendResult = {
  ok: true;
  messageId: string;
  threadId?: string;
};

const utf8Encoder = new TextEncoder();

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function encodeBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeaderUtf8(value: string): string {
  const clean = value.replace(/[\r\n]+/g, ' ').trim();
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  return `=?UTF-8?B?${bytesToBase64(utf8Encoder.encode(clean))}?=`;
}

function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export function buildRawMimeMessage(input: GmailSendInput & { from: string }): string {
  const headers = [
    `From: ${sanitizeHeaderValue(input.from)}`,
    `To: ${sanitizeHeaderValue(input.to)}`,
    ...(input.replyTo ? [`Reply-To: ${sanitizeHeaderValue(input.replyTo)}`] : []),
    `Subject: ${encodeMimeHeaderUtf8(input.subject)}`,
    'MIME-Version: 1.0',
  ];

  let mimeMessage: string;
  if (input.htmlBody) {
    const boundary = `obrapulse_${crypto.randomUUID().replace(/-/g, '')}`;
    mimeMessage = [
      ...headers,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      bytesToBase64(utf8Encoder.encode(input.textBody)),
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      bytesToBase64(utf8Encoder.encode(input.htmlBody)),
      '',
      `--${boundary}--`,
      '',
    ].join('\r\n');
  } else {
    mimeMessage = [
      ...headers,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      bytesToBase64(utf8Encoder.encode(input.textBody)),
      '',
    ].join('\r\n');
  }

  return encodeBase64Url(utf8Encoder.encode(mimeMessage));
}

export async function getGmailAccessToken(
  config: Pick<GmailConfig, 'clientId' | 'clientSecret' | 'refreshToken' | 'timeoutMs'>
): Promise<string> {
  if (!config.clientId || !config.clientSecret || !config.refreshToken) {
    throw new Error('GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET and GMAIL_REFRESH_TOKEN are required.');
  }

  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: config.refreshToken,
    grant_type: 'refresh_token',
  });

  const response = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(config.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });

  if (!response.ok) {
    const errorText = (await response.text()).slice(0, 500);
    throw new Error(`Google OAuth2 token refresh failed (HTTP ${response.status}): ${errorText}`);
  }

  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Google OAuth2 response did not include access_token.');
  }

  return data.access_token;
}

export async function sendGmailMessage(
  config: GmailConfig,
  input: GmailSendInput
): Promise<GmailSendResult> {
  if (!config.from || !config.from.trim()) {
    throw new Error('GMAIL_FROM is required to send Gmail messages.');
  }
  if (!input.to || !input.to.trim()) {
    throw new Error('Recipient email (to) is required.');
  }

  const accessToken = await getGmailAccessToken(config);
  const raw = buildRawMimeMessage({ ...input, from: config.from });

  const response = await fetch(GMAIL_SEND_URL, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${accessToken}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({ raw }),
    signal: AbortSignal.timeout(config.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  });

  if (!response.ok) {
    const errorText = (await response.text()).slice(0, 500);
    throw new Error(`Gmail API send failed (HTTP ${response.status}): ${errorText}`);
  }

  const data = (await response.json()) as { id?: string; threadId?: string };
  if (!data.id) {
    throw new Error('Gmail API send response did not include a message id.');
  }

  return {
    ok: true,
    messageId: data.id,
    threadId: data.threadId,
  };
}
