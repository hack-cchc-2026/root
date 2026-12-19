// Motor de programación determinista (CPM) en días hábiles: lunes a viernes sin feriados.
// Reproduce las fórmulas de la Gantt: Inicio = MAX(WORKDAY(Fin pred, 1 + desfase)); Fin = WORKDAY(Inicio, Dur - 1);
// un hito (dur 0) termina el día hábil anterior a su inicio (así lo calcula Excel), aunque se muestra Fin = Inicio.
// Todo se calcula sobre índices de día hábil: WORKDAY(d, n) = día[índice(d) + n].

export type Dep = { pred: number; succ: number; lag: number };
export type Activity = { id: number; dur: number };
export type Slot = { inicio: string; fin: string; es: number; ef: number; holgura: number };
export type Schedule = { slots: Map<number, Slot>; end: string; endIdx: number; cal: Calendar };
export type Calendar = { days: string[]; index: Map<string, number> };

const DAY_MS = 86_400_000;
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const isWeekend = (iso: string) => [0, 6].includes(new Date(`${iso}T00:00:00Z`).getUTCDay());

/** Días hábiles desde 60 días antes de `from` hasta `years` años después (índice 0 = primer día hábil de la lista). */
export function buildCalendar(from: string, holidays: Iterable<string>, years = 5): Calendar {
  const off = new Set(holidays);
  const days: string[] = [];
  for (let d = addDays(from, -60), last = addDays(from, 366 * years); d <= last; d = addDays(d, 1))
    if (!isWeekend(d) && !off.has(d)) days.push(d);
  return { days, index: new Map(days.map((d, i) => [d, i])) };
}

/** Índice del día hábil `iso` o, si no es hábil, del siguiente. */
export function workIdx(cal: Calendar, iso: string): number {
  for (let d = iso, i = 0; i < 15; d = addDays(d, 1), i++) {
    const idx = cal.index.get(d);
    if (idx != null) return idx;
  }
  throw new Error(`fecha fuera del calendario: ${iso}`);
}

export const dayAt = (cal: Calendar, idx: number) => {
  const d = cal.days[idx];
  if (!d) throw new Error(`índice fuera del calendario: ${idx}`);
  return d;
};

/** Orden topológico (Kahn). Falla si hay ciclos o predecesoras desconocidas. */
function topo(acts: Activity[], deps: Dep[]): number[] {
  const ids = new Set(acts.map((a) => a.id));
  const indeg = new Map(acts.map((a) => [a.id, 0]));
  for (const d of deps) {
    if (!ids.has(d.pred) || !ids.has(d.succ)) throw new Error(`dependencia desconocida ${d.pred}->${d.succ}`);
    indeg.set(d.succ, indeg.get(d.succ)! + 1);
  }
  const queue = acts.filter((a) => indeg.get(a.id) === 0).map((a) => a.id);
  const order: number[] = [];
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const d of deps) if (d.pred === id && indeg.set(d.succ, indeg.get(d.succ)! - 1).get(d.succ) === 0) queue.push(d.succ);
  }
  if (order.length !== acts.length) throw new Error('el programa tiene ciclos');
  return order;
}

/**
 * Forward pass (fechas tempranas) + backward pass (holgura total) sobre la duración más los días extra.
 * `extra[id]` = días hábiles que se suman a la actividad (rojos). Sin extra reproduce la línea base del Excel.
 */
export function computeSchedule(acts: Activity[], deps: Dep[], cal: Calendar, start: string, extra: Record<number, number> = {}): Schedule {
  const dur = new Map(acts.map((a) => [a.id, a.dur > 0 ? a.dur + (extra[a.id] ?? 0) : 0]));
  const preds = new Map<number, Dep[]>();
  const succs = new Map<number, Dep[]>();
  for (const d of deps) {
    preds.set(d.succ, [...(preds.get(d.succ) ?? []), d]);
    succs.set(d.pred, [...(succs.get(d.pred) ?? []), d]);
  }
  const order = topo(acts, deps);
  const s0 = workIdx(cal, start);
  const es = new Map<number, number>();
  const ef = new Map<number, number>();
  for (const id of order) {
    const p = preds.get(id) ?? [];
    const e = p.length ? Math.max(...p.map((d) => ef.get(d.pred)! + 1 + d.lag)) : s0;
    es.set(id, e);
    ef.set(id, e + dur.get(id)! - 1);
  }
  const endIdx = Math.max(...order.map((id) => (dur.get(id) ? ef.get(id)! : es.get(id)!)));
  const lf = new Map<number, number>();
  const ls = new Map<number, number>();
  for (const id of [...order].reverse()) {
    const s = succs.get(id) ?? [];
    // Sin sucesoras: termina a más tardar el día de término (un hito, el día hábil anterior, por su convención de Fin).
    const f = s.length ? Math.min(...s.map((d) => ls.get(d.succ)! - 1 - d.lag)) : dur.get(id) ? endIdx : endIdx - 1;
    lf.set(id, f);
    ls.set(id, f - dur.get(id)! + 1);
  }
  const slots = new Map<number, Slot>();
  for (const id of order) {
    const e = es.get(id)!;
    const f = ef.get(id)!;
    slots.set(id, { inicio: dayAt(cal, e), fin: dayAt(cal, dur.get(id) ? f : e), es: e, ef: f, holgura: lf.get(id)! - f });
  }
  return { slots, end: dayAt(cal, endIdx), endIdx, cal };
}

export type Impact = {
  delta_dh: number;
  old_end: string;
  new_end: string;
  /** Actividades cuyo fin cambia, con la holgura que tenían antes. */
  affected: { id: number; fin_old: string; fin_new: string; holgura_old: number }[];
  /** true si se corre el término o se mueve una actividad sin holgura: requiere aprobación del jefe de obra. */
  needs_approval: boolean;
};

/** Compara dos programas: qué se mueve y si toca la ruta crítica. */
export function compareSchedules(before: Schedule, after: Schedule): Impact {
  const affected: Impact['affected'] = [];
  for (const [id, a] of after.slots) {
    const b = before.slots.get(id)!;
    if (a.fin !== b.fin) affected.push({ id, fin_old: b.fin, fin_new: a.fin, holgura_old: b.holgura });
  }
  const delta_dh = after.endIdx - before.endIdx;
  return {
    delta_dh,
    old_end: before.end,
    new_end: after.end,
    affected,
    needs_approval: delta_dh > 0 || affected.some((x) => x.holgura_old === 0),
  };
}

/** Días hábiles entre dos fechas (b - a), sobre el calendario. */
export const workdaysBetween = (cal: Calendar, a: string, b: string) => workIdx(cal, b) - workIdx(cal, a);
