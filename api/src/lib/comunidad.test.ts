import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCommunityMetrics,
  formatFolio,
  parseCommunityComplaint,
  parseCommunityNotice,
  parseComplaintPatch,
} from './comunidad.ts';

test('formatFolio genera códigos correlativos COM-XXX', () => {
  assert.equal(formatFolio(1), 'COM-001');
  assert.equal(formatFolio(14), 'COM-014');
  assert.equal(formatFolio(1234), 'COM-1234');
});

test('parseCommunityComplaint valida campos públicos y permite envío anónimo', () => {
  const anon = parseCommunityComplaint({
    category: 'ruido',
    description: '  Golpes fuertes desde temprano en el cierro norte  ',
  });
  assert.deepEqual(anon, {
    category: 'ruido',
    description: 'Golpes fuertes desde temprano en el cierro norte',
    neighbor_name: null,
    neighbor_contact: null,
  });

  const full = parseCommunityComplaint({
    category: 'transito_camiones',
    description: 'Camión detenido frente al acceso del edificio.',
    neighbor_name: 'Ana Pérez',
    neighbor_contact: 'Depto 301',
  });
  assert.deepEqual(full, {
    category: 'transito_camiones',
    description: 'Camión detenido frente al acceso del edificio.',
    neighbor_name: 'Ana Pérez',
    neighbor_contact: 'Depto 301',
  });

  for (const bad of [
    null,
    { category: 'desconocida', description: 'texto válido' },
    { category: 'ruido', description: '123' },
    { category: 'ruido', description: 'a'.repeat(1001) },
    { category: 'ruido', description: 'texto válido', neighbor_name: 'x'.repeat(121) },
  ]) {
    assert.equal(typeof parseCommunityComplaint(bad), 'string');
  }
});

test('parseComplaintPatch exige al menos status u obra_response válidos', () => {
  assert.deepEqual(parseComplaintPatch({ status: 'resuelta', obra_response: ' Listo ' }), {
    status: 'resuelta',
    obra_response: 'Listo',
  });
  assert.deepEqual(parseComplaintPatch({ status: 'en_revision' }), { status: 'en_revision' });
  assert.equal(typeof parseComplaintPatch({}), 'string');
  assert.equal(typeof parseComplaintPatch({ status: 'cerrada' }), 'string');
});

test('parseCommunityNotice valida aviso proactivo de obra', () => {
  const ok = parseCommunityNotice({
    title: '  Hormigonado losa piso 6 ',
    body: 'Trabajo con bomba de hormigón y pantallas acústicas.',
    category: 'ruido',
    scheduled_for: 'Mañana 12:00–12:20',
  });
  assert.deepEqual(ok, {
    title: 'Hormigonado losa piso 6',
    body: 'Trabajo con bomba de hormigón y pantallas acústicas.',
    category: 'ruido',
    scheduled_for: 'Mañana 12:00–12:20',
  });

  assert.equal(typeof parseCommunityNotice({ title: 'ab', body: 'detalle válido', scheduled_for: 'hoy' }), 'string');
  assert.equal(typeof parseCommunityNotice({ title: 'abc', body: 'ok', scheduled_for: 'hoy' }), 'string');
  assert.equal(typeof parseCommunityNotice({ title: 'abc', body: 'detalle válido', category: 'otra', scheduled_for: 'hoy' }), 'string');
});

test('computeCommunityMetrics calcula resumen y categoría más frecuente', () => {
  const m = computeCommunityMetrics([
    { category: 'ruido', status: 'nueva' },
    { category: 'ruido', status: 'en_revision' },
    { category: 'polvo', status: 'resuelta' },
  ]);
  assert.equal(m.total, 3);
  assert.equal(m.nuevas, 1);
  assert.equal(m.en_revision, 1);
  assert.equal(m.abiertas, 2);
  assert.equal(m.resueltas, 1);
  assert.equal(m.top_category, 'ruido');
  assert.equal(m.by_category.ruido, 2);
  assert.equal(m.by_category.polvo, 1);
});
