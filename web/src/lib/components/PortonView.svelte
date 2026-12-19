<script lang="ts">
  import type { DashboardData, DriverAudioResult } from '../types.ts';
  import { delayMinutes, formatHHMM } from '../types.ts';

  let {
    dashboard,
    gmailConfigured,
    onToast,
    onRefresh,
  }: {
    dashboard: DashboardData;
    gmailConfigured: boolean;
    onToast: (msg: string, kind?: 'ok' | 'err') => void;
    onRefresh: () => void;
  } = $props();

  // Timeline bounds (08:30 to 18:00 Chile local UTC-3)
  const dayStartSec = $derived(() => {
    const firstStart = dashboard.windows[0]?.start_at ?? dashboard.server_now;
    const d = new Date((firstStart - 3 * 3600) * 1000);
    const utcMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000 + 3 * 3600;
    return utcMidnight + 8 * 3600 + 30 * 60;
  });
  const daySpanSec = 9.5 * 3600; // 08:30 -> 18:00

  function pct(unix: number): number {
    const v = ((unix - dayStartSec()) / daySpanSec) * 100;
    return Math.max(0, Math.min(100, v));
  }

  function orderForWindow(winId: number) {
    return dashboard.orders.find((o) => o.window_id === winId) ?? null;
  }

  function truckForOrder(orderId: string) {
    return dashboard.trucks.find((t) => t.order_id === orderId) ?? null;
  }

  function restrictionForOrder(orderId: string) {
    return dashboard.restrictions.find((r) => r.order_id === orderId) ?? null;
  }

  const pendingProposals = $derived(dashboard.proposals.filter((p) => p.status === 'pending'));
  const decidedProposals = $derived(dashboard.proposals.filter((p) => p.status !== 'pending').slice(0, 4));
  const cutoffPct = $derived(dashboard.site?.unload_cutoff ? pct(dashboard.site.unload_cutoff) : null);

  const hourMarks = [9, 10, 11, 12, 13, 14, 15, 16, 17];

  // Driver audio (MediaRecorder -> base64 -> POST /api/driver/audio)
  let recording = $state(false);
  let audioBusy = $state(false);
  let audioVehicleId = $state('PROV-ACE-07');
  let audioResult = $state<DriverAudioResult | null>(null);
  let mediaRecorder: MediaRecorder | null = null;
  let audioChunks: Blob[] = [];

  async function blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result ?? '');
        const idx = result.indexOf(',');
        resolve(idx >= 0 ? result.slice(idx + 1) : result);
      };
      reader.onerror = () => reject(reader.error ?? new Error('No se pudo leer el audio'));
      reader.readAsDataURL(blob);
    });
  }

  async function sendAudioBlob(blob: Blob, mimeType: string) {
    audioBusy = true;
    try {
      const audio_base64 = await blobToBase64(blob);
      const res = await fetch('/api/driver/audio', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ vehicle_id: audioVehicleId, audio_base64, mime_type: mimeType }),
      });
      const data = (await res.json()) as Partial<DriverAudioResult> & { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        onToast(data.error ?? 'Error analizando audio con Gemini', 'err');
        return;
      }
      audioResult = data as DriverAudioResult;
      onToast('Audio del chofer procesado por Gemini', 'ok');
      onRefresh();
    } catch {
      onToast('Error de red al enviar audio del chofer', 'err');
    } finally {
      audioBusy = false;
    }
  }

  async function toggleRecording() {
    if (recording) {
      mediaRecorder?.stop();
      recording = false;
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      onToast('Tu navegador no soporta grabación de audio', 'err');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferred = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const rec = new MediaRecorder(stream, preferred ? { mimeType: preferred } : undefined);
      audioChunks = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunks.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = rec.mimeType.includes('webm') ? 'audio/webm' : 'audio/wav';
        const blob = new Blob(audioChunks, { type: mime });
        await sendAudioBlob(blob, mime);
      };
      mediaRecorder = rec;
      rec.start();
      recording = true;
    } catch {
      onToast('Permiso de micrófono denegado o no disponible', 'err');
    }
  }

  async function handleAudioFile(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const mime = file.type.includes('mp3') || file.name.endsWith('.mp3')
      ? 'audio/mp3'
      : file.type.includes('webm') || file.name.endsWith('.webm')
        ? 'audio/webm'
        : 'audio/wav';
    await sendAudioBlob(file, mime);
    input.value = '';
  }

  function statusBadgeClass(status: string): string {
    if (status === 'at_risk') return 'badge-rose';
    if (status === 'released') return 'badge-emerald';
    return 'badge-sky';
  }

  function statusLabel(status: string): string {
    if (status === 'at_risk') return 'EN RIESGO';
    if (status === 'released') return 'LIBERADA';
    return 'ABIERTA';
  }
