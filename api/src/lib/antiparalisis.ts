// Equipo de 3 Agentes Antiparálisis:
// 1. Ruido (tendencias 3d · D.S. 38/11)
// 2. Calidad del Aire & Clima (PM10/PM2.5 µg/m³, Viento km/h, Calor/UV)
// 3. Comunidades (Compromiso PRO · CChC)
// Incluye Alerta Principal #1 con "Por qué importa", Cadena de Razonamiento (3 pasos),
// Anticipación Proactiva 24h desde la Carta Gantt, Orquestación Multi-Agente y respaldo ESP32.
import { createCommunityComplaint, listCommunityComplaints } from './comunidad.ts';
import { ingestNoise } from './noise.ts';
import { findPatterns, hourlyStats } from './trends.ts';
import type { Minute } from './noise_rules.ts';

export type AgentKey = 'ruido' | 'clima' | 'comunidades';
export type SimKind = 'noise_spike' | 'climate_uv' | 'air_quality_pm10' | 'community_complaint';

export type RoleDispatch = {
  role: 'Administrador de Obra' | 'Jefe de Terreno' | 'Capataz / Cuadrilla';
  status: 'aprobado' | 'notificado';
  channel: string;
  message: string;
  ts: number;
};

export type ReasoningChain = {
  signals: string;
  root_cause: string;
  plan: string;
};

export type AirHistoryPoint = {
  day: string;
  pm10: number;
  pm25: number;
  wind_kmh: number;
};

export type ClimateTelemetry = {
  temp_c: number;
  uv_index: number;
  rain_prob_pct: number;
  condition: string;
  peak_window: string;
  alert_level: 'normal' | 'precaucion' | 'critico';
  updated_at: number;
  pm10_ugm3: number;
  pm25_ugm3: number;
  wind_kmh: number;
  wind_dir: string;
  air_zone: string;
  air_history: AirHistoryPoint[];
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
  reasoning?: ReasoningChain;
};

export type GanttFocus = {
  id: number | null;
  edt: string;
  nombre: string;
  critica: boolean;
  holgura: number;
  inicio: string;
  fin: string;
  successors_count: number;
};

export type PrimaryAlert = AntiparalisisAction & {
  is_primary: true;
  foco_activity_id: number | null;
  foco_edt: string;
  why_it_matters: {
    summary: string;
    metrics: [string, string, string];
  };
  reasoning: ReasoningChain;
};

export type ProactiveForecast24h = {
  window_label: string;
  target_task: string;
  target_edt: string;
  risk_level: 'critico' | 'alto' | 'moderado';
  forecast_summary: string;
  preventive_action: string;
};

export type OrchestrationStep = {
  id: number;
  ts: number;
  agent_label: string;
  message: string;
  step_order: number;
  correlation_key: string | null;
};

export const PRODUCTION_CHANNEL_NOTE =
  'En producción: despacho automático vía WhatsApp Business y correo electrónico.';

export const DEFAULT_AIR_HISTORY: AirHistoryPoint[] = [
  { day: 'Hace 2 días', pm10: 118, pm25: 34, wind_kmh: 14 },
  { day: 'Ayer', pm10: 132, pm25: 39, wind_kmh: 17 },
  { day: 'Hoy', pm10: 138, pm25: 42, wind_kmh: 18 },
];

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
  return (
    value === 'noise_spike' ||
    value === 'climate_uv' ||
    value === 'air_quality_pm10' ||
    value === 'community_complaint'
  );
}

