/// <reference path="../modules.d.ts" />
// Demo replay: a recorded route plays on a simulated clock. "Lazy": nothing runs in the background;
// every tick (panel polling or a script) ingests the points that are already due. Workers can't keep a
// loop alive for minutes, and this way a closed panel simply pauses the replay.
import lateRebar from '../../../data/routes/late-rebar.json';
import seed from '../../../data/seed.sql';
import { ingestPositions, type IngestResult } from './positions.ts';
import { dueUntil, hhmmToSeconds, localMidnight, simElapsed, type ReplayRow, type RoutePoint } from './clock.ts';

type Route = { vehicle_id: string; start_local: string; points: RoutePoint[] };

export const ROUTES: Record<string, Route> = { 'late-rebar': lateRebar as Route };

export async function startReplay(db: D1Database, routeName: string, speed: number, now: number) {
  const route = ROUTES[routeName];
  if (!route) return null;
  const sim_start = localMidnight(now) + hhmmToSeconds(route.start_local);
  // A new run starts from a clean truck: old positions would mix into the ETA average.
  await db.batch([
    db.prepare('DELETE FROM positions WHERE vehicle_id = ?').bind(route.vehicle_id),
    db
      .prepare(
        `INSERT INTO replay (id, route, vehicle_id, started_at, sim_start, speed, next_index, total)
         VALUES (1, ?, ?, ?, ?, ?, 0, ?)
         ON CONFLICT (id) DO UPDATE SET route = excluded.route, vehicle_id = excluded.vehicle_id,
           started_at = excluded.started_at, sim_start = excluded.sim_start, speed = excluded.speed,
           next_index = 0, total = excluded.total`,
      )
      .bind(routeName, route.vehicle_id, now, sim_start, speed, route.points.length),
  ]);
  return { route: routeName, vehicle_id: route.vehicle_id, sim_start, speed, total: route.points.length };
}


export type TickResult =
  | { active: false }
  | { active: true; sim_now: number; done: boolean; progress: number; total: number; ingested: number; result: IngestResult | null };

export async function tickReplay(db: D1Database, now: number): Promise<TickResult> {
  const row = await db.prepare('SELECT * FROM replay WHERE id = 1').first<ReplayRow>();
  const route = row && ROUTES[row.route];
  if (!row || !route) return { active: false };

  const elapsedSim = (now - row.started_at) * row.speed;
  const sim_now = row.sim_start + simElapsed(row, route.points, now);
  const to = dueUntil(route.points, row.next_index, elapsedSim);
  let ingested = 0;
  let result: IngestResult | null = null;

  if (to > row.next_index) {
    // Claim the batch atomically so two pollers never ingest the same points.
    const claim = await db
      .prepare('UPDATE replay SET next_index = ? WHERE id = 1 AND next_index = ?')
      .bind(to, row.next_index)
      .run();
    if (claim.meta.changes === 1) {
      const due = route.points.slice(row.next_index, to);
      result = await ingestPositions(
        db,
        row.vehicle_id,
        due.map((p) => ({ vehicle_id: row.vehicle_id, ts: row.sim_start + p.t, lat: p.lat, lon: p.lon, speed_kmh: p.speed_kmh })),
      );
      ingested = due.length;
    }
  }
  const progress = Math.max(to, row.next_index);
  return { active: true, sim_now, done: progress >= route.points.length, progress, total: route.points.length, ingested, result };
}

/** Clock of the demo: the replay's simulated time while one is loaded, real time otherwise. */
export async function demoNow(db: D1Database, now: number): Promise<number> {
  const row = await db.prepare('SELECT * FROM replay WHERE id = 1').first<ReplayRow>();
  const route = row && ROUTES[row.route];
  return row && route ? row.sim_start + simElapsed(row, route.points, now) : now;
}

/** Back to the seed state: data/seed.sql in one transaction, plus no replay running. */
export async function resetDemo(db: D1Database): Promise<number> {
  const statements = seed
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n')
    .split(/;\s*\n/)
    .map((s) => s.trim().replace(/;$/, ''))
    .filter(Boolean);
  await db.batch([...statements.map((s) => db.prepare(s)), db.prepare('DELETE FROM replay')]);
  return statements.length;
}
