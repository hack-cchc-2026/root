import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classify } from './noise_classify.ts';

test('faenas de la Gantt: alto, medio y bajo', () => {
  assert.equal(classify('Excavación y hormigonado pilas de socalzado').nivel, 'alto');
  assert.equal(classify('Excavación masiva por etapas').db_esperado, 88);
  assert.equal(classify('Obra gruesa piso 7 (muros + losa)').nivel, 'alto');
  assert.equal(classify('Tabiquería y shafts piso 2').nivel, 'medio');
  assert.equal(classify('Instalaciones embutidas (sanitarias, eléctricas, gas) piso 1').nivel, 'medio');
  assert.equal(classify('Cielos, revestimientos y pinturas piso 1').nivel, 'bajo');
  assert.equal(classify('Hito: Inicio de obra (entrega de terreno)').nivel, 'bajo');
});

test('sin regla: medio y marcada para revisar', () => {
  const c = classify('Algo que no existe');
  assert.equal(c.patron, null);
  assert.equal(c.nivel, 'medio');
});

test('todas las actividades de la obra A tienen regla', () => {
  const g = JSON.parse(readFileSync(new URL('../../../data/gantt_a.json', import.meta.url), 'utf8')) as { activities: { nombre: string }[] };
  assert.deepEqual(g.activities.filter((a) => classify(a.nombre).patron === null).map((a) => a.nombre), []);
});
