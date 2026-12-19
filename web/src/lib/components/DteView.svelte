<script lang="ts">
  import type { DashboardData, DteInspectResult } from '../types.ts';

  let {
    dashboard,
    onToast,
    onRefresh,
  }: {
    dashboard: DashboardData;
    onToast: (msg: string, kind?: 'ok' | 'err') => void;
    onRefresh: () => void;
  } = $props();

  let selectedOrderId = $state('OC-1001');
  let previewUrl = $state<string | null>(null);
  let busy = $state(false);
  let result = $state<DteInspectResult | null>(null);

  async function inspectBase64(base64: string, mimeType: string, dataUrl: string) {
    busy = true;
    previewUrl = dataUrl;
    result = null;
    try {
      const res = await fetch('/api/dte/inspect', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          order_id: selectedOrderId,
          image_base64: base64,
          mime_type: mimeType,
        }),
      });
      const data = (await res.json()) as Partial<DteInspectResult> & { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        onToast(data.error ?? 'Error inspeccionando Guía DTE 52', 'err');
        return;
      }
      result = data as DteInspectResult;
      onToast(`Guía DTE 52 analizada por ${data.provider === 'gemini' ? 'Gemini Vision' : 'Claude Vision'}`, 'ok');
      onRefresh();
    } catch {
      onToast('Error de red al inspeccionar Guía DTE 52', 'err');
    } finally {
      busy = false;
    }
  }

  async function runSampleDte() {
    if (busy) return;
    busy = true;
    try {
      const sampleRes = await fetch('/api/dte/sample');
      const sample = (await sampleRes.json()) as {
        ok?: boolean;
        image_base64?: string;
        mime_type?: string;
        image_data_url?: string;
      };
      if (!sampleRes.ok || !sample.ok || !sample.image_base64 || !sample.mime_type || !sample.image_data_url) {
        onToast('No se pudo generar la Guía DTE 52 de muestra', 'err');
        busy = false;
        return;
      }
      await inspectBase64(sample.image_base64, sample.mime_type, sample.image_data_url);
    } catch {
      onToast('Error cargando la guía de muestra', 'err');
      busy = false;
    }
  }

  function handleFileChange(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result ?? '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const mime = file.type === 'image/jpeg' || file.type === 'image/webp' ? file.type : 'image/png';
      await inspectBase64(base64, mime, dataUrl);
      input.value = '';
    };
    reader.readAsDataURL(file);
  }

  function verdictBadge(verdict: string): string {
    if (verdict === 'ACEPTADO') return 'badge-emerald';
    if (verdict === 'ACEPTADO_CON_REPARO') return 'badge-amber';
    return 'badge-rose';
  }
</script>

