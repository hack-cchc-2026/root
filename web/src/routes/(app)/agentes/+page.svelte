<script lang="ts">
  import { onMount } from 'svelte';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import * as Card from '#lib/components/ui/card/index.js';
  import * as Collapsible from '#lib/components/ui/collapsible/index.js';
  import { Badge } from '#lib/components/ui/badge/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Skeleton } from '#lib/components/ui/skeleton/index.js';
  import { Switch } from '#lib/components/ui/switch/index.js';
  import { adminJson, adminPost, poll } from '#lib/admin.ts';
  import Volume2Icon from '@lucide/svelte/icons/volume-2';
  import UsersIcon from '@lucide/svelte/icons/users';
  import CloudSunIcon from '@lucide/svelte/icons/cloud-sun';
  import PlayIcon from '@lucide/svelte/icons/play';
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import ShieldCheckIcon from '@lucide/svelte/icons/shield-check';
  import FileTextIcon from '@lucide/svelte/icons/file-text';

  type Data = Extract<InferResponseType<typeof api.api.admin.agents.$get>, { ok: true }>;

  const ICON = { ruido: Volume2Icon, comunidad: UsersIcon, clima: CloudSunIcon, reportes: FileTextIcon } as const;
  const ESTADO: Record<string, string> = { ok: 'bg-safe text-white', error: 'bg-risk text-white', omitido: 'bg-muted text-muted-foreground' };

  let data = $state<Data | null>(null);
  let error = $state<string | null>(null);
  let status = $state<string | null>(null);
  let off = $state<string[] | null>(null);

  onMount(() => {
    adminJson<{ config: { agents_off: string[] } }>('/api/admin/config')
      .then((r) => {
        if (r) off = r.config.agents_off;
      })
      .catch((e) => (error = String(e)));
    return poll(async () => {
      try {
        data = await adminJson<Data>('/api/admin/agents');
        error = null;
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
    }, 10000);
  });

  async function toggle(id: string, on: boolean) {
    if (!off) return;
    const next = on ? off.filter((a) => a !== id) : [...off, id];
    const r = await adminPost<{ config: { agents_off: string[] } }>('/api/admin/config', { agents_off: next }).catch((e) => ((error = String(e)), null));
    if (r) off = r.config.agents_off;
  }

  async function run(job: string, label: string) {
    status = `${label}: el agente está trabajando (20–60 s)…`;
    await adminPost(`/api/admin/run/${job}`).catch((e) => (error = String(e)));
  }

  const runsOf = (id: string) => data?.runs.filter((r) => r.agente === id) ?? [];
  const labelOf = (trigger: string) => data?.agentes.flatMap((a) => a.eventos).find((e) => e.trigger === trigger)?.label ?? trigger;
</script>

<svelte:head><title>Agentes · SiteHush</title></svelte:head>

{#if error}<p class="text-risk text-sm font-semibold" role="alert">{error}</p>{/if}
{#if status}<p class="text-muted-foreground text-sm" role="status">{status}</p>{/if}

<Card.Root class="bg-graphite text-white">
  <Card.Header>
    <Card.Title class="font-display flex items-center gap-2 text-lg"><ShieldCheckIcon class="size-5" />Equipo de agentes anti-paralización</Card.Title>
    <Card.Description class="text-white/80">
      Un solo loop de Claude con herramientas distintas por evento. Los números los calcula el código, el agente decide y redacta. El jefe de obra aprueba lo que sale a vecinos y municipio (bloqueado en código), el jefe de terreno queda informado y el capataz ejecuta.
    </Card.Description>
  </Card.Header>
</Card.Root>

{#if !data}
  <div class="grid gap-4 lg:grid-cols-2">{#each [1, 2, 3, 4] as k (k)}<Skeleton class="h-80 rounded-xl" />{/each}</div>
{:else}
  <div class="grid gap-4 lg:grid-cols-2">
    {#each data.agentes as a (a.id)}
      {@const Icon = ICON[a.id]}
      {@const last = runsOf(a.id)[0]}
      <Card.Root>
        <Card.Header>
          <Card.Title class="font-display flex items-center gap-2 text-lg"><Icon class="size-5" />{a.nombre}</Card.Title>
          <Card.Description>{a.mision}</Card.Description>
          {#if off}
            {@const on = !off.includes(a.id)}
            <Card.Action class="flex items-center gap-2">
              <span class="text-muted-foreground text-xs">{on ? 'Activo' : 'Apagado'}</span>
              <Switch checked={on} onCheckedChange={(v) => toggle(a.id, v)} aria-label="{on ? 'Apagar' : 'Encender'} {a.nombre}" />
            </Card.Action>
          {/if}
        </Card.Header>
        <Card.Content class="flex flex-col gap-4">
          {#each a.eventos as e (e.trigger)}
            <div class="flex flex-col gap-2 rounded-lg border p-3">
              <div class="flex items-center justify-between gap-2">
                <p class="text-sm font-semibold">{e.label}</p>
                {#if e.job}
                  {@const job = e.job}
                  <Button size="sm" variant="outline" disabled={off?.includes(a.id)} onclick={() => run(job, e.label)}><PlayIcon />Ejecutar</Button>
                {/if}
              </div>
              <ul class="flex flex-wrap gap-1.5" aria-label="Herramientas">
                {#each e.herramientas as t (t.name)}
                  <li><Badge variant="outline" class="font-mono text-[11px]" title={t.descripcion}>{t.name}</Badge></li>
                {/each}
              </ul>
            </div>
          {/each}
        </Card.Content>
        <Card.Footer class="flex-col items-start gap-1 text-sm">
          {#if last}
            <span class="font-medium">Última ejecución {last.hora} · {labelOf(last.trigger)}</span>
            <span class="text-muted-foreground">{last.resumen ?? 'Sin resumen'}</span>
          {:else}
            <span class="text-muted-foreground">Aún no ha corrido.</span>
          {/if}
        </Card.Footer>
      </Card.Root>
    {/each}
  </div>

  <Card.Root>
    <Card.Header>
      <Card.Title class="font-display text-lg">Ejecuciones recientes</Card.Title>
      <Card.Description>Cada paso queda en la bitácora: qué herramienta usó el agente y si el código la aceptó.</Card.Description>
    </Card.Header>
    <Card.Content class="flex flex-col gap-2">
      {#each data.runs as r (r.id)}
        <Collapsible.Root class="rounded-lg border">
          <div class="flex flex-wrap items-center gap-3 p-3">
            <span class="text-muted-foreground w-12 text-sm tabular-nums">{r.hora}</span>
            <Badge variant="outline" class="capitalize">{r.agente}</Badge>
            <span class="min-w-0 flex-1 text-sm"><strong>{labelOf(r.trigger)}</strong>{r.resumen ? ` · ${r.resumen}` : ''}</span>
            <Badge class={ESTADO[r.estado]}>{r.estado}</Badge>
            <Collapsible.Trigger>
              {#snippet child({ props })}
                <Button {...props} variant="ghost" size="sm" class="group">{r.pasos.length} pasos <ChevronDownIcon class="transition-transform group-data-[state=open]:rotate-180" /></Button>
              {/snippet}
            </Collapsible.Trigger>
          </div>
          <Collapsible.Content class="border-t p-3">
            <ol class="flex flex-col gap-1 text-sm">
              {#each r.pasos as p, i (i)}
                <li class="flex gap-2">
                  <span class="text-muted-foreground w-5 tabular-nums">{i + 1}.</span>
                  <span class="font-mono text-xs">{p.tool}</span>
                  <span class={p.ok ? 'text-safe' : 'text-risk'}>{p.ok ? 'ok' : `error: ${p.error ?? ''}`}</span>
                </li>
              {:else}
                <li class="text-muted-foreground">Sin herramientas.</li>
              {/each}
            </ol>
          </Collapsible.Content>
        </Collapsible.Root>
      {:else}
        <p class="text-muted-foreground text-sm">Ningún agente ha corrido desde el último reinicio.</p>
      {/each}
    </Card.Content>
  </Card.Root>

  <Card.Root>
    <Card.Header>
      <Card.Title class="font-display text-lg">Insights</Card.Title>
      <Card.Description>Hallazgos de los agentes, con el cambio recomendado.</Card.Description>
    </Card.Header>
    <Card.Content class="grid gap-4 lg:grid-cols-2">
      {#each data.insights as i (i.id)}
        <div class="space-y-1.5 rounded-lg border p-3">
          <Badge variant="outline" class="capitalize">Agente de {i.agente}</Badge>
          <p class="font-semibold">{i.titulo}</p>
          <p class="text-muted-foreground text-sm whitespace-pre-line">{i.hallazgo}</p>
          <p class="text-sm whitespace-pre-line"><strong>Recomendación:</strong> {i.recomendacion}</p>
        </div>
      {:else}
        <p class="text-muted-foreground text-sm">Sin insights todavía: ejecuta "Analizar tendencias" o "Revisar clima".</p>
      {/each}
    </Card.Content>
  </Card.Root>
{/if}
