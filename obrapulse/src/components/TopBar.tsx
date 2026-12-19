import { BrainIcon, CraneIcon, RotateCcwIcon, SpinnerIcon } from './Icons';

export type ActiveTab = 'porton' | 'dte' | 'proveedores';

interface TopBarProps {
  siteName: string;
  cutoffTime: string;
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  pendingCount: number;
  hasDteInspection: boolean;
  hasOtifAlert: boolean;
  logCount: number;
  onOpenLogs: () => void;
  onReset: () => void;
  isBusy: boolean;
}

export function TopBar({
  siteName,
  cutoffTime,
  activeTab,
  onSelectTab,
  pendingCount,
  hasDteInspection,
  hasOtifAlert,
  logCount,
  onOpenLogs,
  onReset,
  isBusy,
}: TopBarProps) {
  const tabs: Array<{ id: ActiveTab; label: string; dot?: 'amber' | 'emerald' | 'rose'; badge?: number }> = [
    { id: 'porton', label: 'Portón Hoy', badge: pendingCount > 0 ? pendingCount : undefined },
    { id: 'dte', label: 'Guía DTE 52', dot: hasDteInspection ? 'emerald' : undefined },
    { id: 'proveedores', label: 'Proveedores', dot: hasOtifAlert ? 'rose' : undefined },
  ];

  return (
    <header className="flex flex-col gap-4 border-b border-slate-800/80 pb-5 md:flex-row md:items-center md:justify-between">
      {/* Brand */}
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500 text-slate-950">
          <CraneIcon className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-xl font-bold tracking-tight text-white">ObraPulse</h1>
          <p className="text-xs text-slate-400">
            {siteName} · Corte municipal {cutoffTime}
          </p>
        </div>
      </div>

      {/* 3 Simple Tabs */}
      <nav
        aria-label="Vistas principales"
        className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`relative inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition ${
                isActive
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-amber-500 px-1.5 text-[11px] font-bold text-slate-950">
                  {tab.badge}
                </span>
              )}
              {tab.dot && (
                <span
                  className={`h-2 w-2 rounded-full ${
                    tab.dot === 'rose' ? 'bg-rose-500' : 'bg-emerald-500'
                  }`}
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Secondary Controls */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenLogs}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-slate-700 hover:text-white"
        >
          <BrainIcon className="h-4 w-4 text-amber-400" />
          <span>Bitácora IA</span>
          {logCount > 0 && (
            <span className="rounded-full bg-slate-800 px-1.5 py-0.5 text-[11px] text-slate-300">
              {logCount}
            </span>
          )}
        </button>

        <button
          type="button"
          disabled={isBusy}
          onClick={onReset}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-800 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-300 transition hover:border-slate-700 hover:text-white disabled:opacity-50"
          title="Volver al estado inicial limpio"
        >
          {isBusy ? (
            <SpinnerIcon className="h-4 w-4 text-amber-400" />
          ) : (
            <RotateCcwIcon className="h-4 w-4 text-slate-400" />
          )}
          <span>Resetear</span>
        </button>
      </div>
    </header>
  );
}
