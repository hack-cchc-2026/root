import { goto } from '$app/navigation';

/** Same-origin fetch with the session cookie. A 401 means the session expired: back to /login. */
export async function adminFetch(path: string, init?: RequestInit): Promise<Response | null> {
  const res = await fetch(path, { credentials: 'same-origin', ...init });
  if (res.status === 401) {
    await goto(`/login?next=${encodeURIComponent(location.pathname)}`);
    return null;
  }
  return res;
}

/** GET JSON from an admin endpoint; null on 401 (already redirected) or error. */
export async function adminJson<T>(path: string): Promise<T | null> {
  const res = await adminFetch(path);
  if (!res) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Operator action (POST). Returns the JSON body or null. */
export async function adminPost<T = Record<string, unknown>>(path: string, body?: unknown): Promise<T | null> {
  const res = await adminFetch(path, {
    method: 'POST',
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res) return null;
  if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? `HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Polling loop with setTimeout so a slow call never overlaps the next one. Returns a stop function. */
export function poll(fn: () => Promise<void>, ms: number): () => void {
  let stop = false;
  let timer: ReturnType<typeof setTimeout>;
  const tick = async () => {
    // Pestaña oculta = no consultar: cada refresco lee filas de D1 y el plan gratis tiene tope diario.
    if (document.visibilityState === 'visible') await fn().catch(() => {});
    if (!stop) timer = setTimeout(tick, ms);
  };
  tick();
  return () => {
    stop = true;
    clearTimeout(timer);
  };
}

export const ACTOR: Record<string, string> = { agent: 'Agente', human: 'Persona', device: 'Sensor', system: 'Sistema' };
export const KIND: Record<string, string> = { neighbor_notice: 'Aviso a vecinos', complaint_reply: 'Respuesta a reclamo', reclassify: 'Reclasificación' };

const s = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v));

/** One line per event, in site language. null = internal noise (tool calls, etc.). */
export function describeEvent(e: { type: string; detail: Record<string, unknown> }): string | null {
  const d = e.detail;
  switch (e.type) {
    case 'noise_simulated':
      return `Simulación: ruido de ${s(d.db)} dB por ${s(d.minutos)} min en el sensor (no es una medición)`;
    case 'noise_alert_opened':
      return `Alerta de ruido: ${s(d.leq_max)} dB${d.faena ? `, ${s(d.faena)}` : ''}${d.fuera_horario ? ' (fuera de horario)' : ''}`;
    case 'noise_alert_escalated':
      return `Alerta sigue a los ${s(d.minutos)} min: escala al jefe de obra`;
    case 'noise_alert_closed':
      return `Alerta cerrada tras ${s(d.minutos)} min`;
    case 'notify_capataz':
      return `${d.canal === 'telegram' ? 'Telegram' : 'WhatsApp'} a ${s(d.a)}${d.prueba ? ' (modo prueba)' : ''}: ${s(d.mensaje)}`;
    case 'task_updated':
      return `Tarea de ${s(d.responsable)}: ${s(d.estado).replace('_', ' ')}${d.nota ? ` («${s(d.nota)}»)` : ''}`;
    case 'contact_changed':
      return `Contacto actualizado: ${s(d.rol).replace('_', ' ')}${d.vacio ? ' (vuelve al respaldo)' : ''}`;
    case 'report_sent':
      return 'Reporte del día enviado al jefe de terreno';
    case 'auto_run':
      return `Modo automático: ${s(d.trigger)}`;
    case 'escalate_manager':
      return `Al jefe de obra: ${s(d.mensaje)}`;
    case 'complaint_received':
      return `Reclamo${d.categoria ? ` de ${s(d.categoria)}` : ''} de ${s(d.receptor)} (${s(d.hora)})${d.texto ? `: «${s(d.texto)}»` : ''}`;
    case 'notify_jefe_terreno':
      return `Aviso a ${s(d.a)} (jefe de terreno): ${s(d.mensaje)}`;
    case 'proposal_created':
      return `Propuesta: ${KIND[s(d.kind)] ?? s(d.kind)}`;
    case 'proposal_approved':
      return `Jefe de obra aprobó: ${KIND[s(d.kind)] ?? s(d.kind)}${d.comment ? ` («${s(d.comment)}»)` : ''}`;
    case 'proposal_rejected':
      return `Jefe de obra rechazó: ${KIND[s(d.kind)] ?? s(d.kind)}`;
    case 'approval_mail_sent':
      return `Correo de aprobación al jefe de obra (${KIND[s(d.kind)] ?? s(d.kind)})`;
    case 'notify_neighbors':
      return d.faena ? `Aviso enviado a ${s(d.receptores)} receptores: ${s(d.faena)}` : `Respuesta enviada a ${s(d.receptor)}`;
    case 'notify_municipality':
      return `Aviso al municipio: ${s(d.faena)}`;
    case 'notification_blocked':
      return `Bloqueado: ${s(d.reason)}`;
    case 'day_advanced':
      return `Nuevo día de obra: ${s(d.to)}`;
    case 'false_alarm':
      return `Alerta ${s(d.alert_id)} marcada como falsa alarma`;
    case 'config_changed':
      return `Configuración: ${Object.entries(d).map(([k, v]) => (k === 'agents_off' ? `agentes apagados = ${(v as string[]).join(', ') || 'ninguno'}` : `${k} = ${s(v)}`)).join(', ')}`;
    case 'site_classified':
      return `Gantt cargada: ${s(d.activities)} faenas, ${s(d.notices)} avisos planificados`;
    case 'login_failed':
      return 'Intento de login fallido';
    case 'insight_recorded':
      return `Insight${d.agente ? ` (${s(d.agente)})` : ''}: ${s(d.titulo)}`;
    case 'agent_done':
      return d.summary ? `Agente: ${s(d.summary)}` : null;
    case 'agent_error':
      return `Error del agente: ${s(d.error)}`;
    case 'agent_skipped':
      return `Agente omitido: ${String(d.reason ?? '').startsWith('agente ') ? s(d.reason) : 'sin clave de API'}`;
    case 'mail_dry_run':
      return `Correo (simulado) a ${s(d.to)}: ${s(d.subject)}`;
    default:
      return null;
  }
}
