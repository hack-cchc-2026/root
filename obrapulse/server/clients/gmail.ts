import { randomUUID } from 'node:crypto';
import { loadEnv } from '../env.ts';
import { appendAgentLog } from '../db.ts';

const GOOGLE_OAUTH_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GMAIL_SEND_URL = 'https://gmail.googleapis.com/gmail/v1/users/me/messages/send';
const DEFAULT_TIMEOUT_MS = 15_000;

export interface GmailClientConfig {
  clientId?: string;
  clientSecret?: string;
  refreshToken?: string;
  from?: string;
  timeoutMs?: number;
}

export interface SendGmailInput {
  to: string;
  subject: string;
  textBody: string;
  htmlBody?: string;
  replyTo?: string;
}

export type SendGmailResult =
  | {
      ok: true;
      messageId: string;
      threadId?: string;
      to: string;
    }
  | {
      ok: false;
      error: string;
      fallbackAvailableInUi: true;
      to: string;
    };

export interface ApprovalEmailInput {
  to?: string;
  token: string;
  deliveryId: string;
  subject: string;
  summary: string;
  details?: Array<{ label: string; value: string }>;
  apiUrl?: string;
}

function encodeBase64Url(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeMimeHeaderUtf8(value: string): string {
  const clean = value.replace(/[\r\n]+/g, ' ').trim();
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
}

function sanitizeHeader(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveGmailConfig(config?: GmailClientConfig): {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  from: string;
  timeoutMs: number;
} {
  loadEnv();
  const clientId = (config?.clientId ?? process.env.GMAIL_CLIENT_ID ?? '').trim();
  const clientSecret = (config?.clientSecret ?? process.env.GMAIL_CLIENT_SECRET ?? '').trim();
  const refreshToken = (config?.refreshToken ?? process.env.GMAIL_REFRESH_TOKEN ?? '').trim();
  const from = (config?.from ?? process.env.GMAIL_FROM ?? '').trim();

  if (!clientId || !clientSecret || !refreshToken || !from) {
    throw new Error(
      'Missing Gmail OAuth2 variables (GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, GMAIL_FROM).'
    );
  }

  return {
    clientId,
    clientSecret,
    refreshToken,
    from,
    timeoutMs: config?.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  };
}

function buildRawMimeMessage(input: SendGmailInput & { from: string }): string {
  const headers = [
    `From: ${sanitizeHeader(input.from)}`,
    `To: ${sanitizeHeader(input.to)}`,
    ...(input.replyTo ? [`Reply-To: ${sanitizeHeader(input.replyTo)}`] : []),
    `Subject: ${encodeMimeHeaderUtf8(input.subject)}`,
    'MIME-Version: 1.0',
  ];

  let mime: string;
  if (input.htmlBody) {
    const boundary = `obrapulse_${randomUUID().replace(/-/g, '')}`;
    mime = [
      ...headers,
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(input.textBody, 'utf8').toString('base64'),
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(input.htmlBody, 'utf8').toString('base64'),
      '',
      `--${boundary}--`,
      '',
    ].join('\r\n');
  } else {
    mime = [
      ...headers,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(input.textBody, 'utf8').toString('base64'),
      '',
    ].join('\r\n');
  }

  return encodeBase64Url(mime);
}

async function fetchOAuthAccessToken(config: {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  timeoutMs: number;
}): Promise<string> {
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: config.refreshToken,
    grant_type: 'refresh_token',
  });

  const res = await fetch(GOOGLE_OAUTH_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(config.timeoutMs),
  });

  if (!res.ok) {
    const errorText = (await res.text()).slice(0, 500);
    throw new Error(`Google OAuth2 refresh failed (HTTP ${res.status}): ${errorText}`);
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Google OAuth2 response did not contain access_token.');
  }
  return data.access_token;
}

function safeLogGmailError(action: string, message: string, metadata: Record<string, unknown>): void {
  try {
    appendAgentLog({
      level: 'ERROR',
      source: 'gmail',
      action,
      message,
      metadata,
    });
  } catch {
    // Never crash the caller even if writing to the JSON log fails.
  }
}

