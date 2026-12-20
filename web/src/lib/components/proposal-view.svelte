<script lang="ts">
  // Lo que el jefe de obra revisa antes de decidir: aviso, respuesta con expediente o reclasificación.
  import type { InferResponseType } from 'hono/client';
  import { api } from '#lib/api.ts';

  export type Proposal = Extract<InferResponseType<(typeof api.api.proposals)[':token']['$get']>, { ok: true }>['proposal'];
  let { p }: { p: Proposal } = $props();
</script>

{#if 'fecha_limite' in p.plan}
  <dl class="bg-card grid grid-cols-2 gap-4 rounded-md p-4">
    <div class="col-span-2">
      <dt class="text-muted-foreground text-sm">Faena</dt>
      <dd class="font-semibold">{p.plan.faena}</dd>
    </div>
    <div>
      <dt class="text-muted-foreground text-sm">Parte</dt>
      <dd class="font-display text-3xl leading-none font-semibold">{p.labels.inicio}</dd>
    </div>
    <div>
      <dt class="text-muted-foreground text-sm">Plazo de aviso</dt>
      <dd class="font-display text-risk text-3xl leading-none font-semibold">{p.labels.fecha_limite}</dd>
    </div>
  </dl>
  <section aria-labelledby="txt-h">
    <h2 id="txt-h" class="font-display mb-2 text-2xl font-semibold">Texto que recibirán</h2>
    <p class="border-graphite border-l-4 pl-3 whitespace-pre-line">{p.plan.texto}</p>
  </section>
{:else if 'complaint_id' in p.plan}
  <p class="text-muted-foreground">{p.plan.receptor}, reclamo de las {p.plan.hora}</p>
  {#if p.expediente}
    {@const x = p.expediente}
    <section aria-labelledby="exp-h" class="bg-card flex flex-col gap-2 rounded-md p-4 text-base">
      <h2 id="exp-h" class="font-display text-2xl font-semibold">Expediente</h2>
      {#if x.reclamo.texto}<p>«{x.reclamo.texto}»</p>{/if}
      <p>
        <strong>Medición {x.medicion.ventana}:</strong>
        {#if x.medicion.sin_datos}sin datos del sensor.{:else}máx {x.medicion.leq_max_db} dB, promedio {x.medicion.leq_promedio_db} dB, {x.medicion.minutos_sobre_limite} min sobre {x.medicion.limite_db} dB.{/if}
      </p>
      <p><strong>Faena activa:</strong> {x.faena ? `${x.faena.nombre} (${x.faena.nivel ?? 's/n'})` : 'ninguna ruidosa'}</p>
      <p>
        <strong>Aviso previo:</strong>
        {#if x.aviso_previo}{x.aviso_previo.enviado ? `enviado ${x.aviso_previo.enviado}` : 'no enviado'}{x.aviso_previo.a_tiempo === false ? ', fuera de plazo' : ''}{:else}no correspondía{/if}
      </p>
      {#each x.medidas_registradas as m, i (i)}
        <p><strong>{m.hora}, a {m.a}:</strong> {m.mensaje}</p>
      {/each}
      <p class="text-muted-foreground text-sm">Medición referencial del sensor de la obra, no es una medición oficial.</p>
    </section>
  {/if}
  <section aria-labelledby="txt-h">
    <h2 id="txt-h" class="font-display mb-2 text-2xl font-semibold">Respuesta propuesta</h2>
    <p class="border-graphite border-l-4 pl-3 whitespace-pre-line">{p.plan.texto}</p>
  </section>
{:else}
  <p><strong>{p.plan.faena}</strong>: de {p.plan.nivel_actual ?? 'sin nivel'} a {p.plan.nivel} ({p.plan.db_esperado} dB esperados).</p>
  <p class="text-muted-foreground">{p.plan.motivo}</p>
{/if}
