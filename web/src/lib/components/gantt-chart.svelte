<script lang="ts">
  // Carta Gantt visual: columna fija con las faenas y línea de tiempo con barras por nivel de ruido, hitos,
  // plazo del aviso a vecinos y la línea de hoy. Las fechas vienen del servidor (CPM); aquí solo se dibujan.
  type Act = {
    id: number;
    edt: string;
    nombre: string;
    hito: boolean;
    dur: number;
    inicio: string;
    fin: string;
    inicio_iso: string;
    fin_iso: string;
    estado: 'terminada' | 'en_curso' | 'por_venir';
    critica: boolean;
    nivel: string | null;
    db_esperado: number | null;
    responsable: string;
    aviso: { limite: string; limite_iso: string; estado: string; dias_habiles: number } | null;
  };

  let { acts, all, today }: { acts: Act[]; all: Act[]; today: string } = $props();

  const DAY = 86_400_000;
  const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const ZOOM = { Ajustar: 0, Mes: 2, Semana: 5, Día: 14 } as const;
  let zoom = $state<keyof typeof ZOOM>('Ajustar');
  let avail = $state(0); // ancho visible del contenedor (Ajustar = toda la obra en pantalla)
  const labelW = $derived(avail && avail < 640 ? 144 : 288); // columna fija más angosta en celular
  const t = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

  // Rango fijo sobre todas las faenas (no cambia al filtrar), con margen al inicio y al final.
  const start = $derived(t(all.reduce((m, a) => (a.inicio_iso < m ? a.inicio_iso : m), today)) - 7 * DAY);
  const end = $derived(t(all.reduce((m, a) => (a.fin_iso > m ? a.fin_iso : m), today)) + 21 * DAY);
  const px = $derived(zoom === 'Ajustar' ? Math.max(0.5, (avail - labelW - 2) / ((end - start) / DAY)) : ZOOM[zoom]);
  const width = $derived(Math.round(((end - start) / DAY) * px));
  const x = (iso: string) => Math.round(((t(iso) - start) / DAY) * px);

  const months = $derived.by(() => {
    const out: { label: string; year: number; left: number; width: number }[] = [];
    const first = new Date(start);
    for (let y = first.getUTCFullYear(), mo = first.getUTCMonth(); Date.UTC(y, mo, 1) < end; mo === 11 ? ((mo = 0), y++) : mo++) {
      const l = Math.max(0, ((Date.UTC(y, mo, 1) - start) / DAY) * px);
      const r = Math.min(width, ((Date.UTC(y, mo + 1, 1) - start) / DAY) * px);
      out.push({ label: MONTHS[mo], year: y, left: l, width: r - l });
    }
    return out;
  });
  const years = $derived(
    months.reduce<{ year: number; left: number; width: number }[]>((acc, m) => {
      const last = acc.at(-1);
      if (last?.year === m.year) last.width += m.width;
      else acc.push({ year: m.year, left: m.left, width: m.width });
      return acc;
    }, []),
  );

  const BAR: Record<string, string> = { alto: 'bg-risk', medio: 'bg-warn', bajo: 'bg-graphite/45' };
  const NOTICE: Record<string, string> = { enviado: 'bg-safe', propuesto: 'bg-warn', aprobado: 'bg-safe' };

  // Al cargar (y al cambiar el zoom) la vista parte unas semanas antes de hoy.
  const scrollToToday = (el: HTMLElement) => {
    el.scrollLeft = zoom === 'Ajustar' ? 0 : Math.max(0, x(today) - 21 * px);
  };
  const measure = (el: HTMLElement) => {
    const ro = new ResizeObserver(() => (avail = el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  };
</script>

<div class="flex min-w-0 flex-col gap-3">
  <div class="flex flex-wrap items-center justify-between gap-3 text-xs">
    <ul class="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1" aria-label="Leyenda">
      <li class="flex items-center gap-1.5"><span class="bg-risk h-2.5 w-5 rounded-sm"></span>Ruido alto</li>
      <li class="flex items-center gap-1.5"><span class="bg-warn h-2.5 w-5 rounded-sm"></span>Medio</li>
      <li class="flex items-center gap-1.5"><span class="bg-graphite/45 h-2.5 w-5 rounded-sm"></span>Bajo</li>
      <li class="flex items-center gap-1.5"><span class="ring-graphite h-2.5 w-5 rounded-sm ring-2"></span>Ruta crítica</li>
      <li class="flex items-center gap-1.5"><span class="bg-graphite size-2.5 rotate-45"></span>Hito</li>
      <li class="flex items-center gap-1.5"><span class="bg-graphite h-3 w-1 rounded-full"></span>Plazo de aviso (verde enviado, rojo atrasado)</li>
      <li class="flex items-center gap-1.5"><span class="bg-info h-3 w-0.5"></span>Hoy</li>
    </ul>
    <div class="flex items-center gap-1" role="group" aria-label="Zoom">
      {#each Object.keys(ZOOM) as z (z)}
        <button
          type="button"
          class={['rounded-md border px-2 py-1', zoom === z ? 'bg-graphite border-graphite text-white' : 'hover:bg-muted']}
          aria-pressed={zoom === z}
          onclick={() => (zoom = z as keyof typeof ZOOM)}>{z}</button
        >
      {/each}
    </div>
  </div>

  <div {@attach measure} {@attach scrollToToday} class="max-h-[70vh] w-full overflow-auto rounded-lg border">
    <div class="relative" style="width: {labelW + width}px">
      <!-- Encabezado: años y meses -->
      <div class="bg-muted sticky top-0 z-20 flex border-b">
        <div style="width: {labelW}px" class="bg-muted sticky left-0 z-30 flex shrink-0 items-end border-r px-3 pb-1.5 text-xs font-semibold">Faena</div>
        <div class="relative h-12" style="width: {width}px">
          {#each years as y (y.year)}
            <span class="text-muted-foreground absolute top-1 truncate border-l pl-1.5 text-xs font-semibold" style="left: {y.left}px; width: {y.width}px">{y.year}</span>
          {/each}
          {#each months as m (`${m.year}-${m.label}`)}
            <span class="text-muted-foreground absolute bottom-1 truncate border-l pl-1 text-[11px] capitalize" style="left: {m.left}px; width: {m.width}px">{m.width > 22 ? m.label : ''}</span>
          {/each}
          <span class="bg-info absolute top-1 -translate-x-1/2 rounded px-1.5 py-0.5 text-[10px] font-semibold text-white" style="left: {x(today)}px">Hoy</span>
        </div>
      </div>

      <!-- Filas -->
      {#each acts as a (a.id)}
        <!-- opacity en los hijos, no en la fila: en la fila crearía un contexto de apilamiento y la línea de hoy taparía la columna fija -->
        <div class="group flex border-b last:border-b-0">
          <div style="width: {labelW}px" class="bg-background group-hover:bg-muted sticky left-0 z-10 flex shrink-0 flex-col justify-center border-r px-3 py-1">
            <span class={['truncate text-sm font-medium', a.estado === 'terminada' && 'opacity-55']} title={a.nombre}><span class="text-muted-foreground mr-1.5 tabular-nums">{a.edt}</span>{a.nombre}</span>
            <span class={['text-muted-foreground truncate text-[11px]', a.estado === 'terminada' && 'opacity-55']}>{a.hito ? a.inicio : `${a.inicio} → ${a.fin} · ${a.dur} dh`} · {a.responsable}</span>
          </div>
          <div class={['group-hover:bg-muted/50 relative h-10', a.estado === 'terminada' && 'opacity-55']} style="width: {width}px">
            {#each months as m (`${m.year}-${m.label}`)}
              <span class="border-border/50 absolute inset-y-0 border-l" style="left: {m.left}px"></span>
            {/each}
            {#if a.hito}
              <span
                class="bg-graphite absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rotate-45"
                style="left: {x(a.inicio_iso)}px"
                title="Hito: {a.nombre} · {a.inicio}"
              ></span>
            {:else}
              {@const left = x(a.inicio_iso)}
              {@const w = Math.max(4, x(a.fin_iso) - left + px)}
              <span
                class={['absolute top-1/2 flex h-5 -translate-y-1/2 items-center overflow-hidden rounded px-1.5 text-[11px] font-semibold', BAR[a.nivel ?? 'bajo'] ?? BAR.bajo, a.nivel === 'medio' ? 'text-graphite' : 'text-white', a.critica && 'ring-graphite ring-2 ring-offset-1']}
                style="left: {left}px; width: {w}px"
                title="{a.nombre}: {a.inicio} → {a.fin} ({a.dur} días hábiles){a.nivel ? ` · ruido ${a.nivel}${a.db_esperado ? ` ~${a.db_esperado} dB` : ''}` : ''}{a.critica ? ' · ruta crítica' : ''}"
              >{w > 70 ? `${a.dur} dh` : ''}</span>
            {/if}
            {#if a.aviso}
              {@const late = a.aviso.estado !== 'enviado' && a.aviso.dias_habiles <= 0}
              <span
                class={['absolute top-1 bottom-1 w-1 -translate-x-1/2 rounded-full', NOTICE[a.aviso.estado] ?? (late ? 'bg-risk' : 'bg-graphite')]}
                style="left: {x(a.aviso.limite_iso)}px"
                title="Aviso a vecinos: plazo {a.aviso.limite} ({a.aviso.estado})"
              ></span>
            {/if}
          </div>
        </div>
      {:else}
        <p class="text-muted-foreground px-3 py-8 text-center text-sm">Sin resultados.</p>
      {/each}

      <!-- Línea de hoy: bajo la columna fija (z-10) y el encabezado (z-20), sobre las barras -->
      <div class="bg-info pointer-events-none absolute top-0 bottom-0 z-[5] w-0.5" style="left: {labelW + x(today)}px"></div>
    </div>
  </div>
</div>
