<script lang="ts">
  import { onMount } from 'svelte';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import * as Card from '#lib/components/ui/card/index.js';
  import * as Table from '#lib/components/ui/table/index.js';
  import * as Tabs from '#lib/components/ui/tabs/index.js';
  import { Badge } from '#lib/components/ui/badge/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Skeleton } from '#lib/components/ui/skeleton/index.js';
  import { adminJson, poll } from '#lib/admin.ts';
  import GanttImport from '#lib/components/gantt-import.svelte';
  import GanttChart from '#lib/components/gantt-chart.svelte';

  type Gantt = Extract<InferResponseType<typeof api.api.admin.gantt.$get>, { ok: true }>;
  type Act = Gantt['activities'][number];

  let data = $state<Gantt | null>(null);
  let error = $state<string | null>(null);
  let filter = $state<'ruidosas' | 'avisos' | 'todas'>('ruidosas');
  let q = $state('');
  let view = $state<'cronograma' | 'tabla'>('cronograma');

  async function load() {
    try {
      data = await adminJson<Gantt>('/api/admin/gantt');
      error = null;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  onMount(() => poll(load, 10_000));

  const fold = (t: string) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const rows = $derived.by(() => {
    const all = data?.activities ?? [];
    const needle = fold(q.trim());
    return all.filter(
      (a) =>
        (filter === 'todas' || (filter === 'avisos' ? !!a.aviso : !a.hito && a.nivel !== 'bajo')) &&
        (!needle || fold(`${a.edt} ${a.nombre} ${a.responsable}`).includes(needle)),
    );
  });
  const counts = $derived({
    ruidosas: data?.activities.filter((a) => !a.hito && a.nivel !== 'bajo').length ?? 0,
    avisos: data?.activities.filter((a) => a.aviso).length ?? 0,
    todas: data?.activities.length ?? 0,
  });

  const NIVEL: Record<string, string> = { alto: 'bg-risk text-white border-transparent', medio: 'bg-warn text-graphite border-transparent', bajo: '' };
  const ESTADO: Record<Act['estado'], string> = { terminada: 'Terminada', en_curso: 'En curso', por_venir: 'Por venir' };
  const AVISO: Record<string, string> = { pendiente: 'Pendiente', propuesto: 'Por aprobar', aprobado: 'Aprobado', enviado: 'Enviado' };
</script>

<svelte:head><title>Avisos y Gantt · SiteHush</title></svelte:head>

{#if error}<p class="text-risk text-sm font-semibold" role="alert">{error}</p>{/if}

<Card.Root class="min-w-0">
  <Card.Header>
    <Card.Title class="font-display text-lg">Carta Gantt de la obra</Card.Title>
    <Card.Description>
      Nivel de ruido por faena (clasificado en código) y estado del aviso a vecinos.{#if data} Obra al {data.today_label}.{/if}
    </Card.Description>
    <Card.Action><GanttImport inicio={data?.inicio_obra ?? ''} onimported={load} /></Card.Action>
  </Card.Header>
  <Card.Content class="flex flex-col gap-4">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <Tabs.Root bind:value={filter}>
        <Tabs.List>
          <Tabs.Trigger value="ruidosas">Ruidosas <Badge variant="secondary" class="ml-1">{counts.ruidosas}</Badge></Tabs.Trigger>
          <Tabs.Trigger value="avisos">Con aviso <Badge variant="secondary" class="ml-1">{counts.avisos}</Badge></Tabs.Trigger>
          <Tabs.Trigger value="todas">Todas <Badge variant="secondary" class="ml-1">{counts.todas}</Badge></Tabs.Trigger>
        </Tabs.List>
      </Tabs.Root>
      <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        <Tabs.Root bind:value={view}>
          <Tabs.List>
            <Tabs.Trigger value="cronograma">Cronograma</Tabs.Trigger>
            <Tabs.Trigger value="tabla">Tabla</Tabs.Trigger>
          </Tabs.List>
        </Tabs.Root>
        <Input placeholder="Buscar faena, EDT o responsable" class="w-full sm:w-64" bind:value={q} aria-label="Buscar" />
      </div>
    </div>

    {#if !data}
      <Skeleton class="h-96" />
    {:else if view === 'cronograma'}
      <GanttChart acts={rows} all={data.activities} today={data.today} />
      <p class="text-muted-foreground text-xs">Plazo de aviso y niveles son configuración: la norma está por verificar (ver docs/fuentes.md).</p>
    {:else}
      <div class="overflow-hidden rounded-lg border">
        <Table.Root>
          <Table.Header class="bg-muted">
            <Table.Row>
              <Table.Head class="w-16">EDT</Table.Head>
              <Table.Head>Faena</Table.Head>
              <Table.Head>Fechas</Table.Head>
              <Table.Head>Estado</Table.Head>
              <Table.Head>Ruido</Table.Head>
              <Table.Head>Responsable</Table.Head>
              <Table.Head>Aviso a vecinos</Table.Head>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {#each rows as a (a.id)}
              <Table.Row class={a.estado === 'terminada' ? 'text-muted-foreground' : ''}>
                <Table.Cell class="tabular-nums">{a.edt}</Table.Cell>
                <Table.Cell class="max-w-80 whitespace-normal">
                  <span class="font-medium">{a.nombre}</span>
                  {#if a.critica}<Badge variant="outline" class="ml-1">Crítica</Badge>{/if}
                  {#if a.hito}<Badge variant="outline" class="ml-1">Hito</Badge>{/if}
                </Table.Cell>
                <Table.Cell class="tabular-nums whitespace-nowrap">{a.hito ? a.inicio : `${a.inicio} → ${a.fin}`}</Table.Cell>
                <Table.Cell>
                  <Badge variant={a.estado === 'en_curso' ? 'default' : 'outline'} class={a.estado === 'en_curso' ? 'bg-info text-white' : ''}>{ESTADO[a.estado]}</Badge>
                </Table.Cell>
                <Table.Cell class="whitespace-nowrap">
                  {#if a.nivel && !a.hito}
                    <Badge variant="outline" class={NIVEL[a.nivel]}>{a.nivel}</Badge>
                    <span class="text-muted-foreground ml-1 text-xs tabular-nums">~{a.db_esperado} dB</span>
                  {:else}<span class="text-muted-foreground">—</span>{/if}
                </Table.Cell>
                <Table.Cell class="whitespace-nowrap">{a.responsable}</Table.Cell>
                <Table.Cell class="whitespace-nowrap">
                  {#if a.aviso}
                    {@const late = a.aviso.estado !== 'enviado' && a.aviso.dias_habiles <= 0}
                    <span class={['tabular-nums', late && 'text-risk font-semibold']}>{a.aviso.limite}</span>
                    <Badge
                      variant="outline"
                      class={['ml-1', a.aviso.estado === 'enviado' ? 'bg-safe border-transparent text-white' : a.aviso.estado === 'propuesto' ? 'bg-warn text-graphite border-transparent' : late ? 'bg-risk border-transparent text-white' : '']}
                    >{AVISO[a.aviso.estado] ?? a.aviso.estado}</Badge>
                  {:else}<span class="text-muted-foreground">—</span>{/if}
                </Table.Cell>
              </Table.Row>
            {:else}
              <Table.Row><Table.Cell colspan={7} class="text-muted-foreground py-8 text-center">Sin resultados.</Table.Cell></Table.Row>
            {/each}
          </Table.Body>
        </Table.Root>
      </div>
      <p class="text-muted-foreground text-xs">Plazo de aviso y niveles son configuración: la norma está por verificar (ver docs/fuentes.md).</p>
    {/if}
  </Card.Content>
</Card.Root>
