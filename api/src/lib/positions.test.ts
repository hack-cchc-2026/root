import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePosition } from './positions.ts';

const now = 1_766_000_000;
const ok = { vehicle_id: 'PROV-ACE-07', lat: -33.4, lon: -70.56, speed_kmh: 30, ts: now - 5 };

test('valid position passes through', () => {
  assert.deepEqual(parsePosition(ok, now), ok);
});

test('missing ts and speed default to server time and null', () => {
  const p = parsePosition({ vehicle_id: 'X', lat: 0, lon: 0 }, now);
  assert.deepEqual(p, { vehicle_id: 'X', lat: 0, lon: 0, speed_kmh: null, ts: now });
});

test('rejects malformed input', () => {
  for (const bad of [
    null,
    'x',
    { ...ok, vehicle_id: '' },
    { ...ok, vehicle_id: 'x'.repeat(65) },
    { ...ok, lat: 91 },
    { ...ok, lon: '-70' },
    { ...ok, lat: Number.NaN },
    { ...ok, speed_kmh: -1 },
    { ...ok, ts: 1.5 },
  ]) {
    assert.equal(typeof parsePosition(bad, now), 'string', JSON.stringify(bad));
  }
});
