// Single entry for truck positions: fleet API adapter, fleet webhook, replay and driver link (docs/04-api.md §1).
import { estimateEta, isAtRisk, delayMin, type Position } from './eta.ts';

export type PositionInput = { vehicle_id: string; ts: number; lat: number; lon: number; speed_kmh: number | null };

/** Validates an untrusted body. Returns the position or an error message. */
export function parsePosition(body: unknown, now: number): PositionInput | string {
  if (typeof body !== 'object' || body === null) return 'body must be a JSON object';
  const b = body as Record<string, unknown>;
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  if (typeof b.vehicle_id !== 'string' || !b.vehicle_id || b.vehicle_id.length > 64) return 'vehicle_id: string 1-64';
  if (!num(b.lat) || (b.lat as number) < -90 || (b.lat as number) > 90) return 'lat: number -90..90';
  if (!num(b.lon) || (b.lon as number) < -180 || (b.lon as number) > 180) return 'lon: number -180..180';
  if (b.speed_kmh != null && (!num(b.speed_kmh) || (b.speed_kmh as number) < 0 || (b.speed_kmh as number) > 200))
    return 'speed_kmh: number 0..200 or null';
  if (b.ts != null && (!Number.isInteger(b.ts) || (b.ts as number) < 0)) return 'ts: unix seconds or null';
  return {
    vehicle_id: b.vehicle_id,
    ts: (b.ts as number | null) ?? now,
    lat: b.lat as number,
    lon: b.lon as number,
    speed_kmh: (b.speed_kmh as number | null) ?? null,
  };
}

export type IngestResult = {
  truck_id: string;
  order_id: string;
  eta_ts: number;
  delay_min: number;
  status: 'on_time' | 'at_risk' | 'arrived';
  restriction: 'open' | 'at_risk' | 'released';
  /** restriction just became at_risk: the caller triggers the agent */
  became_at_risk: boolean;
};

type TruckContext = {
  truck_id: string;
  order_id: string;
  alert_margin_min: number;
  window_start: number;
  lat: number;
  lon: number;
  geofence_m: number;
  restriction_id: number | null;
  restriction_status: IngestResult['restriction'] | null;
};

const CONTEXT_SQL = `SELECT t.id AS truck_id, t.order_id, s.alert_margin_min, w.start_at AS window_start,
        si.lat, si.lon, si.geofence_m, r.id AS restriction_id, r.status AS restriction_status
 FROM trucks t
 JOIN orders o ON o.id = t.order_id
 JOIN suppliers s ON s.id = t.supplier_id
 JOIN windows w ON w.id = o.window_id
 JOIN sites si ON si.id = w.site_id
 LEFT JOIN restrictions r ON r.order_id = o.id
 WHERE t.vehicle_id = ?`;

/** One position from a source (fleet webhook, driver link). null = unknown vehicle. */
export function ingestPosition(db: D1Database, p: PositionInput): Promise<IngestResult | null> {
  return ingestPositions(db, p.vehicle_id, [p]);
}

/**
 * Stores a batch of positions of one vehicle (sorted by ts), recomputes the ETA once with the last one
 * (relative to its ts, so replay can run on a simulated clock) and updates the restriction.
 * Two round trips to D1 whatever the batch size: remote D1 latency made per-point ingestion fall behind the replay.
 * null = unknown vehicle or empty batch.
 */
export async function ingestPositions(db: D1Database, vehicle_id: string, points: PositionInput[]): Promise<IngestResult | null> {
  const last = points.at(-1);
  if (!last) return null;
  const [ctxRes, recentRes] = await db.batch([
    db.prepare(CONTEXT_SQL).bind(vehicle_id),
    db.prepare('SELECT ts, lat, lon, speed_kmh FROM positions WHERE vehicle_id = ? ORDER BY ts DESC LIMIT 5').bind(vehicle_id),
  ]);
  const ctx = ctxRes.results[0] as TruckContext | undefined;
  if (!ctx) return null;

  const recent = [...(recentRes.results as Position[]).reverse(), ...points].slice(-5);
  const eta = estimateEta(recent, ctx, last.ts)!; // never null: the batch is not empty

  const atRisk = !eta.arrived && isAtRisk(eta.eta_ts, ctx.window_start, ctx.alert_margin_min);
  const old = ctx.restriction_status ?? 'open';
  // Release only happens when the arrival is confirmed (QR or RFID), never from GPS; inside the geofence it waits.
  const restriction = old === 'released' || eta.arrived ? old : atRisk ? 'at_risk' : 'open';
  const became_at_risk = restriction === 'at_risk' && old !== 'at_risk';
  const result: IngestResult = {
    truck_id: ctx.truck_id,
    order_id: ctx.order_id,
    eta_ts: eta.eta_ts,
    delay_min: delayMin(eta.eta_ts, ctx.window_start),
    status: eta.arrived ? 'arrived' : atRisk ? 'at_risk' : 'on_time',
    restriction,
    became_at_risk,
  };

  const insert = db.prepare('INSERT INTO positions (vehicle_id, ts, lat, lon, speed_kmh) VALUES (?, ?, ?, ?, ?)');
  const writes = [
    ...points.map((p) => insert.bind(vehicle_id, p.ts, p.lat, p.lon, p.speed_kmh)),
    db.prepare('UPDATE trucks SET eta_ts = ? WHERE id = ?').bind(eta.eta_ts, ctx.truck_id),
  ];
  if (restriction !== old && ctx.restriction_id != null) {
    writes.push(
      db.prepare('UPDATE restrictions SET status = ?, updated_at = ? WHERE id = ?').bind(restriction, last.ts, ctx.restriction_id),
      db
        .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'system', 'restriction_status', ?)")
        .bind(last.ts, JSON.stringify({ order_id: ctx.order_id, from: old, to: restriction, eta_ts: eta.eta_ts, delay_min: result.delay_min })),
    );
  }
  await db.batch(writes);
  return result;
}
