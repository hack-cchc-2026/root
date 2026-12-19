import type { ProviderRecord } from '../types';
import { AlertTriangleIcon, CheckCircleIcon } from './Icons';

interface OtifScorecardSectionProps {
  providers: ProviderRecord[];
}

function MetricBar({ value, highlightAlert }: { value: number; highlightAlert?: boolean }) {
  const color =
    highlightAlert || value < 85
      ? 'bg-rose-500'
      : value < 92
        ? 'bg-amber-400'
        : 'bg-emerald-500';
  const textColor =
    highlightAlert || value < 85
      ? 'text-rose-400'
      : value < 92
        ? 'text-amber-300'
        : 'text-emerald-400';

  return (
    <div className="flex items-center gap-2">
      <div className="h-2.5 w-24 overflow-hidden rounded-full bg-slate-800 sm:w-28">
        <div
          style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
          className={`h-full rounded-full transition-all duration-700 ${color}`}
        />
      </div>
      <span className={`w-12 text-right font-mono text-xs font-black ${textColor}`}>
        {value}%
      </span>
    </div>
  );
}

export function OtifScorecardSection({ providers }: OtifScorecardSectionProps) {
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 shadow-xl shadow-black/25">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wide text-white">
            Scorecard OTIF Autoaprendido · “La Pieza que Falta”
          </h2>
          <p className="text-xs text-slate-400">
            Cada recepción DTE 52 recalcula automáticamente On-Time, In-Full y OTIF. Bajo 85% se activa alerta preventiva para futuras OC.
          </p>
        </div>
        <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[10px] font-bold uppercase text-slate-300">
          Umbral preventivo: 85%
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[780px] text-left text-xs">
          <thead className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
            <tr>
              <th className="py-2 pr-3">Proveedor / Operaciones</th>
              <th className="px-3 py-2">Entregas</th>
              <th className="px-3 py-2">On-Time %</th>
              <th className="px-3 py-2">In-Full %</th>
              <th className="px-3 py-2">OTIF Combinado %</th>
              <th className="px-3 py-2">Última Incidencia</th>
              <th className="py-2 pl-3 text-right">Estado Próxima OC</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {providers.map((p) => {
              const lastIncidence = p.incidencias.at(-1) ?? null;
              return (
                <tr
                  key={p.id}
                  className={p.alerta_preventiva ? 'bg-rose-500/10' : ''}
                >
                  <td className="py-3 pr-3">
                    <div className="font-bold text-white">{p.name}</div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {p.contacto_operaciones}
                    </div>
                  </td>
                  <td className="px-3 py-3 font-mono font-bold text-slate-200">
                    {p.total_deliveries}
                  </td>
                  <td className="px-3 py-3">
                    <MetricBar value={p.on_time} />
                  </td>
                  <td className="px-3 py-3">
                    <MetricBar value={p.in_full} />
                  </td>
                  <td className="px-3 py-3">
                    <MetricBar value={p.otif} highlightAlert={p.alerta_preventiva} />
                  </td>
                  <td className="max-w-[260px] px-3 py-3 text-[11px] text-slate-300">
                    {lastIncidence ? (
                      <span>
                        <strong className="text-rose-300">{lastIncidence.oc_id}:</strong>{' '}
                        {lastIncidence.resumen}
                      </span>
                    ) : (
                      <span className="text-slate-500">Sin incidencias registradas</span>
                    )}
                  </td>
                  <td className="py-3 pl-3 text-right">
                    {p.alerta_preventiva ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/60 bg-rose-500/20 px-2.5 py-1 text-[10px] font-black uppercase text-rose-300 animate-pulse">
                        <AlertTriangleIcon className="h-3.5 w-3.5" />
                        ALERTA PREVENTIVA PRÓXIMA OC (&lt;85%)
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-bold uppercase text-emerald-300">
                        <CheckCircleIcon className="h-3.5 w-3.5" />
                        Habilitado
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
