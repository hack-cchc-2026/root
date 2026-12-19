import { useState } from 'react';
import type {
  ApprovalRecord,
  ClaimRecord,
  DeliveryRecord,
  DteInspectionRecord,
} from '../types';
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  MailIcon,
  ScanIcon,
  XCircleIcon,
} from './Icons';

interface DteGatekeeperColumnProps {
  deliveries: DeliveryRecord[];
  inspections: DteInspectionRecord[];
  claims: ClaimRecord[];
  approvals: ApprovalRecord[];
  dtePreviewUrl: string | null;
  isBusy: boolean;
  onDecideApproval: (token: string, decision: 'approve' | 'reject') => void;
}

export function DteGatekeeperColumn({
  deliveries,
  inspections,
  claims,
  approvals,
  dtePreviewUrl,
  isBusy,
  onDecideApproval,
}: DteGatekeeperColumnProps) {
  const [zoomOpen, setZoomOpen] = useState(false);

  const latestInspection = inspections.at(-1) ?? null;
  const matchedDelivery = latestInspection?.delivery_id
    ? deliveries.find((d) => d.oc_number === latestInspection.delivery_id) ?? deliveries[0]
    : deliveries[0];
  const latestClaim = claims.at(-1) ?? null;
  const firstItem = latestInspection?.items_detectados?.[0] ?? null;

  const qtyMismatch =
    firstItem && matchedDelivery && firstItem.cantidad !== matchedDelivery.cantidad;
  const patenteMismatch =
    latestInspection?.patente_detectada &&
    matchedDelivery &&
    latestInspection.patente_detectada.toUpperCase() !==
      matchedDelivery.patente_esperada.toUpperCase();

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wide text-white">
            Portero Digital DTE 52
          </h2>
          <p className="text-xs text-slate-400">
            Conciliación Multimodal · Res. Ex. SII Nº 144
          </p>
        </div>
        {latestInspection && (
          <span
            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${
              latestInspection.estado_recepcion === 'ACEPTADO'
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : latestInspection.estado_recepcion === 'ACEPTADO_CON_REPARO'
                  ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                  : 'border-rose-500/50 bg-rose-500/15 text-rose-300'
            }`}
          >
            {latestInspection.estado_recepcion.replace(/_/g, ' ')}
          </span>
        )}
      </div>

      {/* DTE Image Preview */}
      {dtePreviewUrl ? (
        <button
          type="button"
          onClick={() => setZoomOpen(true)}
          className="group relative overflow-hidden rounded-xl border border-slate-700 bg-white text-left transition hover:border-amber-400"
        >
          <img
            src={dtePreviewUrl}
            alt="Vista previa Guía de Despacho DTE 52"
            className="h-40 w-full object-contain bg-white p-1"
          />
          <span className="absolute bottom-2 right-2 rounded-md bg-slate-950/85 px-2 py-0.5 text-[10px] font-bold text-amber-300">
            Click para ampliar
          </span>
        </button>
      ) : (
        <div className="flex h-32 flex-col items-center justify-center rounded-xl border border-dashed border-slate-700 bg-slate-950/50 px-4 text-center">
          <ScanIcon className="mb-1.5 h-6 w-6 text-slate-600" />
          <p className="text-xs font-semibold text-slate-400">
            Sin guía DTE 52 escaneada todavía
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Ejecuta el Paso 2 (“Usar Guía DTE 52 de Prueba” o sube una foto real).
          </p>
        </div>
      )}

      {/* Side-by-side comparison table */}
      {latestInspection && matchedDelivery && (
        <div className="overflow-hidden rounded-xl border border-slate-800 bg-slate-950/70">
          <table className="w-full text-left text-[11px]">
            <thead className="border-b border-slate-800 bg-slate-900/90 text-[10px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-2.5 py-2">Campo SII 144</th>
                <th className="px-2.5 py-2">Gemini Vision</th>
                <th className="px-2.5 py-2">OC Esperada</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              <tr>
                <td className="px-2.5 py-1.5 font-semibold text-slate-400">Folio DTE 52</td>
                <td className="px-2.5 py-1.5 font-mono font-bold text-white">
                  {latestInspection.folio_dte ?? '—'}
                </td>
                <td className="px-2.5 py-1.5 font-mono text-slate-300">
                  {matchedDelivery.oc_number}
                </td>
              </tr>
              <tr className={patenteMismatch ? 'bg-rose-500/10' : ''}>
                <td className="px-2.5 py-1.5 font-semibold text-slate-400">Patente</td>
                <td className={`px-2.5 py-1.5 font-mono font-bold ${patenteMismatch ? 'text-rose-300' : 'text-emerald-300'}`}>
                  {latestInspection.patente_detectada ?? '—'}
                </td>
                <td className="px-2.5 py-1.5 font-mono text-slate-300">
                  {matchedDelivery.patente_esperada}
                </td>
              </tr>
              <tr>
                <td className="px-2.5 py-1.5 font-semibold text-slate-400">Chofer / RUT</td>
                <td className="px-2.5 py-1.5 text-slate-200" colSpan={2}>
                  {latestInspection.chofer_nombre ?? '—'}{' '}
                  <span className="font-mono text-slate-400">
                    ({latestInspection.chofer_rut ?? '—'})
                  </span>
                </td>
              </tr>
              <tr>
                <td className="px-2.5 py-1.5 font-semibold text-slate-400">RUT Transp.</td>
                <td className="px-2.5 py-1.5 font-mono text-slate-200" colSpan={2}>
                  {latestInspection.rut_transportista ?? '—'}
                </td>
              </tr>
              <tr>
                <td className="px-2.5 py-1.5 font-semibold text-slate-400">Material</td>
                <td className="px-2.5 py-1.5 text-slate-200">
                  {firstItem?.descripcion ?? '—'}
                </td>
                <td className="px-2.5 py-1.5 text-slate-300">
                  {matchedDelivery.material}
                </td>
              </tr>
              <tr className={qtyMismatch ? 'bg-rose-500/15' : ''}>
                <td className="px-2.5 py-1.5 font-semibold text-slate-300">Cantidad</td>
                <td className={`px-2.5 py-1.5 font-black ${qtyMismatch ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {firstItem ? `${firstItem.cantidad} ${firstItem.unidad}` : '—'}
                  {qtyMismatch && latestInspection.desviacion_pct !== null && (
                    <span className="ml-1 rounded bg-rose-500/25 px-1 py-0.5 text-[10px]">
                      -{latestInspection.desviacion_pct}%
                    </span>
                  )}
                </td>
                <td className="px-2.5 py-1.5 font-bold text-slate-200">
                  {matchedDelivery.cantidad} {matchedDelivery.unidad}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Operations Ticket (Regla CChC-Gemines) */}
      {latestClaim && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <AlertTriangleIcon className="h-4 w-4 text-amber-400" />
            <span className="text-xs font-black text-amber-300">
              Ticket Operaciones ({latestClaim.id})
            </span>
          </div>
          <span className="mt-1.5 inline-block rounded-full border border-amber-400/50 bg-amber-400/15 px-2 py-0.5 text-[10px] font-bold text-amber-200">
            Enrutado a Operaciones · Sin pasar por vendedor comercial (SLA {latestClaim.sla_horas}h)
          </span>
          <p className="mt-1.5 text-[11px] text-slate-200">{latestClaim.detalle_faltante}</p>
          <p className="mt-1 text-[11px] text-slate-400">
            Destino: <span className="font-mono text-amber-300">{latestClaim.contacto_operaciones}</span> · Estado:{' '}
            <strong className={latestClaim.status === 'SENT' ? 'text-emerald-300' : 'text-amber-300'}>
              {latestClaim.status}
            </strong>
          </p>
        </div>
      )}

      {/* Human-in-the-Loop Approvals */}
      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-200">
            Aprobaciones Human-in-the-Loop
          </h3>
          <span className="text-[11px] text-slate-400">{approvals.length} total</span>
        </div>

        {approvals.length === 0 ? (
          <p className="text-[11px] text-slate-500">
            El agente nunca reprograma ni rechaza camiones solo. Todas las propuestas aparecerán aquí y en Gmail.
          </p>
        ) : (
          <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
            {[...approvals].reverse().map((apr) => (
              <div
                key={apr.id}
                className="rounded-lg border border-slate-800 bg-slate-900/80 p-2.5 text-[11px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-bold text-white">{apr.title}</span>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-black uppercase ${
                      apr.status === 'APPROVED'
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : apr.status === 'REJECTED'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    {apr.status}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <MailIcon className={`h-3 w-3 ${apr.email_sent ? 'text-emerald-400' : 'text-rose-400'}`} />
                    {apr.email_sent ? 'Correo Gmail enviado' : 'Respaldo UI (sin correo)'}
                  </span>
                  <span>·</span>
                  <span className="font-mono">{apr.id}</span>
                </div>
                {apr.status === 'PENDING' && (
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onDecideApproval(apr.token, 'approve')}
                      className="inline-flex items-center justify-center gap-1 rounded bg-emerald-500 px-2 py-1 text-[10px] font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      <CheckCircleIcon className="h-3 w-3" />
                      Aprobar
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onDecideApproval(apr.token, 'reject')}
                      className="inline-flex items-center justify-center gap-1 rounded border border-rose-500/50 bg-rose-500/15 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/25 disabled:opacity-50"
                    >
                      <XCircleIcon className="h-3 w-3" />
                      Rechazar
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Zoom Modal */}
      {zoomOpen && dtePreviewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          onClick={() => setZoomOpen(false)}
        >
          <div
            className="max-w-4xl overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-xs font-bold text-white">
                Guía de Despacho Electrónica DTE 52 (Res. Ex. SII Nº 144)
              </span>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                className="rounded-md bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-200 hover:bg-slate-700"
              >
                Cerrar
              </button>
            </div>
            <img
              src={dtePreviewUrl}
              alt="DTE 52 ampliado"
              className="max-h-[80vh] w-full rounded-lg bg-white object-contain"
            />
          </div>
        </div>
      )}
    </section>
  );
}
