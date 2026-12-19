import type { ProviderRecord } from '../types';
import { AlertTriangleIcon, CheckCircleIcon } from './Icons';

interface ProveedoresViewProps {
  providers: ProviderRecord[];
}

export function ProveedoresView({ providers }: ProveedoresViewProps) {
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-300">
          Evaluación automática de proveedores (OTIF)
        </h2>
        <span className="text-xs text-slate-400">
          Si baja del 85% se activa alerta para la próxima compra
        </span>
      </div>

      <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
        {providers.map((p) => {
          const isAlert = p.alerta_preventiva || p.otif < 85;
          const barColor = isAlert
            ? 'bg-rose-500'
            : p.otif < 92
              ? 'bg-amber-400'
              : 'bg-emerald-500';
          const numColor = isAlert
            ? 'text-rose-400'
            : p.otif < 92
              ? 'text-amber-300'
              : 'text-emerald-400';
          const lastIncidence = p.incidencias.at(-1) ?? null;

          return (
            <article
              key={p.id}
              className={`flex flex-col rounded-2xl border p-6 ${
                isAlert
                  ? 'border-rose-500/60 bg-rose-950/15'
                  : 'border-slate-800 bg-slate-900'
              }`}
            >
              <div>
                <h3 className="text-lg font-bold text-white">{p.name}</h3>
                <p className="mt-0.5 text-xs text-slate-400">{p.contacto_operaciones}</p>
              </div>

              <div className="my-5">
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                    OTIF combinado
                  </span>
                  <span className={`text-4xl font-black tracking-tight ${numColor}`}>
                    {p.otif}%
                  </span>
                </div>
                <div className="mt-2.5 h-3 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    style={{ width: `${Math.max(0, Math.min(100, p.otif))}%` }}
                    className={`h-full rounded-full transition-all duration-700 ${barColor}`}
                  />
                </div>
              </div>

              <div className="space-y-2 border-t border-slate-800/80 pt-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-400">Puntualidad (On-Time)</span>
                  <span className="font-semibold text-white">{p.on_time}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Entrega completa (In-Full)</span>
                  <span className="font-semibold text-white">{p.in_full}%</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Entregas evaluadas</span>
                  <span className="font-semibold text-white">{p.total_deliveries}</span>
                </div>
              </div>

              <div className="mt-5 pt-2">
                {isAlert ? (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs text-rose-200">
                    <div className="flex items-center gap-1.5 font-bold text-rose-300">
                      <AlertTriangleIcon className="h-4 w-4 shrink-0" />
                      Alerta próxima compra (&lt; 85%)
                    </div>
                    {lastIncidence && (
                      <p className="mt-1 text-rose-200/85">
                        {lastIncidence.oc_id}: {lastIncidence.resumen}
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-400">
                    <CheckCircleIcon className="h-4 w-4" />
                    Habilitado sin observaciones
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
