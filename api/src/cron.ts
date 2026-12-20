import type { AgentEvent } from './agent/run.ts';

// Un solo cron cada 30 min (la cuenta gratis admite 5 en total); acá se decide qué corre según la hora UTC.
const CRON_SLOTS: { dias: number[]; utc: string; events: AgentEvent[] }[] = [
  { dias: [1, 2, 3, 4, 5, 6], utc: '10:30', events: [{ trigger: 'daily_plan' }, { trigger: 'climate_review' }] }, // 07:30 en Santiago (UTC-3)
  { dias: [1, 2, 3, 4, 5, 6], utc: '21:00', events: [{ trigger: 'trend_review' }, { trigger: 'daily_report' }] }, // 18:00, cierre del día
  { dias: [1], utc: '11:00', events: [{ trigger: 'weekly_lookahead' }] }, // lunes 08:00
];
// shortcut: horas fijas en UTC-3; con horario de invierno (UTC-4) corren una hora antes, ajustar en abril
export function cronEvents(scheduledTime: number): AgentEvent[] {
  const d = new Date(scheduledTime);
  const hm = `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  return CRON_SLOTS.filter((s) => s.utc === hm && s.dias.includes(d.getUTCDay())).flatMap((s) => s.events);
}
