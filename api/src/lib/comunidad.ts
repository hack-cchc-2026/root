// Lógica de dominio y consultas D1 para el módulo Comunidades (conexión Obra ↔ Vecinos).

export const COMMUNITY_CATEGORIES = [
  'ruido',
  'polvo',
  'transito_camiones',
  'horarios',
  'seguridad',
  'otro',
] as const;
export type CommunityCategory = (typeof COMMUNITY_CATEGORIES)[number];

export const COMMUNITY_STATUSES = ['nueva', 'en_revision', 'resuelta'] as const;
export type CommunityStatus = (typeof COMMUNITY_STATUSES)[number];

export const NOTICE_CATEGORIES = ['ruido', 'transito', 'polvo', 'general'] as const;
export type NoticeCategory = (typeof NOTICE_CATEGORIES)[number];

export type CommunityComplaintInput = {
  category: CommunityCategory;
  description: string;
  neighbor_name: string | null;
  neighbor_contact: string | null;
};

export type CommunityComplaintPatch = {
  status?: CommunityStatus;
  obra_response?: string | null;
};

export type CommunityNoticeInput = {
  title: string;
  body: string;
  category: NoticeCategory;
  scheduled_for: string;
};

export type CommunitySiteInfo = {
  id: number;
  project_name: string;
  address: string;
  estimated_end_date: string;
  current_phase: string;
  progress_pct: number;
  work_hours_weekday: string;
  work_hours_saturday: string;
  work_hours_note: string;
  mitigation_measures: string[];
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  updated_at: number;
};

export type CommunityNotice = {
  id: number;
  title: string;
  body: string;
  category: NoticeCategory;
  scheduled_for: string;
  active: boolean;
  created_at: number;
};

export type CommunityComplaint = {
  id: number;
  folio: string;
  category: CommunityCategory;
  description: string;
  neighbor_name: string | null;
  neighbor_contact: string | null;
  status: CommunityStatus;
  obra_response: string | null;
  created_at: number;
  updated_at: number;
  mitigation_recommendation?: string;
};

export type CommunityMitigationPlan = {
  title: string;
  recommendation: string;
  affected_task: string;
  terreno_msg: string;
  capataz_msg: string;
  severity: 'critico' | 'alto' | 'medio';
};

