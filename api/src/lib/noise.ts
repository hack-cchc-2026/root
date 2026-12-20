// Agente de ruido y vecinos: D1 <-> reglas puras (noise_rules, noise_classify, workdays). docs/03-agente.md.
// Todos los números salen de aquí; Claude solo decide y redacta. Lo externo (vecinos, municipio) exige aprobación.
import type { SendMail } from '../mail/send.ts';
import type { SendWhatsApp } from '../mail/whatsapp.ts';
import type { MailContent } from '../mail/template.ts';
import { classify, DEFAULT_PROFILES, type NoiseLevel, type NoiseProfile } from './noise_classify.ts';
import { activeNoisyActivity, DEFAULT_CONFIG, evaluate, isWorkHour, limitAt, localMinuteOfDay, minuteLeqs, type Minute, type NoiseConfig, type NoisyActivity, type Sample } from './noise_rules.ts';
import { findPatterns, hourlyStats, type HourStat } from './trends.ts';
import { climateSummary } from './climate.ts';
import { addWorkdays, buildCalendar, noticeDeadline, workdaysBetween, type Calendar } from './workdays.ts';

// ---------- Utilidades ----------

/** Correos por rol o tipo de receptor, desde variables de entorno (nunca en el repo ni en la base). */
export type NoiseEnv = { DEMO_EMAIL_JEFE_OBRA?: string; DEMO_EMAIL_JEFE_TERRENO?: string; DEMO_EMAIL_CAPATAZ?: string; DEMO_EMAIL_VECINOS?: string; DEMO_EMAIL_MUNICIPIO?: string };
export type Recipient = 'jefe_obra' | 'jefe_terreno' | 'capataz' | 'vecinos' | 'municipio';
export type EmailFor = (r: Recipient) => string | null;

