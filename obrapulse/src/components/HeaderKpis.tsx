import type { ObraPulseState } from '../types';
import {
  ClockIcon,
  CraneIcon,
  RotateCcwIcon,
  ShieldIcon,
  SpinnerIcon,
  TruckIcon,
} from './Icons';

interface HeaderKpisProps {
  state: ObraPulseState;
  activeModel: string;
  isBusy: boolean;
  onReset: () => void;
  lastSyncedAt: string | null;
}

export function HeaderKpis({
  state,
  activeModel,
  isBusy,
  onReset,
  lastSyncedAt,
}: HeaderKpisProps) {
  const totalWindows = state.deliveries.length;
  const managedDelays = state.deliveries.filter(
    (d) => d.minutos_atraso > 0 || d.estado === 'REPROGRAMADO'
  ).length;
  const dteInspections = state.dte_inspections.length;

  const swapApprovals = state.approvals.filter((a) => a.type === 'WINDOW_SWAP');
  const approvedSwap = swapApprovals.some((a) => a.status === 'APPROVED');
  const pendingSwap = swapApprovals.some((a) => a.status === 'PENDING');
  const criticalDelivery = state.deliveries.find((d) => d.ruta_critica);
  const protectedHH = criticalDelivery
    ? approvedSwap || pendingSwap
      ? Math.round((criticalDelivery.horas_hombre_riesgo_por_hora * Math.max(criticalDelivery.minutos_atraso, 50)) / 60)
      : 0
    : 0;
  const protectedBreakdown = criticalDelivery
    ? approvedSwap
      ? `${criticalDelivery.cuadrilla_afectada.split('(')[0].trim()} resguardada`
      : pendingSwap
        ? 'Permuta propuesta (pendiente aprobación)'
        : 'Sin contingencia activa'
    : '—';

  return (
    <header className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900/95 p-4 shadow-xl shadow-black/30 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500 text-slate-950 shadow-lg shadow-amber-500/20">
            <CraneIcon className="h-6 w-6" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black tracking-tight text-white">ObraPulse</h1>
              <span className="text-sm font-semibold text-amber-400">· Portero Digital JIT</span>
              <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Track 02 · {state.site.name} ({state.site.commune})
              </span>
            </div>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                En vivo (polling 2s)
              </span>
              <span>·</span>
              <span>Motor: <strong className="text-slate-200">{activeModel}</strong></span>
              {lastSyncedAt && (
                <>
                  <span>·</span>
                  <span>Sync {lastSyncedAt}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-bold text-rose-300">
            <ClockIcon className="h-3.5 w-3.5 text-rose-400" />
            Corte Municipal {state.site.municipal_cutoff_time} hrs
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/10 px-3 py-1.5 text-xs font-bold text-sky-300">
            <ShieldIcon className="h-3.5 w-3.5 text-sky-400" />
            SII Res. Ex. 144 (DTE 52)
          </span>
          <button
            type="button"
            disabled={isBusy}
            onClick={onReset}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-1.5 text-xs font-bold text-white transition hover:border-amber-500/70 hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isBusy ? (
              <SpinnerIcon className="h-3.5 w-3.5 text-amber-400" />
            ) : (
              <RotateCcwIcon className="h-3.5 w-3.5 text-amber-400" />
            )}
            Resetear Demo
          </button>
        </div>
      </div>

      {/* 4 Reactive KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-400">
            <span>Ventanas Hoy</span>
            <TruckIcon className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl font-black text-white">{totalWindows}</span>
            <span className="text-xs text-slate-400">despachos · {state.site.critical_resource}</span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-400">
            <span>Atrasos Gestionados</span>
            <ClockIcon className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className={`text-2xl font-black ${managedDelays > 0 ? 'text-amber-400' : 'text-white'}`}>
              {managedDelays}
            </span>
            <span className="text-xs text-slate-400">
              {approvedSwap ? 'permuta aplicada' : pendingSwap ? 'permuta en revisión' : 'sin alertas'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-400">
            <span>Recepciones DTE 52</span>
            <ShieldIcon className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className={`text-2xl font-black ${dteInspections > 0 ? 'text-emerald-400' : 'text-white'}`}>
              {dteInspections}
            </span>
            <span className="text-xs text-slate-400">
              {state.claims.length > 0 ? `${state.claims.length} ticket Operaciones` : 'sin reparos'}
            </span>
          </div>
        </div>

        <div className="rounded-xl border border-emerald-500/30 bg-gradient-to-br from-slate-900 to-emerald-950/30 p-3.5">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-emerald-300">
            <span>Horas-Hombre Protegidas</span>
            <CheckMarkBadge active={protectedHH > 0} />
          </div>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className={`text-2xl font-black ${protectedHH > 0 ? 'text-emerald-400' : 'text-slate-300'}`}>
              {protectedHH} HH
            </span>
            <span className="truncate text-xs text-emerald-200/75">{protectedBreakdown}</span>
          </div>
        </div>
      </div>
    </header>
  );
}

function CheckMarkBadge({ active }: { active: boolean }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
        active
          ? 'bg-emerald-500/20 text-emerald-300'
          : 'bg-slate-800 text-slate-400'
      }`}
    >
      {active ? 'Protegido' : 'En espera'}
    </span>
  );
}
