import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildCalendar, compareSchedules, computeSchedule, type Dep } from './schedule.ts';

type Row = { id: number; dur: number; preds: [number, string, number][]; inicio: string; fin: string; holgura: number };
const gantt = JSON.parse(readFileSync(new URL('../../../data/gantt_a.json', import.meta.url), 'utf8')) as {
  project: { inicio: string; termino: string };
  holidays: string[];
  activities: Row[];
};
const acts = gantt.activities.map((a) => ({ id: a.id, dur: a.dur }));
const deps: Dep[] = gantt.activities.flatMap((a) => a.preds.map(([pred, , lag]) => ({ pred, succ: a.id, lag })));
const cal = buildCalendar(gantt.project.inicio, gantt.holidays);
const base = computeSchedule(acts, deps, cal, gantt.project.inicio);

test('reproduce Inicio y Fin de las 113 actividades del Excel (tolerancia 0)', () => {
  assert.equal(gantt.activities.length, 113);
  const diffs = gantt.activities.filter((a) => {
    const s = base.slots.get(a.id)!;
    return s.inicio !== a.inicio || s.fin !== a.fin;
  });
  assert.deepEqual(diffs.map((a) => a.id), []);
  assert.equal(base.end, gantt.project.termino);
});

test('reproduce la holgura del Excel', () => {
  const diffs = gantt.activities.filter((a) => base.slots.get(a.id)!.holgura !== a.holgura).map((a) => [a.id, a.holgura, base.slots.get(a.id)!.holgura]);
  assert.deepEqual(diffs, []);
});

test('un rojo en obra gruesa piso 7 (crítica) corre el término 1 día hábil y pide aprobación', () => {
  const after = computeSchedule(acts, deps, cal, gantt.project.inicio, { 21: 1 });
  const impact = compareSchedules(base, after);
  assert.equal(impact.delta_dh, 1);
  assert.equal(impact.needs_approval, true);
  assert.equal(after.slots.get(21)!.fin, '2027-12-28');
  assert.equal(after.slots.get(22)!.inicio, '2027-12-29'); // piso 8 parte un día después
  assert.equal(impact.new_end, '2028-09-27');
});

test('un rojo en una actividad con holgura no mueve el término ni pide aprobación', () => {
  const impact = compareSchedules(base, computeSchedule(acts, deps, cal, gantt.project.inicio, { 33: 1 }));
  assert.equal(impact.delta_dh, 0);
  assert.equal(impact.needs_approval, false);
  assert.deepEqual(impact.affected.map((a) => a.id).includes(33), true);
});

test('ciclos fallan', () => {
  assert.throws(() => computeSchedule([{ id: 1, dur: 1 }, { id: 2, dur: 1 }], [{ pred: 1, succ: 2, lag: 0 }, { pred: 2, succ: 1, lag: 0 }], cal, gantt.project.inicio));
});
