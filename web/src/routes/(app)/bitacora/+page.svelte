<script lang="ts">
  import { onMount } from 'svelte';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import * as Card from '#lib/components/ui/card/index.js';
  import { Badge } from '#lib/components/ui/badge/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import { Skeleton } from '#lib/components/ui/skeleton/index.js';
  import { ACTOR, adminJson, adminPost, describeEvent, poll } from '#lib/admin.ts';

  type Events = Extract<InferResponseType<typeof api.api.admin.events.$get>, { ok: true }>['events'];
  type Config = Extract<InferResponseType<(typeof api.api.admin.config)['$get']>, { ok: true }>['config'];
  type Editable = Pick<Config, 'threshold_db' | 'offhours_db' | 'calibration_offset' | 'min_minutes' | 'escalate_min'>;

  const FIELDS: { key: keyof Editable; label: string; hint: string; min: number; max: number; step: number }[] = [
    { key: 'threshold_db', label: 'Límite en horario (dB(A))', hint: 'DS 38 Zona II diurno: 60', min: 30, max: 100, step: 1 },
    { key: 'offhours_db', label: 'Límite fuera de horario (dB(A))', hint: 'Cualquier ruido sobre esto alerta en 1 min', min: 30, max: 100, step: 1 },
    { key: 'min_minutes', label: 'Minutos seguidos para alertar', hint: 'En horario. Para la demo: 1', min: 1, max: 30, step: 1 },
    { key: 'escalate_min', label: 'Minutos para escalar al jefe', hint: 'Alerta abierta sin bajar', min: 1, max: 120, step: 1 },
    { key: 'calibration_offset', label: 'Calibración (dB)', hint: 'Se suma a lo que mide el sensor; ajustar contra un sonómetro', min: -40, max: 40, step: 0.5 },
  ];

  let events = $state<Events | null>(null);
  let config = $state<Config | null>(null);
  let form = $state<Editable | null>(null);
  let error = $state<string | null>(null);
  let saved = $state<string | null>(null);
  let busy = $state(false);
  let technical = $state(false);

  const hm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

  onMount(() => {
    adminJson<{ config: Config }>('/api/admin/config')
      .then((r) => {
        if (!r) return;
        config = r.config;
        form = { threshold_db: r.config.threshold_db, offhours_db: r.config.offhours_db, calibration_offset: r.config.calibration_offset, min_minutes: r.config.min_minutes, escalate_min: r.config.escalate_min };
      })
      .catch((e) => (error = String(e)));
    return poll(async () => {
      events = (await adminJson<{ events: Events }>('/api/admin/events'))?.events ?? events;
    }, 5000);
  });

  async function save(patch: Partial<Editable>, msg: string) {
    busy = true;
    error = null;
    saved = null;
    try {
      const r = await adminPost<{ config: Config }>('/api/admin/config', patch);
      if (r) {
        config = r.config;
        form = { ...form!, ...patch };
        saved = msg;
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  const rows = $derived(
    (events ?? []).flatMap((e) => {
      const text = describeEvent(e);
      if (text) return [{ ...e, text, raw: false }];
      return technical ? [{ ...e, text: `${e.type} ${JSON.stringify(e.detail).slice(0, 300)}`, raw: true }] : [];
    }),
  );
</script>

<svelte:head><title>Bitácora y configuración · Ruido y vecinos</title></svelte:head>

{#if error}<p class="text-risk text-sm font-semibold" role="alert">{error}</p>{/if}

<div class="grid gap-4 xl:grid-cols-3">
  <Card.Root class="xl:col-span-1">
    <Card.Header>
      <Card.Title class="font-display text-lg">Configuración del sensor</Card.Title>
      <Card.Description>Umbrales y tiempos son configuración: la norma está por verificar. Cada cambio queda en la bitácora.</Card.Description>
    </Card.Header>
    <Card.Content>
      {#if !form || !config}
        <Skeleton class="h-80" />
      {:else}
        <form class="flex flex-col gap-4" onsubmit={(e) => { e.preventDefault(); save(form!, 'Configuración guardada'); }}>
          {#each FIELDS as f (f.key)}
            <div class="grid gap-1.5">
              <Label for={f.key}>{f.label}</Label>
              <Input id={f.key} type="number" min={f.min} max={f.max} step={f.step} required bind:value={form[f.key]} />
              <p class="text-muted-foreground text-xs">{f.hint}</p>
            </div>
          {/each}
          <p class="text-muted-foreground text-xs">Horario de faenas: L-V {hm(config.horario.lv[0])}–{hm(config.horario.lv[1])}, sábado {config.horario.sab ? `${hm(config.horario.sab[0])}–${hm(config.horario.sab[1])}` : 'sin faenas'} · aviso {config.notice_lead_dh} días hábiles antes.</p>
          {#if saved}<p class="text-safe text-sm font-semibold" role="status">{saved}</p>{/if}
          <div class="flex flex-wrap gap-2">
            <Button type="submit" disabled={busy}>Guardar</Button>
            <Button type="button" variant="outline" disabled={busy} onclick={() => save({ min_minutes: 1 }, 'Modo demo: alerta al primer minuto sobre el límite')}>Modo demo (1 min)</Button>
            <Button type="button" variant="ghost" disabled={busy} onclick={() => save({ min_minutes: 3, escalate_min: 15 }, 'Tiempos normales restaurados')}>Restaurar tiempos</Button>
          </div>
        </form>
      {/if}
    </Card.Content>
  </Card.Root>

  <Card.Root class="xl:col-span-2">
    <Card.Header>
      <Card.Title class="font-display text-lg">Bitácora</Card.Title>
      <Card.Description>Todo lo que hacen el agente, el sensor, el sistema y las personas. Últimos 200 eventos.</Card.Description>
      <Card.Action>
        <Button variant="outline" size="sm" onclick={() => (technical = !technical)}>{technical ? 'Ocultar detalle técnico' : 'Ver detalle técnico'}</Button>
      </Card.Action>
    </Card.Header>
    <Card.Content>
      {#if !events}
        <Skeleton class="h-96" />
      {:else}
        <ol class="flex max-h-[70vh] flex-col divide-y overflow-y-auto text-sm">
          {#each rows as e (e.id)}
            <li class="grid grid-cols-[5.5rem_5.5rem_1fr] items-start gap-3 py-2">
              <span class="text-muted-foreground tabular-nums">{e.fecha} {e.hora}</span>
              <Badge variant="outline" class="justify-center">{ACTOR[e.actor] ?? e.actor}</Badge>
              <span class={e.raw ? 'text-muted-foreground font-mono text-xs break-all' : 'whitespace-pre-line'}>{e.text}</span>
            </li>
          {:else}
            <li class="text-muted-foreground py-4">Sin actividad.</li>
          {/each}
        </ol>
      {/if}
    </Card.Content>
  </Card.Root>
</div>
