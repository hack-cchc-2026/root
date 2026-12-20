<script lang="ts">
  import * as Sheet from '#lib/components/ui/sheet/index.js';
  import { Button } from '#lib/components/ui/button/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import { adminPost } from '#lib/admin.ts';
  import UploadIcon from '@lucide/svelte/icons/upload';

  // Importar la carta Gantt: pegar las filas desde Excel o subir un CSV. Las fechas las recalcula el servidor (CPM).
  let { inicio = '', onimported }: { inicio?: string; onimported?: () => void } = $props();

  const EXAMPLE = 'ID\tEDT\tActividad\tDuración\tPredecesoras\n1\t0\tInicio de obra\t0\t\n2\t1.1\tInstalación de faenas\t10\t1FC';

  type Result = { actividades: number; dependencias: number; inicio: string; termino: string; criticas: number; tareas_hoy: number };

  let open = $state(false);
  let texto = $state('');
  let fecha = $state('');
  let busy = $state(false);
  let error = $state<string | null>(null);
  let result = $state<Result | null>(null);

  function onOpenChange(v: boolean) {
    if (v) {
      fecha ||= inicio;
      error = null;
      result = null;
    }
  }

  async function loadFile(e: Event) {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    if (/\.xlsx?$/i.test(file.name)) {
      error = 'Excel no se lee directo: en Excel usa Archivo → Guardar como → CSV, o copia las filas y pégalas aquí.';
      return;
    }
    texto = await file.text();
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (!confirm('Se reemplaza la Gantt de la obra: actividades, avisos a vecinos pendientes y tareas de la Gantt. Mediciones, alertas y reclamos se conservan. ¿Importar?')) return;
    busy = true;
    error = null;
    try {
      const r = await adminPost<Result>('/api/admin/gantt', { texto, inicio: fecha });
      if (r) {
        result = r;
        texto = '';
        onimported?.();
      }
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      busy = false;
    }
  }
</script>

<Sheet.Root bind:open {onOpenChange}>
  <Sheet.Trigger>
    {#snippet child({ props })}
      <Button {...props} size="sm" variant="outline"><UploadIcon />Importar Gantt</Button>
    {/snippet}
  </Sheet.Trigger>
  <Sheet.Content class="w-full overflow-y-auto sm:max-w-lg">
    <Sheet.Header>
      <Sheet.Title>Importar carta Gantt</Sheet.Title>
      <Sheet.Description>
        Necesita las columnas <strong>ID, EDT, Actividad, Duración (días hábiles) y Predecesoras</strong> (ej. 12FC-3) con su encabezado. Las fechas, la holgura y la ruta crítica se recalculan desde la fecha de inicio con los feriados de la obra; luego se clasifica el ruido y se planifican avisos y tareas.
      </Sheet.Description>
    </Sheet.Header>
    <form class="flex flex-col gap-4 px-4 pb-4" onsubmit={submit}>
      <div class="grid gap-1.5">
        <Label for="gantt-inicio">Fecha de inicio de la obra</Label>
        <Input id="gantt-inicio" type="date" required bind:value={fecha} />
      </div>
      <div class="grid gap-1.5">
        <Label for="gantt-file">Archivo CSV (opcional)</Label>
        <Input id="gantt-file" type="file" accept=".csv,.tsv,.txt,.xlsx,.xls" onchange={loadFile} />
      </div>
      <div class="grid gap-1.5">
        <Label for="gantt-texto">O pega aquí las filas copiadas desde Excel</Label>
        <textarea
          id="gantt-texto"
          required
          rows="12"
          spellcheck="false"
          placeholder={EXAMPLE}
          class="border-input bg-background focus-visible:ring-ring/50 rounded-md border px-3 py-2 font-mono text-xs outline-none focus-visible:ring-3"
          bind:value={texto}
        ></textarea>
      </div>
      {#if error}<p class="text-risk text-sm font-semibold" role="alert">{error}</p>{/if}
      {#if result}
        <p class="text-safe text-sm font-semibold" role="status">
          Importada: {result.actividades} actividades, {result.dependencias} precedencias, {result.criticas} en ruta crítica. Programa del {result.inicio} al {result.termino}; {result.tareas_hoy} tareas de la Gantt para hoy.
        </p>
      {/if}
      <Button type="submit" disabled={busy || !texto.trim()}>{busy ? 'Importando…' : 'Importar y recalcular'}</Button>
    </form>
  </Sheet.Content>
</Sheet.Root>
