import { test } from 'node:test';
import assert from 'node:assert/strict';
import { climateRisks, DEMO_FORECAST, type HourForecast } from './climate.ts';
import { parsePublicComplaint, folio } from './community.ts';

const h = (hora: number, o: Partial<HourForecast> = {}): HourForecast => ({ hora, temp_c: 20, uv: 2, viento_kmh: 5, lluvia_pct: 0, pm10: 50, ...o });

test('contiguous hours over a limit merge into one band; a gap splits it', () => {
  const r = climateRisks([h(8, { pm10: 140 }), h(9, { pm10: 150 }), h(10), h(11, { pm10: 131 })]);
  assert.deepEqual(r.map((x) => [x.riesgo, x.franja, x.max]), [['pm10', '8:00–10:00', 150], ['pm10', '11:00–12:00', 131]]);
});

test('demo scenario has PM10 in the morning, UV at midday and wind in the afternoon, no heat or rain', () => {
  const r = climateRisks(DEMO_FORECAST);
  assert.deepEqual(r.map((x) => `${x.riesgo} ${x.franja}`), ['uv 13:00–15:00', 'viento 15:00–17:00', 'pm10 8:00–10:00']);
});

test('public complaint validation', () => {
  assert.deepEqual(parsePublicComplaint({ categoria: 'polvo', texto: '  mucho polvo en la vereda ', contacto: ' ' }), { categoria: 'polvo', texto: 'mucho polvo en la vereda', contacto: null });
  assert.equal(typeof parsePublicComplaint({ categoria: 'gritos', texto: 'hola hola' }), 'string');
  assert.equal(typeof parsePublicComplaint({ categoria: 'ruido', texto: 'hey' }), 'string');
  assert.equal(typeof parsePublicComplaint({ categoria: 'ruido', texto: 'ruido fuerte', contacto: 'x'.repeat(161) }), 'string');
  assert.equal(folio(7), 'COM-0007');
});
