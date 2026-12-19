import type { ApprovalRecord, DeliveryRecord, DeliveryStatus } from '../types';
import { CheckCircleIcon, ClockIcon, CraneIcon, XCircleIcon } from './Icons';

interface PortonViewProps {
  deliveries: DeliveryRecord[];
  approvals: ApprovalRecord[];
  cutoffTime: string;
  isBusy: boolean;
  onDecideApproval: (token: string, decision: 'approve' | 'reject') => void;
}

const TIMELINE_START = 9 * 60;
const TIMELINE_END = 13 * 60 + 20;

function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : TIMELINE_START;
}

function pct(min: number): number {
  return ((Math.max(TIMELINE_START, Math.min(TIMELINE_END, min)) - TIMELINE_START) / (TIMELINE_END - TIMELINE_START)) * 100;
}

function friendlyStatus(status: DeliveryStatus): { label: string; style: string } {
  switch (status) {
    case 'EN_RUTA':
      return { label: 'En camino', style: 'bg-amber-500/15 text-amber-300' };
    case 'PROGRAMADO':
      return { label: 'Programado', style: 'bg-slate-800 text-slate-300' };
    case 'REPROGRAMADO':
      return { label: 'Horario ajustado', style: 'bg-emerald-500/15 text-emerald-300' };
    case 'EN_PORTERIA':
      return { label: 'En portón', style: 'bg-sky-500/15 text-sky-300' };
    case 'ACEPTADO':
    case 'COMPLETADO':
      return { label: 'Recibido OK', style: 'bg-emerald-500/15 text-emerald-300' };
    case 'ACEPTADO_CON_REPARO':
      return { label: 'Recibido con faltante', style: 'bg-amber-400/20 text-amber-300' };
    case 'ESCALADO':
    case 'RECHAZADO':
    case 'INCIDENCIA':
      return { label: 'En revisión', style: 'bg-rose-500/15 text-rose-300' };
    default:
      return { label: status, style: 'bg-slate-800 text-slate-300' };
  }
}

