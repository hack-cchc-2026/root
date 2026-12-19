// B10: cron before each window. A truck that is silent shortly before its window is a risk the GPS can't flag.

export const LEAD_MIN = 60; // look at windows starting within the next hour
export const SILENT_MIN = 15; // no position in this long = silent

export type WindowCheckRow = {
  window_id: number;
  order_id: string;
  start_at: number;
  restriction_id: number | null;
  restriction_status: 'open' | 'at_risk' | 'released' | null;
  last_position_ts: number | null;
  already_checked: number;
};

/** Windows that need an alert now: start soon, restriction still open, truck silent, not alerted before. */
export function dueWindowChecks(rows: WindowCheckRow[], now: number): WindowCheckRow[] {
  return rows.filter(
    (r) =>
      r.start_at > now &&
      r.start_at <= now + LEAD_MIN * 60 &&
      r.restriction_status === 'open' &&
      !r.already_checked &&
      (r.last_position_ts == null || r.last_position_ts < now - SILENT_MIN * 60),
  );
}

const ROWS_SQL = `SELECT w.id AS window_id, o.id AS order_id, w.start_at, r.id AS restriction_id, r.status AS restriction_status,
        (SELECT MAX(p.ts) FROM positions p WHERE p.vehicle_id = t.vehicle_id) AS last_position_ts,
        EXISTS (SELECT 1 FROM events e WHERE e.type = 'window_check' AND json_extract(e.detail_json, '$.window_id') = w.id) AS already_checked
 FROM windows w JOIN orders o ON o.window_id = w.id LEFT JOIN trucks t ON t.order_id = o.id LEFT JOIN restrictions r ON r.order_id = o.id
 WHERE w.status = 'booked' AND w.start_at > ? AND w.start_at <= ?`;

/** Marks each due restriction at risk and returns the windows the agent should look at. */
export async function runWindowChecks(db: D1Database, now: number): Promise<number[]> {
  const rows = (await db.prepare(ROWS_SQL).bind(now, now + LEAD_MIN * 60).all<WindowCheckRow>()).results;
  const due = dueWindowChecks(rows, now);
  if (!due.length) return [];
  await db.batch(
    due.flatMap((r) => [
      db
        .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'system', 'window_check', ?)")
        .bind(now, JSON.stringify({ window_id: r.window_id, order_id: r.order_id, last_position_ts: r.last_position_ts })),
      ...(r.restriction_id == null
        ? []
        : [
            db.prepare("UPDATE restrictions SET status = 'at_risk', updated_at = ? WHERE id = ? AND status = 'open'").bind(now, r.restriction_id),
            db
              .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'system', 'restriction_status', ?)")
              .bind(now, JSON.stringify({ order_id: r.order_id, from: 'open', to: 'at_risk', reason: 'no_position' })),
          ]),
    ]),
  );
  return due.map((r) => r.window_id);
}
