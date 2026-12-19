import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dueWindowChecks, type WindowCheckRow } from './window-check.ts';

const now = 1_766_000_000;
const row = (over: Partial<WindowCheckRow>): WindowCheckRow => ({
  window_id: 1, order_id: 'OC-1', start_at: now + 30 * 60, restriction_id: 1, restriction_status: 'open',
  last_position_ts: null, already_checked: 0, ...over,
});

test('silent truck with a window in the next hour is due', () => {
  assert.equal(dueWindowChecks([row({})], now).length, 1);
  assert.equal(dueWindowChecks([row({ last_position_ts: now - 20 * 60 })], now).length, 1);
});

test('not due: recent position, far or past window, already at risk/released, already checked', () => {
  for (const over of [
    { last_position_ts: now - 5 * 60 },
    { start_at: now + 2 * 3600 },
    { start_at: now - 60 },
    { restriction_status: 'at_risk' as const },
    { restriction_status: 'released' as const },
    { already_checked: 1 },
  ]) {
    assert.equal(dueWindowChecks([row(over)], now).length, 0, JSON.stringify(over));
  }
});
