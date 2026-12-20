// HTML version of every mail (the plain-text version always goes too). Inline styles and tables: it is what
// Gmail and Outlook render. Colors follow the panel: safety-sign semantics (red = alert, green = ok, yellow = notice).

const C = { concrete: '#ECEEEC', graphite: '#1D252C', muted: '#5B6670', line: '#D5D9D7', red: '#C8102E', yellow: '#F6C400', green: '#1E7B3C', soft: '#F5F6F5' };
const FONT = "'Barlow', 'Helvetica Neue', Arial, sans-serif";
const OBRA = 'Edificio Mirador Los Aromos';

export const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

type Tone = 'red' | 'yellow' | 'green' | 'graphite';

export type MailContent = {
  /** Big line at the top: what happened, in a few words. */
  title: string;
  /** Small colored label over the title: what kind of mail this is ("Alerta de ruido", "Reporte del día"). */
  tag?: { text: string; tone: Tone };
  /** Muted line under the title (e.g. date and recipient of a report). */
  subtitle?: string;
  /** Document-style header block: label / value pairs shown as a small grid under the title (report cover). */
  meta?: [string, string][];
  /** Heading over the paragraphs (report sections). */
  paragraphsHeading?: string;
  /** Heading over the facts table. */
  factsHeading?: string;
  /** Report tables: one row per item, last column can be a colored status. */
  tables?: { heading: string; columns: string[]; rows: { cells: string[]; status?: { text: string; tone: Tone } }[] }[];
  /** Shown in red under the title (e.g. "37 min tarde"). */
  alert?: string;
  /** Big numbers in tiles (KPIs computed in code). */
  stats?: { label: string; value: string; tone?: Tone }[];
  /** Label / value pairs (facts from the DB). */
  facts?: [string, string][];
  /** Heading + bullet list(s) (the plan, the tasks). */
  lists?: { heading: string; items: string[] }[];
  /** Plain paragraphs (Claude's text goes here, escaped). */
  paragraphs?: string[];
  /** href may be a panel path ('/alertas'): the mailer completes it with APP_URL. */
  cta?: { label: string; href: string };
  /** Small print under the button. */
  note?: string;
  /** internal = obra team (default); external = vecinos and municipio: obra letterhead and why they get it. */
  audience?: 'internal' | 'external';
  /** Inbox preview line; defaults to the first paragraph. */
  preheader?: string;
  /** Test-inbox banner: who the mail was really for. */
  forward?: string;
};

const TONE: Record<Tone, { bg: string; fg: string }> = {
  red: { bg: C.red, fg: '#FFFFFF' },
  yellow: { bg: C.yellow, fg: C.graphite },
  green: { bg: C.green, fg: '#FFFFFF' },
  graphite: { bg: C.graphite, fg: '#FFFFFF' },
};

