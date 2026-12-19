<script lang="ts">
  import { api } from '#lib/api.ts';

  const health = api.api.health.$get().then((r) => r.json());
</script>

<h1>ObraPulse</h1>
{#await health}
  <p>Conectando con la API…</p>
{:then h}
  <p>API OK · {h.tables} tablas en D1</p>
{:catch e}
  <p>API no responde: {e.message}</p>
{/await}
