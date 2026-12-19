<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import AgentDrawer from '#lib/components/AgentDrawer.svelte';
  import DteView from '#lib/components/DteView.svelte';
  import PortonView from '#lib/components/PortonView.svelte';
  import ProveedoresView from '#lib/components/ProveedoresView.svelte';
  import TopBar from '#lib/components/TopBar.svelte';
  import YoloCameraView from '#lib/components/YoloCameraView.svelte';
  import type { DashboardData, RoutingStatus } from '#lib/types.ts';

  type TabId = 'porton' | 'dte' | 'proveedores' | 'camara';

  const TOKEN_KEY = 'obrapulse_admin_token';

  let activeTab = $state<TabId>('porton');
  let dashboard = $state<DashboardData | null>(null);
  let routing = $state<RoutingStatus | null>(null);
  let loading = $state(true);
  let loadError = $state<string | null>(null);
  let drawerOpen = $state(false);
  let busyAction = $state<string | null>(null);

  let adminToken = $state('');
  let tokenModalOpen = $state(false);
  let tokenDraft = $state('');
  let pendingAdminAction = $state<'replay' | 'reset' | null>(null);

  let toast = $state<{ msg: string; kind: 'ok' | 'err' } | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let pollTimer: ReturnType<typeof setInterval> | null = null;

  function showToast(msg: string, kind: 'ok' | 'err' = 'ok') {
    toast = { msg, kind };
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toast = null;
    }, 3600);
  }

  async function fetchDashboard() {
    try {
      const res = await fetch('/api/dashboard');
      const data = (await res.json()) as Partial<DashboardData> & { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        loadError = data.error ?? 'No se pudo cargar /api/dashboard';
        return;
      }
      dashboard = data as DashboardData;
      loadError = null;
    } catch {
      loadError = 'API no responde en /api/dashboard';
    } finally {
      loading = false;
    }
  }

  async function fetchRouting() {
    try {
      const res = await fetch('/api/agents/routing');
      const data = (await res.json()) as Partial<RoutingStatus> & { ok?: boolean };
      if (res.ok && data.ok) routing = data as RoutingStatus;
    } catch {
      // Non-fatal badge metadata
    }
  }

  async function tickReplaySilent() {
    try {
      await fetch('/api/replay/tick', { method: 'POST' });
    } catch {
      // Ignore transient poll errors
    }
  }

  async function handleTickReplay() {
    if (busyAction) return;
    busyAction = 'tick';
    try {
      const res = await fetch('/api/replay/tick', { method: 'POST' });
      const data = (await res.json()) as { ok?: boolean; active?: boolean; progress?: number; total?: number };
      if (res.ok && data.ok) {
        showToast(
          data.active
            ? `GPS actualizado: ${data.progress ?? 0}/${data.total ?? 0} puntos`
            : 'No hay replay activo',
          'ok'
        );
      }
      await fetchDashboard();
    } catch {
      showToast('Error al avanzar el replay GPS', 'err');
    } finally {
      busyAction = null;
    }
  }

  function promptAdminToken(action: 'replay' | 'reset' | null = null) {
    tokenDraft = adminToken;
    pendingAdminAction = action;
    tokenModalOpen = true;
  }

  function saveAdminToken() {
    adminToken = tokenDraft.trim();
    if (typeof sessionStorage !== 'undefined') {
      if (adminToken) sessionStorage.setItem(TOKEN_KEY, adminToken);
      else sessionStorage.removeItem(TOKEN_KEY);
    }
    tokenModalOpen = false;
    const next = pendingAdminAction;
    pendingAdminAction = null;
    showToast(adminToken ? 'ADMIN_TOKEN guardado en esta sesión' : 'ADMIN_TOKEN eliminado', 'ok');
    if (next === 'replay') void handleStartReplay();
    if (next === 'reset') void handleResetDemo();
  }

  async function handleStartReplay() {
    if (busyAction) return;
    if (!adminToken) {
      promptAdminToken('replay');
      return;
    }
    busyAction = 'replay';
    try {
      const res = await fetch('/api/replay/start', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ route: 'late-rebar', speed: 120 }),
      });
      if (res.status === 401 || res.status === 503) {
        showToast('Token inválido o ADMIN_TOKEN no configurado en Worker', 'err');
        promptAdminToken('replay');
        return;
      }
      const data = (await res.json()) as { ok?: boolean; total?: number; error?: string };
      if (!res.ok || !data.ok) {
        showToast(data.error ?? 'No se pudo iniciar el replay GPS', 'err');
        return;
      }
      showToast(`Replay late-rebar iniciado (${data.total ?? 0} puntos, velocidad 120x)`, 'ok');
      await tickReplaySilent();
      await fetchDashboard();
    } catch {
      showToast('Error de red al iniciar replay GPS', 'err');
    } finally {
      busyAction = null;
    }
  }

  async function handleResetDemo() {
    if (busyAction) return;
    if (!adminToken) {
      promptAdminToken('reset');
      return;
    }
    busyAction = 'reset';
    try {
      const res = await fetch('/api/reset', {
        method: 'POST',
        headers: { authorization: `Bearer ${adminToken}` },
      });
      if (res.status === 401 || res.status === 503) {
        showToast('Token inválido o ADMIN_TOKEN no configurado en Worker', 'err');
        promptAdminToken('reset');
        return;
      }
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        showToast(data.error ?? 'No se pudo resetear la demo', 'err');
        return;
      }
      showToast('Demo restaurada al estado inicial limpio', 'ok');
      await fetchDashboard();
    } catch {
      showToast('Error de red al resetear demo', 'err');
    } finally {
      busyAction = null;
    }
  }

  onMount(() => {
    if (typeof sessionStorage !== 'undefined') {
      adminToken = sessionStorage.getItem(TOKEN_KEY) ?? '';
    }
    void fetchRouting();
    void fetchDashboard();

    pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (dashboard?.replay && dashboard.replay.next_index < dashboard.replay.total) {
        void tickReplaySilent().then(fetchDashboard);
      } else {
        void fetchDashboard();
      }
    }, 3000);
  });

  onDestroy(() => {
    if (pollTimer) clearInterval(pollTimer);
    if (toastTimer) clearTimeout(toastTimer);
  });

  const pendingCount = $derived(
    (dashboard?.proposals ?? []).filter((p) => p.status === 'pending').length
  );
  const alertSuppliersCount = $derived(
    (dashboard?.suppliers ?? []).filter((s) => {
      const t = s.on_time + s.late;
      return t > 0 && (s.on_time / t) * 100 < 85;
    }).length
  );
