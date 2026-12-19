<script lang="ts">
  import { onMount } from 'svelte';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import { Badge, type BadgeVariant } from '#lib/components/ui/badge/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import * as Card from '#lib/components/ui/card/index.js';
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
  // Planned road geometry of the demo route (scripts/snap_route.py); one route for now.
  const routePath = lateRebar.path as [number, number][];
  const mapTruck = $derived.by(() => {
    const t = movingTrucks[0];
    if (!t?.position) return null;
    return {
      lat: t.position.lat,
      lon: t.position.lon,
      atRisk: t.status === 'at_risk',
      label: `${t.order_id} · ETA ${hhmm(t.eta_ts)}`,
    };
  });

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

  const STATUS: Record<string, { label: string; variant: BadgeVariant }> = {
    pending: { label: 'Sin posición', variant: 'outline' },
    on_time: { label: 'A tiempo', variant: 'secondary' },
    at_risk: { label: 'En riesgo', variant: 'destructive' },
    at_gate: { label: 'En portón', variant: 'default' },
    arrived: { label: 'Llegó', variant: 'default' },
    open: { label: 'Abierta', variant: 'outline' },
    released: { label: 'Liberada', variant: 'default' },
  };

  const PROPOSAL: Record<string, { label: string; variant: BadgeVariant }> = {
    pending: { label: 'Esperando aprobación', variant: 'secondary' },
    approved: { label: 'Aprobada', variant: 'default' },
    rejected: { label: 'Rechazada', variant: 'destructive' },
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
          ? `${d.order_id}: ${label(d.from)} → ${label(d.to)} (camión sin posición antes de la ventana)`
          : `${d.order_id}: ${label(d.from)} → ${label(d.to)} (ETA ${hhmm(d.eta_ts as number)}, atraso ${d.delay_min} min)`;
      case 'arrival':
        return `${d.order_id}: ${d.via === 'qr' ? 'llegada confirmada por QR' : 'llegó al portón'} (${d.truck_id}) · ${d.on_time ? 'a tiempo' : `${d.delay_min} min tarde`}`;
      case 'proposal_created':
        return `${d.order_id}: propuesta ${d.proposal_id} · ${d.summary}`;
      case 'approval_mail_sent':
        return `${d.order_id}: correo de aprobación enviado al jefe de obra`;
      case 'proposal_approved':
      case 'proposal_rejected':
        return `${d.order_id}: propuesta ${d.proposal_id} ${e.type === 'proposal_approved' ? 'APROBADA' : 'rechazada'}${d.comment ? ` · «${d.comment}»` : ''}`;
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
        return `agente → ${d.tool}${r.error ? ` (error: ${r.error})` : ''}`;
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

<svelte:head><title>ObraPulse · Panel</title></svelte:head>

<main class="mx-auto flex max-w-7xl flex-col gap-4 p-6 text-lg">
  <header class="flex flex-wrap items-center gap-4">
    <h1 class="text-2xl font-semibold">ObraPulse</h1>
    <span class="font-mono text-4xl tabular-nums" aria-label="Hora simulada">{hhmm(clock)}</span>
    {#if data?.replay.active}
      <Badge variant={data.replay.done ? 'outline' : 'default'}>
        Replay {data.replay.route} · {data.replay.progress}/{data.replay.total}{data.replay.done ? ' · terminado' : ''}
      </Badge>
    {:else}
      <Badge variant="outline">Replay detenido</Badge>
    {/if}
    {#if error}<span class="text-destructive text-sm" role="alert">{error}</span>{/if}
    <div class="ml-auto flex gap-2">
      <Button disabled={busy} onclick={() => admin('/api/replay/start', { route: 'late-rebar' })}>Iniciar demo</Button>
      <Button variant="outline" disabled={busy} onclick={() => admin('/api/reset')}>Reiniciar</Button>
    </div>
  </header>

  {#if data}
    <Card.Root>
      <Card.Header><Card.Title>Agenda del día</Card.Title></Card.Header>
      <Card.Content class="flex flex-col gap-2">
        <div class="text-muted-foreground relative ml-20 h-5 text-xs">
          {#each Array.from({ length: DAY_HOURS + 1 }, (_, i) => i) as i (i)}
            <span class="absolute -translate-x-1/2" style:left="{(i / DAY_HOURS) * 100}%">{String(DAY_START_H + i).padStart(2, '0')}:00</span>
          {/each}
        </div>
        {#each RESOURCES as r (r.key)}
          <div class="flex items-center gap-2">
            <span class="w-18 text-sm font-medium">{r.label}</span>
            <div class="bg-muted relative h-12 flex-1 rounded-md">
              {#each data.windows.filter((w) => w.resource === r.key) as w (w.id)}
                <div
                  class={[
                    'absolute inset-y-1 overflow-hidden rounded px-1 text-xs leading-tight',
                    w.restriction === 'at_risk'
                      ? 'bg-destructive text-white'
                      : w.status === 'free'
                        ? 'border-muted-foreground/40 border border-dashed'
                        : 'bg-primary text-primary-foreground',
                  ]}
                  style:left="{pct(w.start_at)}%"
                  style:width="{pct(w.end_at) - pct(w.start_at)}%"
                  title="{hhmm(w.start_at)}–{hhmm(w.end_at)}"
                >
                  {w.order_id ?? 'Libre'}<br />{w.material ?? ''}
                </div>
              {/each}
              {#each movingTrucks.filter((t) => t.eta_ts && data!.windows.some((w) => w.resource === r.key && w.order_id === t.order_id)) as t (t.truck_id)}
                <div class="border-destructive absolute inset-y-0 border-l-2 border-dashed" style:left="{pct(t.eta_ts!)}%" title="ETA {t.order_id} {hhmm(t.eta_ts)}"></div>
              {/each}
              <div class="absolute inset-y-0 w-0.5 bg-blue-600" style:left="{pct(clock!)}%" aria-hidden="true"></div>
            </div>
          </div>
        {/each}
        <p class="text-muted-foreground text-xs">Rojo: OC en riesgo · línea punteada: ETA del camión · línea azul: ahora</p>
      </Card.Content>
    </Card.Root>

    <div class="grid gap-4 md:grid-cols-2">
      <div class="flex flex-col gap-4">
        {#if data.site}
          <Card.Root>
            <Card.Header>
              <Card.Title>Seguimiento</Card.Title>
              <Card.Description>Posición desde la flota GPS del proveedor (demo: flota simulada)</Card.Description>
            </Card.Header>
            <Card.Content>
              <TruckMap site={data.site} path={routePath} truck={mapTruck} />
            </Card.Content>
          </Card.Root>
        {/if}
        {#each movingTrucks as t (t.truck_id)}
          {@const s = STATUS[t.status]}
          <Card.Root class={t.status === 'at_risk' ? 'ring-destructive ring-2' : ''}>
            <Card.Header>
              <Card.Title>Camión {t.vehicle_id} · {t.order_id}</Card.Title>
              <Card.Description>{t.material} · {t.supplier}</Card.Description>
              <Card.Action><Badge variant={s.variant}>{s.label}</Badge></Card.Action>
            </Card.Header>
            <Card.Content>
              <dl class="grid grid-cols-2 gap-x-6 gap-y-2">
                <dt class="text-muted-foreground text-sm">ETA</dt>
                <dd class="font-mono text-2xl tabular-nums">{hhmm(t.eta_ts)}</dd>
                <dt class="text-muted-foreground text-sm">Ventana</dt>
                <dd class="font-mono tabular-nums">{hhmm(t.window_start)}–{hhmm(t.window_end)}</dd>
                <dt class="text-muted-foreground text-sm">Atraso</dt>
                <dd class={['font-mono text-2xl tabular-nums', (t.delay_min ?? 0) > 0 && 'text-destructive']}>
                  {t.delay_min == null ? '—' : `${t.delay_min > 0 ? '+' : ''}${t.delay_min} min`}
                </dd>
                <dt class="text-muted-foreground text-sm">Velocidad</dt>
                <dd class="font-mono tabular-nums">{t.position?.speed_kmh ?? '—'} km/h</dd>
                <dt class="text-muted-foreground text-sm">Distancia</dt>
                <dd class="font-mono tabular-nums">{t.position?.distance_km.toFixed(1)} km</dd>
              </dl>
            </Card.Content>
          </Card.Root>
        {:else}
          <Card.Root>
            <Card.Content class="text-muted-foreground">Ningún camión en ruta. Pulsa «Iniciar demo».</Card.Content>
          </Card.Root>
        {/each}

        <Card.Root>
          <Card.Header><Card.Title>Propuestas del agente</Card.Title></Card.Header>
          <Card.Content>
            <ul class="flex flex-col gap-4">
              {#each data.proposals as p (p.id)}
                {@const s = PROPOSAL[p.status]}
                <li class={['flex flex-col gap-1 rounded-md p-2', p.status === 'pending' && 'ring-2 ring-amber-500']}>
                  <div class="flex items-center gap-3">
                    <Badge variant={s.variant}>{s.label}</Badge>
                    <span class="font-medium">{p.order_id}</span>
                    <span class="text-muted-foreground ml-auto font-mono text-sm tabular-nums">
                      {hhmm(p.created_at)}{p.decided_at ? ` → ${hhmm(p.decided_at)}` : ''}
                    </span>
                  </div>
                  <ul class="list-disc pl-5 text-base">
                    {#if p.new_start != null}
                      <li>Mover la descarga a <strong class="tabular-nums">{hhmm(p.new_start)}–{hhmm(p.new_end)}</strong></li>
                    {/if}
                    {#each p.crew_text?.split('; ') ?? [] as change (change)}
                      <li>{change}</li>
                    {/each}
                  </ul>
                  {#if p.summary}<p class="text-muted-foreground text-sm">{p.summary}</p>{/if}
                  {#if p.status === 'approved'}
                    <p class="text-sm">El agente avisa al proveedor y al capataz.</p>
                  {:else if p.status === 'rejected'}
                    <p class="text-sm">No se avisa a nadie; sube el margen de alerta del proveedor.</p>
                  {/if}
                  {#if p.comment}<p class="text-muted-foreground text-sm">«{p.comment}»</p>{/if}
                </li>
              {:else}
                <li class="text-muted-foreground">Sin propuestas. El agente propone cuando una OC queda en riesgo.</li>
              {/each}
            </ul>
          </Card.Content>
        </Card.Root>
      </div>

      <div class="flex flex-col gap-4">
        <Card.Root>
          <Card.Header><Card.Title>Restricciones</Card.Title></Card.Header>
          <Card.Content>
            <ul class="flex flex-col gap-2">
              {#each data.restrictions as r (r.id)}
                {@const s = STATUS[r.status]}
                <li class="flex items-center gap-3">
                  <Badge variant={s.variant}>{s.label}</Badge>
                  <span class="font-medium">{r.order_id}</span>
                  <span class="text-muted-foreground truncate text-sm">{r.material} → {r.activity ?? '—'} ({hhmm(r.activity_start)})</span>
                </li>
              {/each}
            </ul>
          </Card.Content>
        </Card.Root>

        <Card.Root>
          <Card.Header>
            <Card.Title>Puntualidad de proveedores</Card.Title>
            <Card.Description>Llegadas antes del inicio de la ventana · margen de alerta</Card.Description>
          </Card.Header>
          <Card.Content>
            <ul class="flex flex-col gap-3">
              {#each data.suppliers as s (s.id)}
                {@const pctOk = punctuality(s)}
                <li class="flex flex-col gap-1">
                  <div class="flex items-baseline gap-3">
                    <span class="truncate font-medium">{s.name}</span>
                    <span class="ml-auto font-mono tabular-nums">{pctOk == null ? '—' : `${pctOk}%`}</span>
                  </div>
                  <div
                    class="bg-muted h-2 overflow-hidden rounded-full"
                    role="meter"
                    aria-label="Puntualidad {s.name}"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pctOk ?? 0}
                  >
                    <div class={['h-full', (pctOk ?? 0) < 70 ? 'bg-destructive' : 'bg-primary']} style:width="{pctOk ?? 0}%"></div>
                  </div>
                  <span class="text-muted-foreground text-sm">
                    {s.on_time} a tiempo · {s.late} tarde · alerta con {s.alert_margin_min} min de margen
                  </span>
                </li>
              {/each}
            </ul>
          </Card.Content>
        </Card.Root>
      </div>
    </div>

    <Collapsible.Root>
      <Card.Root>
        <Card.Header>
          <Card.Title>Bitácora ({data.events.length})</Card.Title>
          <Card.Action>
            <Collapsible.Trigger>
              {#snippet child({ props })}
                <Button variant="ghost" size="sm" {...props}>Mostrar / ocultar</Button>
              {/snippet}
            </Collapsible.Trigger>
          </Card.Action>
        </Card.Header>
        <Collapsible.Content>
          <Card.Content>
            <ol class="flex flex-col gap-1 font-mono text-sm">
              {#each data.events as e (e.id)}
                <li><span class="text-muted-foreground">{hhmm(e.ts)} · {e.actor}</span> {describe(e)}</li>
              {:else}
                <li class="text-muted-foreground">Sin eventos todavía.</li>
              {/each}
            </ol>
          </Card.Content>
        </Collapsible.Content>
      </Card.Root>
    </Collapsible.Root>
  {:else if !error}
    <p class="text-muted-foreground">Conectando con la API…</p>
  {/if}
</main>
