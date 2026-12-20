<script lang="ts">
  import { goto } from '$app/navigation';
  import { adminJson, adminPost } from '#lib/admin.ts';
  import * as Card from '#lib/components/ui/card/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import CircleIcon from '@lucide/svelte/icons/circle';
  import LoaderIcon from '@lucide/svelte/icons/loader-circle';
  import CheckIcon from '@lucide/svelte/icons/circle-check';
  import XIcon from '@lucide/svelte/icons/circle-x';
  import HandIcon from '@lucide/svelte/icons/hand';

  // Guion de la demo (docs/06-demo.md) corrido solo, paso a paso. La aprobación sigue siendo de una persona.
  type Status = 'pendiente' | 'corriendo' | 'esperando' | 'listo' | 'error';
  type Step = { id: string; label: string; status: Status; note: string };
  type Ev = { id: number; type: string; detail: Record<string, unknown> };

  const STEPS: [string, string][] = [
    ['reset', 'Reiniciar la obra al jue 25-mar'],
    ['weekly', 'Agente de ruido redacta el aviso a vecinos'],
    ['approve', 'Jefe de obra aprueba el aviso'],
    ['noise', 'Ruido sobre el límite junto al sensor (simulado)'],
    ['qr', 'Vecino reporta polvo por el QR'],
    ['team', 'Agentes de tendencias y clima'],
    ['report', 'Reporte del día a la jefa de terreno'],
  ];

  let steps = $state<Step[]>([]);
  let running = $state(false);
  let visible = $state(false);
  let approvalId = $state<number | null>(null);
  let cancelled = false;

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const events = async () => (await adminJson<{ events: Ev[] }>('/api/admin/events'))?.events ?? [];
  const pendingIds = async () => ((await adminJson<{ proposals: { id: number }[] }>('/api/admin/proposals'))?.proposals ?? []).map((p) => p.id);

  function set(id: string, status: Status, note = '') {
    const s = steps.find((x) => x.id === id);
    if (s) Object.assign(s, { status, note });
  }

  /** Espera a que terminen los agentes de esos triggers, mirando la bitácora desde el evento `since`. */
  async function waitAgents(triggers: string[], since: number, timeoutMs = 150_000) {
    const left = new Set(triggers);
    const t0 = Date.now();
    while (left.size) {
      if (cancelled) throw new Error('Simulación detenida');
      if (Date.now() - t0 > timeoutMs) throw new Error('El agente no respondió a tiempo');
      await sleep(3000);
      for (const e of await events()) {
        if (e.id <= since || !['agent_done', 'agent_error', 'agent_skipped'].includes(e.type)) continue;
        const trigger = (e.detail.event as { trigger?: string } | undefined)?.trigger;
        if (!trigger || !left.has(trigger)) continue;
        if (e.type === 'agent_error') throw new Error(`El agente falló (${trigger})`); // agent_skipped = agente apagado: se sigue
        left.delete(trigger);
      }
    }
  }

  const lastId = async () => (await events())[0]?.id ?? 0;

  export async function start() {
    if (running || !confirm('La simulación reinicia la demo (borra alertas, reclamos y bitácora) y corre el guion completo. ¿Seguir?')) return;
    steps = STEPS.map(([id, label]) => ({ id, label, status: 'pendiente', note: '' }));
    visible = true;
    running = true;
    cancelled = false;
    let current = '';
    try {
      current = 'reset';
      set(current, 'corriendo');
      await adminPost('/api/reset');
      set(current, 'listo');

      current = 'weekly';
      set(current, 'corriendo', 'Claude lee la Gantt y redacta (20–60 s)');
      let since = await lastId();
      await adminPost('/api/admin/run/weekly');
      await waitAgents(['weekly_lookahead'], since);
      set(current, 'listo');

      current = 'approve';
      const [id] = await pendingIds();
      if (id == null) set(current, 'listo', 'El agente no dejó propuesta pendiente');
      else {
        approvalId = id;
        set(current, 'esperando', 'Revísalo en Aprobaciones o apruébalo desde aquí');
        while ((await pendingIds()).includes(id)) {
          if (cancelled) throw new Error('Simulación detenida');
          await sleep(2000);
        }
        approvalId = null;
        set(current, 'corriendo', 'El agente envía a vecinos y municipio');
        since = await lastId();
        await waitAgents(['noise_decision'], since, 90_000).catch(() => {}); // si se rechazó no hay envío
        set(current, 'listo');
      }

      current = 'noise';
      set(current, 'corriendo', 'Muestras simuladas a 82 dB; el agente avisa al capataz');
      since = await lastId();
      const n = await adminPost<{ alert_id: number | null }>('/api/admin/simulate/noise');
      if (n?.alert_id) await waitAgents(['noise_exceedance'], since);
      set(current, 'listo', n?.alert_id ? `Alerta ${n.alert_id} atendida` : 'No se abrió alerta');

      current = 'qr';
      set(current, 'corriendo', 'Expediente, respuesta propuesta y medidas');
      since = await lastId();
      const res = await fetch('/api/comunidad/reclamo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ categoria: 'polvo', texto: 'Mucho polvo desde la obra sobre los autos y las ventanas del pasaje, desde temprano.' }),
      });
      const qr = (await res.json().catch(() => null)) as { folio?: string; error?: string } | null;
      if (!res.ok) throw new Error(qr?.error ?? `HTTP ${res.status}`);
      await waitAgents(['complaint'], since);
      set(current, 'listo', `Folio ${qr?.folio}; la respuesta queda en Aprobaciones`);

      current = 'team';
      set(current, 'corriendo', 'Insights de tendencia y plan ajustado por clima');
      since = await lastId();
      await adminPost('/api/admin/run/trends');
      await adminPost('/api/admin/run/clima');
      await waitAgents(['trend_review', 'climate_review'], since);
      set(current, 'listo');

      current = 'report';
      set(current, 'corriendo');
      since = await lastId();
      await adminPost('/api/admin/run/reporte');
      await waitAgents(['daily_report'], since);
      set(current, 'listo', 'Revisa Reportes, Tareas del día y Agentes');
    } catch (e) {
      set(current, 'error', e instanceof Error ? e.message : String(e));
    } finally {
      running = false;
      approvalId = null;
    }
  }

  async function approveNow() {
    if (approvalId == null) return;
    await adminPost(`/api/admin/proposals/${approvalId}`, { decision: 'approve', comment: 'Aprobado en la simulación de demo' }).catch((e) => set('approve', 'esperando', String(e)));
  }

  const ICON = { pendiente: CircleIcon, corriendo: LoaderIcon, esperando: HandIcon, listo: CheckIcon, error: XIcon };
  const TONE = { pendiente: 'text-muted-foreground', corriendo: 'text-foreground animate-spin', esperando: 'text-warn', listo: 'text-safe', error: 'text-risk' };
