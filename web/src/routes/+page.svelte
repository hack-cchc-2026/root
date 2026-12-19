<script lang="ts">
  import { onMount } from 'svelte';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import { Button } from '#lib/components/ui/button/index.js';
  import * as Collapsible from '#lib/components/ui/collapsible/index.js';
  import TruckMap from '#lib/components/truck-map.svelte';
  import lateRebar from '../../../data/routes/late-rebar.json';
  import { localMidnight } from '../../../api/src/lib/clock.ts';
  import { hhmm } from '../../../api/src/lib/time.ts';

  type Dashboard = InferResponseType<typeof api.api.dashboard.$get>;

  const POLL_MS = 2000;
  const DAY_START_H = 8;
  const DAY_HOURS = 9; // agenda 08:00–17:00

  let data = $state<Dashboard | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);

  // Polling loop with setTimeout so a slow D1 call never overlaps the next one.
  // onMount, not $effect: poll() reads `data`, and an effect would restart the loop on every response.
  onMount(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        if (data?.replay.active && !data.replay.done) await api.api.replay.tick.$post();
        const res = await api.api.dashboard.$get();
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        data = await res.json();
        error = null;
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
      if (!stop) timer = setTimeout(poll, POLL_MS);
    }
    poll();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  });

  const clock = $derived(data ? (data.replay.active ? data.replay.sim_now : data.now) : null);
  const dayStart = $derived(clock == null ? 0 : localMidnight(clock) + DAY_START_H * 3600);
  const movingTrucks = $derived(data?.trucks.filter((t) => t.position) ?? []);
  const truck = $derived(movingTrucks[0] ?? null);
  // Planned road geometry of the demo route (scripts/snap_route.py); one route for now.
  const routePath = lateRebar.path as [number, number][];
  const mapTruck = $derived(
    truck?.position
      ? { lat: truck.position.lat, lon: truck.position.lon, atRisk: truck.status === 'at_risk', label: `${truck.order_id}, llega ${hhmm(truck.eta_ts)}` }
      : null,
  );

  /** Bearer for operator actions: asked once, kept in this browser only. */
  async function admin(path: '/api/replay/start' | '/api/reset', body?: object) {
    let token = localStorage.getItem('ADMIN_TOKEN');
    if (!token) {
      token = prompt('ADMIN_TOKEN del operador de la demo');
      if (!token) return;
      localStorage.setItem('ADMIN_TOKEN', token);
    }
    busy = true;
    try {
      const res = await fetch(path, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body ?? {}),
      });
      if (res.status === 401) {
        localStorage.removeItem('ADMIN_TOKEN');
        error = 'Token inválido; vuelve a intentarlo';
      } else if (!res.ok) {
        error = `HTTP ${res.status}`;
      }
    } finally {
      busy = false;
    }
  }

  /** Position on the 08:00–17:00 agenda, in percent (clamped). */
  const pct = (ts: number) => Math.min(100, Math.max(0, ((ts - dayStart) / (DAY_HOURS * 3600)) * 100));

  // Safety-sign tones: red = at risk/late, yellow = waiting for a person, green = done/on time, blue = now/info.
  const TONE = {
    risk: 'bg-risk text-white',
    warn: 'bg-warn text-graphite',
    safe: 'bg-safe text-white',
    info: 'bg-info text-white',
    idle: 'border border-input text-muted-foreground',
  } as const;
  type Tone = keyof typeof TONE;

  const STATUS: Record<string, { label: string; tone: Tone }> = {
    pending: { label: 'Sin posición', tone: 'idle' },
    on_time: { label: 'A tiempo', tone: 'safe' },
    at_risk: { label: 'En riesgo', tone: 'risk' },
    at_gate: { label: 'En la obra', tone: 'info' },
    arrived: { label: 'Llegó', tone: 'safe' },
    open: { label: 'Abierta', tone: 'idle' },
    released: { label: 'Liberada', tone: 'safe' },
  };

  const PROPOSAL: Record<string, { label: string; tone: Tone }> = {
    pending: { label: 'Esperando al jefe de obra', tone: 'warn' },
    approved: { label: 'Aprobada', tone: 'safe' },
    rejected: { label: 'Rechazada', tone: 'idle' },
  };

  /** On-time share in whole percent; null with no deliveries yet. */
  const punctuality = (s: { on_time: number; late: number }) =>
    s.on_time + s.late === 0 ? null : Math.round((100 * s.on_time) / (s.on_time + s.late));

  const RESOURCES = [
    { key: 'crane', label: 'Grúa' },
    { key: 'gate', label: 'Portón' },
  ] as const;

  function describe(e: Dashboard['events'][number]) {
    const d = e.detail ?? {};
    const label = (s: unknown) => STATUS[String(s)]?.label ?? s;
    switch (e.type) {
      case 'restriction_status':
        return d.reason === 'no_position'
          ? `${d.order_id}: ${label(d.from)} a ${label(d.to)} (camión sin posición antes de la ventana)`
          : `${d.order_id}: ${label(d.from)} a ${label(d.to)} (llega ${hhmm(d.eta_ts as number)}, ${d.delay_min} min de atraso)`;
      case 'arrival':
        return `${d.order_id}: ${d.via === 'qr' ? 'llegada confirmada por QR' : 'llegó al portón'}, ${d.on_time ? 'a tiempo' : `${d.delay_min} min tarde`}`;
      case 'proposal_created':
        return `${d.order_id}: propuesta ${d.proposal_id}. ${d.summary}`;
      case 'approval_mail_sent':
        return `${d.order_id}: correo de aprobación enviado al jefe de obra`;
      case 'proposal_approved':
      case 'proposal_rejected':
        return `${d.order_id}: propuesta ${d.proposal_id} ${e.type === 'proposal_approved' ? 'aprobada' : 'rechazada'}${d.comment ? `, «${d.comment}»` : ''}`;
      case 'notify_supplier':
        return `${d.order_id}: aviso al proveedor enviado`;
      case 'notify_foreman':
        return `${d.order_id}: aviso al capataz (${d.crew_id}) enviado`;
      case 'notification_blocked':
        return `aviso bloqueado: ${d.reason}`;
      case 'window_check':
        return `${d.order_id}: revisión antes de la ventana`;
      case 'mail_dry_run':
        return `correo simulado (sin Gmail) a ${d.to}: ${d.subject}`;
      case 'agent_tool': {
        const r = (d.result ?? {}) as Record<string, unknown>;
        return `agente usa ${d.tool}${r.error ? ` (error: ${r.error})` : ''}`;
      }
      case 'agent_done':
        return `agente: ${d.summary}`;
      case 'agent_skipped':
      case 'agent_error':
        return `agente: ${d.reason ?? d.error}`;
      default:
        return `${e.type} ${JSON.stringify(d)}`;
    }
  }
