import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addWorkdays, buildCalendar, isWorkday, noticeDeadline, workdaysBetween } from './workdays.ts';

const g = JSON.parse(readFileSync(new URL('../../../data/gantt_a.json', import.meta.url), 'utf8')) as { project: { inicio: string }; holidays: string[] };
const cal = buildCalendar(g.project.inicio, g.holidays);

test('aviso de la excavación masiva (9-abr-2027): vence el 25-mar, saltando Viernes Santo (26-mar)', () => {
  assert.equal(noticeDeadline(cal, '2027-04-09'), '2027-03-25');
  assert.equal(isWorkday(cal, '2027-03-26'), false);
  // Sin el feriado habría sido el 26-mar.
  assert.equal(noticeDeadline(buildCalendar(g.project.inicio, []), '2027-04-09'), '2027-03-26');
});

test('plazo configurable y conteo de días hábiles', () => {
  assert.equal(noticeDeadline(cal, '2027-04-09', 5), '2027-04-02');
  assert.equal(workdaysBetween(cal, '2027-03-25', '2027-04-09'), 10);
  assert.equal(workdaysBetween(cal, '2027-04-09', '2027-03-25'), -10);
  assert.equal(addWorkdays(cal, '2027-03-25', 1), '2027-03-29'); // vie feriado, sáb y dom
});
