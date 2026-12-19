<script lang="ts">
  import type { DashboardData, RoutingStatus } from '../types.ts';
  import { formatHHMM } from '../types.ts';

  let {
    dashboard,
    routing,
    busyAction,
    hasAdminToken,
    onStartReplay,
    onTickReplay,
    onResetDemo,
    onOpenDrawer,
    onOpenTokenModal,
  }: {
    dashboard: DashboardData | null;
    routing: RoutingStatus | null;
    busyAction: string | null;
    hasAdminToken: boolean;
    onStartReplay: () => void;
    onTickReplay: () => void;
    onResetDemo: () => void;
    onOpenDrawer: () => void;
    onOpenTokenModal: () => void;
  } = $props();

  const totalOrders = $derived(dashboard?.orders.length ?? 0);
  const atRiskOrders = $derived(
    (dashboard?.restrictions ?? []).filter((r) => r.status === 'at_risk').length
  );
  const pendingProposals = $derived(
    (dashboard?.proposals ?? []).filter((p) => p.status === 'pending').length
  );
  const hhAtRisk = $derived(() => {
    if (!dashboard) return 0;
    const riskSet = new Set(
      dashboard.restrictions.filter((r) => r.status === 'at_risk').map((r) => r.order_id)
    );
    return dashboard.orders
      .filter((o) => riskSet.has(o.id))
      .reduce((acc, o) => acc + (o.hh_at_risk_per_hour ?? 0), 0);
  });
  const cutoffLocal = $derived(formatHHMM(dashboard?.site?.unload_cutoff));
  const replay = $derived(dashboard?.replay ?? null);
  const replayPct = $derived(
    replay && replay.total > 0 ? Math.min(100, Math.round((replay.next_index / replay.total) * 100)) : 0
  );
</script>

<header class="topbar">
  <div class="brand-row">
    <div class="brand-left">
      <div class="logo-mark" aria-hidden="true">OP</div>
      <div>
        <div class="title-line">
          <h1 class="brand-title">ObraPulse</h1>
          <span class="badge badge-amber">Track 02: Agentes para la Obra</span>
          {#if routing}
            <span class="badge {routing.configured.claude ? 'badge-emerald' : 'badge-sky'}">
              Router IA:
              {routing.configured.claude ? 'Claude' : 'Gemini Fallback'}
              +
              {routing.configured.gemini ? 'Gemini Vision' : 'Sin Visión'}
            </span>
          {/if}
        </div>
        <div class="brand-sub">
          {dashboard?.site?.name ?? 'Cargando obra…'} · Corte municipal descarga:
          <strong style="color:#fda4af">{cutoffLocal} hrs</strong>
          {#if replay}
            · <span style="color:#fbbf24">Replay GPS {replay.next_index}/{replay.total} ({replayPct}%)</span>
          {/if}
        </div>
      </div>
    </div>

    <div class="actions">
      <button
        type="button"
        class="btn btn-amber btn-sm"
        disabled={busyAction !== null}
        onclick={onStartReplay}
      >
        {busyAction === 'replay' ? 'Iniciando…' : 'Iniciar Replay GPS'}
      </button>
      {#if replay && replay.next_index < replay.total}
        <button
          type="button"
          class="btn btn-sm"
          disabled={busyAction !== null}
          onclick={onTickReplay}
        >
          Avanzar GPS
        </button>
      {/if}
      <button
        type="button"
        class="btn btn-rose btn-sm"
        disabled={busyAction !== null}
        onclick={onResetDemo}
      >
        {busyAction === 'reset' ? 'Reseteando…' : 'Resetear Demo'}
      </button>
      <button
        type="button"
        class="btn btn-ghost btn-sm"
        title="Configurar ADMIN_TOKEN en sessionStorage"
        onclick={onOpenTokenModal}
      >
        {hasAdminToken ? '🔑 Token OK' : '🔑 Token'}
      </button>
      <button type="button" class="btn btn-sm" onclick={onOpenDrawer}>
        Bitácora IA
        <span class="count-pill">{dashboard?.events.length ?? 0}</span>
      </button>
    </div>
  </div>

  <div class="kpi-grid">
    <div class="kpi-card">
      <span class="kpi-label">Órdenes Hoy</span>
      <span class="kpi-val">{totalOrders}</span>
      <span class="kpi-hint">Restricciones Last Planner</span>
    </div>
    <div class="kpi-card">
      <span class="kpi-label">En Riesgo</span>
      <span class="kpi-val {atRiskOrders > 0 ? 'rose' : 'emerald'}">{atRiskOrders}</span>
      <span class="kpi-hint">{atRiskOrders > 0 ? 'Atraso supera margen' : 'Operación al día'}</span>
    </div>
    <div class="kpi-card">
      <span class="kpi-label">Propuestas Pendientes</span>
      <span class="kpi-val {pendingProposals > 0 ? 'amber' : ''}">{pendingProposals}</span>
      <span class="kpi-hint">Requieren aprobación POST</span>
    </div>
    <div class="kpi-card">
      <span class="kpi-label">HH / h en Riesgo</span>
      <span class="kpi-val {hhAtRisk() > 0 ? 'rose' : 'emerald'}">{hhAtRisk()}</span>
      <span class="kpi-hint">Cuadrillas protegidas</span>
    </div>
  </div>
</header>

<style>
  .topbar {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .brand-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    flex-wrap: wrap;
  }
  .brand-left {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .logo-mark {
    width: 44px;
    height: 44px;
    border-radius: 12px;
    background: linear-gradient(135deg, #f59e0b, #d97706);
    color: #020617;
    font-weight: 900;
    font-size: 16px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    box-shadow: 0 8px 20px rgba(245, 158, 11, 0.25);
  }
  .title-line {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .brand-title {
    margin: 0;
    font-size: 22px;
    font-weight: 800;
    color: #fff;
    letter-spacing: -0.02em;
  }
  .brand-sub {
    margin-top: 3px;
    font-size: 12.5px;
    color: #94a3b8;
  }
  .actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .count-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 20px;
    height: 18px;
    padding: 0 5px;
    border-radius: 999px;
    background: #334155;
    color: #fbbf24;
    font-size: 11px;
    font-weight: 800;
  }
</style>
