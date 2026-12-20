<script lang="ts">
  import { onMount } from 'svelte';
  import * as Alert from '#lib/components/ui/alert/index.js';
  import { adminJson, describeEvent, poll } from '#lib/admin.ts';
  import BotIcon from '@lucide/svelte/icons/bot';
  import ListTodoIcon from '@lucide/svelte/icons/list-todo';
  import Volume2Icon from '@lucide/svelte/icons/volume-2';
  import MessageSquareWarningIcon from '@lucide/svelte/icons/message-square-warning';
  import FileCheckIcon from '@lucide/svelte/icons/file-check';
  import CalendarRangeIcon from '@lucide/svelte/icons/calendar-range';
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import XIcon from '@lucide/svelte/icons/x';

  type Ev = { id: number; hora: string; type: string; detail: Record<string, unknown> };
  type Shown = Ev & { title: string; text: string; href: string; icon: typeof BotIcon; danger: boolean };

  /** Solo lo que pasa sin que el usuario lo haga (agentes, sensor, vecinos); lo que él mismo marca no se anuncia. */
  const NOTABLE: Record<string, { title: string; href: string; icon: typeof BotIcon; danger?: boolean }> = {
    notify_capataz: { title: 'El agente agregó una tarea', href: '/tareas', icon: ListTodoIcon },
    proposal_created: { title: 'Nueva propuesta por aprobar', href: '/aprobaciones', icon: FileCheckIcon },
    noise_alert_opened: { title: 'Alerta de ruido', href: '/alertas', icon: Volume2Icon, danger: true },
    noise_alert_escalated: { title: 'Alerta escalada al jefe de obra', href: '/alertas', icon: Volume2Icon, danger: true },
    complaint_received: { title: 'Llegó un reclamo', href: '/alertas', icon: MessageSquareWarningIcon },
    notify_neighbors: { title: 'Aviso enviado', href: '/avisos', icon: FileCheckIcon },
    insight_recorded: { title: 'Nuevo insight', href: '/agentes', icon: BotIcon },
    report_sent: { title: 'Reporte del día enviado', href: '/reportes', icon: FileCheckIcon },
    day_advanced: { title: 'Nuevo día de obra: tareas de la Gantt al día', href: '/tareas', icon: CalendarRangeIcon },
    agent_error: { title: 'Error del agente', href: '/bitacora', icon: TriangleAlertIcon, danger: true },
  };
  const MAX = 4;
  const TTL = 8000;

  let since: number | null = null;
  let shown = $state<Shown[]>([]);

  const dismiss = (id: number) => (shown = shown.filter((s) => s.id !== id));

  async function check() {
    // Primera vuelta: solo toma el último id, para no anunciar lo que ya pasó.
    const r = await adminJson<{ events: Ev[] }>(since == null ? '/api/admin/events?limit=1' : `/api/admin/events?since=${since}&limit=20`);
    if (!r) return;
    const fresh = since == null ? [] : r.events;
    since = Math.max(since ?? 0, ...r.events.map((e) => e.id));
    const add = fresh
      .filter((e) => NOTABLE[e.type])
      .reverse()
      .map((e) => ({ ...e, ...NOTABLE[e.type], danger: !!NOTABLE[e.type].danger, text: describeEvent(e) ?? '' }));
    if (!add.length) return;
    shown = [...shown, ...add].slice(-MAX);
    for (const a of add) setTimeout(() => dismiss(a.id), TTL);
  }

  onMount(() => poll(check, 10000));
</script>

<div class="pointer-events-none fixed top-4 right-4 z-50 flex w-[24rem] max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
  {#each shown as a (a.id)}
    {@const Icon = a.icon}
    <Alert.Root variant={a.danger ? 'destructive' : 'default'} class="bg-card pointer-events-auto shadow-lg">
      <Icon />
      <Alert.Title>{a.title} <span class="text-muted-foreground font-normal tabular-nums">· {a.hora}</span></Alert.Title>
      <Alert.Description>
        <a href={a.href} class="line-clamp-2 hover:underline" onclick={() => dismiss(a.id)}>{a.text}</a>
      </Alert.Description>
      <Alert.Action>
        <button type="button" class="text-muted-foreground hover:text-foreground" aria-label="Cerrar aviso" onclick={() => dismiss(a.id)}><XIcon class="size-4" /></button>
      </Alert.Action>
    </Alert.Root>
  {/each}
</div>
