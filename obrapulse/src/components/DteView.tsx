import { useRef, useState, type ChangeEvent } from 'react';
import type {
  ApprovalRecord,
  ClaimRecord,
  DeliveryRecord,
  DteInspectionRecord,
} from '../types';
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  ScanIcon,
  UploadIcon,
  XCircleIcon,
} from './Icons';

interface DteViewProps {
  deliveries: DeliveryRecord[];
  inspections: DteInspectionRecord[];
  claims: ClaimRecord[];
  approvals: ApprovalRecord[];
  dtePreviewUrl: string | null;
  isBusy: boolean;
  onUseSampleDte: () => void;
  onUploadDteFile: (file: File) => void;
  onDecideApproval: (token: string, decision: 'approve' | 'reject') => void;
}

export function DteView({
  deliveries,
  inspections,
  claims,
  approvals,
  dtePreviewUrl,
  isBusy,
  onUseSampleDte,
  onUploadDteFile,
  onDecideApproval,
}: DteViewProps) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const latest = inspections.at(-1) ?? null;
  const delivery = latest?.delivery_id
    ? deliveries.find((d) => d.oc_number === latest.delivery_id) ?? deliveries[0]
    : deliveries[0];
  const item = latest?.items_detectados?.[0] ?? null;
  const claim = claims.at(-1) ?? null;
  const claimApproval = claim?.approval_id
    ? approvals.find((a) => a.id === claim.approval_id) ?? null
    : null;

  function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (file) {
      onUploadDteFile(file);
      e.target.value = '';
    }
  }

  if (!latest) {
    return (
      <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-700 bg-slate-900/50 px-6 py-16 text-center">
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-800 text-emerald-400">
          <ScanIcon className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-bold text-white">Revisión de Guía DTE 52</h2>
        <p className="mt-2 max-w-md text-sm text-slate-400">
          Saca una foto a la guía del camión y el sistema compara al instante los datos SII Nº 144 contra la Orden de Compra.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={isBusy}
            onClick={onUseSampleDte}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            <ScanIcon className="h-4 w-4" />
            Probar con guía de ejemplo (faltan 15)
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg"
            onChange={handleFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={isBusy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition hover:border-slate-500 disabled:opacity-50"
          >
            <UploadIcon className="h-4 w-4" />
            Subir foto de guía
          </button>
        </div>
      </section>
    );
  }

  const isOk = latest.estado_recepcion === 'ACEPTADO';
  const isWarning = latest.estado_recepcion === 'ACEPTADO_CON_REPARO';
  const missingUnits =
    item && delivery ? Math.max(0, delivery.cantidad - item.cantidad) : 0;
  const patenteOk =
    !latest.patente_detectada ||
    !delivery ||
    latest.patente_detectada.toUpperCase() === delivery.patente_esperada.toUpperCase();

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Photo Preview */}
      <div className="lg:col-span-5">
        {dtePreviewUrl ? (
          <button
            type="button"
            onClick={() => setZoomOpen(true)}
            className="group relative w-full overflow-hidden rounded-2xl border border-slate-800 bg-white transition hover:border-amber-400"
          >
            <img
              src={dtePreviewUrl}
              alt="Guía de Despacho DTE 52"
              className="max-h-[420px] w-full object-contain p-2"
            />
            <span className="absolute bottom-3 right-3 rounded-lg bg-slate-950/85 px-3 py-1 text-xs font-semibold text-white">
              Ampliar foto
            </span>
          </button>
        ) : (
          <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-800 bg-slate-900 text-sm text-slate-500">
            Guía procesada sin vista previa local
          </div>
        )}
      </div>

      {/* Right: Simple Verdict & Summary */}
      <div className="space-y-4 lg:col-span-7">
        {/* Verdict Banner */}
        <div
          className={`rounded-2xl border p-5 ${
            isOk
              ? 'border-emerald-500/40 bg-emerald-500/10'
              : isWarning
                ? 'border-amber-400/50 bg-amber-500/10'
                : 'border-rose-500/50 bg-rose-500/10'
          }`}
        >
          <div className="flex items-start gap-3">
            {isOk ? (
              <CheckCircleIcon className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangleIcon
                className={`mt-0.5 h-6 w-6 shrink-0 ${isWarning ? 'text-amber-400' : 'text-rose-400'}`}
              />
            )}
            <div>
              <h2 className="text-lg font-bold text-white">
                {isOk
                  ? 'Recibido conforme'
                  : isWarning
                    ? `Recibido con faltante (${missingUnits > 0 ? `faltan ${missingUnits} ${delivery?.unidad ?? ''}` : `${latest.desviacion_pct}%`})`
                    : 'Requiere revisión inmediata'}
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                El sistema nunca rechaza un camión solo. La decisión final queda en manos del Jefe de Obra.
              </p>
            </div>
          </div>
        </div>

        {/* Clean 4-row reading list */}
        <div className="divide-y divide-slate-800 rounded-2xl border border-slate-800 bg-slate-900">
          <div className="flex items-center justify-between px-5 py-3.5 text-sm">
            <span className="text-slate-400">Guía Nº (DTE 52)</span>
            <span className="font-mono font-bold text-white">
              {latest.folio_dte ?? '—'} · {delivery?.oc_number ?? ''}
            </span>
          </div>

          <div className="flex items-center justify-between px-5 py-3.5 text-sm">
            <span className="text-slate-400">Patente</span>
            <span className={`font-mono font-bold ${patenteOk ? 'text-emerald-400' : 'text-rose-400'}`}>
              {latest.patente_detectada ?? '—'} {patenteOk ? '✓' : `(esperada ${delivery?.patente_esperada})`}
            </span>
          </div>

          <div className="flex items-center justify-between px-5 py-3.5 text-sm">
            <span className="text-slate-400">Chofer</span>
            <span className="font-medium text-white">
              {latest.chofer_nombre ?? '—'}
              {latest.chofer_rut ? ` · ${latest.chofer_rut}` : ''}
            </span>
          </div>

          <div className="flex items-center justify-between px-5 py-4 text-sm">
            <span className="text-slate-400">Cantidad recibida</span>
            <span className="text-base font-bold">
              <span className={missingUnits > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                {item ? `${item.cantidad} ${item.unidad}` : '—'}
              </span>
              {delivery && (
                <span className="ml-2 font-normal text-slate-400">
                  de {delivery.cantidad} pedidas
                </span>
              )}
            </span>
          </div>
        </div>

        {/* Direct Operations Ticket */}
        {claim && (
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-amber-400">
                  Reclamo directo a Operaciones · SLA {claim.sla_horas} hrs
                </p>
                <p className="mt-1 text-sm text-slate-200">{claim.detalle_faltante}</p>
                <p className="mt-1 text-xs text-slate-400">
                  Enviado a <span className="font-mono text-slate-200">{claim.contacto_operaciones}</span> (sin pasar por vendedor comercial)
                </p>
              </div>

              {claimApproval && claimApproval.status === 'PENDING' ? (
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onDecideApproval(claimApproval.token, 'approve')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <CheckCircleIcon className="h-4 w-4" />
                    Aprobar envío
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => onDecideApproval(claimApproval.token, 'reject')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 px-3.5 py-2.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/15 disabled:opacity-50"
                  >
                    <XCircleIcon className="h-4 w-4" />
                    Rechazar
                  </button>
                </div>
              ) : (
                <span className="shrink-0 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">
                  {claim.status === 'SENT' ? 'Autorizado' : claim.status}
                </span>
              )}
            </div>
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
            className="max-w-4xl rounded-2xl border border-slate-700 bg-slate-900 p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-sm font-semibold text-white">Guía de Despacho DTE 52</span>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                className="rounded-lg bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                Cerrar
              </button>
            </div>
            <img
              src={dtePreviewUrl}
              alt="Guía DTE 52 ampliada"
              className="max-h-[80vh] w-full rounded-lg bg-white object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
