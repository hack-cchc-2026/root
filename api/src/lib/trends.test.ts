import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPatterns, hourlyStats, localDayHour } from './trends.ts';
import type { Minute } from './noise_rules.ts';

// 2026-12-16 08:00 in Santiago (UTC-3 in December) = 11:00 UTC.
const T0 = Date.UTC(2026, 11, 16, 11, 0) / 1000;
const DAY = 86400;

/** One minute Leq per minute from `start` for `mins` minutes. */
const run = (start: number, mins: number, leq: number): Minute[] => Array.from({ length: mins }, (_, i) => ({ minute: Math.floor(start / 60) + i, leq }));

test('localDayHour uses America/Santiago', () => {
  assert.deepEqual(localDayHour(T0), { day: '2026-12-16', hour: 8 });
  assert.deepEqual(localDayHour(T0 + 16 * 3600), { day: '2026-12-17', hour: 0 });
});

test('three mornings over the limit make one 08–10 pattern; a single bad afternoon does not', () => {
  const mins: Minute[] = [];
  for (let d = 0; d < 3; d++) {
    const base = T0 + d * DAY;
    mins.push(...run(base, 75, 68)); // 08:00–09:15 loud
    mins.push(...run(base + 75 * 60, 465, 55)); // rest of the day quiet
  }
  mins.push(...run(T0 + 6 * 3600, 40, 70)); // day 1 only, 14:00–14:40 loud
  const stats = hourlyStats(mins, 60, 8, 17);
  const p = findPatterns(stats);
  assert.equal(p.length, 1);
  assert.equal(p[0].desde, 8);
  assert.equal(p[0].hasta, 10);
  assert.deepEqual(p[0].dias, ['2026-12-16', '2026-12-17', '2026-12-18']);
  assert.equal(p[0].minutos_sobre, 3 * 75);
  assert.equal(p[0].por_dia.length, 3);
  assert.ok(p[0].leq > 60);
});

test('one bad day is not a pattern; minutes outside the window are ignored', () => {
  const mins = [...run(T0, 60, 70), ...run(T0 - 2 * 3600, 60, 80)]; // 06:00 is outside 8–17
  assert.deepEqual(findPatterns(hourlyStats(mins, 60, 8, 17)), []);
});