export const CAPATACES = ['capataz_tierras', 'capataz_og', 'jefe_terminaciones'] as const;

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
/** '2027-03-25' -> 'jue 25-mar' */
export const fmtDate = (iso: string) => `${WEEKDAYS[weekdayOf(iso)]} ${+iso.slice(8)}-${MONTHS[+iso.slice(5, 7) - 1]}`;
/** Unix -> '16:50' en Chile. */
export const hhmm = (ts: number) => {
  const m = localMinuteOfDay(ts);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
const hm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const horarioText = (cfg: NoiseConfig) => `L-V ${hm(cfg.horario.lv[0])}–${hm(cfg.horario.lv[1])}${cfg.horario.sab ? `, sáb ${hm(cfg.horario.sab[0])}–${hm(cfg.horario.sab[1])}` : ''}`;

export async function logEvent(db: D1Database, ts: number, actor: 'agent' | 'human' | 'system' | 'device', type: string, detail: unknown) {
  await db.prepare('INSERT INTO events (ts, actor, type, detail_json) VALUES (?, ?, ?, ?)').bind(ts, actor, type, JSON.stringify(detail)).run();
}

// ---------- Contexto de la obra ----------

type ActRow = { id: number; edt: string; nombre: string; dur: number; inicio: string; fin: string; critica: number; holgura: number; responsable_role: string; nivel: NoiseLevel | null; db_esperado: number | null; medidas: string | null; origen: string | null };
export type Site = { today: string; cfg: NoiseConfig; cal: Calendar; holidays: Set<string>; acts: ActRow[]; noisy: NoisyActivity[]; people: Map<string, { nombre: string; cargo: string }> };

export async function getConfig(db: D1Database): Promise<NoiseConfig> {
  const row = await db.prepare('SELECT config_json FROM noise_config WHERE id = 1').first<{ config_json: string }>();
  return { ...DEFAULT_CONFIG, ...(row ? (JSON.parse(row.config_json) as Partial<NoiseConfig>) : {}) };
}

export async function loadSite(db: D1Database): Promise<Site> {
  const [state, acts, holidays, people] = await db.batch([
    db.prepare('SELECT today FROM demo_state WHERE id = 1'),
    db.prepare('SELECT a.*, n.nivel, n.db_esperado, n.medidas, n.origen FROM gantt_activities a LEFT JOIN activity_noise n ON n.activity_id = a.id ORDER BY a.id'),
    db.prepare('SELECT fecha FROM holidays'),
    db.prepare('SELECT rol, nombre, cargo FROM people'),
  ]);
  const today = (state.results[0] as { today: string } | undefined)?.today;
  if (!today) throw new Error('obra sin cargar: corre la migración 0005 y POST /api/reset');
  const h = (holidays.results as { fecha: string }[]).map((x) => x.fecha);
  const rows = acts.results as ActRow[];
  return {
    today,
    cfg: await getConfig(db),
    cal: buildCalendar(rows.reduce((m, a) => (a.inicio < m ? a.inicio : m), '2027-03-01'), h),
    holidays: new Set(h),
    acts: rows,
    noisy: rows
      .filter((a) => a.dur > 0 && a.nivel)
      .map((a) => ({ id: a.id, nombre: a.nombre, inicio: a.inicio, fin: a.fin, nivel: a.nivel!, db_esperado: a.db_esperado!, responsable_role: a.responsable_role })),
    people: new Map((people.results as { rol: string; nombre: string; cargo: string }[]).map((p) => [p.rol, { nombre: p.nombre, cargo: p.cargo }])),
  };
}

/** ¿Horario de faenas en `ts`? Día de la semana del reloj simulado, hora real del sensor. */
export const workHourAt = (site: Site) => (ts: number) => isWorkHour(weekdayOf(site.today), localMinuteOfDay(ts), site.cfg.horario, site.holidays.has(site.today));

/** Después de cargar el seed: perfiles por defecto, clasificación de cada faena, avisos y configuración. */
/** assumeSent: faenas ruidosas ya empezadas cuentan con aviso enviado (historia de la demo). Al importar una Gantt, no. */
export async function classifyAndPlan(db: D1Database, now: number, { assumeSent = true } = {}) {
  const site = await loadSite(db);
  const profiles: NoiseProfile[] = DEFAULT_PROFILES;
  const writes: D1PreparedStatement[] = [
    db.prepare('INSERT OR REPLACE INTO noise_config (id, config_json) VALUES (1, ?)').bind(JSON.stringify(DEFAULT_CONFIG)),
    ...profiles.map((p, i) => db.prepare('INSERT INTO noise_profiles (orden, patron, nivel, db_esperado, medidas) VALUES (?, ?, ?, ?, ?)').bind(i + 1, p.patron, p.nivel, p.db_esperado, p.medidas)),
  ];
  let notices = 0;
  for (const a of site.acts) {
    const c = classify(a.nombre, profiles);
    writes.push(db.prepare("INSERT INTO activity_noise (activity_id, nivel, db_esperado, medidas, origen) VALUES (?, ?, ?, ?, 'regla')").bind(a.id, c.nivel, c.db_esperado, c.medidas));
    if (c.nivel !== 'alto' || a.dur === 0 || a.fin < site.today) continue;
    const limite = noticeDeadline(site.cal, a.inicio, DEFAULT_CONFIG.notice_lead_dh);
    // Faenas ya empezadas: el aviso se dio a tiempo (historia de la demo; respalda el expediente).
    const sent = a.inicio <= site.today;
    if (sent && !assumeSent) continue;
    writes.push(
      db
        .prepare('INSERT INTO notices (activity_id, fecha_envio_limite, estado, texto, enviado_at) VALUES (?, ?, ?, ?, ?)')
        .bind(a.id, limite, sent ? 'enviado' : 'pendiente', sent ? `Aviso a la comunidad: ${a.nombre} desde el ${fmtDate(a.inicio)}, ${horarioText(DEFAULT_CONFIG)}.` : null, sent ? Date.parse(`${limite}T12:00:00Z`) / 1000 : null),
    );
    notices++;
  }
  await db.batch(writes);
  await logEvent(db, now, 'system', 'site_classified', { activities: site.acts.length, notices });
}

// ---------- Ingesta y alertas ----------

export type NoiseInput = { sensor_id: string; ts: number; leq_10s: number; lmax: number | null };

export function parseNoise(body: unknown, now: number): NoiseInput | string {
  if (typeof body !== 'object' || body === null) return 'body must be a JSON object';
  const b = body as Record<string, unknown>;
  if (typeof b.sensor_id !== 'string' || !/^[\w-]{1,40}$/.test(b.sensor_id)) return 'sensor_id: 1-40 chars [A-Za-z0-9_-]';
  const ok = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 140;
  if (!ok(b.leq_10s)) return 'leq_10s: number 0-140';
  if (b.lmax != null && !ok(b.lmax)) return 'lmax: number 0-140';
  const ts = b.ts == null ? now : b.ts;
  if (typeof ts !== 'number' || Math.abs(ts - now) > 3600) return 'ts: unix seconds within 1 h of server time';
  return { sensor_id: b.sensor_id, ts: Math.floor(ts), leq_10s: b.leq_10s as number, lmax: (b.lmax as number | null) ?? null };
}

type AlertRow = { id: number; sensor_id: string; ts_inicio: number; ts_fin: number | null; leq_max: number; activity_id: number | null; capataz: string | null; fuera_horario: number; estado: string; escalado: number };

export type IngestResult = { minute_leq: number; over: boolean; action: string; alert_id: number | null } | null;

/** Guarda una muestra y aplica las reglas. Devuelve qué pasó con la alerta para que el llamador despierte al agente. */
export async function ingestNoise(db: D1Database, input: NoiseInput, now: number): Promise<IngestResult> {
  if (!(await db.prepare('SELECT 1 FROM sensors WHERE id = ?').bind(input.sensor_id).first())) return null;
  await db.prepare('INSERT INTO noise_samples (sensor_id, ts, leq_10s, lmax) VALUES (?, ?, ?, ?)').bind(input.sensor_id, input.ts, input.leq_10s, input.lmax).run();
  const site = await loadSite(db);
  const samples = (await db.prepare('SELECT ts, leq_10s, lmax FROM noise_samples WHERE sensor_id = ? AND ts > ? ORDER BY ts').bind(input.sensor_id, input.ts - 30 * 60).all<Sample>()).results;
  const minutes = minuteLeqs(samples, site.cfg.calibration_offset);
  const open = await db.prepare("SELECT * FROM noise_alerts WHERE sensor_id = ? AND estado = 'abierta' ORDER BY id DESC").bind(input.sensor_id).first<AlertRow>();
  const isWork = workHourAt(site);
  const e = evaluate(minutes, open ? { ts_inicio: open.ts_inicio, escalado: !!open.escalado } : null, site.cfg, isWork);
  const last = minutes.at(-1)!;
  const over = last.leq > limitAt(site.cfg, last.minute * 60, isWork(last.minute * 60));
  let alert_id = open?.id ?? null;
  if (e.action === 'open') {
    const act = activeNoisyActivity(site.noisy, site.today);
    const r = await db
      .prepare("INSERT INTO noise_alerts (sensor_id, ts_inicio, ts_fin, leq_max, activity_id, capataz, fuera_horario, estado) VALUES (?, ?, ?, ?, ?, ?, ?, 'abierta') RETURNING id")
      .bind(input.sensor_id, e.ts_inicio, input.ts, e.leq_max, act?.id ?? null, act && CAPATACES.includes(act.responsable_role as never) ? act.responsable_role : 'jefe_obra', e.offhours ? 1 : 0)
      .first<{ id: number }>();
    alert_id = r!.id;
    await logEvent(db, now, 'system', 'noise_alert_opened', { alert_id, leq_max: e.leq_max, minutos: e.minutes, fuera_horario: e.offhours, faena: act?.nombre ?? null });
  } else if (e.action === 'update' || e.action === 'escalate') {
    await db.prepare('UPDATE noise_alerts SET ts_fin = ?, leq_max = ?, escalado = escalado OR ? WHERE id = ?').bind(input.ts, e.leq_max, e.action === 'escalate' ? 1 : 0, open!.id).run();
    if (e.action === 'escalate') await logEvent(db, now, 'system', 'noise_alert_escalated', { alert_id, minutos: e.minutes, leq_max: e.leq_max });
  } else if (e.action === 'close') {
    await db.prepare("UPDATE noise_alerts SET estado = 'cerrada', ts_fin = ? WHERE id = ?").bind(input.ts, open!.id).run();
    await logEvent(db, now, 'system', 'noise_alert_closed', { alert_id, minutos: Math.round((input.ts - open!.ts_inicio) / 60) });
  }
  return { minute_leq: last.leq, over, action: e.action, alert_id };
}

/**
 * Simulación de demo: inyecta muestras de los últimos minutos a `level` dB en el primer sensor, como si hubiera ruido
 * sostenido, y pasa cada una por las mismas reglas que el ESP32. Queda marcado en la bitácora como simulado.
 */
export async function simulateNoise(db: D1Database, now: number, level = 82) {
  const sensor = await db.prepare('SELECT id FROM sensors ORDER BY id LIMIT 1').first<{ id: string }>();
  if (!sensor) return null;
  const { cfg } = await loadSite(db);
  const minutos = cfg.min_minutes + 1;
  let trigger: { alert_id: number; escalated: boolean } | null = null;
  for (let ts = now - minutos * 60, i = 0; ts <= now; ts += 10, i++) {
    const leq = level + [0, 1.5, -1.2][i % 3];
    const r = await ingestNoise(db, { sensor_id: sensor.id, ts, leq_10s: leq, lmax: leq + 6 }, now);
    if (r?.alert_id && (r.action === 'open' || r.action === 'escalate')) trigger = { alert_id: r.alert_id, escalated: r.action === 'escalate' };
  }
  // Si ya había una alerta abierta (p. ej. el ESP32 de noche), el agente igual la atiende.
  if (!trigger) {
    const open = await db.prepare("SELECT id FROM noise_alerts WHERE sensor_id = ? AND estado = 'abierta' ORDER BY id DESC").bind(sensor.id).first<{ id: number }>();
    if (open) trigger = { alert_id: open.id, escalated: false };
  }
  await logEvent(db, now, 'human', 'noise_simulated', { sensor_id: sensor.id, db: level, minutos, alert_id: trigger?.alert_id ?? null });
  return trigger;
}

/** contexto_alerta: serie de Leq de 1 min, faena, capataz y minutos sobre el límite. */
export async function alertContext(db: D1Database, alert_id: number) {
  const a = await db.prepare('SELECT * FROM noise_alerts WHERE id = ?').bind(alert_id).first<AlertRow>();
  if (!a) return { error: `alerta ${alert_id} no existe` };
  const site = await loadSite(db);
  const to = a.ts_fin ?? a.ts_inicio;
  const samples = (await db.prepare('SELECT ts, leq_10s, lmax FROM noise_samples WHERE sensor_id = ? AND ts BETWEEN ? AND ? ORDER BY ts').bind(a.sensor_id, a.ts_inicio - 600, to + 60).all<Sample>()).results;
  const minutes = minuteLeqs(samples, site.cfg.calibration_offset);
  const act = site.acts.find((x) => x.id === a.activity_id);
  const limite = limitAt(site.cfg, a.ts_inicio, !a.fuera_horario);
  return {
    alert_id,
    desde: hhmm(a.ts_inicio),
    hasta: hhmm(to),
    minutos_sobre_limite: Math.max(1, Math.round((to - a.ts_inicio) / 60)),
    leq_max_db: a.leq_max,
    limite_db: limite,
    fuera_horario: !!a.fuera_horario,
    horario_faenas: horarioText(site.cfg),
    escalado: !!a.escalado,
    escalar_a_los_min: site.cfg.escalate_min,
    faena: act ? { nombre: act.nombre, nivel: act.nivel, db_esperado: act.db_esperado, medidas_sugeridas: act.medidas } : null,
    capataz: a.capataz ? { rol: a.capataz, ...site.people.get(a.capataz) } : null,
    serie: minutes.map((m) => ({ hora: hhmm(m.minute * 60), leq: m.leq })),
  };
}

// ---------- Faenas ruidosas: hoy y lookahead ----------

export async function noisyToday(db: D1Database) {
  const site = await loadSite(db);
  return {
    hoy: fmtDate(site.today),
    horario_faenas: horarioText(site.cfg),
    faenas: site.acts
      .filter((a) => a.dur > 0 && a.inicio <= site.today && a.fin >= site.today && a.nivel !== 'bajo')
      .sort((a, b) => (b.db_esperado ?? 0) - (a.db_esperado ?? 0))
      .map((a) => ({ activity_id: a.id, faena: a.nombre, nivel: a.nivel, db_esperado: a.db_esperado, medidas_sugeridas: a.medidas, capataz: { rol: a.responsable_role, ...site.people.get(a.responsable_role) } })),
  };
}

/** listar_faenas_ruidosas: faenas de nivel alto que parten en los próximos `dias` días hábiles, con su plazo de aviso. */
export async function noisyLookahead(db: D1Database, dias = 15) {
  const site = await loadSite(db);
  const until = addWorkdays(site.cal, site.today, dias);
  const notices = new Map(
    (await db.prepare('SELECT id, activity_id, fecha_envio_limite, estado, enviado_at FROM notices').all<{ id: number; activity_id: number; fecha_envio_limite: string; estado: string; enviado_at: number | null }>()).results.map((n) => [n.activity_id, n]),
  );
  return {
    site,
    hoy: site.today,
    items: site.acts
      .filter((a) => a.nivel === 'alto' && a.dur > 0 && a.inicio > site.today && a.inicio <= until)
      .map((a) => {
        const n = notices.get(a.id);
        const limite = n?.fecha_envio_limite ?? noticeDeadline(site.cal, a.inicio, site.cfg.notice_lead_dh);
        return {
          activity_id: a.id,
          faena: a.nombre,
          inicio: a.inicio,
          db_esperado: a.db_esperado,
          medidas: a.medidas,
          aviso_limite: limite,
          dias_habiles_para_limite: workdaysBetween(site.cal, site.today, limite),
          aviso_estado: n?.estado ?? 'sin_aviso',
        };
      }),
  };
}

// ---------- Reclamos y expediente ----------

export async function createComplaint(db: D1Database, token: string, input: { texto: string; minutos_atras: number }, now: number) {
  const r = await db.prepare('SELECT id, nombre, tipo FROM receptors WHERE token = ?').bind(token).first<{ id: number; nombre: string; tipo: string }>();
  if (!r) return null;
  const ts = now - input.minutos_atras * 60;
  const c = await db.prepare("INSERT INTO complaints (receptor_id, ts_reportado, texto, estado) VALUES (?, ?, ?, 'nuevo') RETURNING id").bind(r.id, ts, input.texto || null).first<{ id: number }>();
  await logEvent(db, now, 'human', 'complaint_received', { complaint_id: c!.id, receptor: r.nombre, hora: hhmm(ts), texto: input.texto || null });
  return { complaint_id: c!.id, hora: hhmm(ts) };
}

export function parseComplaint(body: unknown): { texto: string; minutos_atras: number } | string {
  if (typeof body !== 'object' || body === null) return 'body must be a JSON object';
  const b = body as Record<string, unknown>;
  if (b.texto != null && (typeof b.texto !== 'string' || b.texto.length > 500)) return 'texto: string up to 500 chars';
  const m = b.minutos_atras ?? 0;
  if (!Number.isInteger(m) || (m as number) < 0 || (m as number) > 240) return 'minutos_atras: integer 0-240';
  return { texto: ((b.texto as string | undefined) ?? '').trim(), minutos_atras: m as number };
}

export type Dossier = {
  reclamo: { hora: string; texto: string | null; receptor: string; categoria?: string };
  medicion: { ventana: string; leq_max_db: number | null; leq_promedio_db: number | null; minutos_sobre_limite: number; limite_db: number; serie: { hora: string; leq: number }[]; sin_datos: boolean };
  faena: { nombre: string; nivel: string | null; db_esperado: number | null } | null;
  aviso_previo: { estado: string; enviado: string | null; fecha_limite: string; a_tiempo: boolean | null } | null;
  alertas: { desde: string; hasta: string; leq_max: number; escalado: boolean; capataz: string | null }[];
  medidas_registradas: { hora: string; a: string; mensaje: string }[];
};

/** Expediente puro a partir de los datos crudos (testeable sin D1). */
export function assembleDossier(input: {
  complaint: { ts_reportado: number; texto: string | null; receptor: string; categoria?: string };
  minutes: Minute[];
  limite: number;
  faena: Dossier['faena'];
  notice: { estado: string; enviado_at: number | null; fecha_envio_limite: string } | null;
  alerts: { ts_inicio: number; ts_fin: number | null; leq_max: number; escalado: number; capataz: string | null }[];
  measures: { ts: number; a: string; mensaje: string }[];
}): Dossier {
  const { complaint: c, minutes } = input;
  const leqs = minutes.map((m) => m.leq);
  const toDate = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 10);
  return {
    reclamo: { hora: hhmm(c.ts_reportado), texto: c.texto, receptor: c.receptor, categoria: c.categoria },
    medicion: {
      ventana: `${hhmm(c.ts_reportado - 1800)}–${hhmm(c.ts_reportado + 1800)}`,
      leq_max_db: leqs.length ? Math.max(...leqs) : null,
      leq_promedio_db: leqs.length ? Math.round(10 * Math.log10(leqs.reduce((s, l) => s + 10 ** (l / 10), 0) / leqs.length) * 10) / 10 : null,
      minutos_sobre_limite: minutes.filter((m) => m.leq > input.limite).length,
      limite_db: input.limite,
      serie: minutes.map((m) => ({ hora: hhmm(m.minute * 60), leq: m.leq })),
      sin_datos: !minutes.length,
    },
    faena: input.faena,
    aviso_previo: input.notice
      ? {
          estado: input.notice.estado,
          enviado: input.notice.enviado_at ? fmtDate(toDate(input.notice.enviado_at)) : null,
          fecha_limite: fmtDate(input.notice.fecha_envio_limite),
          a_tiempo: input.notice.enviado_at ? toDate(input.notice.enviado_at) <= input.notice.fecha_envio_limite : null,
        }
      : null,
    alertas: input.alerts.map((a) => ({ desde: hhmm(a.ts_inicio), hasta: hhmm(a.ts_fin ?? a.ts_inicio), leq_max: a.leq_max, escalado: !!a.escalado, capataz: a.capataz })),
    medidas_registradas: input.measures.map((m) => ({ hora: hhmm(m.ts), a: m.a, mensaje: m.mensaje })),
  };
}

