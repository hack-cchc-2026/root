import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTaskPatch } from './ops.ts';
import { parseConfigPatch } from './noise.ts';

test('task patch: valid states, trimmed note, rejects junk', () => {
  assert.deepEqual(parseTaskPatch({ estado: 'cumplida', nota: '  biombo instalado ' }), { estado: 'cumplida', nota: 'biombo instalado' });
  assert.deepEqual(parseTaskPatch({ estado: 'no_cumplida' }), { estado: 'no_cumplida', nota: null });
  assert.equal(typeof parseTaskPatch({ estado: 'hecha' }), 'string');
  assert.equal(typeof parseTaskPatch({ estado: 'cumplida', nota: 'x'.repeat(301) }), 'string');
});

test('config patch accepts auto_mode only as boolean', () => {
  assert.deepEqual(parseConfigPatch({ auto_mode: true }), { auto_mode: true });
  assert.equal(typeof parseConfigPatch({ auto_mode: 'si' }), 'string');
});

import { parseContactPatch } from './contacts.ts';
test('parseContactPatch valida correo, WhatsApp y rol', () => {
  assert.deepEqual(parseContactPatch({ rol: 'jefe_obra', email: ' jefe@example.com ' }), { rol: 'jefe_obra', email: 'jefe@example.com', whatsapp: null });
  assert.deepEqual(parseContactPatch({ rol: 'capataz_tierras', whatsapp: '+56 9 1234 5678' }), { rol: 'capataz_tierras', email: null, whatsapp: '56912345678' });
  assert.deepEqual(parseContactPatch({ rol: 'vecinos', email: '' }), { rol: 'vecinos', email: null, whatsapp: null });
  assert.equal(typeof parseContactPatch({ rol: 'jefe_obra', email: 'no-es-correo' }), 'string');
  assert.equal(typeof parseContactPatch({ rol: 'capataz_og', whatsapp: '12ab' }), 'string');
  assert.equal(typeof parseContactPatch({ rol: 'jefe_obra', whatsapp: '56912345678' }), 'string');
  assert.equal(typeof parseContactPatch({ rol: 'constructor', email: 'x@example.com' }), 'string');
});

test('config patch valida agents_off', () => {
  assert.deepEqual(parseConfigPatch({ agents_off: ['clima', 'clima'] }), { agents_off: ['clima'] });
  assert.deepEqual(parseConfigPatch({ agents_off: [] }), { agents_off: [] });
  assert.equal(typeof parseConfigPatch({ agents_off: ['otro'] }), 'string');
  assert.equal(typeof parseConfigPatch({ agents_off: 'clima' }), 'string');
});

import { shortTask } from './ops.ts';
test('shortTask quita el saludo y corta en la primera oración', () => {
  assert.equal(shortTask('Luis Morales', 'Luis, el sensor marcó 71,3 dB a las 23:29 en la zona de pilas. El límite es 55 dB.'), 'El sensor marcó 71,3 dB a las 23:29 en la zona de pilas.');
  assert.equal(shortTask('Luis Morales', 'Buenos días Luis, plan de ruido para hoy: biombo acústico.'), 'Plan de ruido para hoy: biombo acústico.');
  const long = shortTask('Luis Morales', 'x'.repeat(300));
  assert.ok(long.length <= 140 && long.endsWith('…'));
});