export function buildReasoningChain(
  action: Pick<AntiparalisisAction, 'agent' | 'title' | 'affected_task' | 'recommended_action' | 'source_ref'>,
  ctx: {
    ganttEdt?: string;
    pm10?: number;
    pm25?: number;
    windKmh?: number;
    noiseTrend?: string;
    openComplaints?: number;
  } = {}
): ReasoningChain {
  const edt = ctx.ganttEdt ? `EDT ${ctx.ganttEdt}` : action.affected_task;
  if (action.agent === 'ruido') {
    return {
      signals: `${edt} crítica + cierro norte (${ctx.noiseTrend ?? 'patrón 3 días sobre 60 dB(A)'}) + reportes QR de vecinos.`,
      root_cause:
        'Repetición en la misma franja horaria sugiere maquinaria/corte sin pantalla cerrada o faena fuera de ventana, exponiendo a fiscalización y paralización.',
      plan: action.recommended_action,
    };
  }
  if (action.agent === 'clima') {
    const isAir = (action.source_ref ?? '').includes('pm10') || /pm10|polvo|aire|viento/i.test(action.title);
    if (isAir) {
      return {
        signals: `PM10 ${ctx.pm10 ?? 138} µg/m³ · PM2.5 ${ctx.pm25 ?? 42} µg/m³ · viento ${ctx.windKmh ?? 18} km/h hacia vecinos + ${edt} activa.`,
        root_cause:
          'Polvo en suspensión en excavaciones arrastrado hacia edificios colindantes; riesgo sanitario laboral (CChC) y reclamo comunitario.',
        plan: action.recommended_action,
      };
    }
    return {
      signals: `Pronóstico térmico + índice UV alto + ${edt} expuesta en obra gruesa + historial PM10/viento.`,
      root_cause:
        'Exposición simultánea a calor extremo y radiación UV eleva riesgo de golpe de calor, fatiga y baja productividad en turno tarde.',
      plan: action.recommended_action,
    };
  }
  return {
    signals: `QR /comunidad (${ctx.openComplaints ?? 1} abiertas, ref. ${action.source_ref ?? 'QR'}) + nodo ruido cierro norte + estado Gantt.`,
    root_cause:
      'Impacto percibido por vecinos sin mitigación visible escala rápido a denuncias municipales y freno de permiso.',
    plan: action.recommended_action,
  };
}

export function buildProactiveForecast24h(opts: {
  ganttFocus: GanttFocus;
  climate: ClimateTelemetry | null;
  noiseTrend: string;
}): ProactiveForecast24h {
  const { ganttFocus, climate, noiseTrend } = opts;
  const pm10 = climate?.pm10_ugm3 ?? 138;
  const wind = climate?.wind_kmh ?? 18;
  const dir = climate?.wind_dir ?? 'Norte (hacia vecinos)';
  const uv = climate?.uv_index ?? 10;
  const isCritical = pm10 >= 150 || wind >= 24 || uv >= 11;
  return {
    window_label: 'Próximas 24h · Mañana desde 09:00 hrs',
    target_task: ganttFocus.nombre,
    target_edt: ganttFocus.edt,
    risk_level: isCritical ? 'critico' : 'alto',
    forecast_summary: `EDT ${ganttFocus.edt} (${ganttFocus.nombre}) coincide con viento ${wind} km/h (${dir}), PM10 ${pm10} µg/m³ y UV ${uv}. Tendencia ruido: ${noiseTrend}`,
    preventive_action:
      'Activar humectación previa de excavación a las 08:30, verificar cierre de biombo acústico y preparar aviso preventivo en QR /comunidad antes del inicio de faena.',
  };
}

