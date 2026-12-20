// One SendMail for the whole app. Without Gmail secrets it records a dry run in `events` so the demo keeps going;
// MAIL_TO_OVERRIDE sends everything to one test inbox (seed addresses are fictitious @example.com).
import { sendGmailMessage } from './gmail.ts';
import { renderMail, type MailContent } from './template.ts';

/** textBody always goes; `html` is the structured HTML version (without it the mailer wraps textBody). */
export type SendMail = (input: { to: string; subject: string; textBody: string; html?: MailContent }) => Promise<{ messageId: string }>;

export type MailEnv = {
  DB: D1Database;
  GMAIL_CLIENT_ID?: string;
  GMAIL_CLIENT_SECRET?: string;
  GMAIL_REFRESH_TOKEN?: string;
  GMAIL_FROM?: string;
  MAIL_TO_OVERRIDE?: string;
  APP_URL?: string;
};

/** Enlaces al panel ('/alertas') se completan con APP_URL; sin ella el botón no va. Los absolutos quedan igual. */
export function panelLink(cta: MailContent['cta'], appUrl?: string): MailContent['cta'] {
  if (!cta?.href.startsWith('/')) return cta;
  const base = appUrl?.replace(/\/$/, '');
  return base ? { ...cta, href: base + cta.href } : undefined;
}

export function mailer(env: MailEnv, now: () => number): SendMail {
  return async ({ to, subject, textBody, html }) => {
    const override = env.MAIL_TO_OVERRIDE?.trim();
    const content = html ?? { title: subject, paragraphs: textBody.split(/\n+/).filter(Boolean) };
    const htmlBody = renderMail({ ...content, cta: panelLink(content.cta, env.APP_URL), forward: override ? to : undefined });
    const mail = override ? { to: override, subject: `[para ${to}] ${subject}`, textBody, htmlBody } : { to, subject, textBody, htmlBody };
    if (!env.GMAIL_CLIENT_ID || !env.GMAIL_CLIENT_SECRET || !env.GMAIL_REFRESH_TOKEN || !env.GMAIL_FROM) {
      const messageId = `dry-run-${crypto.randomUUID()}`;
      await env.DB.prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'system', 'mail_dry_run', ?)")
        .bind(now(), JSON.stringify({ to, subject, message_id: messageId }))
        .run();
      return { messageId };
    }
    const sent = await sendGmailMessage(
      { clientId: env.GMAIL_CLIENT_ID, clientSecret: env.GMAIL_CLIENT_SECRET, refreshToken: env.GMAIL_REFRESH_TOKEN, from: env.GMAIL_FROM },
      mail,
    );
    return { messageId: sent.messageId };
  };
}
