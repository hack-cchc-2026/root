<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import * as Sidebar from '#lib/components/ui/sidebar/index.js';
  import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
  import { Separator } from '#lib/components/ui/separator/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import AppSidebar from '#lib/components/app-sidebar.svelte';
  import DemoSimulation from '#lib/components/demo-simulation.svelte';
  import EventAlerts from '#lib/components/event-alerts.svelte';
  import LiveNoiseTest from '#lib/components/live-noise-test.svelte';
  import MicIcon from '@lucide/svelte/icons/mic';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import { adminJson, adminPost } from '#lib/admin.ts';
  import PlayIcon from '@lucide/svelte/icons/play';
  import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
  import CalendarPlusIcon from '@lucide/svelte/icons/calendar-plus';
  import SunriseIcon from '@lucide/svelte/icons/sunrise';
  import CalendarSearchIcon from '@lucide/svelte/icons/calendar-search';
  import CheckCheckIcon from '@lucide/svelte/icons/check-check';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import TrendingUpIcon from '@lucide/svelte/icons/trending-up';
  import CloudSunIcon from '@lucide/svelte/icons/cloud-sun';
  import QrCodeIcon from '@lucide/svelte/icons/qr-code';

  let { children } = $props();

  let usuario = $state<string | null>(null);
  let status = $state<string | null>(null);
  let busy = $state(false);
  let sim = $state<ReturnType<typeof DemoSimulation>>();
  let live = $state<ReturnType<typeof LiveNoiseTest>>();

  const TITLES: Record<string, string> = { '/': 'Resumen', '/avisos': 'Avisos y Gantt', '/alertas': 'Alertas y reclamos', '/agentes': 'Equipo de agentes', '/aprobaciones': 'Aprobaciones', '/tareas': 'Tareas del día', '/reportes': 'Reportes', '/bitacora': 'Bitácora y configuración' };
  const title = $derived(TITLES[page.url.pathname] ?? 'Panel');

  // Guard: nothing of the dashboard renders until the server confirms the session cookie.
  onMount(async () => {
    const res = await fetch('/api/session');
    const s = (await res.json().catch(() => null)) as { logged_in: boolean; usuario: string | null } | null;
    if (!s?.logged_in) {
      await goto(`/login?next=${encodeURIComponent(page.url.pathname)}`, { replaceState: true });
      return;
    }
    usuario = s.usuario ?? 'admin';
  });

  async function logout() {
    await fetch('/api/logout', { method: 'POST' });
    await goto('/login', { replaceState: true });
  }

  async function act(path: string, msg: string) {
    busy = true;
    status = null;
    try {
      if (await adminPost(path)) status = msg;
    } catch (e) {
      status = `Error: ${e instanceof Error ? e.message : String(e)}`;
    } finally {
      busy = false;
    }
  }
</script>

{#if usuario}
  <Sidebar.Provider style="--sidebar-width: 16rem; --header-height: 3.5rem;">
    <AppSidebar {usuario} onlogout={logout} />
    <Sidebar.Inset class="min-w-0">
      <header class="sticky top-0 z-10 flex h-(--header-height) shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur lg:px-6">
        <Sidebar.Trigger class="-ml-1" />
        <Separator orientation="vertical" class="mx-2 data-[orientation=vertical]:h-4" />
        <h1 class="font-display truncate text-lg font-semibold">{title}</h1>
        {#if status}<p class="text-muted-foreground ml-2 hidden truncate text-sm sm:block" role="status">{status}</p>{/if}
        <div class="ml-auto flex shrink-0 items-center gap-2">
          <Button size="sm" onclick={() => sim?.start()} aria-label="Simular demo"><PlayIcon /><span class="hidden sm:inline">Simular demo</span></Button>
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              {#snippet child({ props })}
                <Button {...props} size="icon-sm" variant="outline" disabled={busy} aria-label="Acciones manuales de la demo"><EllipsisVerticalIcon /></Button>
              {/snippet}
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" class="w-60">
              <DropdownMenu.Item onclick={() => live?.open()}><MicIcon />Prueba en vivo con el sensor</DropdownMenu.Item>
              <DropdownMenu.Separator />
              <DropdownMenu.Label>Agente</DropdownMenu.Label>
              <DropdownMenu.Item onclick={() => act('/api/admin/run/weekly', 'Agente revisando avisos de la semana')}><CalendarSearchIcon />Revisión semanal</DropdownMenu.Item>
              <DropdownMenu.Item onclick={() => act('/api/admin/run/daily', 'Agente enviando medidas del día')}><SunriseIcon />Plan del día</DropdownMenu.Item>
              <DropdownMenu.Item onclick={() => act('/api/admin/run/trends', 'Agente analizando tendencias de ruido')}><TrendingUpIcon />Analizar tendencias</DropdownMenu.Item>
              <DropdownMenu.Item onclick={() => act('/api/admin/run/clima', 'Agente de clima ajustando el plan del día')}><CloudSunIcon /><span>Revisar clima</span></DropdownMenu.Item>
              <DropdownMenu.Item onclick={() => window.open('/qr-comunidad.svg', '_blank')}><QrCodeIcon /><span>QR para vecinos</span></DropdownMenu.Item>
              <DropdownMenu.Item onclick={() => act('/api/admin/run/reporte', 'Agente armando el reporte del día')}><FileTextIcon /><span>Reporte del día</span></DropdownMenu.Item>
              <DropdownMenu.Item onclick={() => goto('/aprobaciones')}><CheckCheckIcon />Ir a aprobaciones</DropdownMenu.Item>
              <DropdownMenu.Separator />
              <DropdownMenu.Label>Reloj de la obra</DropdownMenu.Label>
              <DropdownMenu.Item onclick={() => act('/api/admin/day/advance', 'Avanzó un día hábil')}><CalendarPlusIcon />Avanzar un día hábil</DropdownMenu.Item>
              <DropdownMenu.Item variant="destructive" onclick={() => confirm('¿Reiniciar la demo? Borra alertas, reclamos y bitácora.') && act('/api/reset', 'Demo reiniciada')}>
                <RotateCcwIcon />Reiniciar demo
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        </div>
      </header>
      <div class="flex min-w-0 flex-1 flex-col gap-4 p-4 lg:gap-6 lg:p-6">
        {@render children()}
      </div>
    </Sidebar.Inset>
    <DemoSimulation bind:this={sim} />
    <EventAlerts />
    <LiveNoiseTest bind:this={live} />
  </Sidebar.Provider>
{/if}
