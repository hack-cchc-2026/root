// Importar una carta Gantt desde la app: filas pegadas desde Excel (tabulaciones) o un CSV con encabezado
// ID, EDT, Actividad, Duración, Predecesoras. Las fechas se recalculan con el CPM (schedule.ts) desde la fecha
// de inicio y los feriados de la obra, así que basta con duraciones y precedencias.
import { buildCalendar, computeSchedule, type Dep } from './schedule.ts';

export type GanttRow = { id: number; edt: string; nombre: string; dur: number; preds: { pred: number; lag: number }[] };
export type ImportedAct = GanttRow & { inicio: string; fin: string; holgura: number; critica: boolean; responsable_role: string };

const MAX_ROWS = 2000;
const PRED_RE = /^(\d+)(FC|CC|FF|CF)?([+-]\d+)?$/i;

/** Una línea CSV/TSV con comillas ("a, b" queda como un campo). */
function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') (cur += '"'), i++;
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) out.push(cur), (cur = '');
    else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

export function parseGanttText(text: string): GanttRow[] | string {
  if (typeof text !== 'string' || !text.trim()) return 'Pega la Gantt o sube un CSV';
  if (text.length > 1_000_000) return 'Archivo demasiado grande';
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  const headerAt = lines.findIndex((l) => /actividad|nombre|tarea/i.test(l) && /dur/i.test(l) && /pred/i.test(l));
  if (headerAt < 0) return 'Falta el encabezado: se necesitan las columnas ID, Actividad, Duración y Predecesoras';
  const head = lines[headerAt];
  const sep = head.includes('\t') ? '\t' : head.includes(';') ? ';' : ',';
  const cols = splitLine(head, sep).map(norm);
  const col = (re: RegExp) => cols.findIndex((c) => re.test(c));
  const ix = { id: col(/^(id|n|no|n°|nº|#|item)$/), edt: col(/edt/), nombre: col(/actividad|nombre|tarea/), dur: col(/dur/), preds: col(/pred/) };
  if (ix.id < 0) return 'Falta la columna ID';

  const rows: GanttRow[] = [];
  for (const [n, line] of lines.slice(headerAt + 1).entries()) {
    const c = splitLine(line, sep);
    const idText = c[ix.id] ?? '';
    if (!/^\d+$/.test(idText)) {
      if (rows.length) break; // fin de la tabla (totales, notas)
      continue;
    }
    const fila = `Fila ${headerAt + n + 2}`;
    const nombre = (c[ix.nombre] ?? '').slice(0, 200);
    if (!nombre) return `${fila}: falta el nombre de la actividad`;
    const dur = Number((c[ix.dur] ?? '').replace(',', '.'));
    if (!Number.isInteger(dur) || dur < 0 || dur > 2000) return `${fila}: duración en días hábiles debe ser un entero ≥ 0`;
    const preds: GanttRow['preds'] = [];
    for (const part of (ix.preds >= 0 ? c[ix.preds] ?? '' : '').split(/[,;]/).map((p) => p.replace(/\s/g, '')).filter(Boolean)) {
      const m = PRED_RE.exec(part);
      if (!m) return `${fila}: predecesora no reconocida «${part}» (formato 12, 12FC o 12FC-3)`;
      // shortcut: solo fin-comienzo (FC) como el seed; CC/FF/CF se tratan como FC. Cambiar computeSchedule si se usan.
      preds.push({ pred: Number(m[1]), lag: Number(m[3] ?? 0) });
    }
    rows.push({ id: Number(idText), edt: ix.edt >= 0 ? (c[ix.edt] ?? '') : '', nombre, dur, preds });
    if (rows.length > MAX_ROWS) return `Máximo ${MAX_ROWS} actividades`;
  }
  if (!rows.length) return 'No hay actividades bajo el encabezado';
  const ids = new Set<number>();
  for (const r of rows) {
    if (ids.has(r.id)) return `ID repetido: ${r.id}`;
    ids.add(r.id);
  }
  for (const r of rows) for (const p of r.preds) if (!ids.has(p.pred)) return `Actividad ${r.id}: la predecesora ${p.pred} no existe`;
  return rows;
}

/** Quién responde en terreno, por capítulo de la EDT (igual que scripts/import_gantt.py). */
export const roleFor = (edt: string) => ({ '1': 'capataz_tierras', '2': 'capataz_tierras', '3': 'capataz_og', '4': 'jefe_terminaciones' })[edt.split('.')[0]] ?? 'jefe_obra';

/** Fechas, holgura y ruta crítica por CPM. Error legible si hay ciclos. */
export function scheduleGantt(rows: GanttRow[], inicio: string, holidays: string[]): { acts: ImportedAct[]; deps: Dep[]; termino: string } | string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(inicio) || Number.isNaN(Date.parse(inicio))) return 'Fecha de inicio inválida (AAAA-MM-DD)';
  const deps: Dep[] = rows.flatMap((r) => r.preds.map((p) => ({ pred: p.pred, succ: r.id, lag: p.lag })));
  try {
    const s = computeSchedule(rows, deps, buildCalendar(inicio, holidays, 10), inicio);
    const acts = rows.map((r) => {
      const slot = s.slots.get(r.id)!;
      return { ...r, inicio: slot.inicio, fin: slot.fin, holgura: slot.holgura, critica: slot.holgura <= 0, responsable_role: roleFor(r.edt) };
    });
    return { acts, deps, termino: s.end };
  } catch (e) {
    return e instanceof Error ? `No se pudo calcular el programa: ${e.message}` : 'No se pudo calcular el programa';
  }
}
