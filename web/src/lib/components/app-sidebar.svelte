<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { adminJson, poll } from '#lib/admin.ts';
  import * as Sidebar from '#lib/components/ui/sidebar/index.js';
  import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
  import LayoutDashboardIcon from '@lucide/svelte/icons/layout-dashboard';
  import CalendarRangeIcon from '@lucide/svelte/icons/calendar-range';
  import SirenIcon from '@lucide/svelte/icons/siren';
  import ScrollTextIcon from '@lucide/svelte/icons/scroll-text';
  import BotIcon from '@lucide/svelte/icons/bot';
  import CheckCheckIcon from '@lucide/svelte/icons/check-check';
  import ListChecksIcon from '@lucide/svelte/icons/list-checks';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import Volume2Icon from '@lucide/svelte/icons/volume-2';
  import UserIcon from '@lucide/svelte/icons/user-round';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import LogOutIcon from '@lucide/svelte/icons/log-out';

  let { usuario, onlogout }: { usuario: string; onlogout: () => void } = $props();

  // Jefe de obra: lo que decide y revisa en el día. Administración: agentes, contactos, umbrales y bitácora técnica.
  const GROUPS = [
    {
      label: 'Jefe de obra',
      items: [
        { href: '/', label: 'Resumen', icon: LayoutDashboardIcon },
        { href: '/aprobaciones', label: 'Aprobaciones', icon: CheckCheckIcon },
        { href: '/tareas', label: 'Tareas del día', icon: ListChecksIcon },
        { href: '/avisos', label: 'Avisos y Gantt', icon: CalendarRangeIcon },
        { href: '/alertas', label: 'Alertas y reclamos', icon: SirenIcon },
        { href: '/reportes', label: 'Reportes', icon: FileTextIcon },
      ],
    },
    {
      label: 'Administración',
      items: [
        { href: '/agentes', label: 'Agentes', icon: BotIcon },
        { href: '/bitacora', label: 'Bitácora y config', icon: ScrollTextIcon },
      ],
    },
  ];
  // Pendientes del jefe de obra, visibles desde cualquier pestaña (no hay correo de aprobación).
  let pending = $state(0);
  onMount(() =>
    poll(async () => {
      const r = await adminJson<{ proposals: unknown[] }>('/api/admin/proposals').catch(() => null);
      if (r) pending = r.proposals.length;
    }, 10000),
  );
  const active = (href: string) => (href === '/' ? page.url.pathname === '/' : page.url.pathname.startsWith(href));
</script>

<Sidebar.Root collapsible="offcanvas">
  <Sidebar.Header>
    <Sidebar.Menu>
      <Sidebar.MenuItem>
        <Sidebar.MenuButton size="lg" class="data-[slot=sidebar-menu-button]:p-1.5!">
          {#snippet child({ props })}
            <a href="/" {...props}>
              <span class="bg-graphite flex size-8 items-center justify-center rounded-md text-white"><Volume2Icon class="size-4!" /></span>
              <span class="flex flex-col leading-tight">
                <span class="font-display text-base font-semibold">Ruido y vecinos</span>
                <span class="text-muted-foreground text-xs">Mirador Los Aromos</span>
              </span>
            </a>
          {/snippet}
        </Sidebar.MenuButton>
      </Sidebar.MenuItem>
    </Sidebar.Menu>
  </Sidebar.Header>

  <Sidebar.Content>
    {#each GROUPS as group (group.label)}
      <Sidebar.Group>
        <Sidebar.GroupLabel>{group.label}</Sidebar.GroupLabel>
        <Sidebar.GroupContent>
          <Sidebar.Menu>
            {#each group.items as item (item.href)}
              <Sidebar.MenuItem>
                <Sidebar.MenuButton isActive={active(item.href)} tooltipContent={item.label}>
                  {#snippet child({ props })}
                    <a href={item.href} {...props}>
                      <item.icon />
                      <span>{item.label}</span>
                    </a>
                  {/snippet}
                </Sidebar.MenuButton>
                {#if item.href === '/aprobaciones' && pending}<Sidebar.MenuBadge class="bg-warn text-graphite" aria-label="{pending} por aprobar">{pending}</Sidebar.MenuBadge>{/if}
              </Sidebar.MenuItem>
            {/each}
          </Sidebar.Menu>
        </Sidebar.GroupContent>
      </Sidebar.Group>
    {/each}
  </Sidebar.Content>

  <Sidebar.Footer>
    <Sidebar.Menu>
      <Sidebar.MenuItem>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            {#snippet child({ props })}
              <Sidebar.MenuButton size="lg" {...props}>
                <span class="bg-muted flex size-8 items-center justify-center rounded-md"><UserIcon class="size-4!" /></span>
                <span class="flex flex-1 flex-col text-left leading-tight">
                  <span class="truncate font-medium">{usuario}</span>
                  <span class="text-muted-foreground truncate text-xs">Administrador</span>
                </span>
                <EllipsisVerticalIcon class="ml-auto" />
              </Sidebar.MenuButton>
            {/snippet}
          </DropdownMenu.Trigger>
          <DropdownMenu.Content side="top" align="start" class="w-(--bits-dropdown-menu-anchor-width) min-w-48">
            <DropdownMenu.Item onclick={onlogout}>
              <LogOutIcon />
              Cerrar sesión
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      </Sidebar.MenuItem>
    </Sidebar.Menu>
  </Sidebar.Footer>
</Sidebar.Root>
