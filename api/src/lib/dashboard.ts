// GET /api/dashboard: everything the panel shows, in one D1 round trip (docs/04-api.md §3).
import { delayMin, estimateEta, type Position } from './eta.ts';
import { localMidnight, simElapsed, type ReplayRow } from './clock.ts';
import { ROUTES } from './replay.ts';

type TruckRow = {
  truck_id: string; vehicle_id: string; order_id: string; supplier: string; material: string;
  eta_ts: number | null; window_start: number; window_end: number;
  site_lat: number; site_lon: number; geofence_m: number;
  restriction: 'open' | 'at_risk' | 'released' | null; arrived_ts: number | null;
  ts: number | null; lat: number | null; lon: number | null; speed_kmh: number | null;
};

const TRUCKS_SQL = `SELECT t.id AS truck_id, t.vehicle_id, t.order_id, s.name AS supplier, o.material, t.eta_ts,
        w.start_at AS window_start, w.end_at AS window_end, si.lat AS site_lat, si.lon AS site_lon, si.geofence_m,
        r.status AS restriction, (SELECT MAX(a.ts) FROM arrivals a WHERE a.truck_id = t.id) AS arrived_ts,
        p.ts, p.lat, p.lon, p.speed_kmh
 FROM trucks t
 JOIN orders o ON o.id = t.order_id
 JOIN suppliers s ON s.id = t.supplier_id
 JOIN windows w ON w.id = o.window_id
 JOIN sites si ON si.id = w.site_id
 LEFT JOIN restrictions r ON r.order_id = o.id
 LEFT JOIN positions p ON p.id = (SELECT id FROM positions WHERE vehicle_id = t.vehicle_id ORDER BY ts DESC LIMIT 1)
 ORDER BY w.start_at`;

export async function getDashboard(db: D1Database, now: number) {
  const day = localMidnight(now);
  const [replayRes, trucksRes, windowsRes, restrictionsRes, suppliersRes, eventsRes, proposalsRes, siteRes] = await db.batch([
    db.prepare('SELECT * FROM replay WHERE id = 1'),
    db.prepare(TRUCKS_SQL),
    db
      .prepare(
        `SELECT w.id, w.resource, w.start_at, w.end_at, w.status, o.id AS order_id, o.material, r.status AS restriction
         FROM windows w LEFT JOIN orders o ON o.window_id = w.id LEFT JOIN restrictions r ON r.order_id = o.id
         WHERE w.start_at >= ? AND w.start_at < ? ORDER BY w.start_at`,
      )
      .bind(day, day + 86400),
    db.prepare(
      `SELECT r.id, r.order_id, r.status, r.updated_at, o.material, a.name AS activity, a.start_at AS activity_start
       FROM restrictions r JOIN orders o ON o.id = r.order_id LEFT JOIN activities a ON a.id = r.activity_id
       ORDER BY a.start_at`,
    ),
    db.prepare('SELECT id, name, on_time, late, alert_margin_min FROM suppliers ORDER BY name'),
    db.prepare('SELECT id, ts, actor, type, detail_json FROM events ORDER BY id DESC LIMIT 20'),
    // Never the token: it is the approval credential and this endpoint is public.
    db.prepare(
      `SELECT p.id, p.order_id, p.kind, p.status, p.created_at, p.decided_at, p.comment, json_extract(p.plan_json, '$.summary') AS summary,
              nw.start_at AS new_start, nw.end_at AS new_end,
              (SELECT group_concat(c.name || ' pasa a ' || a.name, '; ')
               FROM json_each(p.plan_json, '$.crew_changes') j
               JOIN crews c ON c.id = json_extract(j.value, '$.crew_id')
               JOIN activities a ON a.id = json_extract(j.value, '$.activity_id')) AS crew_text
       FROM proposals p LEFT JOIN windows nw ON nw.id = json_extract(p.plan_json, '$.new_window_id') ORDER BY p.id DESC LIMIT 10`,
    ),
    // shortcut: one site (the demo); filter by site_id when the panel shows more than one.
    db.prepare('SELECT name, lat, lon, geofence_m FROM sites LIMIT 1'),
  ]);

  const row = replayRes.results[0] as ReplayRow | undefined;
  const route = row && ROUTES[row.route];
  const replay = row && route
    ? {
        active: true as const,
        route: row.route,
        sim_now: row.sim_start + simElapsed(row, route.points, now),
        progress: row.next_index,
        total: row.total,
        done: row.next_index >= row.total,
      }
    : { active: false as const };

  const trucks = (trucksRes.results as TruckRow[]).map((t) => {
    const pos: Position | null = t.ts == null ? null : { ts: t.ts, lat: t.lat!, lon: t.lon!, speed_kmh: t.speed_kmh };
    const eta = pos && estimateEta([pos], { lat: t.site_lat, lon: t.site_lon, geofence_m: t.geofence_m }, pos.ts);
    const status =
      t.arrived_ts != null || t.restriction === 'released' ? 'arrived'
      : eta?.arrived ? 'at_gate' // inside the geofence, waiting for the gate keeper to confirm (QR)
      : !pos ? 'pending'
      : t.restriction === 'at_risk' ? 'at_risk'
      : 'on_time';
    return {
      truck_id: t.truck_id,
      vehicle_id: t.vehicle_id,
      order_id: t.order_id,
      supplier: t.supplier,
      material: t.material,
      window_start: t.window_start,
      window_end: t.window_end,
      eta_ts: t.eta_ts,
      delay_min: t.eta_ts == null ? null : delayMin(t.eta_ts, t.window_start),
      status,
      position: pos && { ...pos, distance_km: eta!.distance_km },
    };
  });

  const events = (eventsRes.results as { id: number; ts: number; actor: string; type: string; detail_json: string | null }[]).map(
    ({ detail_json, ...e }) => ({ ...e, detail: detail_json ? (JSON.parse(detail_json) as Record<string, unknown>) : null }),
  );

  type WindowRow = { id: number; resource: 'crane' | 'gate'; start_at: number; end_at: number; status: 'free' | 'booked';
    order_id: string | null; material: string | null; restriction: 'open' | 'at_risk' | 'released' | null };
  type RestrictionRow = { id: number; order_id: string; status: 'open' | 'at_risk' | 'released'; updated_at: number;
    material: string; activity: string | null; activity_start: number | null };
  type SupplierRow = { id: string; name: string; on_time: number; late: number; alert_margin_min: number };
  type ProposalRow = { id: number; order_id: string; kind: string; status: 'pending' | 'approved' | 'rejected'; created_at: number;
    decided_at: number | null; comment: string | null; summary: string | null; new_start: number | null; new_end: number | null;
    crew_text: string | null };

  return {
    now,
    replay,
    trucks,
    windows: windowsRes.results as WindowRow[],
    restrictions: restrictionsRes.results as RestrictionRow[],
    suppliers: suppliersRes.results as SupplierRow[],
    events,
    proposals: proposalsRes.results as ProposalRow[],
    site: (siteRes.results[0] ?? null) as { name: string; lat: number; lon: number; geofence_m: number } | null,
  };
}