</script>

{#snippet chip(text: string, tone: Tone)}
  <span class={['inline-flex shrink-0 items-center rounded-sm px-2 py-0.5 text-sm font-semibold', TONE[tone]]}>{text}</span>
{/snippet}

<svelte:head><title>ObraPulse · Panel</title></svelte:head>

<main class="mx-auto flex max-w-[1600px] flex-col gap-5 p-6 text-lg">
  <header class="border-graphite flex flex-wrap items-end gap-x-8 gap-y-3 border-b-4 pb-3">
    <div>
      <p class="font-display text-4xl leading-none font-bold tracking-tight">ObraPulse</p>
      <p class="text-muted-foreground text-base">{data?.site?.name ?? 'Obra'}, despachos críticos del día</p>
    </div>
    <time class="font-display text-6xl leading-none font-semibold" aria-label="Hora de la obra">{hhmm(clock)}</time>
    <p class="text-muted-foreground pb-1 text-base">
      {#if data?.replay.active}
        {data.replay.done ? 'Flota simulada: recorrido terminado' : 'Flota simulada en curso (30x)'}
      {:else}
        Flota simulada detenida
      {/if}
    </p>
    {#if error}<p class="text-risk pb-1 text-base font-semibold" role="alert">{error}</p>{/if}
    <div class="ml-auto flex gap-2 pb-1">
      <Button size="lg" disabled={busy} onclick={() => admin('/api/replay/start', { route: 'late-rebar' })}>Iniciar demo</Button>
      <Button size="lg" variant="outline" disabled={busy} onclick={() => admin('/api/reset')}>Reiniciar</Button>
    </div>
  </header>

  {#if data}
    <section class="bg-card rounded-md p-5" aria-labelledby="agenda-h">
      <div class="mb-3 flex flex-wrap items-baseline gap-x-6 gap-y-1">
        <h2 id="agenda-h" class="font-display text-2xl font-semibold">Agenda de grúa y portón</h2>
        <ul class="text-muted-foreground flex flex-wrap gap-x-4 text-sm">
          <li class="flex items-center gap-1.5"><span class="bg-graphite size-3 rounded-sm"></span>Descarga programada</li>
          <li class="flex items-center gap-1.5"><span class="bg-risk size-3 rounded-sm"></span>En riesgo</li>
          <li class="flex items-center gap-1.5"><span class="bg-safe size-3 rounded-sm"></span>Liberada</li>
          <li class="flex items-center gap-1.5"><span class="border-muted-foreground size-3 rounded-sm border border-dashed"></span>Libre</li>
          <li class="flex items-center gap-1.5"><span class="border-risk h-3 border-l-2 border-dashed"></span>Llegada estimada</li>
          <li class="flex items-center gap-1.5"><span class="bg-info h-3 w-0.5"></span>Ahora</li>
        </ul>
      </div>
      <div class="text-muted-foreground relative ml-20 h-5 text-sm">
        {#each Array.from({ length: DAY_HOURS + 1 }, (_, i) => i) as i (i)}
          <span class="font-display absolute -translate-x-1/2" style:left="{(i / DAY_HOURS) * 100}%">{String(DAY_START_H + i).padStart(2, '0')}:00</span>
        {/each}
      </div>
      <div class="flex flex-col gap-2">
        {#each RESOURCES as r (r.key)}
          <div class="flex items-center gap-2">
            <span class="w-18 text-base font-semibold">{r.label}</span>
            <div class="bg-muted relative h-14 flex-1 rounded-sm">
              {#each data.windows.filter((w) => w.resource === r.key) as w (w.id)}
                <div
                  class={[
                    'absolute inset-y-1 overflow-hidden rounded-sm px-1.5 py-0.5 leading-tight',
                    w.restriction === 'at_risk'
                      ? 'bg-risk text-white'
                      : w.restriction === 'released'
                        ? 'bg-safe text-white'
                        : w.status === 'free'
                          ? 'border-muted-foreground/50 text-muted-foreground border border-dashed'
                          : 'bg-graphite text-white',
                  ]}
                  style:left="{pct(w.start_at)}%"
                  style:width="{pct(w.end_at) - pct(w.start_at)}%"
                  title="{hhmm(w.start_at)}–{hhmm(w.end_at)}"
                >
                  <span class="font-display block text-base font-semibold">{w.order_id ?? 'Libre'}</span>
                  <span class="block truncate text-xs">{w.material ?? ''}</span>
                </div>
              {/each}
              {#each movingTrucks.filter((t) => t.eta_ts && data!.windows.some((w) => w.resource === r.key && w.order_id === t.order_id)) as t (t.truck_id)}
                <div class="border-risk absolute inset-y-0 border-l-2 border-dashed" style:left="{pct(t.eta_ts!)}%" title="Llegada estimada {t.order_id} {hhmm(t.eta_ts)}"></div>
              {/each}
              <div class="bg-info absolute inset-y-0 w-0.5" style:left="{pct(clock!)}%" aria-hidden="true"></div>
            </div>
          </div>
        {/each}
      </div>
    </section>

    <div class="grid gap-5 lg:grid-cols-12">
      <div class="flex flex-col gap-5 lg:col-span-7">
        <section class="bg-card overflow-hidden rounded-md" aria-labelledby="truck-h">
          {#if truck}
            {@const s = STATUS[truck.status]}
            {#if truck.status === 'at_risk'}
              <div class="caution h-3" aria-hidden="true"></div>
            {/if}
            <div class="flex flex-wrap items-start gap-x-4 gap-y-1 px-5 pt-4">
              <div class="min-w-0 flex-1">
                <h2 id="truck-h" class="font-display text-3xl leading-tight font-semibold">{truck.material}</h2>
                <p class="text-muted-foreground text-base">{truck.order_id}, {truck.supplier}. Camión {truck.vehicle_id}</p>
              </div>
              {@render chip(s.label, s.tone)}
            </div>
            {#if truck.status === 'at_risk' && truck.delay_min}
              <p class="text-risk font-display px-5 pt-2 text-2xl font-semibold">
                Llega {truck.delay_min} min tarde a su ventana de {hhmm(truck.window_start)}
              </p>
            {/if}
            <div class="grid gap-5 p-5 md:grid-cols-[1fr_12rem]">
              {#if data.site}
                <TruckMap site={data.site} path={routePath} truck={mapTruck} />
              {/if}
              <dl class="grid grid-cols-2 content-start gap-x-4 gap-y-3 md:grid-cols-1">
                <div>
                  <dt class="text-muted-foreground text-sm">Llegada estimada</dt>
                  <dd class="font-display text-5xl leading-none font-semibold">{hhmm(truck.eta_ts)}</dd>
                </div>
                <div>
                  <dt class="text-muted-foreground text-sm">Atraso</dt>
                  <dd class={['font-display text-5xl leading-none font-semibold', (truck.delay_min ?? 0) > 0 && 'text-risk']}>
                    {truck.delay_min == null ? '—' : truck.delay_min > 0 ? `+${truck.delay_min}` : '0'}<span class="text-2xl"> min</span>
                  </dd>
                </div>
                <div>
                  <dt class="text-muted-foreground text-sm">Ventana</dt>
                  <dd class="font-display text-2xl font-semibold">{hhmm(truck.window_start)}–{hhmm(truck.window_end)}</dd>
                </div>
                <div>
                  <dt class="text-muted-foreground text-sm">Distancia y velocidad</dt>
                  <dd class="font-display text-2xl font-semibold">{truck.position?.distance_km.toFixed(1)} km, {truck.position?.speed_kmh ?? '—'} km/h</dd>
                </div>
              </dl>
            </div>
            <p class="text-muted-foreground border-t px-5 py-2 text-sm">Posición desde la flota GPS del proveedor. En la demo, flota simulada sobre calles reales.</p>
          {:else}
            <div class="p-5">
              <h2 id="truck-h" class="font-display text-3xl font-semibold">Ningún camión en ruta</h2>
              <p class="text-muted-foreground">Pulsa Iniciar demo para seguir el despacho del fierro desde Colina.</p>
            </div>
          {/if}
        </section>

        <section aria-labelledby="prop-h">
          <h2 id="prop-h" class="font-display mb-2 text-2xl font-semibold">Propuestas del agente</h2>
          <ul class="flex flex-col gap-3">
            {#each data.proposals as p (p.id)}
              {@const s = PROPOSAL[p.status]}
              <li class={['bg-card overflow-hidden rounded-md', p.status === 'approved' && 'border-safe border-l-8']}>
                {#if p.status === 'pending'}<div class="caution h-2" aria-hidden="true"></div>{/if}
                <div class="flex flex-col gap-2 p-4">
                  <div class="flex flex-wrap items-center gap-3">
                    {@render chip(s.label, s.tone)}
                    <span class="font-display text-xl font-semibold">{p.order_id}</span>
                    <span class="font-display text-muted-foreground ml-auto text-base">
                      Propuesta a las {hhmm(p.created_at)}{p.decided_at ? `, decidida a las ${hhmm(p.decided_at)}` : ''}
                    </span>
                  </div>
                  <ul class="flex flex-col gap-1 text-xl">
                    {#if p.new_start != null}
                      <li>Mover la descarga a <strong class="font-display font-semibold">{hhmm(p.new_start)}–{hhmm(p.new_end)}</strong></li>
                    {/if}
                    {#each p.crew_text?.split('; ') ?? [] as change (change)}
                      <li>{change}</li>
                    {/each}
                  </ul>
                  {#if p.summary}<p class="text-muted-foreground max-w-[75ch] text-base">{p.summary}</p>{/if}
                  {#if p.status === 'approved'}
                    <p class="text-base font-medium">El agente avisa al proveedor y al capataz.</p>
                  {:else if p.status === 'rejected'}
                    <p class="text-base font-medium">No se avisa a nadie. Sube 5 min el margen de alerta de este proveedor.</p>
                  {/if}
                  {#if p.comment}<p class="text-muted-foreground text-base">«{p.comment}»</p>{/if}
                </div>
              </li>
            {:else}
              <li class="text-muted-foreground text-base">Sin propuestas. El agente propone un plan cuando una OC queda en riesgo.</li>
            {/each}
          </ul>
        </section>
      </div>

      <div class="flex flex-col gap-6 lg:col-span-5">
        <section aria-labelledby="res-h">
          <h2 id="res-h" class="font-display mb-2 text-2xl font-semibold">Restricciones de la semana</h2>
          <ul class="divide-border bg-card divide-y rounded-md">
            {#each data.restrictions as r (r.id)}
              {@const s = STATUS[r.status]}
              <li class="flex items-center gap-3 px-4 py-3">
                <span class="font-display w-20 text-xl font-semibold">{r.order_id}</span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate">{r.material}</span>
                  <span class="text-muted-foreground block truncate text-sm">Para {r.activity ?? '—'}, desde las {hhmm(r.activity_start)}</span>
                </span>
                {@render chip(s.label, s.tone)}
              </li>
            {/each}
          </ul>
        </section>

        <section aria-labelledby="sup-h">
          <h2 id="sup-h" class="font-display text-2xl font-semibold">Puntualidad de proveedores</h2>
          <p class="text-muted-foreground mb-2 text-sm">Llegadas antes del inicio de la ventana comprometida</p>
          <ul class="bg-card flex flex-col gap-4 rounded-md p-4">
            {#each data.suppliers as s (s.id)}
              {@const ok = punctuality(s)}
              <li class="flex flex-col gap-1">
                <div class="flex items-baseline gap-3">
                  <span class="truncate font-medium">{s.name}</span>
                  <span class={['font-display ml-auto text-2xl font-semibold', (ok ?? 100) < 70 && 'text-risk']}>{ok == null ? '—' : `${ok}%`}</span>
                </div>
                <div
                  class="bg-muted h-2.5 overflow-hidden rounded-sm"
                  role="meter"
                  aria-label="Puntualidad {s.name}"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={ok ?? 0}
                >
                  <div class={['h-full', (ok ?? 0) < 70 ? 'bg-risk' : 'bg-graphite']} style:width="{ok ?? 0}%"></div>
                </div>
                <span class="text-muted-foreground text-sm">
                  {s.on_time} a tiempo, {s.late} tarde. Alerta con {s.alert_margin_min} min de margen.
                </span>
              </li>
            {/each}
          </ul>
        </section>
      </div>
    </div>

    <Collapsible.Root>
      <section class="bg-card rounded-md p-4" aria-labelledby="log-h">
        <div class="flex items-center gap-3">
          <h2 id="log-h" class="font-display text-2xl font-semibold">Bitácora</h2>
          <span class="text-muted-foreground text-base">{data.events.length} eventos recientes</span>
          <Collapsible.Trigger>
            {#snippet child({ props })}
              <Button variant="outline" size="sm" class="ml-auto" {...props}>Mostrar u ocultar</Button>
            {/snippet}
          </Collapsible.Trigger>
        </div>
        <Collapsible.Content>
          <ol class="mt-3 flex flex-col gap-1.5 text-base">
            {#each data.events as e (e.id)}
              <li class="flex gap-3">
                <span class="font-display text-muted-foreground w-12 shrink-0">{hhmm(e.ts)}</span>
                <span>{describe(e)}</span>
              </li>
            {:else}
              <li class="text-muted-foreground">Sin eventos todavía.</li>
            {/each}
          </ol>
        </Collapsible.Content>
      </section>
    </Collapsible.Root>
  {:else if !error}
    <p class="text-muted-foreground">Conectando con la API…</p>
  {/if}
</main>