export async function sendGmail(
  input: SendGmailInput,
  options?: GmailClientConfig
): Promise<SendGmailResult> {
  const recipient = input.to.trim();
  if (!recipient) {
    const error = 'Recipient email (to) is required.';
    safeLogGmailError('send_gmail', error, { subject: input.subject });
    return { ok: false, error, fallbackAvailableInUi: true, to: recipient };
  }

  try {
    const config = resolveGmailConfig(options);
    const accessToken = await fetchOAuthAccessToken(config);
    const raw = buildRawMimeMessage({ ...input, to: recipient, from: config.from });

    const res = await fetch(GMAIL_SEND_URL, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ raw }),
      signal: AbortSignal.timeout(config.timeoutMs),
    });

    if (!res.ok) {
      const errorText = (await res.text()).slice(0, 500);
      throw new Error(`Gmail API send failed (HTTP ${res.status}): ${errorText}`);
    }

    const data = (await res.json()) as { id?: string; threadId?: string };
    if (!data.id) {
      throw new Error('Gmail API response did not include message id.');
    }

    return {
      ok: true,
      messageId: data.id,
      threadId: data.threadId,
      to: recipient,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    safeLogGmailError('send_gmail', message, {
      to: recipient,
      subject: input.subject,
    });
    return {
      ok: false,
      error: message,
      fallbackAvailableInUi: true,
      to: recipient,
    };
  }
}

export function buildApprovalEmailContent(input: ApprovalEmailInput): {
  approveUrl: string;
  rejectUrl: string;
  textBody: string;
  htmlBody: string;
} {
  loadEnv();
  const baseApiUrl = (
    input.apiUrl ??
    process.env.API_URL ??
    'http://localhost:3001'
  )
    .trim()
    .replace(/\/+$/, '');

  const encodedToken = encodeURIComponent(input.token);
  const approveUrl = `${baseApiUrl}/api/approvals/${encodedToken}/approve`;
  const rejectUrl = `${baseApiUrl}/api/approvals/${encodedToken}/reject`;

  const detailLinesText = (input.details ?? [])
    .map((d) => `- ${d.label}: ${d.value}`)
    .join('\n');

  const textBody = [
    'ObraPulse — Portero Digital JIT',
    `Edificio Apoquindo Norte · ${input.deliveryId}`,
    '',
    input.summary,
    ...(detailLinesText ? ['', detailLinesText] : []),
    '',
    `Aprobar (1 clic): ${approveUrl}`,
    `Rechazar: ${rejectUrl}`,
    '',
    'También puedes aprobar o rechazar esta solicitud desde la UI de ObraPulse.',
  ].join('\n');

  const detailRowsHtml = (input.details ?? [])
    .map(
      (d) => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;font-weight:600;">${escapeHtml(d.label)}</td>
        <td style="padding:8px 12px;border-bottom:1px solid #e2e8f0;color:#0f172a;font-size:13px;">${escapeHtml(d.value)}</td>
      </tr>`
    )
    .join('');

  const htmlBody = `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:0;background-color:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #cbd5e1;">
            <tr>
              <td style="background:#0f172a;padding:20px 24px;">
                <p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#38bdf8;font-weight:700;">ObraPulse · Portero Digital JIT</p>
                <h1 style="margin:6px 0 0;font-size:20px;color:#ffffff;">${escapeHtml(input.subject)}</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:24px;">
                <p style="margin:0 0 12px;font-size:13px;color:#475569;"><strong>Despacho:</strong> ${escapeHtml(input.deliveryId)} · Edificio Apoquindo Norte (Las Condes)</p>
                <p style="margin:0 0 18px;font-size:15px;line-height:1.5;color:#1e293b;">${escapeHtml(input.summary)}</p>
                ${
                  detailRowsHtml
                    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">${detailRowsHtml}</table>`
                    : ''
                }
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 16px;">
                  <tr>
                    <td style="padding-right:12px;">
                      <a href="${escapeHtml(approveUrl)}" style="display:inline-block;background:#059669;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:8px;">Aprobar (1 clic)</a>
                    </td>
                    <td>
                      <a href="${escapeHtml(rejectUrl)}" style="display:inline-block;background:#dc2626;color:#ffffff;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:8px;">Rechazar</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:12px 0 0;font-size:12px;color:#64748b;line-height:1.4;">
                  Si el enlace no abre desde tu cliente de correo, la solicitud también queda disponible en el panel web de ObraPulse.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { approveUrl, rejectUrl, textBody, htmlBody };
}

export async function sendApprovalEmail(
  input: ApprovalEmailInput,
  options?: GmailClientConfig
): Promise<SendGmailResult> {
  loadEnv();
  const to = (input.to ?? process.env.ADMIN_EMAIL ?? '').trim();
  const { textBody, htmlBody } = buildApprovalEmailContent(input);

  return sendGmail(
    {
      to,
      subject: input.subject,
      textBody,
      htmlBody,
    },
    options
  );
}