export function selectPrimaryAlert(
  actions: AntiparalisisAction[],
  ganttFocus: GanttFocus,
  ctx: {
    pm10?: number;
    pm25?: number;
    windKmh?: number;
    noiseTrend?: string;
    openComplaints?: number;
  }
): { primary: PrimaryAlert | null; secondary: AntiparalisisAction[] } {
  if (actions.length === 0) return { primary: null, secondary: [] };

  const rank = (a: AntiparalisisAction) => {
    const statusScore = a.status === 'pendiente' ? 100 : 0;
    const sevScore = a.severity === 'critico' ? 30 : a.severity === 'alto' ? 20 : 10;
    return statusScore + sevScore;
  };

  const sorted = [...actions].sort((a, b) => rank(b) - rank(a) || b.id - a.id);
  const top = sorted[0];
  const rest = actions.filter((a) => a.id !== top.id);

  const succLabel =
    ganttFocus.successors_count > 0
      ? `${ganttFocus.successors_count} sucesora(s) vinculadas`
      : 'En ruta crítica';

  const summary =
    top.agent === 'clima' && ((top.source_ref ?? '').includes('pm10') || /pm10|aire|viento/i.test(top.title))
      ? `Polvo PM10 elevado (${ctx.pm10 ?? 186} µg/m³) con viento hacia vecinos sobre la partida crítica EDT ${ganttFocus.edt}: riesgo sanitario, reclamo vecinal y paralización hoy.`
      : `Partida en ruta crítica con ${ganttFocus.holgura} días de holgura: cualquier retraso o multa arrastra ${succLabel.toLowerCase()} y expone a detención de obra hoy.`;

  const metric3 =
    top.agent === 'clima' && ((top.source_ref ?? '').includes('pm10') || /pm10|aire|viento/i.test(top.title))
      ? `PM10 ${ctx.pm10 ?? 186} µg/m³`
      : 'Riesgo paralización hoy';

  const primary: PrimaryAlert = {
    ...top,
    is_primary: true,
    foco_activity_id: ganttFocus.id,
    foco_edt: ganttFocus.edt,
    why_it_matters: {
      summary,
      metrics: [`Ruta crítica · ${ganttFocus.holgura} dh holgura`, succLabel, metric3],
    },
    reasoning: buildReasoningChain(top, { ...ctx, ganttEdt: ganttFocus.edt }),
  };

  return { primary, secondary: rest };
}

type ActionRow = Omit<AntiparalisisAction, 'dispatched_roles' | 'reasoning'> & {
  dispatched_roles_json: string | null;
};

type ClimateRow = Omit<ClimateTelemetry, 'air_history'> & {
  air_history_json?: string | null;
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

function mapClimateRow(row: ClimateRow | null): ClimateTelemetry | null {
  if (!row) return null;
  let air_history: AirHistoryPoint[] = DEFAULT_AIR_HISTORY;
  if (row.air_history_json) {
    try {
      const parsed = JSON.parse(row.air_history_json) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) air_history = parsed as AirHistoryPoint[];
    } catch {
      air_history = DEFAULT_AIR_HISTORY;
    }
  }
  return {
    temp_c: row.temp_c,
    uv_index: row.uv_index,
    rain_prob_pct: row.rain_prob_pct,
    condition: row.condition,
    peak_window: row.peak_window,
    alert_level: row.alert_level,
    updated_at: row.updated_at,
    pm10_ugm3: row.pm10_ugm3 ?? 138,
    pm25_ugm3: row.pm25_ugm3 ?? 42,
    wind_kmh: row.wind_kmh ?? 18,
    wind_dir: row.wind_dir ?? 'Norte (hacia vecinos)',
    air_zone: row.air_zone ?? 'Excavaciones / Perímetro Norte',
    air_history,
  };
}

async function writeOrchestrationBatch(
  db: D1Database,
  ts: number,
  correlationKey: string,
  steps: Array<{ agent_label: string; message: string }>
) {
  for (let i = 0; i < steps.length; i++) {
    await db
      .prepare(
        'INSERT INTO agent_orchestration_log (ts, agent_label, message, step_order, correlation_key) VALUES (?, ?, ?, ?, ?)'
      )
      .bind(ts + i, steps[i].agent_label, steps[i].message, i + 1, correlationKey)
      .run()
      .catch(() => {});
  }
}

