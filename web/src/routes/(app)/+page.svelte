<script lang="ts">
  import { onMount } from 'svelte';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import * as Card from '#lib/components/ui/card/index.js';
  import * as Table from '#lib/components/ui/table/index.js';
  import { Badge } from '#lib/components/ui/badge/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Skeleton } from '#lib/components/ui/skeleton/index.js';
  import NoiseMap from '#lib/components/noise-map.svelte';
  import { ACTOR, adminJson, adminPost, describeEvent, poll } from '#lib/admin.ts';
  import Volume2Icon from '@lucide/svelte/icons/volume-2';
  import WindIcon from '@lucide/svelte/icons/wind';
  import UsersIcon from '@lucide/svelte/icons/users';
  import CheckCircle2Icon from '@lucide/svelte/icons/check-circle-2';
  import RadioIcon from '@lucide/svelte/icons/radio';
  import BrainCircuitIcon from '@lucide/svelte/icons/brain-circuit';
  import GitBranchIcon from '@lucide/svelte/icons/git-branch';
  import AlertTriangleIcon from '@lucide/svelte/icons/triangle-alert';
  import LightbulbIcon from '@lucide/svelte/icons/lightbulb';
  import SirenIcon from '@lucide/svelte/icons/siren';
  import MegaphoneIcon from '@lucide/svelte/icons/megaphone';
  import MessageSquareWarningIcon from '@lucide/svelte/icons/message-square-warning';

  type Dashboard = Extract<InferResponseType<typeof api.api.ruido.$get>, { today: string }>;

  type RoleDispatch = {
    role: 'Administrador de Obra' | 'Jefe de Terreno' | 'Capataz / Cuadrilla';
    status: 'aprobado' | 'notificado';
    channel: string;
    message: string;
    ts: number;
  };

  type ReasoningChain = {
    signals: string;
    root_cause: string;
    plan: string;
  };

  type AirHistoryPoint = { day: string; pm10: number; pm25: number; wind_kmh: number };

  type ClimateTelemetry = {
    temp_c: number;
    uv_index: number;
    rain_prob_pct: number;
    condition: string;
    peak_window: string;
    alert_level: 'normal' | 'precaucion' | 'critico';
    pm10_ugm3: number;
    pm25_ugm3: number;
    wind_kmh: number;
    wind_dir: string;
    air_zone: string;
    air_history: AirHistoryPoint[];
  };

  type AntiAction = {
    id: number;
    agent: 'ruido' | 'clima' | 'comunidades';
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
    reasoning?: ReasoningChain;
  };

  type PrimaryAlert = AntiAction & {
    is_primary: true;
    foco_activity_id: number | null;
    foco_edt: string;
    why_it_matters: { summary: string; metrics: [string, string, string] };
    reasoning: ReasoningChain;
  };

  type ProactiveForecast24h = {
    window_label: string;
    target_task: string;
    target_edt: string;
    risk_level: 'critico' | 'alto' | 'moderado';
    forecast_summary: string;
    preventive_action: string;
  };

  type OrchestrationStep = {
    id: number;
    ts: number;
    agent_label: string;
    message: string;
    step_order: number;
  };

  type AgentCard = {
    name: string;
    subtitle: string;
    metric: string;
    trend_note: string;
    action: AntiAction | null;
  };

  type AntiBoard = {
    ok: true;
    foco_activity_id: number | null;
    foco_edt: string;
    primary_alert: PrimaryAlert | null;
    proactive_24h: ProactiveForecast24h;
    orchestration_feed: OrchestrationStep[];
    agents: { ruido: AgentCard; clima: AgentCard; comunidades: AgentCard };
    climate: ClimateTelemetry | null;
    dispatches: AntiAction[];
    production_channel_note: string;
  };

  let data = $state<Dashboard | null>(null);
  let anti = $state<AntiBoard | null>(null);
  let error = $state<string | null>(null);
  let simToast = $state<string | null>(null);
  let simBusy = $state<string | null>(null);
  let approveBusy = $state<number | null>(null);

  function flash(msg: string) {
    simToast = msg;
    setTimeout(() => {
      if (simToast === msg) simToast = null;
    }, 5000);
  }

  async function refreshAll() {
    try {
      const [ruidoRes, antiRes] = await Promise.all([
        adminJson<Dashboard>('/api/ruido'),
        adminJson<AntiBoard>('/api/antiparalisis/board'),
      ]);
      data = ruidoRes;
      if (antiRes) anti = antiRes;
      error = null;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  async function triggerSim(kind: 'noise_spike' | 'climate_uv' | 'air_quality_pm10' | 'community_complaint') {
    if (simBusy) return;
    simBusy = kind;
    error = null;
    try {
      const res = await adminPost<{ ok: true; message: string }>(`/api/antiparalisis/simulate/${kind}`);
      if (res) {
        flash(res.message);
        await refreshAll();
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      simBusy = null;
    }
  }

  async function approveAction(id: number) {
    if (approveBusy !== null) return;
    approveBusy = id;
    error = null;
    try {
      const res = await adminPost<{ ok: true; action: AntiAction }>(`/api/antiparalisis/actions/${id}/approve`);
      if (res) {
        flash('Decisión aprobada por Administrador · Notificaciones enviadas a Jefe de Terreno y Capataz.');
        await refreshAll();
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      approveBusy = null;
    }
  }

  const AGENT_CARDS = $derived(
    anti
      ? [
          { key: 'ruido' as const, card: anti.agents.ruido, accent: 'border-risk/40', icon: Volume2Icon, badge: 'bg-risk text-white' },
          { key: 'clima' as const, card: anti.agents.clima, accent: 'border-warn', icon: WindIcon, badge: 'bg-warn text-graphite' },
          { key: 'comunidades' as const, card: anti.agents.comunidades, accent: 'border-info/40', icon: UsersIcon, badge: 'bg-info text-white' },
        ]
      : []
  );

  function orchBadge(label: string): string {
    if (/aire|clima/i.test(label)) return 'bg-warn text-graphite';
    if (/ruido|gantt/i.test(label)) return 'bg-risk text-white';
    if (/comunidad/i.test(label)) return 'bg-info text-white';
    if (/administrador|guardrail|bitácora/i.test(label)) return 'bg-safe text-white';
    return 'bg-graphite text-white';
  }

  onMount(() => poll(refreshAll, 3000));

  const limit = $derived(data ? (data.config.en_horario ? data.config.threshold_db : data.config.offhours_db) : 60);
  const live = $derived(data?.live && !data.live.stale ? data.live : null);
  const over = $derived(live?.leq_1min != null && live.leq_1min > limit);
  const openAlert = $derived(data?.alerts.find((a) => a.estado === 'abierta') ?? null);
  const kpi = $derived(
    data
      ? {
          alertas: data.alerts.filter((a) => a.estado !== 'falsa_alarma').length,
          escaladas: data.alerts.filter((a) => a.escalado).length,
          urgentes: data.notices.filter((n) => n.vence_hoy || n.vencido).length,
          proximos: data.notices.filter((n) => n.estado !== 'enviado' && n.dias_habiles >= 0 && n.dias_habiles <= 5).length,
          reclamos: data.complaints.filter((c) => c.estado !== 'respondido').length,
          por_aprobar: data.complaints.filter((c) => c.estado === 'propuesto').length,
        }
      : null,
  );

  // Area chart of the last hour: x = minute (always the full hour), y = dB in [Y_MIN, Y_MAX].
  const W = 800;
  const H = 220;
  const Y_MIN = 40;
  const Y_MAX = 100;
  const y = (db: number) => H - ((Math.min(Math.max(db, Y_MIN), Y_MAX) - Y_MIN) / (Y_MAX - Y_MIN)) * H;
  const hhmm = (ms: number) => new Date(ms).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' });
  const chart = $derived.by(() => {
    const s = data?.series ?? [];
    if (!s.length) return null;
    const end = s.at(-1)!.minute;
    const x = (m: number) => ((m - (end - 59)) / 59) * W;
    const pts = s.map((p) => `${x(p.minute).toFixed(1)},${y(p.leq).toFixed(1)}`);
    return {
      line: pts.join(' '),
      area: `M${x(s[0].minute).toFixed(1)},${H} L${pts.join(' L')} L${x(end).toFixed(1)},${H} Z`,
      limit: s.map((p) => `${x(p.minute).toFixed(1)},${y(p.limite).toFixed(1)}`).join(' '),
      dots: s.filter((p) => p.leq > p.limite).map((p) => ({ cx: x(p.minute), cy: y(p.leq), key: p.minute })),
      ticks: [0, 15, 30, 45, 59].map((k) => ({ x: (k / 59) * W, label: hhmm((end - 59 + k) * 60_000) })),
    };
  });

  const ESTADO_AVISO: Record<string, string> = { pendiente: 'Pendiente', propuesto: 'Por aprobar', aprobado: 'Aprobado', enviado: 'Enviado' };
  const feed = $derived(
    (data?.events ?? []).flatMap((e) => {
      const text = describeEvent(e);
      return text ? [{ id: e.id, hora: e.hora, actor: ACTOR[e.actor] ?? e.actor, text }] : [];
    }),
  );

  async function falseAlarm(id: number) {
    await adminPost(`/api/admin/alerts/${id}/false`).catch((e) => (error = String(e)));
  }
</script>

<svelte:head><title>Resumen · Ruido y vecinos</title></svelte:head>

{#if error}<p class="text-risk text-sm font-semibold" role="alert">{error}</p>{/if}

{#if !data || !kpi}
  <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
    {#each [1, 2, 3, 4] as k (k)}<Skeleton class="h-36 rounded-xl" />{/each}
  </div>
  <Skeleton class="h-72 rounded-xl" />
{:else}
  <p class="text-muted-foreground -mt-1 text-sm">
    Obra al <strong class="text-foreground">{data.today_label}</strong> · {data.config.en_horario ? 'en horario de faena' : 'fuera de horario'} · {data.config.horario} · límite {data.config.threshold_db} dB(A), fuera de horario {data.config.offhours_db}
  </p>

  {#if simToast}
    <div class="bg-safe rounded-md px-4 py-2.5 text-sm font-semibold text-white" role="status">{simToast}</div>
  {/if}

  <!-- Salvavidas Demo Hardware (Anti-fallo Wi-Fi ESP32) -->
  <Card.Root class="border-dashed border-graphite/30 bg-card/80">
    <Card.Content class="flex flex-wrap items-center justify-between gap-2.5 py-3">
      <div class="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
        <RadioIcon class="text-info size-4" />
        Simular Evento en Vivo (Respaldo ESP32)
      </div>
      <div class="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={simBusy !== null} onclick={() => triggerSim('air_quality_pm10')} class="border-warn bg-warn/15 hover:bg-warn/30 text-xs font-bold">
          {simBusy === 'air_quality_pm10' ? 'Simulando…' : '🌫️ Simular pico Calidad del Aire (PM10 Excavaciones + Viento)'}
        </Button>
        <Button size="sm" variant="outline" disabled={simBusy !== null} onclick={() => triggerSim('noise_spike')} class="text-xs font-bold">
          {simBusy === 'noise_spike' ? 'Simulando…' : '🔊 Pico ruido (Sector Norte)'}
        </Button>
        <Button size="sm" variant="outline" disabled={simBusy !== null} onclick={() => triggerSim('climate_uv')} class="text-xs font-bold">
          {simBusy === 'climate_uv' ? 'Simulando…' : '☀️ Alerta calor UV'}
        </Button>
        <Button size="sm" variant="outline" disabled={simBusy !== null} onclick={() => triggerSim('community_complaint')} class="text-xs font-bold">
          {simBusy === 'community_complaint' ? 'Simulando…' : '🏘️ Reclamo vecino'}
        </Button>
      </div>
    </Card.Content>
  </Card.Root>

  <!-- 1. ALERTA PRINCIPAL · PRIORIDAD #1 (Protagonista indiscutible) -->
  {#if anti?.primary_alert}
    {@const hero = anti.primary_alert}
    <section aria-label="Alerta principal prioridad 1" class="overflow-hidden rounded-lg border-4 border-risk bg-risk/[0.04] shadow-lg">
      <div class="caution h-3" aria-hidden="true"></div>
      <div class="p-5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="bg-risk inline-flex items-center gap-1.5 rounded-sm px-3 py-1 text-xs font-bold tracking-wide text-white uppercase">
              <AlertTriangleIcon class="size-4" />
              🚨 ALERTA PRINCIPAL · PRIORIDAD #1
            </span>
            <span class="bg-graphite rounded-sm px-2.5 py-1 font-display text-xs font-bold text-white uppercase">
              FOCO #1 · EDT {hero.foco_edt}
            </span>
          </div>
          <a href="/avisos" class="text-risk text-xs font-bold hover:underline">Ver partida FOCO #1 en Carta Gantt →</a>
        </div>

        <h2 class="font-display mt-3 text-3xl leading-tight font-bold text-foreground sm:text-4xl">
          {hero.title}
        </h2>

        <!-- Bloque: ¿Por qué es la más importante? -->
        <div class="bg-card border-risk/40 mt-3 rounded-md border-2 p-3.5">
          <p class="text-risk text-[11px] font-bold tracking-wider uppercase">¿Por qué es la más importante?</p>
          <p class="mt-1 text-sm leading-snug font-bold text-foreground">{hero.why_it_matters.summary}</p>
          <div class="mt-2.5 flex flex-wrap gap-2">
            {#each hero.why_it_matters.metrics as pill, idx (pill)}
              <span
                class={[
                  'rounded-sm px-2.5 py-1 text-xs font-bold',
                  idx === 0 ? 'bg-risk text-white' : idx === 1 ? 'bg-graphite text-white' : 'bg-warn text-graphite',
                ]}
              >
                {pill}
              </span>
            {/each}
          </div>
        </div>

        <!-- Cadena de Razonamiento (3 pasos) -->
        <div class="mt-3 grid gap-2 md:grid-cols-3">
          <div class="bg-card border-border rounded-md border p-3 text-xs">
            <p class="text-info font-bold uppercase tracking-wider">1. Cruce de señales</p>
            <p class="text-muted-foreground mt-1 leading-snug">{hero.reasoning.signals}</p>
          </div>
          <div class="bg-card border-border rounded-md border p-3 text-xs">
            <p class="text-risk font-bold uppercase tracking-wider">2. Diagnóstico de causa raíz</p>
            <p class="text-muted-foreground mt-1 leading-snug">{hero.reasoning.root_cause}</p>
          </div>
          <div class="bg-card border-border rounded-md border p-3 text-xs">
            <p class="text-safe font-bold uppercase tracking-wider">3. Plan coordinado</p>
            <p class="text-muted-foreground mt-1 leading-snug">{hero.reasoning.plan}</p>
          </div>
        </div>

        <!-- Cadena de decisión (3 roles reales de obra) + Aprobación 1-clic -->
        <div class="bg-card border-input mt-3 flex flex-col gap-3 rounded-md border p-3.5 lg:flex-row lg:items-center lg:justify-between">
          <div class="grid flex-1 gap-2 text-xs sm:grid-cols-3">
            <div>
              <span class="font-bold">1. Administrador:</span>
              <span class="text-muted-foreground"> {hero.status === 'aprobada' ? `Aprobado (${hero.approved_by ?? 'admin'})` : 'Aprueba en 1 clic'}</span>
            </div>
            <div>
              <span class="font-bold">2. Jefe de Terreno:</span>
              <span class="text-muted-foreground"> {hero.role_terreno_msg}</span>
            </div>
            <div>
              <span class="font-bold">3. Capataz / Cuadrilla:</span>
              <span class="text-muted-foreground"> {hero.role_capataz_msg}</span>
            </div>
          </div>

          {#if hero.status === 'pendiente'}
            <Button
              size="lg"
              disabled={approveBusy !== null}
              onclick={() => approveAction(hero.id)}
              class="bg-safe hover:bg-safe/90 shrink-0 text-sm font-bold text-white"
            >
              {approveBusy === hero.id ? 'Despachando…' : '⚡ Aprobar y notificar 3 roles (1-clic)'}
            </Button>
          {:else}
            <span class="bg-safe inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-2 text-xs font-bold text-white">
              <CheckCircle2Icon class="size-4" />
              Aprobada y despachada a los 3 roles
            </span>
          {/if}
        </div>
      </div>
    </section>
  {/if}

  <!-- 2. Inteligencia Agéntica Visible: Anticipación 24h + Orquestación Multi-Agente -->
  {#if anti}
    <div class="grid gap-4 xl:grid-cols-2">
      <Card.Root class="border-info/40 bg-info/[0.03]">
        <Card.Header class="pb-2">
          <Card.Title class="font-display flex items-center gap-2 text-lg font-bold">
            <BrainCircuitIcon class="text-info size-5" />
            Anticipación Agéntica (Próximas 24h)
          </Card.Title>
          <Card.Description>{anti.proactive_24h.window_label} · Predictivo desde Carta Gantt</Card.Description>
        </Card.Header>
        <Card.Content class="space-y-2 text-sm">
          <div class="flex flex-wrap items-center gap-2">
            <Badge class={anti.proactive_24h.risk_level === 'critico' ? 'bg-risk text-white' : 'bg-warn text-graphite'}>
              Riesgo {anti.proactive_24h.risk_level.toUpperCase()}
            </Badge>
            <span class="font-semibold">EDT {anti.proactive_24h.target_edt} · {anti.proactive_24h.target_task}</span>
          </div>
          <p class="text-muted-foreground text-xs leading-relaxed">{anti.proactive_24h.forecast_summary}</p>
          <p class="bg-card border-info/30 rounded-sm border p-2.5 text-xs leading-snug">
            <strong class="text-info">Acción preventiva antes de iniciar:</strong> {anti.proactive_24h.preventive_action}
          </p>
        </Card.Content>
      </Card.Root>

      <Card.Root class="border-graphite/25">
        <Card.Header class="pb-2">
          <Card.Title class="font-display flex items-center gap-2 text-lg font-bold">
            <GitBranchIcon class="text-graphite size-5" />
            Coordinación entre Agentes (Orquestación en Vivo)
          </Card.Title>
          <Card.Description>Cómo se pasan la posta los 3 agentes ante cada evento</Card.Description>
        </Card.Header>
        <Card.Content>
          <ol class="flex flex-col gap-2 text-xs">
            {#each anti.orchestration_feed as step (step.id)}
              <li class="flex items-start gap-2">
                <Badge class={['shrink-0 px-1.5 py-0 text-[10px] font-bold', orchBadge(step.agent_label)]}>
                  {step.agent_label}
                </Badge>
                <span class="leading-snug">{step.message}</span>
              </li>
            {/each}
          </ol>
        </Card.Content>
      </Card.Root>
    </div>

    <!-- 3. Vista compacta por Agente (Secundaria respecto a la Alerta Principal #1) -->
    <section aria-label="Equipo de 3 Agentes Antiparálisis" class="flex flex-col gap-2.5">
      <div class="flex flex-wrap items-end justify-between gap-2">
        <h3 class="text-muted-foreground text-xs font-bold tracking-wider uppercase">
          Vista por Agente · Equipo de 3 Agentes Antiparálisis
        </h3>
        <span class="text-muted-foreground text-[11px]">{anti.production_channel_note}</span>
      </div>

      <div class="grid gap-3 xl:grid-cols-3">
        {#each AGENT_CARDS as item (item.key)}
          {@const act = item.card.action}
          <Card.Root class={['flex flex-col border', item.accent]}>
            <Card.Header class="pb-2">
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class={['flex size-7 items-center justify-center rounded-md', item.badge]}>
                    <item.icon class="size-4" />
                  </span>
                  <div>
                    <Card.Title class="font-display text-base leading-tight font-bold">{item.card.name}</Card.Title>
                    <Card.Description class="text-[11px]">{item.card.subtitle}</Card.Description>
                  </div>
                </div>
                <Badge variant="outline" class="shrink-0 text-[10.5px] font-bold">{item.card.metric}</Badge>
              </div>
              <p class="bg-muted/70 mt-2 rounded-sm px-2.5 py-1.5 text-[11.5px] font-medium">{item.card.trend_note}</p>

              {#if item.key === 'clima' && anti.climate}
                <div class="mt-2 grid grid-cols-3 gap-1.5 text-center text-[10.5px]">
                  {#each anti.climate.air_history as h (h.day)}
                    <div class="border-border bg-card rounded-xs border px-1.5 py-1">
                      <p class="text-muted-foreground font-semibold">{h.day}</p>
                      <p class={['font-display font-bold', h.pm10 >= 150 ? 'text-risk' : 'text-foreground']}>
                        PM10 {h.pm10}
                      </p>
                      <p class="text-muted-foreground text-[10px]">PM2.5 {h.pm25} · {h.wind_kmh} km/h</p>
                    </div>
                  {/each}
                </div>
              {/if}
            </Card.Header>

            <Card.Content class="flex flex-1 flex-col gap-2 pt-0 text-xs">
              {#if act}
                <div class="flex items-center justify-between gap-2">
                  <p class="truncate font-bold">{act.title}</p>
                  <Badge class={act.status === 'aprobada' ? 'bg-safe text-white text-[10px]' : 'bg-risk text-white text-[10px]'}>
                    {act.status === 'aprobada' ? 'Aprobada' : 'Pendiente'}
                  </Badge>
                </div>

                {#if act.reasoning}
                  <details class="bg-muted/40 rounded-sm border px-2 py-1.5 text-[11px]">
                    <summary class="cursor-pointer font-bold">Cómo pensó el agente (3 pasos)</summary>
                    <ol class="mt-1.5 space-y-1 text-muted-foreground">
                      <li><strong class="text-foreground">1. Señales:</strong> {act.reasoning.signals}</li>
                      <li><strong class="text-foreground">2. Causa raíz:</strong> {act.reasoning.root_cause}</li>
                      <li><strong class="text-foreground">3. Plan:</strong> {act.reasoning.plan}</li>
                    </ol>
                  </details>
                {/if}

                {#if act.status === 'pendiente'}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={approveBusy !== null}
                    onclick={() => approveAction(act.id)}
                    class="border-safe text-safe hover:bg-safe mt-auto w-full text-xs font-bold hover:text-white"
                  >
                    {approveBusy === act.id ? 'Despachando…' : 'Aprobar y notificar 3 roles'}
                  </Button>
                {:else}
                  <p class="text-safe mt-auto text-[11px] font-bold">✓ Despachado a los 3 roles</p>
                {/if}
              {:else}
                <p class="text-muted-foreground">Sin acciones pendientes.</p>
              {/if}
            </Card.Content>
          </Card.Root>
        {/each}
      </div>
    </section>
  {/if}

  {#if data.insights.length}
    <Card.Root class="border-primary/40">
      <Card.Header>
        <Card.Title class="font-display flex items-center gap-2 text-lg"><LightbulbIcon class="size-5" />Insights del agente</Card.Title>
        <Card.Description>Patrones de ruido de los últimos días y qué cambiar en el programa</Card.Description>
      </Card.Header>
      <Card.Content class="grid gap-4 lg:grid-cols-3">
        {#each data.insights as i (i.id)}
          <div class="space-y-2">
            <p class="font-semibold">{i.titulo}</p>
            <p class="text-muted-foreground text-sm whitespace-pre-line">{i.hallazgo}</p>
            <p class="text-sm whitespace-pre-line"><strong>Recomendación:</strong> {i.recomendacion}</p>
            <p class="text-muted-foreground text-xs">{i.hora}</p>
          </div>
        {/each}
      </Card.Content>
    </Card.Root>
  {/if}

  <!-- KPI cards -->
  <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
    <Card.Root class={over ? 'bg-risk text-white' : ''}>
      <Card.Header>
        <Card.Description class={over ? 'text-white/80' : ''}>Ruido ahora · cierro norte</Card.Description>
        <Card.Title class="font-display text-4xl font-bold tabular-nums">
          {#if live}{live.leq_1min ?? live.leq_10s} <span class="text-xl">dB(A)</span>{:else}<span class="text-muted-foreground">Sin datos</span>{/if}
        </Card.Title>
        <Card.Action><Volume2Icon class="size-5 opacity-70" /></Card.Action>
      </Card.Header>
      <Card.Footer class="flex-col items-start gap-1 text-sm">
        <span class="font-medium">{over ? `Sobre el límite de ${limit} dB` : live ? `Bajo el límite de ${limit} dB` : 'El sensor no está enviando'}</span>
        <span class={over ? 'text-white/80' : 'text-muted-foreground'}>{live ? `Leq 1 min · ${live.hora}` : data.live ? `Último dato ${data.live.hora}` : 'Indicativo, no oficial'}</span>
      </Card.Footer>
    </Card.Root>

    <Card.Root>
      <Card.Header>
        <Card.Description>Alertas (24 h)</Card.Description>
        <Card.Title class="font-display text-4xl font-bold tabular-nums">{kpi.alertas}</Card.Title>
        <Card.Action><SirenIcon class="size-5 opacity-70" /></Card.Action>
      </Card.Header>
      <Card.Footer class="flex-col items-start gap-1 text-sm">
        <span class="font-medium">{openAlert ? `Abierta desde las ${openAlert.desde}` : 'Ninguna abierta'}</span>
        <span class="text-muted-foreground">{kpi.escaladas} escalada{kpi.escaladas === 1 ? '' : 's'} al jefe de obra</span>
      </Card.Footer>
    </Card.Root>

    <Card.Root class={kpi.urgentes ? 'border-risk' : ''}>
      <Card.Header>
        <Card.Description>Avisos a vecinos</Card.Description>
        <Card.Title class={['font-display text-4xl font-bold tabular-nums', kpi.urgentes && 'text-risk']}>{kpi.urgentes}</Card.Title>
        <Card.Action><MegaphoneIcon class="size-5 opacity-70" /></Card.Action>
      </Card.Header>
      <Card.Footer class="flex-col items-start gap-1 text-sm">
        <span class="font-medium">{kpi.urgentes ? 'Vencen hoy o vencidos' : 'Ninguno vence hoy'}</span>
        <span class="text-muted-foreground">{kpi.proximos} más en los próximos 5 días hábiles</span>
      </Card.Footer>
    </Card.Root>

    <Card.Root>
      <Card.Header>
        <Card.Description>Reclamos abiertos</Card.Description>
        <Card.Title class="font-display text-4xl font-bold tabular-nums">{kpi.reclamos}</Card.Title>
        <Card.Action><MessageSquareWarningIcon class="size-5 opacity-70" /></Card.Action>
      </Card.Header>
      <Card.Footer class="flex-col items-start gap-1 text-sm">
        <span class="font-medium">{kpi.por_aprobar} respuesta{kpi.por_aprobar === 1 ? '' : 's'} por aprobar</span>
        <span class="text-muted-foreground">Expediente armado por el agente</span>
      </Card.Footer>
    </Card.Root>
  </div>

  <!-- Last hour -->
  <Card.Root>
    <Card.Header>
      <Card.Title class="font-display text-lg">Ruido de la última hora</Card.Title>
      <Card.Description>Leq por minuto del sensor cierro norte y límite vigente</Card.Description>
      <Card.Action>
        <ul class="text-muted-foreground flex gap-4 text-sm">
          <li class="flex items-center gap-1.5"><span class="bg-graphite h-0.5 w-4"></span>Leq 1 min</li>
          <li class="flex items-center gap-1.5"><span class="border-risk w-4 border-t-2 border-dashed"></span>Límite</li>
        </ul>
      </Card.Action>
    </Card.Header>
    <Card.Content>
      {#if chart}
        <svg viewBox="0 0 {W} {H}" class="h-56 w-full" preserveAspectRatio="none" role="img" aria-label="Nivel de ruido por minuto en la última hora, con la línea del límite">
          <defs>
            <linearGradient id="fill-leq" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stop-color="var(--graphite)" stop-opacity="0.35" />
              <stop offset="100%" stop-color="var(--graphite)" stop-opacity="0.02" />
            </linearGradient>
          </defs>
          {#each [50, 60, 70, 80, 90] as g (g)}
            <line x1="0" x2={W} y1={y(g)} y2={y(g)} class="stroke-border" stroke-width="1" vector-effect="non-scaling-stroke" />
          {/each}
          <path d={chart.area} fill="url(#fill-leq)" />
          <polyline points={chart.line} fill="none" class="stroke-graphite" stroke-width="2" vector-effect="non-scaling-stroke" />
          <polyline points={chart.limit} fill="none" class="stroke-risk" stroke-width="2" stroke-dasharray="6 4" vector-effect="non-scaling-stroke" />
          {#each chart.dots as d (d.key)}
            <circle cx={d.cx} cy={d.cy} r="3" class="fill-risk" />
          {/each}
        </svg>
        <div class="text-muted-foreground relative mt-1 h-4 text-xs">
          {#each chart.ticks as t, i (i)}
            <span class="absolute -translate-x-1/2 first:translate-x-0 last:-translate-x-full" style:left="{(t.x / W) * 100}%">{t.label}</span>
          {/each}
        </div>
      {:else}
        <p class="text-muted-foreground py-16 text-center">Sin mediciones en la última hora.</p>
      {/if}
    </Card.Content>
  </Card.Root>

  <div class="grid gap-4 xl:grid-cols-3">
    <!-- Notices -->
    <Card.Root class="xl:col-span-2">
      <Card.Header>
        <Card.Title class="font-display text-lg">Avisos a vecinos</Card.Title>
        <Card.Description>Plazo: {10} días hábiles antes de cada faena ruidosa</Card.Description>
        <Card.Action><Button href="/avisos" variant="outline" size="sm">Ver Gantt</Button></Card.Action>
      </Card.Header>
      <Card.Content>
        <Table.Root>
          <Table.Header>
            <Table.Row>
              <Table.Head>Faena</Table.Head>
              <Table.Head>Parte</Table.Head>
              <Table.Head>Avisar a más tardar</Table.Head>
              <Table.Head>Estado</Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {#each data.notices as n, idx (n.id)}
              {@const isFocusRow = idx === 0}
              <Table.Row class={isFocusRow ? 'bg-risk/[0.07]' : ''}>
                <Table.Cell class="max-w-72 truncate font-medium">
                  {#if isFocusRow}
                    <Badge class="bg-risk mr-1.5 text-[9.5px] font-bold text-white">⚠️ FOCO #1</Badge>
                  {/if}
                  {n.faena}
                </Table.Cell>
                <Table.Cell class="tabular-nums">{n.inicio}</Table.Cell>
                <Table.Cell class={['tabular-nums', (n.vence_hoy || n.vencido) && 'text-risk font-semibold']}>
                  {n.limite}{n.vence_hoy ? ' · HOY' : n.vencido ? ' · vencido' : n.estado !== 'enviado' ? ` · ${n.dias_habiles} dh` : ''}
                </Table.Cell>
                <Table.Cell>
                  <Badge
                    variant={n.estado === 'enviado' ? 'default' : 'outline'}
                    class={n.estado === 'enviado' ? 'bg-safe text-white' : n.estado === 'propuesto' ? 'bg-warn text-graphite border-transparent' : n.vence_hoy || n.vencido ? 'bg-risk border-transparent text-white' : ''}
                  >{ESTADO_AVISO[n.estado] ?? n.estado}</Badge>
                </Table.Cell>
              </Table.Row>
            {:else}
              <Table.Row><Table.Cell colspan={4} class="text-muted-foreground">No hay faenas ruidosas por avisar.</Table.Cell></Table.Row>
            {/each}
          </Table.Body>
        </Table.Root>
      </Card.Content>
    </Card.Root>

    <!-- Active activity -->
    <Card.Root>
      <Card.Header>
        <Card.Title class="font-display text-lg">Faena ruidosa hoy</Card.Title>
        <Card.Description>La que se atribuye si el sensor pasa el límite</Card.Description>
      </Card.Header>
      <Card.Content class="flex flex-col gap-3">
        {#if data.active}
          <p class="font-display text-2xl leading-tight font-semibold">{data.active.nombre}</p>
          <p class="text-muted-foreground text-sm">Esperado ~{data.active.db_esperado} dB · {data.active.capataz ?? 'sin capataz asignado'}</p>
        {:else}
          <p class="text-muted-foreground">Ninguna faena ruidosa en curso.</p>
        {/if}
        {#if openAlert}
          <div class="border-risk border-l-4 pl-3">
            <p class="text-risk font-display text-lg font-semibold">Alerta abierta desde las {openAlert.desde}</p>
            <p class="text-sm">Máx {openAlert.leq_max} dB · {openAlert.capataz ?? 'sin capataz'}{openAlert.escalado ? ' · escalada' : ''}</p>
            <Button variant="outline" size="sm" class="mt-2" onclick={() => falseAlarm(openAlert.id)}>Falsa alarma</Button>
          </div>
        {/if}
      </Card.Content>
    </Card.Root>

    <!-- Map -->
    <Card.Root class="xl:col-span-2">
      <Card.Header>
        <Card.Title class="font-display text-lg">Obra, sensor y vecinos</Card.Title>
      </Card.Header>
      <Card.Content>
        <NoiseMap site={data.map.site} sensors={data.map.sensors} receptors={data.map.receptors} {over} />
      </Card.Content>
    </Card.Root>

    <!-- Feed -->
    <Card.Root>
      <Card.Header>
        <Card.Title class="font-display text-lg">Bitácora del agente</Card.Title>
        <Card.Action><Button href="/bitacora" variant="outline" size="sm">Ver toda</Button></Card.Action>
      </Card.Header>
      <Card.Content>
        <ol class="flex max-h-72 flex-col gap-2 overflow-y-auto text-sm">
          {#each feed as f (f.id)}
            <li class="grid grid-cols-[3rem_1fr] gap-2">
              <span class="text-muted-foreground tabular-nums">{f.hora}</span>
              <span><span class="text-muted-foreground">{f.actor}:</span> {f.text}</span>
            </li>
          {:else}
            <li class="text-muted-foreground">Sin actividad.</li>
          {/each}
        </ol>
      </Card.Content>
    </Card.Root>
  </div>
{/if}
