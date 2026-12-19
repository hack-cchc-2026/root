<script lang="ts">
  import type { DashboardData } from '../types.ts';
  import { formatTimeWithSec } from '../types.ts';

  let { dashboard }: { dashboard: DashboardData } = $props();

  function pct(onTime: number, late: number): number {
    const total = onTime + late;
    return total > 0 ? Math.round((onTime / total) * 1000) / 10 : 0;
  }
</script>

<section class="panel" style="margin-bottom:14px;">
  <div class="panel-header">
    <div>
      <h2 class="panel-title">Scorecard de Proveedores y Aprendizaje B9</h2>
      <p class="panel-sub">Cada rechazo en /approve/:token sube <code>alert_margin_min</code> (+5 min, tope 30). Puntualidad &lt; 85% activa alerta preventiva.</p>
    </div>
    <span class="badge badge-amber">Umbral alerta: 85%</span>
  </div>

  <div class="table-wrap">
    <table class="data-table">
      <thead>
        <tr>
          <th>Proveedor</th>
          <th>Entregas</th>
          <th>A tiempo</th>
          <th>Atrasadas</th>
          <th>Puntualidad %</th>
          <th>Margen B9</th>
          <th>Estado</th>
        </tr>
      </thead>
      <tbody>
        {#each dashboard.suppliers as s}
          {@const score = pct(s.on_time, s.late)}
          {@const total = s.on_time + s.late}
          {@const alert = score < 85}
          <tr>
            <td>
              <div style="font-weight:700;color:#fff;">{s.name}</div>
              <div style="font-size:11.5px;color:#64748b;">{s.email}</div>
            </td>
            <td>{total}</td>
            <td style="color:#6ee7b7;font-weight:700;">{s.on_time}</td>
            <td style="color:#fda4af;font-weight:700;">{s.late}</td>
            <td>
              <div style="display:flex;align-items:center;gap:10px;">
                <div class="progress-track">
                  <div
                    class="progress-fill"
                    style="width:{score}%;background:{alert ? '#f43f5e' : '#10b981'};"
                  ></div>
                </div>
                <strong style="color:{alert ? '#fda4af' : '#6ee7b7'};">{score.toFixed(1)}%</strong>
              </div>
            </td>
            <td>
              <span class="badge badge-sky">{s.alert_margin_min} min</span>
            </td>
            <td>
              {#if alert}
                <span class="badge badge-rose">ALERTA PREVENTIVA (&lt;85%)</span>
              {:else}
                <span class="badge badge-emerald">CONFIABLE</span>
              {/if}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</section>

<section class="panel">
  <div class="panel-header">
    <div>
      <h3 class="panel-title">Historial de Llegadas (arrivals)</h3>
      <p class="panel-sub">Registros reales de cumplimiento guardados en D1</p>
    </div>
    <span class="badge badge-slate">{dashboard.arrivals.length} registros</span>
  </div>

  {#if dashboard.arrivals.length === 0}
    <div style="padding:18px;text-align:center;color:#94a3b8;font-size:13px;background:#020617;border-radius:10px;border:1px dashed #334155;">
      Todavía no hay llegadas registradas en <code>arrivals</code>.
    </div>
  {:else}
    <div class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Hora</th>
            <th>Orden</th>
            <th>Camión</th>
            <th>Proveedor</th>
            <th>Desvío</th>
            <th>Resultado</th>
          </tr>
        </thead>
        <tbody>
          {#each dashboard.arrivals as a}
            <tr>
              <td>{formatTimeWithSec(a.ts)}</td>
              <td><strong>{a.order_id ?? '—'}</strong></td>
              <td>{a.truck_id}</td>
              <td>{a.supplier_name ?? '—'}</td>
              <td style="color:{a.delay_min > 0 ? '#fda4af' : '#6ee7b7'};font-weight:700;">
                {a.delay_min > 0 ? `+${a.delay_min}` : a.delay_min} min
              </td>
              <td>
                <span class="badge {a.on_time ? 'badge-emerald' : 'badge-rose'}">
                  {a.on_time ? 'A TIEMPO' : 'ATRASADO'}
                </span>
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    </div>
  {/if}
</section>