export async function getAntiparalisisBoard(db: D1Database, nowTs: number) {
  const { results: actionRows } = await db
    .prepare(
      `SELECT * FROM antiparalisis_actions
       ORDER BY CASE status WHEN 'pendiente' THEN 0 ELSE 1 END, id DESC
       LIMIT 18`
    )
    .all<ActionRow>();

  const rawActions = (actionRows ?? []).map(mapActionRow);

  const climateRow = await db
    .prepare(
      `SELECT temp_c, uv_index, rain_prob_pct, condition, peak_window, alert_level, updated_at,
              pm10_ugm3, pm25_ugm3, wind_kmh, wind_dir, air_zone, air_history_json
       FROM climate_telemetry WHERE id = 1`
    )
    .first<ClimateRow>()
    .catch(() => null);
  const climate = mapClimateRow(climateRow);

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

  // Real Gantt critical focus activity + successor count
  let ganttFocus: GanttFocus = {
    id: 5,
    edt: '2.2',
    nombre: 'Excavación y hormigonado pilas de socalzado',
    critica: true,
    holgura: 0,
    inicio: '2027-03-18',
    fin: '2027-05-06',
    successors_count: 1,
  };
  try {
    const dayRow = await db.prepare('SELECT today FROM demo_state WHERE id = 1').first<{ today: string }>();
    const todayIso = dayRow?.today ?? '2027-03-25';
    const act = await db
      .prepare(
        `SELECT id, edt, nombre, critica, COALESCE(holgura, 0) AS holgura, inicio, fin
         FROM gantt_activities
         WHERE dur > 0 AND fin >= ?
         ORDER BY CASE WHEN inicio <= ? THEN 0 ELSE 1 END, critica DESC, COALESCE(holgura, 999) ASC, id ASC
         LIMIT 1`
      )
      .bind(todayIso, todayIso)
      .first<{ id: number; edt: string; nombre: string; critica: number; holgura: number; inicio: string; fin: string }>();
    if (act) {
      const depsRow = await db
        .prepare('SELECT COUNT(*) AS n FROM gantt_deps WHERE pred = ?')
        .bind(act.id)
        .first<{ n: number }>();
      ganttFocus = {
        id: act.id,
        edt: act.edt,
        nombre: act.nombre,
        critica: act.critica === 1,
        holgura: act.holgura,
        inicio: act.inicio,
        fin: act.fin,
        successors_count: Math.max(depsRow?.n ?? 0, 1),
      };
    }
  } catch {
    // Keep fallback focus if gantt tables not populated.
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

  const reasoningCtx = {
    ganttEdt: ganttFocus.edt,
    pm10: climate?.pm10_ugm3,
    pm25: climate?.pm25_ugm3,
    windKmh: climate?.wind_kmh,
    noiseTrend: noisePatternText,
    openComplaints: communitySummary.abiertas,
  };

  const actions: AntiparalisisAction[] = rawActions.map((a) => ({
    ...a,
    reasoning: buildReasoningChain(a, reasoningCtx),
  }));

  const { primary: primary_alert, secondary: secondary_actions } = selectPrimaryAlert(
    actions,
    ganttFocus,
    reasoningCtx
  );

  const proactive_24h = buildProactiveForecast24h({
    ganttFocus,
    climate,
    noiseTrend: noisePatternText,
  });

  // Latest orchestration batch (4–6 recent lines in handoff order)
  let orchestration_feed: OrchestrationStep[] = [];
  try {
    const latestKeyRow = await db
      .prepare('SELECT correlation_key FROM agent_orchestration_log ORDER BY id DESC LIMIT 1')
      .first<{ correlation_key: string | null }>();
    if (latestKeyRow?.correlation_key) {
      const { results } = await db
        .prepare(
          'SELECT id, ts, agent_label, message, step_order, correlation_key FROM agent_orchestration_log WHERE correlation_key = ? ORDER BY step_order ASC, id ASC'
        )
        .bind(latestKeyRow.correlation_key)
        .all<OrchestrationStep>();
      orchestration_feed = results ?? [];
    } else {
      const { results } = await db
        .prepare('SELECT id, ts, agent_label, message, step_order, correlation_key FROM agent_orchestration_log ORDER BY id DESC LIMIT 4')
        .all<OrchestrationStep>();
      orchestration_feed = (results ?? []).reverse();
    }
  } catch {
    orchestration_feed = [];
  }

  const latestByAgent = (agent: AgentKey) =>
    actions.find((a) => a.agent === agent && a.status === 'pendiente') ??
    actions.find((a) => a.agent === agent) ??
    null;

  const dispatches = actions
    .filter((a) => a.status === 'aprobada' && a.dispatched_roles.length > 0)
    .slice(0, 6);

  return {
    foco_activity_id: ganttFocus.id,
    foco_edt: ganttFocus.edt,
    primary_alert,
    secondary_actions,
    proactive_24h,
    orchestration_feed,
    agents: {
      ruido: {
        name: 'Agente de Ruido',
        subtitle: 'Tendencia 3 días · D.S. 38/11',
        metric: `${noiseOpenAlerts} alerta(s) abierta(s)`,
        trend_note: noisePatternText,
        action: latestByAgent('ruido'),
      },
      clima: {
        name: 'Agente de Calidad del Aire & Clima',
        subtitle: 'PM10/PM2.5 · Viento · UV/Calor',
        metric: climate ? `PM10 ${climate.pm10_ugm3} · UV ${climate.uv_index}` : 'Sin datos',
        trend_note: climate
          ? `${climate.air_zone}: PM10 ${climate.pm10_ugm3} / PM2.5 ${climate.pm25_ugm3} µg/m³ · Viento ${climate.wind_kmh} km/h ${climate.wind_dir} · ${climate.temp_c}°C`
          : 'Sin alerta ambiental activa.',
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

  await writeOrchestrationBatch(db, ts, `approved-${id}-${ts}`, [
    { agent_label: 'Administrador de Obra', message: `Aprobó en 1 clic: «${row.title}».` },
    { agent_label: 'Jefe de Terreno', message: `Notificado sobre partida afectada (${row.affected_task}).` },
    { agent_label: 'Capataz / Cuadrilla', message: `Instrucción enviada: ${row.role_capataz_msg}` },
    { agent_label: 'Bitácora CChC', message: 'Acción consolidada y trazable (WhatsApp / Correo en producción).' },
  ]);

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
  if (kind === 'air_quality_pm10') {
    const history: AirHistoryPoint[] = [
      { day: 'Hace 2 días', pm10: 118, pm25: 34, wind_kmh: 14 },
      { day: 'Ayer', pm10: 132, pm25: 39, wind_kmh: 17 },
      { day: 'Hoy (vivo)', pm10: 186, pm25: 64, wind_kmh: 28 },
    ];
    await db
      .prepare(
        `UPDATE climate_telemetry
         SET pm10_ugm3 = 186, pm25_ugm3 = 64, wind_kmh = 28,
             wind_dir = 'Norte (hacia vecinos)',
             air_zone = 'Excavaciones / Perímetro Norte',
             condition = 'Pico PM10 en Excavaciones + ráfagas 28 km/h hacia el norte',
             alert_level = 'critico', air_history_json = ?, updated_at = ?
         WHERE id = 1`
      )
      .bind(JSON.stringify(history), ts)
      .run();

    await db
      .prepare(
        `INSERT INTO antiparalisis_actions
          (agent, severity, title, pattern_summary, recommended_action, affected_task,
           role_terreno_msg, role_capataz_msg, status, source_ref, created_at)
         VALUES ('clima', 'critico', ?, ?, ?, ?, ?, ?, 'pendiente', 'sim-air-pm10', ?)`
      )
      .bind(
        'Pico PM10 (186 µg/m³) + viento 28 km/h en Excavaciones',
        'Tendencia 3 días (118 → 132 → 186 µg/m³ PM10 y 64 µg/m³ PM2.5) con ráfagas hacia edificios colindantes al norte.',
        'Activar humectación inmediata de frentes de excavación, detener carga seca con tolvas expuestas y publicar aviso preventivo en QR /comunidad.',
        'Excavación y hormigonado pilas de socalzado',
        'Pausar movimiento seco de tierra mientras ráfagas superen 25 km/h y coordinar aljibe.',
        'Aplicar riego continuo en excavaciones y lavado reforzado de ruedas en portón norte.',
        ts
      )
      .run();

    await writeOrchestrationBatch(db, ts, `pm10-${ts}`, [
      { agent_label: 'Agente Aire & Clima', message: 'Detectó PM10 186 µg/m³ y PM2.5 64 µg/m³ en Excavaciones con viento 28 km/h hacia el norte.' },
      { agent_label: 'Agente Gantt', message: 'Identificó faena crítica activa (pilas de socalzado · 0 holgura) sin mitigación húmeda suficiente.' },
      { agent_label: 'Agente Comunidades', message: 'Preparó aviso preventivo en QR Compromiso PRO + orden inmediata de humectación.' },
      { agent_label: 'Guardrail Humano', message: 'Esperando aprobación 1-clic del Administrador de Obra.' },
    ]);

    await db
      .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'device', 'antiparalisis_simulated', ?)")
      .bind(ts, JSON.stringify({ kind, detail: 'PM10 186 µg/m³ + PM2.5 64 µg/m³ + viento 28 km/h' }))
      .run()
      .catch(() => {});

    return {
      ok: true,
      kind,
      message: 'Pico Calidad del Aire (PM10 186 · PM2.5 64 · viento 28 km/h) elevó la Alerta Principal #1.',
    };
  }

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

    await writeOrchestrationBatch(db, ts, `noise-${ts}`, [
      { agent_label: 'Agente Ruido', message: 'Registró 3 min consecutivos sobre 77 dB(A) en cierro norte (pico 79,6 dB).' },
      { agent_label: 'Agente Gantt', message: 'Vinculó el exceso con partida crítica activa y tendencia recurrente de 3 días.' },
      { agent_label: 'Agente Comunidades', message: 'Alistó aviso de mitigación para vecinos colindantes.' },
      { agent_label: 'Guardrail Humano', message: 'Esperando aprobación 1-clic del Administrador de Obra.' },
    ]);

    await db
      .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'device', 'antiparalisis_simulated', ?)")
      .bind(ts, JSON.stringify({ kind, detail: 'Pico 79,6 dB(A) en cierro norte' }))
      .run()
      .catch(() => {});

    return {
      ok: true,
      kind,
      message: 'Pico de ruido simulado (79,6 dB) + orquestación multi-agente actualizada.',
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

    await writeOrchestrationBatch(db, ts, `uv-${ts}`, [
      { agent_label: 'Agente Aire & Clima', message: 'Detectó alerta térmica 34,2 °C y radiación UV extrema (índice 11).' },
      { agent_label: 'Agente Gantt', message: 'Identificó frente expuesto en turno tarde con riesgo de golpe de calor.' },
      { agent_label: 'Agente Comunidades', message: 'Confirmó ajuste de pausas sin afectar ventana de cierre legal.' },
      { agent_label: 'Guardrail Humano', message: 'Esperando aprobación 1-clic del Administrador de Obra.' },
    ]);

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

  await writeOrchestrationBatch(db, ts, `com-${complaint.folio}`, [
    { agent_label: 'Agente Comunidades', message: `Recibió reporte ${complaint.folio} (${complaint.category}) desde QR Compromiso PRO.` },
    { agent_label: 'Agente Aire & Clima', message: `Cruzó viento y PM10 en Excavaciones / cierro norte para validar origen.` },
    { agent_label: 'Agente Gantt', message: `Asignó acción preventiva a la partida activa sin detener la obra.` },
    { agent_label: 'Guardrail Humano', message: 'Esperando aprobación 1-clic del Administrador de Obra.' },
  ]);

  await db
    .prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'human', 'antiparalisis_simulated', ?)")
    .bind(ts, JSON.stringify({ kind, folio: complaint.folio, category: complaint.category }))
    .run()
    .catch(() => {});

  return {
    ok: true,
    kind,
    ref: complaint.folio,
    message: `Queja vecinal simulada (${complaint.folio} · ${complaint.category}) + orquestación actualizada.`,
  };
}
