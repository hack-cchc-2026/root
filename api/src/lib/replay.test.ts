import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dueUntil, hhmmToSeconds, localMidnight } from './clock.ts';
import { estimateEta, type Position } from './eta.ts';

// Read with fs: replay.ts uses Worker-only JSON/SQL imports that Node can't load.
const route = JSON.parse(readFileSync(new URL('../../../data/routes/late-rebar.json', import.meta.url), 'utf8'));

test('local midnight is UTC-3', () => {
  const t = Date.UTC(2026, 11, 19, 5, 0) / 1000; // 02:00 local on Dec 19
  assert.equal(localMidnight(t), Date.UTC(2026, 11, 19, 3, 0) / 1000);
  const late = Date.UTC(2026, 11, 20, 2, 30) / 1000; // 23:30 local on Dec 19
  assert.equal(localMidnight(late), Date.UTC(2026, 11, 19, 3, 0) / 1000);
});

test('hh:mm to seconds', () => {
  assert.equal(hhmmToSeconds('08:25'), 8 * 3600 + 25 * 60);
});

test('dueUntil returns the points already due', () => {
  const pts = [0, 30, 60, 90].map((t) => ({ t, lat: 0, lon: 0, speed_kmh: 0 }));
  assert.equal(dueUntil(pts, 0, 45), 2);
  assert.equal(dueUntil(pts, 2, 45), 2);
  assert.equal(dueUntil(pts, 2, 1000), 4);
});

test('late-rebar route: on time before the jam, ~40 min late at the end, ends inside the geofence', () => {
  const site = { lat: -33.41, lon: -70.568, geofence_m: 150 };
  const start = 8 * 3600 + 25 * 60;
  const windowStart = 9 * 3600;
  const etaAt = (i: number) => {
    const pts: Position[] = route.points.slice(Math.max(0, i - 4), i + 1).map((p: Position & { t: number }) => ({ ...p, ts: start + p.t }));
    return estimateEta(pts, site, start + route.points[i].t)!;
  };
  assert.ok(etaAt(10).eta_ts <= windowStart + 600, 'before the jam it looks on time');
  const last = etaAt(route.points.length - 1);
  assert.equal(last.arrived, true);
  const lateMin = (start + route.points.at(-1).t - windowStart) / 60;
  assert.ok(lateMin >= 35 && lateMin <= 45, `arrives ${lateMin} min late`);
});
