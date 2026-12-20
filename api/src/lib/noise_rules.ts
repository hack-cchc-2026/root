// Reglas de ruido en código (el agente no decide si hay excedencia). Medición indicativa, no legal (docs/fuentes.md).
import type { NoiseLevel } from './noise_classify.ts';

export type Sample = { ts: number; leq_10s: number; lmax?: number | null };
export type Minute = { minute: number; leq: number; lmax: number; n: number };

/** Horario de faenas ruidosas: [desde, hasta) en minutos del día local. null = no se trabaja ese día. */
export type Horario = { lv: [number, number]; sab: [number, number] | null };

export type NoiseConfig = {
  threshold_db: number; // límite en horario (DS 38 Zona II diurno: 60 dB(A), indicativo)
  offhours_db: number; // fuera del horario de faena, entre 07 y 21 h (criterio interno: la ordenanza prohíbe faenas ruidosas)
  night_db: number; // de 21 a 07 h (DS 38 Zona II nocturno: 45 dB(A), indicativo)
  calibration_offset: number; // se suma a lo que manda el sensor (calibrado contra un sonómetro)
  min_minutes: number; // minutos seguidos sobre el umbral para alertar en horario
  escalate_min: number; // minutos de excedencia continua para escalar al jefe de obra
  notice_lead_dh: number;
  horario: Horario;
  agents_off: string[]; // agentes apagados desde la pestaña Agentes: sus eventos quedan como agent_skipped
  auto_mode: boolean; // cron del Worker dispara los agentes programados (apagado en la demo: el reloj es simulado)
};

export const DEFAULT_CONFIG: NoiseConfig = {
  threshold_db: 60,
  offhours_db: 55,
  night_db: 45,
  calibration_offset: 0,
  min_minutes: 3,
  escalate_min: 15,
  notice_lead_dh: 10,
  auto_mode: false,
  agents_off: [],
  horario: { lv: [8 * 60, 17 * 60], sab: [9 * 60, 14 * 60] }, // Ordenanza 45 Ñuñoa art. 146 (por verificar)
};

/** Media energética: 10·log10(promedio de 10^(L/10)). */
export function leqEnergy(levels: number[]): number {
  if (!levels.length) return NaN;
  return 10 * Math.log10(levels.reduce((s, l) => s + 10 ** (l / 10), 0) / levels.length);
}

const round1 = (x: number) => Math.round(x * 10) / 10;

/** Leq de 1 min por minuto calendario (minute = unix/60), con el offset de calibración aplicado. */
export function minuteLeqs(samples: Sample[], offset = 0): Minute[] {
  const by = new Map<number, Sample[]>();
  for (const s of samples) {
    const m = Math.floor(s.ts / 60);
    by.set(m, [...(by.get(m) ?? []), s]);
  }
  return [...by]
    .sort((a, b) => a[0] - b[0])
    .map(([minute, ss]) => ({
      minute,
      leq: round1(leqEnergy(ss.map((s) => s.leq_10s)) + offset),
      lmax: round1(Math.max(...ss.map((s) => s.lmax ?? s.leq_10s)) + offset),
      n: ss.length,
    }));
}

/** Minutos desde la medianoche en Chile. */
export function localMinuteOfDay(ts: number): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ts * 1000));
  const get = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  return get('hour') * 60 + get('minute');
}

/**
 * ¿Es horario de faenas? El día de la semana sale del reloj simulado de la obra (la demo corre en un día hábil
 * de 2027 aunque sea domingo en la sala); la hora, del reloj real del sensor. Feriado = fuera de horario.
 */
export function isWorkHour(weekday: number, minuteOfDay: number, horario: Horario, holiday = false): boolean {
  if (holiday || weekday === 0) return false;
  const range = weekday === 6 ? horario.sab : horario.lv;
  return !!range && minuteOfDay >= range[0] && minuteOfDay < range[1];
}

/** Tramo nocturno del DS 38 (21:00–07:00), fijo por norma; no depende del horario de la ordenanza. */
export const isNight = (minuteOfDay: number) => minuteOfDay < 7 * 60 || minuteOfDay >= 21 * 60;

/** Límite que aplica a un instante: en horario de faena, threshold; fuera, nocturno o fuera de horario según la hora. */
export function limitAt(cfg: NoiseConfig, ts: number, work: boolean): number {
  return work ? cfg.threshold_db : isNight(localMinuteOfDay(ts)) ? cfg.night_db : cfg.offhours_db;
}

export type OpenAlert = { ts_inicio: number; escalado: boolean };
export type Evaluation =
  | { action: 'none' }
  | { action: 'open'; ts_inicio: number; leq_max: number; offhours: boolean; minutes: number }
  | { action: 'update' | 'escalate'; leq_max: number; minutes: number }
  | { action: 'close' };

/**
 * Qué hacer con la última medición. En horario: alerta si el Leq de 1 min supera el umbral `min_minutes` minutos
 * seguidos. Fuera de horario: basta un minuto sobre `offhours_db` (o `night_db` de 21 a 07 h). Una alerta abierta escala una vez al cumplir
 * `escalate_min` minutos y se cierra con el primer minuto bajo el límite.
 */
export function evaluate(minutes: Minute[], open: OpenAlert | null, cfg: NoiseConfig, workHourAt: (ts: number) => boolean): Evaluation {
  const last = minutes.at(-1);
  if (!last) return { action: 'none' };
  const over = (m: Minute) => m.leq > limitAt(cfg, m.minute * 60, workHourAt(m.minute * 60));
  if (open) {
    if (!over(last)) return { action: 'close' };
    const mins = Math.round((last.minute * 60 + 60 - open.ts_inicio) / 60);
    const leq_max = Math.max(...minutes.filter((m) => m.minute * 60 >= open.ts_inicio).map((m) => m.leq));
    return { action: !open.escalado && mins >= cfg.escalate_min ? 'escalate' : 'update', leq_max, minutes: mins };
  }
  // Racha final de minutos contiguos sobre el límite.
  const run: Minute[] = [];
  for (let i = minutes.length - 1; i >= 0; i--) {
    const m = minutes[i];
    if (!over(m) || (run.length && run[0].minute - m.minute !== 1)) break;
    run.unshift(m);
  }
  const work = workHourAt(last.minute * 60);
  if (run.length < (work ? cfg.min_minutes : 1)) return { action: 'none' };
  return { action: 'open', ts_inicio: run[0].minute * 60, leq_max: Math.max(...run.map((m) => m.leq)), offhours: !work, minutes: run.length };
}

export type NoisyActivity = { id: number; nombre: string; inicio: string; fin: string; nivel: NoiseLevel; db_esperado: number; responsable_role: string };

/** La faena que más ruido debería estar haciendo ese día (la que se culpa de una excedencia). */
export function activeNoisyActivity(acts: NoisyActivity[], date: string): NoisyActivity | null {
  const live = acts.filter((a) => a.inicio <= date && a.fin >= date && a.nivel !== 'bajo');
  live.sort((a, b) => b.db_esperado - a.db_esperado || a.id - b.id);
  return live[0] ?? null;
}