<section class="panel" style="margin-bottom:14px;">
  <div class="panel-header" style="flex-wrap:wrap;">
    <div>
      <h2 class="panel-title">Portero Digital DTE 52 — Res. Ex. SII Nº 144</h2>
      <p class="panel-sub">Extrae folio, patente, chofer, RUT transportista e ítems con Gemini Vision y los cruza contra la OC</p>
    </div>
    <span class="badge badge-amber">SII Res. Ex. 144</span>
  </div>

  <div class="controls-row">
    <div style="min-width:190px;">
      <label for="dte-order" style="display:block;font-size:11px;color:#64748b;font-weight:700;text-transform:uppercase;margin-bottom:4px;">Orden de compra</label>
      <select id="dte-order" class="input" bind:value={selectedOrderId}>
        {#each dashboard.orders as o}
          <option value={o.id}>{o.id} — {o.material}</option>
        {/each}
      </select>
    </div>

    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;">
      <button type="button" class="btn btn-amber" disabled={busy} onclick={runSampleDte}>
        {busy ? 'Analizando con Gemini Vision…' : 'Probar con Guía DTE 52 de Muestra (Faltante 12,5%)'}
      </button>

      <label class="btn btn-ghost" style="cursor:pointer;">
        Subir foto real de guía
        <input type="file" accept="image/png,image/jpeg,image/webp" style="display:none;" onchange={handleFileChange} disabled={busy} />
      </label>
    </div>
  </div>
</section>

<div class="grid-2">
  <section class="panel">
    <div class="panel-header">
      <h3 class="panel-title">Vista Previa de Guía Escaneada</h3>
      {#if result}
        <span class="badge badge-sky">{result.model}</span>
      {/if}
    </div>
    {#if previewUrl}
      <img src={previewUrl} alt="Guía de Despacho Electrónica DTE 52" class="dte-img" />
    {:else}
      <div class="empty-img">
        Sube una fotografía real o presiona <strong>"Probar con Guía DTE 52 de Muestra"</strong> para validar la conciliación automática (105 vs 120 paquetes).
      </div>
    {/if}
  </section>

  <section class="panel">
    <div class="panel-header">
      <h3 class="panel-title">Conciliación: Gemini Vision (SII 144) vs OC</h3>
      {#if result}
        <span class="badge {verdictBadge(result.reconciliation.verdict)}">
          {result.reconciliation.verdict.replaceAll('_', ' ')}
        </span>
      {/if}
    </div>

    {#if !result}
      <div class="empty-img">Aún no hay inspección en esta sesión.</div>
    {:else}
      {@const ext = result.extracted}
      {@const rec = result.reconciliation}
      {@const hasDiff = rec.deviation_pct > 2}

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Campo SII 144</th>
              <th>Extraído por Gemini Vision</th>
              <th>OC Esperada</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Folio DTE 52</strong></td>
              <td>{ext.folio_dte || '—'}</td>
              <td>{rec.order_id}</td>
            </tr>
            <tr>
              <td><strong>Patente</strong></td>
              <td><span class="plate-pill">{ext.patente || '—'}</span></td>
              <td>Verificada en portón</td>
            </tr>
            <tr>
              <td><strong>Chofer / RUT</strong></td>
              <td>{ext.chofer_nombre || '—'} ({ext.chofer_rut || '—'})</td>
              <td>Res. Ex. SII 144</td>
            </tr>
            <tr>
              <td><strong>RUT Transportista</strong></td>
              <td>{ext.rut_transportista || '—'}</td>
              <td>Obligatorio SII</td>
            </tr>
            <tr>
              <td><strong>Fecha emisión</strong></td>
              <td>{ext.fecha_emision || '—'}</td>
              <td>Hoy</td>
            </tr>
            <tr>
              <td><strong>Material</strong></td>
              <td>{ext.items?.[0]?.descripcion ?? '—'}</td>
              <td>{rec.expected_material}</td>
            </tr>
            <tr class={hasDiff ? 'diff-row' : ''}>
              <td><strong>Cantidad</strong></td>
              <td><strong>{rec.delivered_qty} {rec.delivered_unit}</strong></td>
              <td>
                <strong>{rec.expected_qty} {rec.expected_unit}</strong>
                {#if hasDiff}
                  <span class="badge badge-rose" style="margin-left:6px;">
                    {rec.diff_qty > 0 ? `+${rec.diff_qty}` : rec.diff_qty} ({rec.deviation_pct}%)
                  </span>
                {/if}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {#if hasDiff}
        <div class="reparo-note">
          <strong>Discrepancia detectada ({rec.deviation_pct}%):</strong> En operación real se enruta reclamo directo a
          <em>Operaciones / Post-venta</em> (sin pasar por vendedor comercial, SLA 24 h) y requiere validación humana.
        </div>
      {/if}
    {/if}
  </section>
</div>

<style>
  .controls-row {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
  }
  .dte-img {
    width: 100%;
    height: auto;
    border-radius: 10px;
    border: 1px solid #334155;
    background: #fff;
    display: block;
  }
  .empty-img {
    min-height: 220px;
    border-radius: 10px;
    border: 1px dashed #334155;
    background: #020617;
    color: #94a3b8;
    font-size: 13px;
    padding: 20px;
    display: flex;
    align-items: center;
    justify-content: center;
    text-align: center;
    line-height: 1.5;
  }
  .plate-pill {
    display: inline-block;
    padding: 2px 8px;
    border-radius: 5px;
    background: #f8fafc;
    color: #020617;
    font-weight: 800;
    font-family: ui-monospace, monospace;
    letter-spacing: 0.06em;
  }
  .reparo-note {
    margin-top: 12px;
    padding: 11px 13px;
    border-radius: 10px;
    background: rgba(244, 63, 94, 0.12);
    border: 1px solid rgba(244, 63, 94, 0.45);
    color: #fecdd3;
    font-size: 12.5px;
    line-height: 1.45;
  }
</style>
