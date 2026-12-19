<script lang="ts">
  import { page } from '$app/state';
  import * as Sidebar from '#lib/components/ui/sidebar/index.js';
  import * as DropdownMenu from '#lib/components/ui/dropdown-menu/index.js';
  import LayoutDashboardIcon from '@lucide/svelte/icons/layout-dashboard';
  import CalendarRangeIcon from '@lucide/svelte/icons/calendar-range';
  import SirenIcon from '@lucide/svelte/icons/siren';
  import ScrollTextIcon from '@lucide/svelte/icons/scroll-text';
  import UsersIcon from '@lucide/svelte/icons/users';
  import Volume2Icon from '@lucide/svelte/icons/volume-2';
  import UserIcon from '@lucide/svelte/icons/user-round';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import LogOutIcon from '@lucide/svelte/icons/log-out';

  let { usuario, onlogout }: { usuario: string; onlogout: () => void } = $props();

  const NAV = [
    { href: '/', label: 'Resumen', icon: LayoutDashboardIcon },
    { href: '/avisos', label: 'Avisos y Gantt', icon: CalendarRangeIcon },
    { href: '/alertas', label: 'Alertas y reclamos', icon: SirenIcon },
    { href: '/comunidades', label: 'Comunidades', icon: UsersIcon },
    { href: '/bitacora', label: 'Bitácora y config', icon: ScrollTextIcon },
  ];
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
    <Sidebar.Group>
      <Sidebar.GroupLabel>Obra</Sidebar.GroupLabel>
      <Sidebar.GroupContent>
        <Sidebar.Menu>
          {#each NAV as item (item.href)}
            <Sidebar.MenuItem>
              <Sidebar.MenuButton isActive={active(item.href)} tooltipContent={item.label}>
                {#snippet child({ props })}
                  <a href={item.href} {...props}>
                    <item.icon />
                    <span>{item.label}</span>
                  </a>
                {/snippet}
              </Sidebar.MenuButton>
            </Sidebar.MenuItem>
          {/each}
        </Sidebar.Menu>
      </Sidebar.GroupContent>
    </Sidebar.Group>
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