</script>

{#if visible}
  <Card.Root class="fixed right-4 bottom-4 z-50 w-[22rem] max-w-[calc(100vw-2rem)] shadow-lg" role="region" aria-label="Simulación de demo">
    <Card.Header>
      <Card.Title class="font-display text-base">Simulación de demo</Card.Title>
      <Card.Description>{running ? 'Corriendo el guion; puedes navegar por el panel.' : 'Terminada.'}</Card.Description>
    </Card.Header>
    <Card.Content>
      <ol class="flex flex-col gap-2 text-sm" aria-live="polite">
        {#each steps as s (s.id)}
          {@const Icon = ICON[s.status]}
          <li class="flex gap-2">
            <Icon class="mt-0.5 size-4 shrink-0 {TONE[s.status]}" aria-hidden="true" />
            <div class="flex flex-col gap-1">
              <span class={s.status === 'pendiente' ? 'text-muted-foreground' : ''}>{s.label}<span class="sr-only"> ({s.status})</span></span>
              {#if s.note}<span class="text-muted-foreground text-xs">{s.note}</span>{/if}
              {#if s.status === 'esperando' && approvalId != null}
                <div class="flex gap-2">
                  <Button size="sm" variant="outline" onclick={() => goto('/aprobaciones')}>Ir a Aprobaciones</Button>
                  <Button size="sm" onclick={approveNow}>Aprobar ahora</Button>
                </div>
              {/if}
            </div>
          </li>
        {/each}
      </ol>
    </Card.Content>
    <Card.Footer class="justify-end">
      {#if running}
        <Button size="sm" variant="ghost" onclick={() => (cancelled = true)}>Detener</Button>
      {:else}
        <Button size="sm" variant="ghost" onclick={() => (visible = false)}>Cerrar</Button>
      {/if}
    </Card.Footer>
  </Card.Root>
{/if}
