/** "09:37" in Chile's time zone (24 h). */
export const hhmm = (ts: number | null | undefined): string =>
  ts == null ? '—' : new Date(ts * 1000).toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