/** armar_expediente: la evidencia alrededor de la hora del reclamo (±30 min). Queda guardada en el reclamo. */
export async function buildDossier(db: D1Database, complaint_id: number) {
  const c = await db
    .prepare('SELECT c.id, c.ts_reportado, c.texto, c.categoria, r.nombre AS receptor FROM complaints c JOIN receptors r ON r.id = c.receptor_id WHERE c.id = ?')
    .bind(complaint_id)
    .first<{ id: number; ts_reportado: number; texto: string | null; categoria: string; receptor: string }>();
  if (!c) return { error: `reclamo ${complaint_id} no existe` };
  const site = await loadSite(db);
  const from = c.ts_reportado - 1800;
  const to = c.ts_reportado + 1800;
  const samples = (await db.prepare('SELECT ts, leq_10s, lmax FROM noise_samples WHERE ts BETWEEN ? AND ? ORDER BY ts').bind(from, to).all<Sample>()).results;
  const act = activeNoisyActivity(site.noisy, site.today);
  const [notice, alerts, measures] = await db.batch([
    db.prepare('SELECT estado, enviado_at, fecha_envio_limite FROM notices WHERE activity_id = ?').bind(act?.id ?? -1),
    db.prepare('SELECT ts_inicio, ts_fin, leq_max, escalado, capataz FROM noise_alerts WHERE ts_inicio <= ? AND COALESCE(ts_fin, ts_inicio) >= ? ORDER BY ts_inicio').bind(to, from),
    db.prepare("SELECT ts, detail_json FROM events WHERE type IN ('notify_capataz','escalate_manager') AND ts BETWEEN ? AND ? ORDER BY ts").bind(from - 3600, to),
  ]);
  const dossier = assembleDossier({
    complaint: c,
    minutes: minuteLeqs(samples, site.cfg.calibration_offset),
    limite: limitAt(site.cfg, c.ts_reportado, workHourAt(site)(c.ts_reportado)),
    faena: act ? { nombre: act.nombre, nivel: act.nivel, db_esperado: act.db_esperado } : null,
    notice: (notice.results[0] as { estado: string; enviado_at: number | null; fecha_envio_limite: string } | undefined) ?? null,
    // capataz is stored as a role; the dossier shows the person, as the dashboard does.
    alerts: (alerts.results as { ts_inicio: number; ts_fin: number | null; leq_max: number; escalado: number; capataz: string | null }[]).map((a) => ({
      ...a,
      capataz: a.capataz ? site.people.get(a.capataz)?.nombre ?? a.capataz : null,
    })),
    measures: (measures.results as { ts: number; detail_json: string }[]).map((m) => {
      const d = JSON.parse(m.detail_json) as { a?: string; mensaje?: string };
      return { ts: m.ts, a: d.a ?? '', mensaje: d.mensaje ?? '' };
    }),
  });
  await db.prepare('UPDATE complaints SET expediente_json = ? WHERE id = ?').bind(JSON.stringify(dossier), complaint_id).run();
  return { complaint_id, expediente: dossier };
}

