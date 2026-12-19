import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDecision, validatePlan, type PlanContext } from './proposals.ts';

const ctx = (over: Partial<PlanContext> = {}): PlanContext => ({
  order_exists: true,
  pending_proposal: false,
  current_window: { id: 1, resource: 'crane', site_id: 'site-1' },
  new_window: { id: 5, resource: 'crane', site_id: 'site-1', status: 'free' },
  known_crews: new Set(['crew-a']),
  known_activities: new Set(['act-losa-8']),
  ...over,
});
const plan = { order_id: 'OC-1001', new_window_id: 5, crew_changes: [], summary: 'Mover el fierro a las 12:00.' };

test('valid move to a free window of the same resource', () => {
  assert.equal(validatePlan(ctx(), plan), null);
});

test('rejects plans the site cannot carry out', () => {
  const cases: [Partial<PlanContext>, object][] = [
    [{ pending_proposal: true }, {}],
    [{ order_exists: false, current_window: null }, {}],
    [{ new_window: { id: 5, resource: 'crane', site_id: 'site-1', status: 'booked' } }, {}],
    [{ new_window: { id: 3, resource: 'gate', site_id: 'site-1', status: 'free' } }, {}],
    [{ new_window: null }, {}],
    [{}, { new_window_id: null, crew_changes: [] }],
    [{}, { crew_changes: [{ crew_id: 'crew-z', activity_id: 'act-losa-8' }] }],
    [{}, { summary: '  ' }],
  ];
  for (const [c, p] of cases) assert.equal(typeof validatePlan(ctx(c), { ...plan, ...p }), 'string', JSON.stringify([c, p]));
});

test('crew-only plan is fine', () => {
  assert.equal(validatePlan(ctx(), { ...plan, new_window_id: null, crew_changes: [{ crew_id: 'crew-a', activity_id: 'act-losa-8' }] }), null);
});

test('decision body', () => {
  assert.deepEqual(parseDecision({ decision: 'approve' }), { decision: 'approve', comment: null });
  assert.deepEqual(parseDecision({ decision: 'reject', comment: ' muy tarde ' }), { decision: 'reject', comment: 'muy tarde' });
  for (const bad of [null, {}, { decision: 'yes' }, { decision: 'approve', comment: 'x'.repeat(501) }, { decision: 'reject', comment: 3 }])
    assert.equal(typeof parseDecision(bad), 'string', JSON.stringify(bad));
});
