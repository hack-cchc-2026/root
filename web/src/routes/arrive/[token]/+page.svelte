<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import { Badge } from '#lib/components/ui/badge/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import * as Card from '#lib/components/ui/card/index.js';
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

<main class="mx-auto flex min-h-svh max-w-md flex-col gap-4 p-4">
  <p class="text-sm text-muted-foreground">ObraPulse · Portón</p>

  {#if pass}
    {@const p = pass}
    <Card.Root>
      <Card.Header>
        <div class="flex items-center justify-between gap-2">
          <Card.Title class="text-lg">{p.order_id} · {p.material}</Card.Title>
          {#if p.arrived_ts != null}
            <Badge variant={p.on_time ? 'default' : 'destructive'}>{p.on_time ? 'A tiempo' : 'Atrasado'}</Badge>
          {/if}
        </div>
        <Card.Description>{p.quantity} {p.unit} · {p.supplier}</Card.Description>
      </Card.Header>
      <Card.Content class="flex flex-col gap-4">
        <p>Ventana: <strong>{hhmm(p.window_start)}–{hhmm(p.window_end)}</strong></p>
        {#if p.arrived_ts != null}
          <p>
            Llegada registrada a las <strong>{hhmm(p.arrived_ts)}</strong>{#if p.delay_min}, {p.delay_min} min tarde{/if}.
            Restricción liberada.
          </p>
        {:else}
          <Button size="lg" disabled={busy} onclick={confirm}>Confirmar llegada</Button>
          <p class="text-xs text-muted-foreground">Registra la hora real, libera la restricción y actualiza la puntualidad del proveedor.</p>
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
