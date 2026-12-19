// Arrival (docs/04-api.md §1): QR scanned by the gate keeper (U8) or RFID card at the gate. The only place a restriction is released.
import { delayMin } from './eta.ts';
import { simElapsed, type ReplayRow, type RoutePoint } from './clock.ts';

/** Exactly one key identifies the truck: the QR token (U8) or the RFID card uid. */
export type ArrivalInput = { gate: string; ts: number | null } & ({ uid: string; token?: never } | { token: string; uid?: never });

export const isArrivalToken = (t: string) => /^[A-Za-z0-9-]{8,64}$/.test(t);

/** Validates an untrusted body. uid is normalized to uppercase hex without separators. */
export function parseArrival(body: unknown): ArrivalInput | string {
  if (typeof body !== 'object' || body === null) return 'body must be a JSON object';
  const b = body as Record<string, unknown>;
  if (typeof b.gate !== 'string' || !b.gate || b.gate.length > 64) return 'gate: string 1-64';
  if (b.ts != null && (!Number.isInteger(b.ts) || (b.ts as number) < 0)) return 'ts: unix seconds or null';
  const ts = (b.ts as number | null) ?? null;
  if ((b.uid == null) === (b.token == null)) return 'send exactly one of uid or token';
  if (b.token != null) {
    if (typeof b.token !== 'string' || !isArrivalToken(b.token)) return 'token: 8-64 chars [A-Za-z0-9-]';
    return { gate: b.gate, token: b.token, ts };
  }
  if (typeof b.uid !== 'string') return 'uid: hex string';
  const uid = b.uid.replace(/[\s:-]/g, '').toUpperCase();
  if (!/^[0-9A-F]{8,20}$/.test(uid)) return 'uid: 4-10 bytes in hex';
  return { gate: b.gate, uid, ts };
}

/** On time = arrived by the start of the committed window (delayMin rounds to the minute). */
export function arrivalOutcome(ts: number, window_start: number) {
  const delay_min = delayMin(ts, window_start);
  return { delay_min, on_time: delay_min === 0 };
}

export type ArrivalResult = {
  truck_id: string;
  order_id: string;
  ts: number;
  delay_min: number;
  on_time: boolean;
  /** card already registered for this truck: nothing changed */
  duplicate: boolean;
};

type ArrivalContext = {
  truck_id: string;
  vehicle_id: string;
  order_id: string;
  supplier_id: string;
  window_start: number;
  restriction_id: number | null;
  restriction_status: string | null;
  prev_ts: number | null;
  prev_delay: number | null;
  prev_on_time: number | null;
};

const CONTEXT_SQL = `SELECT t.id AS truck_id, t.vehicle_id, t.order_id, t.supplier_id, w.start_at AS window_start,
        r.id AS restriction_id, r.status AS restriction_status,
        a.ts AS prev_ts, a.delay_min AS prev_delay, a.on_time AS prev_on_time
 FROM trucks t
 JOIN orders o ON o.id = t.order_id
 -- Punctuality is against the window the supplier committed to: an approved proposal moves the order to a new
 -- window because the supplier was late, so use the window the first approved proposal moved it from.
 JOIN windows w ON w.id = COALESCE(
   (SELECT json_extract(p.plan_json, '$.old_window_id') FROM proposals p
    WHERE p.order_id = o.id AND p.status = 'approved' ORDER BY p.id LIMIT 1),
   o.window_id)
 LEFT JOIN restrictions r ON r.order_id = o.id
 LEFT JOIN arrivals a ON a.id = (SELECT MAX(id) FROM arrivals WHERE truck_id = t.id)
 WHERE t.%KEY% = ?`;

/**
 * Registers the arrival, releases the restriction and updates the supplier score in one transaction.
 * null = unknown card or token. A repeated scan or swipe returns the first arrival with duplicate: true.
 * `routes` = replay.ts ROUTES, passed in so this module stays loadable by node:test (replay.ts imports .sql).
 */