export function recommendCommunityMitigation(
  category: CommunityCategory,
  description = ''
): CommunityMitigationPlan {
  const snippet = description.trim().slice(0, 90);
  const ctx = snippet ? ` («${snippet}${description.trim().length > 90 ? '…' : ''}»)` : '';
  switch (category) {
    case 'polvo':
      return {
        title: `Mitigación de polvo vecinal${ctx ? ' reportada en QR' : ''}`,
        recommendation:
          'Humectación preventiva de terreno y lavado de ruedas antes de salida; publicar aviso de aseo en el QR /comunidad.',
        affected_task: 'Control de polvo y veredas colindantes',
        terreno_msg: `Coordinar humectación inmediata y revisión de lavado de ruedas${ctx}.`,
        capataz_msg: 'Ejecutar riego de vereda exterior y humectar tolvas antes del próximo retiro.',
        severity: 'alto',
      };
    case 'ruido':
      return {
        title: 'Cruce ruido vecinal ↔ sensor cierro norte',
        recommendation:
          'Cruzar con nodo de ruido Cierro Norte, revisar pantallas acústicas y emitir aviso horario a vecinos en /comunidad.',
        affected_task: 'Excavación y hormigonado pilas de socalzado',
        terreno_msg: `Verificar fuente de ruido reportada en cierro norte y ajustar ventana de faena${ctx}.`,
        capataz_msg: 'Cerrar pantalla acústica perimetral y revisar equipos metálicos/vibradores.',
        severity: 'critico',
      };
    case 'transito_camiones':
      return {
        title: 'Ordenamiento de camiones en acceso norte',
        recommendation:
          'Desplegar señalero permanente en acceso norte y publicar ventana de descarga para vecinos en /comunidad.',
        affected_task: 'Descarga y acceso camiones portón norte',
        terreno_msg: `Regular fila de camiones para no bloquear accesos vecinales${ctx}.`,
        capataz_msg: 'Asignar señalero fijo en portón norte y coordinar espera dentro del terreno.',
        severity: 'alto',
      };
    case 'horarios':
      return {
        title: 'Verificación de horario permitido de faena',
        recommendation:
          'Confirmar registro de inicio/término dentro de horario legal (L–V 08:00–18:00 / Sáb 09:00–13:00) y responder al vecino.',
        affected_task: 'Control de acceso y apertura de obra',
        terreno_msg: `Auditar hora efectiva de encendido de maquinaria${ctx}.`,
        capataz_msg: 'No encender equipos ni iniciar descarga antes de las 08:00 hrs.',
        severity: 'medio',
      };
    case 'seguridad':
      return {
        title: 'Inspección inmediata de seguridad perimetral',
        recommendation:
          'Inspección inmediata de cierro, señalética y vereda junto al Prevencionista y Jefe de Terreno.',
        affected_task: 'Cierro perimetral y tránsito peatonal',
        terreno_msg: `Acudir con Prevencionista a revisar punto reportado${ctx}.`,
        capataz_msg: 'Delimitar zona con conos y despejar inmediatamente el paso peatonal.',
        severity: 'critico',
      };
    default:
      return {
        title: 'Revisión de reporte comunitario',
        recommendation:
          'Realizar inspección en terreno, documentar acción correctiva y emitir respuesta oficial desde Comunidades.',
        affected_task: 'Relacionamiento comunitario en terreno',
        terreno_msg: `Revisar situación reportada por vecinos${ctx}.`,
        capataz_msg: 'Aplicar medida correctiva y confirmar ejecución con fotografía al Jefe de Terreno.',
        severity: 'medio',
      };
  }
}

export type CommunityMetrics = {
  total: number;
  nuevas: number;
  en_revision: number;
  abiertas: number;
  resueltas: number;
  top_category: CommunityCategory | null;
  by_category: Record<CommunityCategory, number>;
};

export type NoiseCorrelation = {
  noise_complaints: number;
  open_noise_alerts: number;
  latest_leq_max: number | null;
  active_noisy_activity: string | null;
};

export function formatFolio(num: number): string {
  return `COM-${String(Math.max(1, Math.floor(num))).padStart(3, '0')}`;
}

function cleanOptionalText(value: unknown, maxLen: number): string | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > maxLen) return undefined;
  return trimmed;
}

export function parseCommunityComplaint(body: unknown): CommunityComplaintInput | string {
  if (!body || typeof body !== 'object') return 'cuerpo JSON inválido';
  const o = body as Record<string, unknown>;
  const category = typeof o.category === 'string' ? o.category.trim() : '';
  if (!COMMUNITY_CATEGORIES.includes(category as CommunityCategory)) {
    return `categoría inválida (usa: ${COMMUNITY_CATEGORIES.join(', ')})`;
  }
  const description = typeof o.description === 'string' ? o.description.trim() : '';
  if (description.length < 5) return 'describe brevemente tu reporte (mínimo 5 caracteres)';
  if (description.length > 1000) return 'descripción demasiado larga (máximo 1000 caracteres)';

  const neighbor_name = cleanOptionalText(o.neighbor_name, 120);
  if (neighbor_name === undefined) return 'nombre inválido (máximo 120 caracteres)';
  const neighbor_contact = cleanOptionalText(o.neighbor_contact, 160);
  if (neighbor_contact === undefined) return 'contacto inválido (máximo 160 caracteres)';

  return {
    category: category as CommunityCategory,
    description,
    neighbor_name,
    neighbor_contact,
  };
}

