import type { ApprovalRecord, DeliveryRecord, DeliveryStatus } from '../types';
import { ClockIcon, CraneIcon, RadioIcon } from './Icons';

interface JitTimelineColumnProps {
  deliveries: DeliveryRecord[];
  approvals: ApprovalRecord[];
  cutoffTime: string;
}

const TIMELINE_START_MIN = 9 * 60; // 09:00
const TIMELINE_END_MIN = 13 * 60 + 20; // 13:20 (visual headroom past 13:00 cutoff)

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return TIMELINE_START_MIN;
  return h * 60 + m;
}

function pct(min: number): number {
  const clamped = Math.max(TIMELINE_START_MIN, Math.min(TIMELINE_END_MIN, min));
  return ((clamped - TIMELINE_START_MIN) / (TIMELINE_END_MIN - TIMELINE_START_MIN)) * 100;
}

function statusBadge(status: DeliveryStatus): { label: string; className: string } {
  switch (status) {
    case 'ACEPTADO':
    case 'COMPLETADO':
      return { label: status, className: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' };
    case 'REPROGRAMADO':
      return { label: 'REPROGRAMADO', className: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300' };
    case 'ACEPTADO_CON_REPARO':
      return { label: 'ACEPTADO C/ REPARO', className: 'border-amber-400/50 bg-amber-400/15 text-amber-300' };
    case 'ESCALADO':
    case 'RECHAZADO':
    case 'INCIDENCIA':
      return { label: status, className: 'border-rose-500/50 bg-rose-500/15 text-rose-300' };
    case 'EN_PORTERIA':
      return { label: 'EN PORTERÍA', className: 'border-sky-500/50 bg-sky-500/15 text-sky-300' };
    case 'EN_RUTA':
      return { label: 'EN RUTA', className: 'border-amber-500/40 bg-amber-500/15 text-amber-300' };
    default:
      return { label: status, className: 'border-slate-700 bg-slate-800 text-slate-300' };
  }
}

export function JitTimelineColumn({
  deliveries,
  approvals,
  cutoffTime,
}: JitTimelineColumnProps) {
  const cutoffPct = pct(toMinutes(cutoffTime));
  const pendingSwap = approvals.find((a) => a.type === 'WINDOW_SWAP' && a.status === 'PENDING');
  const approvedSwap = approvals.find((a) => a.type === 'WINDOW_SWAP' && a.status === 'APPROVED');

  const ticks = ['09:00', '10:00', '11:00', '12:00', '13:00'];

  return (
    <section className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wide text-white">
            Torre de Control JIT
          </h2>
          <p className="text-xs text-slate-400">
            Ventanas horarias 09:00 – 13:00 hrs · Grúa Torre #1
          </p>
        </div>
        <span className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-rose-300">
          Corte {cutoffTime}
        </span>
      </div>

      {/* Pending / Approved Swap Banner */}
      {pendingSwap && (
        <div className="mb-3 rounded-xl border border-amber-400/50 bg-amber-500/10 p-2.5 text-xs text-amber-200">
          <div className="font-bold text-amber-300">
            Permuta propuesta (pendiente aprobación humana)
          </div>
          <p className="mt-0.5 text-[11px] text-amber-100/80">
            {String(pendingSwap.payload.oc_atrasada ?? '')}:{' '}
            {String(pendingSwap.payload.ventana_original_atrasada ?? '')} →{' '}
            <strong>{String(pendingSwap.payload.nueva_ventana_atrasada ?? '')}</strong>
            {' · '}
            {String(pendingSwap.payload.oc_desplazada ?? '')}:{' '}
            {String(pendingSwap.payload.ventana_original_desplazada ?? '')} →{' '}
            <strong>{String(pendingSwap.payload.nueva_ventana_desplazada ?? '')}</strong>
          </p>
        </div>
      )}

      {!pendingSwap && approvedSwap && (
        <div className="mb-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-xs text-emerald-200">
          <div className="font-bold text-emerald-300">
            Permuta aprobada y aplicada en obra
          </div>
          <p className="mt-0.5 text-[11px] text-emerald-100/80">
            Resuelto por {approvedSwap.resolved_by ?? 'Administrador de Obra'}.
          </p>
        </div>
      )}

      {/* Visual Gantt Timeline Header */}
      <div className="relative mb-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 pb-2 pt-5">
        <div className="relative h-4">
          {ticks.map((t) => (
            <span
              key={t}
              style={{ left: `${pct(toMinutes(t))}%` }}
              className="absolute -translate-x-1/2 -top-4 text-[10px] font-semibold text-slate-500"
            >
              {t}
            </span>
          ))}
          {/* Red Municipal Cutoff line */}
          <div
            style={{ left: `${cutoffPct}%` }}
            className="absolute -top-1 bottom-0 z-10 w-0.5 bg-rose-500"
          />
          <span
            style={{ left: `${cutoffPct}%` }}
            className="absolute -top-4 right-0 -translate-x-1/2 text-[9px] font-black text-rose-400"
          />
        </div>

        <div className="space-y-2">
          {deliveries.map((d) => {
            const left = pct(toMinutes(d.ventana_inicio));
            const width = Math.max(pct(toMinutes(d.ventana_fin)) - left, 10);
            const barColor =
              d.estado === 'REPROGRAMADO'
                ? 'bg-emerald-500'
                : d.estado === 'ACEPTADO_CON_REPARO'
                  ? 'bg-amber-400'
                  : d.ruta_critica
                    ? 'bg-rose-500'
                    : d.requiere_grua
                      ? 'bg-amber-500'
                      : 'bg-sky-500';
            return (
              <div key={d.id} className="relative h-6 rounded bg-slate-900">
                {/* Municipal cutoff marker */}
                <div
                  style={{ left: `${cutoffPct}%` }}
                  className="pointer-events-none absolute bottom-0 top-0 z-10 border-l-2 border-dashed border-rose-500/80"
                />
                <div
                  style={{ left: `${left}%`, width: `${width}%` }}
                  className={`absolute top-1 bottom-1 flex items-center overflow-hidden rounded px-1.5 text-[10px] font-black text-slate-950 transition-all duration-500 ${barColor}`}
                  title={`${d.oc_number} (${d.ventana})`}
                >
                  <span className="truncate">{d.oc_number}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Delivery Cards */}
      <div className="flex-1 space-y-2.5">
        {deliveries.map((d) => {
          const badge = statusBadge(d.estado);
          const isSwappedTarget =
            pendingSwap &&
            (pendingSwap.payload.oc_atrasada === d.oc_number ||
              pendingSwap.payload.oc_desplazada === d.oc_number);
          return (
            <article
              key={d.id}
              className={`rounded-xl border p-3 transition ${
                d.estado === 'REPROGRAMADO'
                  ? 'border-emerald-500/40 bg-emerald-950/15'
                  : isSwappedTarget
                    ? 'border-amber-400/50 bg-amber-950/15'
                    : d.ruta_critica
                      ? 'border-rose-500/35 bg-slate-950/75'
                      : 'border-slate-800 bg-slate-950/60'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-black text-white">{d.oc_number}</span>
                    {d.ruta_critica && (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-black uppercase text-rose-300">
                        Ruta Crítica
                      </span>
                    )}
                    {d.requiere_grua && (
                      <span className="inline-flex items-center gap-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                        <CraneIcon className="h-3 w-3" />
                        Grúa #1
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs font-semibold text-slate-200">{d.proveedor}</p>
                </div>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.className}`}>
                  {badge.label}
                </span>
              </div>

              <p className="mt-1.5 text-xs text-slate-400">{d.descripcion}</p>

              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
                <span className="inline-flex items-center gap-1 font-bold text-amber-300">
                  <ClockIcon className="h-3 w-3" />
                  {d.ventana} hrs
                </span>
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <RadioIcon className="h-3 w-3 text-sky-400" />
                  {d.rfid_tag}
                </span>
                <span className="font-mono text-slate-300">{d.patente_esperada}</span>
                {d.minutos_atraso > 0 && (
                  <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-bold text-rose-300">
                    +{d.minutos_atraso} min atraso
                  </span>
                )}
              </div>

              <p className="mt-1.5 text-[11px] text-slate-500">{d.impacto_obra}</p>

              {d.mensaje_cuadrilla && (
                <div className="mt-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                  <strong className="text-emerald-300">Aviso cuadrilla:</strong> {d.mensaje_cuadrilla}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
