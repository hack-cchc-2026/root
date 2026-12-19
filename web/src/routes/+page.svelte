<script lang="ts">
  import { onMount } from 'svelte';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import { Button } from '#lib/components/ui/button/index.js';
  import NoiseMap from '#lib/components/noise-map.svelte';

  type Dashboard = InferResponseType<typeof api.api.ruido.$get>;
  type Event = Dashboard['events'][number];

  const POLL_MS = 3000;

  let data = $state<Dashboard | null>(null);
  let error = $state<string | null>(null);
  let notice = $state<string | null>(null);
  let busy = $state(false);

  // setTimeout loop so a slow D1 call never overlaps the next one; onMount so it does not restart on every response.
  onMount(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const res = await api.api.ruido.$get();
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

  const limit = $derived(data ? (data.config.en_horario ? data.config.threshold_db : data.config.offhours_db) : 60);
  const live = $derived(data?.live && !data.live.stale ? data.live : null);
  const over = $derived(live?.leq_1min != null && live.leq_1min > limit);
  const openAlert = $derived(data?.alerts.find((a) => a.estado === 'abierta') ?? null);

  // Last-hour chart: x = minute, y = dB between Y_MIN and Y_MAX.
  const W = 600;
  const H = 180;
  const Y_MIN = 40;
  const Y_MAX = 100;
  const y = (db: number) => H - ((Math.min(Math.max(db, Y_MIN), Y_MAX) - Y_MIN) / (Y_MAX - Y_MIN)) * H;
  const chart = $derived.by(() => {
    const s = data?.series ?? [];
    if (!s.length) return null;
    const end = s.at(-1)!.minute;
    const x = (m: number) => ((m - (end - 59)) / 59) * W;
    return {
      line: s.map((p) => `${x(p.minute).toFixed(1)},${y(p.leq).toFixed(1)}`).join(' '),
      limit: s.map((p) => `${x(p.minute).toFixed(1)},${y(p.limite).toFixed(1)}`).join(' '),
      dots: s.filter((p) => p.leq > p.limite).map((p) => ({ cx: x(p.minute), cy: y(p.leq), key: p.minute })),
      // The x axis always spans the full hour, so the left label is end − 59 min, not the first sample.
      from: new Date((end - 59) * 60_000).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' }),
      to: s.at(-1)!.hora,
    };
  });

  const ACTOR = { agent: 'Agente', human: 'Persona', device: 'Sensor', system: 'Sistema' } as Record<string, string>;
  const KIND = { neighbor_notice: 'Aviso a vecinos', complaint_reply: 'Respuesta a reclamo', reclassify: 'Reclasificación' } as Record<string, string>;
  const ESTADO_AVISO = { pendiente: 'Pendiente', propuesto: 'Esperando aprobación', aprobado: 'Aprobado', enviado: 'Enviado' } as Record<string, string>;
  const ESTADO_RECLAMO = { nuevo: 'Nuevo', propuesto: 'Respuesta por aprobar', respondido: 'Respondido' } as Record<string, string>;

  const s = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));

  /** One line per event, in site language. null = not worth showing on the projector. */
  function describe(e: Event): string | null {
    const d = e.detail;
    switch (e.type) {
      case 'noise_alert_opened':
        return `Alerta de ruido: ${s(d.leq_max)} dB${d.faena ? `, ${s(d.faena)}` : ''}${d.fuera_horario ? ' (fuera de horario)' : ''}`;
      case 'noise_alert_escalated':
        return `Alerta sigue a los ${s(d.minutos)} min: escala al jefe de obra`;
      case 'noise_alert_closed':
        return `Alerta cerrada tras ${s(d.minutos)} min`;
      case 'notify_capataz':
        return `Aviso a ${s(d.a)}: ${s(d.mensaje)}`;
      case 'escalate_manager':
        return `Al jefe de obra: ${s(d.mensaje)}`;
      case 'complaint_received':
        return `Reclamo de ${s(d.receptor)} (${s(d.hora)})${d.texto ? `: «${s(d.texto)}»` : ''}`;
      case 'proposal_created':
        return `Propuesta: ${KIND[s(d.kind)] ?? s(d.kind)}`;
      case 'approval_mail_sent':
        return `Correo de aprobación al jefe de obra (${KIND[s(d.kind)] ?? s(d.kind)})`;
      case 'notify_neighbors':
        return `Aviso enviado a ${s(d.receptores)} receptores: ${s(d.faena)}`;
      case 'notify_municipality':
        return d.faena ? `Aviso al municipio: ${s(d.faena)}` : 'Aviso al municipio';
      case 'notification_blocked':
        return `Bloqueado: ${s(d.reason)}`;
      case 'day_advanced':
        return `Nuevo día de obra: ${s(d.to)}`;
      case 'false_alarm':
        return `Alerta ${s(d.alert_id)} marcada como falsa alarma`;
      case 'config_changed':
        return 'Configuración ajustada';
      case 'site_classified':
        return `Gantt cargada: ${s(d.activities)} faenas, ${Array.isArray(d.notices) ? d.notices.length : s(d.notices)} avisos planificados`;
      case 'agent_done':
        return d.summary ? `Agente: ${s(d.summary)}` : null;
      case 'agent_error':
        return `Error del agente: ${s(d.error)}`;
      case 'agent_skipped':
        return 'Agente sin clave de API';
      case 'mail_dry_run':
        return `Correo (simulado) a ${s(d.to)}: ${s(d.subject)}`;
      default:
        return null;
    }
  }
  const feed = $derived((data?.events ?? []).flatMap((e) => {
    const text = describe(e);
    return text ? [{ id: e.id, hora: e.hora, actor: ACTOR[e.actor] ?? e.actor, text }] : [];
  }));

  /** Bearer for operator actions: asked once, kept in this browser only. */
  async function admin(path: string, method: 'GET' | 'POST' = 'POST'): Promise<Record<string, unknown> | null> {
    let token = localStorage.getItem('ADMIN_TOKEN');
    if (!token) {
      token = prompt('ADMIN_TOKEN del operador de la demo');
      if (!token) return null;
      localStorage.setItem('ADMIN_TOKEN', token);
    }
    busy = true;
    error = null;
    try {
      const res = await fetch(path, { method, headers: { Authorization: `Bearer ${token}` } });
      if (res.status === 401) {
        localStorage.removeItem('ADMIN_TOKEN');
        error = 'Token inválido; vuelve a intentarlo';
        return null;
      }
      if (!res.ok) {
        error = `HTTP ${res.status}`;
        return null;
      }
      return (await res.json()) as Record<string, unknown>;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      return null;
    } finally {
      busy = false;
    }
  }

  async function run(path: string, msg: string) {
    if (await admin(path)) notice = msg;
  }

  async function openApproval() {
    const r = await admin('/api/admin/proposals', 'GET');
    const list = (r?.proposals ?? []) as { approve_url: string }[];
    if (list[0]) window.open(list[0].approve_url, '_blank');
    else if (r) notice = 'No hay propuestas pendientes';
  }

  async function falseAlarm(id: number) {
    if (await admin(`/api/admin/alerts/${id}/false`)) notice = `Alerta ${id} marcada como falsa alarma`;
  }