</script>

<div class="app-shell">
  <TopBar
    {dashboard}
    {routing}
    {busyAction}
    hasAdminToken={Boolean(adminToken)}
    onStartReplay={handleStartReplay}
    onTickReplay={handleTickReplay}
    onResetDemo={handleResetDemo}
    onOpenDrawer={() => (drawerOpen = true)}
    onOpenTokenModal={() => promptAdminToken(null)}
  />

  <nav class="tabs" aria-label="Vistas principales de ObraPulse">
    <button
      type="button"
      class="tab-btn {activeTab === 'porton' ? 'active' : ''}"
      onclick={() => (activeTab = 'porton')}
    >
      Portón Hoy
      {#if pendingCount > 0}
        <span class="badge badge-amber">{pendingCount}</span>
      {/if}
    </button>

    <button
      type="button"
      class="tab-btn {activeTab === 'dte' ? 'active' : ''}"
      onclick={() => (activeTab = 'dte')}
    >
      Guía DTE 52
    </button>

    <button
      type="button"
      class="tab-btn {activeTab === 'proveedores' ? 'active' : ''}"
      onclick={() => (activeTab = 'proveedores')}
    >
      Proveedores &amp; OTIF
      {#if alertSuppliersCount > 0}
        <span class="badge badge-rose">{alertSuppliersCount} alerta{alertSuppliersCount > 1 ? 's' : ''}</span>
      {/if}
    </button>

    <button
      type="button"
      class="tab-btn {activeTab === 'camara' ? 'active' : ''}"
      onclick={() => (activeTab = 'camara')}
    >
      Cámara Portón (YOLO)
    </button>
  </nav>

  {#if loading && !dashboard}
    <div class="panel" style="text-align:center;padding:40px;color:#94a3b8;">
      Conectando con ObraPulse (Cloudflare Worker + D1)…
    </div>
  {:else if loadError && !dashboard}
    <div class="panel" style="text-align:center;padding:40px;color:#fda4af;">
      <strong>{loadError}</strong>
      <div style="margin-top:12px;">
        <button type="button" class="btn btn-amber btn-sm" onclick={fetchDashboard}>Reintentar</button>
      </div>
    </div>
  {:else if dashboard}
    {#if activeTab === 'porton'}
      <PortonView
        {dashboard}
        gmailConfigured={Boolean(routing?.configured.gmail)}
        onToast={showToast}
        onRefresh={fetchDashboard}
      />
    {:else if activeTab === 'dte'}
      <DteView {dashboard} onToast={showToast} onRefresh={fetchDashboard} />
    {:else if activeTab === 'camara'}
      <YoloCameraView
        {adminToken}
        onToast={showToast}
        onRequestToken={() => promptAdminToken(null)}
        onRefresh={fetchDashboard}
      />
    {:else}
      <ProveedoresView {dashboard} />
    {/if}
  {/if}
</div>

<AgentDrawer
  open={drawerOpen}
  events={dashboard?.events ?? []}
  onClose={() => (drawerOpen = false)}
/>

{#if tokenModalOpen}
  <div class="modal-backdrop">
    <div class="modal-card">
      <h2 style="margin:0 0 6px;font-size:17px;color:#fff;">Configurar ADMIN_TOKEN</h2>
      <p style="margin:0 0 14px;font-size:12.5px;color:#94a3b8;line-height:1.45;">
        Se guarda solo en <code>sessionStorage</code> del navegador para proteger <code>POST /api/replay/start</code> y <code>POST /api/reset</code>.
      </p>
      <input
        type="password"
        class="input"
        placeholder="Ingresa ADMIN_TOKEN"
        bind:value={tokenDraft}
        onkeydown={(ev) => {
          if (ev.key === 'Enter') saveAdminToken();
        }}
      />
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;">
        <button type="button" class="btn btn-ghost btn-sm" onclick={() => (tokenModalOpen = false)}>Cancelar</button>
        <button type="button" class="btn btn-amber btn-sm" onclick={saveAdminToken}>Guardar token</button>
      </div>
    </div>
  </div>
{/if}

{#if toast}
  <div class="toast {toast.kind}">{toast.msg}</div>
{/if}
