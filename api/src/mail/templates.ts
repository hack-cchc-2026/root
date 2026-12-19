// Mobile-friendly HTML + plain-text email templates (understandable in 5 seconds on a phone).

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapLayout(badge: string, heading: string, accent: string, contentHtml: string): string {
  return `<!doctype html>
<html lang="es">
  <body style="margin:0;padding:16px;background:#0f172a;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;">
      <tr>
        <td style="background:${accent};padding:18px 22px;color:#ffffff;">
          <div style="font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9;">${escapeHtml(badge)}</div>
          <h1 style="margin:6px 0 0;font-size:20px;line-height:1.25;">${escapeHtml(heading)}</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:22px;font-size:14px;line-height:1.55;color:#1e293b;">
          ${contentHtml}
          <p style="margin:20px 0 0;padding-top:12px;border-top:1px solid #e2e8f0;font-size:11px;color:#64748b;">
            ObraPulse · Equipo Root · Hack 2026 CChC
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function renderProposalEmail(input: {
  orderId: string;
  supplierName: string;
  summary: string;
  approveUrl: string;
  delayMin?: number;
}): { subject: string; textBody: string; htmlBody: string } {
  const subject = `[ObraPulse] Aprobar cambio de ventana — ${input.orderId} (${input.supplierName})`;
  const textBody = [
    `ObraPulse — Solicitud de aprobación (${input.orderId})`,
    `Proveedor: ${input.supplierName}`,
    ...(input.delayMin !== undefined ? [`Atraso estimado: ${input.delayMin} min`] : []),
    '',
    input.summary,
    '',
    `Revisar y Aprobar / Rechazar en: ${input.approveUrl}`,
    '(Por seguridad, abrir el enlace NO aprueba automáticamente; confirmarás con un botón en pantalla.)',
  ].join('\n');

  const htmlBody = wrapLayout(
    'ObraPulse · Requiere tu aprobación',
    `${input.orderId} — ${input.supplierName}`,
    '#d97706',
    `
      <p style="margin:0 0 14px;">${escapeHtml(input.summary)}</p>
      <p style="margin:0 0 18px;">
        <a href="${escapeHtml(input.approveUrl)}" style="display:inline-block;background:#0f172a;color:#fbbf24;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px;">
          Revisar y Aprobar / Rechazar
        </a>
      </p>
      <p style="margin:0;font-size:12px;color:#64748b;">
        Por seguridad (anti pre-carga de correo), este enlace abre una pantalla de confirmación donde decides con un botón.
      </p>
    `
  );

  return { subject, textBody, htmlBody };
}

export function renderSupplierNoticeEmail(input: {
  orderId: string;
  supplierName: string;
  newWindowText: string;
  note: string;
}): { subject: string; textBody: string; htmlBody: string } {
  const subject = `[ObraPulse] Nueva ventana aprobada — ${input.orderId}`;
  const textBody = [
    `Estimado equipo de ${input.supplierName},`,
    '',
    `La jefatura de obra aprobó una nueva ventana de descarga para la orden ${input.orderId}:`,
    `Nueva ventana: ${input.newWindowText}`,
    '',
    input.note,
  ].join('\n');

  const htmlBody = wrapLayout(
    'Aviso oficial a proveedor',
    `Ventana actualizada: ${input.orderId}`,
    '#059669',
    `
      <p style="margin:0 0 10px;">Estimado equipo de <strong>${escapeHtml(input.supplierName)}</strong>,</p>
      <p style="margin:0 0 14px;">La jefatura de obra aprobó la reprogramación de la descarga:</p>
      <div style="background:#f0fdf4;border:1px solid #86efac;border-radius:10px;padding:12px 16px;font-weight:700;color:#065f46;margin-bottom:14px;">
        ${escapeHtml(input.newWindowText)}
      </div>
      <p style="margin:0;">${escapeHtml(input.note)}</p>
    `
  );

  return { subject, textBody, htmlBody };
}

export function renderForemanNoticeEmail(input: {
  foremanName: string;
  crewName: string;
  change: string;
}): { subject: string; textBody: string; htmlBody: string } {
  const subject = `[ObraPulse] Cambio de programa — ${input.crewName}`;
  const textBody = [
    `Hola ${input.foremanName} (${input.crewName}),`,
    '',
    `Cambio aprobado por jefatura de obra:`,
    input.change,
  ].join('\n');

  const htmlBody = wrapLayout(
    `Aviso a cuadrilla · ${input.crewName}`,
    `Hola ${input.foremanName}`,
    '#0284c7',
    `
      <p style="margin:0 0 12px;">La jefatura de obra aprobó el siguiente ajuste para tu cuadrilla:</p>
      <div style="background:#f0f9ff;border:1px solid #7dd3fc;border-radius:10px;padding:12px 16px;font-weight:600;color:#0c4a6e;">
        ${escapeHtml(input.change)}
      </div>
    `
  );

  return { subject, textBody, htmlBody };
}
