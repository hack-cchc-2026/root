<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import * as Sidebar from '#lib/components/ui/sidebar/index.js';
  import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
  import { Separator } from '#lib/components/ui/separator/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import AppSidebar from '#lib/components/app-sidebar.svelte';
  import { adminJson, adminPost } from '#lib/admin.ts';
  import PlayIcon from '@lucide/svelte/icons/play';
  import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
  import CalendarPlusIcon from '@lucide/svelte/icons/calendar-plus';
  import SunriseIcon from '@lucide/svelte/icons/sunrise';
  import CalendarSearchIcon from '@lucide/svelte/icons/calendar-search';
  import CheckCheckIcon from '@lucide/svelte/icons/check-check';
  import TrendingUpIcon from '@lucide/svelte/icons/trending-up';
  import CloudSunIcon from '@lucide/svelte/icons/cloud-sun';
  import QrCodeIcon from '@lucide/svelte/icons/qr-code';

  let { children } = $props();

  let usuario = $state<string | null>(null);
  let status = $state<string | null>(null);
  let busy = $state(false);

  const TITLES: Record<string, string> = { '/': 'Resumen', '/avisos': 'Avisos y Gantt', '/alertas': 'Alertas y reclamos', '/agentes': 'Equipo de agentes', '/bitacora': 'Bitácora y configuración' };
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

  async function openApproval() {
    try {
      const r = await adminJson<{ proposals: { approve_url: string }[] }>('/api/admin/proposals');
      if (r?.proposals[0]) window.open(r.proposals[0].approve_url, '_blank');
      else if (r) status = 'No hay propuestas pendientes';
    } catch (e) {
      status = `Error: ${e instanceof Error ? e.message : String(e)}`;
    }
  }
</script>

{#if usuario}
  <Sidebar.Provider style="--sidebar-width: 16rem; --header-height: 3.5rem;">
    <AppSidebar {usuario} onlogout={logout} />
    <Sidebar.Inset>
      <header class="sticky top-0 z-10 flex h-(--header-height) shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur lg:px-6">
        <Sidebar.Trigger class="-ml-1" />
        <Separator orientation="vertical" class="mx-2 data-[orientation=vertical]:h-4" />
        <h1 class="font-display text-lg font-semibold">{title}</h1>
        {#if status}<p class="text-muted-foreground ml-2 truncate text-sm" role="status">{status}</p>{/if}
        <div class="ml-auto">
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              {#snippet child({ props })}
                <Button {...props} size="sm" disabled={busy}><PlayIcon />Acciones de demo</Button>
              {/snippet}
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" class="w-60">
              <DropdownMenu.Label>Agente</DropdownMenu.Label>
              <DropdownMenu.Item onclick={() => act('/api/admin/run/weekly', 'Agente revisando avisos de la semana')}><CalendarSearchIcon />Revisión semanal</DropdownMenu.Item>
              <DropdownMenu.Item onclick={() => act('/api/admin/run/daily', 'Agente enviando medidas del día')}><SunriseIcon />Plan del día</DropdownMenu.Item>
              <DropdownMenu.Item onclick={() => act('/api/admin/run/trends', 'Agente analizando tendencias de ruido')}><TrendingUpIcon />Analizar tendencias</DropdownMenu.Item>
              <DropdownMenu.Item onclick={() => act('/api/admin/run/clima', 'Agente de clima ajustando el plan del día')}><CloudSunIcon /><span>Revisar clima</span></DropdownMenu.Item>
              <DropdownMenu.Item onclick={() => window.open('/qr-comunidad.svg', '_blank')}><QrCodeIcon /><span>QR para vecinos</span></DropdownMenu.Item>
              <DropdownMenu.Item onclick={openApproval}><CheckCheckIcon />Abrir aprobación pendiente</DropdownMenu.Item>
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
      <div class="flex flex-1 flex-col gap-4 p-4 lg:gap-6 lg:p-6">
        {@render children()}
      </div>
    </Sidebar.Inset>
  </Sidebar.Provider>
{/if}
