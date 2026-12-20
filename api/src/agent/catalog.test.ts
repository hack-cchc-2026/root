import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentCatalog, NOISE_TOOLS_BY_TRIGGER } from './noise-tools.ts';

test('every trigger belongs to exactly one agent and lists its tools', () => {
  const events = agentCatalog().flatMap((a) => a.eventos);
  assert.deepEqual(events.map((e) => e.trigger).sort(), Object.keys(NOISE_TOOLS_BY_TRIGGER).sort());
  for (const e of events) assert.equal(e.herramientas.length, NOISE_TOOLS_BY_TRIGGER[e.trigger].length);
});