export function parseComplaintPatch(body: unknown): CommunityComplaintPatch | string {
  if (!body || typeof body !== 'object') return 'cuerpo JSON inválido';
  const o = body as Record<string, unknown>;
  const out: CommunityComplaintPatch = {};

  if (o.status !== undefined) {
    if (typeof o.status !== 'string' || !COMMUNITY_STATUSES.includes(o.status as CommunityStatus)) {
      return `estado inválido (usa: ${COMMUNITY_STATUSES.join(', ')})`;
    }
    out.status = o.status as CommunityStatus;
  }

  if (o.obra_response !== undefined) {
    const cleaned = cleanOptionalText(o.obra_response, 1000);
    if (cleaned === undefined) return 'respuesta inválida (máximo 1000 caracteres)';
    out.obra_response = cleaned;
  }

  if (out.status === undefined && out.obra_response === undefined) {
    return 'envía al menos status u obra_response';
  }
  return out;
}

export function parseCommunityNotice(body: unknown): CommunityNoticeInput | string {
  if (!body || typeof body !== 'object') return 'cuerpo JSON inválido';
  const o = body as Record<string, unknown>;

  const title = typeof o.title === 'string' ? o.title.trim() : '';
  if (title.length < 3) return 'el título es obligatorio (mínimo 3 caracteres)';
  if (title.length > 140) return 'el título no puede superar 140 caracteres';

  const text = typeof o.body === 'string' ? o.body.trim() : '';
  if (text.length < 5) return 'el detalle es obligatorio (mínimo 5 caracteres)';
  if (text.length > 600) return 'el detalle no puede superar 600 caracteres';

  const rawCat = typeof o.category === 'string' ? o.category.trim() : 'general';
  if (!NOTICE_CATEGORIES.includes(rawCat as NoticeCategory)) {
    return `categoría inválida (usa: ${NOTICE_CATEGORIES.join(', ')})`;
  }

  const scheduled_for = typeof o.scheduled_for === 'string' ? o.scheduled_for.trim() : '';
  if (scheduled_for.length < 2) return 'indica cuándo ocurrirá el trabajo (ej. Mañana 12:00–12:20)';
  if (scheduled_for.length > 80) return 'el horario no puede superar 80 caracteres';

  return {
    title,
    body: text,
    category: rawCat as NoticeCategory,
    scheduled_for,
  };
}

export function computeCommunityMetrics(complaints: Pick<CommunityComplaint, 'category' | 'status'>[]): CommunityMetrics {
  const by_category: Record<CommunityCategory, number> = {
    ruido: 0,
    polvo: 0,
    transito_camiones: 0,
    horarios: 0,
    seguridad: 0,
    otro: 0,
  };
  let nuevas = 0;
  let en_revision = 0;
  let resueltas = 0;

  for (const c of complaints) {
    by_category[c.category] = (by_category[c.category] ?? 0) + 1;
    if (c.status === 'nueva') nuevas++;
    else if (c.status === 'en_revision') en_revision++;
    else if (c.status === 'resuelta') resueltas++;
  }

  let top_category: CommunityCategory | null = null;
  let topCount = 0;
  for (const cat of COMMUNITY_CATEGORIES) {
    if (by_category[cat] > topCount) {
      topCount = by_category[cat];
      top_category = cat;
    }
  }

  return {
    total: complaints.length,
    nuevas,
    en_revision,
    abiertas: nuevas + en_revision,
    resueltas,
    top_category,
    by_category,
  };
}

type SiteRow = Omit<CommunitySiteInfo, 'mitigation_measures'> & {
  mitigation_measures_json: string;
};

type NoticeRow = Omit<CommunityNotice, 'active'> & { active: number };

function mapSiteRow(row: SiteRow): CommunitySiteInfo {
  let measures: string[] = [];
  try {
    const parsed = JSON.parse(row.mitigation_measures_json) as unknown;
    if (Array.isArray(parsed)) measures = parsed.filter((x): x is string => typeof x === 'string');
  } catch {
    measures = [];
  }
  const { mitigation_measures_json: _ignored, ...rest } = row;
  return { ...rest, mitigation_measures: measures };
}

