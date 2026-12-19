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
      const data = await res.json();
      if (!res.ok || !data.ok) {
        error = data.error ?? 'No encontramos esta propuesta.';
        proposal = null;
      } else {
        proposal = data.proposal as ProposalDetail;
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
      const data = await res.json();
      if (res.status === 409) {
        proposal = { ...proposal, status: data.status };
        doneMessage = `Esta propuesta ya había sido ${data.status === 'approved' ? 'aprobada' : 'rechazada'}.`;
        return;
      }
      if (!res.ok || !data.ok) {
        error = data.error ?? 'No se pudo registrar la decisión.';
        return;
      }
      proposal = { ...proposal, status: data.status, comment: comment.trim() || null };
      doneMessage =
        decision === 'approve'
          ? 'Plan aprobado. Se actualizó la ventana y se notificó al proveedor y capataz.'
          : 'Plan rechazado. Se mantuvieron las ventanas y se ajustó el margen del proveedor.';
    } catch {
      error = 'Error de red al enviar tu decisión.';
    } finally {
      submitting = false;
    }
  }

  onMount(loadProposal);
</script>

<main style="min-height:100vh;background:#020617;color:#f1f5f9;font-family:system-ui,-apple-system,sans-serif;padding:24px 16px;display:flex;align-items:center;justify-content:center;">
  <section style="width:100%;max-width:520px;background:#0f172a;border:1px solid #1e293b;border-radius:16px;overflow:hidden;box-shadow:0 24px 50px rgba(0,0,0,0.4);">
    <header style="background:#d97706;color:#020617;padding:18px 22px;">
      <div style="font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;">ObraPulse · Confirmación humana</div>
      <h1 style="margin:6px 0 0;font-size:20px;font-weight:800;">Revisión de propuesta</h1>
    </header>

    <div style="padding:22px;">
      {#if loading}
        <p style="margin:0;color:#94a3b8;font-size:14px;">Cargando propuesta…</p>
      {:else if error && !proposal}
        <p style="margin:0;color:#fda4af;font-size:14px;">{error}</p>
      {:else if proposal}
        <div style="margin-bottom:14px;">
          <div style="font-size:12px;color:#94a3b8;">{proposal.supplier_name} · {proposal.order_id}</div>
          <h2 style="margin:4px 0 0;font-size:18px;color:#ffffff;">{proposal.quantity} {proposal.unit} · {proposal.material}</h2>
        </div>

        {#if proposal.plan.old_window_local || proposal.plan.new_window_local}
          <div style="background:#020617;border:1px solid #334155;border-radius:10px;padding:12px 14px;margin-bottom:14px;font-size:14px;">
            <span style="color:#94a3b8;">Ventana:</span>
            <strong style="color:#fca5a5;margin:0 6px;">{proposal.plan.old_window_local ?? '—'}</strong>
            <span style="color:#64748b;">→</span>
            <strong style="color:#6ee7b7;margin-left:6px;">{proposal.plan.new_window_local ?? 'Por definir'}</strong>
          </div>
        {/if}

        <p style="margin:0 0 16px;font-size:14px;line-height:1.55;color:#cbd5e1;">{proposal.body}</p>

        {#if error}
          <p style="margin:0 0 12px;color:#fda4af;font-size:13px;">{error}</p>
        {/if}

        {#if proposal.status === 'pending'}
          <label style="display:block;font-size:12px;color:#94a3b8;margin-bottom:6px;" for="comment">
            Comentario opcional
          </label>
          <textarea
            id="comment"
            bind:value={comment}
            rows="2"
            placeholder="Ej: Confirmar con portero 10 min antes"
            style="width:100%;box-sizing:border-box;background:#020617;color:#f8fafc;border:1px solid #334155;border-radius:10px;padding:10px;font-size:13px;margin-bottom:16px;"
          ></textarea>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <button
              type="button"
              disabled={submitting}
              onclick={() => submitDecision('approve')}
              style="background:#10b981;color:#020617;border:0;border-radius:10px;padding:12px;font-size:14px;font-weight:800;cursor:pointer;"
            >
              {submitting ? 'Guardando…' : 'Aprobar plan'}
            </button>
            <button
              type="button"
              disabled={submitting}
              onclick={() => submitDecision('reject')}
              style="background:transparent;color:#fda4af;border:1px solid #f43f5e;border-radius:10px;padding:12px;font-size:14px;font-weight:700;cursor:pointer;"
            >
              Rechazar
            </button>
          </div>
        {:else}
          <div style="border-radius:10px;padding:12px 14px;font-size:14px;font-weight:600;background:{proposal.status === 'approved' ? '#064e3b' : '#4c0519'};color:{proposal.status === 'approved' ? '#6ee7b7' : '#fda4af'};">
            {doneMessage ?? `Estado actual: ${proposal.status === 'approved' ? 'Aprobada' : 'Rechazada'}.`}
          </div>
        {/if}
      {/if}
    </div>
  </section>
</main>
