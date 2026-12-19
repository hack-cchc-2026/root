// Plate capture persistence and order matching for YOLO gate camera (0003_plate_captures.sql).

export const DEMO_PLATE_TO_TRUCK: Record<string, string> = {
  KJTR48: 'truck-1', // OC-1001 Aceros del Sur
  PLXZ92: 'truck-2', // OC-1002 Hormigones Cordillera
  RTGH15: 'truck-3', // OC-1003 Cerámicas Andinas
  BCDE24: 'truck-4', // OC-1004 Moldajes Pacífico
};

export type CameraSource = 'notebook_webcam' | 'mobile_camera' | 'upload' | 'sim';

export type PlateCaptureInput = {
  site_id: string;
  plate: string;
  vehicle_class: string;
  confidence: number;
  bbox?: number[] | null;
  camera_source: CameraSource;
  photo_data_url: string;
  annotated_photo_data_url?: string | null;
  detected_at?: string;
};

export type PlateCaptureRow = {
  id: string;
  site_id: string;
  order_id: string | null;
  plate: string;
  vehicle_class: string | null;
  confidence: number;
  bbox_json: string | null;
  camera_source: string;
  photo_data_url: string;
  annotated_photo_data_url: string | null;
  captured_at: string;
};

export function normalizePlate(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (cleaned.length === 6 && /^[A-Z]{4}\d{2}$/.test(cleaned)) {
    return `${cleaned.slice(0, 4)}-${cleaned.slice(4)}`;
  }
  if (cleaned.length === 6 && /^[A-Z]{2}\d{4}$/.test(cleaned)) {
    return `${cleaned.slice(0, 2)}-${cleaned.slice(2)}`;
  }
  return raw.toUpperCase().trim() || 'DESCONOCIDA';
}

export async function matchTruckByPlate(
  db: D1Database,
  plate: string
): Promise<{ truck_id: string; order_id: string; vehicle_id: string; supplier_id: string } | null> {
  const compact = plate.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const mappedTruckId = DEMO_PLATE_TO_TRUCK[compact];

  if (mappedTruckId) {
    const byId = await db
      .prepare('SELECT id AS truck_id, order_id, vehicle_id, supplier_id FROM trucks WHERE id = ? LIMIT 1')
      .bind(mappedTruckId)
      .first<{ truck_id: string; order_id: string; vehicle_id: string; supplier_id: string }>();
    if (byId) return byId;
  }

  const byVehicle = await db
    .prepare(
      "SELECT id AS truck_id, order_id, vehicle_id, supplier_id FROM trucks WHERE REPLACE(REPLACE(UPPER(vehicle_id), '-', ''), ' ', '') = ? LIMIT 1"
    )
    .bind(compact)
    .first<{ truck_id: string; order_id: string; vehicle_id: string; supplier_id: string }>();
  return byVehicle ?? null;
}

export async function recordPlateCapture(db: D1Database, input: PlateCaptureInput) {
  const normalized = normalizePlate(input.plate);
  const matched =
    normalized !== 'DESCONOCIDA' ? await matchTruckByPlate(db, normalized) : null;

  const id = `cap-${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const capturedAt = input.detected_at ?? new Date().toISOString();
  const bboxJson = Array.isArray(input.bbox) ? JSON.stringify(input.bbox) : null;
  const orderId = matched?.order_id ?? null;

  await db
    .prepare(
      `INSERT INTO plate_captures
       (id, site_id, order_id, plate, vehicle_class, confidence, bbox_json, camera_source, photo_data_url, annotated_photo_data_url, captured_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      input.site_id,
      orderId,
      normalized,
      input.vehicle_class,
      input.confidence,
      bboxJson,
      input.camera_source,
      input.photo_data_url,
      input.annotated_photo_data_url ?? null,
      capturedAt
    )
    .run();

  await db
    .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'device', 'gate:yolo_detected', ?)")
    .bind(
      Math.floor(Date.now() / 1000),
      JSON.stringify({
        capture_id: id,
        plate: normalized,
        vehicle_class: input.vehicle_class,
        confidence: input.confidence,
        camera_source: input.camera_source,
        order_id: orderId,
        truck_id: matched?.truck_id ?? null,
        status: orderId ? 'matched_order' : 'unscheduled_visitor',
      })
    )
    .run();

  return {
    capture: {
      id,
      site_id: input.site_id,
      order_id: orderId,
      plate: normalized,
      vehicle_class: input.vehicle_class,
      confidence: input.confidence,
      bbox_json: bboxJson,
      camera_source: input.camera_source,
      photo_data_url: input.photo_data_url,
      annotated_photo_data_url: input.annotated_photo_data_url ?? null,
      captured_at: capturedAt,
    } satisfies PlateCaptureRow,
    matched,
    label: orderId ? `OC vinculada: ${orderId}` : 'Vehículo no programado / visita',
  };
}

export async function listPlateCaptures(db: D1Database, limit = 40): Promise<PlateCaptureRow[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const { results } = await db
    .prepare(
      `SELECT id, site_id, order_id, plate, vehicle_class, confidence, bbox_json,
              camera_source, photo_data_url, annotated_photo_data_url, captured_at
       FROM plate_captures
       ORDER BY captured_at DESC
       LIMIT ?`
    )
    .bind(safeLimit)
    .all<PlateCaptureRow>();
  return results;
}
