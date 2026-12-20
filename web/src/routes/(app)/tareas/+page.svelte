<script lang="ts">
  import { onMount } from 'svelte';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import * as Sheet from '#lib/components/ui/sheet/index.js';
  import { Badge } from '#lib/components/ui/badge/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Checkbox } from '#lib/components/ui/checkbox/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import { Skeleton } from '#lib/components/ui/skeleton/index.js';
  import { adminJson, adminPost, poll } from '#lib/admin.ts';
  import CalendarRangeIcon from '@lucide/svelte/icons/calendar-range';
  import BotIcon from '@lucide/svelte/icons/bot';
  import XIcon from '@lucide/svelte/icons/x';
  import StickyNoteIcon from '@lucide/svelte/icons/sticky-note';

  type Data = Extract<InferResponseType<typeof api.api.admin.tasks.$get>, { ok: true }>;
  type Task = Data['tasks'][number];
  type Estado = Task['estado'];

  const COLUMNS: { estado: Estado; label: string; dot: string; empty: string }[] = [
    { estado: 'pendiente', label: 'Pendientes', dot: 'bg-info', empty: 'Nada pendiente para hoy.' },
    { estado: 'cumplida', label: 'Cumplidas', dot: 'bg-safe', empty: 'Marca el check al recorrer la obra.' },
    { estado: 'no_cumplida', label: 'No cumplidas', dot: 'bg-risk', empty: 'Ninguna tarea quedó sin cumplir.' },
  ];
  const ESTADO_LABEL: Record<Estado, string> = { pendiente: 'Pendiente', cumplida: 'Cumplida', no_cumplida: 'No cumplida' };

  let data = $state<Data | null>(null);
  let notes = $state<Record<number, string>>({});
  let error = $state<string | null>(null);
  let selectedId = $state<number | null>(null);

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
    t.estado = estado; // optimista: la tarjeta cambia de columna al instante
    await adminPost(`/api/admin/tasks/${t.id}`, { estado, nota: notes[t.id]?.trim() || null }).catch((e) => (error = String(e)));
    await load();
  }

  const selected = $derived(data?.tasks.find((t) => t.id === selectedId) ?? null);
  const isGantt = (t: Task) => t.agente === 'gantt';
  const critical = (t: Task) => isGantt(t) && t.texto.includes('(ruta crítica)');
  const title = (t: Task) => (isGantt(t) ? t.texto.replace(' (ruta crítica)', '') : t.texto.split('\n')[0]);
</script>

<svelte:head><title>Tareas del día · SiteHush</title></svelte:head>

