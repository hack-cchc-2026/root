// Página pública /comunidad (el QR del cierro): avance, avisos enviados y reclamo con categoría.
// El reclamo entra a la misma tabla `complaints` y dispara el evento complaint (expediente + respuesta aprobada).
import { activeNoisyActivity } from './noise_rules.ts';
import { fmtDate, hhmm, horarioText, loadSite, logEvent } from './noise.ts';

export const COMPLAINT_CATEGORIES = ['ruido', 'polvo', 'camiones', 'horario', 'seguridad', 'otro'] as const;
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export const folio = (id: number) => `COM-${String(id).padStart(4, '0')}`;

export type PublicComplaint = { categoria: ComplaintCategory; texto: string; contacto: string | null };

export function parsePublicComplaint(body: unknown): PublicComplaint | string {
  if (typeof body !== 'object' || body === null) return 'body must be a JSON object';
  const b = body as Record<string, unknown>;
  if (!COMPLAINT_CATEGORIES.includes(b.categoria as ComplaintCategory)) return `categoria: ${COMPLAINT_CATEGORIES.join(' | ')}`;
  const texto = typeof b.texto === 'string' ? b.texto.trim() : '';
  if (texto.length < 5 || texto.length > 500) return 'texto: entre 5 y 500 caracteres';
  if (b.contacto != null && (typeof b.contacto !== 'string' || b.contacto.length > 160)) return 'contacto: hasta 160 caracteres';
  const contacto = typeof b.contacto === 'string' && b.contacto.trim() ? b.contacto.trim() : null;
  return { categoria: b.categoria as ComplaintCategory, texto, contacto };
}

const QR_MAX_PER_10_MIN = 20; // shortcut: tope global anti-spam del formulario público; por IP si se abre a más obras

/** Guarda el reclamo del QR. null = no hay receptor QR (falta el reinicio); 'rate' = tope de envíos. */
export async function createPublicComplaint(db: D1Database, input: PublicComplaint, now: number) {
  const r = await db.prepare("SELECT id, nombre FROM receptors WHERE token IS NULL AND tipo = 'vecino' ORDER BY id LIMIT 1").first<{ id: number; nombre: string }>();
  if (!r) return null;
  const recent = await db.prepare('SELECT count(*) AS n FROM complaints WHERE receptor_id = ? AND ts_reportado > ?').bind(r.id, now - 600).first<{ n: number }>();
  if ((recent?.n ?? 0) >= QR_MAX_PER_10_MIN) return 'rate' as const;
  const c = await db
    .prepare("INSERT INTO complaints (receptor_id, ts_reportado, texto, categoria, contacto, estado) VALUES (?, ?, ?, ?, ?, 'nuevo') RETURNING id")
    .bind(r.id, now, input.texto, input.categoria, input.contacto)
    .first<{ id: number }>();
  await logEvent(db, now, 'human', 'complaint_received', { complaint_id: c!.id, receptor: r.nombre, canal: 'qr', categoria: input.categoria, hora: hhmm(now), texto: input.texto });
  return { complaint_id: c!.id, folio: folio(c!.id) };
}

const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000;

/** Lo que ve cualquier vecino que escanea el QR: nada personal ni tokens. */
export async function getCommunityView(db: D1Database) {
  const site = await loadSite(db);
  const work = site.acts.filter((a) => a.dur > 0);
  const start = work.reduce((m, a) => (a.inicio < m ? a.inicio : m), work[0].inicio);
  const end = work.reduce((m, a) => (a.fin > m ? a.fin : m), work[0].fin);
  const act = activeNoisyActivity(site.noisy, site.today);
  const live = site.acts.find((a) => a.id === act?.id);
  const notices = (
    await db
      .prepare("SELECT n.id, n.texto, a.nombre, a.inicio, a.fin FROM notices n JOIN gantt_activities a ON a.id = n.activity_id WHERE n.estado = 'enviado' AND a.fin >= ? ORDER BY a.inicio LIMIT 6")
      .bind(site.today)
      .all<{ id: number; texto: string | null; nombre: string; inicio: string; fin: string }>()
  ).results;
  const open = await db.prepare("SELECT count(*) AS n FROM noise_alerts WHERE estado = 'abierta'").first<{ n: number }>();
  return {
    obra: 'Edificio Mirador Los Aromos',
    comuna: 'Ñuñoa',
    hoy: fmtDate(site.today),
    fase: live?.nombre ?? null,
    // Avance según programa (días corridos de la Gantt), no avance físico medido.
    avance_pct: Math.max(0, Math.min(100, Math.round((days(start, site.today) / days(start, end)) * 100))),
    termino: fmtDate(end) + ` de ${end.slice(0, 4)}`,
    horario: horarioText(site.cfg),
    medidas: live?.medidas ? live.medidas.split(/,\s*/).filter(Boolean).map((m) => m[0].toUpperCase() + m.slice(1)) : [],
    avisos: notices.map((n) => ({ id: n.id, faena: n.nombre, desde: fmtDate(n.inicio), hasta: fmtDate(n.fin), texto: n.texto })),
    responsable: site.people.get('jefe_obra')?.nombre ?? null,
    alerta_ruido_abierta: (open?.n ?? 0) > 0,
  };
}