export function renderMail(m: MailContent): string {
  const external = m.audience === 'external';
  const p = (text: string, style = '') => `<p style="margin:0 0 14px;font-size:16px;line-height:1.55;color:${C.graphite};${style}">${esc(text)}</p>`;
  const preheader = (m.preheader ?? m.paragraphs?.[0] ?? m.title).slice(0, 140);

  // Encabezado de sección de informe: mayúsculas chicas con una línea arriba.
  const h2 = (text: string) => `<p style="margin:24px 0 10px;padding-top:12px;border-top:2px solid ${C.graphite};font-size:12px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:${C.graphite};">${esc(text)}</p>`;
  const pill = (s: { text: string; tone: Tone }) => `<span style="display:inline-block;padding:2px 8px;border-radius:10px;background:${TONE[s.tone].bg};color:${TONE[s.tone].fg};font-size:12px;font-weight:600;white-space:nowrap;">${esc(s.text)}</span>`;
  const meta = m.meta?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 18px;background:${C.soft};border-radius:4px;"><tr>${m.meta
        .map(([k, v]) => `<td style="padding:10px 12px;vertical-align:top;"><div style="font-size:11px;letter-spacing:0.05em;text-transform:uppercase;color:${C.muted};">${esc(k)}</div><div style="margin-top:2px;font-size:14px;font-weight:600;color:${C.graphite};">${esc(v)}</div></td>`)
        .join('')}</tr></table>`
    : '';
  const tables = (m.tables ?? [])
    .map(
      (t) =>
        `${h2(t.heading)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 8px;border-collapse:collapse;"><tr>${t.columns
          .map((c) => `<td style="padding:6px 8px 6px 0;border-bottom:1px solid ${C.graphite};font-size:12px;font-weight:700;color:${C.muted};">${esc(c)}</td>`)
          .join('')}</tr>${
          t.rows.length
            ? t.rows
                .map(
                  (r) =>
                    `<tr>${r.cells.map((c, i) => `<td style="padding:8px 8px 8px 0;border-bottom:1px solid ${C.line};font-size:14px;line-height:1.45;color:${C.graphite};vertical-align:top;${i === 0 ? 'white-space:nowrap;font-weight:600;' : ''}">${esc(c)}</td>`).join('')}${r.status ? `<td style="padding:8px 0;border-bottom:1px solid ${C.line};vertical-align:top;text-align:right;">${pill(r.status)}</td>` : ''}</tr>`,
                )
                .join('')
            : `<tr><td colspan="${t.columns.length}" style="padding:8px 0;font-size:14px;color:${C.muted};">Sin registros.</td></tr>`
        }</table>`,
    )
    .join('');
  const tag = m.tag
    ? `<p style="margin:0 0 10px;"><span style="display:inline-block;padding:3px 10px;border-radius:3px;background:${TONE[m.tag.tone].bg};color:${TONE[m.tag.tone].fg};font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">${esc(m.tag.text)}</span></p>`
    : '';
  const stats = m.stats?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;"><tr>${m.stats
        .map(
          (s) =>
            `<td width="${Math.floor(100 / m.stats!.length)}%" style="padding:12px 8px;background:${C.soft};border:3px solid #FFFFFF;text-align:center;vertical-align:top;"><div style="font-size:28px;font-weight:700;line-height:1.1;color:${s.tone ? TONE[s.tone].bg : C.graphite};">${esc(s.value)}</div><div style="margin-top:4px;font-size:12px;line-height:1.3;color:${C.muted};">${esc(s.label)}</div></td>`,
        )
        .join('')}</tr></table>`
    : '';
  const facts = m.facts?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-top:1px solid ${C.line};">${m.facts
        .map(
          ([k, v]) =>
            `<tr><td style="padding:8px 12px 8px 0;border-bottom:1px solid ${C.line};font-size:14px;color:${C.muted};white-space:nowrap;vertical-align:top;">${esc(k)}</td><td style="padding:8px 0;border-bottom:1px solid ${C.line};font-size:16px;color:${C.graphite};">${esc(v)}</td></tr>`,
        )
        .join('')}</table>`
    : '';
  const lists = (m.lists ?? [])
    .filter((l) => l.items.length)
    .map(
      (l) =>
        `${h2(l.heading)}<ul style="margin:0 0 20px;padding-left:20px;">${l.items
          .map((i) => `<li style="margin:0 0 6px;font-size:15px;line-height:1.5;color:${C.graphite};">${esc(i)}</li>`)
          .join('')}</ul>`,
    )
    .join('');
  const cta = m.cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 16px;"><tr><td style="background:${C.graphite};border-radius:4px;"><a href="${esc(m.cta.href)}" style="display:inline-block;padding:14px 28px;font-family:${FONT};font-size:17px;font-weight:600;color:#FFFFFF;text-decoration:none;">${esc(m.cta.label)}</a></td></tr></table>`
    : '';

  const header = external
    ? `<tr><td style="padding:20px 28px 0;"><div style="font-size:18px;font-weight:700;color:${C.graphite};">${OBRA}</div><div style="font-size:13px;color:${C.muted};">Ñuñoa · Información a la comunidad</div></td></tr>`
    : `<tr><td style="padding:18px 28px 0;font-size:15px;font-weight:700;letter-spacing:0.02em;color:${C.graphite};">SiteHush <span style="font-weight:400;color:${C.muted};">${OBRA}</span></td></tr>`;
  const footer = external
    ? `Recibe este aviso porque vive o trabaja cerca de la obra ${OBRA}. Para consultas o reclamos use el enlace del correo.<br>Enviado con SiteHush. Datos ficticios de demostración.`
    : 'Mensaje interno de SiteHush para el equipo de la obra. Las mediciones del sensor son indicativas y preventivas, no una medición oficial.<br>Datos ficticios de demostración.';

  return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(m.title)}</title></head>
<body style="margin:0;padding:0;background:${C.concrete};font-family:${FONT};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.concrete};"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:6px;overflow:hidden;">
<tr><td style="height:6px;background:repeating-linear-gradient(135deg,${C.yellow} 0 12px,${C.graphite} 12px 24px);background-color:${C.yellow};"></td></tr>
${header}
${m.forward ? `<tr><td style="padding:12px 28px 0;"><p style="margin:0;padding:8px 12px;background:${C.concrete};border-radius:4px;font-size:13px;color:${C.muted};">Correo de prueba de la demo. Iba para ${esc(m.forward)}.</p></td></tr>` : ''}
<tr><td style="padding:16px 28px 28px;">
${tag}<h1 style="margin:0 0 ${m.alert || m.subtitle ? '4px' : '16px'};font-size:26px;line-height:1.2;font-weight:700;color:${C.graphite};">${esc(m.title)}</h1>
${m.subtitle ? `<p style="margin:0 0 16px;font-size:15px;color:${C.muted};">${esc(m.subtitle)}</p>` : ''}
${m.alert ? `<p style="margin:0 0 18px;font-size:18px;font-weight:600;color:${C.red};">${esc(m.alert)}</p>` : ''}
${meta}${stats}${m.paragraphs?.length && m.paragraphsHeading ? h2(m.paragraphsHeading) : ''}${(m.paragraphs ?? []).map((t) => p(t)).join('')}${m.facts?.length && m.factsHeading ? h2(m.factsHeading) : ''}${facts}${tables}${lists}${cta}${m.note ? p(m.note, `font-size:14px;color:${C.muted};`) : ''}
</td></tr></table>
<p style="max-width:520px;margin:16px auto 0;font-size:12px;line-height:1.5;color:${C.muted};">${footer}</p>
</td></tr></table></body></html>`;
}