export async function registerArrival(
  db: D1Database,
  input: ArrivalInput,
  now: number,
  routes: Record<string, { points: RoutePoint[] }>,
): Promise<ArrivalResult | null> {
  const [ctxRes, replayRes] = await db.batch([
    input.token != null
      ? db.prepare(CONTEXT_SQL.replace('%KEY%', 'arrival_token')).bind(input.token)
      : db.prepare(CONTEXT_SQL.replace('%KEY%', 'rfid_uid')).bind(input.uid),
    db.prepare('SELECT * FROM replay WHERE id = 1'),
  ]);
  const ctx = ctxRes.results[0] as ArrivalContext | undefined;
  if (!ctx) return null;

  if (ctx.prev_ts != null) {
    return { truck_id: ctx.truck_id, order_id: ctx.order_id, ts: ctx.prev_ts, delay_min: ctx.prev_delay ?? 0, on_time: ctx.prev_on_time === 1, duplicate: true };
  }

  // During the demo the window lives on the simulated clock: measure the arrival on the same clock.
  const replay = replayRes.results[0] as ReplayRow | undefined;
  const route = replay && routes[replay.route];
  const ts = replay && route && replay.vehicle_id === ctx.vehicle_id ? replay.sim_start + simElapsed(replay, route.points, now) : (input.ts ?? now);
  const { delay_min, on_time } = arrivalOutcome(ts, ctx.window_start);

  // shortcut: the "already arrived" check above is not atomic with these writes; two scans within the same
  // few milliseconds could count twice. The confirm button disables itself; add a unique index if that changes.
  const writes = [
    db.prepare('INSERT INTO arrivals (truck_id, ts, on_time, delay_min) VALUES (?, ?, ?, ?)').bind(ctx.truck_id, ts, on_time ? 1 : 0, delay_min),
    db
      .prepare(`UPDATE suppliers SET ${on_time ? 'on_time = on_time + 1' : 'late = late + 1'} WHERE id = ?`)
      .bind(ctx.supplier_id),
    db
      .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'device', 'arrival', ?)")
      .bind(ts, JSON.stringify({ gate: input.gate, via: input.token != null ? 'qr' : 'rfid', truck_id: ctx.truck_id, order_id: ctx.order_id, delay_min, on_time })),
  ];
  if (ctx.restriction_id != null && ctx.restriction_status !== 'released') {
    writes.push(
      db.prepare("UPDATE restrictions SET status = 'released', updated_at = ? WHERE id = ?").bind(ts, ctx.restriction_id),
      db
        .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'system', 'restriction_status', ?)")
        .bind(ts, JSON.stringify({ order_id: ctx.order_id, from: ctx.restriction_status ?? 'open', to: 'released', eta_ts: ts, delay_min })),
    );
  }
  await db.batch(writes);
  return { truck_id: ctx.truck_id, order_id: ctx.order_id, ts, delay_min, on_time, duplicate: false };
}

/** Public view for the driver's QR page and the gate keeper's confirm page. Changes nothing. */
export async function getArrivalPass(db: D1Database, token: string) {
  return db
    .prepare(
      `SELECT t.id AS truck_id, o.id AS order_id, o.material, o.quantity, o.unit, s.name AS supplier, t.eta_ts,
              w.start_at AS window_start, w.end_at AS window_end, w.resource,
              a.ts AS arrived_ts, a.delay_min, a.on_time
       FROM trucks t
       JOIN orders o ON o.id = t.order_id
       JOIN suppliers s ON s.id = t.supplier_id
       JOIN windows w ON w.id = o.window_id
       LEFT JOIN arrivals a ON a.id = (SELECT MAX(id) FROM arrivals WHERE truck_id = t.id)
       WHERE t.arrival_token = ?`,
    )
    .bind(token)
    .first<{
      truck_id: string; order_id: string; material: string; quantity: number; unit: string; supplier: string;
      eta_ts: number | null; window_start: number; window_end: number; resource: string;
      arrived_ts: number | null; delay_min: number | null; on_time: number | null;
    }>();
}