</script>

<svelte:head><title>Ruido y vecinos · Panel de obra</title></svelte:head>

{#snippet chip(label: string, tone: string)}
  <span class={['font-display inline-block rounded-sm px-2 py-0.5 text-sm font-semibold whitespace-nowrap', tone]}>{label}</span>
{/snippet}

<main class="mx-auto flex max-w-7xl flex-col gap-5 p-5">
  <header class="flex flex-wrap items-end justify-between gap-4">
    <div>
      <p class="font-display text-muted-foreground text-base font-semibold">Ruido y vecinos · Edificio Mirador Los Aromos, Ñuñoa</p>
      <h1 class="font-display text-4xl leading-tight font-bold">
        {data ? data.today_label : 'Cargando…'}
        {#if data}
          <span class="text-muted-foreground text-2xl font-semibold">· {data.config.en_horario ? 'en horario de faena' : 'fuera de horario'}</span>
        {/if}
      </h1>
      {#if data}<p class="text-muted-foreground text-sm">Horario: {data.config.horario}. Límite {data.config.threshold_db} dB(A), fuera de horario {data.config.offhours_db}.</p>{/if}
    </div>
    <div class="flex flex-wrap gap-2">
      <Button variant="outline" disabled={busy} onclick={() => run('/api/reset', 'Demo reiniciada')}>Reiniciar</Button>
      <Button variant="outline" disabled={busy} onclick={() => run('/api/admin/run/weekly', 'Agente revisando avisos de la semana')}>Revisión semanal</Button>
      <Button variant="outline" disabled={busy} onclick={() => run('/api/admin/run/daily', 'Agente enviando medidas del día')}>Plan del día</Button>
      <Button variant="outline" disabled={busy} onclick={() => run('/api/admin/day/advance', 'Avanzó un día hábil')}>Avanzar día</Button>
      {#if data?.pending_proposals.length}
        <Button disabled={busy} class="bg-graphite text-white" onclick={openApproval}>Aprobar ({data.pending_proposals.length})</Button>
      {/if}
    </div>
  </header>

  {#if error}<p class="text-risk font-semibold" role="alert">{error}</p>{/if}
  {#if notice}<p class="text-muted-foreground" role="status">{notice}</p>{/if}

  {#if data}
    <div class="grid gap-5 lg:grid-cols-12">
      <!-- Medidor en vivo -->
      <section class={['flex flex-col overflow-hidden rounded-md lg:col-span-4', over ? 'bg-risk text-white' : 'bg-card']} aria-labelledby="live-h">
        {#if over}<div class="caution h-3" aria-hidden="true"></div>{/if}
        <div class="flex flex-1 flex-col gap-1 p-5">
          <h2 id="live-h" class="font-display text-lg font-semibold">Sensor cierro norte</h2>
          {#if live}
            <p class="font-display text-8xl leading-none font-bold">{live.leq_1min ?? live.leq_10s}<span class="text-3xl"> dB(A)</span></p>
            <p class={['text-base', over ? '' : 'text-muted-foreground']}>Leq 1 min · último dato {live.hora} · límite {limit} dB</p>
          {:else}
            <p class="font-display text-muted-foreground text-5xl font-bold">Sin datos</p>
            <p class="text-muted-foreground text-base">{data.live ? `Último dato a las ${data.live.hora}` : 'El sensor no ha enviado mediciones'}</p>
          {/if}
          <p class={['mt-auto pt-3 text-xs', over ? '' : 'text-muted-foreground']}>Medición indicativa y preventiva, no oficial.</p>
        </div>
      </section>

      <!-- Última hora -->
      <section class="bg-card flex flex-col gap-2 rounded-md p-5 lg:col-span-8" aria-labelledby="chart-h">
        <div class="flex items-baseline justify-between">
          <h2 id="chart-h" class="font-display text-lg font-semibold">Última hora</h2>
          <ul class="text-muted-foreground flex gap-4 text-sm">
            <li class="flex items-center gap-1.5"><span class="bg-graphite h-0.5 w-4"></span>Leq 1 min</li>
            <li class="flex items-center gap-1.5"><span class="border-risk w-4 border-t-2 border-dashed"></span>Límite</li>
          </ul>
        </div>
        {#if chart}
          <svg viewBox="0 0 {W} {H}" class="h-48 w-full" preserveAspectRatio="none" role="img" aria-label="Nivel de ruido por minuto en la última hora, con la línea del límite">
            {#each [50, 60, 70, 80, 90] as g (g)}
              <line x1="0" x2={W} y1={y(g)} y2={y(g)} class="stroke-border" stroke-width="1" vector-effect="non-scaling-stroke" />
            {/each}
            <polyline points={chart.limit} fill="none" class="stroke-risk" stroke-width="2" stroke-dasharray="6 4" vector-effect="non-scaling-stroke" />
            <polyline points={chart.line} fill="none" class="stroke-graphite" stroke-width="2.5" vector-effect="non-scaling-stroke" />
            {#each chart.dots as d (d.key)}
              <circle cx={d.cx} cy={d.cy} r="3" class="fill-risk" />
            {/each}
          </svg>
          <div class="text-muted-foreground flex justify-between text-sm"><span>{chart.from}</span><span>40–100 dB</span><span>{chart.to}</span></div>
        {:else}
          <p class="text-muted-foreground">Sin mediciones en la última hora.</p>
        {/if}
      </section>

      <!-- Faena activa y alerta -->
      <section class="bg-card flex flex-col gap-3 rounded-md p-5 lg:col-span-4" aria-labelledby="act-h">
        <h2 id="act-h" class="font-display text-lg font-semibold">Faena ruidosa hoy</h2>
        {#if data.active}
          <p class="font-display text-2xl leading-tight font-semibold">{data.active.nombre}</p>
          <p class="text-muted-foreground">Esperado ~{data.active.db_esperado} dB · {data.active.capataz ?? 'sin capataz asignado'}</p>
        {:else}
          <p class="text-muted-foreground">Ninguna faena ruidosa en curso.</p>
        {/if}
        {#if openAlert}
          <div class="border-risk border-l-4 pl-3">
            <p class="text-risk font-display text-xl font-semibold">Alerta abierta desde las {openAlert.desde}</p>
            <p>Máx {openAlert.leq_max} dB · {openAlert.capataz ?? 'sin capataz'}{openAlert.escalado ? ' · escalada al jefe de obra' : ''}</p>
            <Button variant="outline" size="sm" class="mt-2" disabled={busy} onclick={() => falseAlarm(openAlert.id)}>Falsa alarma</Button>
          </div>
        {/if}
      </section>

      <!-- Avisos a vecinos -->
      <section class="bg-card flex flex-col gap-3 rounded-md p-5 lg:col-span-8" aria-labelledby="not-h">
        <h2 id="not-h" class="font-display text-lg font-semibold">Avisos a vecinos (plazo: 10 días hábiles antes)</h2>
        {#if data.notices.length}
          <table class="w-full text-left text-base">
            <thead class="text-muted-foreground text-sm">
              <tr><th class="pb-1 font-normal">Faena</th><th class="pb-1 font-normal">Parte</th><th class="pb-1 font-normal">Avisar a más tardar</th><th class="pb-1 font-normal">Estado</th></tr>
            </thead>
            <tbody>
              {#each data.notices as n (n.id)}
                <tr class="border-t">
                  <td class="py-1.5 pr-3">{n.faena}</td>
                  <td class="font-display py-1.5 pr-3 whitespace-nowrap">{n.inicio}</td>
                  <td class={['font-display py-1.5 pr-3 font-semibold whitespace-nowrap', (n.vence_hoy || n.vencido) && 'text-risk']}>
                    {n.limite}{n.vence_hoy ? ' · HOY' : n.vencido ? ' · vencido' : n.estado !== 'enviado' ? ` · ${n.dias_habiles} dh` : ''}
                  </td>
                  <td class="py-1.5">
                    {@render chip(ESTADO_AVISO[n.estado] ?? n.estado, n.estado === 'enviado' ? 'bg-safe text-white' : n.estado === 'propuesto' ? 'bg-warn text-graphite' : n.vence_hoy || n.vencido ? 'bg-risk text-white' : 'bg-muted')}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        {:else}
          <p class="text-muted-foreground">No hay faenas ruidosas por avisar.</p>
        {/if}
      </section>

      <!-- Mapa -->
      <section class="bg-card flex flex-col gap-2 rounded-md p-5 lg:col-span-5" aria-labelledby="map-h">
        <h2 id="map-h" class="font-display text-lg font-semibold">Obra, sensor y vecinos</h2>
        <NoiseMap site={data.map.site} sensors={data.map.sensors} receptors={data.map.receptors} {over} />
      </section>

      <!-- Alertas y reclamos -->
      <section class="bg-card flex flex-col gap-3 rounded-md p-5 lg:col-span-3" aria-labelledby="hist-h">
        <h2 id="hist-h" class="font-display text-lg font-semibold">Alertas (24 h)</h2>
        {#if data.alerts.length}
          <ul class="flex flex-col gap-2 text-base">
            {#each data.alerts as a (a.id)}
              <li class="flex flex-col">
                <span class="font-display font-semibold">{a.desde}–{a.hasta ?? 'ahora'} · {a.leq_max} dB</span>
                <span class="text-muted-foreground text-sm">{a.capataz ?? 'sin capataz'}{a.escalado ? ' · escalada' : ''}{a.estado === 'falsa_alarma' ? ' · falsa alarma' : ''}</span>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="text-muted-foreground">Sin alertas.</p>
        {/if}
        <h2 class="font-display mt-2 text-lg font-semibold">Reclamos</h2>
        {#if data.complaints.length}
          <ul class="flex flex-col gap-2 text-base">
            {#each data.complaints as c (c.id)}
              <li class="flex flex-col">
                <span class="font-semibold">{c.receptor} · {c.hora}</span>
                {#if c.texto}<span class="text-muted-foreground text-sm">«{c.texto}»</span>{/if}
                <span>{@render chip(ESTADO_RECLAMO[c.estado] ?? c.estado, c.estado === 'respondido' ? 'bg-safe text-white' : c.estado === 'propuesto' ? 'bg-warn text-graphite' : 'bg-risk text-white')}</span>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="text-muted-foreground">Sin reclamos.</p>
        {/if}
      </section>

      <!-- Bitácora -->
      <section class="bg-card flex flex-col gap-2 rounded-md p-5 lg:col-span-4" aria-labelledby="log-h">
        <h2 id="log-h" class="font-display text-lg font-semibold">Bitácora del agente</h2>
        <ol class="flex max-h-96 flex-col gap-2 overflow-y-auto text-base">
          {#each feed as f (f.id)}
            <li class="grid grid-cols-[3.5rem_1fr] gap-2">
              <span class="font-display text-muted-foreground">{f.hora}</span>
              <span><span class="text-muted-foreground text-sm">{f.actor}:</span> {f.text}</span>
            </li>
          {:else}
            <li class="text-muted-foreground">Sin actividad.</li>
          {/each}
        </ol>
      </section>
    </div>
  {/if}
</main>