// ---------- Avisos internos (sin aprobación) ----------

/** notificar_capataz: aviso interno con medidas. Permitido sin aprobación (no sale de la obra). */
/** notificar_capataz: instrucción interna por WhatsApp (sin aprobación). Queda como tarea del día para que el jefe la marque. */
export async function notifyCapataz(db: D1Database, wa: SendWhatsApp, whatsappOf: (rol: string) => string | null, input: { rol: string; mensaje: string; alert_id?: number | null; agente: string }, now: number) {
  if (!CAPATACES.includes(input.rol as never)) return { ok: false as const, error: `rol ${input.rol} no es capataz (${CAPATACES.join(', ')})` };
  if (!input.mensaje.trim()) return { ok: false as const, error: 'mensaje vacío' };
  const p = await db.prepare('SELECT nombre FROM people WHERE rol = ?').bind(input.rol).first<{ nombre: string }>();
  const nombre = p?.nombre ?? input.rol;
  const sent = await wa({ to: whatsappOf(input.rol), a: nombre, body: input.mensaje });
  if (!sent.ok) return sent;
  const today = (await db.prepare('SELECT today FROM demo_state WHERE id = 1').first<{ today: string }>())?.today ?? '';
  await db.prepare('INSERT INTO tasks (fecha, ts, agente, responsable, texto) VALUES (?, ?, ?, ?, ?)').bind(today, now, input.agente, nombre, input.mensaje).run();
  await logEvent(db, now, 'agent', 'notify_capataz', { a: nombre, rol: input.rol, canal: sent.canal, prueba: sent.dryRun, alert_id: input.alert_id ?? null, mensaje: input.mensaje, message_id: sent.messageId });
  return { ok: true as const, message_id: sent.messageId, canal: sent.canal };
}

/** escalar_jefe_obra: solo si el código ya marcó la alerta como escalada (excedencia continua ≥ escalate_min). */
export async function escalateToManager(db: D1Database, send: SendMail, emails: EmailFor, input: { alert_id: number; mensaje: string }, now: number) {
  const a = await db.prepare('SELECT id, escalado, ts_inicio, ts_fin, leq_max FROM noise_alerts WHERE id = ?').bind(input.alert_id).first<{ id: number; escalado: number; ts_inicio: number; ts_fin: number | null; leq_max: number }>();
  if (!a) return { ok: false as const, error: `alerta ${input.alert_id} no existe` };
  if (!a.escalado) return { ok: false as const, error: 'la alerta aún no cumple el tiempo para escalar' };
  const to = emails('jefe_obra');
  if (!to) return { ok: false as const, error: 'DEMO_EMAIL_JEFE_OBRA no configurado' };
  const facts: [string, string][] = [
    ['Desde', hhmm(a.ts_inicio)],
    ['Minutos sobre el límite', String(Math.round(((a.ts_fin ?? now) - a.ts_inicio) / 60))],
    ['Leq máx (1 min)', `${a.leq_max} dB(A) aprox.`],
  ];
  const { messageId } = await send({ to, subject: 'Ruido sostenido sobre el límite: el capataz no ha podido bajarlo', textBody: [input.mensaje, '', ...facts.map(([k, v]) => `${k}: ${v}`)].join('\n'), html: { tag: { text: 'Alerta escalada', tone: 'red' }, title: 'Ruido sostenido sobre el límite', alert: `${a.leq_max} dB(A) aprox. · el capataz no ha podido bajarlo`, facts, paragraphs: input.mensaje.split(/\n+/), cta: { label: 'Ver la alerta en el panel', href: '/alertas' } } });
  await logEvent(db, now, 'agent', 'escalate_manager', { a: 'Jefe de obra', alert_id: a.id, mensaje: input.mensaje, message_id: messageId });
  return { ok: true as const, message_id: messageId };
}

/** notificar_jefe_terreno: el jefe de terreno queda informado de lo que el agente pidió o recomienda (interno). */
export async function notifyFieldManager(db: D1Database, send: SendMail, emails: EmailFor, input: { asunto: string; mensaje: string }, now: number) {
  if (!input.mensaje.trim()) return { ok: false as const, error: 'mensaje vacío' };
  const to = emails('jefe_terreno');
  if (!to) return { ok: false as const, error: 'DEMO_EMAIL_JEFE_TERRENO no configurado' };
  const p = await db.prepare("SELECT nombre FROM people WHERE rol = 'jefe_terreno'").first<{ nombre: string }>();
  const subject = input.asunto.trim().slice(0, 100) || 'Aviso del agente de obra';
  const { messageId } = await send({ to, subject: `${subject} (${p?.nombre ?? 'Jefe de terreno'})`, textBody: input.mensaje, html: { tag: { text: 'Para tu información', tone: 'graphite' }, title: subject, paragraphs: input.mensaje.split(/\n+/), cta: { label: 'Abrir el panel de la obra', href: '/' } } });
  await logEvent(db, now, 'agent', 'notify_jefe_terreno', { a: p?.nombre ?? 'Jefe de terreno', asunto: subject, mensaje: input.mensaje, message_id: messageId });
  return { ok: true as const, message_id: messageId };
}

// ---------- Propuestas (tabla proposals) ----------

export type NoticePlan = { notice_id: number; activity_id: number; faena: string; inicio: string; fecha_limite: string; texto: string };
export type ReplyPlan = { complaint_id: number; receptor_id: number; receptor: string; hora: string; texto: string };
export type ReclassifyPlan = { activity_id: number; faena: string; nivel_actual: NoiseLevel | null; nivel: NoiseLevel; db_esperado: number; motivo: string };
export type NoiseProposalKind = 'neighbor_notice' | 'complaint_reply' | 'reclassify';
type AnyPlan = NoticePlan | ReplyPlan | ReclassifyPlan;

const textOk = (t: string) => (t.trim() && t.length <= 1200 ? null : 'texto: 1-1200 chars');

async function insertProposal(db: D1Database, kind: NoiseProposalKind, plan: AnyPlan, now: number) {
  const r = await db
    .prepare("INSERT INTO proposals (kind, plan_json, token, status, created_at) VALUES (?, ?, ?, 'pending', ?) RETURNING id")
    .bind(kind, JSON.stringify(plan), crypto.randomUUID(), now)
    .first<{ id: number }>();
  await logEvent(db, now, 'agent', 'proposal_created', { proposal_id: r!.id, kind });
  return r!.id;
}

/** proponer_aviso_vecinos: el aviso queda propuesto; no sale hasta que el jefe de obra apruebe. */
export async function proposeNotice(db: D1Database, activity_id: number, texto: string, now: number) {
  const bad = textOk(texto);
  if (bad) return { ok: false as const, error: bad };
  const n = await db
    .prepare('SELECT n.id, n.estado, n.fecha_envio_limite, a.nombre, a.inicio FROM notices n JOIN gantt_activities a ON a.id = n.activity_id WHERE n.activity_id = ?')
    .bind(activity_id)
    .first<{ id: number; estado: string; fecha_envio_limite: string; nombre: string; inicio: string }>();
  if (!n) return { ok: false as const, error: `la actividad ${activity_id} no es una faena ruidosa con aviso` };
  if (n.estado !== 'pendiente') return { ok: false as const, error: `el aviso de esa faena ya está ${n.estado}` };
  const id = await insertProposal(db, 'neighbor_notice', { notice_id: n.id, activity_id, faena: n.nombre, inicio: n.inicio, fecha_limite: n.fecha_envio_limite, texto: texto.trim() }, now);
  await db.prepare("UPDATE notices SET estado = 'propuesto', texto = ? WHERE id = ?").bind(texto.trim(), n.id).run();
  return { ok: true as const, proposal_id: id };
}