export function PortonView({
  deliveries,
  approvals,
  cutoffTime,
  isBusy,
  onDecideApproval,
}: PortonViewProps) {
  const pendingApproval = approvals.find((a) => a.status === 'PENDING') ?? null;
  const critical = deliveries.find((d) => d.ruta_critica);
  const swapDone = approvals.some((a) => a.type === 'WINDOW_SWAP' && a.status === 'APPROVED');
  const protectedHH =
    critical && (swapDone || pendingApproval?.type === 'WINDOW_SWAP')
      ? Math.round((critical.horas_hombre_riesgo_por_hora * Math.max(critical.minutos_atraso, 50)) / 60)
      : 0;
  const cutoffPct = pct(toMin(cutoffTime));

  return (
    <div className="space-y-6">
      {/* Priority Human Decision Card (only visible when needed!) */}
      {pendingApproval && (
        <section className="rounded-2xl border-2 border-amber-500/70 bg-amber-500/10 p-5 sm:p-6">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-bold text-slate-950">
                  Requiere tu aprobación
                </span>
                {pendingApproval.email_sent && (
                  <span className="text-xs text-amber-200/80">
                    También enviado a tu correo Gmail
                  </span>
                )}
              </div>
              <h2 className="text-lg font-bold text-white">{pendingApproval.title}</h2>
              <p className="max-w-2xl text-sm leading-relaxed text-slate-200">
                {pendingApproval.summary}
              </p>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onDecideApproval(pendingApproval.token, 'approve')}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                <CheckCircleIcon className="h-5 w-5" />
                Aprobar cambio
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onDecideApproval(pendingApproval.token, 'reject')}
                className="inline-flex items-center gap-2 rounded-xl border border-rose-500/50 bg-slate-950/60 px-4 py-3 text-sm font-semibold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
              >
                <XCircleIcon className="h-5 w-5" />
                Rechazar
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 3 Calm, Spacious Delivery Cards */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm font-semibold text-slate-300">
            Camiones programados hoy ({deliveries.length})
          </h2>
          {protectedHH > 0 && (
            <span className="text-sm font-semibold text-emerald-400">
              {protectedHH} hrs-hombre de cuadrilla protegidas
            </span>
          )}
        </div>

        <div className="space-y-3">
          {deliveries.map((d) => {
            const st = friendlyStatus(d.estado);
            return (
              <article
                key={d.id}
                className={`rounded-2xl border p-5 transition ${
                  d.estado === 'REPROGRAMADO'
                    ? 'border-emerald-500/40 bg-slate-900'
                    : d.ruta_critica
                      ? 'border-amber-500/40 bg-slate-900'
                      : 'border-slate-800 bg-slate-900/80'
                }`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  {/* Left: Time Window */}
                  <div className="flex items-center gap-4">
                    <div
                      className={`min-w-[128px] rounded-xl border px-3 py-2 text-center ${
                        d.estado === 'REPROGRAMADO'
                          ? 'border-emerald-500/40 bg-emerald-500/10'
                          : 'border-slate-800 bg-slate-950'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-1.5 text-base font-bold text-white">
                        <ClockIcon className="h-4 w-4 text-slate-400" />
                        <span>{d.ventana_inicio}–{d.ventana_fin}</span>
                      </div>
                      {d.minutos_atraso > 0 && (
                        <div className="mt-0.5 text-xs font-semibold text-rose-400">
                          +{d.minutos_atraso} min atraso
                        </div>
                      )}
                    </div>

                    {/* Center: Material & Supplier */}
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-white">
                          {d.cantidad} {d.unidad} · {d.material}
                        </h3>
                        {d.ruta_critica && (
                          <span className="rounded-md bg-rose-500/20 px-2 py-0.5 text-xs font-semibold text-rose-300">
                            Urgente
                          </span>
                        )}
                        {d.requiere_grua && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 text-xs font-medium text-amber-300">
                            <CraneIcon className="h-3.5 w-3.5" />
                            Grúa #1
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-400">
                        {d.proveedor} · <span className="text-slate-300">{d.oc_number}</span> · Patente{' '}
                        <span className="font-mono text-slate-300">{d.patente_esperada}</span>
                      </p>
                    </div>
                  </div>

                  {/* Right: Single Clear Status Pill */}
                  <div className="shrink-0">
                    <span className={`inline-block rounded-full px-3.5 py-1.5 text-xs font-bold ${st.style}`}>
                      {st.label}
                    </span>
                  </div>
                </div>

                {d.mensaje_cuadrilla && (
                  <p className="mt-3 rounded-lg bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
                    <strong className="font-semibold text-emerald-300">Aviso a cuadrilla:</strong>{' '}
                    {d.mensaje_cuadrilla}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      </section>

      {/* Simple 09:00 - 13:00 Visual Timeline */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
        <div className="mb-4 flex items-center justify-between text-xs text-slate-400">
          <span className="font-semibold text-slate-300">Agenda visual de portón</span>
          <span className="font-semibold text-rose-400">Límite municipal: {cutoffTime} hrs</span>
        </div>

        <div className="relative mb-2 h-4 text-[11px] text-slate-500">
          {['09:00', '10:00', '11:00', '12:00', '13:00'].map((t) => (
            <span
              key={t}
              style={{ left: `${pct(toMin(t))}%` }}
              className="absolute -translate-x-1/2"
            >
              {t}
            </span>
          ))}
        </div>

        <div className="relative space-y-2.5">
          <div
            style={{ left: `${cutoffPct}%` }}
            className="pointer-events-none absolute -top-1 -bottom-1 z-10 border-l-2 border-dashed border-rose-500"
          />
          {deliveries.map((d) => {
            const left = pct(toMin(d.ventana_inicio));
            const width = Math.max(pct(toMin(d.ventana_fin)) - left, 10);
            const barColor =
              d.estado === 'REPROGRAMADO'
                ? 'bg-emerald-500'
                : d.ruta_critica
                  ? 'bg-amber-500'
                  : 'bg-slate-600';
            return (
              <div key={d.id} className="relative h-7 rounded-lg bg-slate-950">
                <div
                  style={{ left: `${left}%`, width: `${width}%` }}
                  className={`absolute top-1 bottom-1 flex items-center rounded-md px-2.5 text-xs font-bold text-slate-950 transition-all duration-500 ${barColor}`}
                >
                  <span className="truncate">{d.oc_number}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
