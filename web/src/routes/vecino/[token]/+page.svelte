<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import { Button } from '#lib/components/ui/button/index.js';

  type View = Extract<InferResponseType<(typeof api.api.vecino)[':token']['$get']>, { ok: true }>;

  const token = page.params.token ?? '';
  const WHEN = [
    { label: 'Ahora', min: 0 },
    { label: 'Hace 15 min', min: 15 },
    { label: 'Hace 30 min', min: 30 },
    { label: 'Hace 1 hora', min: 60 },
  ];

  let view = $state<View | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);
  let texto = $state('');
  let minutos = $state(0);
  let sent = $state<string | null>(null);

  async function load() {
    const res = await api.api.vecino[':token'].$get({ param: { token } });
    const body = await res.json();
    if (body.ok) view = body;
    else error = res.status === 404 ? 'Este enlace no es válido.' : body.error;
  }

  async function report(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = null;
    try {
      // Plain fetch: the route validates the body by hand (parseComplaint), so the RPC client has no typed json input.
      const res = await fetch(`/api/vecino/${encodeURIComponent(token)}/reclamo`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ texto: texto.trim() || null, minutos_atras: minutos }),
      });
      const body = (await res.json()) as { ok: boolean; hora?: string; error?: string };
      if (!body.ok) {
        error = body.error ?? `No se pudo enviar (HTTP ${res.status}).`;
        return;
      }
      sent = body.hora ?? '';
      texto = '';
      await load();
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      busy = false;
    }
  }

  onMount(() => {
    load().catch((e) => (error = e instanceof Error ? e.message : String(e)));
  });
</script>

<svelte:head><title>Ruido de la obra · Edificio Mirador Los Aromos</title></svelte:head>

<main class="mx-auto flex min-h-svh max-w-md flex-col text-lg">
  <div class="bg-info h-3" aria-hidden="true"></div>
  {#if view}
    <div class="flex flex-col gap-6 p-5">
      <header>
        <p class="font-display text-muted-foreground text-base font-semibold">Obra Edificio Mirador Los Aromos, Ñuñoa</p>
        <h1 class="font-display text-4xl leading-tight font-bold">Faenas ruidosas</h1>
        <p class="text-muted-foreground mt-1">Para {view.receptor.nombre}. Hoy {view.hoy}. Horario de faenas: {view.horario}.</p>
      </header>

      <section aria-labelledby="rep-h" class="bg-card flex flex-col gap-3 rounded-md p-4">
        <h2 id="rep-h" class="font-display text-2xl font-semibold">¿Le molesta el ruido?</h2>
        {#if sent != null}
          <p class="bg-safe rounded-md p-3 text-white" role="status">
            Recibimos su reporte{sent ? ` de las ${sent}` : ''}. El jefe de obra lo revisa y le responderá por este medio.
          </p>
        {/if}
        <form class="flex flex-col gap-3" onsubmit={report}>
          <fieldset class="flex flex-col gap-2">
            <legend class="mb-1 text-base">¿Cuándo?</legend>
            <div class="grid grid-cols-2 gap-2">
              {#each WHEN as w (w.min)}
                <label class={['flex cursor-pointer items-center justify-center rounded-md border p-2 text-base', minutos === w.min && 'bg-graphite border-graphite text-white']}>
                  <input type="radio" name="when" value={w.min} bind:group={minutos} class="sr-only" />
                  {w.label}
                </label>
              {/each}
            </div>
          </fieldset>
          <label class="flex flex-col gap-1 text-base">
            Comentario (opcional)
            <textarea bind:value={texto} maxlength="500" rows="3" placeholder="Ej.: golpes fuertes desde las 8:00" class="bg-background rounded-md border p-3 text-lg"></textarea>
          </label>
          <Button type="submit" size="lg" class="bg-risk hover:bg-risk/90 h-14 text-xl text-white" disabled={busy}>Reportar ruido</Button>
        </form>
      </section>

      <section aria-labelledby="cal-h">
        <h2 id="cal-h" class="font-display mb-2 text-2xl font-semibold">Próximas 3 semanas</h2>
        {#if view.calendario.length}
          <ul class="flex flex-col gap-2">
            {#each view.calendario as c, i (i)}
              <li class={['border-l-4 pl-3', c.nivel === 'alto' ? 'border-risk' : 'border-warn']}>
                <p class="font-semibold">{c.faena}</p>
                <p class="text-muted-foreground text-base">
                  {c.en_curso ? `En curso, hasta ${c.hasta}` : `${c.desde} a ${c.hasta}`} · ruido {c.nivel === 'alto' ? 'alto' : 'moderado'}
                </p>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="text-muted-foreground">No hay faenas ruidosas programadas.</p>
        {/if}
      </section>

      {#if view.avisos.length}
        <section aria-labelledby="av-h">
          <h2 id="av-h" class="font-display mb-2 text-2xl font-semibold">Avisos de la obra</h2>
          <ul class="flex flex-col gap-3">
            {#each view.avisos as a, i (i)}
              <li class="bg-card rounded-md p-3">
                <p class="font-semibold">{a.faena}</p>
                <p class="text-base whitespace-pre-line">{a.texto}</p>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      {#if view.mis_reportes.length}
        <section aria-labelledby="mine-h">
          <h2 id="mine-h" class="font-display mb-2 text-2xl font-semibold">Sus reportes</h2>
          <ul class="flex flex-col gap-3">
            {#each view.mis_reportes as r (r.id)}
              <li class="bg-card rounded-md p-3 text-base">
                <p class="font-semibold">{r.hora}{r.texto ? `: «${r.texto}»` : ''}</p>
                {#if r.respuesta}
                  <p class="mt-1 whitespace-pre-line"><strong>Respuesta de la obra:</strong> {r.respuesta}</p>
                {:else}
                  <p class="text-muted-foreground mt-1">En revisión.</p>
                {/if}
              </li>
            {/each}
          </ul>
        </section>
      {/if}
    </div>
  {:else if !error}
    <p class="text-muted-foreground p-5">Cargando…</p>
  {/if}

  {#if error}
    <p class="text-risk p-5 text-base font-semibold" role="alert">{error}</p>
  {/if}
</main>