/** proponer_respuesta_vecino: requiere el expediente armado. */
export async function proposeReply(db: D1Database, complaint_id: number, texto: string, now: number) {
  const bad = textOk(texto);
  if (bad) return { ok: false as const, error: bad };
  const c = await db
    .prepare('SELECT c.id, c.estado, c.expediente_json, c.ts_reportado, r.id AS receptor_id, r.nombre FROM complaints c JOIN receptors r ON r.id = c.receptor_id WHERE c.id = ?')
    .bind(complaint_id)
    .first<{ id: number; estado: string; expediente_json: string | null; ts_reportado: number; receptor_id: number; nombre: string }>();
  if (!c) return { ok: false as const, error: `reclamo ${complaint_id} no existe` };
  if (!c.expediente_json) return { ok: false as const, error: 'primero arma el expediente (armar_expediente)' };
  if (c.estado !== 'nuevo') return { ok: false as const, error: `el reclamo ya está ${c.estado}` };
  const id = await insertProposal(db, 'complaint_reply', { complaint_id, receptor_id: c.receptor_id, receptor: c.nombre, hora: hhmm(c.ts_reportado), texto: texto.trim() }, now);
  await db.prepare("UPDATE complaints SET estado = 'propuesto', respuesta = ? WHERE id = ?").bind(texto.trim(), complaint_id).run();
  return { ok: true as const, proposal_id: id };
}

/** proponer_reclasificacion: el agente sugiere, el jefe confirma (al aprobar se aplica con origen 'agente'). */
export async function proposeReclassify(db: D1Database, input: { activity_id: number; nivel: string; motivo: string }, now: number) {
  if (!['alto', 'medio', 'bajo'].includes(input.nivel)) return { ok: false as const, error: 'nivel: alto | medio | bajo' };
  const bad = textOk(input.motivo);
  if (bad) return { ok: false as const, error: bad };
  const a = await db.prepare('SELECT a.id, a.nombre, n.nivel FROM gantt_activities a LEFT JOIN activity_noise n ON n.activity_id = a.id WHERE a.id = ?').bind(input.activity_id).first<{ id: number; nombre: string; nivel: NoiseLevel | null }>();
  if (!a) return { ok: false as const, error: `actividad ${input.activity_id} no existe` };
  if (a.nivel === input.nivel) return { ok: false as const, error: 'ya tiene ese nivel' };
  const prof = DEFAULT_PROFILES.find((p) => p.nivel === input.nivel)!;
  const id = await insertProposal(db, 'reclassify', { activity_id: a.id, faena: a.nombre, nivel_actual: a.nivel, nivel: input.nivel as NoiseLevel, db_esperado: prof.db_esperado, motivo: input.motivo.trim() }, now);
  return { ok: true as const, proposal_id: id };
}

type PRow = { id: number; token: string; kind: NoiseProposalKind; plan_json: string; status: 'pending' | 'approved' | 'rejected'; created_at: number; decided_at: number | null; comment: string | null };

async function loadProposal(db: D1Database, key: 'token' | 'id', value: string | number) {
  const row = await db
    .prepare(`SELECT id, token, kind, plan_json, status, created_at, decided_at, comment FROM proposals WHERE ${key} = ?`)
    .bind(value)
    .first<PRow>();
  if (!row) return null;
  const { token, plan_json, ...rest } = row;
  return { token, view: { ...rest, plan: JSON.parse(plan_json) as AnyPlan } };
}

/** Vista para /approve/<token>; incluye el expediente si es una respuesta. null si el token no es de ruido. */
export async function getNoiseProposal(db: D1Database, key: 'token' | 'id', value: string | number) {
  const p = await loadProposal(db, key, value);
  if (!p) return null;
  let expediente: Dossier | null = null;
  if (p.view.kind === 'complaint_reply') {
    const c = await db.prepare('SELECT expediente_json FROM complaints WHERE id = ?').bind((p.view.plan as ReplyPlan).complaint_id).first<{ expediente_json: string | null }>();
    expediente = c?.expediente_json ? (JSON.parse(c.expediente_json) as Dossier) : null;
  }
  const plan = p.view.plan;
  const labels: { inicio?: string; fecha_limite?: string } = 'fecha_limite' in plan ? { inicio: fmtDate(plan.inicio), fecha_limite: fmtDate(plan.fecha_limite) } : {};
  return { ...p.view, labels, expediente };
}


export type Decision = { decision: 'approve' | 'reject'; comment: string | null };

export function parseDecision(body: unknown): Decision | string {
  if (typeof body !== 'object' || body === null) return 'body must be a JSON object';
  const b = body as Record<string, unknown>;
  if (b.decision !== 'approve' && b.decision !== 'reject') return 'decision: "approve" | "reject"';
  if (b.comment != null && (typeof b.comment !== 'string' || b.comment.length > 500)) return 'comment: string up to 500 chars';
  return { decision: b.decision, comment: (b.comment as string | null)?.trim() || null };
}

/** Decide una vez. Aprobar no envía nada: lo envía el agente (decision) con notificar_vecinos / notificar_municipio. */
/** Pendientes del jefe de obra, con todo lo necesario para decidir en la app. */
export async function pendingProposals(db: D1Database) {
  const ids = (await db.prepare("SELECT id FROM proposals WHERE status = 'pending' ORDER BY id").all<{ id: number }>()).results;
  return (await Promise.all(ids.map((r) => getNoiseProposal(db, 'id', r.id)))).filter((p) => p !== null);
}

export async function decideNoiseProposal(db: D1Database, key: 'token' | 'id', value: string | number, d: Decision, now: number) {
  const p = await loadProposal(db, key, value);
  if (!p) return { kind: 'not_found' as const };
  if (p.view.status !== 'pending') return { kind: 'already_decided' as const, status: p.view.status };
  const status = d.decision === 'approve' ? 'approved' : 'rejected';
  const claim = await db.prepare("UPDATE proposals SET status = ?, decided_at = ?, comment = ? WHERE id = ? AND status = 'pending'").bind(status, now, d.comment, p.view.id).run();
  if (claim.meta.changes !== 1) return { kind: 'already_decided' as const, status: 'decided' };
  const plan = p.view.plan;
  const ok = status === 'approved';
  if (p.view.kind === 'neighbor_notice') await db.prepare('UPDATE notices SET estado = ? WHERE id = ?').bind(ok ? 'aprobado' : 'pendiente', (plan as NoticePlan).notice_id).run();
  if (p.view.kind === 'complaint_reply' && !ok) await db.prepare("UPDATE complaints SET estado = 'nuevo' WHERE id = ?").bind((plan as ReplyPlan).complaint_id).run();
  if (p.view.kind === 'reclassify' && ok) {
    const c = plan as ReclassifyPlan;
    await db.prepare("UPDATE activity_noise SET nivel = ?, db_esperado = ?, origen = 'agente' WHERE activity_id = ?").bind(c.nivel, c.db_esperado, c.activity_id).run();
  }
  await logEvent(db, now, 'human', `proposal_${status}`, { proposal_id: p.view.id, kind: p.view.kind, comment: d.comment });
  return { kind: 'decided' as const, status, proposal_id: p.view.id, needs_sending: ok && p.view.kind !== 'reclassify' };
}

// ---------- Avisos externos (bloqueados sin aprobación) ----------

/** La regla: a vecinos y municipio solo sale lo que el jefe de obra aprobó. null = permitido. */
export function externalBlocked(p: { id: number; status: string; kind: string } | null, target: 'vecinos' | 'municipio'): string | null {
  if (!p) return 'proposal not found';
  if (p.status !== 'approved') return `proposal ${p.id} is ${p.status}: external notices need an approved proposal`;
  if (target === 'municipio' && p.kind !== 'neighbor_notice') return `proposal ${p.id} (${p.kind}) no se envía al municipio`;
  if (target === 'vecinos' && p.kind === 'reclassify') return `proposal ${p.id} es interna`;
  return null;
}

