// Equipo de 3 Agentes Antiparálisis: Ruido (tendencias 3d), Clima & Calor UV, Comunidades (Compromiso PRO).
// Incluye cadena de decisión con los 3 roles reales de obra y simulador anti-fallo ESP32.
import { createCommunityComplaint, listCommunityComplaints } from './comunidad.ts';
import { ingestNoise } from './noise.ts';
import { findPatterns, hourlyStats } from './trends.ts';
import type { Minute } from './noise_rules.ts';

export type AgentKey = 'ruido' | 'clima' | 'comunidades';
export type SimKind = 'noise_spike' | 'climate_uv' | 'community_complaint';

export type RoleDispatch = {
  role: 'Administrador de Obra' | 'Jefe de Terreno' | 'Capataz / Cuadrilla';
  status: 'aprobado' | 'notificado';
  channel: string;
  message: string;
  ts: number;
};

export type AntiparalisisAction = {
  id: number;
  agent: AgentKey;
  severity: 'critico' | 'alto' | 'medio';
  title: string;
  pattern_summary: string;
  recommended_action: string;
  affected_task: string;
  role_terreno_msg: string;
  role_capataz_msg: string;
  status: 'pendiente' | 'aprobada' | 'descartada';
  approved_by: string | null;
  approved_at: number | null;
  dispatched_roles: RoleDispatch[];
  source_ref: string | null;
  created_at: number;
};

export type ClimateTelemetry = {
  temp_c: number;
  uv_index: number;
  rain_prob_pct: number;
  condition: string;
  peak_window: string;
  alert_level: 'normal' | 'precaucion' | 'critico';
  updated_at: number;
};

export const PRODUCTION_CHANNEL_NOTE =
  'En producción: despacho automático vía WhatsApp Business y correo electrónico.';

export function buildThreeRoleDispatch(
  action: Pick<AntiparalisisAction, 'title' | 'affected_task' | 'role_terreno_msg' | 'role_capataz_msg'>,
  approver: string,
  ts: number
): RoleDispatch[] {
  return [
    {
      role: 'Administrador de Obra',
      status: 'aprobado',
      channel: 'Dashboard (1-clic)',
      message: `${approver} aprobó «${action.title}» y autorizó la ejecución en terreno.`,
      ts,
    },
    {
      role: 'Jefe de Terreno',
      status: 'notificado',
      channel: 'WhatsApp / Correo (demo)',
      message: `Partida afectada (${action.affected_task}): ${action.role_terreno_msg}`,
      ts,
    },
    {
      role: 'Capataz / Cuadrilla',
      status: 'notificado',
      channel: 'WhatsApp / Radio (demo)',
      message: action.role_capataz_msg,
      ts,
    },
  ];
}

export function isValidSimKind(value: string): value is SimKind {
  return value === 'noise_spike' || value === 'climate_uv' || value === 'community_complaint';
}

type ActionRow = Omit<AntiparalisisAction, 'dispatched_roles'> & {
  dispatched_roles_json: string | null;
};

function mapActionRow(row: ActionRow): AntiparalisisAction {
  let dispatched_roles: RoleDispatch[] = [];
  if (row.dispatched_roles_json) {
    try {
      const parsed = JSON.parse(row.dispatched_roles_json) as unknown;
      if (Array.isArray(parsed)) dispatched_roles = parsed as RoleDispatch[];
    } catch {
      dispatched_roles = [];
    }
  }
  const { dispatched_roles_json: _ignored, ...rest } = row;
  return { ...rest, dispatched_roles };
}

