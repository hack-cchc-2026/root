<script lang="ts">
  import type { EventRow } from '../types.ts';
  import { formatTimeWithSec } from '../types.ts';

  let {
    open,
    events,
    onClose,
  }: {
    open: boolean;
    events: EventRow[];
    onClose: () => void;
  } = $props();

  function actorClass(actor: string): string {
    if (actor === 'agent') return 'badge-amber';
    if (actor === 'human') return 'badge-emerald';
    if (actor === 'device') return 'badge-sky';
    return 'badge-slate';
  }
</script>

{#if open}
  <button type="button" class="drawer-backdrop" aria-label="Cerrar bitácora" onclick={onClose}></button>
  <aside class="drawer" aria-label="Bitácora del Agente IA">
    <div class="drawer-head">
      <div>
        <h2 style="margin:0;font-size:16px;color:#fff;">Bitácora IA (tabla events)</h2>
        <p style="margin:2px 0 0;font-size:12px;color:#94a3b8;">Trazabilidad auditable en vivo desde Cloudflare D1</p>
      </div>
      <button type="button" class="btn btn-sm btn-ghost" onclick={onClose}>Cerrar ✕</button>
    </div>

    <div class="drawer-body">
      {#if events.length === 0}
        <p style="color:#94a3b8;font-size:13px;text-align:center;padding:24px 12px;">
          Sin eventos registrados todavía. Inicia el Replay GPS o prueba la Guía DTE 52.
        </p>
      {:else}
        {#each events as ev}
          <div class="ev-card">
            <div class="ev-top">
              <span class="badge {actorClass(ev.actor)}">{ev.actor}</span>
              <span class="ev-type">{ev.type}</span>
              <span class="ev-time">{formatTimeWithSec(ev.ts)}</span>
            </div>
            <pre class="ev-json">{JSON.stringify(ev.detail, null, 2)}</pre>
          </div>
        {/each}
      {/if}
    </div>
  </aside>
{/if}

<style>
  .drawer-head {
    padding: 16px 18px;
    border-bottom: 1px solid #1e293b;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .drawer-body {
    flex: 1;
    overflow-y: auto;
    padding: 14px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .ev-card {
    background: #0f172a;
    border: 1px solid #1e293b;
    border-radius: 10px;
    padding: 10px 12px;
  }
  .ev-top {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 6px;
  }
  .ev-type {
    font-size: 12.5px;
    font-weight: 700;
    color: #f8fafc;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ev-time {
    margin-left: auto;
    font-size: 11px;
    color: #64748b;
    flex-shrink: 0;
  }
  .ev-json {
    margin: 0;
    font-size: 11px;
    line-height: 1.4;
    color: #94a3b8;
    background: #020617;
    padding: 7px 8px;
    border-radius: 6px;
    overflow-x: auto;
    max-height: 150px;
  }
</style>