/**
 * notificar_vecinos / notificar_municipio. El texto es el aprobado (el modelo no lo puede cambiar) y los
 * destinatarios salen de la propuesta. Cada receptor recibe su enlace /vecino/<token>.
 */
export async function notifyExternal(db: D1Database, send: SendMail, emails: EmailFor, input: { proposal_id: number; target: 'vecinos' | 'municipio' }, appUrl: string, now: number) {
  const p = await loadProposal(db, 'id', input.proposal_id);
  const blocked = externalBlocked(p?.view ?? null, input.target);
  const to = emails(input.target);
  const reason = blocked ?? (to ? null : `DEMO_EMAIL_${input.target.toUpperCase()} no configurado`);
  const type = input.target === 'vecinos' ? 'notify_neighbors' : 'notify_municipality';
  if (reason) {
    await logEvent(db, now, 'system', 'notification_blocked', { type, proposal_id: input.proposal_id, reason });
    return { ok: false as const, error: reason };
  }
  const plan = p!.view.plan;
  const base = appUrl.replace(/\/$/, '');
  const cfg = await getConfig(db);
  if (p!.view.kind === 'neighbor_notice') {
    const n = plan as NoticePlan;
    const receptors = (
      await db.prepare(input.target === 'vecinos' ? "SELECT id, nombre, token FROM receptors WHERE tipo != 'municipio' AND token IS NOT NULL" : "SELECT id, nombre, token FROM receptors WHERE tipo = 'municipio'").all<{ id: number; nombre: string; token: string }>()
    ).results;
    const facts: [string, string][] = [['Faena', n.faena], ['Desde', fmtDate(n.inicio)], ['Horario', horarioText(cfg)]];
    for (const r of receptors) {
      const subject = input.target === 'vecinos' ? `Aviso de la obra Edificio Mirador Los Aromos: ${n.faena}` : `Programa de información a la comunidad: ${n.faena}`;
      await send({ to: to!, subject: `${subject} (${r.nombre})`, textBody: [n.texto, '', ...facts.map(([k, v]) => `${k}: ${v}`), '', `Calendario de la obra y reportar ruido: ${base}/vecino/${r.token}`].join('\n'), html: { audience: 'external', tag: input.target === 'vecinos' ? { text: 'Aviso a vecinos', tone: 'yellow' } : { text: 'Información a la comunidad', tone: 'graphite' }, title: input.target === 'vecinos' ? `Próxima faena: ${n.faena}` : subject, paragraphs: n.texto.split(/\n+/), facts, cta: { label: 'Ver calendario y reportar ruido', href: `${base}/vecino/${r.token}` }, note: 'Las fechas pueden ajustarse según el avance de la obra; cualquier cambio se informará por este medio.' } });
    }
    if (input.target === 'vecinos') await db.prepare("UPDATE notices SET estado = 'enviado', enviado_at = ? WHERE id = ?").bind(now, n.notice_id).run();
    await logEvent(db, now, 'agent', type, { proposal_id: p!.view.id, faena: n.faena, receptores: receptors.length });
    return { ok: true as const, receptores: receptors.length };
  }
  const r = plan as ReplyPlan;
  const rec = await db.prepare('SELECT nombre, token FROM receptors WHERE id = ?').bind(r.receptor_id).first<{ nombre: string; token: string }>();
  const subject = `Respuesta a su reporte de las ${r.hora}`;
  // Reclamos del QR no tienen página propia: se enlaza la página pública de la obra.
  const href = rec?.token ? `${base}/vecino/${rec.token}` : `${base}/comunidad`;
  await send({ to: to!, subject: `${subject} (${rec?.nombre})`, textBody: `${r.texto}\n\n${href}`, html: { audience: 'external', tag: { text: 'Respuesta a su reporte', tone: 'green' }, title: subject, paragraphs: r.texto.split(/\n+/), cta: { label: 'Ver información de la obra', href } } });
  await db.prepare("UPDATE complaints SET estado = 'respondido' WHERE id = ?").bind(r.complaint_id).run();
  await logEvent(db, now, 'agent', type, { proposal_id: p!.view.id, receptor: r.receptor });
  return { ok: true as const, receptores: 1 };
}

// ---------- Páginas: vecino, panel, operador ----------

export async function getNeighborView(db: D1Database, token: string) {
  const r = await db.prepare('SELECT id, nombre, tipo FROM receptors WHERE token = ?').bind(token).first<{ id: number; nombre: string; tipo: string }>();
  if (!r) return null;
  const site = await loadSite(db);
  const until = addWorkdays(site.cal, site.today, 15);
  const [notices, mine] = await db.batch([
    db.prepare("SELECT n.texto, n.enviado_at, a.nombre FROM notices n JOIN gantt_activities a ON a.id = n.activity_id WHERE n.estado = 'enviado' ORDER BY n.enviado_at DESC LIMIT 5"),
    db.prepare('SELECT id, ts_reportado, texto, estado, respuesta FROM complaints WHERE receptor_id = ? ORDER BY id DESC LIMIT 5').bind(r.id),
  ]);
  const { id: _id, ...who } = r;
  return {
    receptor: who,
    hoy: fmtDate(site.today),
    horario: horarioText(site.cfg),
    calendario: site.acts
      .filter((a) => a.dur > 0 && a.nivel !== 'bajo' && a.inicio <= until && a.fin >= site.today)
      .sort((a, b) => a.inicio.localeCompare(b.inicio))
      .map((a) => ({ faena: a.nombre, desde: fmtDate(a.inicio), hasta: fmtDate(a.fin), en_curso: a.inicio <= site.today, nivel: a.nivel })),
    avisos: (notices.results as { texto: string; enviado_at: number; nombre: string }[]).map((n) => ({ faena: n.nombre, texto: n.texto })),
    mis_reportes: (mine.results as { id: number; ts_reportado: number; texto: string | null; estado: string; respuesta: string | null }[]).map((c) => ({ ...c, hora: hhmm(c.ts_reportado), respuesta: c.estado === 'respondido' ? c.respuesta : null })),
  };
}

