// Pure Web-API Gmail REST client (OAuth2 refresh token + fetch) for Cloudflare Workers.
// Zero Node-only dependencies (uses TextEncoder, btoa, crypto.randomUUID).

const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const DEFAULT_TIMEOUT_MS = 15_000;

export type GmailEnv = {
  GMAIL_CLIENT_ID?: string;
  GMAIL_CLIENT_SECRET?: string;
  GMAIL_REFRESH_TOKEN?: string;
  GMAIL_FROM?: string;
  APPROVER_EMAIL?: string;
};

export type SendEmailInput = {
  to: string;
  subject: string;
  textBody: string;
  htmlBody: string;
};

export type SendEmailResult =
  | { ok: true; messageId: string; deliveredTo: string; redirected: boolean }
  | { ok: false; error: string; deliveredTo: string };

const encoder = new TextEncoder();

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function encodeBase64Url(bytes: Uint8Array): string {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeHeaderUtf8(value: string): string {
  const clean = value.replace(/[\r\n]+/g, ' ').trim();
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${bytesToBase64(encoder.encode(clean))}?=`;
}

function buildRawMime(from: string, to: string, subject: string, textBody: string, htmlBody: string): string {
  const boundary = `obrapulse_${crypto.randomUUID().replace(/-/g, '')}`;
  const mime = [
    `From: ${from.replace(/[\r\n]+/g, ' ').trim()}`,
    `To: ${to.replace(/[\r\n]+/g, ' ').trim()}`,
    `Subject: ${encodeHeaderUtf8(subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    bytesToBase64(encoder.encode(textBody)),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    'Content-Transfer-Encoding: base64',
    '',
    bytesToBase64(encoder.encode(htmlBody)),
    '',
    `--${boundary}--`,
    '',
  ].join('\r\n');
  return encodeBase64Url(encoder.encode(mime));
}

async function getAccessToken(env: GmailEnv): Promise<string> {
  const body = new URLSearchParams({
    client_id: env.GMAIL_CLIENT_ID!,
    client_secret: env.GMAIL_CLIENT_SECRET!,
    refresh_token: env.GMAIL_REFRESH_TOKEN!,
    grant_type: 'refresh_token',
  });
  const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`Google OAuth2 refresh failed (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}`);
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) throw new Error('OAuth2 response missing access_token');
  return data.access_token;
}

export async function sendGmail(env: GmailEnv, input: SendEmailInput): Promise<SendEmailResult> {
  // Redirect fictional @example.com seed addresses to APPROVER_EMAIL so live demos never bounce.
  const isExample = input.to.trim().toLowerCase().endsWith('@example.com');
  const approver = (env.APPROVER_EMAIL ?? '').trim();
  const redirected = isExample && Boolean(approver);
  const deliveredTo = redirected ? approver : input.to.trim();
  const subject = redirected ? `[Demo → ${input.to}] ${input.subject}` : input.subject;

  if (!env.GMAIL_CLIENT_ID || !env.GMAIL_CLIENT_SECRET || !env.GMAIL_REFRESH_TOKEN || !env.GMAIL_FROM) {
    return {
      ok: false,
      error: 'Gmail OAuth2 secrets not configured (GMAIL_CLIENT_ID/SECRET/REFRESH_TOKEN/FROM)',
      deliveredTo,
    };
  }
  if (!deliveredTo) {
    return { ok: false, error: 'Recipient email is empty', deliveredTo };
  }

  try {
    const accessToken = await getAccessToken(env);
    const raw = buildRawMime(env.GMAIL_FROM, deliveredTo, subject, input.textBody, input.htmlBody);
    const res = await fetch(GMAIL_SEND_URL, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    });
    if (!res.ok) {
      return {
        ok: false,
        error: `Gmail send failed (HTTP ${res.status}): ${(await res.text()).slice(0, 300)}`,
        deliveredTo,
      };
    }
    const data = (await res.json()) as { id?: string };
    if (!data.id) {
      return { ok: false, error: 'Gmail send response missing message id', deliveredTo };
    }
    return { ok: true, messageId: data.id, deliveredTo, redirected };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      deliveredTo,
    };
  }
}
