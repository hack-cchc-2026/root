// Operación diaria del jefe de obra: tareas del día (lo que los agentes pidieron al capataz) y reporte diario al jefe de terreno.
// Los números del reporte salen de aquí; el agente solo escribe el resumen.
import type { SendMail } from '../mail/send.ts';
import { classifyAndPlan, fmtDate, getConfig, hhmm, loadSite, localDayStart, logEvent, type EmailFor } from './noise.ts';
import { parseGanttText, scheduleGantt } from './gantt-import.ts';
import { ganttTasks } from './gantt-tasks.ts';

export const TASK_STATES = ['pendiente', 'cumplida', 'no_cumplida'] as const;
type TaskState = (typeof TASK_STATES)[number];
type TaskRow = { id: number; fecha: string; ts: number; agente: string; responsable: string; texto: string; estado: TaskState; nota: string | null; updated_at: number | null };

const demoToday = async (db: D1Database) => (await db.prepare('SELECT today FROM demo_state WHERE id = 1').first<{ today: string }>())?.today ?? '';

/**
 * Tareas del jefe de obra según la Gantt para el día de la obra (agente = 'gantt'). Se rehacen las pendientes;
 * las ya marcadas se conservan. Se llama al reiniciar, al avanzar el día y al importar una Gantt.
 */
export async function syncGanttTasks(db: D1Database, now: number) {
  const site = await loadSite(db);
  const notices = (
    await db.prepare('SELECT a.nombre AS faena, n.fecha_envio_limite AS limite, n.estado FROM notices n JOIN gantt_activities a ON a.id = n.activity_id').all<{ faena: string; limite: string; estado: string }>()
  ).results;
  const textos = ganttTasks(site.today, site.cal, site.acts, notices, fmtDate);
  const jefe = site.people.get('jefe_obra')?.nombre ?? 'Jefe de obra';
  await db.batch([
    db.prepare("DELETE FROM tasks WHERE agente = 'gantt' AND fecha = ? AND estado = 'pendiente'").bind(site.today),
    ...textos.map((t) =>
      db
        .prepare("INSERT INTO tasks (fecha, ts, agente, responsable, texto) SELECT ?, ?, 'gantt', ?, ? WHERE NOT EXISTS (SELECT 1 FROM tasks WHERE agente = 'gantt' AND fecha = ? AND texto = ?)")
        .bind(site.today, now, jefe, t, site.today, t),
    ),
  ]);
  return textos.length;
}

/**
 * Reemplaza la Gantt de la obra por la importada: actividades, precedencias, clasificación de ruido, avisos y tareas
 * de la Gantt. Conserva configuración, contactos, mediciones, alertas y reclamos (las alertas quedan sin faena).
 */
