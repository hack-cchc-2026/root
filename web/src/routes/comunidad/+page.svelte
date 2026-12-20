<script lang="ts">
  // Página del QR del cierro (diseño base: rama feat/comunidades-antiparalisis). Pública: sin login ni token.
  import { onMount } from 'svelte';
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';
  import { Button } from '#lib/components/ui/button/index.js';
  import CalendarIcon from '@lucide/svelte/icons/calendar-clock';
  import ClockIcon from '@lucide/svelte/icons/clock';
  import ShieldCheckIcon from '@lucide/svelte/icons/shield-check';
  import MegaphoneIcon from '@lucide/svelte/icons/megaphone';
  import CheckCircle2Icon from '@lucide/svelte/icons/check-circle-2';
  import MapPinIcon from '@lucide/svelte/icons/map-pin';

  type Info = Extract<InferResponseType<typeof api.api.comunidad.$get>, { ok: true }>;
  type Category = 'ruido' | 'polvo' | 'camiones' | 'horario' | 'seguridad' | 'otro';

  const CATEGORIES: { value: Category; label: string }[] = [
    { value: 'ruido', label: 'Ruido' },
    { value: 'polvo', label: 'Polvo o suciedad' },
    { value: 'camiones', label: 'Camiones o tránsito' },
    { value: 'horario', label: 'Fuera de horario' },
    { value: 'seguridad', label: 'Seguridad' },
    { value: 'otro', label: 'Otro' },
  ];

  let info = $state<Info | null>(null);
  let loadError = $state<string | null>(null);

  let category = $state<Category>('ruido');
  let texto = $state('');
  let contacto = $state('');
  let busy = $state(false);
  let formError = $state<string | null>(null);
  let folio = $state<string | null>(null);

  onMount(async () => {
    try {
      const res = await api.api.comunidad.$get();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      info = (await res.json()) as Info;
    } catch (e) {
      loadError = e instanceof Error ? e.message : String(e);
    }
  });

  async function submit(ev: SubmitEvent) {
    ev.preventDefault();
    formError = null;
    if (texto.trim().length < 5) {
      formError = 'Cuéntenos brevemente qué pasó (mínimo 5 caracteres).';
      return;
    }
    busy = true;
    try {
      const res = await api.api.comunidad.reclamo.$post({ json: { categoria: category, texto: texto.trim(), contacto: contacto.trim() || null } });
      const body = (await res.json()) as { ok: boolean; folio?: string; error?: string };
      if (!body.ok || !body.folio) {
        formError = body.error ?? `No se pudo enviar (HTTP ${res.status}).`;
        return;
      }
      folio = body.folio;
      texto = '';
      contacto = '';
    } catch (e) {
      formError = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>Vecinos · {info?.obra ?? 'Edificio Mirador Los Aromos'}</title></svelte:head>

<div class="bg-background min-h-svh">
  <div class="bg-info h-2.5 w-full" aria-hidden="true"></div>

  <main class="mx-auto flex max-w-lg flex-col gap-5 px-4 py-5 pb-12">
    {#if loadError}
      <p class="bg-card border-risk text-risk rounded-lg border-2 p-4 text-sm font-semibold" role="alert">No pudimos cargar los datos de la obra: {loadError}</p>
    {:else if !info}
      <p class="text-muted-foreground py-12 text-center">Cargando información de la obra…</p>
    {:else}
      <header class="flex flex-col gap-3">
        <div>
          <span class="bg-graphite font-display inline-flex rounded-sm px-2 py-0.5 text-xs font-semibold tracking-wider text-white uppercase">Información para vecinos</span>
          <h1 class="font-display text-foreground mt-2 text-3xl leading-tight font-bold sm:text-4xl">{info.obra}</h1>
          <p class="text-muted-foreground mt-1 flex items-center gap-1.5 text-sm font-medium"><MapPinIcon class="size-4 shrink-0" />{info.comuna} · hoy {info.hoy}</p>
        </div>

        <section class="bg-card border-info rounded-lg border-2 p-4 shadow-xs" aria-label="Avance y fecha de término">
          <div class="flex items-start justify-between gap-3">
            <div>
              <p class="text-info flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase"><CalendarIcon class="size-4" />Término según programa</p>
              <p class="font-display text-foreground mt-1 text-3xl leading-none font-bold">{info.termino}</p>
            </div>
            <span class="bg-info/10 text-info font-display shrink-0 rounded-md px-2.5 py-1 text-xl font-bold">{info.avance_pct}%</span>
          </div>
          <div class="bg-muted mt-3 h-3 w-full overflow-hidden rounded-full" role="progressbar" aria-label="Avance según programa" aria-valuenow={info.avance_pct} aria-valuemin={0} aria-valuemax={100}>
            <div class="bg-info h-full rounded-full" style:width="{Math.max(4, info.avance_pct)}%"></div>
          </div>
          {#if info.fase}<p class="text-muted-foreground mt-2.5 text-sm"><strong class="text-foreground">Hoy:</strong> {info.fase}</p>{/if}
        </section>
      </header>

      <section aria-labelledby="reporte-h" class="bg-card rounded-lg border p-4 shadow-xs">
        <h2 id="reporte-h" class="font-display text-2xl font-bold">Reportar a la obra</h2>
        <p class="text-muted-foreground mt-0.5 text-sm">Toma menos de 30 segundos. Puede ser anónimo o dejar un contacto para responderle.</p>

        {#if folio}
          <div class="bg-safe mt-4 flex flex-col gap-2 rounded-md p-4 text-white" role="status">
            <p class="font-display flex items-center gap-2 text-2xl font-bold"><CheckCircle2Icon class="size-6 shrink-0" />Reporte recibido</p>
            <p class="text-sm">La obra revisa su reporte y el jefe de obra aprueba la respuesta. Su número de seguimiento:</p>
            <p class="font-display text-safe self-start rounded-sm bg-white px-3 py-1 text-2xl font-bold tracking-wider">{folio}</p>
            <Button variant="outline" class="text-graphite mt-2 self-start bg-white hover:bg-white/90" onclick={() => (folio = null)}>Enviar otro reporte</Button>
          </div>
        {:else}
          <form class="mt-4 flex flex-col gap-4" onsubmit={submit}>
            <fieldset class="flex flex-col gap-2">
              <legend class="text-sm font-semibold">¿Sobre qué nos escribe?</legend>
              <div class="grid grid-cols-2 gap-2">
                {#each CATEGORIES as c (c.value)}
                  <button
                    type="button"
                    aria-pressed={category === c.value}
                    onclick={() => (category = c.value)}
                    class={['min-h-11 rounded-md border px-2.5 py-2 text-sm font-semibold transition-colors', category === c.value ? 'border-graphite bg-graphite text-white' : 'border-input bg-background hover:bg-muted']}
                  >{c.label}</button>
                {/each}
              </div>
            </fieldset>

            <label class="flex flex-col gap-1.5 text-sm font-semibold">
              Cuéntenos brevemente
              <textarea bind:value={texto} maxlength="500" rows="3" required placeholder="Ej.: golpes fuertes hacia el edificio de al lado desde las 8:15." class="border-input bg-background rounded-md border p-3 text-base font-normal"></textarea>
            </label>

            <label class="text-muted-foreground flex flex-col gap-1 text-xs font-semibold">
              Teléfono, correo o depto (opcional)
              <input type="text" bind:value={contacto} maxlength="160" placeholder="Para responderle" class="border-input bg-background text-foreground rounded-md border px-3 py-2 text-sm font-normal" />
            </label>

            {#if formError}<p class="bg-risk/10 text-risk rounded-md px-3 py-2 text-sm font-semibold" role="alert">{formError}</p>{/if}

            <Button type="submit" size="lg" class="bg-risk hover:bg-risk/90 h-12 text-lg font-bold text-white" disabled={busy}>{busy ? 'Enviando…' : 'Enviar reporte'}</Button>
          </form>
        {/if}
      </section>

      <section aria-labelledby="avisos-h" class="flex flex-col gap-2.5">
        <h2 id="avisos-h" class="font-display flex items-center gap-2 text-2xl font-bold"><MegaphoneIcon class="text-info size-5" />Avisos de faenas ruidosas</h2>
        {#each info.avisos as a (a.id)}
          <article class="bg-card border-risk rounded-lg border border-l-4 p-3.5 shadow-xs">
            <p class="text-muted-foreground text-xs font-semibold">{a.desde} al {a.hasta}</p>
            <p class="mt-1 leading-snug font-bold">{a.faena}</p>
            {#if a.texto}<p class="text-muted-foreground mt-1 text-sm leading-relaxed whitespace-pre-line">{a.texto}</p>{/if}
          </article>
        {:else}
          <p class="bg-card text-muted-foreground rounded-lg border p-4 text-sm">No hay faenas ruidosas avisadas por ahora.</p>
        {/each}
      </section>

      <section aria-labelledby="info-h" class="bg-card flex flex-col gap-4 rounded-lg border p-4 shadow-xs">
        <h2 id="info-h" class="font-display text-2xl font-bold">Información de la obra</h2>
        <div>
          <p class="flex items-center gap-1.5 text-sm font-bold"><ClockIcon class="text-info size-4" />Horario de faenas</p>
          <p class="text-sm">{info.horario}. Domingos y festivos sin faenas.</p>
        </div>
        {#if info.medidas.length}
          <div class="border-t pt-3">
            <p class="mb-2 flex items-center gap-1.5 text-sm font-bold"><ShieldCheckIcon class="text-safe size-4" />Medidas de hoy para cuidar a los vecinos</p>
            <ul class="flex flex-col gap-1.5 text-sm">
              {#each info.medidas as m (m)}
                <li class="flex items-start gap-2"><span class="bg-safe mt-1.5 inline-block size-2 shrink-0 rounded-full"></span>{m}</li>
              {/each}
            </ul>
          </div>
        {/if}
        <p class="text-muted-foreground border-t pt-3 text-xs">
          {#if info.responsable}Responsable: {info.responsable}, jefe de obra. {/if}La obra mide ruido con un sensor propio de forma indicativa y preventiva; no reemplaza la fiscalización oficial.
        </p>
      </section>
    {/if}
  </main>
</div>