export async function getNoiseDashboard(db: D1Database, now: number) {
  const site = await loadSite(db);
  const isWork = workHourAt(site);
  const [samples, alerts, complaints, sensors, receptors, events, pending, insights, notices] = await db.batch([
    db.prepare('SELECT sensor_id, ts, leq_10s, lmax FROM noise_samples WHERE ts > ? ORDER BY ts').bind(now - 3600),
    db.prepare('SELECT a.*, g.nombre AS faena FROM noise_alerts a LEFT JOIN gantt_activities g ON g.id = a.activity_id WHERE a.ts_inicio > ? ORDER BY a.id DESC LIMIT 10').bind(now - 86400),
    db.prepare('SELECT c.id, c.ts_reportado, c.texto, c.estado, c.categoria, r.nombre AS receptor FROM complaints c JOIN receptors r ON r.id = c.receptor_id ORDER BY c.id DESC LIMIT 10'),
    db.prepare('SELECT id, nombre, lat, lng FROM sensors'),
    db.prepare('SELECT id, nombre, tipo, lat, lng FROM receptors WHERE token IS NOT NULL'),
    db.prepare('SELECT id, ts, actor, type, detail_json FROM events ORDER BY id DESC LIMIT 30'),
    db.prepare("SELECT id, kind, created_at FROM proposals WHERE status = 'pending' ORDER BY id DESC"),
    db.prepare('SELECT id, ts, agente, titulo, hallazgo, recomendacion FROM insights ORDER BY id DESC LIMIT 3'),
    db.prepare('SELECT n.id, n.activity_id, n.fecha_envio_limite, n.estado, n.enviado_at, a.nombre, a.inicio FROM notices n JOIN gantt_activities a ON a.id = n.activity_id WHERE a.inicio > ? ORDER BY n.fecha_envio_limite LIMIT 6').bind(site.today),
  ]);
  const ss = samples.results as (Sample & { sensor_id: string })[];
  const minutes = minuteLeqs(ss, site.cfg.calibration_offset);
  const last = ss.at(-1);
  const act = activeNoisyActivity(site.noisy, site.today);
  const capataz = act ? site.people.get(act.responsable_role) : undefined;
  return {
    today: site.today,
    today_label: fmtDate(site.today),
    config: { threshold_db: site.cfg.threshold_db, offhours_db: site.cfg.offhours_db, night_db: site.cfg.night_db, limite: limitAt(site.cfg, now, isWork(now)), calibration_offset: site.cfg.calibration_offset, min_minutes: site.cfg.min_minutes, escalate_min: site.cfg.escalate_min, horario: horarioText(site.cfg), en_horario: isWork(now) },
    live: last ? { ts: last.ts, hora: hhmm(last.ts), leq_10s: Math.round((last.leq_10s + site.cfg.calibration_offset) * 10) / 10, leq_1min: minutes.at(-1)?.leq ?? null, stale: now - last.ts > 60 } : null,
    series: minutes.map((m) => ({ minute: m.minute, hora: hhmm(m.minute * 60), leq: m.leq, limite: limitAt(site.cfg, m.minute * 60, isWork(m.minute * 60)) })),
    active: act ? { id: act.id, nombre: act.nombre, db_esperado: act.db_esperado, capataz: capataz ? `${capataz.nombre} (${capataz.cargo})` : null } : null,
    notices: (notices.results as { id: number; activity_id: number; fecha_envio_limite: string; estado: string; enviado_at: number | null; nombre: string; inicio: string }[]).map((n) => {
      const d = workdaysBetween(site.cal, site.today, n.fecha_envio_limite);
      return { id: n.id, faena: n.nombre, inicio: fmtDate(n.inicio), limite: fmtDate(n.fecha_envio_limite), dias_habiles: d, estado: n.estado, vence_hoy: d === 0 && n.estado !== 'enviado', vencido: d < 0 && n.estado !== 'enviado' };
    }),
    alerts: (alerts.results as (AlertRow & { faena: string | null })[]).map((a) => ({ id: a.id, desde: hhmm(a.ts_inicio), hasta: a.ts_fin ? hhmm(a.ts_fin) : null, leq_max: a.leq_max, faena: a.faena, capataz: a.capataz ? site.people.get(a.capataz)?.nombre ?? a.capataz : null, estado: a.estado, escalado: !!a.escalado, fuera_horario: !!a.fuera_horario })),
    complaints: (complaints.results as { id: number; ts_reportado: number; texto: string | null; estado: string; categoria: string; receptor: string }[]).map((c) => ({ ...c, hora: hhmm(c.ts_reportado) })),
    map: { site: { lat: -33.4569, lng: -70.5975 }, sensors: sensors.results as { id: string; nombre: string; lat: number; lng: number }[], receptors: receptors.results as { id: number; nombre: string; tipo: string; lat: number; lng: number }[] },
    clima: climateSummary(),
    pending_proposals: pending.results as { id: number; kind: string; created_at: number }[],
    insights: (insights.results as { id: number; ts: number; agente: string; titulo: string; hallazgo: string; recomendacion: string }[]).map((i) => ({ ...i, hora: hhmm(i.ts) })),
    events: (events.results as { id: number; ts: number; actor: string; type: string; detail_json: string }[]).map(({ detail_json, ...e }) => ({ ...e, hora: hhmm(e.ts), detail: JSON.parse(detail_json) as Record<string, unknown> })),
  };
}

export async function advanceDay(db: D1Database, now: number) {
  const site = await loadSite(db);
  const next = addWorkdays(site.cal, site.today, 1);
  await db.prepare('UPDATE demo_state SET today = ? WHERE id = 1').bind(next).run();
  await logEvent(db, now, 'system', 'day_advanced', { from: site.today, to: next });
  return { today: next, today_label: fmtDate(next) };
}

/** Enlaces /vecino de cada receptor (solo operador: el token es la credencial). */
export async function neighborLinks(db: D1Database, appUrl: string) {
  const rows = (await db.prepare('SELECT nombre, tipo, token FROM receptors WHERE token IS NOT NULL ORDER BY id').all<{ nombre: string; tipo: string; token: string }>()).results;
  return rows.map(({ token, ...r }) => ({ ...r, url: `${appUrl.replace(/\/$/, '')}/vecino/${token}` }));
}

/** El jefe de obra ajusta umbral, calibración y tiempos (queda en events). */
export function parseConfigPatch(body: unknown): Partial<NoiseConfig> | string {
  if (typeof body !== 'object' || body === null) return 'body must be a JSON object';
  const b = body as Record<string, unknown>;
  const out: Partial<NoiseConfig> = {};
  const num = (k: 'threshold_db' | 'offhours_db' | 'night_db' | 'calibration_offset' | 'min_minutes' | 'escalate_min', lo: number, hi: number) => {
    if (b[k] == null) return null;
    if (typeof b[k] !== 'number' || !Number.isFinite(b[k]) || (b[k] as number) < lo || (b[k] as number) > hi) return `${k}: number ${lo}..${hi}`;
    out[k] = b[k] as number;
    return null;
  };
  if (b.auto_mode != null) {
    if (typeof b.auto_mode !== 'boolean') return 'auto_mode: boolean';
    out.auto_mode = b.auto_mode;
  }
  if (b.agents_off != null) {
    const ids = ['ruido', 'comunidad', 'clima', 'reportes'];
    if (!Array.isArray(b.agents_off) || !b.agents_off.every((a) => ids.includes(a as string))) return `agents_off: lista de ${ids.join(' | ')}`;
    out.agents_off = [...new Set(b.agents_off as string[])];
  }
  return num('threshold_db', 30, 100) ?? num('offhours_db', 30, 100) ?? num('night_db', 30, 100) ?? num('calibration_offset', -40, 40) ?? num('min_minutes', 1, 30) ?? num('escalate_min', 1, 120) ?? out;
}

export async function patchConfig(db: D1Database, patch: Partial<NoiseConfig>, now: number) {
  const cfg = { ...(await getConfig(db)), ...patch };
  await db.prepare('INSERT OR REPLACE INTO noise_config (id, config_json) VALUES (1, ?)').bind(JSON.stringify(cfg)).run();
  await logEvent(db, now, 'human', 'config_changed', patch);
  return cfg;
}

export async function markFalseAlarm(db: D1Database, alert_id: number, now: number) {
  const r = await db.prepare("UPDATE noise_alerts SET estado = 'falsa_alarma' WHERE id = ?").bind(alert_id).run();
  if (r.meta.changes !== 1) return false;
  await logEvent(db, now, 'human', 'false_alarm', { alert_id });
  return true;
}


// ---------- Vistas del dashboard de admin ----------

/** Todas las faenas de la Gantt con su nivel de ruido, responsable y estado del aviso. */
export async function getGanttView(db: D1Database) {
  const site = await loadSite(db);
  const notices = (await db.prepare('SELECT activity_id, fecha_envio_limite, estado FROM notices').all<{ activity_id: number; fecha_envio_limite: string; estado: string }>()).results;
  const byAct = new Map(notices.map((n) => [n.activity_id, n]));
  return {
    inicio_obra: site.acts.reduce((m, a) => (a.inicio < m ? a.inicio : m), site.today),
    today: site.today,
    today_label: fmtDate(site.today),
    activities: site.acts.map((a) => {
      const n = byAct.get(a.id);
      return {
        id: a.id,
        edt: a.edt,
        nombre: a.nombre,
        hito: a.dur === 0,
        dur: a.dur,
        inicio: fmtDate(a.inicio),
        fin: fmtDate(a.fin),
        inicio_iso: a.inicio,
        fin_iso: a.fin,
        estado: a.fin < site.today ? ('terminada' as const) : a.inicio <= site.today ? ('en_curso' as const) : ('por_venir' as const),
        critica: !!a.critica,
        nivel: a.nivel,
        db_esperado: a.db_esperado,
        origen: a.origen,
        responsable: site.people.get(a.responsable_role)?.nombre ?? a.responsable_role,
        aviso: n ? { limite: fmtDate(n.fecha_envio_limite), limite_iso: n.fecha_envio_limite, estado: n.estado, dias_habiles: workdaysBetween(site.cal, site.today, n.fecha_envio_limite) } : null,
      };
    }),
  };
}

