<script lang="ts">
  import { onMount } from 'svelte';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import * as Card from '#lib/components/ui/card/index.js';
  import * as Table from '#lib/components/ui/table/index.js';
  import * as Collapsible from '#lib/components/ui/collapsible/index.js';
  import { Badge } from '#lib/components/ui/badge/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Skeleton } from '#lib/components/ui/skeleton/index.js';
  import { adminJson, adminPost, poll } from '#lib/admin.ts';
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';

  type History = Extract<InferResponseType<typeof api.api.admin.history.$get>, { ok: true }>;

  let data = $state<History | null>(null);
  let error = $state<string | null>(null);

  async function load() {
    try {
      data = await adminJson<History>('/api/admin/history');
      error = null;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }
  onMount(() => poll(load, 5000));

  async function falseAlarm(id: number) {
    try {
      await adminPost(`/api/admin/alerts/${id}/false`);
      await load();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  const ALERTA: Record<string, string> = { abierta: 'Abierta', cerrada: 'Cerrada', falsa_alarma: 'Falsa alarma' };
  const RECLAMO: Record<string, string> = { nuevo: 'Nuevo', propuesto: 'Respuesta por aprobar', respondido: 'Respondido' };
</script>

<svelte:head><title>Alertas y reclamos · Ruido y vecinos</title></svelte:head>

{#if error}<p class="text-risk text-sm font-semibold" role="alert">{error}</p>{/if}

<Card.Root>
  <Card.Header>
    <Card.Title class="font-display text-lg">Alertas de ruido</Card.Title>
    <Card.Description>Abiertas por el código al pasar el límite; el agente avisa al capataz y escala al jefe de obra a los 15 min.</Card.Description>
  </Card.Header>
  <Card.Content>
    {#if !data}
      <Skeleton class="h-48" />
    {:else}
      <div class="overflow-hidden rounded-lg border">
        <Table.Root>
          <Table.Header class="bg-muted">
            <Table.Row>
              <Table.Head>Fecha</Table.Head>
              <Table.Head>Horario</Table.Head>
              <Table.Head>Máx</Table.Head>
              <Table.Head>Faena</Table.Head>
              <Table.Head>Capataz</Table.Head>
              <Table.Head>Estado</Table.Head>
              <Table.Head class="w-28"></Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {#each data.alerts as a (a.id)}
              <Table.Row>
                <Table.Cell class="tabular-nums">{a.fecha}</Table.Cell>
                <Table.Cell class="tabular-nums whitespace-nowrap">
                  {a.desde}–{a.hasta ?? 'ahora'}{#if a.minutos != null}<span class="text-muted-foreground"> · {a.minutos} min</span>{/if}
                  {#if a.fuera_horario}<Badge variant="outline" class="ml-1">Fuera de horario</Badge>{/if}
                </Table.Cell>
                <Table.Cell class="font-display font-semibold tabular-nums">{a.leq_max} dB</Table.Cell>
                <Table.Cell class="max-w-64 truncate">{a.faena ?? '—'}</Table.Cell>
                <Table.Cell>{a.capataz ?? '—'}{#if a.escalado}<Badge variant="outline" class="ml-1">Escalada</Badge>{/if}</Table.Cell>
                <Table.Cell>
                  <Badge variant="outline" class={a.estado === 'abierta' ? 'bg-risk border-transparent text-white' : a.estado === 'cerrada' ? 'bg-safe border-transparent text-white' : ''}>{ALERTA[a.estado] ?? a.estado}</Badge>
                </Table.Cell>
                <Table.Cell>
                  {#if a.estado !== 'falsa_alarma'}<Button variant="ghost" size="sm" onclick={() => falseAlarm(a.id)}>Falsa alarma</Button>{/if}
                </Table.Cell>
              </Table.Row>
            {:else}
              <Table.Row><Table.Cell colspan={7} class="text-muted-foreground py-8 text-center">Sin alertas.</Table.Cell></Table.Row>
            {/each}
          </Table.Body>
        </Table.Root>
      </div>
    {/if}
  </Card.Content>
</Card.Root>

<Card.Root>
  <Card.Header>
    <Card.Title class="font-display text-lg">Reclamos de vecinos</Card.Title>
    <Card.Description>El agente arma el expediente (medición, faena, aviso previo y medidas) y propone la respuesta; el jefe de obra la aprueba.</Card.Description>
  </Card.Header>
  <Card.Content class="flex flex-col gap-3">
    {#if !data}
      <Skeleton class="h-32" />
    {:else}
      {#each data.complaints as c (c.id)}
        <Collapsible.Root class="rounded-lg border">
          <div class="flex flex-wrap items-start gap-3 p-4">
            <div class="min-w-0 flex-1">
              <p class="font-medium">{c.receptor} <Badge variant="outline" class="ml-1 capitalize">{c.categoria}</Badge></p>
              <p class="text-muted-foreground text-sm">{c.fecha} · {c.hora}{c.texto ? ` · «${c.texto}»` : ''}</p>
            </div>
            <Badge variant="outline" class={c.estado === 'respondido' ? 'bg-safe border-transparent text-white' : c.estado === 'propuesto' ? 'bg-warn text-graphite border-transparent' : 'bg-risk border-transparent text-white'}>
              {RECLAMO[c.estado] ?? c.estado}
            </Badge>
            <Collapsible.Trigger>
              {#snippet child({ props })}
                <Button {...props} variant="ghost" size="sm" class="group">Expediente <ChevronDownIcon class="transition-transform group-data-[state=open]:rotate-180" /></Button>
              {/snippet}
            </Collapsible.Trigger>
          </div>
          <Collapsible.Content class="flex flex-col gap-2 border-t p-4 text-sm">
            {#if c.expediente}
              {@const x = c.expediente}
              <p>
                <strong>Medición {x.medicion.ventana}:</strong>
                {#if x.medicion.sin_datos}sin datos del sensor.{:else}máx {x.medicion.leq_max_db} dB, promedio {x.medicion.leq_promedio_db} dB, {x.medicion.minutos_sobre_limite} min sobre {x.medicion.limite_db} dB.{/if}
              </p>
              <p><strong>Faena activa:</strong> {x.faena ? `${x.faena.nombre} (${x.faena.nivel ?? 's/n'})` : 'ninguna ruidosa'}</p>
              <p>
                <strong>Aviso previo:</strong>
                {#if x.aviso_previo}{x.aviso_previo.enviado ? `enviado ${x.aviso_previo.enviado}` : 'no enviado'}{x.aviso_previo.a_tiempo === false ? ', fuera de plazo' : x.aviso_previo.a_tiempo ? ', a tiempo' : ''}{:else}no correspondía{/if}
              </p>
              {#each x.alertas as a, i (i)}
                <p><strong>Alerta {a.desde}–{a.hasta}:</strong> {a.leq_max} dB · {a.capataz ?? 'sin capataz'}{a.escalado ? ' · escalada' : ''}</p>
              {/each}
              {#each x.medidas_registradas as m, i (i)}
                <p><strong>{m.hora}, a {m.a}:</strong> {m.mensaje}</p>
              {/each}
            {:else}
              <p class="text-muted-foreground">El agente todavía no arma el expediente.</p>
            {/if}
            {#if c.respuesta}
              <div class="bg-muted mt-2 rounded-md p-3">
                <p class="font-medium">Respuesta {c.estado === 'respondido' ? 'enviada' : 'propuesta'}</p>
                <p class="whitespace-pre-line">{c.respuesta}</p>
              </div>
            {/if}
            <p class="text-muted-foreground text-xs">Medición referencial del sensor de la obra, no es una medición oficial.</p>
          </Collapsible.Content>
        </Collapsible.Root>
      {:else}
        <p class="text-muted-foreground">Sin reclamos.</p>
      {/each}
    {/if}
  </Card.Content>
</Card.Root>