</script>

<div class="grid-main">
  <!-- Columna izquierda: Timeline de ventanas + órdenes activas -->
  <div style="display:flex;flex-direction:column;gap:14px;">
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Ventanas Horarias y Grúa Torre</h2>
          <p class="panel-sub">Línea roja = corte municipal de descarga ({formatHHMM(dashboard.site?.unload_cutoff)} hrs)</p>
        </div>
        <span class="badge badge-amber">Hoy · UTC-3</span>
      </div>

      <div class="timeline-wrap">
        <div class="hour-axis">
          {#each hourMarks as hr}
            {@const p = pct(dayStartSec() + (hr - 8.5) * 3600)}
            <span class="hour-tick" style="left:{p}%">{String(hr).padStart(2, '0')}:00</span>
          {/each}
        </div>

        <div class="timeline-track">
          {#if cutoffPct !== null}
            <div class="cutoff-line" style="left:{cutoffPct}%">
              <span class="cutoff-tag">Corte {formatHHMM(dashboard.site?.unload_cutoff)}</span>
            </div>
          {/if}

          {#each dashboard.windows as win}
            {@const ord = orderForWindow(win.id)}
            {@const rest = ord ? restrictionForOrder(ord.id) : null}
            {@const left = pct(win.start_at)}
            {@const width = Math.max(8, pct(win.end_at) - left)}
            <div class="lane">
              <div class="lane-meta">
                <span class="lane-res">{win.resource === 'crane' ? 'Grúa' : 'Portón'} #{win.id}</span>
                <span class="lane-time">{formatHHMM(win.start_at)}–{formatHHMM(win.end_at)}</span>
              </div>
              <div class="lane-rail">
                <div
                  class="win-bar {win.status === 'free' ? 'free' : rest?.status === 'at_risk' ? 'risk' : rest?.status === 'released' ? 'ok' : 'booked'}"
                  style="left:{left}%;width:{width}%"
                  title="{ord ? `${ord.id} · ${ord.material}` : 'Ventana libre'}"
                >
                  {#if ord}
                    <span>{ord.id}</span>
                  {:else}
                    <span>LIBRE</span>
                  {/if}
                </div>
              </div>
            </div>
          {/each}
        </div>
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Órdenes Activas (Restricciones Last Planner)</h2>
          <p class="panel-sub">ETA calculada por Haversine en código puro desde posiciones GPS</p>
        </div>
      </div>

      <div class="orders-grid">
        {#each dashboard.orders as ord}
          {@const truck = truckForOrder(ord.id)}
          {@const rest = restrictionForOrder(ord.id)}
          {@const win = dashboard.windows.find((w) => w.id === ord.window_id)}
          {@const delay = win && truck?.eta_ts ? delayMinutes(truck.eta_ts, win.start_at) : 0}
          <article class="order-card {rest?.status === 'at_risk' ? 'card-risk' : ''}">
            <div class="order-top">
              <div>
                <span class="order-id">{ord.id}</span>
                {#if ord.critical}
                  <span class="badge badge-amber" style="margin-left:6px;">CRÍTICA</span>
                {/if}
                {#if ord.needs_crane}
                  <span class="badge badge-slate" style="margin-left:4px;">GRÚA</span>
                {/if}
              </div>
              <span class="badge {statusBadgeClass(rest?.status ?? 'open')}">
                {statusLabel(rest?.status ?? 'open')}
              </span>
            </div>

            <div class="order-mat">{ord.quantity} {ord.unit} · {ord.material}</div>
            <div class="order-sup">{ord.supplier_name}</div>

            <div class="order-meta-grid">
              <div>
                <span class="meta-k">Ventana</span>
                <span class="meta-v">{win ? `${formatHHMM(win.start_at)}–${formatHHMM(win.end_at)}` : '—'}</span>
              </div>
              <div>
                <span class="meta-k">Camión / ETA</span>
                <span class="meta-v {delay > 10 ? 'txt-rose' : ''}">
                  {truck?.vehicle_id ?? '—'} · {formatHHMM(truck?.eta_ts)}
                  {#if delay > 0} (+{delay} min){/if}
                </span>
              </div>
              <div>
                <span class="meta-k">Cuadrilla</span>
                <span class="meta-v">{ord.crew_name ?? '—'} ({ord.foreman ?? '—'})</span>
              </div>
              <div>
                <span class="meta-k">Riesgo HH/h</span>
                <span class="meta-v">{ord.hh_at_risk_per_hour ?? 0} HH/h</span>
              </div>
            </div>
          </article>
        {/each}
      </div>
    </section>
  </div>

  <!-- Columna derecha: Propuestas Human-in-the-Loop + Audio del Chofer -->
  <div style="display:flex;flex-direction:column;gap:14px;">
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Propuestas Pendientes (Human-in-the-Loop)</h2>
          <p class="panel-sub">Avisos bloqueados en código (B7) hasta aprobación POST</p>
        </div>
        <span class="badge {gmailConfigured ? 'badge-emerald' : 'badge-slate'}">
          {gmailConfigured ? 'Gmail OAuth2 OK' : 'Gmail sin vars'}
        </span>
      </div>

      {#if pendingProposals.length === 0}
        <div class="empty-box">
          No hay propuestas pendientes. Inicia el <strong>Replay GPS</strong> para que el agente detecte el atraso de <strong>OC-1001</strong> y proponga una ventana libre.
        </div>
      {:else}
        <div style="display:flex;flex-direction:column;gap:10px;">
          {#each pendingProposals as prop}
            <div class="prop-card">
              <div class="prop-head">
                <span class="badge badge-amber">PENDIENTE · {prop.order_id}</span>
                <span class="prop-time">{formatHHMM(prop.created_at)} hrs</span>
              </div>
              <div class="prop-title">{prop.supplier_name} · {prop.material}</div>
              <div class="prop-window">
                <span style="color:#fda4af">{prop.plan.old_window_local ?? '—'}</span>
                <span style="color:#64748b"> → </span>
                <span style="color:#6ee7b7">{prop.plan.new_window_local ?? 'Por definir'}</span>
              </div>
              <p class="prop-body">{prop.body}</p>
              <a class="btn btn-emerald" style="width:100%;" href="/approve/{encodeURIComponent(prop.token)}">
                Revisar y Aprobar / Rechazar (POST seguro) →
              </a>
            </div>
          {/each}
        </div>
      {/if}

      {#if decidedProposals.length > 0}
        <div class="decided-list">
          <div class="decided-title">Decisiones recientes</div>
          {#each decidedProposals as dp}
            <div class="decided-row">
              <span><strong>{dp.order_id}</strong> · {dp.plan.new_window_local ?? '—'}</span>
              <span class="badge {dp.status === 'approved' ? 'badge-emerald' : 'badge-rose'}">
                {dp.status === 'approved' ? 'APROBADA' : 'RECHAZADA'}
              </span>
            </div>
          {/each}
        </div>
      {/if}
    </section>

    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">Audio del Chofer (Gemini Multimodal)</h2>
          <p class="panel-sub">Envía nota de voz real sin apps ni transcripción previa</p>
        </div>
        <span class="badge badge-sky">audio/webm · wav · mp3</span>
      </div>

      <label class="meta-k" for="audio-vehicle" style="display:block;margin-bottom:5px;">Camión asociado</label>
      <select id="audio-vehicle" class="input" bind:value={audioVehicleId} style="margin-bottom:10px;">
        {#each dashboard.trucks as t}
          <option value={t.vehicle_id}>{t.vehicle_id} ({t.order_id})</option>
        {/each}
      </select>

      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button
          type="button"
          class="btn {recording ? 'btn-rose' : 'btn-amber'}"
          style="flex:1;"
          disabled={audioBusy}
          onclick={toggleRecording}
        >
          {#if audioBusy}
            Procesando con Gemini…
          {:else if recording}
            ⏹ Detener y analizar
          {:else}
            🎙 Grabar audio del chofer
          {/if}
        </button>

        <label class="btn btn-ghost" style="cursor:pointer;">
          Subir audio
          <input type="file" accept="audio/*" style="display:none;" onchange={handleAudioFile} disabled={audioBusy} />
        </label>
      </div>

      {#if audioResult}
        <div class="audio-result">
          <div class="audio-res-top">
            <span class="badge badge-sky">{audioResult.model}</span>
            {#if audioResult.delayMinutes !== null}
              <span class="badge badge-rose">Atraso est.: {audioResult.delayMinutes} min</span>
            {/if}
          </div>
          <div class="audio-quote">“{audioResult.transcript || 'Sin transcripción'}”</div>
          {#if audioResult.reason}
            <div class="audio-reason">Motivo detectado: <strong>{audioResult.reason}</strong></div>
          {/if}
        </div>
      {/if}
    </section>
  </div>
</div>

<style>
  .timeline-wrap {
    margin-top: 6px;
  }
  .hour-axis {
    position: relative;
    height: 18px;
    margin-left: 112px;
    margin-bottom: 4px;
  }
  .hour-tick {
    position: absolute;
    transform: translateX(-50%);
    font-size: 10.5px;
    color: #64748b;
    font-weight: 600;
  }
  .timeline-track {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .cutoff-line {
    position: absolute;
    top: -4px;
    bottom: -4px;
    width: 2px;
    background: #f43f5e;
    z-index: 4;
    margin-left: 112px;
    pointer-events: none;
  }
  .cutoff-tag {
    position: absolute;
    top: -18px;
    transform: translateX(-50%);
    background: #f43f5e;
    color: #fff;
    font-size: 9.5px;
    font-weight: 800;
    padding: 1px 5px;
    border-radius: 4px;
    white-space: nowrap;
  }
  .lane {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .lane-meta {
    width: 104px;
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
  }
  .lane-res {
    font-size: 12px;
    font-weight: 700;
    color: #e2e8f0;
  }
  .lane-time {
    font-size: 10.5px;
    color: #64748b;
  }
  .lane-rail {
    position: relative;
    flex: 1;
    height: 28px;
    background: #020617;
    border: 1px solid #1e293b;
    border-radius: 7px;
    overflow: hidden;
  }
  .win-bar {
    position: absolute;
    top: 3px;
    bottom: 3px;
    border-radius: 5px;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 10.5px;
    font-weight: 800;
    letter-spacing: 0.02em;
    padding: 0 4px;
    overflow: hidden;
    white-space: nowrap;
  }
  .win-bar.booked {
    background: rgba(56, 189, 248, 0.25);
    border: 1px solid rgba(56, 189, 248, 0.6);
    color: #bae6fd;
  }
  .win-bar.risk {
    background: rgba(244, 63, 94, 0.3);
    border: 1px solid #f43f5e;
    color: #ffe4e6;
  }
  .win-bar.ok {
    background: rgba(16, 185, 129, 0.26);
    border: 1px solid #10b981;
    color: #d1fae5;
  }
  .win-bar.free {
    background: rgba(16, 185, 129, 0.09);
    border: 1px dashed rgba(16, 185, 129, 0.55);
    color: #6ee7b7;
  }
  .orders-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .order-card {
    background: #0b1120;
    border: 1px solid #1e293b;
    border-radius: 12px;
    padding: 12px 13px;
    display: flex;
    flex-direction: column;
    gap: 5px;
  }
  .order-card.card-risk {
    border-color: rgba(244, 63, 94, 0.65);
    box-shadow: inset 0 0 0 1px rgba(244, 63, 94, 0.16);
  }
  .order-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .order-id {
    font-weight: 800;
    color: #fff;
    font-size: 13.5px;
  }
  .order-mat {
    font-size: 14px;
    font-weight: 700;
    color: #f8fafc;
  }
  .order-sup {
    font-size: 12px;
    color: #94a3b8;
  }
  .order-meta-grid {
    margin-top: 6px;
    padding-top: 8px;
    border-top: 1px solid #1e293b;
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px 10px;
  }
  .meta-k {
    display: block;
    font-size: 10.5px;
    color: #64748b;
    text-transform: uppercase;
    font-weight: 700;
    letter-spacing: 0.04em;
  }
  .meta-v {
    display: block;
    font-size: 12px;
    color: #e2e8f0;
    font-weight: 600;
  }
  .txt-rose {
    color: #fda4af;
  }
  .empty-box {
    background: #020617;
    border: 1px dashed #334155;
    border-radius: 10px;
    padding: 16px;
    font-size: 13px;
    color: #94a3b8;
    line-height: 1.5;
  }
  .prop-card {
    background: #0b1120;
    border: 1px solid rgba(245, 158, 11, 0.45);
    border-radius: 12px;
    padding: 13px;
    display: flex;
    flex-direction: column;
    gap: 7px;
  }
  .prop-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .prop-time {
    font-size: 11px;
    color: #64748b;
  }
  .prop-title {
    font-size: 14px;
    font-weight: 700;
    color: #fff;
  }
  .prop-window {
    font-size: 13.5px;
    font-weight: 800;
    background: #020617;
    padding: 6px 10px;
    border-radius: 8px;
    border: 1px solid #1e293b;
  }
  .prop-body {
    margin: 0;
    font-size: 12.5px;
    color: #cbd5e1;
    line-height: 1.45;
  }
  .decided-list {
    margin-top: 12px;
    padding-top: 10px;
    border-top: 1px solid #1e293b;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .decided-title {
    font-size: 11px;
    color: #64748b;
    text-transform: uppercase;
    font-weight: 700;
  }
  .decided-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-size: 12.5px;
    color: #cbd5e1;
  }
  .audio-result {
    margin-top: 12px;
    background: #020617;
    border: 1px solid #334155;
    border-radius: 10px;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .audio-res-top {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
  }
  .audio-quote {
    font-size: 13.5px;
    color: #f1f5f9;
    font-style: italic;
  }
  .audio-reason {
    font-size: 12px;
    color: #94a3b8;
  }
  @media (max-width: 720px) {
    .orders-grid {
      grid-template-columns: 1fr;
    }
    .hour-axis,
    .cutoff-line {
      margin-left: 84px;
    }
    .lane-meta {
      width: 76px;
    }
  }
</style>
