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
    await fn().catch(() => {});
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
    case 'noise_alert_opened':
      return `Alerta de ruido: ${s(d.leq_max)} dB${d.faena ? `, ${s(d.faena)}` : ''}${d.fuera_horario ? ' (fuera de horario)' : ''}`;
    case 'noise_alert_escalated':
      return `Alerta sigue a los ${s(d.minutos)} min: escala al jefe de obra`;
    case 'noise_alert_closed':
      return `Alerta cerrada tras ${s(d.minutos)} min`;
    case 'notify_capataz':
      return `Aviso a ${s(d.a)}: ${s(d.mensaje)}`;
    case 'escalate_manager':
      return `Al jefe de obra: ${s(d.mensaje)}`;
    case 'complaint_received':
      return `Reclamo de ${s(d.receptor)} (${s(d.hora)})${d.texto ? `: «${s(d.texto)}»` : ''}`;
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
      return `Configuración: ${Object.entries(d).map(([k, v]) => `${k} = ${s(v)}`).join(', ')}`;
    case 'site_classified':
      return `Gantt cargada: ${s(d.activities)} faenas, ${s(d.notices)} avisos planificados`;
    case 'login_failed':
      return 'Intento de login fallido';
    case 'insight_recorded':
      return `Insight: ${s(d.titulo)}`;
    case 'agent_done':
      return d.summary ? `Agente: ${s(d.summary)}` : null;
    case 'agent_error':
      return `Error del agente: ${s(d.error)}`;
    case 'agent_skipped':
      return 'Agente sin clave de API';
    case 'mail_dry_run':
      return `Correo (simulado) a ${s(d.to)}: ${s(d.subject)}`;
    case 'community_complaint_created':
      return `Reporte vecinal ${s(d.folio)} (${s(d.category)})`;
    case 'community_complaint_updated':
      return `Reporte vecinal ${s(d.folio)} → ${s(d.status)}`;
    case 'community_notice_published':
      return `Aviso comunitario publicado: ${s(d.title)}`;
    case 'antiparalisis_approved':
      return `Aprobado por Administrador (${s(d.agent)}): ${s(d.title)} → notificados Jefe de Terreno y Capataz`;
    case 'antiparalisis_simulated':
      return `Simulación respaldo ESP32 (${s(d.kind)}): ${s(d.detail ?? d.folio ?? '')}`;
    default:
      return null;
  }
}
