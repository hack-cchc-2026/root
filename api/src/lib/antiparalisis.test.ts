import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendCommunityMitigation } from './comunidad.ts';
import { buildThreeRoleDispatch, isValidSimKind } from './antiparalisis.ts';

test('recommendCommunityMitigation devuelve mitigación concreta para las 6 categorías', () => {
  const polvo = recommendCommunityMitigation('polvo', 'Polvo en vereda norte');
  assert.match(polvo.recommendation, /humectaci/i);
  assert.equal(polvo.severity, 'alto');

  const ruido = recommendCommunityMitigation('ruido', 'Golpes fuertes');
  assert.match(ruido.recommendation, /nodo de ruido/i);
  assert.equal(ruido.severity, 'critico');

  const camiones = recommendCommunityMitigation('transito_camiones');
  assert.match(camiones.recommendation, /señalero/i);

  const horarios = recommendCommunityMitigation('horarios');
  assert.match(horarios.recommendation, /08:00/);

  const seguridad = recommendCommunityMitigation('seguridad');
  assert.equal(seguridad.severity, 'critico');

  const otro = recommendCommunityMitigation('otro');
  assert.ok(otro.recommendation.length > 10);
});

test('buildThreeRoleDispatch genera exactamente los 3 perfiles de obra', () => {
  const roles = buildThreeRoleDispatch(
    {
      title: 'Mover corte fuera de 12:00–13:00',
      affected_task: 'Hormigonado losa',
      role_terreno_msg: 'Ajustar ventana',
      role_capataz_msg: 'Cerrar pantalla acústica',
    },
    'admin',
    1_766_170_500
  );
  assert.equal(roles.length, 3);
  assert.equal(roles[0].role, 'Administrador de Obra');
  assert.equal(roles[0].status, 'aprobado');
  assert.equal(roles[1].role, 'Jefe de Terreno');
  assert.equal(roles[1].status, 'notificado');
  assert.match(roles[1].message, /Hormigonado losa/);
  assert.equal(roles[2].role, 'Capataz / Cuadrilla');
  assert.equal(roles[2].status, 'notificado');
});

test('isValidSimKind solo acepta los 3 eventos de respaldo ESP32', () => {
  assert.equal(isValidSimKind('noise_spike'), true);
  assert.equal(isValidSimKind('climate_uv'), true);
  assert.equal(isValidSimKind('community_complaint'), true);
  assert.equal(isValidSimKind('invalid'), false);
});
