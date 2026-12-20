/// <reference path="../modules.d.ts" />
// Reinicio de la obra de ruido: seed de la Gantt (data/seed_ruido.sql) + clasificación y avisos en código.
// Separado de noise.ts porque importa un .sql (solo Wrangler lo empaqueta; node --test no).
import seedRuido from '../../../data/seed_ruido.sql';
import { classifyAndPlan, seedTrendHistory } from './noise.ts';
import { syncGanttTasks } from './ops.ts';

/** Statements of a seed file: drops `--` comment lines, splits on `;` at line end. */
export const splitSql = (sql: string) =>
  sql
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n')
    .split(/;\s*\n/)
    .map((s) => s.trim().replace(/;$/, ''))
    .filter(Boolean);

export async function resetNoise(db: D1Database, now: number) {
  const statements = [...splitSql(seedRuido), 'DELETE FROM insights', 'DELETE FROM tasks', 'DELETE FROM reports'];
  await db.batch(statements.map((s) => db.prepare(s)));
  await classifyAndPlan(db, now);
  await seedTrendHistory(db, now);
  await syncGanttTasks(db, now);
  return statements.length;
}
