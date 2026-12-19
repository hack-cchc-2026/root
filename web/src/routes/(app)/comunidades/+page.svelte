<script lang="ts">
  import { onMount } from 'svelte';
  import QRCode from 'qrcode';
  import * as Card from '#lib/components/ui/card/index.js';
  import { Badge } from '#lib/components/ui/badge/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { adminFetch, adminJson, adminPost, poll } from '#lib/admin.ts';
  import QrCodeIcon from '@lucide/svelte/icons/qr-code';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import PrinterIcon from '@lucide/svelte/icons/printer';
  import DownloadIcon from '@lucide/svelte/icons/download';
  import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
  import Volume2Icon from '@lucide/svelte/icons/volume-2';
  import MegaphoneIcon from '@lucide/svelte/icons/megaphone';
  import XIcon from '@lucide/svelte/icons/x';

  type Category = 'ruido' | 'polvo' | 'transito_camiones' | 'horarios' | 'seguridad' | 'otro';
  type Status = 'nueva' | 'en_revision' | 'resuelta';
  type NoticeCategory = 'ruido' | 'transito' | 'polvo' | 'general';

  type SiteInfo = {
    project_name: string;
    address: string;
    estimated_end_date: string;
    current_phase: string;
    progress_pct: number;
    work_hours_weekday: string;
    work_hours_saturday: string;
    contact_email: string;
    contact_phone: string;
  };

  type Notice = {
    id: number;
    title: string;
    body: string;
    category: NoticeCategory;
    scheduled_for: string;
    created_at: number;
  };

  type Complaint = {
    id: number;
    folio: string;
    category: Category;
    description: string;
    neighbor_name: string | null;
    neighbor_contact: string | null;
    status: Status;
    obra_response: string | null;
    created_at: number;
    updated_at: number;
    mitigation_recommendation?: string;
  };

  type Metrics = {
    total: number;
    nuevas: number;
    en_revision: number;
    abiertas: number;
    resueltas: number;
    top_category: Category | null;
    by_category: Record<Category, number>;
  };

  type NoiseCorrelation = {
    noise_complaints: number;
    open_noise_alerts: number;
    latest_leq_max: number | null;
    active_noisy_activity: string | null;
  };

  type ComplaintsPayload = {
    ok: true;
    complaints: Complaint[];
    metrics: Metrics;
    noise_correlation: NoiseCorrelation;
  };

  type InfoPayload = {
    ok: true;
    site: SiteInfo | null;
    notices: Notice[];
  };

  const CATEGORY_LABEL: Record<Category, string> = {
    ruido: 'Ruido molesto',
    polvo: 'Polvo / Suciedad',
    transito_camiones: 'Camiones / Tránsito',
    horarios: 'Horarios',
    seguridad: 'Seguridad',
    otro: 'Otro',
  };

  const STATUS_META: Record<Status, { label: string; class: string }> = {
    nueva: { label: 'Nueva', class: 'bg-risk text-white' },
    en_revision: { label: 'En revisión', class: 'bg-warn text-graphite' },
    resuelta: { label: 'Resuelta', class: 'bg-safe text-white' },
  };

  const NOTICE_LABEL: Record<NoticeCategory, { label: string; class: string }> = {
    ruido: { label: 'Ruido controlado', class: 'bg-risk text-white' },
    transito: { label: 'Tránsito / Camiones', class: 'bg-info text-white' },
    polvo: { label: 'Polvo / Aseo', class: 'bg-warn text-graphite' },
    general: { label: 'General', class: 'bg-graphite text-white' },
  };

  function formatTs(ts: number): string {
    return new Date(ts * 1000).toLocaleString('es-CL', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'America/Santiago',
    });
  }

  let site = $state<SiteInfo | null>(null);
  let notices = $state<Notice[]>([]);
  let complaints = $state<Complaint[]>([]);
  let metrics = $state<Metrics | null>(null);
  let correlation = $state<NoiseCorrelation | null>(null);

  let error = $state<string | null>(null);
  let toast = $state<string | null>(null);

  // QR state (rendered 100% locally via qrcode package)
  let comunidadUrl = $state('http://127.0.0.1:8788/comunidad');
  let qrSvg = $state('');
  let showPosterModal = $state(false);

  // Filters & inline responses
  let statusFilter = $state<'all' | Status>('all');
  let categoryFilter = $state<'all' | Category>('all');
  let drafts = $state<Record<number, string>>({});
  let busyId = $state<number | null>(null);

  // Notice publisher state
  let noticeTitle = $state('');
  let noticeWhen = $state('');
  let noticeCategory = $state<NoticeCategory>('ruido');
  let noticeBody = $state('');
  let publishingNotice = $state(false);

  const filteredComplaints = $derived(
    complaints.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      return true;
    })
  );

  function flash(msg: string) {
    toast = msg;
    setTimeout(() => {
      if (toast === msg) toast = null;
    }, 3800);
  }

  async function buildQr(url: string) {
    qrSvg = await QRCode.toString(url, {
      type: 'svg',
      margin: 2,
      width: 240,
      color: { dark: '#1d252c', light: '#ffffff' },
    });
  }

  async function loadAll() {
    try {
      const [infoRes, listRes] = await Promise.all([
        fetch('/api/comunidad/info').then(async (r) => {
          if (!r.ok) throw new Error(`Info HTTP ${r.status}`);
          return (await r.json()) as InfoPayload;
        }),
        adminJson<ComplaintsPayload>('/api/comunidad/quejas'),
      ]);
      site = infoRes.site;
      notices = infoRes.notices;
      if (listRes) {
        complaints = listRes.complaints;
        metrics = listRes.metrics;
        correlation = listRes.noise_correlation;
        // Initialize reply drafts only for rows not currently being edited
        const nextDrafts = { ...drafts };
        for (const c of listRes.complaints) {
          if (nextDrafts[c.id] === undefined) {
            nextDrafts[c.id] = c.obra_response ?? '';
          }
        }
        drafts = nextDrafts;
      }
      error = null;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  }

  async function updateComplaint(c: Complaint, status: Status) {
    if (busyId !== null) return;
    busyId = c.id;
    error = null;
    try {
      const responseText = (drafts[c.id] ?? '').trim();
      const payload: { status: Status; obra_response?: string | null } = { status };
      if (responseText || status === 'resuelta') {
        payload.obra_response = responseText || null;
      }
      const res = await adminFetch(`/api/comunidad/quejas/${c.id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res) return;
      if (!res.ok) {
        const errBody = (await res.json().catch(() => null)) as { error?: string } | null;
        error = errBody?.error ?? `Error HTTP ${res.status}`;
        return;
      }
      flash(`${c.folio} actualizada a "${STATUS_META[status].label}"`);
      await loadAll();
    } finally {
      busyId = null;
    }
  }

  async function publishNotice(ev: SubmitEvent) {
    ev.preventDefault();
    if (publishingNotice) return;
    publishingNotice = true;
    error = null;
    try {
      const res = await adminPost<{ ok: true; notice: Notice }>('/api/comunidad/avisos', {
        title: noticeTitle.trim(),
        scheduled_for: noticeWhen.trim(),
        category: noticeCategory,
        body: noticeBody.trim(),
      });
      if (!res) return;
      noticeTitle = '';
      noticeWhen = '';
      noticeBody = '';
      flash('Aviso publicado y visible de inmediato en /comunidad');
      await loadAll();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      publishingNotice = false;
    }
  }

  function printPoster() {
    showPosterModal = true;
    setTimeout(() => window.print(), 180);
  }

  async function downloadPosterPng() {
    const canvas = document.createElement('canvas');
    canvas.width = 900;
    canvas.height = 1200;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Top bar
    ctx.fillStyle = '#005eb8';
    ctx.fillRect(0, 0, canvas.width, 36);

    ctx.fillStyle = '#1d252c';
    ctx.font = 'bold 46px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(site?.project_name ?? 'Edificio Mirador Los Aromos', 450, 130);

    ctx.fillStyle = '#5b6670';
    ctx.font = '26px sans-serif';
    ctx.fillText(site?.address ?? 'Av. Los Aromos 1180, Ñuñoa', 450, 175);

    ctx.fillStyle = '#1d252c';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText('¿Tienes dudas, ruidos o un reporte?', 450, 260);
    ctx.fillStyle = '#005eb8';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('Escanea este código QR desde tu celular', 450, 305);

    const qrDataUrl = await QRCode.toDataURL(comunidadUrl, {
      margin: 2,
      width: 520,
      color: { dark: '#1d252c', light: '#ffffff' },
    });
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('No se pudo generar QR PNG'));
      img.src = qrDataUrl;
    });
    ctx.strokeStyle = '#1d252c';
    ctx.lineWidth = 6;
    ctx.strokeRect(184, 345, 532, 532);
    ctx.drawImage(img, 190, 351, 520, 520);

    ctx.fillStyle = '#1d252c';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(`Término estimado de obra: ${site?.estimated_end_date ?? '2028-09-26'}`, 450, 945);

    ctx.fillStyle = '#5b6670';
    ctx.font = '22px sans-serif';
    ctx.fillText(site?.work_hours_weekday ?? 'L–V 08:00–18:00', 450, 995);
    ctx.fillText(`${site?.work_hours_saturday ?? 'Sáb 09:00–13:00'}`, 450, 1030);
    ctx.fillText(`Contacto: ${site?.contact_email ?? 'comunidad@miradorlosaromos.cl'}`, 450, 1075);

    ctx.fillStyle = '#005eb8';
    ctx.font = '20px monospace';
    ctx.fillText(comunidadUrl, 450, 1135);

    const link = document.createElement('a');
    link.download = 'cartel-qr-comunidad.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
    flash('Cartel QR descargado como cartel-qr-comunidad.png');
  }

  onMount(() => {
    comunidadUrl = `${window.location.origin}/comunidad`;
    void buildQr(comunidadUrl);
    return poll(loadAll, 8000);
  });
</script>

<svelte:head><title>Comunidades · Ruido y vecinos</title></svelte:head>

<style>
  @media print {
    :global(body *) {
      visibility: hidden;
    }
    :global(#qr-poster-print),
    :global(#qr-poster-print *) {
      visibility: visible;
    }
    :global(#qr-poster-print) {
      position: fixed;
      inset: 0;
      margin: 0;
      border: none;
      box-shadow: none;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      z-index: 9999;
    }
    :global(.no-print) {
      display: none !important;
    }
  }
</style>

{#if error}
  <p class="bg-risk/10 text-risk border-risk/40 rounded-md border px-4 py-2 text-sm font-semibold" role="alert">
    {error}
  </p>
{/if}

{#if toast}
  <div class="bg-safe rounded-md px-4 py-2 text-sm font-semibold text-white" role="status">{toast}</div>
{/if}

<!-- Top KPI strip -->
<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
  <Card.Root>
    <Card.Header class="pb-1">
      <Card.Description>Reportes recibidos</Card.Description>
      <Card.Title class="font-display text-4xl font-bold">{metrics?.total ?? 0}</Card.Title>
    </Card.Header>
    <Card.Content class="text-muted-foreground text-xs">
      Desde el código QR exterior de la obra
    </Card.Content>
  </Card.Root>

  <Card.Root>
    <Card.Header class="pb-1">
      <Card.Description>Abiertas por gestionar</Card.Description>
      <Card.Title class="font-display text-4xl font-bold {(metrics?.abiertas ?? 0) > 0 ? 'text-risk' : 'text-safe'}">
        {metrics?.abiertas ?? 0}
      </Card.Title>
    </Card.Header>
    <Card.Content class="text-muted-foreground text-xs">
      {metrics?.nuevas ?? 0} nuevas · {metrics?.en_revision ?? 0} en revisión
    </Card.Content>
  </Card.Root>

  <Card.Root>
    <Card.Header class="pb-1">
      <Card.Description>Resueltas con respuesta</Card.Description>
      <Card.Title class="font-display text-safe text-4xl font-bold">{metrics?.resueltas ?? 0}</Card.Title>
    </Card.Header>
    <Card.Content class="text-muted-foreground text-xs">
      Trazabilidad de atención comunitaria
    </Card.Content>
  </Card.Root>

  <Card.Root>
    <Card.Header class="pb-1">
      <Card.Description>Categoría más frecuente</Card.Description>
      <Card.Title class="font-display text-2xl leading-tight font-bold">
        {metrics?.top_category ? CATEGORY_LABEL[metrics.top_category] : 'Sin reportes'}
      </Card.Title>
    </Card.Header>
    <Card.Content class="text-muted-foreground text-xs">
      Actualización automática cada 8 s
    </Card.Content>
  </Card.Root>
</div>

<!-- Noise ↔ Community live bridge -->
{#if correlation}
  <Card.Root class="border-info/40 bg-info/[0.04]">
    <Card.Content class="flex flex-wrap items-center justify-between gap-3 py-3">
      <div class="flex items-start gap-2.5">
        <Volume2Icon class="text-info mt-0.5 size-5 shrink-0" />
        <div>
          <p class="text-sm font-bold">Conexión en vivo: Monitoreo de ruido ↔ Comunidad</p>
          <p class="text-muted-foreground text-xs">
            <strong>{correlation.noise_complaints}</strong> queja(s) por ruido ·
            <strong>{correlation.open_noise_alerts}</strong> alerta(s) de sensor abiertas
            {#if correlation.latest_leq_max != null}
              · pico registrado <strong>{correlation.latest_leq_max.toFixed(1)} dB(A)</strong>
            {/if}
            {#if correlation.active_noisy_activity}
              · faena activa: <strong>{correlation.active_noisy_activity}</strong>
            {/if}
          </p>
        </div>
      </div>
      <a href="/alertas" class="text-info text-xs font-bold hover:underline">Ver alertas del sensor →</a>
    </Card.Content>
  </Card.Root>
{/if}

<div class="grid gap-6 xl:grid-cols-12">
  <!-- Left column: QR Exterior + Publicador de avisos -->
  <div class="flex flex-col gap-6 xl:col-span-4">
    <Card.Root>
      <Card.Header>
        <Card.Title class="font-display flex items-center gap-2 text-xl font-bold">
          <QrCodeIcon class="text-info size-5" />
          QR para el exterior de la obra
        </Card.Title>
        <Card.Description>
          Cualquier vecino escanea este cartel en la reja y accede sin login a avances, avisos y formulario de quejas.
        </Card.Description>
      </Card.Header>
      <Card.Content class="flex flex-col items-center gap-4">
        <div class="border-graphite rounded-lg border-4 bg-white p-3 shadow-xs">
          {#if qrSvg}
            {@html qrSvg}
          {:else}
            <div class="flex size-[220px] items-center justify-center text-xs text-muted-foreground">Generando QR…</div>
          {/if}
        </div>
        <a
          href="/comunidad"
          target="_blank"
          rel="noopener"
          class="text-info break-all text-center font-mono text-xs font-semibold hover:underline"
        >
          {comunidadUrl}
        </a>

        <div class="flex w-full flex-col gap-2">
          <a
            href="/comunidad"
            target="_blank"
            rel="noopener"
            class="bg-info hover:bg-info/90 inline-flex h-10 w-full items-center justify-center gap-2 rounded-md px-4 text-sm font-bold text-white"
          >
            <ExternalLinkIcon class="size-4" />
            Abrir vista vecino (simular escaneo QR)
          </a>
          <div class="grid grid-cols-2 gap-2">
            <Button variant="outline" onclick={printPoster} class="gap-1.5 text-xs font-bold">
              <PrinterIcon class="size-4" />
              Imprimir cartel
            </Button>
            <Button variant="outline" onclick={downloadPosterPng} class="gap-1.5 text-xs font-bold">
              <DownloadIcon class="size-4" />
              Descargar PNG
            </Button>
          </div>
        </div>
      </Card.Content>
    </Card.Root>

    <!-- Publicador rápido de avisos -->
    <Card.Root>
      <Card.Header>
        <Card.Title class="font-display flex items-center gap-2 text-xl font-bold">
          <MegaphoneIcon class="text-info size-5" />
          Publicar aviso a vecinos
        </Card.Title>
        <Card.Description>
          Se publica al instante en la vista pública del QR (<code>/comunidad</code>).
        </Card.Description>
      </Card.Header>
      <Card.Content>
        <form class="flex flex-col gap-3" onsubmit={publishNotice}>
          <label class="flex flex-col gap-1 text-xs font-semibold">
            Título del aviso
            <Input bind:value={noticeTitle} required minlength={3} maxlength={140} placeholder="Ej.: Corte puntual de vereda norte" />
          </label>
          <div class="grid grid-cols-2 gap-2">
            <label class="flex flex-col gap-1 text-xs font-semibold">
              Cuándo / horario
              <Input bind:value={noticeWhen} required minlength={2} maxlength={80} placeholder="Jueves 10:00–12:00" />
            </label>
            <label class="flex flex-col gap-1 text-xs font-semibold">
              Categoría
              <select
                bind:value={noticeCategory}
                class="border-input bg-background h-9 rounded-md border px-2 text-xs font-medium"
              >
                <option value="ruido">Ruido controlado</option>
                <option value="transito">Tránsito / Camiones</option>
                <option value="polvo">Polvo / Aseo</option>
                <option value="general">General</option>
              </select>
            </label>
          </div>
          <label class="flex flex-col gap-1 text-xs font-semibold">
            Detalle y medidas de mitigación
            <textarea
              bind:value={noticeBody}
              required
              minlength={5}
              maxlength={600}
              rows="3"
              placeholder="Describe brevemente el trabajo y cómo se mitigará el impacto."
              class="border-input bg-background rounded-md border p-2.5 text-sm font-normal"
            ></textarea>
          </label>
          <Button type="submit" disabled={publishingNotice} class="w-full font-bold">
            {publishingNotice ? 'Publicando…' : 'Publicar aviso ahora'}
          </Button>
        </form>

        {#if notices.length > 0}
          <div class="mt-4 border-t pt-3">
            <p class="text-muted-foreground mb-2 text-xs font-bold uppercase">Avisos activos ({notices.length})</p>
            <ul class="flex flex-col gap-2">
              {#each notices.slice(0, 5) as n (n.id)}
                <li class="bg-muted/60 rounded-md p-2.5 text-xs">
                  <div class="flex items-center justify-between gap-2">
                    <Badge class={['text-[10px] font-bold', NOTICE_LABEL[n.category].class]}>{NOTICE_LABEL[n.category].label}</Badge>
                    <span class="text-muted-foreground font-semibold">{n.scheduled_for}</span>
                  </div>
                  <p class="mt-1 font-bold">{n.title}</p>
                </li>
              {/each}
            </ul>
          </div>
        {/if}
      </Card.Content>
    </Card.Root>
  </div>

  <!-- Right column: Bandeja de quejas y reportes -->
  <div class="xl:col-span-8">
    <Card.Root>
      <Card.Header class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Card.Title class="font-display text-2xl font-bold">Bandeja de quejas y reportes</Card.Title>
          <Card.Description>
            Filtra, responde y marca como resuelto cada reporte enviado desde el QR.
          </Card.Description>
        </div>
        <Button variant="outline" size="sm" onclick={loadAll} class="gap-1.5 self-start">
          <RefreshCwIcon class="size-3.5" />
          Actualizar
        </Button>
      </Card.Header>

      <Card.Content class="flex flex-col gap-4">
        <!-- Filters -->
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div class="flex flex-wrap gap-1.5">
            {#each [['all', 'Todas'], ['nueva', 'Nuevas'], ['en_revision', 'En revisión'], ['resuelta', 'Resueltas']] as [val, label] (val)}
              <button
                type="button"
                onclick={() => (statusFilter = val as 'all' | Status)}
                class={[
                  'rounded-sm border px-2.5 py-1 text-xs font-bold transition-colors',
                  statusFilter === val ? 'border-graphite bg-graphite text-white' : 'border-input bg-background hover:bg-muted',
                ]}
              >
                {label}
              </button>
            {/each}
          </div>

          <select
            bind:value={categoryFilter}
            aria-label="Filtrar por categoría"
            class="border-input bg-background h-8 rounded-sm border px-2.5 text-xs font-semibold"
          >
            <option value="all">Todas las categorías</option>
            {#each Object.entries(CATEGORY_LABEL) as [k, v] (k)}
              <option value={k}>{v}</option>
            {/each}
          </select>
        </div>

        {#if filteredComplaints.length === 0}
          <div class="text-muted-foreground rounded-md border border-dashed py-10 text-center text-sm">
            No hay reportes que coincidan con este filtro.
          </div>
        {:else}
          <ul class="flex flex-col gap-3">
            {#each filteredComplaints as c (c.id)}
              {@const st = STATUS_META[c.status]}
              <li class={['bg-background rounded-lg border p-4', c.status === 'nueva' && 'border-risk/60 border-l-4']}>
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="font-display text-base font-bold">{c.folio}</span>
                    <Badge class={['text-[11px] font-bold', st.class]}>{st.label}</Badge>
                    <Badge variant="outline" class="text-[11px] font-semibold">
                      {CATEGORY_LABEL[c.category]}
                    </Badge>
                  </div>
                  <span class="text-muted-foreground text-xs">{formatTs(c.created_at)}</span>
                </div>

                <p class="mt-2 text-sm leading-relaxed font-medium">{c.description}</p>
                <p class="text-muted-foreground mt-1 text-xs">
                  <strong>Vecino:</strong> {c.neighbor_name ?? 'Anónimo'}
                  {#if c.neighbor_contact} · {c.neighbor_contact}{/if}
                </p>

                {#if c.mitigation_recommendation}
                  <div class="border-info/40 bg-info/[0.06] mt-2.5 flex flex-wrap items-start justify-between gap-2 rounded-md border p-2.5 text-xs">
                    <div class="min-w-0 flex-1">
                      <p class="text-info text-[10px] font-bold uppercase tracking-wider">Agente de Comunidades (Compromiso PRO)</p>
                      <p class="mt-0.5 leading-snug font-medium">{c.mitigation_recommendation}</p>
                    </div>
                    <button
                      type="button"
                      onclick={() => {
                        drafts = { ...drafts, [c.id]: c.mitigation_recommendation ?? '' };
                      }}
                      class="border-info/40 bg-card text-info hover:bg-info shrink-0 rounded-xs border px-2 py-1 text-[10.5px] font-bold transition-colors hover:text-white"
                    >
                      Usar como respuesta
                    </button>
                  </div>
                {/if}

                <div class="mt-3 flex flex-col gap-2 border-t pt-3">
                  <label class="text-muted-foreground text-[11px] font-bold uppercase">
                    Respuesta oficial de la obra
                    <textarea
                      bind:value={drafts[c.id]}
                      rows="2"
                      maxlength="1000"
                      placeholder="Ej.: Revisamos en terreno y se corrigió la medida de mitigación."
                      class="border-input bg-card text-foreground mt-1 w-full rounded-md border p-2 text-sm font-normal"
                    ></textarea>
                  </label>
                  <div class="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId !== null}
                      onclick={() => updateComplaint(c, 'en_revision')}
                      class="text-xs font-bold"
                    >
                      Marcar En revisión
                    </Button>
                    <Button
                      size="sm"
                      disabled={busyId !== null}
                      onclick={() => updateComplaint(c, 'resuelta')}
                      class="bg-safe hover:bg-safe/90 text-xs font-bold text-white"
                    >
                      Responder y marcar Resuelta
                    </Button>
                  </div>
                </div>
              </li>
            {/each}
          </ul>
        {/if}
      </Card.Content>
    </Card.Root>
  </div>
</div>

<!-- Printable Poster Modal -->
{#if showPosterModal}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
    <div id="qr-poster-print" class="relative w-full max-w-md rounded-lg bg-white p-6 text-center shadow-xl">
      <button
        type="button"
        onclick={() => (showPosterModal = false)}
        aria-label="Cerrar cartel"
        class="no-print absolute top-3 right-3 rounded-sm p-1 hover:bg-muted"
      >
        <XIcon class="size-5" />
      </button>
      <div class="bg-info mb-4 h-3 w-full rounded-xs"></div>
      <h2 class="font-display text-3xl font-bold text-graphite">
        {site?.project_name ?? 'Edificio Mirador Los Aromos'}
      </h2>
      <p class="text-muted-foreground text-sm">{site?.address ?? 'Av. Los Aromos 1180, Ñuñoa'}</p>
      <p class="font-display mt-4 text-xl font-bold text-graphite">¿Ruido, polvo o consultas?</p>
      <p class="text-info text-sm font-bold">Escanea el código QR desde tu celular</p>
      <div class="border-graphite my-4 inline-block rounded-lg border-4 p-2">
        {@html qrSvg}
      </div>
      <p class="font-display text-lg font-bold text-graphite">
        Término estimado: {site?.estimated_end_date ?? '2028-09-26'}
      </p>
      <p class="text-muted-foreground mt-1 text-xs">{site?.work_hours_weekday ?? 'L–V 08:00–18:00'} · {site?.work_hours_saturday ?? 'Sáb 09:00–13:00'}</p>
      <p class="text-info mt-2 font-mono text-xs">{comunidadUrl}</p>
      <div class="no-print mt-4 flex justify-center gap-2">
        <Button onclick={() => window.print()} class="gap-1.5 text-xs font-bold">
          <PrinterIcon class="size-4" />
          Imprimir
        </Button>
        <Button variant="outline" onclick={downloadPosterPng} class="gap-1.5 text-xs font-bold">
          <DownloadIcon class="size-4" />
          Descargar PNG
        </Button>
      </div>
    </div>
  </div>
{/if}