export async function getAntiparalisisBoard(db: D1Database, nowTs: number) {
  const { results: actionRows } = await db
    .prepare(
      `SELECT * FROM antiparalisis_actions
       ORDER BY CASE status WHEN 'pendiente' THEN 0 ELSE 1 END, id DESC
       LIMIT 18`
    )
    .all<ActionRow>();

  const actions = (actionRows ?? []).map(mapActionRow);

  const climate = await db
    .prepare('SELECT temp_c, uv_index, rain_prob_pct, condition, peak_window, alert_level, updated_at FROM climate_telemetry WHERE id = 1')
    .first<ClimateTelemetry>()
    .catch(() => null);

  // Noise trend computation from teammate's 3-day synthetic history + live samples (pure JS Leq)
  let noisePatternText = 'Monitoreando cierro norte últimos 3 días.';
  let noiseOpenAlerts = 0;
  try {
    const cutoff = nowTs - 4 * 86400;
    const { results: rawSamples } = await db
      .prepare(
        `SELECT ts, leq_10s, COALESCE(lmax, leq_10s) AS lmax
         FROM noise_samples
         WHERE sensor_id = 'cierro-norte' AND ts >= ?
         ORDER BY ts ASC`
      )
      .bind(cutoff)
      .all<{ ts: number; leq_10s: number; lmax: number }>();

    if (rawSamples && rawSamples.length > 0) {
      const byMin = new Map<number, { energy: number; lmax: number; n: number }>();
      for (const s of rawSamples) {
        const min = Math.floor(s.ts / 60);
        const cur = byMin.get(min) ?? { energy: 0, lmax: s.lmax, n: 0 };
        cur.energy += 10 ** (s.leq_10s / 10);
        if (s.lmax > cur.lmax) cur.lmax = s.lmax;
        cur.n++;
        byMin.set(min, cur);
      }
      const minutes: Minute[] = [...byMin.entries()].map(([minute, v]) => ({
        minute,
        leq: Math.round(10 * Math.log10(v.energy / v.n) * 10) / 10,
        lmax: v.lmax,
        n: v.n,
      }));
      const stats = hourlyStats(minutes, 60, 7, 20);
      const patterns = findPatterns(stats, { minOver: 10, minDays: 2 });
      if (patterns.length > 0) {
        const p = patterns[0];
        noisePatternText = `${p.dias.length} días seguidos sobre 60 dB(A) entre ${String(p.desde).padStart(2, '0')}:00–${String(p.hasta).padStart(2, '0')}:00 (Leq ${p.leq} dB).`;
      } else {
        noisePatternText = `${minutes.length} minutos registrados en los últimos días sin patrón recurrente crítico.`;
      }
    }
    const alertRow = await db
      .prepare("SELECT COUNT(*) AS n FROM noise_alerts WHERE estado = 'abierta'")
      .first<{ n: number }>();
    noiseOpenAlerts = alertRow?.n ?? 0;
  } catch {
    // Graceful if noise_samples is empty.
  }

  let communitySummary = { total: 0, abiertas: 0, ruido: 0, latest: null as string | null };
  try {
    const com = await listCommunityComplaints(db);
    communitySummary = {
      total: com.metrics.total,
      abiertas: com.metrics.abiertas,
      ruido: com.metrics.by_category.ruido,
      latest: com.complaints[0] ? `${com.complaints[0].folio} · ${com.complaints[0].category}` : null,
    };
  } catch {
    // Graceful if comunidad tables absent.
  }

  const latestByAgent = (agent: AgentKey) =>
    actions.find((a) => a.agent === agent && a.status === 'pendiente') ??
    actions.find((a) => a.agent === agent) ??
    null;

  const dispatches = actions
    .filter((a) => a.status === 'aprobada' && a.dispatched_roles.length > 0)
    .slice(0, 6);

  return {
    agents: {
      ruido: {
        name: 'Agente de Ruido',
        subtitle: 'Tendencia 3 días · D.S. 38/11',
        metric: `${noiseOpenAlerts} alerta(s) abierta(s)`,
        trend_note: noisePatternText,
        action: latestByAgent('ruido'),
      },
      clima: {
        name: 'Agente de Clima & Calor UV',
        subtitle: 'Confort térmico y radiación',
        metric: climate ? `${climate.temp_c}°C · UV ${climate.uv_index}` : 'Sin datos',
        trend_note: climate ? `${climate.condition} (${climate.peak_window})` : 'Sin alerta térmica activa.',
        action: latestByAgent('clima'),
      },
      comunidades: {
        name: 'Agente de Comunidades',
        subtitle: 'Compromiso PRO · CChC',
        metric: `${communitySummary.abiertas} abierta(s) / ${communitySummary.total}`,
        trend_note: communitySummary.latest
          ? `Último reporte QR: ${communitySummary.latest} (${communitySummary.ruido} por ruido).`
          : 'Sin reportes abiertos desde QR.',
        action: latestByAgent('comunidades'),
      },
    },
    actions,
    climate,
    dispatches,
    production_channel_note: PRODUCTION_CHANNEL_NOTE,
  };
}

