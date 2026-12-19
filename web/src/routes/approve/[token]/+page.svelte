<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import { Button } from '#lib/components/ui/button/index.js';

  type Proposal = Extract<InferResponseType<(typeof api.api.proposals)[':token']['$get']>, { ok: true }>['proposal'];

  const token = page.params.token ?? '';
  let proposal = $state<Proposal | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);
  let comment = $state('');

  const hhmm = (ts: number) => new Date(ts * 1000).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' });
  const TITLE = { neighbor_notice: 'Aviso a vecinos', complaint_reply: 'Respuesta a un reclamo', reclassify: 'Cambio de nivel de ruido' } as const;
  const AFTER = {
    neighbor_notice: 'El agente envía ahora el aviso a los vecinos y al municipio.',
    complaint_reply: 'El agente envía ahora la respuesta al vecino.',
    reclassify: 'La faena queda con el nivel nuevo.',
  } as const;

  async function load() {
    const res = await api.api.proposals[':token'].$get({ param: { token } });
    const body = await res.json();
    if (body.ok) proposal = body.proposal;
    else error = res.status === 404 ? 'Este enlace no corresponde a ninguna propuesta.' : body.error;
  }

  async function decide(decision: 'approve' | 'reject') {
    busy = true;
    error = null;
    try {
      // Plain fetch: the route validates the body by hand (parseDecision), so the RPC client has no typed json input.
      const res = await fetch(`/api/proposals/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision, comment: comment.trim() || null }),
      });
      if (!res.ok && res.status !== 409) error = `No se pudo registrar (HTTP ${res.status}).`;
      await load(); // 409 = someone already decided: show the stored decision
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    load().catch((e) => (error = e instanceof Error ? e.message : String(e)));
  });
</script>

<svelte:head><title>Aprobar · Ruido y vecinos</title></svelte:head>

<main class="mx-auto flex min-h-svh max-w-md flex-col text-lg">
  {#if proposal}
    {@const p = proposal}
    {#if p.status === 'pending'}
      <div class="caution h-3" aria-hidden="true"></div>
    {:else}
      <div class={['h-3', p.status === 'approved' ? 'bg-safe' : 'bg-graphite']} aria-hidden="true"></div>
    {/if}
    <div class="flex flex-col gap-5 p-5">
      <p class="font-display text-muted-foreground text-base font-semibold">Propuesta del agente de ruido</p>
      <h1 class="font-display text-4xl leading-tight font-bold">{TITLE[p.kind]}</h1>

      {#if 'fecha_limite' in p.plan}
        <dl class="bg-card grid grid-cols-2 gap-4 rounded-md p-4">
          <div class="col-span-2">
            <dt class="text-muted-foreground text-sm">Faena</dt>
            <dd class="font-semibold">{p.plan.faena}</dd>
          </div>
          <div>
            <dt class="text-muted-foreground text-sm">Parte</dt>
            <dd class="font-display text-3xl leading-none font-semibold">{p.labels.inicio}</dd>
          </div>
          <div>
            <dt class="text-muted-foreground text-sm">Plazo de aviso</dt>
            <dd class="font-display text-risk text-3xl leading-none font-semibold">{p.labels.fecha_limite}</dd>
          </div>
        </dl>
        <section aria-labelledby="txt-h">
          <h2 id="txt-h" class="font-display mb-2 text-2xl font-semibold">Texto que recibirán</h2>
          <p class="border-graphite border-l-4 pl-3 whitespace-pre-line">{p.plan.texto}</p>
        </section>
      {:else if 'complaint_id' in p.plan}
        <p class="text-muted-foreground">{p.plan.receptor}, reclamo de las {p.plan.hora}</p>
        {#if p.expediente}
          {@const x = p.expediente}
          <section aria-labelledby="exp-h" class="bg-card flex flex-col gap-2 rounded-md p-4 text-base">
            <h2 id="exp-h" class="font-display text-2xl font-semibold">Expediente</h2>
            {#if x.reclamo.texto}<p>«{x.reclamo.texto}»</p>{/if}
            <p>
              <strong>Medición {x.medicion.ventana}:</strong>
              {#if x.medicion.sin_datos}sin datos del sensor.{:else}máx {x.medicion.leq_max_db} dB, promedio {x.medicion.leq_promedio_db} dB, {x.medicion.minutos_sobre_limite} min sobre {x.medicion.limite_db} dB.{/if}
            </p>
            <p><strong>Faena activa:</strong> {x.faena ? `${x.faena.nombre} (${x.faena.nivel ?? 's/n'})` : 'ninguna ruidosa'}</p>
            <p>
              <strong>Aviso previo:</strong>
              {#if x.aviso_previo}{x.aviso_previo.enviado ? `enviado ${x.aviso_previo.enviado}` : 'no enviado'}{x.aviso_previo.a_tiempo === false ? ', fuera de plazo' : ''}{:else}no correspondía{/if}
            </p>
            {#each x.medidas_registradas as m, i (i)}
              <p><strong>{m.hora}, a {m.a}:</strong> {m.mensaje}</p>
            {/each}
            <p class="text-muted-foreground text-sm">Medición referencial del sensor de la obra, no es una medición oficial.</p>
          </section>
        {/if}
        <section aria-labelledby="txt-h">
          <h2 id="txt-h" class="font-display mb-2 text-2xl font-semibold">Respuesta propuesta</h2>
          <p class="border-graphite border-l-4 pl-3 whitespace-pre-line">{p.plan.texto}</p>
        </section>
      {:else}
        <p><strong>{p.plan.faena}</strong>: de {p.plan.nivel_actual ?? 'sin nivel'} a {p.plan.nivel} ({p.plan.db_esperado} dB esperados).</p>
        <p class="text-muted-foreground">{p.plan.motivo}</p>
      {/if}

      {#if p.status === 'pending'}
        <label class="flex flex-col gap-1 text-base">
          Comentario (opcional)
          <textarea bind:value={comment} maxlength="500" rows="2" class="bg-background rounded-md border p-3 text-lg"></textarea>
        </label>
        <div class="flex flex-col gap-3">
          <Button size="lg" class="bg-safe hover:bg-safe/90 h-14 text-xl text-white" disabled={busy} onclick={() => decide('approve')}>Aprobar</Button>
          <Button size="lg" variant="outline" class="h-14 text-xl" disabled={busy} onclick={() => decide('reject')}>Rechazar</Button>
        </div>
        <p class="text-muted-foreground text-base">No sale nada a vecinos ni al municipio hasta que apruebes.</p>
      {:else}
        <div class={['rounded-md p-4', p.status === 'approved' ? 'bg-safe text-white' : 'bg-graphite text-white']} role="status">
          <p class="font-display text-2xl font-semibold">
            {p.status === 'approved' ? 'Aprobada' : 'Rechazada'}{#if p.decided_at} a las {hhmm(p.decided_at)}{/if}
          </p>
          <p class="text-base">{p.status === 'approved' ? AFTER[p.kind] : 'No se envía nada.'}</p>
        </div>
        {#if p.comment}<p class="text-muted-foreground text-base">«{p.comment}»</p>{/if}
      {/if}
    </div>
  {:else if !error}
    <p class="text-muted-foreground p-5">Cargando…</p>
  {/if}

  {#if error}
    <p class="text-risk p-5 text-base font-semibold" role="alert">{error}</p>
  {/if}
</main>
