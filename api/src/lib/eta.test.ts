// Run: npm test -w api  (node:test, Node strips the TS types)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  detectConflicts,
  estimateEta,
  findFreeWindows,
  haversineKm,
  type Activity,
  type Position,
  type Site,
  type Window,
} from './eta.ts';

const H = 3600;
const day = 1_766_000_000; // any fixed "local midnight"
const site: Site = { lat: -33.41, lon: -70.568, geofence_m: 150 };

// Demo day from data/seed.sql (crane windows, fierro at 09:00).
const windows: Window[] = [
  { id: 1, resource: 'crane', start_at: day + 9 * H, end_at: day + 10 * H, status: 'booked' },
  { id: 2, resource: 'crane', start_at: day + 10.5 * H, end_at: day + 11.5 * H, status: 'booked' },
  { id: 3, resource: 'gate', start_at: day + 12 * H, end_at: day + 13 * H, status: 'booked' },
  { id: 4, resource: 'crane', start_at: day + 14 * H, end_at: day + 15 * H, status: 'booked' },
  { id: 5, resource: 'crane', start_at: day + 12 * H, end_at: day + 13 * H, status: 'free' },
  { id: 6, resource: 'crane', start_at: day + 15.5 * H, end_at: day + 16.5 * H, status: 'free' },
];
const losa8: Activity = { id: 'act-losa-8', name: 'Losa piso 8', start_at: day + 10 * H, hh_at_risk_per_hour: 8 };

/** Point `km` straight-line kilometres north of the site. */
const north = (km: number) => ({ lat: site.lat + km / 111.2, lon: site.lon });
const at = (km: number, speed: number | null, ts: number): Position => ({ ...north(km), speed_kmh: speed, ts });

test('haversine: 1° of latitude ≈ 111 km', () => {
  assert.ok(Math.abs(haversineKm({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }) - 111.2) < 0.2);
});

test('no positions → no ETA', () => {
  assert.equal(estimateEta([], site, day), null);
});

test('inside the geofence → arrived, ETA = now', () => {
  const eta = estimateEta([at(0.05, 0, day)], site, day);
  assert.equal(eta?.arrived, true);
  assert.equal(eta?.eta_ts, day);
});

test('stopped truck uses the 15 km/h floor, not infinity', () => {
  const eta = estimateEta([at(5, 0, day), at(5, 0, day + 60)], site, day + 60)!;
  assert.equal(eta.speed_kmh, 15);
  assert.ok(Number.isFinite(eta.eta_ts));
});

test('late-rebar demo: fierro ~40 min late, crane clash with hormigón, losa 8 delayed, 12:00 free', () => {
  // 08:50, 14.5 km straight (≈18.9 km by road) at ~22.5 km/h → ~50 min trip → ~40 min late for 09:00.
  const now = day + 8 * H + 50 * 60;
  const positions = [30, 25, 20, 20, 17.5].map((v, i) => at(14.5 + (4 - i) * 0.3, v, now - (4 - i) * 60));
  const eta = estimateEta(positions, site, now)!;
  const lateMin = (eta.eta_ts - windows[0].start_at) / 60;
  assert.ok(lateMin >= 35 && lateMin <= 45, `late ${lateMin} min`);

  const conflicts = detectConflicts(
    { eta_ts: eta.eta_ts, window: windows[0], needs_crane: true, margin_min: 10, activity: losa8 },
    windows,
  );
  const types = conflicts.map((c) => c.type);
  assert.deepEqual(types, ['window', 'crane', 'activity']);
  const crane = conflicts.find((c) => c.type === 'crane');
  assert.equal(crane?.type === 'crane' && crane.window_id, 2); // hormigón 10:30
  const act = conflicts.find((c) => c.type === 'activity');
  assert.ok(act?.type === 'activity' && act.hh_at_risk > 4, 'crew HH at risk reported');

  const free = findFreeWindows(windows, 'crane', eta.eta_ts, H, day + 17 * H);
  assert.deepEqual(free.map((w) => w.id), [5, 6]); // 12:00 first
});

test('on time within margin → no conflicts', () => {
  const eta_ts = windows[0].start_at + 5 * 60; // 5 min late, margin 10
  assert.deepEqual(detectConflicts({ eta_ts, window: windows[0], needs_crane: true, margin_min: 10 }, windows), []);
});

test('free windows respect the unload cutoff', () => {
  const free = findFreeWindows(windows, 'crane', day + 9 * H, H, day + 13 * H);
  assert.deepEqual(free.map((w) => w.id), [5]);
});