export async function approveAntiparalisisAction(
  db: D1Database,
  id: number,
  approver: string,
  ts: number
): Promise<{ kind: 'not_found' } | { kind: 'already_approved'; action: AntiparalisisAction } | { kind: 'ok'; action: AntiparalisisAction }> {
  const row = await db
    .prepare('SELECT * FROM antiparalisis_actions WHERE id = ?')
    .bind(id)
    .first<ActionRow>();
  if (!row) return { kind: 'not_found' };
  if (row.status === 'aprobada') return { kind: 'already_approved', action: mapActionRow(row) };

  const roles = buildThreeRoleDispatch(row, approver, ts);
  await db
    .prepare(
      `UPDATE antiparalisis_actions
       SET status = 'aprobada', approved_by = ?, approved_at = ?, dispatched_roles_json = ?
       WHERE id = ?`
    )
    .bind(approver, ts, JSON.stringify(roles), id)
    .run();

  await db
    .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'human', 'antiparalisis_approved', ?)")
    .bind(
      ts,
      JSON.stringify({
        id,
        agent: row.agent,
        title: row.title,
        affected_task: row.affected_task,
        roles: roles.map((r) => r.role),
      })
    )
    .run()
    .catch(() => {});

  return {
    kind: 'ok',
    action: mapActionRow({
      ...row,
      status: 'aprobada',
      approved_by: approver,
      approved_at: ts,
      dispatched_roles_json: JSON.stringify(roles),
    }),
  };
}

