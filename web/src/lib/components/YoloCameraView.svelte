<script lang="ts">
  import { onDestroy, onMount } from 'svelte';

  type PlateCapture = {
    id: string;
    site_id: string;
    order_id: string | null;
    plate: string;
    vehicle_class: string | null;
    confidence: number;
    bbox_json: string | null;
    camera_source: string;
    photo_data_url: string;
    annotated_photo_data_url: string | null;
    captured_at: string;
  };

  type LastDetection = {
    capture: PlateCapture;
    label: string;
    agentTriggered: boolean;
    engine: string;
  };

  let {
    adminToken,
    onToast,
    onRequestToken,
    onRefresh,
  }: {
    adminToken: string;
    onToast: (msg: string, kind?: 'ok' | 'err') => void;
    onRequestToken: () => void;
    onRefresh: () => void;
  } = $props();

  const YOLO_URL = 'http://127.0.0.1:8001';

  let videoEl = $state<HTMLVideoElement | null>(null);
  let stream: MediaStream | null = null;
  let cameraActive = $state(false);
  let facingMode = $state<'user' | 'environment'>('user');
  let autoScan = $state(false);
  let autoTimer: ReturnType<typeof setInterval> | null = null;
  let busy = $state(false);
  let yoloOnline = $state<boolean | null>(null);
  let fallbackNotice = $state<string | null>(null);

  let lastDetection = $state<LastDetection | null>(null);
  let captures = $state<PlateCapture[]>([]);
  let expandedCapture = $state<PlateCapture | null>(null);

  async function checkYoloHealth() {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1800);
      const res = await fetch(`${YOLO_URL}/health`, { signal: ctrl.signal });
      clearTimeout(timer);
      yoloOnline = res.ok;
    } catch {
      yoloOnline = false;
    }
  }

  async function loadCaptures() {
    try {
      const res = await fetch('/api/gate/captures?limit=40');
      const data = (await res.json()) as { ok?: boolean; captures?: PlateCapture[] };
      if (res.ok && data.ok && Array.isArray(data.captures)) {
        captures = data.captures;
      }
    } catch {
      // Non-fatal
    }
  }

  async function startCamera(nextFacing: 'user' | 'environment' = facingMode) {
    stopCamera();
    if (!navigator.mediaDevices?.getUserMedia) {
      onToast('Este navegador no soporta cámara en vivo', 'err');
      return;
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: nextFacing }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      facingMode = nextFacing;
      cameraActive = true;
      if (videoEl) {
        videoEl.srcObject = stream;
        await videoEl.play().catch(() => {});
      }
    } catch {
      onToast('No se pudo abrir la cámara (revisa permisos)', 'err');
      cameraActive = false;
    }
  }

  function stopCamera() {
    autoScan = false;
    if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    if (videoEl) videoEl.srcObject = null;
    cameraActive = false;
  }

  function toggleFacing() {
    const next = facingMode === 'user' ? 'environment' : 'user';
    void startCamera(next);
  }

  function toggleAutoScan() {
    if (!cameraActive && !autoScan) {
      onToast('Enciende primero la cámara para activar el escaneo automático', 'err');
      return;
    }
    autoScan = !autoScan;
    if (autoScan) {
      autoTimer = setInterval(() => {
        if (!busy && cameraActive) void captureFromVideo(true);
      }, 2000);
    } else if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = null;
    }
  }

  function grabVideoJpeg(maxW = 640): string | null {
    if (!videoEl || !videoEl.videoWidth) return null;
    const scale = Math.min(1, maxW / videoEl.videoWidth);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(videoEl.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(videoEl.videoHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.78);
  }

  async function processDataUrl(
    dataUrl: string,
    cameraSource: 'notebook_webcam' | 'mobile_camera' | 'upload' | 'sim',
    forcedPlate?: string,
    isAuto = false
  ) {
    if (!adminToken) {
      if (!isAuto) {
        onToast('Configura ADMIN_TOKEN para guardar capturas en /api/gate/yolo', 'err');
        onRequestToken();
      }
      return;
    }

    busy = true;
    fallbackNotice = null;
    try {
      let plate = forcedPlate ?? '';
      let vehicleClass = forcedPlate ? 'truck' : 'plate_card';
      let confidence = forcedPlate ? 0.96 : 0;
      let bbox: number[] | null = null;
      let annotatedUrl: string | null = null;
      let photoUrl = dataUrl;
      let engine = 'Simulación local';

      if (!forcedPlate) {
        // 1) Try local Python Ultralytics YOLO microservice first
        let yoloHit = false;
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 9000);
          const yRes = await fetch(`${YOLO_URL}/scan-frame-json`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({
              image_base64: dataUrl,
              camera_source: cameraSource,
              site_id: 'site-1',
              auto_scan: isAuto,
              forward_webhook: false,
            }),
          });
          clearTimeout(timer);
          if (yRes.ok) {
            const yData = (await yRes.json()) as {
              ok?: boolean;
              plate?: string | null;
              vehicle_class?: string;
              confidence?: number;
              bbox?: number[] | null;
              photo_data_url?: string;
              annotated_photo_data_url?: string;
              cooldown_skipped?: boolean;
            };
            if (yData.ok) {
              yoloOnline = true;
              yoloHit = true;
              if (yData.cooldown_skipped) return;
              plate = yData.plate ?? '';
              vehicleClass = yData.vehicle_class ?? 'plate_card';
              confidence = yData.confidence ?? 0;
              bbox = yData.bbox ?? null;
              photoUrl = yData.photo_data_url ?? dataUrl;
              annotatedUrl = yData.annotated_photo_data_url ?? null;
              engine = 'YOLO + Gemini Vision';
            }
          }
        } catch {
          yoloOnline = false;
        }

        if (!yoloHit) {
          fallbackNotice =
            'Microservicio Python YOLO (:8001) apagado. Usando fallback directo con Gemini Vision en el Worker.';
          engine = 'Worker Gemini Vision (fallback)';
        }
      }

      const apiRes = await fetch('/api/gate/yolo', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          site_id: 'site-1',
          plate: plate || undefined,
          vehicle_class: vehicleClass,
          confidence,
          bbox,
          camera_source: cameraSource,
          photo_data_url: photoUrl,
          annotated_photo_data_url: annotatedUrl,
          detected_at: new Date().toISOString(),
        }),
      });
      if (apiRes.status === 401 || apiRes.status === 503) {
        onToast('Token inválido o no configurado para /api/gate/yolo', 'err');
        onRequestToken();
        return;
      }
      const saved = (await apiRes.json()) as {
        ok?: boolean;
        capture?: PlateCapture;
        label?: string;
        agent_triggered?: boolean;
        error?: string;
      };
      if (!apiRes.ok || !saved.ok || !saved.capture) {
        if (!isAuto) onToast(saved.error ?? 'Error guardando captura en D1', 'err');
        return;
      }
      lastDetection = {
        capture: saved.capture,
        label: saved.label ?? '',
        agentTriggered: Boolean(saved.agent_triggered),
        engine,
      };
      if (!isAuto) {
        onToast(`Patente ${saved.capture.plate} guardada en D1 (${saved.label})`, 'ok');
      }
      await loadCaptures();
      onRefresh();
    } catch {
      if (!isAuto) onToast('Error de red en detección de portón', 'err');
    } finally {
      busy = false;
    }
  }

  function captureFromVideo(isAuto = false) {
    const dataUrl = grabVideoJpeg(640);
    if (!dataUrl) {
      if (!isAuto) onToast('La cámara aún no entrega video', 'err');
      return;
    }
    const source = facingMode === 'environment' ? 'mobile_camera' : 'notebook_webcam';
    void processDataUrl(dataUrl, source, undefined, isAuto);
  }

  function handleUpload(ev: Event) {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result ?? '');
      await processDataUrl(dataUrl, 'upload');
      input.value = '';
    };
    reader.readAsDataURL(file);
  }

  function simulateKjtr48() {
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 640, 360);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(18, 18, 604, 52);
    ctx.fillStyle = '#020617';
    ctx.font = 'bold 22px system-ui';
    ctx.fillText('SIMULACION PORTON OBRA — ACEROS DEL SUR', 40, 52);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(150, 130, 340, 130);
    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 8;
    ctx.strokeRect(150, 130, 340, 130);
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(154, 134, 332, 28);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px system-ui';
    ctx.fillText('CHILE', 292, 154);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 58px monospace';
    ctx.fillText('KJTR-48', 192, 232);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '16px system-ui';
    ctx.fillText('OC-1001 · Fierro A630 Ø12', 222, 305);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    void processDataUrl(dataUrl, 'sim', 'KJTR-48');
  }

  function sourceLabel(src: string): string {
    if (src === 'notebook_webcam') return 'Webcam Notebook';
    if (src === 'mobile_camera') return 'Cámara Celular';
    if (src === 'upload') return 'Foto Subida';
    return 'Simulación';
  }

  function formatIsoShort(iso: string): string {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  onMount(() => {
    void checkYoloHealth();
    void loadCaptures();
  });

  onDestroy(() => {
    stopCamera();
  });
</script>

<section class="panel" style="margin-bottom:14px;">
  <div class="panel-header" style="flex-wrap:wrap;">
    <div>
      <h2 class="panel-title">Cámara de Portón (YOLO + Registro Fotográfico D1)</h2>
      <p class="panel-sub">Cero fricción para trabajadores: muestra una patente a la cámara del notebook o celular y el agente la registra automáticamente</p>
    </div>
    <span class="badge {yoloOnline ? 'badge-emerald' : 'badge-amber'}">
      {yoloOnline ? 'YOLO Edge :8001 ONLINE' : 'YOLO :8001 offline (fallback Gemini)'}
    </span>
  </div>

  {#if fallbackNotice}
    <div class="fallback-banner">{fallbackNotice}</div>
  {/if}

  <div class="cam-controls">
    {#if !cameraActive}
      <button type="button" class="btn btn-amber" onclick={() => startCamera('user')}>
        Encender cámara ({facingMode === 'user' ? 'Frontal / Notebook' : 'Trasera'})
      </button>
    {:else}
      <button type="button" class="btn btn-rose" onclick={stopCamera}>Apagar cámara</button>
      <button type="button" class="btn" onclick={toggleFacing}>
        Cambiar cámara ({facingMode === 'user' ? 'Frontal → Trasera' : 'Trasera → Frontal'})
      </button>
      <button type="button" class="btn btn-emerald" disabled={busy} onclick={() => captureFromVideo(false)}>
        {busy ? 'Detectando…' : 'Capturar y Detectar Patente ahora'}
      </button>
      <button type="button" class="btn {autoScan ? 'btn-amber' : 'btn-ghost'}" onclick={toggleAutoScan}>
        {autoScan ? '● Escaneo Automático ACTIVO (2s)' : 'Escaneo Automático en Vivo (cada 2 s)'}
      </button>
    {/if}

    <label class="btn btn-ghost" style="cursor:pointer;">
      Subir Foto
      <input type="file" accept="image/*" style="display:none;" onchange={handleUpload} disabled={busy} />
    </label>

    <button type="button" class="btn" disabled={busy} onclick={simulateKjtr48}>
      Simular Camión KJTR-48
    </button>
  </div>
</section>

<div class="grid-2" style="margin-bottom:14px;">
  <section class="panel">
    <div class="panel-header">
      <h3 class="panel-title">Visor de Cámara en Vivo</h3>
      <span class="badge badge-slate">{facingMode === 'user' ? 'facingMode: user' : 'facingMode: environment'}</span>
    </div>
    <div class="video-box">
      <video bind:this={videoEl} autoplay playsinline muted class="video-el" class:hidden={!cameraActive}></video>
      {#if !cameraActive}
        <div class="video-placeholder">
          Presiona <strong>"Encender cámara"</strong> para usar la webcam del notebook o cámara de celular.<br />
          También puedes subir una foto o simular el camión <strong>KJTR-48</strong>.
        </div>
      {/if}
    </div>
  </section>

  <section class="panel">
    <div class="panel-header">
      <h3 class="panel-title">Última Detección</h3>
      {#if lastDetection}
        <span class="badge {lastDetection.capture.order_id ? 'badge-emerald' : 'badge-amber'}">
          {lastDetection.engine}
        </span>
      {/if}
    </div>

    {#if !lastDetection}
      <div class="video-placeholder">Aún no se han capturado patentes en esta sesión.</div>
    {:else}
      {@const cap = lastDetection.capture}
      <img
        src={cap.annotated_photo_data_url ?? cap.photo_data_url}
        alt="Última patente detectada"
        class="annotated-img"
      />
      <div class="det-meta">
        <div class="cl-plate">
          <div class="cl-plate-top">CHILE</div>
          <div class="cl-plate-text">{cap.plate}</div>
        </div>
        <div class="det-info">
          <div><strong>Clase:</strong> {cap.vehicle_class ?? '—'} · <strong>Confianza:</strong> {Math.round(cap.confidence * 100)}%</div>
          <div><strong>Origen:</strong> {sourceLabel(cap.camera_source)} · <strong>Hora:</strong> {formatIsoShort(cap.captured_at)}</div>
          <div style="margin-top:4px;">
            <span class="badge {cap.order_id ? 'badge-emerald' : 'badge-slate'}">{lastDetection.label}</span>
            {#if lastDetection.agentTriggered}
              <span class="badge badge-amber" style="margin-left:5px;">Agente arrival disparado</span>
            {/if}
          </div>
        </div>
      </div>
    {/if}
  </section>
</div>

<section class="panel">
  <div class="panel-header">
    <div>
      <h3 class="panel-title">Base de Datos de Patentes Registradas (plate_captures)</h3>
      <p class="panel-sub">Fotografías reales guardadas en Cloudflare D1 — haz clic en cualquier tarjeta para ampliar</p>
    </div>
    <button type="button" class="btn btn-sm btn-ghost" onclick={loadCaptures}>Actualizar ({captures.length})</button>
  </div>

  {#if captures.length === 0}
    <div class="empty-gallery">Sin fotografías guardadas todavía en <code>plate_captures</code>.</div>
  {:else}
    <div class="gallery-grid">
      {#each captures as cap}
        <button type="button" class="cap-card" onclick={() => (expandedCapture = cap)}>
          <img
            src={cap.annotated_photo_data_url ?? cap.photo_data_url}
            alt="Patente {cap.plate}"
            class="cap-thumb"
          />
          <div class="cap-body">
            <div class="cap-top">
              <span class="plate-mini">{cap.plate}</span>
              <span class="badge {cap.order_id ? 'badge-emerald' : 'badge-slate'}">
                {cap.order_id ? `OC: ${cap.order_id}` : 'Visita'}
              </span>
            </div>
            <div class="cap-sub">{sourceLabel(cap.camera_source)} · {formatIsoShort(cap.captured_at)}</div>
          </div>
        </button>
      {/each}
    </div>
  {/if}
</section>

{#if expandedCapture}
  <div class="modal-backdrop">
    <div class="modal-card" style="width:min(740px,95vw);">
      <div class="panel-header">
        <div>
          <h3 style="margin:0;color:#fff;">Patente {expandedCapture.plate}</h3>
          <p class="panel-sub">{sourceLabel(expandedCapture.camera_source)} · {expandedCapture.captured_at}</p>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" onclick={() => (expandedCapture = null)}>Cerrar ✕</button>
      </div>
      <img
        src={expandedCapture.annotated_photo_data_url ?? expandedCapture.photo_data_url}
        alt="Vista ampliada {expandedCapture.plate}"
        style="width:100%;border-radius:10px;border:1px solid #334155;display:block;"
      />
    </div>
  </div>
{/if}

<style>
  .cam-controls {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .fallback-banner {
    margin-bottom: 10px;
    padding: 9px 12px;
    border-radius: 9px;
    background: rgba(245, 158, 11, 0.14);
    border: 1px solid rgba(245, 158, 11, 0.45);
    color: #fde68a;
    font-size: 12.5px;
    font-weight: 600;
  }
  .video-box {
    position: relative;
    width: 100%;
    aspect-ratio: 16 / 10;
    background: #020617;
    border: 1px solid #1e293b;
    border-radius: 10px;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .video-el {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .video-el.hidden {
    display: none;
  }
  .video-placeholder {
    min-height: 220px;
    padding: 20px;
    text-align: center;
    color: #94a3b8;
    font-size: 13px;
    line-height: 1.5;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-direction: column;
  }
  .annotated-img {
    width: 100%;
    border-radius: 10px;
    border: 1px solid #334155;
    display: block;
    background: #020617;
  }
  .det-meta {
    margin-top: 12px;
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
  }
  .cl-plate {
    background: #f8fafc;
    color: #020617;
    border: 3px solid #0f172a;
    border-radius: 8px;
    overflow: hidden;
    min-width: 142px;
    text-align: center;
  }
  .cl-plate-top {
    background: #1e3a8a;
    color: #fff;
    font-size: 9px;
    font-weight: 800;
    letter-spacing: 0.14em;
    padding: 2px 0;
  }
  .cl-plate-text {
    font-family: ui-monospace, monospace;
    font-size: 22px;
    font-weight: 900;
    padding: 4px 10px;
    letter-spacing: 0.06em;
  }
  .det-info {
    font-size: 12.5px;
    color: #cbd5e1;
    line-height: 1.55;
  }
  .empty-gallery {
    padding: 24px;
    text-align: center;
    color: #94a3b8;
    font-size: 13px;
    background: #020617;
    border-radius: 10px;
    border: 1px dashed #334155;
  }
  .gallery-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
    gap: 12px;
  }
  .cap-card {
    text-align: left;
    padding: 0;
    background: #0b1120;
    border: 1px solid #1e293b;
    border-radius: 11px;
    overflow: hidden;
    cursor: pointer;
    transition: border-color 0.15s ease, transform 0.08s ease;
  }
  .cap-card:hover {
    border-color: #f59e0b;
    transform: translateY(-1px);
  }
  .cap-thumb {
    width: 100%;
    height: 135px;
    object-fit: cover;
    display: block;
    background: #020617;
  }
  .cap-body {
    padding: 9px 10px;
  }
  .cap-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }
  .plate-mini {
    font-family: ui-monospace, monospace;
    font-weight: 800;
    font-size: 13.5px;
    color: #fff;
  }
  .cap-sub {
    margin-top: 4px;
    font-size: 11px;
    color: #64748b;
  }
</style>
