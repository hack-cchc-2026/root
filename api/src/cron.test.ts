import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cronEvents } from './cron.ts';

test('cronEvents elige los agentes según la hora UTC', () => {
  const t = (iso: string) => cronEvents(Date.parse(iso)).map((e) => e.trigger);
  assert.deepEqual(t('2027-03-25T10:30:00Z'), ['daily_plan', 'climate_review']); // jueves 07:30 Santiago
  assert.deepEqual(t('2027-03-22T11:00:00Z'), ['weekly_lookahead']); // lunes
  assert.deepEqual(t('2027-03-25T11:00:00Z'), []); // jueves 08:00: nada
  assert.deepEqual(t('2027-03-27T21:00:00Z'), ['trend_review', 'daily_report']); // sábado 18:00
});