export async function getCommunityInfo(db: D1Database) {
  const siteRow = await db
    .prepare('SELECT * FROM community_site_info WHERE id = 1')
    .first<SiteRow>();
  const noticeRows = await db
    .prepare('SELECT * FROM community_notices WHERE active = 1 ORDER BY created_at DESC, id DESC LIMIT 20')
    .all<NoticeRow>();

  let open_noise_alerts = 0;
  let today: string | null = null;
  try {
    const alertRow = await db
      .prepare("SELECT COUNT(*) AS n FROM noise_alerts WHERE estado = 'abierta'")
      .first<{ n: number }>();
    open_noise_alerts = alertRow?.n ?? 0;
    const dayRow = await db.prepare('SELECT today FROM demo_state WHERE id = 1').first<{ today: string }>();
    today = dayRow?.today ?? null;
  } catch {
    // Graceful if noise tables have not been seeded yet.
  }

  return {
    site: siteRow ? mapSiteRow(siteRow) : null,
    notices: (noticeRows.results ?? []).map((n) => ({ ...n, active: n.active === 1 })),
    noise_status: { open_noise_alerts, today },
  };
}

export async function createCommunityComplaint(
  db: D1Database,
  input: CommunityComplaintInput,
  ts: number
): Promise<CommunityComplaint> {
  const maxRow = await db
    .prepare('SELECT COALESCE(MAX(id), 0) AS max_id FROM community_complaints')
    .first<{ max_id: number }>();
  let nextNum = (maxRow?.max_id ?? 0) + 1;
  let inserted: CommunityComplaint | null = null;

  for (let attempt = 0; attempt < 5; attempt++) {
    const folio = formatFolio(nextNum + attempt);
    try {
      const res = await db
        .prepare(
          `INSERT INTO community_complaints
            (folio, category, description, neighbor_name, neighbor_contact, status, obra_response, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'nueva', NULL, ?, ?)`
        )
        .bind(folio, input.category, input.description, input.neighbor_name, input.neighbor_contact, ts, ts)
        .run();
      const newId = Number(res.meta.last_row_id);
      inserted = {
        id: newId,
        folio,
        category: input.category,
        description: input.description,
        neighbor_name: input.neighbor_name,
        neighbor_contact: input.neighbor_contact,
        status: 'nueva',
        obra_response: null,
        created_at: ts,
        updated_at: ts,
      };
      break;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('UNIQUE')) throw err;
    }
  }

  if (!inserted) {
    throw new Error('no se pudo generar un folio único');
  }

  await db
    .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'human', 'community_complaint_created', ?)")
    .bind(ts, JSON.stringify({ folio: inserted.folio, category: inserted.category, has_contact: Boolean(inserted.neighbor_contact) }))
    .run()
    .catch(() => {});

  const mitigation = recommendCommunityMitigation(inserted.category, inserted.description);
  inserted.mitigation_recommendation = mitigation.recommendation;

  await db
    .prepare(
      `INSERT INTO antiparalisis_actions
        (agent, severity, title, pattern_summary, recommended_action, affected_task,
         role_terreno_msg, role_capataz_msg, status, source_ref, created_at)
       VALUES ('comunidades', ?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, ?)`
    )
    .bind(
      mitigation.severity,
      `${inserted.folio}: ${mitigation.title}`,
      `Reporte recibido vía QR /comunidad (${inserted.category}): «${inserted.description.slice(0, 140)}».`,
      mitigation.recommendation,
      mitigation.affected_task,
      mitigation.terreno_msg,
      mitigation.capataz_msg,
      inserted.folio,
      ts
    )
    .run()
    .catch(() => {});

  return inserted;
}

