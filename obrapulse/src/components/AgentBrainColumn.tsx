import type { AgentLogRecord } from '../types';
import {
  AlertTriangleIcon,
  BrainIcon,
  CheckCircleIcon,
  MailIcon,
  MicIcon,
  RadioIcon,
  ScanIcon,
  TruckIcon,
} from './Icons';

interface AgentBrainColumnProps {
  logs: AgentLogRecord[];
}

function classifyLog(log: AgentLogRecord): {
  tag: string;
  badgeClass: string;
  icon: JSX.Element;
} {
  const key = `${log.source} ${log.action}`.toLowerCase();
  if (log.level === 'ERROR') {
    return {
      tag: 'ERROR',
      badgeClass: 'border-rose-500/50 bg-rose-500/15 text-rose-300',
      icon: <AlertTriangleIcon className="h-3.5 w-3.5 text-rose-400" />,
    };
  }
  if (key.includes('gmail') || key.includes('solicitar_aprobacion') || key.includes('reclamo')) {
    return {
      tag: 'GMAIL / SLA',
      badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
      icon: <MailIcon className="h-3.5 w-3.5 text-emerald-400" />,
    };
  }
  if (key.includes('otif') || key.includes('scorecard') || log.level === 'WARN') {
    return {
      tag: 'SCORECARD OTIF',
      badgeClass: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
      icon: <AlertTriangleIcon className="h-3.5 w-3.5 text-rose-400" />,
    };
  }
  if (key.includes('vision') || key.includes('dte_52_extracted') || key.includes('conciliar_dte')) {
    return {
      tag: 'GEMINI VISION',
      badgeClass: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
      icon: <ScanIcon className="h-3.5 w-3.5 text-sky-400" />,
    };
  }
  if (key.includes('audio')) {
    return {
      tag: 'AUDIO',
      badgeClass: 'border-purple-500/40 bg-purple-500/15 text-purple-300',
      icon: <MicIcon className="h-3.5 w-3.5 text-purple-400" />,
    };
  }
  if (key.includes('rfid')) {
    return {
      tag: 'RFID',
      badgeClass: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
      icon: <RadioIcon className="h-3.5 w-3.5 text-cyan-400" />,
    };
  }
  if (key.includes('approval')) {
    return {
      tag: 'APROBACIÓN',
      badgeClass: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
      icon: <CheckCircleIcon className="h-3.5 w-3.5 text-emerald-400" />,
    };
  }
  if (key.includes('gps')) {
    return {
      tag: 'GPS / JIT',
      badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
      icon: <TruckIcon className="h-3.5 w-3.5 text-amber-400" />,
    };
  }
  return {
    tag: log.action.startsWith('tool:') ? 'TOOL CALL' : 'AGENTE',
    badgeClass: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
    icon: <BrainIcon className="h-3.5 w-3.5 text-amber-400" />,
  };
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('es-CL', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return iso;
  }
}

export function AgentBrainColumn({ logs }: AgentBrainColumnProps) {
  const ordered = [...logs].reverse();

  return (
    <section className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-black uppercase tracking-wide text-white">
            Cerebro del Agente en Vivo
          </h2>
          <p className="text-xs text-slate-400">
            Razonamiento, Tool Calls y decisiones trazables
          </p>
        </div>
        <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-0.5 text-[10px] font-bold text-slate-300">
          {logs.length} eventos
        </span>
      </div>

      {ordered.length === 0 ? (
        <div className="flex min-h-[260px] flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-slate-950/50 px-4 text-center">
          <BrainIcon className="mb-2 h-8 w-8 text-slate-600" />
          <p className="text-xs font-semibold text-slate-400">
            Esperando eventos del agente
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Cuando dispares el Paso 1 o Paso 2 verás cada invocación de herramientas Gemini en tiempo real.
          </p>
        </div>
      ) : (
        <div className="max-h-[540px] flex-1 space-y-2 overflow-y-auto pr-1">
          {ordered.map((log) => {
            const meta = classifyLog(log);
            const toolName = log.action.startsWith('tool:')
              ? log.action.slice(5)
              : null;
            return (
              <article
                key={log.id}
                className="rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-black uppercase tracking-wide ${meta.badgeClass}`}
                  >
                    {meta.icon}
                    {meta.tag}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {formatTime(log.created_at)}
                  </span>
                </div>

                {toolName && (
                  <p className="mt-1.5 font-mono text-[11px] font-bold text-amber-300">
                    {toolName}()
                  </p>
                )}

                <p className="mt-1 whitespace-pre-wrap text-[11px] leading-relaxed text-slate-300">
                  {log.message.length > 360 ? `${log.message.slice(0, 360)}…` : log.message}
                </p>

                {log.metadata && (
                  <details className="mt-1.5">
                    <summary className="cursor-pointer text-[10px] font-semibold text-slate-500 hover:text-amber-300">
                      Ver payload técnico
                    </summary>
                    <pre className="mt-1 max-h-40 overflow-auto rounded-lg bg-slate-900 p-2 font-mono text-[10px] text-slate-300">
                      {JSON.stringify(log.metadata, null, 2)}
                    </pre>
                  </details>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
