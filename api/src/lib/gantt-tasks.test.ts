import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCalendar } from './schedule.ts';
import { ganttTasks } from './gantt-tasks.ts';

const gantt = JSON.parse(readFileSync(new URL('../../../data/gantt_a.json', import.meta.url), 'utf8'));
const cal = buildCalendar(gantt.project.inicio, gantt.holidays);
const acts = gantt.activities.map((a: { nombre: string; dur: number; inicio: string; fin: string; critica: boolean }) => ({ ...a, nivel: null }));

test('tareas de la Gantt del jue 25-mar: faenas en curso y aviso que vence hoy', () => {
  const t = ganttTasks('2027-03-25', cal, acts, [{ faena: 'Excavación masiva por etapas', limite: '2027-03-25', estado: 'pendiente' }], (d) => d);
  assert.match(t[0], /^Vence hoy el aviso a vecinos de Excavación masiva/);
  assert.ok(t.some((x) => /^En curso: Excavación y hormigonado pilas de socalzado \(ruta crítica\)\. Debería ir en \d+%/.test(x)));
  assert.ok(t.some((x) => x.startsWith('En curso: Empalmes provisorios')));
  assert.ok(t.length <= 10);
});

test('avisos ya enviados no generan tarea; avance esperado entre 0 y 100', () => {
  const t = ganttTasks('2027-03-25', cal, acts, [{ faena: 'X', limite: '2027-03-25', estado: 'enviado' }], (d) => d);
  assert.ok(!t.some((x) => x.includes('aviso')));
  for (const m of t.join('\n').matchAll(/ir en (\d+)%/g)) assert.ok(+m[1] >= 0 && +m[1] <= 100);
});
