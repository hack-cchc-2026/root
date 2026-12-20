// WhatsApp al capataz por la WhatsApp Cloud API de Meta. Sin credenciales queda en la bitácora como whatsapp_dry_run.
// Ojo con la regla de Meta: texto libre solo dentro de las 24 h desde que el destinatario le escribió al número;
// fuera de esa ventana hay que usar una plantilla aprobada. Para la demo, el celular del capataz escribe primero.
// El número de cada capataz viene de Contactos (lib/contacts.ts), no del repo.

export type WhatsAppEnv = {
  DB: D1Database;
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  WHATSAPP_API_VERSION?: string;
  // Solo para probar mientras se configura WhatsApp: si están, todo lo del capataz va a este chat de Telegram.
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_CHAT_ID?: string;
};

export type SendWhatsApp = (input: { to: string | null; body: string; a: string }) => Promise<{ ok: true; messageId: string; dryRun: boolean; canal: 'whatsapp' | 'telegram' } | { ok: false; error: string }>;

export function whatsapper(env: WhatsAppEnv, now: () => number): SendWhatsApp {
  return async ({ to, body, a }) => {
    if (env.TELEGRAM_BOT_TOKEN && env.TELEGRAM_CHAT_ID) {
      // shortcut: un solo chat de prueba para todos los capataces; se quita al tener WhatsApp (borrar los 2 secretos)
      const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text: `Para ${a}:\n${body}`.slice(0, 4000) }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: { message_id: number }; description?: string };
      if (!data.ok || !data.result) return { ok: false, error: `Telegram ${res.status}: ${data.description ?? 'sin detalle'}`.slice(0, 300) };
      return { ok: true, messageId: `tg-${data.result.message_id}`, dryRun: false, canal: 'telegram' };
    }
    if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID || !to) {
      const messageId = `dry-run-${crypto.randomUUID()}`;
      await env.DB.prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'system', 'whatsapp_dry_run', ?)").bind(now(), JSON.stringify({ a, message_id: messageId })).run();
      return { ok: true, messageId, dryRun: true, canal: 'whatsapp' };
    }
    const res = await fetch(`https://graph.facebook.com/${env.WHATSAPP_API_VERSION || 'v23.0'}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { preview_url: false, body: body.slice(0, 4000) } }),
    });
    const data = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
    if (!res.ok || !data.messages?.[0]) return { ok: false, error: `WhatsApp ${res.status}: ${data.error?.message ?? 'sin detalle'}`.slice(0, 300) };
    return { ok: true, messageId: data.messages[0].id, dryRun: false, canal: 'whatsapp' };
  };
}
