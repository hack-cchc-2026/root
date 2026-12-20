<script lang="ts">
  import { onMount } from 'svelte';
  import { adminJson, adminPost } from '#lib/admin.ts';
  import * as Card from '#lib/components/ui/card/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import CircleIcon from '@lucide/svelte/icons/circle';
  import LoaderIcon from '@lucide/svelte/icons/loader-circle';
  import CheckIcon from '@lucide/svelte/icons/circle-check';
  import XIcon from '@lucide/svelte/icons/circle-x';

  // Prueba en vivo con el sensor real: alguien hace ruido y llega la alerta al capataz. Para que el ruido de la sala
  // no dispare solo, se sube el límite y se acortan los tiempos; al terminar se restaura la configuración anterior.
  type Cfg = { threshold_db: number; offhours_db: number; night_db: number; min_minutes: number; escalate_min: number };
  type Dash = { live: { leq_1min: number | null; stale: boolean } | null; alerts: { id: number; estado: string }[]; config: Cfg };
  type Ev = { id: number; hora: string; type: string; detail: Record<string, unknown> };
  type Status = 'pendiente' | 'corriendo' | 'listo' | 'error';

  const KEY = 'sitehush-prueba-en-vivo'; // config previa, por si se recarga la página a mitad de la prueba
  const ESCALATE_MIN = 2;

  let visible = $state(false);
  let running = $state(false);
  let limit = $state(70);
  let leq = $state<number | null>(null);
  let stale = $state(false);
  let error = $state<string | null>(null);
  let steps = $state<{ id: string; label: string; status: Status; note: string }[]>([]);
  let since = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const dash = () => adminJson<Dash>('/api/ruido');

  function set(id: string, status: Status, note = '') {
    const s = steps.find((x) => x.id === id);
    if (s) Object.assign(s, { status, note });
  }

  /** Abre el panel en modo preparación con un límite sugerido sobre el ruido actual de la sala. */
  export async function open() {
    visible = true;
    error = null;
    const d = await dash();
    leq = d?.live?.leq_1min ?? null;
    stale = d?.live?.stale ?? true;
    if (!running) limit = Math.max(65, Math.ceil(((leq ?? 60) + 8) / 5) * 5);
  }

  async function start() {
    error = null;
    const d = await dash();
    if (!d) return;
    if (!localStorage.getItem(KEY)) {
      const { threshold_db, offhours_db, night_db, min_minutes, escalate_min } = d.config;
      localStorage.setItem(KEY, JSON.stringify({ threshold_db, offhours_db, night_db, min_minutes, escalate_min }));
    }
    await adminPost('/api/admin/config', { threshold_db: limit, offhours_db: limit, night_db: limit, min_minutes: 1, escalate_min: ESCALATE_MIN });
    // Una alerta abierta por el ruido de la sala impediría abrir la de la prueba.
    for (const a of d.alerts.filter((a) => a.estado === 'abierta')) await adminPost(`/api/admin/alerts/${a.id}/false`);
    since = (await adminJson<{ events: Ev[] }>('/api/admin/events?limit=1'))?.events[0]?.id ?? 0;
    steps = [
      { id: 'alert', label: `Ruido sobre ${limit} dB(A) durante 1 min junto al sensor`, status: 'corriendo', note: 'Haz ruido ahora' },
      { id: 'capataz', label: 'El agente avisa al capataz (Telegram)', status: 'pendiente', note: '' },
      { id: 'escalate', label: `Sigue ${ESCALATE_MIN} min sobre el límite: correo al jefe de obra`, status: 'pendiente', note: '' },
    ];
    running = true;
    tick();
  }

  async function tick() {
    try {
      const [d, ev] = await Promise.all([dash(), adminJson<{ events: Ev[] }>(`/api/admin/events?since=${since}`)]);
      leq = d?.live?.leq_1min ?? null;
      stale = d?.live?.stale ?? true;
      for (const e of [...(ev?.events ?? [])].reverse()) {
        if (e.type === 'noise_alert_opened') {
          set('alert', 'listo', `${e.hora} · ${e.detail.leq_max} dB(A)`);
          set('capataz', 'corriendo', 'Claude redacta la medida (10–30 s)');
        } else if (e.type === 'notify_capataz') {
          set('capataz', 'listo', String(e.detail.mensaje ?? ''));
          set('escalate', 'corriendo', `Mantén el ruido ${ESCALATE_MIN} min para escalar`);
        } else if (e.type === 'escalate_manager') set('escalate', 'listo', `${e.hora} · correo enviado`);
        else if (e.type === 'agent_error') set('capataz', 'error', String(e.detail.error ?? 'error del agente'));
        else if (e.type === 'agent_skipped') set('capataz', 'error', String(e.detail.reason ?? 'agente omitido'));
      }
      since = Math.max(since, ...(ev?.events ?? []).map((e) => e.id));
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    if (running) timer = setTimeout(tick, 4000);
  }

  async function finish() {
    running = false;
    clearTimeout(timer);
    const prev = localStorage.getItem(KEY);
    if (prev) {
      await adminPost('/api/admin/config', JSON.parse(prev)).catch((e) => (error = String(e)));
      localStorage.removeItem(KEY);
    }
    visible = false;
  }

  onMount(() => {
    // Se recargó la página con la prueba a medias: mostrar el panel para poder restaurar.
    if (localStorage.getItem(KEY)) {
      visible = true;
      error = 'Hay una prueba en vivo sin terminar: los límites siguen cambiados.';
    }
    return () => clearTimeout(timer);
  });

  const ICON = { pendiente: CircleIcon, corriendo: LoaderIcon, listo: CheckIcon, error: XIcon };
  const TONE = { pendiente: 'text-muted-foreground', corriendo: 'text-foreground animate-spin', listo: 'text-safe', error: 'text-risk' };
</script>

{#if visible}
  <Card.Root class="fixed bottom-4 left-4 z-50 w-[22rem] max-w-[calc(100vw-2rem)] shadow-lg md:left-[calc(var(--sidebar-width)+1rem)]" role="region" aria-label="Prueba en vivo con el sensor">
    <Card.Header>
      <Card.Title class="font-display text-base">Prueba en vivo con el sensor</Card.Title>
      <Card.Description>Medición indicativa del sensor real; no es una medición legal.</Card.Description>
    </Card.Header>
    <Card.Content class="flex flex-col gap-3 text-sm">
      <p class="flex items-baseline gap-2" aria-live="polite">
        <span class={['font-display text-3xl font-bold tabular-nums', leq != null && leq > limit && 'text-risk']}>{leq ?? '—'}</span>
        <span class="text-muted-foreground">dB(A) último minuto{stale ? ' · sin datos recientes del sensor' : ''}</span>
      </p>
      {#if error}<p class="text-risk text-xs" role="alert">{error}</p>{/if}
      {#if !running}
        <div class="flex flex-col gap-1.5">
          <Label for="live-limit">Límite de la prueba (dB(A))</Label>
          <Input id="live-limit" type="number" min={40} max={100} bind:value={limit} />
          <span class="text-muted-foreground text-xs">Sobre el ruido de la sala, para que solo dispare el ruido de la prueba. Alerta en 1 min y escala en {ESCALATE_MIN} min; al terminar vuelve la configuración anterior.</span>
        </div>
      {:else}
        <ol class="flex flex-col gap-2" aria-live="polite">
          {#each steps as s (s.id)}
            {@const Icon = ICON[s.status]}
            <li class="flex gap-2">
              <Icon class="mt-0.5 size-4 shrink-0 {TONE[s.status]}" aria-hidden="true" />
              <div class="flex flex-col gap-1">
                <span class={s.status === 'pendiente' ? 'text-muted-foreground' : ''}>{s.label}</span>
                {#if s.note}<span class="text-muted-foreground line-clamp-4 text-xs">{s.note}</span>{/if}
              </div>
            </li>
          {/each}
        </ol>
      {/if}
    </Card.Content>
    <Card.Footer class="justify-end gap-2">
      {#if running || error?.startsWith('Hay una prueba')}
        <Button size="sm" variant="outline" onclick={finish}>Terminar y restaurar límites</Button>
      {:else}
        <Button size="sm" variant="ghost" onclick={() => (visible = false)}>Cerrar</Button>
        <Button size="sm" onclick={start}>Empezar</Button>
      {/if}
    </Card.Footer>
  </Card.Root>
{/if}
