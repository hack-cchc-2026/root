<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import { Button } from '#lib/components/ui/button/index.js';
  import { hhmm } from '../../../../../api/src/lib/time.ts';

  // Gate keeper's page (U8): opened by scanning the driver's QR. Only a phone holding GATE_TOKEN can confirm.
  type Pass = Extract<InferResponseType<(typeof api.api.arrivals)[':token']['$get']>, { ok: true }>['pass'];

  const token = page.params.token ?? '';
  let pass = $state<Pass | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);

  async function load() {
    const res = await api.api.arrivals[':token'].$get({ param: { token } });
    const body = await res.json();
    if (body.ok) pass = body.pass;
    else error = 'Este código no corresponde a ningún despacho.';
  }

  async function confirm() {
    let gate = localStorage.getItem('GATE_TOKEN');
    if (!gate) {
      gate = prompt('GATE_TOKEN del portón (se guarda en este celular)');
      if (!gate) return;
      localStorage.setItem('GATE_TOKEN', gate);
    }
    busy = true;
    error = null;
    try {
      // Plain fetch: the route validates the body by hand (parseArrival), so the RPC client has no typed json input.
      const res = await fetch('/api/arrivals', {
        method: 'POST',
        headers: { Authorization: `Bearer ${gate}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ gate: 'qr', token }),
      });
      if (res.status === 401) {
        localStorage.removeItem('GATE_TOKEN');
        error = 'Token del portón inválido; vuelve a intentarlo.';
      } else if (!res.ok) {
        error = `No se pudo registrar (HTTP ${res.status}).`;
      }
      await load();
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    load().catch((e) => (error = e instanceof Error ? e.message : String(e)));
  });
</script>

<svelte:head><title>Confirmar llegada · ObraPulse</title></svelte:head>

<main class="mx-auto flex min-h-svh max-w-md flex-col gap-5 p-5 text-lg">
  <p class="font-display text-muted-foreground border-graphite border-b-4 pb-2 text-base font-semibold">ObraPulse, portón de Los Aromos</p>

  {#if pass}
    {@const p = pass}
    <div>
      <h1 class="font-display text-4xl leading-tight font-bold">{p.material}</h1>
      <p class="text-muted-foreground">{p.order_id}, {p.quantity} {p.unit}. {p.supplier}</p>
    </div>
    <div>
      <p class="text-muted-foreground text-sm">Ventana de descarga</p>
      <p class="font-display text-5xl leading-none font-semibold">{hhmm(p.window_start)}–{hhmm(p.window_end)}</p>
    </div>
    {#if p.arrived_ts != null}
      <div class={['rounded-md p-4', p.on_time ? 'bg-safe text-white' : 'bg-risk text-white']} role="status">
        <p class="font-display text-3xl font-semibold">
          Llegó a las {hhmm(p.arrived_ts)}{p.on_time ? ', a tiempo' : `, ${p.delay_min} min tarde`}
        </p>
        <p class="text-base">Restricción liberada. La puntualidad del proveedor quedó actualizada.</p>
      </div>
    {:else}
      <Button size="lg" class="h-16 text-2xl" disabled={busy} onclick={confirm}>Confirmar llegada</Button>
      <p class="text-muted-foreground text-base">Registra la hora real, libera la restricción y actualiza la puntualidad del proveedor.</p>
    {/if}
  {:else if !error}
    <p class="text-muted-foreground">Cargando…</p>
  {/if}

  {#if error}
    <p class="bg-risk rounded-md p-4 text-base font-semibold text-white" role="alert">{error}</p>
  {/if}
</main>
