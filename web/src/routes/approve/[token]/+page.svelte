<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import { Badge } from '#lib/components/ui/badge/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import * as Card from '#lib/components/ui/card/index.js';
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

  const STATUS = {
    pending: { label: 'Pendiente', variant: 'secondary' },
    approved: { label: 'Aprobada', variant: 'default' },
    rejected: { label: 'Rechazada', variant: 'destructive' },
  } as const;
</script>

<svelte:head><title>Aprobar propuesta · ObraPulse</title></svelte:head>

<main class="mx-auto flex min-h-svh max-w-md flex-col gap-4 p-4">
  <p class="text-sm text-muted-foreground">ObraPulse</p>

  {#if proposal}
    {@const p = proposal}
    <Card.Root>
      <Card.Header>
        <div class="flex items-center justify-between gap-2">
          <Card.Title class="text-lg">{p.order_id} · {p.material}</Card.Title>
          <Badge variant={STATUS[p.status].variant}>{STATUS[p.status].label}</Badge>
        </div>
        <Card.Description>{p.quantity} {p.unit} · {p.supplier}</Card.Description>
      </Card.Header>
      <Card.Content class="flex flex-col gap-4">
        {#if p.eta_ts != null && p.old_start != null && p.old_end != null}
          <p>
            Llega a las <strong>{hhmm(p.eta_ts)}</strong>; su ventana es {hhmm(p.old_start)}–{hhmm(p.old_end)}
            {#if p.delay_min}<span class="font-semibold text-destructive">({p.delay_min} min tarde)</span>{/if}
          </p>
        {/if}

        <div>
          <h2 class="mb-1 font-semibold">Propuesta</h2>
          <ul class="list-disc space-y-1 pl-5">
            {#if p.new_start != null && p.new_end != null}
              <li>Mover la descarga a <strong>{hhmm(p.new_start)}–{hhmm(p.new_end)}</strong></li>
            {/if}
            {#each p.crew_changes as c (c.crew_id)}
              <li>{c.crew} ({c.foreman}) pasa a: {c.activity}</li>
            {/each}
          </ul>
        </div>

        <p class="text-sm text-muted-foreground">{p.summary}</p>

        {#if p.status === 'pending'}
          <label class="flex flex-col gap-1 text-sm">
            Comentario (opcional)
            <textarea
              bind:value={comment}
              maxlength="500"
              rows="2"
              class="rounded-md border bg-background p-2 text-base"
            ></textarea>
          </label>
          <div class="grid grid-cols-2 gap-3">
            <Button size="lg" variant="outline" disabled={busy} onclick={() => decide('reject')}>Rechazar</Button>
            <Button size="lg" disabled={busy} onclick={() => decide('approve')}>Aprobar</Button>
          </div>
          <p class="text-xs text-muted-foreground">Nada se avisa al proveedor ni al capataz hasta que apruebes.</p>
        {:else}
          <p class="text-sm">
            {p.status === 'approved'
              ? 'Aprobada: el agente avisará al proveedor y al capataz.'
              : 'Rechazada: no se avisa a nadie y se ajusta el margen de alerta del proveedor.'}
            {#if p.decided_at}<span class="text-muted-foreground"> ({hhmm(p.decided_at)})</span>{/if}
          </p>
          {#if p.comment}<p class="text-sm text-muted-foreground">“{p.comment}”</p>{/if}
        {/if}
      </Card.Content>
    </Card.Root>
  {:else if !error}
    <p class="text-muted-foreground">Cargando…</p>
  {/if}

  {#if error}
    <p class="text-sm text-destructive" role="alert">{error}</p>
  {/if}
</main>
