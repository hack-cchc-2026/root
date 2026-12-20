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

  onMount(() => poll(load, 5000));

  async function mark(t: Task, estado: Estado) {
    await adminPost(`/api/admin/tasks/${t.id}`, { estado, nota: notes[t.id]?.trim() || null }).catch((e) => (error = String(e)));
    await load();
  }

  const resumen = $derived(
    data ? { total: data.tasks.length, cumplidas: data.tasks.filter((t) => t.estado === 'cumplida').length, no: data.tasks.filter((t) => t.estado === 'no_cumplida').length } : null,
  );
  const firstLine = (t: string) => t.split('\n')[0];
</script>

<svelte:head><title>Tareas del día · Ruido y vecinos</title></svelte:head>

{#if error}<p class="text-risk text-sm font-semibold" role="alert">{error}</p>{/if}

{#if !data || !resumen}
  <Skeleton class="h-64 rounded-xl" />
{:else}
  <p class="text-muted-foreground text-sm">
    Obra al <strong class="text-foreground">{data.fecha_label}</strong> · lo que los agentes le pidieron hoy a los capataces por WhatsApp. Márcalo al recorrer la obra; entra en el reporte del día al jefe de terreno.
  </p>

  <div class="grid gap-4 sm:grid-cols-3">
    <Card.Root><Card.Header><Card.Description>Tareas de hoy</Card.Description><Card.Title class="font-display text-4xl font-bold tabular-nums">{resumen.total}</Card.Title></Card.Header></Card.Root>
    <Card.Root><Card.Header><Card.Description>Cumplidas</Card.Description><Card.Title class="font-display text-safe text-4xl font-bold tabular-nums">{resumen.cumplidas}</Card.Title></Card.Header></Card.Root>
    <Card.Root><Card.Header><Card.Description>No cumplidas</Card.Description><Card.Title class="font-display text-risk text-4xl font-bold tabular-nums">{resumen.no}</Card.Title></Card.Header></Card.Root>
  </div>

  <Card.Root>
    <Card.Content class="flex flex-col divide-y">
      {#each data.tasks as t (t.id)}
        <article class="flex flex-col gap-2 py-4 first:pt-0 last:pb-0">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-muted-foreground text-sm tabular-nums">{t.hora}</span>
            <strong>{t.responsable}</strong>
            <Badge variant="outline" class="capitalize">Agente de {t.agente}</Badge>
            <Badge variant="outline" class={['ml-auto', ESTADO[t.estado].cls]}>{ESTADO[t.estado].label}</Badge>
          </div>
          <details>
            <summary class="cursor-pointer font-medium">{firstLine(t.texto)}</summary>
            <p class="text-muted-foreground mt-1 text-sm whitespace-pre-line">{t.texto}</p>
          </details>
          <div class="flex flex-wrap items-center gap-2">
            <Input class="max-w-md flex-1" placeholder="Nota (opcional): qué se vio en terreno" maxlength={300} bind:value={notes[t.id]} aria-label="Nota de la tarea" />
            <Button size="sm" class="bg-safe hover:bg-safe/90 text-white" onclick={() => mark(t, 'cumplida')}><CheckIcon />Cumplida</Button>
            <Button size="sm" variant="outline" class="text-risk" onclick={() => mark(t, 'no_cumplida')}><XIcon />No cumplida</Button>
          </div>
        </article>
      {:else}
        <p class="text-muted-foreground py-10 text-center">Hoy los agentes todavía no le han pedido nada a los capataces.</p>
      {/each}
    </Card.Content>
  </Card.Root>
{/if}