{#if error}<p class="text-risk text-sm font-semibold" role="alert">{error}</p>{/if}

{#snippet origin(t: Task)}
  {#if isGantt(t)}
    <Badge variant="outline" class="border-info/30 bg-info/10 text-info"><CalendarRangeIcon />Gantt</Badge>
  {:else}
    <Badge variant="outline" class="border-warn/40 bg-warn/15 capitalize"><BotIcon />Agente de {t.agente}</Badge>
  {/if}
  {#if critical(t)}<Badge variant="outline" class="border-risk/30 bg-risk/10 text-risk">Ruta crítica</Badge>{/if}
{/snippet}

{#if !data}
  <Skeleton class="h-64 rounded-xl" />
{:else}
  <p class="text-muted-foreground text-sm">
    Obra al <strong class="text-foreground">{data.fecha_label}</strong> · lo que dice la carta Gantt para hoy y lo que los agentes les pidieron a los capataces. Marca el check al recorrer la obra; entra en el reporte del día al jefe de terreno.
  </p>

  <div class="grid items-start gap-4 md:grid-cols-3">
    {#each COLUMNS as col (col.estado)}
      {@const tasks = data.tasks.filter((t) => t.estado === col.estado)}
      <section class="bg-muted/50 flex flex-col gap-3 rounded-xl p-3" aria-label={col.label}>
        <h2 class="flex items-center gap-2 px-1 text-sm font-semibold">
          <span class={['size-2 rounded-full', col.dot]}></span>{col.label}
          <span class="bg-background text-muted-foreground rounded-full px-2 text-xs tabular-nums">{tasks.length}</span>
        </h2>
        {#each tasks as t (t.id)}
          <article class="bg-card flex flex-col gap-2.5 rounded-lg border p-3 shadow-xs">
            <div class="flex flex-wrap gap-1.5">{@render origin(t)}</div>
            <div class="flex items-start gap-2.5">
              <Checkbox
                class="mt-0.5"
                checked={t.estado === 'cumplida'}
                onCheckedChange={(v) => mark(t, v ? 'cumplida' : 'pendiente')}
                aria-label="Marcar cumplida: {title(t)}"
              />
              <button type="button" class={['text-left text-sm font-medium hover:underline', t.estado === 'cumplida' && 'text-muted-foreground line-through']} onclick={() => (selectedId = t.id)}>
                {title(t)}
              </button>
            </div>
            <div class="text-muted-foreground flex items-center gap-1.5 text-xs">
              <span class="truncate">{t.responsable}</span>
              {#if !isGantt(t)}<span>· {t.hora}</span>{/if}
              {#if t.nota}<StickyNoteIcon class="ml-auto size-3.5 shrink-0" aria-label="Tiene nota" />{/if}
            </div>
          </article>
        {:else}
          <p class="text-muted-foreground px-1 py-4 text-center text-sm">{col.empty}</p>
        {/each}
      </section>
    {/each}
  </div>
{/if}

<Sheet.Root open={selected != null} onOpenChange={(o) => !o && (selectedId = null)}>
  <Sheet.Content class="w-full overflow-y-auto sm:max-w-lg">
    {#if selected}
      <Sheet.Header>
        <div class="flex flex-wrap gap-1.5">{@render origin(selected)}</div>
        <Sheet.Title class="font-display text-xl">{title(selected)}</Sheet.Title>
        <Sheet.Description>Tarea del {data?.fecha_label}</Sheet.Description>
      </Sheet.Header>
      <div class="flex flex-col gap-5 px-4">
        <dl class="grid grid-cols-[8rem_1fr] gap-y-2.5 text-sm">
          <dt class="text-muted-foreground">Responsable</dt><dd>{selected.responsable}</dd>
          <dt class="text-muted-foreground">Origen</dt><dd>{isGantt(selected) ? 'Carta Gantt (calculado en código)' : `Agente de ${selected.agente}, ${selected.hora}`}</dd>
          <dt class="text-muted-foreground">Estado</dt><dd>{ESTADO_LABEL[selected.estado]}</dd>
        </dl>
        <p class="bg-muted/60 rounded-lg p-3 text-sm whitespace-pre-line">{selected.texto}</p>
        <div class="flex items-center gap-2.5">
          <Checkbox id="sheet-done" checked={selected.estado === 'cumplida'} onCheckedChange={(v) => selected && mark(selected, v ? 'cumplida' : 'pendiente')} />
          <Label for="sheet-done">Cumplida</Label>
        </div>
        <div class="flex flex-col gap-2">
          <Label for="sheet-note">Nota (opcional)</Label>
          <Input id="sheet-note" placeholder="Qué se vio en terreno" maxlength={300} bind:value={notes[selected.id]} />
        </div>
      </div>
      <Sheet.Footer class="flex-row flex-wrap gap-2">
        <Button variant="outline" onclick={() => selected && mark(selected, selected.estado)}>Guardar nota</Button>
        {#if selected.estado !== 'no_cumplida'}
          <Button variant="outline" class="text-risk" onclick={() => selected && mark(selected, 'no_cumplida')}><XIcon />Marcar no cumplida</Button>
        {/if}
      </Sheet.Footer>
    {/if}
  </Sheet.Content>
</Sheet.Root>
