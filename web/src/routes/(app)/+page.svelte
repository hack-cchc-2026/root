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
  import SunIcon from '@lucide/svelte/icons/sun';
  import UsersIcon from '@lucide/svelte/icons/users';
  import CheckCircle2Icon from '@lucide/svelte/icons/check-circle-2';
  import RadioIcon from '@lucide/svelte/icons/radio';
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
    agents: { ruido: AgentCard; clima: AgentCard; comunidades: AgentCard };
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

  async function triggerSim(kind: 'noise_spike' | 'climate_uv' | 'community_complaint') {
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
          { key: 'ruido' as const, card: anti.agents.ruido, accent: 'border-risk/60', icon: Volume2Icon, badge: 'bg-risk text-white' },
          { key: 'clima' as const, card: anti.agents.clima, accent: 'border-warn', icon: SunIcon, badge: 'bg-warn text-graphite' },
          { key: 'comunidades' as const, card: anti.agents.comunidades, accent: 'border-info/60', icon: UsersIcon, badge: 'bg-info text-white' },
        ]
      : []
  );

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
        <Button size="sm" variant="outline" disabled={simBusy !== null} onclick={() => triggerSim('noise_spike')} class="text-xs font-bold">
          {simBusy === 'noise_spike' ? 'Simulando…' : '🔊 Simular pico ruido (Sector Norte)'}
        </Button>
        <Button size="sm" variant="outline" disabled={simBusy !== null} onclick={() => triggerSim('climate_uv')} class="text-xs font-bold">
          {simBusy === 'climate_uv' ? 'Simulando…' : '☀️ Simular alerta calor UV / lluvia'}
        </Button>
        <Button size="sm" variant="outline" disabled={simBusy !== null} onclick={() => triggerSim('community_complaint')} class="text-xs font-bold">
          {simBusy === 'community_complaint' ? 'Simulando…' : '🏘️ Simular reclamo vecino (Polvo/Ruido)'}
        </Button>
      </div>
    </Card.Content>
  </Card.Root>

  <!-- Equipo de 3 Agentes Antiparálisis (Tendencias + Cadena de 3 Roles) -->
  {#if anti}
    <section aria-label="Equipo de 3 Agentes Antiparálisis" class="flex flex-col gap-3">
      <div class="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 class="font-display text-2xl font-bold leading-tight">Equipo de 3 Agentes Antiparálisis</h2>
          <p class="text-muted-foreground text-sm">
            Insights accionables por tendencia (no solo reglas umbral) con aprobación del Administrador y despacho a 3 roles reales de obra.
          </p>
        </div>
        <span class="text-muted-foreground text-xs">{anti.production_channel_note}</span>
      </div>

      <div class="grid gap-4 xl:grid-cols-3">
        {#each AGENT_CARDS as item (item.key)}
          {@const act = item.card.action}
          <Card.Root class={['flex flex-col border-2', item.accent]}>
            <Card.Header class="pb-2">
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class={['flex size-8 items-center justify-center rounded-md', item.badge]}>
                    <item.icon class="size-4" />
                  </span>
                  <div>
                    <Card.Title class="font-display text-lg font-bold leading-tight">{item.card.name}</Card.Title>
                    <Card.Description class="text-xs">{item.card.subtitle}</Card.Description>
                  </div>
                </div>
                <Badge variant="outline" class="shrink-0 text-[11px] font-bold">{item.card.metric}</Badge>
              </div>
              <p class="bg-muted/70 mt-2 rounded-sm px-2.5 py-1.5 text-xs font-medium">{item.card.trend_note}</p>
            </Card.Header>

            <Card.Content class="flex flex-1 flex-col gap-3 pt-1 text-xs">
              {#if act}
                <div>
                  <div class="flex items-center justify-between gap-2">
                    <p class="font-bold text-sm leading-snug">{act.title}</p>
                    <Badge class={act.status === 'aprobada' ? 'bg-safe text-white text-[10px]' : 'bg-risk text-white text-[10px]'}>
                      {act.status === 'aprobada' ? 'Aprobada' : 'Pendiente'}
                    </Badge>
                  </div>
                  <p class="text-muted-foreground mt-1 leading-snug">{act.pattern_summary}</p>
                  <p class="mt-1.5 leading-snug">
                    <strong class="text-foreground">Acción sugerida:</strong> {act.recommended_action}
                  </p>
                </div>

                <!-- Cadena de decisión: 3 roles reales de obra -->
                <div class="border-border bg-background/70 mt-auto rounded-md border p-2.5">
                  <p class="text-muted-foreground mb-1.5 text-[10px] font-bold uppercase tracking-wider">Cadena de decisión (3 roles)</p>
                  <ol class="flex flex-col gap-1.5">
                    <li class="flex items-start gap-1.5">
                      <span class="bg-graphite mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white">1</span>
                      <span><strong>Administrador de Obra:</strong> {act.status === 'aprobada' ? `Aprobado por ${act.approved_by ?? 'admin'}` : 'Aprueba decisión con 1 clic'}</span>
                    </li>
                    <li class="flex items-start gap-1.5">
                      <span class="bg-info mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white">2</span>
                      <span><strong>Jefe de Terreno ({act.affected_task}):</strong> {act.role_terreno_msg}</span>
                    </li>
                    <li class="flex items-start gap-1.5">
                      <span class="bg-safe mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white">3</span>
                      <span><strong>Capataz / Cuadrilla:</strong> {act.role_capataz_msg}</span>
                    </li>
                  </ol>

                  {#if act.status === 'pendiente'}
                    <Button
                      size="sm"
                      disabled={approveBusy !== null}
                      onclick={() => approveAction(act.id)}
                      class="bg-safe hover:bg-safe/90 mt-2.5 w-full text-xs font-bold text-white"
                    >
                      {approveBusy === act.id ? 'Despachando a los 3 roles…' : 'Aprobar y notificar 3 roles (1-clic)'}
                    </Button>
                  {:else}
                    <div class="bg-safe/15 text-safe mt-2.5 flex items-center gap-1.5 rounded-sm px-2 py-1.5 text-[11px] font-bold">
                      <CheckCircle2Icon class="size-4 shrink-0" />
                      Despachado a los 3 perfiles (WhatsApp / Correo en prod.)
                    </div>
                  {/if}
                </div>
              {:else}
                <p class="text-muted-foreground">Sin acciones pendientes para este agente.</p>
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
            {#each data.notices as n (n.id)}
              <Table.Row>
                <Table.Cell class="max-w-72 truncate font-medium">{n.faena}</Table.Cell>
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
