<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import { Button } from '#lib/components/ui/button/index.js';
  import { hhmm } from '../../../../../api/src/lib/time.ts';

  type Proposal = Extract<InferResponseType<(typeof api.api.proposals)[':token']['$get']>, { ok: true }>['proposal'];

  const token = page.params.token ?? '';
  let proposal = $state<Proposal | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);
  let comment = $state('');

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

<svelte:head><title>Aprobar propuesta · ObraPulse</title></svelte:head>

<main class="mx-auto flex min-h-svh max-w-md flex-col text-lg">
  {#if proposal}
    {@const p = proposal}
    {#if p.status === 'pending'}
      <div class="caution h-3" aria-hidden="true"></div>
    {:else}
      <div class={['h-3', p.status === 'approved' ? 'bg-safe' : 'bg-graphite']} aria-hidden="true"></div>
    {/if}
    <div class="flex flex-col gap-5 p-5">
      <p class="font-display text-muted-foreground text-base font-semibold">ObraPulse, propuesta del agente</p>

      <div>
        <h1 class="font-display text-4xl leading-tight font-bold">
          {#if p.new_start != null}¿Mover la descarga a las {hhmm(p.new_start)}?{:else}{p.material} para {p.order_id}{/if}
        </h1>
        <p class="text-muted-foreground mt-1">{p.order_id}, {p.quantity} {p.unit} de {p.material}. {p.supplier}</p>
      </div>

      {#if p.eta_ts != null && p.old_start != null && p.old_end != null}
        <dl class="bg-card grid grid-cols-2 gap-4 rounded-md p-4">
          <div>
            <dt class="text-muted-foreground text-sm">Llegada estimada</dt>
            <dd class="font-display text-4xl leading-none font-semibold">{hhmm(p.eta_ts)}</dd>
          </div>
          <div>
            <dt class="text-muted-foreground text-sm">Ventana comprometida</dt>
            <dd class="font-display text-4xl leading-none font-semibold">{hhmm(p.old_start)}</dd>
          </div>
          {#if p.delay_min}
            <p class="text-risk font-display col-span-2 text-2xl font-semibold">Llega {p.delay_min} min tarde</p>
          {/if}
        </dl>
      {/if}

      <section aria-labelledby="plan-h">
        <h2 id="plan-h" class="font-display mb-2 text-2xl font-semibold">El agente propone</h2>
        <ul class="flex flex-col gap-2">
          {#if p.new_start != null && p.new_end != null}
            <li class="border-graphite border-l-4 pl-3">Mover la descarga a <strong class="font-display">{hhmm(p.new_start)}–{hhmm(p.new_end)}</strong></li>
          {/if}
          {#each p.crew_changes as c (c.crew_id)}
            <li class="border-graphite border-l-4 pl-3">{c.crew} ({c.foreman}) pasa a {c.activity}</li>
          {/each}
        </ul>
        {#if p.summary}<p class="text-muted-foreground mt-3 text-base">{p.summary}</p>{/if}
      </section>

      {#if p.status === 'pending'}
        <label class="flex flex-col gap-1 text-base">
          Comentario (opcional)
          <textarea bind:value={comment} maxlength="500" rows="2" class="bg-background rounded-md border p-3 text-lg"></textarea>
        </label>
        <div class="flex flex-col gap-3">
          <Button size="lg" class="bg-safe hover:bg-safe/90 h-14 text-xl text-white" disabled={busy} onclick={() => decide('approve')}>Aprobar</Button>
          <Button size="lg" variant="outline" class="h-14 text-xl" disabled={busy} onclick={() => decide('reject')}>Rechazar</Button>
        </div>
        <p class="text-muted-foreground text-base">No se avisa al proveedor ni al capataz hasta que apruebes.</p>
      {:else}
        <div class={['rounded-md p-4', p.status === 'approved' ? 'bg-safe text-white' : 'bg-graphite text-white']} role="status">
          <p class="font-display text-2xl font-semibold">
            {p.status === 'approved' ? 'Aprobada' : 'Rechazada'}{#if p.decided_at} a las {hhmm(p.decided_at)}{/if}
          </p>
          <p class="text-base">
            {p.status === 'approved'
              ? 'El agente avisa ahora al proveedor y al capataz.'
              : 'No se avisa a nadie. Sube el margen de alerta de este proveedor.'}
          </p>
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
