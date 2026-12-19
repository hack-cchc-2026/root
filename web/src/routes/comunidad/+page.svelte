<script lang="ts">
  import { onMount } from 'svelte';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Badge } from '#lib/components/ui/badge/index.js';
  import CalendarIcon from '@lucide/svelte/icons/calendar-clock';
  import ClockIcon from '@lucide/svelte/icons/clock';
  import ShieldCheckIcon from '@lucide/svelte/icons/shield-check';
  import PhoneIcon from '@lucide/svelte/icons/phone';
  import MailIcon from '@lucide/svelte/icons/mail';
  import MegaphoneIcon from '@lucide/svelte/icons/megaphone';
  import CheckCircle2Icon from '@lucide/svelte/icons/check-circle-2';
  import MapPinIcon from '@lucide/svelte/icons/map-pin';

  type Category = 'ruido' | 'polvo' | 'transito_camiones' | 'horarios' | 'seguridad' | 'otro';
  type NoticeCategory = 'ruido' | 'transito' | 'polvo' | 'general';

  type SiteInfo = {
    project_name: string;
    address: string;
    estimated_end_date: string;
    current_phase: string;
    progress_pct: number;
    work_hours_weekday: string;
    work_hours_saturday: string;
    work_hours_note: string;
    mitigation_measures: string[];
    contact_name: string;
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

  type InfoResponse = {
    ok: true;
    site: SiteInfo | null;
    notices: Notice[];
    noise_status: { open_noise_alerts: number; today: string | null };
  };

  const CATEGORY_CHIPS: { value: Category; label: string }[] = [
    { value: 'ruido', label: 'Ruido molesto' },
    { value: 'polvo', label: 'Polvo / Suciedad' },
    { value: 'transito_camiones', label: 'Camiones / Tránsito' },
    { value: 'horarios', label: 'Horarios' },
    { value: 'seguridad', label: 'Seguridad' },
    { value: 'otro', label: 'Otro' },
  ];

  const NOTICE_STYLE: Record<NoticeCategory, { label: string; border: string; badge: string }> = {
    ruido: { label: 'Ruido controlado', border: 'border-risk', badge: 'bg-risk text-white' },
    transito: { label: 'Tránsito / Camiones', border: 'border-info', badge: 'bg-info text-white' },
    polvo: { label: 'Polvo / Aseo', border: 'border-warn', badge: 'bg-warn text-graphite' },
    general: { label: 'Aviso general', border: 'border-graphite', badge: 'bg-graphite text-white' },
  };

  function formatDateEs(iso: string): string {
    const parts = iso.split('-').map(Number);
    if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return iso;
    const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2], 12));
    return d.toLocaleDateString('es-CL', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'America/Santiago',
    });
  }

  let info = $state<InfoResponse | null>(null);
  let loading = $state(true);
  let loadError = $state<string | null>(null);

  let category = $state<Category>('ruido');
  let description = $state('');
  let neighborName = $state('');
  let neighborContact = $state('');
  let busy = $state(false);
  let formError = $state<string | null>(null);
  let submittedFolio = $state<string | null>(null);

  async function loadInfo() {
    try {
      const res = await fetch('/api/comunidad/info');
      const body = (await res.json()) as InfoResponse & { error?: string };
      if (!res.ok || !body.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      info = body;
      loadError = null;
    } catch (e) {
      loadError = e instanceof Error ? e.message : String(e);
    } finally {
      loading = false;
    }
  }

  async function submitComplaint(ev: SubmitEvent) {
    ev.preventDefault();
    formError = null;
    if (description.trim().length < 5) {
      formError = 'Cuéntanos brevemente qué ocurrió (mínimo 5 caracteres).';
      return;
    }
    busy = true;
    try {
      const res = await fetch('/api/comunidad/quejas', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          category,
          description: description.trim(),
          neighbor_name: neighborName.trim() || null,
          neighbor_contact: neighborContact.trim() || null,
        }),
      });
      const body = (await res.json()) as { ok?: boolean; folio?: string; error?: string };
      if (!res.ok || !body.ok || !body.folio) {
        formError = body.error ?? `No se pudo enviar (HTTP ${res.status}).`;
        return;
      }
      submittedFolio = body.folio;
      description = '';
      neighborName = '';
      neighborContact = '';
    } catch (e) {
      formError = e instanceof Error ? e.message : String(e);
    } finally {
      busy = false;
    }
  }

  function resetForm() {
    submittedFolio = null;
    formError = null;
    category = 'ruido';
  }

  onMount(loadInfo);
</script>

<svelte:head>
  <title>Información para Vecinos · {info?.site?.project_name ?? 'Edificio Mirador Los Aromos'}</title>
</svelte:head>

