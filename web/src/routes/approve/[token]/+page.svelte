<script lang="ts">
  import { page } from '$app/state';
</script>

<h1>Aprobación</h1>
<p>Propuesta: {page.params.token}</p>
<!-- TODO: GET /api/proposals/:token y botones que hacen POST (docs/04-api.md §2) -->
