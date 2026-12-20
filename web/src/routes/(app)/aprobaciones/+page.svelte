<script lang="ts">
  import { onMount } from 'svelte';
  import * as Card from '#lib/components/ui/card/index.js';
  import { Badge } from '#lib/components/ui/badge/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Skeleton } from '#lib/components/ui/skeleton/index.js';
  import ProposalView, { type Proposal } from '#lib/components/proposal-view.svelte';
  import { adminJson, adminPost, KIND, poll } from '#lib/admin.ts';

  const AFTER: Record<string, string> = {
    neighbor_notice: 'Aprobado: el agente envía el aviso a los vecinos y al municipio.',
    complaint_reply: 'Aprobada: el agente envía la respuesta al vecino.',
    reclassify: 'Aprobado: la faena queda con el nivel nuevo.',
  };

  let proposals = $state<Proposal[] | null>(null);
  let comments = $state<Record<number, string>>({});
  let busy = $state<number | null>(null);
  let error = $state<string | null>(null);
  let done = $state<string | null>(null);

  async function load() {
    try {
      proposals = (await adminJson<{ proposals: Proposal[] }>('/api/admin/proposals'))?.proposals ?? proposals;
      error = null;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  onMount(() => poll(load, 5000));

  async function decide(p: Proposal, decision: 'approve' | 'reject') {
    busy = p.id;
    error = null;
    try {
      await adminPost(`/api/admin/proposals/${p.id}`, { decision, comment: comments[p.id]?.trim() || null });
      done = decision === 'approve' ? AFTER[p.kind] : 'Rechazada: no se envía nada.';
      await load();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = null;
    }
  }
</script>

<svelte:head><title>Aprobaciones · Ruido y vecinos</title></svelte:head>

<p class="text-muted-foreground text-sm">Lo que los agentes proponen y no sale de la obra hasta que lo apruebes: avisos a vecinos y municipio, respuestas a reclamos y cambios de nivel de ruido.</p>
{#if error}<p class="text-risk text-sm font-semibold" role="alert">{error}</p>{/if}
{#if done}<p class="bg-safe rounded-md px-3 py-2 text-sm font-semibold text-white" role="status">{done}</p>{/if}

{#if !proposals}
  <Skeleton class="h-64 rounded-xl" />
{:else}
  {#each proposals as p (p.id)}
    <Card.Root class="border-warn border-2">
      <Card.Header>
        <Card.Title class="font-display text-xl">{KIND[p.kind] ?? p.kind}</Card.Title>
        <Card.Action><Badge class="bg-warn text-graphite">Por aprobar</Badge></Card.Action>
      </Card.Header>
      <Card.Content class="flex flex-col gap-4">
        <ProposalView {p} />
        <label class="flex flex-col gap-1 text-sm font-medium">
          Comentario (opcional)
          <textarea bind:value={comments[p.id]} maxlength="500" rows="2" class="bg-background rounded-md border p-2 text-base font-normal"></textarea>
        </label>
      </Card.Content>
      <Card.Footer class="flex flex-wrap gap-3">
        <Button class="bg-safe hover:bg-safe/90 text-white" disabled={busy === p.id} onclick={() => decide(p, 'approve')}>Aprobar</Button>
        <Button variant="outline" disabled={busy === p.id} onclick={() => decide(p, 'reject')}>Rechazar</Button>
      </Card.Footer>
    </Card.Root>
  {:else}
    <Card.Root>
      <Card.Content class="text-muted-foreground py-10 text-center">No hay nada por aprobar.</Card.Content>
    </Card.Root>
  {/each}
{/if}
