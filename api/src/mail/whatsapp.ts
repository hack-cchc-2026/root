// WhatsApp al capataz por la WhatsApp Cloud API de Meta. Sin credenciales queda en la bitácora como whatsapp_dry_run.
// Ojo con la regla de Meta: texto libre solo dentro de las 24 h desde que el destinatario le escribió al número;
// fuera de esa ventana hay que usar una plantilla aprobada. Para la demo, el celular del capataz escribe primero.
// El número de cada capataz viene de Contactos (lib/contacts.ts), no del repo.

export type WhatsAppEnv = {
  DB: D1Database;
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  WHATSAPP_API_VERSION?: string;
};

export type SendWhatsApp = (input: { to: string | null; body: string; a: string }) => Promise<{ ok: true; messageId: string; dryRun: boolean } | { ok: false; error: string }>;

export function whatsapper(env: WhatsAppEnv, now: () => number): SendWhatsApp {
  return async ({ to, body, a }) => {
    if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID || !to) {
      const messageId = `dry-run-${crypto.randomUUID()}`;
      await env.DB.prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'system', 'whatsapp_dry_run', ?)").bind(now(), JSON.stringify({ a, message_id: messageId })).run();
      return { ok: true, messageId, dryRun: true };
    }
    const res = await fetch(`https://graph.facebook.com/${env.WHATSAPP_API_VERSION || 'v23.0'}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { preview_url: false, body: body.slice(0, 4000) } }),
    });
    const data = (await res.json().catch(() => ({}))) as { messages?: { id: string }[]; error?: { message?: string; code?: number } };
    if (!res.ok || !data.messages?.[0]) return { ok: false, error: `WhatsApp ${res.status}: ${data.error?.message ?? 'sin detalle'}`.slice(0, 300) };
    return { ok: true, messageId: data.messages[0].id, dryRun: false };
  };
}
