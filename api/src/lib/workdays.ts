// Días hábiles de la obra (L-V sin feriados de la Gantt) y plazo de aviso a la comunidad.
// El calendario y su aritmética viven en schedule.ts (el mismo que reproduce la Gantt).
import { addDays, buildCalendar, dayAt, workIdx, type Calendar } from './schedule.ts';

export { addDays, buildCalendar, dayAt, workIdx, type Calendar };

/** Ordenanza 45 de Ñuñoa (por verificar, docs/fuentes.md): avisar al menos 10 dh antes. Configurable en noise_config. */
export const NOTICE_LEAD_DH = 10;

/** Último día hábil para avisar una faena que parte el día hábil `inicio`. */
export const noticeDeadline = (cal: Calendar, inicio: string, leadDh = NOTICE_LEAD_DH) => dayAt(cal, workIdx(cal, inicio) - leadDh);

/** Días hábiles desde `from` hasta `to` (negativo si `to` ya pasó). */
export const workdaysBetween = (cal: Calendar, from: string, to: string) => workIdx(cal, to) - workIdx(cal, from);

/** `n` días hábiles después de `from` (o antes si n < 0). */
export const addWorkdays = (cal: Calendar, from: string, n: number) => dayAt(cal, workIdx(cal, from) + n);

export const isWorkday = (cal: Calendar, iso: string) => cal.index.has(iso);
