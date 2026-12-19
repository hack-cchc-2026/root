// Pure helpers for the replay clock (no Worker-only imports, so node:test can load them).
export type RoutePoint = { t: number; lat: number; lon: number; speed_kmh: number };

// shortcut: Chile is UTC-3 all of December (same convention as data/seed.sql); use a TZ library if the demo moves to winter time.
const UTC_OFFSET_S = -3 * 3600;

/** Unix time of local midnight for the day containing `now`. */
export function localMidnight(now: number): number {
  return Math.floor((now + UTC_OFFSET_S) / 86400) * 86400 - UTC_OFFSET_S;
}

/** "08:25" → seconds since midnight. */
export function hhmmToSeconds(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 3600 + m * 60;
}

/** Index one past the last point due after `elapsedSim` simulated seconds. */
export function dueUntil(points: RoutePoint[], from: number, elapsedSim: number): number {
  let i = from;
  while (i < points.length && points[i].t <= elapsedSim) i++;
  return i;
}

export type ReplayRow = { route: string; vehicle_id: string; started_at: number; sim_start: number; speed: number; next_index: number; total: number };

/** Simulated elapsed seconds since the first point, capped at the last point. */
export function simElapsed(row: ReplayRow, points: RoutePoint[], now: number): number {
  return Math.min((now - row.started_at) * row.speed, points.at(-1)!.t);
}
