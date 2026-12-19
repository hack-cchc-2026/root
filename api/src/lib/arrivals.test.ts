import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrivalOutcome, parseArrival } from './arrivals.ts';

test('uid is normalized to uppercase hex without separators', () => {
  assert.deepEqual(parseArrival({ gate: 'gate-1', uid: '04:a1:b2:c3' }), { gate: 'gate-1', uid: '04A1B2C3', ts: null });
  assert.deepEqual(parseArrival({ gate: 'gate-1', uid: '04A1B2C3D4E5F6', ts: 1_766_000_000 }), {
    gate: 'gate-1',
    uid: '04A1B2C3D4E5F6',
    ts: 1_766_000_000,
  });
});

test('QR token is accepted as-is', () => {
  assert.deepEqual(parseArrival({ gate: 'qr', token: 'qr-oc1001-k7m2x9' }), { gate: 'qr', token: 'qr-oc1001-k7m2x9', ts: null });
});

test('rejects malformed arrivals', () => {
  for (const bad of [
    null,
    { uid: '04A1B2C3' },
    { gate: '', uid: '04A1B2C3' },
    { gate: 'gate-1', uid: 'PENDING-UID-1' },
    { gate: 'gate-1', uid: '04A1' },
    { gate: 'gate-1', uid: 1234 },
    { gate: 'gate-1', uid: '04A1B2C3', ts: 1.5 },
    { gate: 'qr' },
    { gate: 'qr', uid: '04A1B2C3', token: 'qr-oc1001-k7m2x9' },
    { gate: 'qr', token: 'short' },
    { gate: 'qr', token: "x' OR 1=1 --" },
  ]) {
    assert.equal(typeof parseArrival(bad), 'string', JSON.stringify(bad));
  }
});

test('on time only up to the window start (rounded to the minute)', () => {
  const start = 1_766_000_000;
  assert.deepEqual(arrivalOutcome(start - 600, start), { delay_min: 0, on_time: true });
  assert.deepEqual(arrivalOutcome(start + 29, start), { delay_min: 0, on_time: true });
  assert.deepEqual(arrivalOutcome(start + 37 * 60, start), { delay_min: 37, on_time: false });
});
