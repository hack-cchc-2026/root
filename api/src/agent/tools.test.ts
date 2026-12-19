import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS, TOOLS_BY_TRIGGER, toolDefs } from './tools.ts';

test('a decision can only notify; an alert can never notify', () => {
  assert.deepEqual(TOOLS_BY_TRIGGER.decision.sort(), ['notificar_capataz', 'notificar_proveedor']);
  for (const t of ['eta_changed', 'window_check'] as const) {
    assert.ok(!TOOLS_BY_TRIGGER[t].some((n) => n.startsWith('notificar_')), t);
  }
});

test('every tool is strict with a closed schema that requires all its fields', () => {
  for (const def of toolDefs(Object.keys(TOOLS) as (keyof typeof TOOLS)[])) {
    assert.equal(def.strict, true);
    const schema = def.input_schema as { additionalProperties: boolean; properties: object; required: string[] };
    assert.equal(schema.additionalProperties, false, def.name);
    assert.deepEqual(Object.keys(schema.properties).sort(), [...schema.required].sort(), def.name);
  }
});
