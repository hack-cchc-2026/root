<script lang="ts">
  import { page } from '$app/state';
  import { onMount } from 'svelte';

  type ProposalDetail = {
    id: number;
    order_id: string;
    status: 'pending' | 'approved' | 'rejected';
    subject: string;
    body: string;
    supplier_name: string;
    material: string;
    quantity: number;
    unit: string;
    plan: {
      old_window_local?: string;
      new_window_local?: string | null;
      summary?: string;
    };
    comment: string | null;
  };

  const token = $derived(page.params.token ?? '');
  let loading = $state(true);
  let submitting = $state(false);
  let error = $state<string | null>(null);
  let proposal = $state<ProposalDetail | null>(null);
  let comment = $state('');
  let doneMessage = $state<string | null>(null);

  async function loadProposal() {
    loading = true;
    error = null;
    try {
      const res = await fetch(`/api/proposals/${encodeURIComponent(token)}`);
      const data = (await res.json()) as { ok?: boolean; error?: string; proposal?: ProposalDetail };
      if (!res.ok || !data.ok || !data.proposal) {
        error = data.error ?? 'No encontramos esta propuesta.';
        proposal = null;
      } else {
        proposal = data.proposal;
      }
    } catch {
      error = 'No pudimos conectar con ObraPulse.';
    } finally {
      loading = false;
    }
  }

  async function submitDecision(decision: 'approve' | 'reject') {
    if (!proposal || submitting) return;
    submitting = true;
    error = null;
    try {
      const res = await fetch(`/api/proposals/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ decision, comment: comment.trim() || undefined }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; status?: 'pending' | 'approved' | 'rejected' };
      if (res.status === 409 && data.status) {
        proposal = { ...proposal, status: data.status };
        doneMessage = `Esta propuesta ya había sido ${data.status === 'approved' ? 'aprobada' : 'rechazada'}.`;
        return;
      }
      if (!res.ok || !data.ok || !data.status) {
        error = data.error ?? 'No se pudo registrar la decisión.';
        return;
      }
      proposal = { ...proposal, status: data.status, comment: comment.trim() || null };
      doneMessage =
        decision === 'approve'
          ? 'Plan aprobado. Se actualizó la ventana y se notificó al proveedor y capataz.'
          : 'Plan rechazado. Se mantuvieron las ventanas y se ajustó el margen alert_margin_min (+5 min, B9).';
    } catch {
      error = 'Error de red al enviar tu decisión.';
    } finally {
      submitting = false;
    }
  }

  onMount(loadProposal);
</script>

<main class="approve-page">
  <section class="approve-card">
    <header class="approve-head">
      <div class="approve-kicker">ObraPulse · Confirmación humana (POST seguro)</div>
      <h1 class="approve-title">Revisión de propuesta</h1>
    </header>

    <div class="approve-body">
      {#if loading}
        <p class="muted">Cargando propuesta…</p>
      {:else if error && !proposal}
        <p class="err">{error}</p>
      {:else if proposal}
        <div class="prop-top">
          <div class="sup">{proposal.supplier_name} · {proposal.order_id}</div>
          <h2 class="mat">{proposal.quantity} {proposal.unit} · {proposal.material}</h2>
        </div>

        {#if proposal.plan.old_window_local || proposal.plan.new_window_local}
          <div class="win-box">
            <span class="win-lbl">Ventana:</span>
            <strong class="old-win">{proposal.plan.old_window_local ?? '—'}</strong>
            <span class="arrow">→</span>
            <strong class="new-win">{proposal.plan.new_window_local ?? 'Por definir'}</strong>
          </div>
        {/if}

        <p class="summary">{proposal.body}</p>

        {#if error}
          <p class="err">{error}</p>
        {/if}

        {#if proposal.status === 'pending'}
          <label class="comment-lbl" for="comment">
            Comentario opcional (al rechazar ajusta el margen B9 del proveedor en +5 min)
          </label>
          <textarea
            id="comment"
            class="input"
            bind:value={comment}
            rows="3"
            placeholder="Ej: Confirmar con portero 10 min antes o mantener ventana actual"
            style="margin-bottom:14px;resize:vertical;"
          ></textarea>

          <div class="btn-row">
            <button
              type="button"
              class="btn btn-emerald"
              style="padding:12px 14px;font-size:14px;"
              disabled={submitting}
              onclick={() => submitDecision('approve')}
            >
              {submitting ? 'Guardando…' : 'Aprobar plan'}
            </button>
            <button
              type="button"
              class="btn btn-rose"
              style="padding:12px 14px;font-size:14px;"
              disabled={submitting}
              onclick={() => submitDecision('reject')}
            >
              Rechazar (B9)
            </button>
          </div>
        {:else}
          <div class="status-box {proposal.status === 'approved' ? 'ok' : 'rej'}">
            {doneMessage ?? `Estado actual: ${proposal.status === 'approved' ? 'Aprobada' : 'Rechazada'}.`}
          </div>
          {#if proposal.comment}
            <p class="saved-comment">Comentario registrado: “{proposal.comment}”</p>
          {/if}
        {/if}
      {/if}

      <div class="back-row">
        <a href="/" class="btn btn-ghost btn-sm">← Volver al panel ObraPulse</a>
        <span class="sec-note">Idempotente · Nunca se aprueba por GET</span>
      </div>
    </div>
  </section>
</main>

<style>
  .approve-page {
    min-height: 100vh;
    padding: 24px 16px;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .approve-card {
    width: 100%;
    max-width: 540px;
    background: #0f172a;
    border: 1px solid #1e293b;
    border-radius: 16px;
    overflow: hidden;
    box-shadow: 0 24px 50px rgba(0, 0, 0, 0.45);
  }
  .approve-head {
    background: linear-gradient(135deg, #f59e0b, #d97706);
    color: #020617;
    padding: 18px 22px;
  }
  .approve-kicker {
    font-size: 11px;
    font-weight: 800;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .approve-title {
    margin: 5px 0 0;
    font-size: 21px;
    font-weight: 800;
  }
  .approve-body {
    padding: 22px;
  }
  .prop-top {
    margin-bottom: 14px;
  }
  .sup {
    font-size: 12.5px;
    color: #94a3b8;
  }
  .mat {
    margin: 4px 0 0;
    font-size: 19px;
    color: #fff;
  }
  .win-box {
    background: #020617;
    border: 1px solid #334155;
    border-radius: 10px;
    padding: 12px 14px;
    margin-bottom: 14px;
    font-size: 14px;
  }
  .win-lbl {
    color: #94a3b8;
  }
  .old-win {
    color: #fda4af;
    margin: 0 6px;
  }
  .arrow {
    color: #64748b;
  }
  .new-win {
    color: #6ee7b7;
    margin-left: 6px;
  }
  .summary {
    margin: 0 0 16px;
    font-size: 14px;
    line-height: 1.55;
    color: #cbd5e1;
  }
  .comment-lbl {
    display: block;
    font-size: 12px;
    color: #94a3b8;
    margin-bottom: 6px;
  }
  .btn-row {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }
  .status-box {
    border-radius: 10px;
    padding: 12px 14px;
    font-size: 14px;
    font-weight: 700;
  }
  .status-box.ok {
    background: rgba(16, 185, 129, 0.16);
    border: 1px solid rgba(16, 185, 129, 0.5);
    color: #6ee7b7;
  }
  .status-box.rej {
    background: rgba(244, 63, 94, 0.16);
    border: 1px solid rgba(244, 63, 94, 0.5);
    color: #fda4af;
  }
  .saved-comment {
    margin: 10px 0 0;
    font-size: 12.5px;
    color: #94a3b8;
    font-style: italic;
  }
  .back-row {
    margin-top: 18px;
    padding-top: 14px;
    border-top: 1px solid #1e293b;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
  }
  .sec-note {
    font-size: 11px;
    color: #64748b;
  }
  .muted {
    margin: 0;
    color: #94a3b8;
    font-size: 14px;
  }
  .err {
    margin: 0 0 12px;
    color: #fda4af;
    font-size: 13px;
  }
  @media (max-width: 480px) {
    .btn-row {
      grid-template-columns: 1fr;
    }
  }
</style>
