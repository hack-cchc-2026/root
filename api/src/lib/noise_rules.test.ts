import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activeNoisyActivity, DEFAULT_CONFIG, evaluate, isWorkHour, leqEnergy, limitAt, localMinuteOfDay, minuteLeqs, type Minute, type NoisyActivity } from './noise_rules.ts';

const cfg = DEFAULT_CONFIG;
const always = () => true;
const never = () => false;
/** Serie de minutos con los Leq dados, partiendo del minuto 1000. */
const series = (...leqs: number[]): Minute[] => leqs.map((leq, i) => ({ minute: 1000 + i, leq, lmax: leq, n: 6 }));

test('Leq energético: dos niveles iguales dan el mismo; 60 y 70 dan ~67,4', () => {
  assert.equal(leqEnergy([65, 65]), 65);
  assert.ok(Math.abs(leqEnergy([60, 70]) - 67.4) < 0.05);
});

test('Leq de 1 min agrupa las muestras de 10 s y aplica el offset de calibración', () => {
  const t0 = 1000 * 60;
  const ms = minuteLeqs([0, 10, 20, 30, 40, 50].map((s) => ({ ts: t0 + s, leq_10s: 70 })).concat([{ ts: t0 + 60, leq_10s: 50 }]), 2);
  assert.deepEqual(ms.map((m) => [m.minute, m.leq, m.n]), [[1000, 72, 6], [1001, 52, 1]]);
});

test('en horario: alerta recién al tercer minuto seguido sobre 60', () => {
  assert.equal(evaluate(series(65, 66), null, cfg, always).action, 'none');
  assert.equal(evaluate(series(65, 55, 66, 67), null, cfg, always).action, 'none');
  const e = evaluate(series(55, 65, 70, 66), null, cfg, always);
  assert.deepEqual(e, { action: 'open', ts_inicio: 1001 * 60, leq_max: 70, offhours: false, minutes: 3 });
});

test('minutos no contiguos no cuentan como racha', () => {
  const ms: Minute[] = [1000, 1001, 1005].map((minute) => ({ minute, leq: 70, lmax: 70, n: 6 }));
  assert.equal(evaluate(ms, null, cfg, always).action, 'none');
});

test('fuera de horario: basta un minuto sobre 55', () => {
  assert.equal(evaluate(series(56), null, cfg, never).action, 'open');
  assert.equal(evaluate(series(54), null, cfg, never).action, 'none');
});

test('de noche (21–07 h, DS 38) el límite baja a 45; de 17 a 21 h sigue en 55', () => {
  // 2027-03-25 23:00 Chile (UTC-3) = 26-mar 02:00 UTC; 19:00 Chile = 22:00 UTC
  const at = (iso: string, leq: number): Minute[] => [{ minute: Date.parse(iso) / 60000, leq, lmax: leq, n: 6 }];
  assert.equal(evaluate(at('2027-03-26T02:00:00Z', 50), null, cfg, never).action, 'open');
  assert.equal(evaluate(at('2027-03-26T02:00:00Z', 44), null, cfg, never).action, 'none');
  assert.equal(evaluate(at('2027-03-25T22:00:00Z', 50), null, cfg, never).action, 'none');
  assert.equal(limitAt(cfg, Date.parse('2027-03-25T10:30:00Z') / 1000, false), 55); // 07:30 Chile
});

test('escala una sola vez a los 15 min y se cierra con el primer minuto bajo el umbral', () => {
  const open = { ts_inicio: 1000 * 60, escalado: false };
  assert.equal(evaluate(series(...Array(14).fill(70)), open, cfg, always).action, 'update');
  const e = evaluate(series(...Array(15).fill(70)), open, cfg, always);
  assert.deepEqual(e, { action: 'escalate', leq_max: 70, minutes: 15 });
  assert.equal(evaluate(series(...Array(20).fill(70)), { ...open, escalado: true }, cfg, always).action, 'update');
  assert.equal(evaluate(series(70, 70, 58), open, cfg, always).action, 'close');
});

test('horario Ñuñoa: L-V 08-17, sábado 09-14, domingo y feriado no', () => {
  const h = cfg.horario;
  assert.equal(isWorkHour(4, 8 * 60, h), true);
  assert.equal(isWorkHour(4, 17 * 60, h), false);
  assert.equal(isWorkHour(6, 13 * 60, h), true);
  assert.equal(isWorkHour(6, 15 * 60, h), false);
  assert.equal(isWorkHour(0, 10 * 60, h), false);
  assert.equal(isWorkHour(4, 10 * 60, h, true), false);
});

test('hora local de Chile', () => {
  assert.equal(localMinuteOfDay(Date.UTC(2026, 11, 20, 19, 50) / 1000), 16 * 60 + 50); // UTC-3 en verano
});

test('faena → capataz: la ruidosa en curso con más dB esperado', () => {
  const acts: NoisyActivity[] = [
    { id: 3, nombre: 'Empalmes provisorios', inicio: '2027-03-08', fin: '2027-04-05', nivel: 'medio', db_esperado: 72, responsable_role: 'jefe_obra' },
    { id: 5, nombre: 'Excavación y hormigonado pilas de socalzado', inicio: '2027-03-18', fin: '2027-05-06', nivel: 'alto', db_esperado: 88, responsable_role: 'capataz_tierras' },
    { id: 6, nombre: 'Excavación masiva por etapas', inicio: '2027-04-09', fin: '2027-06-04', nivel: 'alto', db_esperado: 88, responsable_role: 'capataz_tierras' },
  ];
  assert.equal(activeNoisyActivity(acts, '2027-03-25')?.id, 5);
  assert.equal(activeNoisyActivity(acts, '2027-03-10')?.id, 3);
  assert.equal(activeNoisyActivity(acts, '2027-01-10'), null);
});
