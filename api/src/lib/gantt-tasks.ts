// Tareas del jefe de obra que salen de la Gantt para el día de la obra: faenas en curso, cierres, inicios próximos,
// hitos y avisos que vencen. Fechas y porcentajes en código (sin Claude). Las instrucciones de los agentes van aparte.
import { dayAt, workIdx, type Calendar } from './schedule.ts';

export type GanttAct = { nombre: string; dur: number; inicio: string; fin: string; critica: number | boolean; nivel: string | null };
export type DueNotice = { faena: string; limite: string; estado: string };

const LOOKAHEAD_DH = 10; // días hábiles hacia adelante para preparar inicios e hitos (= plazo de aviso)
const MAX_TASKS = 10;

export function ganttTasks(today: string, cal: Calendar, acts: GanttAct[], notices: DueNotice[], fmt: (iso: string) => string): string[] {
  const t0 = workIdx(cal, today);
  const horizon = dayAt(cal, t0 + LOOKAHEAD_DH);
  const crit = (a: GanttAct) => (a.critica ? ' (ruta crítica)' : '');
  const out: string[] = [];
  for (const n of notices.filter((n) => n.estado !== 'enviado' && n.limite <= today))
    out.push(n.limite === today ? `Vence hoy el aviso a vecinos de ${n.faena}: revisarlo y aprobarlo en Aprobaciones.` : `Aviso a vecinos atrasado (vencía el ${fmt(n.limite)}): ${n.faena}.`);
  for (const a of acts.filter((a) => a.dur > 0 && a.fin === today)) out.push(`Cierre de ${a.nombre}${crit(a)}: verificar término y registrar avance real.`);
  for (const a of acts.filter((a) => a.dur > 0 && a.inicio <= today && today < a.fin)) {
    const pct = Math.min(100, Math.round((100 * (t0 - workIdx(cal, a.inicio) + 1)) / a.dur));
    out.push(`En curso: ${a.nombre}${crit(a)}. Debería ir en ${pct}% (termina el ${fmt(a.fin)}); registrar avance real.`);
  }
  for (const a of acts.filter((a) => a.inicio > today && a.inicio <= horizon).sort((x, y) => x.inicio.localeCompare(y.inicio)))
    out.push(
      a.dur === 0
        ? `Hito el ${fmt(a.inicio)}: ${a.nombre}.`
        : `Preparar el inicio de ${a.nombre}${crit(a)} el ${fmt(a.inicio)}: cuadrilla, materiales y maquinaria${a.nivel === 'alto' ? '; es faena ruidosa' : ''}.`,
    );
  return out.slice(0, MAX_TASKS);
}