<div class="bg-background min-h-svh">
  <div class="bg-info h-2.5 w-full" aria-hidden="true"></div>

  <main class="mx-auto flex max-w-lg flex-col gap-5 px-4 py-5 pb-12">
    {#if loading}
      <p class="text-muted-foreground py-12 text-center text-base">Cargando información de la obra…</p>
    {:else if loadError}
      <div class="bg-card border-risk rounded-lg border-2 p-4 text-sm font-semibold text-risk" role="alert">
        No pudimos cargar los datos de la obra: {loadError}
      </div>
    {:else if info?.site}
      {@const site = info.site}

      <!-- Cabecera de la Obra + Término estimado -->
      <header class="flex flex-col gap-3">
        <div>
          <div class="flex flex-wrap items-center gap-1.5">
            <span class="bg-graphite inline-flex items-center rounded-sm px-2 py-0.5 font-display text-xs font-semibold tracking-wider text-white uppercase">
              Canal Vecinal Oficial
            </span>
            <span class="border-safe/40 bg-safe/10 text-safe inline-flex items-center rounded-sm border px-2 py-0.5 text-[11px] font-bold">
              Transparencia inspirada en Manual de Relacionamiento Comunitario (Compromiso PRO)
            </span>
          </div>
          <h1 class="font-display mt-2 text-3xl leading-tight font-bold text-foreground sm:text-4xl">
            {site.project_name}
          </h1>
          <p class="text-muted-foreground mt-1 flex items-center gap-1.5 text-sm font-medium">
            <MapPinIcon class="size-4 shrink-0" />
            {site.address}
          </p>
        </div>

        <!-- Tarjeta destacada: Fecha estimada de término de obra -->
        <section class="bg-card border-info overflow-hidden rounded-lg border-2 shadow-xs" aria-label="Avance y fecha de término">
          <div class="p-4">
            <div class="flex items-start justify-between gap-3">
              <div>
                <p class="text-info flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase">
                  <CalendarIcon class="size-4" />
                  Fecha estimada de término
                </p>
                <p class="font-display mt-1 text-3xl leading-none font-bold text-foreground">
                  {formatDateEs(site.estimated_end_date)}
                </p>
              </div>
              <span class="bg-info/10 text-info shrink-0 rounded-md px-2.5 py-1 font-display text-xl font-bold">
                {site.progress_pct}%
              </span>
            </div>

            <div class="bg-muted mt-3 h-3 w-full overflow-hidden rounded-full" role="progressbar" aria-valuenow={site.progress_pct} aria-valuemin={0} aria-valuemax={100}>
              <div class="bg-info h-full rounded-full transition-all" style:width="{Math.max(4, Math.min(100, site.progress_pct))}%"></div>
            </div>

            <p class="text-muted-foreground mt-2.5 text-sm">
              <strong class="text-foreground">Etapa actual:</strong> {site.current_phase}
            </p>
          </div>
        </section>
      </header>

      <!-- Formulario rápido: Enviar queja o aviso a la obra (< 30 s) -->
      <section aria-labelledby="queja-h" class="bg-card rounded-lg border p-4 shadow-xs">
        <h2 id="queja-h" class="font-display text-2xl font-bold">Enviar queja o aviso a la obra</h2>
        <p class="text-muted-foreground mt-0.5 text-sm">
          Toma menos de 30 segundos. Puede ser anónimo o dejar su contacto para responderle.
        </p>

        {#if submittedFolio}
          <div class="bg-safe mt-4 flex flex-col gap-2 rounded-md p-4 text-white" role="status">
            <div class="flex items-center gap-2">
              <CheckCircle2Icon class="size-6 shrink-0" />
              <p class="font-display text-2xl font-bold">¡Reporte recibido!</p>
            </div>
            <p class="text-sm leading-relaxed">
              Tu mensaje quedó registrado en el panel del Jefe de Obra con el folio de seguimiento:
            </p>
            <p class="font-display inline-block self-start rounded-sm bg-white px-3 py-1 text-2xl font-bold tracking-wider text-safe">
              {submittedFolio}
            </p>
            <Button variant="outline" class="mt-2 self-start bg-white text-graphite hover:bg-white/90" onclick={resetForm}>
              Enviar otro reporte
            </Button>
          </div>
        {:else}
          <form class="mt-4 flex flex-col gap-4" onsubmit={submitComplaint}>
            <fieldset class="flex flex-col gap-2">
              <legend class="text-sm font-semibold">¿Sobre qué nos escribe?</legend>
              <div class="grid grid-cols-2 gap-2">
                {#each CATEGORY_CHIPS as chip (chip.value)}
                  <button
                    type="button"
                    onclick={() => (category = chip.value)}
                    class={[
                      'min-h-[44px] rounded-md border px-2.5 py-2 text-center text-sm font-semibold transition-colors',
                      category === chip.value
                        ? 'border-graphite bg-graphite text-white shadow-xs'
                        : 'border-input bg-background text-foreground hover:bg-muted',
                    ]}
                  >
                    {chip.label}
                  </button>
                {/each}
              </div>
            </fieldset>

            <label class="flex flex-col gap-1.5 text-sm font-semibold">
              Cuéntenos brevemente
              <textarea
                bind:value={description}
                maxlength="1000"
                rows="3"
                required
                placeholder="Ej.: ruido fuerte en el sector norte o camión bloqueando salida."
                class="border-input bg-background rounded-md border p-3 text-base font-normal"
              ></textarea>
            </label>

            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label class="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                Su nombre (opcional)
                <input
                  type="text"
                  bind:value={neighborName}
                  maxlength="120"
                  placeholder="Puede dejarlo vacío"
                  class="border-input bg-background text-foreground rounded-md border px-3 py-2 text-sm font-normal"
                />
              </label>
              <label class="flex flex-col gap-1 text-xs font-semibold text-muted-foreground">
                Teléfono, correo o depto (opcional)
                <input
                  type="text"
                  bind:value={neighborContact}
                  maxlength="160"
                  placeholder="Para responderle"
                  class="border-input bg-background text-foreground rounded-md border px-3 py-2 text-sm font-normal"
                />
              </label>
            </div>

            {#if formError}
              <p class="bg-risk/10 text-risk rounded-md px-3 py-2 text-sm font-semibold" role="alert">{formError}</p>
            {/if}

            <Button type="submit" size="lg" class="bg-risk hover:bg-risk/90 h-13 text-lg font-bold text-white" disabled={busy}>
              {busy ? 'Enviando…' : 'Enviar reporte a la obra'}
            </Button>
          </form>
        {/if}
      </section>

      <!-- Avisos de la Semana (Transparencia) -->
      <section aria-labelledby="avisos-h" class="flex flex-col gap-2.5">
        <h2 id="avisos-h" class="font-display flex items-center gap-2 text-2xl font-bold">
          <MegaphoneIcon class="text-info size-5" />
          Avisos de la semana
        </h2>
        {#if info.notices.length === 0}
          <p class="bg-card text-muted-foreground rounded-lg border p-4 text-sm">
            No hay trabajos especiales ni cortes programados para esta semana.
          </p>
        {:else}
          <ul class="flex flex-col gap-2.5">
            {#each info.notices as n (n.id)}
              {@const st = NOTICE_STYLE[n.category] ?? NOTICE_STYLE.general}
              <li class={['bg-card rounded-lg border border-l-4 p-3.5 shadow-xs', st.border]}>
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <Badge class={['text-[11px] font-bold', st.badge]}>{st.label}</Badge>
                  <span class="text-muted-foreground text-xs font-semibold">{n.scheduled_for}</span>
                </div>
                <p class="mt-1.5 text-base leading-snug font-bold">{n.title}</p>
                <p class="text-muted-foreground mt-1 text-sm leading-relaxed">{n.body}</p>
              </li>
            {/each}
          </ul>
        {/if}
      </section>

      <!-- Información Extra: Horarios, Mitigación y Contacto -->
      <section aria-labelledby="info-h" class="bg-card flex flex-col gap-4 rounded-lg border p-4 shadow-xs">
        <h2 id="info-h" class="font-display text-2xl font-bold">Información de la obra</h2>

        <div class="flex flex-col gap-1.5">
          <p class="flex items-center gap-1.5 text-sm font-bold">
            <ClockIcon class="text-info size-4" />
            Horarios permitidos de faena
          </p>
          <p class="text-sm">{site.work_hours_weekday}</p>
          <p class="text-sm">{site.work_hours_saturday}</p>
          <p class="text-muted-foreground text-xs">{site.work_hours_note}</p>
        </div>

        <div class="border-t pt-3">
          <p class="mb-2 flex items-center gap-1.5 text-sm font-bold">
            <ShieldCheckIcon class="text-safe size-4" />
            Medidas activas de cuidado vecinal
          </p>
          <ul class="flex flex-col gap-1.5 text-sm">
            {#each site.mitigation_measures as m (m)}
              <li class="flex items-start gap-2">
                <span class="bg-safe mt-1.5 inline-block size-2 shrink-0 rounded-full"></span>
                <span>{m}</span>
              </li>
            {/each}
          </ul>
        </div>

        <div class="border-t pt-3">
          <p class="text-sm font-bold">Contacto comunitario directo</p>
          <p class="text-muted-foreground text-sm">{site.contact_name}</p>
          <div class="mt-2 flex flex-col gap-1.5 text-sm">
            <a href="tel:{site.contact_phone}" class="text-info flex items-center gap-2 font-semibold hover:underline">
              <PhoneIcon class="size-4" />
              {site.contact_phone}
            </a>
            <a href="mailto:{site.contact_email}" class="text-info flex items-center gap-2 font-semibold hover:underline">
              <MailIcon class="size-4" />
              {site.contact_email}
            </a>
          </div>
        </div>
      </section>
    {/if}
  </main>
</div>
