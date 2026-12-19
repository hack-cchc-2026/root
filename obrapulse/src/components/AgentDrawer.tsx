import type { AgentLogRecord } from '../types';
import { XCircleIcon } from './Icons';

interface AgentDrawerProps {
  open: boolean;
  logs: AgentLogRecord[];
  onClose: () => void;
}

const TOOL_LABELS: Record<string, string> = {
  'tool:consultar_agenda_ventanas_y_grua': 'Revisó agenda y Grúa Torre #1',
  'tool:verificar_ordenanza_municipal': 'Verificó corte municipal 13:00',
  'tool:evaluar_impacto_ruta_critica': 'Evaluó impacto en cuadrilla',
  'tool:proponer_permuta_ventana': 'Propuso cambio de horario',
  'tool:solicitar_aprobacion_humana_gmail': 'Envió correo de aprobación (Gmail)',
  'tool:conciliar_dte_contra_oc': 'Comparó Guía DTE 52 vs OC',
  'tool:registrar_recepcion_porton': 'Registró recepción en portón',
  'tool:crear_reclamo_operaciones_y_reposicion': 'Abrió reclamo a Operaciones (SLA 24h)',
  'tool:actualizar_scorecard_otif': 'Actualizó nota OTIF del proveedor',
  dte_52_extracted: 'Leyó Guía DTE 52 con cámara (IA)',
  gate_arrival: 'Registró llegada en portón (RFID)',
  approval_approved: 'Aprobación confirmada por persona',
  approval_rejected: 'Propuesta rechazada por persona',
  alerta_preventiva_activada: 'Activó alerta preventiva (< 85%)',
  agent_started: 'Agente iniciado',
  agent_completed: 'Agente finalizó análisis',
};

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

export function AgentDrawer({ open, logs, onClose }: AgentDrawerProps) {
  if (!open) return null;

  const ordered = [...logs].reverse();

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60" onClick={onClose}>
      <aside
        className="flex h-full w-full max-w-md flex-col border-l border-slate-800 bg-slate-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-white">Bitácora del Agente IA</h2>
            <p className="text-xs text-slate-400">
              {logs.length} acciones registradas en orden
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white"
            aria-label="Cerrar bitácora"
          >
            <XCircleIcon className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5">
          {ordered.length === 0 ? (
            <p className="py-12 text-center text-sm text-slate-500">
              Aún no hay actividad. Ejecuta un paso para ver qué hace el agente.
            </p>
          ) : (
            ordered.map((log) => {
              const title = TOOL_LABELS[log.action] ?? log.action;
              const tone =
                log.level === 'ERROR'
                  ? 'border-rose-500/40 bg-rose-950/20'
                  : log.level === 'WARN'
                    ? 'border-amber-500/40 bg-amber-950/20'
                    : 'border-slate-800 bg-slate-900';

              return (
                <article key={log.id} className={`rounded-xl border p-3.5 ${tone}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">{title}</span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {formatTime(log.created_at)}
                    </span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-300">
                    {log.message.length > 260 ? `${log.message.slice(0, 260)}…` : log.message}
                  </p>
                  {log.metadata && (
                    <details className="mt-2">
                      <summary className="cursor-pointer text-[11px] font-medium text-slate-500 hover:text-amber-300">
                        Ver detalle técnico
                      </summary>
                      <pre className="mt-1.5 max-h-40 overflow-auto rounded-lg bg-slate-950 p-2 font-mono text-[10px] text-slate-400">
                        {JSON.stringify(log.metadata, null, 2)}
                      </pre>
                    </details>
                  )}
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
