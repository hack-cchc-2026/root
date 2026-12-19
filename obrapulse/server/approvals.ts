import {
  appendAgentLog,
  findDeliveryById,
  loadDatabase,
  saveDatabase,
  type ApprovalRecord,
} from './db.ts';

export interface ApprovalResolutionResult {
  found: boolean;
  alreadyResolved: boolean;
  approval: ApprovalRecord | null;
  appliedChanges: string[];
  message: string;
}

function parseWindow(windowStr: string): { inicio: string; fin: string; formatted: string } {
  const normalized = windowStr.replace(/\s+/g, '').replace(/[–—]/g, '-');
  const match = normalized.match(/^(\d{1,2}:\d{2})-(\d{1,2}:\d{2})$/);
  if (!match) {
    return { inicio: windowStr, fin: windowStr, formatted: windowStr };
  }
  const pad = (t: string) => {
    const [h, m] = t.split(':');
    return `${h.padStart(2, '0')}:${m}`;
  };
  const inicio = pad(match[1]);
  const fin = pad(match[2]);
  return { inicio, fin, formatted: `${inicio}–${fin}` };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function resolveApprovalDecision(
  tokenOrId: string,
  decision: 'APPROVED' | 'REJECTED',
  resolvedBy = 'Administrador de Obra (Gmail 1-clic)',
  comment?: string
): ApprovalResolutionResult {
  const db = loadDatabase();
  const approval = db.approvals.find(
    (a) => a.token === tokenOrId || a.id === tokenOrId
  );

  if (!approval) {
    return {
      found: false,
      alreadyResolved: false,
      approval: null,
      appliedChanges: [],
      message: `No se encontró ninguna solicitud de aprobación con token "${tokenOrId}".`,
    };
  }

  if (approval.status !== 'PENDING') {
    return {
      found: true,
      alreadyResolved: true,
      approval,
      appliedChanges: [],
      message: `Esta solicitud ya fue resuelta previamente con estado: ${approval.status}.`,
    };
  }

  const now = new Date().toISOString();
  const appliedChanges: string[] = [];

  approval.status = decision;
  approval.resolved_at = now;
  approval.resolved_by = resolvedBy;
  approval.comment = comment ?? null;

  if (decision === 'APPROVED') {
    if (approval.type === 'WINDOW_SWAP') {
      const ocAtrasadaId = String(approval.payload.oc_atrasada ?? '');
      const ocDesplazadaId = String(approval.payload.oc_desplazada ?? '');
      const nuevaVentanaAtrasada = String(approval.payload.nueva_ventana_atrasada ?? '');
      const nuevaVentanaDesplazada = String(approval.payload.nueva_ventana_desplazada ?? '');
      const mensajeCuadrilla = String(approval.payload.mensaje_cuadrilla ?? '');

      const dAtrasada = findDeliveryById(db, ocAtrasadaId);
      const dDesplazada = findDeliveryById(db, ocDesplazadaId);

      if (dAtrasada && nuevaVentanaAtrasada) {
        const prev = dAtrasada.ventana;
        const parsed = parseWindow(nuevaVentanaAtrasada);
        dAtrasada.ventana_inicio = parsed.inicio;
        dAtrasada.ventana_fin = parsed.fin;
        dAtrasada.ventana = parsed.formatted;
        dAtrasada.estado = 'REPROGRAMADO';
        dAtrasada.mensaje_cuadrilla = mensajeCuadrilla || dAtrasada.mensaje_cuadrilla;
        dAtrasada.updated_at = now;
        appliedChanges.push(
          `${dAtrasada.oc_number}: ventana actualizada ${prev} → ${parsed.formatted}`
        );
      }

      if (dDesplazada && nuevaVentanaDesplazada) {
        const prev = dDesplazada.ventana;
        const parsed = parseWindow(nuevaVentanaDesplazada);
        dDesplazada.ventana_inicio = parsed.inicio;
        dDesplazada.ventana_fin = parsed.fin;
        dDesplazada.ventana = parsed.formatted;
        dDesplazada.estado = 'REPROGRAMADO';
        dDesplazada.updated_at = now;
        appliedChanges.push(
          `${dDesplazada.oc_number}: ventana actualizada ${prev} → ${parsed.formatted}`
        );
      }
    } else if (approval.type === 'RECEPTION_CLAIM') {
      const claimId = String(approval.payload.claim_id ?? '');
      const claim = db.claims.find((c) => c.id === claimId || c.approval_id === approval.id);
      if (claim) {
        claim.status = 'SENT';
        appliedChanges.push(
          `Reclamo ${claim.id} autorizado y despachado a ${claim.contacto_operaciones} (SLA ${claim.sla_horas}h)`
        );
      }
    }
  } else {
    if (approval.type === 'RECEPTION_CLAIM') {
      const claimId = String(approval.payload.claim_id ?? '');
      const claim = db.claims.find((c) => c.id === claimId || c.approval_id === approval.id);
      if (claim) {
        claim.status = 'REJECTED';
        appliedChanges.push(`Reclamo ${claim.id} rechazado por revisión humana`);
      }
    } else {
      appliedChanges.push('Permuta de ventanas rechazada; se mantiene programación original.');
    }
  }

  saveDatabase(db);

  appendAgentLog({
    level: 'INFO',
    source: 'approvals',
    action: decision === 'APPROVED' ? 'approval_approved' : 'approval_rejected',
    message: `${approval.title} -> ${decision} por ${resolvedBy}`,
    metadata: {
      approval_id: approval.id,
      type: approval.type,
      delivery_id: approval.delivery_id,
      applied_changes: appliedChanges,
    },
  });

  return {
    found: true,
    alreadyResolved: false,
    approval,
    appliedChanges,
    message:
      decision === 'APPROVED'
        ? 'Solicitud aprobada y cambios aplicados en ObraPulse.'
        : 'Solicitud rechazada y decisión registrada en ObraPulse.',
  };
}

export function renderApprovalHtmlPage(result: ApprovalResolutionResult): string {
  const isApproved = result.approval?.status === 'APPROVED';
  const isNotFound = !result.found;
  const accentColor = isNotFound ? '#64748b' : isApproved ? '#059669' : '#dc2626';
  const badgeText = isNotFound
    ? 'NO ENCONTRADA'
    : result.alreadyResolved
      ? `YA ${result.approval!.status === 'APPROVED' ? 'APROBADA' : 'RECHAZADA'}`
      : isApproved
        ? 'APROBADA CON ÉXITO'
        : 'RECHAZADA';

  const changesHtml =
    result.appliedChanges.length > 0
      ? `<ul style="margin:16px 0 0;padding-left:20px;color:#334155;font-size:14px;line-height:1.6;">
          ${result.appliedChanges.map((c) => `<li>${escapeHtml(c)}</li>`).join('')}
        </ul>`
      : '';

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ObraPulse — Confirmación de Aprobación</title>
  </head>
  <body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0f172a;font-family:Inter,Arial,sans-serif;padding:24px;">
    <div style="max-width:560px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.35);">
      <div style="background:${accentColor};padding:22px 28px;color:#ffffff;">
        <p style="margin:0;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;opacity:0.9;font-weight:700;">ObraPulse · Portero Digital JIT · Edificio Apoquindo Norte</p>
        <h1 style="margin:8px 0 0;font-size:22px;font-weight:800;">${escapeHtml(badgeText)}</h1>
      </div>
      <div style="padding:28px;">
        <p style="margin:0 0 12px;font-size:16px;font-weight:600;color:#0f172a;">${escapeHtml(result.approval?.title ?? 'Solicitud de aprobación')}</p>
        <p style="margin:0;font-size:14px;line-height:1.6;color:#475569;">${escapeHtml(result.message)}</p>
        ${changesHtml}
        ${
          result.approval
            ? `<div style="margin-top:22px;padding:14px 16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;font-size:12px;color:#64748b;">
                <div><strong>ID:</strong> ${escapeHtml(result.approval.id)} · <strong>Despacho:</strong> ${escapeHtml(result.approval.delivery_id)}</div>
                <div style="margin-top:4px;"><strong>Resuelto por:</strong> ${escapeHtml(result.approval.resolved_by ?? '—')}</div>
              </div>`
            : ''
        }
        <p style="margin:22px 0 0;font-size:12px;color:#94a3b8;text-align:center;">
          Puedes cerrar esta pestaña. El panel de ObraPulse ya refleja el estado actualizado.
        </p>
      </div>
    </div>
  </body>
</html>`;
}
