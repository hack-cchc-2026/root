<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { InferResponseType } from 'hono/client';
  import QRCode from 'qrcode';
  import { api } from '#lib/api.ts';
  import * as Card from '#lib/components/ui/card/index.js';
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

<main class="mx-auto flex min-h-svh max-w-md flex-col gap-4 p-4">
  <p class="text-sm text-muted-foreground">ObraPulse · Obra Los Aromos</p>

  {#if pass}
    {@const p = pass}
    <Card.Root>
      <Card.Header>
        <Card.Title class="text-lg">{p.order_id} · {p.material}</Card.Title>
        <Card.Description>{p.quantity} {p.unit} · {p.supplier}</Card.Description>
      </Card.Header>
      <Card.Content class="flex flex-col items-center gap-4">
        <p class="self-start">Ventana de descarga: <strong>{hhmm(p.window_start)}–{hhmm(p.window_end)}</strong></p>
        {#if p.arrived_ts != null}
          <p class="self-start font-semibold">Llegada registrada a las {hhmm(p.arrived_ts)}. Gracias.</p>
        {:else if qr}
          <img src={qr} alt="Código QR del despacho {p.order_id}" class="w-64 max-w-full" />
          <p class="text-center text-sm text-muted-foreground">Al llegar a la obra, muestra este código en el portón.</p>
        {/if}
      </Card.Content>
    </Card.Root>
  {:else if !error}
    <p class="text-muted-foreground">Cargando…</p>
  {/if}

  {#if error}
    <p class="text-sm text-destructive" role="alert">{error}</p>
  {/if}
</main>