/** Historial de alertas y reclamos (con expediente y respuesta). */
export async function getHistory(db: D1Database) {
  const site = await loadSite(db);
  const [alerts, complaints] = await db.batch([
    db.prepare('SELECT a.*, g.nombre AS faena FROM noise_alerts a LEFT JOIN gantt_activities g ON g.id = a.activity_id ORDER BY a.id DESC LIMIT 100'),
    db.prepare('SELECT c.id, c.ts_reportado, c.texto, c.estado, c.categoria, c.respuesta, c.expediente_json, r.nombre AS receptor FROM complaints c JOIN receptors r ON r.id = c.receptor_id ORDER BY c.id DESC LIMIT 100'),
  ]);
  return {
    alerts: (alerts.results as (AlertRow & { faena: string | null })[]).map((a) => ({
      id: a.id, fecha: fmtTs(a.ts_inicio), desde: hhmm(a.ts_inicio), hasta: a.ts_fin ? hhmm(a.ts_fin) : null,
      minutos: a.ts_fin ? Math.round((a.ts_fin - a.ts_inicio) / 60) : null, leq_max: a.leq_max, faena: a.faena,
      capataz: a.capataz ? site.people.get(a.capataz)?.nombre ?? a.capataz : null, estado: a.estado, escalado: !!a.escalado, fuera_horario: !!a.fuera_horario,
    })),
    complaints: (complaints.results as { id: number; ts_reportado: number; texto: string | null; estado: string; categoria: string; respuesta: string | null; expediente_json: string | null; receptor: string }[]).map(
      ({ expediente_json, ...c }) => ({ ...c, fecha: fmtTs(c.ts_reportado), hora: hhmm(c.ts_reportado), expediente: expediente_json ? (JSON.parse(expediente_json) as Dossier) : null }),
    ),
  };
}

/** Bitácora completa (más reciente primero). */
/** Bitácora, más nuevo primero. `since` = solo eventos con id mayor (avisos en vivo del panel; lee pocas filas por la PK). */
export async function getEventLog(db: D1Database, limit = 200, since = 0) {
  const rows = (await db.prepare('SELECT id, ts, actor, type, detail_json FROM events WHERE id > ? ORDER BY id DESC LIMIT ?').bind(since, limit).all<{ id: number; ts: number; actor: string; type: string; detail_json: string }>()).results;
  return rows.map(({ detail_json, ...e }) => ({ ...e, fecha: fmtTs(e.ts), hora: hhmm(e.ts), detail: JSON.parse(detail_json) as Record<string, unknown> }));
}

/** Fecha real corta (America/Santiago) para historiales: '19-dic'. */
const fmtTs = (ts: number) => new Date(ts * 1000).toLocaleDateString('es-CL', { day: 'numeric', month: 'short', timeZone: 'America/Santiago' }).replace(/\.$/, '').replace(' ', '-');

// ---------- Tendencias e insights ----------

/** Inicio (ts) del día local de `now`. */
export const localDayStart = (now: number) => now - (now % 60) - localMinuteOfDay(now) * 60;

/**
 * Historia sintética para la demo: los 3 días reales anteriores, una muestra por minuto de 08:00 a 18:00, base bajo el
 * límite y 08:30–10:00 sobre el límite (la pilotera parte con todo). Una alerta cerrada y escalada por día.
 */
export async function seedTrendHistory(db: D1Database, now: number) {
  const site = await loadSite(db);
  const act = activeNoisyActivity(site.noisy, site.today);
  const off = DEFAULT_CONFIG.calibration_offset;
  const writes: D1PreparedStatement[] = [];
  for (let k = 1; k <= 3; k++) {
    const start = localDayStart(now) - k * 86400 + 8 * 3600;
    writes.push(
      db
        .prepare(
          `INSERT INTO noise_samples (sensor_id, ts, leq_10s, lmax)
           WITH RECURSIVE m(i) AS (SELECT 0 UNION ALL SELECT i + 1 FROM m WHERE i < 599)
           SELECT 'cierro-norte', ? + i * 60,
             CASE WHEN i BETWEEN 30 AND 119 THEN 66 + (abs(random()) % 40) / 10.0 ELSE 52 + (abs(random()) % 60) / 10.0 END - ?, NULL FROM m`,
        )
        .bind(start, off),
      db
        .prepare("INSERT INTO noise_alerts (sensor_id, ts_inicio, ts_fin, leq_max, activity_id, capataz, fuera_horario, estado, escalado) VALUES ('cierro-norte', ?, ?, ?, ?, ?, 0, 'cerrada', 1)")
        .bind(start + 30 * 60, start + 120 * 60, 69 + k / 10, act?.id ?? null, act?.responsable_role ?? 'jefe_obra'),
    );
  }
  await db.batch(writes);
}

/** tendencias_ruido: franjas horarias que se repiten sobre el límite en los últimos días, con la faena y su holgura. */
export async function trendReview(db: D1Database, now: number) {
  const site = await loadSite(db);
  const today0 = localDayStart(now);
  const samples = (await db.prepare('SELECT ts, leq_10s, lmax FROM noise_samples WHERE ts BETWEEN ? AND ? ORDER BY ts').bind(today0 - 4 * 86400, today0 - 1).all<Sample>()).results;
  const minutes = minuteLeqs(samples, site.cfg.calibration_offset);
  const [h0, h1] = site.cfg.horario.lv.map((m) => Math.floor(m / 60));
  const stats = hourlyStats(minutes, site.cfg.threshold_db, h0, h1);
  // Días reales → días de obra del reloj simulado (el más reciente es ayer hábil).
  const realDays = [...new Set(stats.map((s) => s.day))].sort().reverse();
  const label = (d: string) => fmtDate(addWorkdays(site.cal, site.today, -(realDays.indexOf(d) + 1)));
  const act = site.acts.find((a) => a.id === activeNoisyActivity(site.noisy, site.today)?.id);
  const cap = act ? site.people.get(act.responsable_role) : undefined;
  return {
    hoy: fmtDate(site.today),
    dias_analizados: realDays.map(label).reverse(),
    limite_db: site.cfg.threshold_db,
    horario_faenas: horarioText(site.cfg),
    patrones: findPatterns(stats).map((p) => ({
      franja: `${p.desde}:00–${p.hasta}:00`,
      dias: p.dias.map(label),
      minutos_sobre_limite: p.minutos_sobre,
      leq_franja_db: p.leq,
      por_dia: p.por_dia.map((d) => ({ dia: label(d.day), minutos_sobre_limite: d.minutos_sobre, leq_db: d.leq })),
    })),
    por_hora: hourlyMeans(stats),
    faena_en_curso: act
      ? { activity_id: act.id, nombre: act.nombre, desde: fmtDate(act.inicio), hasta: fmtDate(act.fin), db_esperado: act.db_esperado, medidas: act.medidas, ruta_critica: !!act.critica, holgura_dias_habiles: act.holgura, capataz: cap ? `${cap.nombre} (${cap.cargo})` : act.responsable_role }
      : null,
  };
}

/** Leq promedio por hora en todos los días (para que el agente vea qué franjas son tranquilas). */
const hourlyMeans = (stats: HourStat[]) =>
  [...new Set(stats.map((s) => s.hour))].sort((a, b) => a - b).map((h) => {
    const rs = stats.filter((s) => s.hour === h);
    return { hora: `${h}:00`, leq_db: Math.round(10 * Math.log10(rs.reduce((e, r) => e + 10 ** (r.leq / 10), 0) / rs.length) * 10) / 10, minutos_sobre_limite_sumando_dias: rs.reduce((n, r) => n + r.over, 0) };
  });

export async function recordInsight(db: D1Database, input: { agente: string; titulo: string; hallazgo: string; recomendacion: string }, now: number) {
  const t = input.titulo.trim().slice(0, 120);
  if (!t || !input.hallazgo.trim() || !input.recomendacion.trim()) return { ok: false, error: 'titulo, hallazgo y recomendacion son obligatorios' };
  const r = await db.prepare('INSERT INTO insights (ts, agente, titulo, hallazgo, recomendacion) VALUES (?, ?, ?, ?, ?) RETURNING id').bind(now, input.agente, t, input.hallazgo.trim().slice(0, 800), input.recomendacion.trim().slice(0, 800)).first<{ id: number }>();
  await logEvent(db, now, 'agent', 'insight_recorded', { insight_id: r!.id, agente: input.agente, titulo: t });
  return { ok: true, insight_id: r!.id };
}