export async function simulateHardwareEvent(
  db: D1Database,
  kind: SimKind,
  ts: number
): Promise<{ ok: true; kind: SimKind; message: string; ref?: string }> {
  if (kind === 'noise_spike') {
    const samples = [
      { ts: ts - 180, leq_10s: 77.4, lmax: 84.1 },
      { ts: ts - 120, leq_10s: 78.9, lmax: 86.0 },
      { ts: ts - 60, leq_10s: 79.6, lmax: 87.3 },
    ];
    for (const s of samples) {
      await ingestNoise(db, { sensor_id: 'cierro-norte', ts: s.ts, leq_10s: s.leq_10s, lmax: s.lmax }, ts).catch(() => {});
    }
    await db
      .prepare('INSERT INTO insights (ts, titulo, hallazgo, recomendacion) VALUES (?, ?, ?, ?)')
      .bind(
        ts,
        'Pico en vivo · Sector Norte (Respaldo ESP32)',
        'Se detectaron 3 minutos consecutivos entre 77,4 y 79,6 dB(A) en cierro norte, repitiendo el patrón de mediodía de los últimos 3 días.',
        'Inspeccionar sierra y vibrador de inmediato, cerrar pantalla acústica y reprogramar corte fuera de 12:00–13:00.'
      )
      .run()
      .catch(() => {});
    await db
      .prepare(
        `INSERT INTO antiparalisis_actions
          (agent, severity, title, pattern_summary, recommended_action, affected_task,
           role_terreno_msg, role_capataz_msg, status, source_ref, created_at)
         VALUES ('ruido', 'critico', ?, ?, ?, ?, ?, ?, 'pendiente', 'sim-esp32-noise', ?)`
      )
      .bind(
        'Pico crítico en vivo: 79,6 dB(A) en Sector Norte',
        'Lectura consecutiva de 3 min (77,4 → 78,9 → 79,6 dB(A)) sobre umbral D.S. 38/11. Confirma tendencia recurrente de los últimos 3 días.',
        'Detener momentáneamente sierra expuesta, revisar equipo y reubicar corte detrás de pantalla acústica antes de fiscalización.',
        'Excavación y hormigonado pilas de socalzado',
        'Verificar equipo ruidoso en cierro norte y aprobar cambio de ventana horaria.',
        'Pausar corte metálico 10 min, revisar amortiguador y cerrar biombo acústico.',
        ts
      )
      .run();
    await db
      .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'device', 'antiparalisis_simulated', ?)")
      .bind(ts, JSON.stringify({ kind, detail: 'Pico 79,6 dB(A) en cierro norte' }))
      .run()
      .catch(() => {});

    return {
      ok: true,
      kind,
      message: 'Pico de ruido simulado (79,6 dB) + propuesta de tendencia lista para aprobar.',
    };
  }

  if (kind === 'climate_uv') {
    await db
      .prepare(
        `UPDATE climate_telemetry
         SET temp_c = 34.2, uv_index = 11, rain_prob_pct = 10,
             condition = 'Alerta crítica calor extremo y UV índice 11',
             peak_window = '13:00 – 15:30 hrs', alert_level = 'critico', updated_at = ?
         WHERE id = 1`
      )
      .bind(ts)
      .run();
    await db
      .prepare(
        `INSERT INTO antiparalisis_actions
          (agent, severity, title, pattern_summary, recommended_action, affected_task,
           role_terreno_msg, role_capataz_msg, status, source_ref, created_at)
         VALUES ('clima', 'critico', ?, ?, ?, ?, ?, ?, 'pendiente', 'sim-climate-uv', ?)`
      )
      .bind(
        'Alerta térmica extrema: 34,2 °C · UV 11 (13:00–15:30)',
        'Se supera el umbral preventivo de calor/radiación UV en el frente expuesto de Ñuñoa.',
        'Mover faenas de enfierradura/hormigón expuesto a zona techada entre 13:00 y 15:30 y reforzar hidratación.',
        'Obra gruesa / Frente expuesto sur-oriente',
        'Reordenar secuencia del turno tarde para priorizar labores bajo sombra entre 13:00 y 15:30.',
        'Aplicar rotación de 45 min, sombra obligatoria y reposición de agua fría en losa.',
        ts
      )
      .run();
    await db
      .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'system', 'antiparalisis_simulated', ?)")
      .bind(ts, JSON.stringify({ kind, detail: 'Alerta calor extremo 34,2°C / UV 11' }))
      .run()
      .catch(() => {});

    return {
      ok: true,
      kind,
      message: 'Alerta calor extremo (34,2 °C · UV 11) enviada a propuesta de programación.',
    };
  }

  // community_complaint
  const countRow = await db
    .prepare('SELECT COUNT(*) AS n FROM community_complaints')
    .first<{ n: number }>()
    .catch(() => ({ n: 0 }));
  const pickDust = ((countRow?.n ?? 0) % 2) === 0;
  const complaint = await createCommunityComplaint(
    db,
    pickDust
      ? {
          category: 'polvo',
          description: 'Nube de polvo saliendo por el portón norte tras paso de camión tolva (simulado en vivo).',
          neighbor_name: 'Vecino Ed. Los Aromos',
          neighbor_contact: 'Depto 604',
        }
      : {
          category: 'ruido',
          description: 'Ruido intenso de cortes metálicos percibido hacia el patio del colegio colindante (simulado en vivo).',
          neighbor_name: 'Inspectoría Colegio Los Aromos',
          neighbor_contact: 'contacto@colegioaromos.cl',
        },
    ts
  );
  await db
    .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'human', 'antiparalisis_simulated', ?)")
    .bind(ts, JSON.stringify({ kind, folio: complaint.folio, category: complaint.category }))
    .run()
    .catch(() => {});

  return {
    ok: true,
    kind,
    ref: complaint.folio,
    message: `Queja vecinal simulada (${complaint.folio} · ${complaint.category}) + recomendación automática creada.`,
  };
}