export async function importGantt(db: D1Database, body: unknown, now: number) {
  const b = (typeof body === 'object' && body ? body : {}) as { texto?: unknown; inicio?: unknown };
  const rows = parseGanttText(typeof b.texto === 'string' ? b.texto : '');
  if (typeof rows === 'string') return rows;
  const holidays = (await db.prepare('SELECT fecha FROM holidays').all<{ fecha: string }>()).results.map((h) => h.fecha);
  const s = scheduleGantt(rows, typeof b.inicio === 'string' ? b.inicio : '', holidays);
  if (typeof s === 'string') return s;
  const cfg = await getConfig(db);
  const today = (await db.prepare('SELECT today FROM demo_state WHERE id = 1').first<{ today: string }>())?.today ?? '';
  const start = s.acts.reduce((m, a) => (a.inicio < m ? a.inicio : m), s.termino);
  await db.batch([
    db.prepare('UPDATE noise_alerts SET activity_id = NULL'),
    db.prepare("DELETE FROM proposals WHERE status = 'pending' AND kind IN ('neighbor_notice', 'reclassify')"),
    db.prepare('DELETE FROM notices'),
    db.prepare('DELETE FROM activity_noise'),
    db.prepare('DELETE FROM noise_profiles'),
    db.prepare('DELETE FROM gantt_deps'),
    db.prepare('DELETE FROM gantt_activities'),
    db.prepare("DELETE FROM tasks WHERE agente = 'gantt'"),
    ...s.acts.map((a) =>
      db
        .prepare('INSERT INTO gantt_activities (id, edt, nombre, dur, inicio, fin, critica, holgura, responsable_role) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(a.id, a.edt, a.nombre, a.dur, a.inicio, a.fin, a.critica ? 1 : 0, a.holgura, a.responsable_role),
    ),
    ...s.deps.map((d) => db.prepare('INSERT INTO gantt_deps (pred, succ, lag) VALUES (?, ?, ?)').bind(d.pred, d.succ, d.lag)),
    // Si el día de la obra queda fuera del nuevo programa, parte en el inicio.
    ...(today >= start && today <= s.termino ? [] : [db.prepare('UPDATE demo_state SET today = ? WHERE id = 1').bind(start)]),
  ]);
  await classifyAndPlan(db, now, { assumeSent: false });
  await db.prepare('INSERT OR REPLACE INTO noise_config (id, config_json) VALUES (1, ?)').bind(JSON.stringify(cfg)).run(); // classifyAndPlan la deja por defecto
  const tareas = await syncGanttTasks(db, now);
  const summary = { actividades: s.acts.length, dependencias: s.deps.length, inicio: start, termino: s.termino, criticas: s.acts.filter((a) => a.critica).length, tareas_hoy: tareas };
  await logEvent(db, now, 'human', 'gantt_imported', summary);
  return summary;
}

export async function listTasks(db: D1Database, fecha?: string) {
  const f = fecha && /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : await demoToday(db);
  const rows = (await db.prepare('SELECT * FROM tasks WHERE fecha = ? ORDER BY id').bind(f).all<TaskRow>()).results;
  return { fecha: f, fecha_label: f ? fmtDate(f) : '', tasks: rows.map((t) => ({ ...t, hora: hhmm(t.ts) })) };
}

export function parseTaskPatch(body: unknown): { estado: TaskState; nota: string | null } | string {
  if (typeof body !== 'object' || body === null) return 'body must be a JSON object';
  const b = body as Record<string, unknown>;
  if (!TASK_STATES.includes(b.estado as TaskState)) return `estado: ${TASK_STATES.join(' | ')}`;
  if (b.nota != null && (typeof b.nota !== 'string' || b.nota.length > 300)) return 'nota: hasta 300 caracteres';
  return { estado: b.estado as TaskState, nota: typeof b.nota === 'string' && b.nota.trim() ? b.nota.trim() : null };
}

export async function patchTask(db: D1Database, id: number, patch: { estado: TaskState; nota: string | null }, now: number) {
  const r = await db.prepare('UPDATE tasks SET estado = ?, nota = ?, updated_at = ? WHERE id = ? RETURNING responsable, texto').bind(patch.estado, patch.nota, now, id).first<{ responsable: string; texto: string }>();
  if (!r) return null;
  await logEvent(db, now, 'human', 'task_updated', { task_id: id, estado: patch.estado, responsable: r.responsable, nota: patch.nota });
  return { id, ...patch };
}

const firstLine = (t: string) => t.split('\n')[0].slice(0, 160);

/** datos_reporte_dia: lo que pasó hoy (día real de la bitácora; las tareas por el día simulado de la obra). */
export async function buildDayReport(db: D1Database, now: number) {
  const fecha = await demoToday(db);
  const from = localDayStart(now);
  const [alerts, complaints, notices, tasks, insights, pending] = await db.batch([
    db.prepare('SELECT a.ts_inicio, a.ts_fin, a.leq_max, a.escalado, a.estado, g.nombre AS faena FROM noise_alerts a LEFT JOIN gantt_activities g ON g.id = a.activity_id WHERE a.ts_inicio >= ? ORDER BY a.id').bind(from),
    db.prepare('SELECT categoria, estado FROM complaints WHERE ts_reportado >= ?').bind(from),
    db.prepare("SELECT detail_json FROM events WHERE type = 'notify_neighbors' AND ts >= ?").bind(from),
    db.prepare('SELECT responsable, texto, estado, nota FROM tasks WHERE fecha = ? ORDER BY id').bind(fecha),
    db.prepare('SELECT agente, titulo FROM insights WHERE ts >= ? ORDER BY id').bind(from),
    db.prepare("SELECT count(*) AS n FROM proposals WHERE status = 'pending'"),
  ]);
  const al = alerts.results as { ts_inicio: number; ts_fin: number | null; leq_max: number; escalado: number; estado: string; faena: string | null }[];
  const cs = complaints.results as { categoria: string; estado: string }[];
  const ts = tasks.results as { responsable: string; texto: string; estado: TaskState; nota: string | null }[];
  const count = <T,>(xs: T[], key: (x: T) => string) => xs.reduce<Record<string, number>>((m, x) => ({ ...m, [key(x)]: (m[key(x)] ?? 0) + 1 }), {});
  return {
    fecha: fmtDate(fecha),
    alertas: {
      total: al.filter((a) => a.estado !== 'falsa_alarma').length,
      escaladas: al.filter((a) => a.escalado).length,
      falsas_alarmas: al.filter((a) => a.estado === 'falsa_alarma').length,
      detalle: al.map((a) => ({ desde: hhmm(a.ts_inicio), hasta: a.ts_fin ? hhmm(a.ts_fin) : null, leq_max: a.leq_max, faena: a.faena, escalada: !!a.escalado })),
    },
    reclamos: { total: cs.length, por_categoria: count(cs, (c) => c.categoria), por_estado: count(cs, (c) => c.estado) },
    avisos_enviados: (notices.results as { detail_json: string }[]).map((n) => (JSON.parse(n.detail_json) as { faena?: string; receptor?: string }).faena ?? 'respuesta a vecino'),
    tareas: {
      total: ts.length,
      cumplidas: ts.filter((t) => t.estado === 'cumplida').length,
      no_cumplidas: ts.filter((t) => t.estado === 'no_cumplida').length,
      pendientes: ts.filter((t) => t.estado === 'pendiente').length,
      detalle: ts.map((t) => ({ responsable: t.responsable, tarea: firstLine(t.texto), estado: t.estado, nota: t.nota })),
    },
    insights: insights.results as { agente: string; titulo: string }[],
    aprobaciones_pendientes: (pending.results[0] as { n: number }).n,
  };
}

export type DayReport = Awaited<ReturnType<typeof buildDayReport>>;

const ESTADO_TAREA: Record<TaskState, string> = { pendiente: 'pendiente', cumplida: 'cumplida', no_cumplida: 'no cumplida' };
const TONE_TAREA = { pendiente: 'yellow', cumplida: 'green', no_cumplida: 'red' } as const;
const OBRA = 'Edificio Mirador Los Aromos';

/** Para la tabla del reporte: sin el saludo ("Luis, …") y cortada en la primera oración o ~140 caracteres. */
export function shortTask(responsable: string, texto: string) {
  const first = responsable.split(' ')[0];
  let t = texto.replace(new RegExp(`^\\s*(buenos días|buenas tardes|hola)?\\s*,?\\s*${first}\\s*[,:.]\\s*`, 'i'), '').trim();
  t = t.charAt(0).toUpperCase() + t.slice(1);
  const dot = t.search(/[.!?](\s|$)/);
  if (dot > 20 && dot < 140) return t.slice(0, dot + 1);
  return t.length > 140 ? `${t.slice(0, 137).trimEnd()}…` : t;
}

/** enviar_reporte_jefe_terreno: guarda el reporte (datos + resumen del agente) y lo manda completo por correo. */
export async function sendDayReport(db: D1Database, send: SendMail, emails: EmailFor, resumen: string, now: number) {
  if (!resumen.trim()) return { ok: false as const, error: 'resumen vacío' };
  const to = emails('jefe_terreno');
  if (!to) return { ok: false as const, error: 'DEMO_EMAIL_JEFE_TERRENO no configurado' };
  const d = await buildDayReport(db, now);
  const r = await db.prepare('INSERT INTO reports (fecha, ts, resumen, datos_json) VALUES (?, ?, ?, ?) RETURNING id').bind(d.fecha, now, resumen.trim(), JSON.stringify(d)).first<{ id: number }>();
  const facts: [string, string][] = [
    ['Alertas de ruido', `${d.alertas.total} (${d.alertas.escaladas} escaladas)`],
    ['Reclamos', `${d.reclamos.total}${d.reclamos.total ? ` (${Object.entries(d.reclamos.por_categoria).map(([k, v]) => `${v} ${k}`).join(', ')})` : ''}`],
    ['Avisos enviados', d.avisos_enviados.length ? d.avisos_enviados.join('; ') : 'ninguno'],
    ['Tareas cumplidas', `${d.tareas.cumplidas} de ${d.tareas.total} (${d.tareas.no_cumplidas} no cumplidas, ${d.tareas.pendientes} sin marcar)`],
    ['Por aprobar', String(d.aprobaciones_pendientes)],
  ];
  const items = d.tareas.detalle.map((t) => `${t.responsable}: ${t.tarea} (${ESTADO_TAREA[t.estado]}${t.nota ? `, «${t.nota}»` : ''})`);
  const title = `Reporte del día ${d.fecha}`;
  const { messageId } = await send({
    to,
    subject: `${title}: ${d.alertas.total} alertas, ${d.reclamos.total} reclamos, ${d.tareas.cumplidas}/${d.tareas.total} tareas`,
    textBody: [resumen, '', ...facts.map(([k, v]) => `${k}: ${v}`), '', 'Tareas:', ...items, ...d.insights.map((i) => `Insight (${i.agente}): ${i.titulo}`)].join('\n'),
    html: {
      title: 'Reporte diario de obra',
      subtitle: `${OBRA} · ${d.fecha}`,
      meta: [['Para', 'Jefa de terreno'], ['Preparado por', 'Agente de reportes'], ['Generado', hhmm(now)]],
      stats: [
        { label: 'Alertas de ruido', value: String(d.alertas.total), tone: d.alertas.total ? 'red' : 'green' },
        { label: 'Reclamos', value: String(d.reclamos.total), tone: d.reclamos.total ? 'red' : 'green' },
        { label: 'Tareas cumplidas', value: `${d.tareas.cumplidas}/${d.tareas.total}`, tone: d.tareas.total && d.tareas.cumplidas === d.tareas.total ? 'green' : undefined },
        { label: 'Por aprobar', value: String(d.aprobaciones_pendientes), tone: d.aprobaciones_pendientes ? 'yellow' : undefined },
      ],
      paragraphsHeading: '1. Resumen del día',
      paragraphs: resumen.split(/\n+/),
      factsHeading: '2. Indicadores',
      facts,
      tables: [
        {
          heading: '3. Tareas del día',
          columns: ['Responsable', 'Instrucción', 'Estado'],
          rows: d.tareas.detalle.map((t) => ({
            cells: [t.responsable, shortTask(t.responsable, t.tarea) + (t.nota ? ` — «${t.nota}»` : '')],
            status: { text: ESTADO_TAREA[t.estado], tone: TONE_TAREA[t.estado] },
          })),
        },
      ],
      lists: [{ heading: '4. Hallazgos de los agentes', items: d.insights.map((i) => `${i.titulo} (agente de ${i.agente})`) }],
      cta: { label: 'Ver el reporte en el panel', href: '/reportes' },
    },
  });
  await logEvent(db, now, 'agent', 'report_sent', { report_id: r!.id, a: 'Jefe de terreno', message_id: messageId });
  return { ok: true as const, report_id: r!.id, message_id: messageId };
}

export async function listReports(db: D1Database) {
  const rows = (await db.prepare('SELECT id, fecha, ts, resumen, datos_json FROM reports ORDER BY id DESC LIMIT 30').all<{ id: number; fecha: string; ts: number; resumen: string; datos_json: string }>()).results;
  return rows.map(({ datos_json, ...r }) => ({ ...r, hora: hhmm(r.ts), datos: JSON.parse(datos_json) as DayReport }));
}
