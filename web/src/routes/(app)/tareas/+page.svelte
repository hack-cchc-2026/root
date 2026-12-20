<script lang="ts">
  import { onMount } from 'svelte';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import * as Card from '#lib/components/ui/card/index.js';
  import { Badge } from '#lib/components/ui/badge/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Skeleton } from '#lib/components/ui/skeleton/index.js';
  import { adminJson, adminPost, poll } from '#lib/admin.ts';
  import CheckIcon from '@lucide/svelte/icons/check';
  import XIcon from '@lucide/svelte/icons/x';
  import CalendarRangeIcon from '@lucide/svelte/icons/calendar-range';
  import BotIcon from '@lucide/svelte/icons/bot';

  type Data = Extract<InferResponseType<typeof api.api.admin.tasks.$get>, { ok: true }>;
  type Task = Data['tasks'][number];
  type Estado = Task['estado'];

  const ESTADO: Record<Estado, { label: string; cls: string }> = {
    pendiente: { label: 'Sin marcar', cls: 'border-border' },
    cumplida: { label: 'Cumplida', cls: 'bg-safe border-transparent text-white' },
    no_cumplida: { label: 'No cumplida', cls: 'bg-risk border-transparent text-white' },
  };

  let data = $state<Data | null>(null);
  let notes = $state<Record<number, string>>({});
  let error = $state<string | null>(null);

  async function load() {
    try {
      const r = await adminJson<Data>('/api/admin/tasks');
      if (!r) return;
      data = r;
      for (const t of r.tasks) notes[t.id] ??= t.nota ?? '';
      error = null;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  onMount(() => poll(load, 10000));

  async function mark(t: Task, estado: Estado) {
    await adminPost(`/api/admin/tasks/${t.id}`, { estado, nota: notes[t.id]?.trim() || null }).catch((e) => (error = String(e)));
    await load();
  }

  const resumen = $derived(
    data ? { total: data.tasks.length, cumplidas: data.tasks.filter((t) => t.estado === 'cumplida').length, no: data.tasks.filter((t) => t.estado === 'no_cumplida').length } : null,
  );
  const firstLine = (t: string) => t.split('\n')[0];
  const gantt = $derived(data?.tasks.filter((t) => t.agente === 'gantt') ?? []);
  const agentes = $derived(data?.tasks.filter((t) => t.agente !== 'gantt') ?? []);
</script>

<svelte:head><title>Tareas del día · SiteHush</title></svelte:head>

{#if error}<p class="text-risk text-sm font-semibold" role="alert">{error}</p>{/if}

{#if !data || !resumen}
  <Skeleton class="h-64 rounded-xl" />
{:else}
  <p class="text-muted-foreground text-sm">
    Obra al <strong class="text-foreground">{data.fecha_label}</strong> · lo que dice la carta Gantt para hoy y lo que los agentes les pidieron a los capataces. Márcalo al recorrer la obra; entra en el reporte del día al jefe de terreno.
  </p>

  <div class="grid gap-4 sm:grid-cols-3">
    <Card.Root><Card.Header><Card.Description>Tareas de hoy</Card.Description><Card.Title class="font-display text-4xl font-bold tabular-nums">{resumen.total}</Card.Title></Card.Header></Card.Root>
    <Card.Root><Card.Header><Card.Description>Cumplidas</Card.Description><Card.Title class="font-display text-safe text-4xl font-bold tabular-nums">{resumen.cumplidas}</Card.Title></Card.Header></Card.Root>
    <Card.Root><Card.Header><Card.Description>No cumplidas</Card.Description><Card.Title class="font-display text-risk text-4xl font-bold tabular-nums">{resumen.no}</Card.Title></Card.Header></Card.Root>
  </div>

  {#snippet taskList(tasks: Task[], empty: string)}
    <Card.Content class="flex flex-col divide-y">
      {#each tasks as t (t.id)}
        <article class="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
          <div class="flex flex-wrap items-center gap-2">
            {#if t.agente !== 'gantt'}<span class="text-muted-foreground text-sm tabular-nums">{t.hora}</span>{/if}
            <strong>{t.responsable}</strong>
            {#if t.agente !== 'gantt'}<Badge variant="outline" class="capitalize">Agente de {t.agente}</Badge>{/if}
            <Badge variant="outline" class={['ml-auto', ESTADO[t.estado].cls]}>{ESTADO[t.estado].label}</Badge>
          </div>
          {#if t.agente === 'gantt'}
            <p class="font-medium">{t.texto}</p>
          {:else}
            <details>
              <summary class="cursor-pointer font-medium">{firstLine(t.texto)}</summary>
              <p class="text-muted-foreground mt-1 text-sm whitespace-pre-line">{t.texto}</p>
            </details>
          {/if}
          <div class="flex flex-wrap items-center gap-2">
            <Input class="max-w-md flex-1" placeholder="Nota (opcional): qué se vio en terreno" maxlength={300} bind:value={notes[t.id]} aria-label="Nota de la tarea" />
            <Button size="sm" class="bg-safe hover:bg-safe/90 text-white" onclick={() => mark(t, 'cumplida')}><CheckIcon />Cumplida</Button>
            <Button size="sm" variant="outline" class="text-risk" onclick={() => mark(t, 'no_cumplida')}><XIcon />No cumplida</Button>
          </div>
        </article>
      {:else}
        <p class="text-muted-foreground py-6 text-center">{empty}</p>
      {/each}
    </Card.Content>
  {/snippet}

  <Card.Root>
    <Card.Header>
      <Card.Title class="font-display flex items-center gap-2 text-lg"><CalendarRangeIcon class="size-5" />Según la carta Gantt</Card.Title>
      <Card.Description>Para el jefe de obra: faenas en curso con el avance que deberían llevar, cierres, inicios de los próximos 10 días hábiles y avisos que vencen.</Card.Description>
    </Card.Header>
    {@render taskList(gantt, 'La Gantt no tiene faenas en curso ni inicios próximos para hoy.')}
  </Card.Root>

  <Card.Root>
    <Card.Header>
      <Card.Title class="font-display flex items-center gap-2 text-lg"><BotIcon class="size-5" />Instrucciones de los agentes</Card.Title>
      <Card.Description>Lo que los agentes les mandaron a los capataces por el celular.</Card.Description>
    </Card.Header>
    {@render taskList(agentes, 'Hoy los agentes todavía no le han pedido nada a los capataces.')}
  </Card.Root>
{/if}
