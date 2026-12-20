import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseGanttText, scheduleGantt } from './gantt-import.ts';

type A = { id: number; edt: string; nombre: string; dur: number; preds: [number, string, number][]; inicio: string; fin: string; critica: boolean };
const gantt = JSON.parse(readFileSync(new URL('../../../data/gantt_a.json', import.meta.url), 'utf8')) as { project: { inicio: string }; holidays: string[]; activities: A[] };
const predText = (a: A) => a.preds.map(([p, t, l]) => `${p}${t}${l ? (l > 0 ? `+${l}` : l) : ''}`).join(', ');

test('pegado desde Excel (TSV): reproduce las fechas de la Gantt de la obra A', () => {
  const tsv = ['Carta Gantt obra A', 'ID\tEDT\tActividad\tDuración (dh)\tPredecesoras', ...gantt.activities.map((a) => [a.id, a.edt, a.nombre, a.dur, predText(a)].join('\t')), 'Total\t\t\t\t'].join('\n');
  const rows = parseGanttText(tsv);
  assert.ok(Array.isArray(rows), String(rows));
  assert.equal(rows.length, 113);
  const s = scheduleGantt(rows, gantt.project.inicio, gantt.holidays);
  assert.ok(typeof s !== 'string', String(s));
  for (const a of gantt.activities) {
    const got = s.acts.find((x) => x.id === a.id)!;
    assert.deepEqual([got.inicio, got.fin, got.critica], [a.inicio, a.fin, a.critica], a.nombre);
  }
});

test('CSV con comillas y errores legibles', () => {
  const ok = parseGanttText('ID,EDT,Actividad,Duración,Predecesoras\n1,1,"Excavación, etapa 1",5,\n2,1.1,Pilas,3,"1FC, 1FC+2"');
  assert.ok(Array.isArray(ok));
  assert.equal(ok[0].nombre, 'Excavación, etapa 1');
  assert.deepEqual(ok[1].preds, [{ pred: 1, lag: 0 }, { pred: 1, lag: 2 }]);
  assert.match(String(parseGanttText('a\tb\n1\t2')), /encabezado/);
  assert.match(String(parseGanttText('ID,Actividad,Duración,Predecesoras\n1,A,2,9')), /predecesora 9 no existe/);
  assert.match(String(parseGanttText('ID,Actividad,Duración,Predecesoras\n1,A,dos,')), /duración/);
  const cyc = parseGanttText('ID,Actividad,Duración,Predecesoras\n1,A,2,2\n2,B,2,1');
  assert.ok(Array.isArray(cyc));
  assert.match(String(scheduleGantt(cyc, '2027-03-01', [])), /ciclos/);
});
