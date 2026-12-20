import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recommendCommunityMitigation } from './comunidad.ts';
import {
  buildProactiveForecast24h,
  buildReasoningChain,
  buildThreeRoleDispatch,
  DEFAULT_AIR_HISTORY,
  isValidSimKind,
  selectPrimaryAlert,
  type AntiparalisisAction,
  type GanttFocus,
} from './antiparalisis.ts';

const FOCUS: GanttFocus = {
  id: 5,
  edt: '2.2',
  nombre: 'Excavación y hormigonado pilas de socalzado',
  critica: true,
  holgura: 0,
  inicio: '2027-03-18',
  fin: '2027-05-06',
  successors_count: 3,
};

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

test('isValidSimKind acepta los 4 eventos de respaldo ESP32 incluido PM10', () => {
  assert.equal(isValidSimKind('noise_spike'), true);
  assert.equal(isValidSimKind('climate_uv'), true);
  assert.equal(isValidSimKind('air_quality_pm10'), true);
  assert.equal(isValidSimKind('community_complaint'), true);
  assert.equal(isValidSimKind('invalid'), false);
});

test('selectPrimaryAlert destaca la alerta crítica #1 con why_it_matters y razonamiento 3 pasos', () => {
  const actions: AntiparalisisAction[] = [
    {
      id: 1,
      agent: 'comunidades',
      severity: 'alto',
      title: 'Queja vecinal',
      pattern_summary: 'p',
      recommended_action: 'Mitigar',
      affected_task: 'Acceso norte',
      role_terreno_msg: 't',
      role_capataz_msg: 'c',
      status: 'pendiente',
      approved_by: null,
      approved_at: null,
      dispatched_roles: [],
      source_ref: 'COM-001',
      created_at: 100,
    },
    {
      id: 2,
      agent: 'clima',
      severity: 'critico',
      title: 'Pico PM10 (186 µg/m³) + viento',
      pattern_summary: 'p2',
      recommended_action: 'Activar humectación',
      affected_task: 'Excavación',
      role_terreno_msg: 't2',
      role_capataz_msg: 'c2',
      status: 'pendiente',
      approved_by: null,
      approved_at: null,
      dispatched_roles: [],
      source_ref: 'sim-air-pm10',
      created_at: 200,
    },
  ];
  const { primary, secondary } = selectPrimaryAlert(actions, FOCUS, { pm10: 186, pm25: 64, windKmh: 28 });
  assert.ok(primary);
  assert.equal(primary.id, 2);
  assert.equal(primary.is_primary, true);
  assert.equal(primary.foco_edt, '2.2');
  assert.equal(primary.why_it_matters.metrics.length, 3);
  assert.match(primary.reasoning.signals, /PM10 186/);
  assert.equal(secondary.length, 1);

  const chain = buildReasoningChain(actions[0], { ganttEdt: '2.2', openComplaints: 2 });
  assert.match(chain.signals, /QR/);
});

test('buildProactiveForecast24h cruza Gantt con viento/PM10/ruido', () => {
  const f = buildProactiveForecast24h({
    ganttFocus: FOCUS,
    climate: {
      temp_c: 31.5,
      uv_index: 10,
      rain_prob_pct: 5,
      condition: 'calor',
      peak_window: '13:00–15:30',
      alert_level: 'precaucion',
      updated_at: 1,
      pm10_ugm3: 186,
      pm25_ugm3: 64,
      wind_kmh: 28,
      wind_dir: 'Norte',
      air_zone: 'Excavaciones',
      air_history: DEFAULT_AIR_HISTORY,
    },
    noiseTrend: '3 días sobre 60 dB',
  });
  assert.equal(f.risk_level, 'critico');
  assert.match(f.forecast_summary, /2\.2/);
  assert.match(f.forecast_summary, /PM10 186/);
});
