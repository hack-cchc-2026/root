// Tendencias de ruido (código puro, sin D1): de los Leq de 1 min de varios días saca las franjas horarias que se
// repiten sobre el límite. El agente las interpreta y propone qué hacer; los números salen de aquí.
import type { Minute } from './noise_rules.ts';

const DATE_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });

/** Fecha 'YYYY-MM-DD' y hora local (America/Santiago) de un ts Unix. */
export function localDayHour(ts: number): { day: string; hour: number } {
  const p = Object.fromEntries(DATE_FMT.formatToParts(new Date(ts * 1000)).map((x) => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

export type HourStat = { day: string; hour: number; minutes: number; over: number; leq: number };

/** Por día y hora local dentro de [fromHour, toHour): minutos con dato, minutos sobre `limit` y Leq energético. */
export function hourlyStats(minutes: Minute[], limit: number, fromHour: number, toHour: number): HourStat[] {
  const acc = new Map<string, { day: string; hour: number; n: number; over: number; energy: number }>();
  for (const m of minutes) {
    const { day, hour } = localDayHour(m.minute * 60);
    if (hour < fromHour || hour >= toHour) continue;
    const k = `${day} ${hour}`;
    const a = acc.get(k) ?? { day, hour, n: 0, over: 0, energy: 0 };
    a.n++;
    if (m.leq > limit) a.over++;
    a.energy += 10 ** (m.leq / 10);
    acc.set(k, a);
  }
  return [...acc.values()]
    .map((a) => ({ day: a.day, hour: a.hour, minutes: a.n, over: a.over, leq: Math.round(10 * Math.log10(a.energy / a.n) * 10) / 10 }))
    .sort((x, y) => x.day.localeCompare(y.day) || x.hour - y.hour);
}

export type Pattern = {
  desde: number; // hora local de inicio (incluida)
  hasta: number; // hora local de término (excluida)
  dias: string[]; // días 'YYYY-MM-DD' en que se repite
  minutos_sobre: number; // total en la franja y esos días
  leq: number; // Leq energético de la franja en esos días
  por_dia: { day: string; minutos_sobre: number; leq: number }[];
};

/**
 * Una hora es "mala" un día si tiene ≥ minOver minutos sobre el límite. Es patrón si es mala en ≥ minDays días
 * distintos. Horas malas contiguas con los mismos días se juntan en una franja.
 */
export function findPatterns(stats: HourStat[], opts: { minOver?: number; minDays?: number } = {}): Pattern[] {
  const minOver = opts.minOver ?? 15;
  const minDays = opts.minDays ?? 2;
  const byHour = new Map<number, HourStat[]>();
  for (const s of stats) if (s.over >= minOver) byHour.set(s.hour, [...(byHour.get(s.hour) ?? []), s]);
  const hours = [...byHour.keys()].filter((h) => byHour.get(h)!.length >= minDays).sort((a, b) => a - b);

  const groups: number[][] = [];
  for (const h of hours) {
    const last = groups.at(-1);
    const sameDays = (a: number, b: number) => byHour.get(a)!.map((s) => s.day).join() === byHour.get(b)!.map((s) => s.day).join();
    if (last && last.at(-1) === h - 1 && sameDays(last.at(-1)!, h)) last.push(h);
    else groups.push([h]);
  }

  return groups.map((g) => {
    const rows = g.flatMap((h) => byHour.get(h)!);
    const days = [...new Set(rows.map((r) => r.day))].sort();
    const energy = (rs: HourStat[]) => rs.reduce((e, r) => e + r.minutes * 10 ** (r.leq / 10), 0) / rs.reduce((n, r) => n + r.minutes, 0);
    const db = (rs: HourStat[]) => Math.round(10 * Math.log10(energy(rs)) * 10) / 10;
    return {
      desde: g[0],
      hasta: g.at(-1)! + 1,
      dias: days,
      minutos_sobre: rows.reduce((n, r) => n + r.over, 0),
      leq: db(rows),
      por_dia: days.map((d) => {
        const rs = rows.filter((r) => r.day === d);
        return { day: d, minutos_sobre: rs.reduce((n, r) => n + r.over, 0), leq: db(rs) };
      }),
    };
  });
}
