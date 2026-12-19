// HTML version of every mail (the plain-text version always goes too). Inline styles and tables: it is what
// Gmail and Outlook render. Colors follow the panel: safety-sign semantics (red = late, green = approved).

const C = { concrete: '#ECEEEC', graphite: '#1D252C', muted: '#5B6670', line: '#D5D9D7', red: '#C8102E', yellow: '#F6C400' };
const FONT = "'Barlow', 'Helvetica Neue', Arial, sans-serif";

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export type MailContent = {
  /** Big line at the top: what happened, in a few words. */
  title: string;
  /** Shown in red under the title (e.g. "37 min tarde"). */
  alert?: string;
  /** Label / value pairs (facts from the DB). */
  facts?: [string, string][];
  /** Heading + bullet list (the plan). */
  list?: { heading: string; items: string[] };
  /** Plain paragraphs (Claude's text goes here, escaped). */
  paragraphs?: string[];
  cta?: { label: string; href: string };
  /** Small print under the button. */
  note?: string;
  /** Test-inbox banner: who the mail was really for. */
  forward?: string;
};

export function renderMail(m: MailContent): string {
  const p = (text: string, style = '') => `<p style="margin:0 0 14px;font-size:16px;line-height:1.5;color:${C.graphite};${style}">${esc(text)}</p>`;
  const facts = m.facts?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-top:1px solid ${C.line};">${m.facts
        .map(
          ([k, v]) =>
            `<tr><td style="padding:8px 12px 8px 0;border-bottom:1px solid ${C.line};font-size:14px;color:${C.muted};white-space:nowrap;vertical-align:top;">${esc(k)}</td><td style="padding:8px 0;border-bottom:1px solid ${C.line};font-size:16px;color:${C.graphite};">${esc(v)}</td></tr>`,
        )
        .join('')}</table>`
    : '';
  const list = m.list?.items.length
    ? `<p style="margin:0 0 6px;font-size:14px;font-weight:600;color:${C.graphite};">${esc(m.list.heading)}</p><ul style="margin:0 0 20px;padding-left:20px;">${m.list.items
        .map((i) => `<li style="margin:0 0 4px;font-size:16px;line-height:1.5;color:${C.graphite};">${esc(i)}</li>`)
        .join('')}</ul>`
    : '';
  const cta = m.cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 16px;"><tr><td style="background:${C.graphite};border-radius:4px;"><a href="${esc(m.cta.href)}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:17px;font-weight:600;color:#FFFFFF;text-decoration:none;">${esc(m.cta.label)}</a></td></tr></table>`
    : '';
  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(m.title)}</title></head>
<body style="margin:0;padding:0;background:${C.concrete};font-family:${FONT};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.concrete};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:6px;overflow:hidden;">
<tr><td style="height:6px;background:repeating-linear-gradient(135deg,${C.yellow} 0 12px,${C.graphite} 12px 24px);background-color:${C.yellow};"></td></tr>
<tr><td style="padding:18px 28px 0;font-size:15px;font-weight:700;letter-spacing:0.02em;color:${C.graphite};">Ruido y vecinos <span style="font-weight:400;color:${C.muted};">Edificio Mirador Los Aromos</span></td></tr>
${m.forward ? `<tr><td style="padding:12px 28px 0;"><p style="margin:0;padding:8px 12px;background:${C.concrete};border-radius:4px;font-size:13px;color:${C.muted};">Correo de prueba de la demo. Iba para ${esc(m.forward)}.</p></td></tr>` : ''}
<tr><td style="padding:16px 28px 28px;">
<h1 style="margin:0 0 ${m.alert ? '4px' : '16px'};font-size:26px;line-height:1.2;font-weight:700;color:${C.graphite};">${esc(m.title)}</h1>
${m.alert ? `<p style="margin:0 0 18px;font-size:18px;font-weight:600;color:${C.red};">${esc(m.alert)}</p>` : ''}
${facts}${list}${(m.paragraphs ?? []).map((t) => p(t)).join('')}${cta}${m.note ? p(m.note, `font-size:14px;color:${C.muted};`) : ''}
</td></tr></table>
<p style="margin:16px 0 0;font-size:12px;color:${C.muted};">Agente de ruido y vecinos, equipo Root. Datos ficticios de demostración.</p>
</td></tr></table></body></html>`;
}
