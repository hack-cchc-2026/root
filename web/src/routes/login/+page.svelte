<script lang="ts">
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { Button } from '#lib/components/ui/button/index.js';
  import * as Card from '#lib/components/ui/card/index.js';
  import { Input } from '#lib/components/ui/input/index.js';
  import { Label } from '#lib/components/ui/label/index.js';
  import Volume2Icon from '@lucide/svelte/icons/volume-2';

  let usuario = $state('');
  let password = $state('');
  let error = $state<string | null>(null);
  let busy = $state(false);

  // Only same-site paths: never redirect to another origin from the query string.
  const next = $derived.by(() => {
    const n = page.url.searchParams.get('next') ?? '/';
    return n.startsWith('/') && !n.startsWith('//') ? n : '/';
  });

  onMount(async () => {
    const res = await fetch('/api/session');
    if (res.ok && ((await res.json()) as { logged_in: boolean }).logged_in) await goto(next, { replaceState: true });
  });

  async function login(e: SubmitEvent) {
    e.preventDefault();
    busy = true;
    error = null;
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ usuario: usuario.trim(), password }),
      });
      const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!body.ok) {
        error = body.error ?? `No se pudo entrar (HTTP ${res.status}).`;
        return;
      }
      await goto(next, { replaceState: true });
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>Entrar · Ruido y vecinos</title></svelte:head>

<main class="bg-muted flex min-h-svh flex-col items-center justify-center gap-6 p-6">
  <div class="flex w-full max-w-sm flex-col gap-6">
    <div class="flex items-center gap-2 self-center">
      <div class="bg-graphite flex size-8 items-center justify-center rounded-md text-white"><Volume2Icon class="size-5" /></div>
      <span class="font-display text-xl font-semibold">Ruido y vecinos</span>
    </div>
    <Card.Root>
      <div class="caution h-2 rounded-t-md" aria-hidden="true"></div>
      <Card.Header class="text-center">
        <Card.Title class="font-display text-2xl">Entrar al panel de obra</Card.Title>
        <Card.Description>Edificio Mirador Los Aromos, Ñuñoa</Card.Description>
      </Card.Header>
      <Card.Content>
        <form class="flex flex-col gap-5" onsubmit={login}>
          <div class="grid gap-2">
            <Label for="usuario">Usuario</Label>
            <Input id="usuario" autocomplete="username" required bind:value={usuario} />
          </div>
          <div class="grid gap-2">
            <Label for="password">Contraseña</Label>
            <Input id="password" type="password" autocomplete="current-password" required bind:value={password} />
          </div>
          {#if error}<p class="text-risk text-sm font-semibold" role="alert">{error}</p>{/if}
          <Button type="submit" class="w-full" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</Button>
        </form>
      </Card.Content>
    </Card.Root>
    <p class="text-muted-foreground text-center text-xs">Solo administración de la obra. Vecinos y jefe de obra entran por el enlace de su correo.</p>
  </div>
</main>
