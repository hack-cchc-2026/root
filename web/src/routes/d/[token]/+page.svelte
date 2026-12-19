<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { InferResponseType } from 'hono/client';
  import QRCode from 'qrcode';
  import { api } from '#lib/api.ts';
  import { hhmm } from '../../../../../api/src/lib/time.ts';

  // Driver's page (U8): shows the QR the gate keeper scans at arrival. It confirms nothing by itself.
  type Pass = Extract<InferResponseType<(typeof api.api.arrivals)[':token']['$get']>, { ok: true }>['pass'];

  const token = page.params.token ?? '';
  let pass = $state<Pass | null>(null);
  let qr = $state('');
  let error = $state<string | null>(null);

  onMount(async () => {
    try {
      const res = await api.api.arrivals[':token'].$get({ param: { token } });
      const body = await res.json();
      if (!body.ok) {
        error = 'Este enlace no corresponde a ningún despacho.';
        return;
      }
      pass = body.pass;
      qr = await QRCode.toDataURL(`${location.origin}/arrive/${encodeURIComponent(token)}`, { margin: 1, width: 512 });
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
  });
</script>

<svelte:head><title>Despacho · ObraPulse</title></svelte:head>

<main class="bg-graphite min-h-svh p-4 text-lg">
  {#if pass}
    {@const p = pass}
    <article class="bg-card mx-auto max-w-md overflow-hidden rounded-md">
      <div class="caution h-3" aria-hidden="true"></div>
      <div class="flex flex-col gap-1 p-5">
        <p class="font-display text-muted-foreground text-base font-semibold">Pase de despacho, Edificio Los Aromos</p>
        <h1 class="font-display text-3xl leading-tight font-bold">{p.material}</h1>
        <p class="text-muted-foreground">{p.order_id}, {p.quantity} {p.unit}. {p.supplier}</p>
      </div>
      <div class="px-5 pb-5">
        <p class="text-muted-foreground text-sm">Ventana de descarga</p>
        <p class="font-display text-6xl leading-none font-semibold">{hhmm(p.window_start)}–{hhmm(p.window_end)}</p>
      </div>
      <!-- perforation: the stub below is what the gate keeper scans -->
      <div class="border-muted-foreground/40 mx-5 border-t-2 border-dashed" aria-hidden="true"></div>
      <div class="flex flex-col items-center gap-3 p-5">
        {#if p.arrived_ts != null}
          <div class="bg-safe w-full rounded-md p-4 text-white" role="status">
            <p class="font-display text-2xl font-semibold">Llegada registrada a las {hhmm(p.arrived_ts)}</p>
            <p class="text-base">Gracias. Ya puedes descargar.</p>
          </div>
        {:else if qr}
          <img src={qr} alt="Código QR del despacho {p.order_id}" class="w-full max-w-72" />
          <p class="text-center text-base">Al llegar, muestra este código en el portón.</p>
        {/if}
      </div>
    </article>
  {:else if !error}
    <p class="text-white/70">Cargando…</p>
  {/if}

  {#if error}
    <p class="bg-risk mx-auto max-w-md rounded-md p-4 text-base font-semibold text-white" role="alert">{error}</p>
  {/if}
</main>
