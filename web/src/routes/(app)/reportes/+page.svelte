<script lang="ts">
  import { onMount } from 'svelte';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import * as Card from '#lib/components/ui/card/index.js';
  import { Badge } from '#lib/components/ui/badge/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Skeleton } from '#lib/components/ui/skeleton/index.js';
  import { adminJson, adminPost, poll } from '#lib/admin.ts';
  import FileTextIcon from '@lucide/svelte/icons/file-text';

  type Report = Extract<InferResponseType<typeof api.api.admin.reports.$get>, { ok: true }>['reports'][number];

  const ESTADO: Record<string, string> = { pendiente: 'sin marcar', cumplida: 'cumplida', no_cumplida: 'no cumplida' };

  let reports = $state<Report[] | null>(null);
  let error = $state<string | null>(null);
  let status = $state<string | null>(null);

  onMount(() =>
    poll(async () => {
      try {
        reports = (await adminJson<{ reports: Report[] }>('/api/admin/reports'))?.reports ?? reports;
        error = null;
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
    }, 5000),
  );

  async function generate() {
    status = 'El agente de reportes está armando el reporte del día (20–60 s)…';
    await adminPost('/api/admin/run/reporte').catch((e) => (error = String(e)));
  }
</script>

<svelte:head><title>Reportes · Ruido y vecinos</title></svelte:head>

<div class="flex flex-wrap items-center gap-3">
  <p class="text-muted-foreground flex-1 text-sm">Reporte del día que el agente manda completo por correo al jefe de terreno: alertas, reclamos, avisos, tareas cumplidas e insights.</p>
  <Button onclick={generate}><FileTextIcon />Generar reporte del día</Button>
</div>
{#if status}<p class="text-muted-foreground text-sm" role="status">{status}</p>{/if}
{#if error}<p class="text-risk text-sm font-semibold" role="alert">{error}</p>{/if}

{#if !reports}
  <Skeleton class="h-64 rounded-xl" />
{:else}
  {#each reports as r (r.id)}
    {@const d = r.datos}
    <Card.Root>
      <Card.Header>
        <Card.Title class="font-display text-xl">Reporte del {r.fecha}</Card.Title>
        <Card.Description>Enviado al jefe de terreno a las {r.hora}</Card.Description>
      </Card.Header>
      <Card.Content class="flex flex-col gap-4">
        <p class="border-graphite border-l-4 pl-3 whitespace-pre-line">{r.resumen}</p>
        <dl class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div class="rounded-md border p-3"><dt class="text-muted-foreground text-xs">Alertas de ruido</dt><dd class="font-display text-2xl font-bold">{d.alertas.total} <span class="text-muted-foreground text-sm font-normal">({d.alertas.escaladas} escaladas)</span></dd></div>
          <div class="rounded-md border p-3"><dt class="text-muted-foreground text-xs">Reclamos</dt><dd class="font-display text-2xl font-bold">{d.reclamos.total}</dd></div>
          <div class="rounded-md border p-3"><dt class="text-muted-foreground text-xs">Tareas cumplidas</dt><dd class="font-display text-2xl font-bold">{d.tareas.cumplidas}/{d.tareas.total}</dd></div>
          <div class="rounded-md border p-3"><dt class="text-muted-foreground text-xs">Por aprobar</dt><dd class="font-display text-2xl font-bold">{d.aprobaciones_pendientes}</dd></div>
        </dl>
        {#if d.tareas.detalle.length}
          <section>
            <h3 class="mb-1 font-semibold">Tareas</h3>
            <ul class="flex flex-col gap-1 text-sm">
              {#each d.tareas.detalle as t, i (i)}
                <li><strong>{t.responsable}:</strong> {t.tarea} <Badge variant="outline">{ESTADO[t.estado] ?? t.estado}</Badge>{#if t.nota} <span class="text-muted-foreground">«{t.nota}»</span>{/if}</li>
              {/each}
            </ul>
          </section>
        {/if}
        {#if d.avisos_enviados.length || d.insights.length}
          <section class="text-sm">
            {#if d.avisos_enviados.length}<p><strong>Avisos enviados:</strong> {d.avisos_enviados.join('; ')}</p>{/if}
            {#each d.insights as i, k (k)}<p><strong>Insight ({i.agente}):</strong> {i.titulo}</p>{/each}
          </section>
        {/if}
      </Card.Content>
    </Card.Root>
  {:else}
    <Card.Root><Card.Content class="text-muted-foreground py-10 text-center">Todavía no hay reportes. En modo automático se genera al cierre del día.</Card.Content></Card.Root>
  {/each}
{/if}
