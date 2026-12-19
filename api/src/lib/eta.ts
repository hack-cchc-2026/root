// Scheduling math in code (docs/03-agente.md): the agent calls these, it never computes the numbers itself.
// All times are Unix seconds.

export type Point = { lat: number; lon: number };
export type Position = Point & { ts: number; speed_kmh: number | null };
export type Site = Point & { geofence_m: number };
export type Window = {
  id: number;
  resource: 'crane' | 'gate';
  start_at: number;
  end_at: number;
  status: 'free' | 'booked';
};
export type Activity = { id: string; name: string; start_at: number; hh_at_risk_per_hour: number | null };

const MIN_SPEED_KMH = 15; // a truck stuck in traffic must not push the ETA to infinity
const SPEED_SAMPLES = 5;
// shortcut: straight line × 1.3 approximates road distance; upgrade to a routing API if ETAs drift in tests with the real route.
const ROAD_FACTOR = 1.3;

export function haversineKm(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export type Eta = { eta_ts: number; distance_km: number; speed_kmh: number; arrived: boolean };

/** positions sorted by ts ascending. Missing speed counts as 0 (pessimistic, floored at MIN_SPEED_KMH). */
export function estimateEta(positions: Position[], site: Site, now: number): Eta | null {
  const last = positions.at(-1);
  if (!last) return null;
  const straight = haversineKm(last, site);
  if (straight * 1000 <= site.geofence_m) {
    return { eta_ts: now, distance_km: 0, speed_kmh: 0, arrived: true };
  }
  const distance_km = straight * ROAD_FACTOR;
  const recent = positions.slice(-SPEED_SAMPLES).map((p) => p.speed_kmh ?? 0);
  const speed_kmh = Math.max(recent.reduce((s, v) => s + v, 0) / recent.length, MIN_SPEED_KMH);
  return { eta_ts: now + Math.round((distance_km / speed_kmh) * 3600), distance_km, speed_kmh, arrived: false };
}

export function delayMin(eta_ts: number, window_start: number): number {
  return Math.max(0, Math.round((eta_ts - window_start) / 60));
}

export function isAtRisk(eta_ts: number, window_start: number, margin_min: number): boolean {
  return eta_ts > window_start + margin_min * 60;
}

export type Conflict =
  | { type: 'window'; window_id: number; delay_min: number }
  | { type: 'crane'; window_id: number; overlap_min: number }
  | { type: 'activity'; activity_id: string; delay_min: number; hh_at_risk: number };

export type OrderSchedule = {
  eta_ts: number;
  window: Window;
  needs_crane: boolean;
  margin_min: number;
  activity?: Activity;
};

/**
 * Conflicts if the unload starts at the ETA and lasts as long as its committed window.
 * Crew impact is reported inside the activity conflict (crew waiting = HH at risk).
 */
export function detectConflicts(order: OrderSchedule, windows: Window[]): Conflict[] {
  const { eta_ts, window, needs_crane, margin_min, activity } = order;
  if (!isAtRisk(eta_ts, window.start_at, margin_min)) return [];

  const conflicts: Conflict[] = [
    { type: 'window', window_id: window.id, delay_min: delayMin(eta_ts, window.start_at) },
  ];
  const unloadEnd = eta_ts + (window.end_at - window.start_at);

  if (needs_crane) {
    for (const w of windows) {
      if (w.id === window.id || w.resource !== 'crane' || w.status !== 'booked') continue;
      const overlap = Math.min(unloadEnd, w.end_at) - Math.max(eta_ts, w.start_at);
      if (overlap > 0) conflicts.push({ type: 'crane', window_id: w.id, overlap_min: Math.round(overlap / 60) });
    }
  }

  if (activity && unloadEnd > activity.start_at) {
    const delay = Math.round((unloadEnd - activity.start_at) / 60);
    const hh = ((activity.hh_at_risk_per_hour ?? 0) * delay) / 60;
    conflicts.push({ type: 'activity', activity_id: activity.id, delay_min: delay, hh_at_risk: Math.round(hh * 10) / 10 });
  }
  return conflicts;
}

/** Free windows of a resource that start at or after `from`, fit `duration` and end before the unload cutoff. */
export function findFreeWindows(
  windows: Window[],
  resource: Window['resource'],
  from: number,
  duration: number,
  cutoff?: number | null,
): Window[] {
  return windows
    .filter(
      (w) =>
        w.status === 'free' &&
        w.resource === resource &&
        w.start_at >= from &&
        w.end_at - w.start_at >= duration &&
        (cutoff == null || w.end_at <= cutoff),
    )
    .sort((a, b) => a.start_at - b.start_at);
}