export async function listCommunityComplaints(db: D1Database) {
  const { results } = await db
    .prepare('SELECT * FROM community_complaints ORDER BY created_at DESC, id DESC')
    .all<CommunityComplaint>();
  const complaints = (results ?? []).map((c) => ({
    ...c,
    mitigation_recommendation: recommendCommunityMitigation(c.category, c.description).recommendation,
  }));
  const metrics = computeCommunityMetrics(complaints);

  let open_noise_alerts = 0;
  let latest_leq_max: number | null = null;
  let active_noisy_activity: string | null = null;

  try {
    const alertStats = await db
      .prepare(
        `SELECT
           SUM(CASE WHEN estado = 'abierta' THEN 1 ELSE 0 END) AS open_n,
           MAX(leq_max) AS max_leq
         FROM noise_alerts
         WHERE estado != 'falsa_alarma'`
      )
      .first<{ open_n: number | null; max_leq: number | null }>();
    open_noise_alerts = alertStats?.open_n ?? 0;
    latest_leq_max = alertStats?.max_leq ?? null;

    const dayRow = await db.prepare('SELECT today FROM demo_state WHERE id = 1').first<{ today: string }>();
    if (dayRow?.today) {
      const act = await db
        .prepare(
          `SELECT g.nombre
           FROM gantt_activities g
           LEFT JOIN activity_noise an ON an.activity_id = g.id
           WHERE g.inicio <= ? AND g.fin >= ?
           ORDER BY CASE an.nivel WHEN 'alto' THEN 0 WHEN 'medio' THEN 1 ELSE 2 END, g.id ASC
           LIMIT 1`
        )
        .bind(dayRow.today, dayRow.today)
        .first<{ nombre: string }>();
      active_noisy_activity = act?.nombre ?? null;
    }
  } catch {
    // Graceful if noise tables are empty or absent.
  }

  const noise_correlation: NoiseCorrelation = {
    noise_complaints: metrics.by_category.ruido,
    open_noise_alerts,
    latest_leq_max,
    active_noisy_activity,
  };

  return { complaints, metrics, noise_correlation };
}

export async function updateCommunityComplaint(
  db: D1Database,
  id: number,
  patch: CommunityComplaintPatch,
  ts: number
): Promise<CommunityComplaint | null> {
  const existing = await db
    .prepare('SELECT * FROM community_complaints WHERE id = ?')
    .bind(id)
    .first<CommunityComplaint>();
  if (!existing) return null;

  const nextStatus = patch.status ?? existing.status;
  const nextResponse = patch.obra_response !== undefined ? patch.obra_response : existing.obra_response;

  await db
    .prepare(
      'UPDATE community_complaints SET status = ?, obra_response = ?, updated_at = ? WHERE id = ?'
    )
    .bind(nextStatus, nextResponse, ts, id)
    .run();

  await db
    .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'human', 'community_complaint_updated', ?)")
    .bind(ts, JSON.stringify({ id, folio: existing.folio, status: nextStatus }))
    .run()
    .catch(() => {});

  return {
    ...existing,
    status: nextStatus,
    obra_response: nextResponse,
    updated_at: ts,
  };
}

export async function createCommunityNotice(
  db: D1Database,
  input: CommunityNoticeInput,
  ts: number
): Promise<CommunityNotice> {
  const res = await db
    .prepare(
      `INSERT INTO community_notices (title, body, category, scheduled_for, active, created_at)
       VALUES (?, ?, ?, ?, 1, ?)`
    )
    .bind(input.title, input.body, input.category, input.scheduled_for, ts)
    .run();

  const notice: CommunityNotice = {
    id: Number(res.meta.last_row_id),
    title: input.title,
    body: input.body,
    category: input.category,
    scheduled_for: input.scheduled_for,
    active: true,
    created_at: ts,
  };

  await db
    .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'human', 'community_notice_published', ?)")
    .bind(ts, JSON.stringify({ id: notice.id, title: notice.title, category: notice.category }))
    .run()
    .catch(() => {});

  return notice;
}
