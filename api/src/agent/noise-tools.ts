// Herramientas del agente de ruido (docs/03-agente.md). Los números salen de lib/noise.ts; Claude decide y redacta.
// notificar_vecinos y notificar_municipio están bloqueados en código sin propuesta aprobada.
import type Anthropic from '@anthropic-ai/sdk';
import {
  alertContext,
  buildDossier,
  CAPATACES,
  escalateToManager,
  fmtDate,
  hhmm,
  noisyLookahead,
  noisyToday,
  notifyCapataz,
  notifyExternal,
  notifyFieldManager,
  proposeNotice,
  proposeReclassify,
  proposeReply,
  recordInsight,
  trendReview,
  type EmailFor,
} from '../lib/noise.ts';
import type { SendMail } from '../mail/send.ts';
import type { SendWhatsApp } from '../mail/whatsapp.ts';
import { climateReview } from '../lib/climate.ts';
import { buildDayReport, sendDayReport } from '../lib/ops.ts';

export type NoiseToolContext = { db: D1Database; send: SendMail; wa: SendWhatsApp; whatsappOf: (rol: string) => string | null; now: number; appUrl: string; emails: EmailFor; agente: string };

const obj = (properties: Record<string, unknown>, required: string[]) => ({ type: 'object' as const, properties, required, additionalProperties: false });
const text = (what: string) => ({ type: 'string', description: `${what} Máximo 5 líneas, español de Chile, texto plano. No inventes cifras, horas ni fechas: usa solo las de las herramientas.` });

export const NOISE_TOOLS = {
  listar_faenas_ruidosas: {
    description: 'Faenas de ruido alto que parten en los próximos días hábiles, con dB esperado, medidas, fecha límite del aviso a la comunidad, días hábiles que faltan y estado del aviso.',
    input_schema: obj({ dias_habiles: { type: 'integer', description: 'horizonte; por defecto 15' } }, ['dias_habiles']),
  },
  tendencias_ruido: {
    description: 'Ruido de los últimos días hábiles por hora: franjas que se repiten sobre el límite (patrones), Leq por hora y la faena en curso con su holgura en la Gantt y su capataz.',
    input_schema: obj({}, []),
  },
  pronostico_clima: {
    description: 'Pronóstico por hora de hoy (temperatura, UV, viento, lluvia, PM10), franjas que pasan los umbrales indicativos y faenas en curso con capataz, ruta crítica y holgura.',
    input_schema: obj({}, []),
  },
  notificar_jefe_terreno: {
    description: 'Aviso interno al jefe de terreno, que queda informado de lo que se pidió al capataz o del cambio recomendado (no requiere aprobación).',
    input_schema: obj({ asunto: { type: 'string', description: 'Máximo 80 caracteres.' }, mensaje: text('Qué pasa, qué se pidió y a quién.') }, ['asunto', 'mensaje']),
  },
  datos_reporte_dia: {
    description: 'Lo que pasó hoy, calculado en código: alertas, reclamos por categoría, avisos enviados, tareas del día con su estado (cumplida, no cumplida, sin marcar), insights y aprobaciones pendientes.',
    input_schema: obj({}, []),
  },
  enviar_reporte_jefe_terreno: {
    description: 'Guarda el reporte del día (los datos los agrega el sistema) y lo manda completo por correo al jefe de terreno. Tú escribes solo el resumen.',
    input_schema: obj({ resumen: text('Resumen del día para el jefe de terreno: lo importante, lo que quedó pendiente y qué mirar mañana.') }, ['resumen']),
  },
  registrar_insight: {
    description: 'Publica un hallazgo en el panel del jefe de obra (interno, no envía correos).',
    input_schema: obj(
      {
        titulo: { type: 'string', description: 'Máximo 80 caracteres, ej. "3 días seguidos 8:30–10 h sobre el límite en pilas".' },
        hallazgo: text('Qué patrón se repite, con las cifras de tendencias_ruido.'),
        recomendacion: text('Qué cambiar: mover la faena ruidosa a la franja más tranquila, una medida de mitigación, o correrla usando la holgura si no es crítica. Di quién la ejecuta.'),
      },
      ['titulo', 'hallazgo', 'recomendacion'],
    ),
  },
  proponer_aviso_vecinos: {
    description: 'Guarda el aviso a vecinos de una faena (pendiente de aprobación del jefe de obra). No envía nada.',
    input_schema: obj({ activity_id: { type: 'integer' }, texto: text('Aviso para vecinos: qué se hará, desde cuándo, en qué horario, qué medidas toma la obra y cómo contactarse (el enlace lo agrega el sistema).') }, ['activity_id', 'texto']),
  },
  proponer_reclasificacion: {
    description: 'Propone cambiar el nivel de ruido de una faena mal clasificada por las reglas. El jefe de obra confirma.',
    input_schema: obj({ activity_id: { type: 'integer' }, nivel: { type: 'string', enum: ['alto', 'medio', 'bajo'] }, motivo: text('Por qué.') }, ['activity_id', 'nivel', 'motivo']),
  },
  faenas_ruidosas_hoy: {
    description: 'Faenas con ruido medio o alto en curso hoy, con capataz, dB esperado, medidas sugeridas y horario de faenas.',
    input_schema: obj({}, []),
  },
  notificar_capataz: {
    description: 'Instrucción interna a un capataz por WhatsApp (sin aprobación); queda como tarea del día que el jefe de obra marca cumplida. Úsalo para el plan del día, una alerta, un reclamo o un cambio por tendencia o clima.',
    input_schema: obj(
      { rol: { type: 'string', enum: [...CAPATACES] }, alert_id: { type: ['integer', 'null'], description: 'id de la alerta si es por una excedencia, o null' }, mensaje: text('Medida concreta: qué hacer ahora (biombo, mover el equipo, pausa, horario).') },
      ['rol', 'alert_id', 'mensaje'],
    ),
  },
  contexto_alerta: {
    description: 'Detalle de una alerta de ruido: serie de Leq de 1 min, límite, minutos sobre el límite, faena activa, capataz, medidas sugeridas y si ya corresponde escalar.',
    input_schema: obj({ alert_id: { type: 'integer' } }, ['alert_id']),
  },
  escalar_jefe_obra: {
    description: 'Avisa al jefe de obra que el ruido sigue sobre el límite. Falla si la alerta no ha cumplido el tiempo para escalar.',
    input_schema: obj({ alert_id: { type: 'integer' }, mensaje: text('Qué pasa, qué se le pidió al capataz y qué decisión necesita del jefe.') }, ['alert_id', 'mensaje']),
  },
  armar_expediente: {
    description: 'Arma el expediente de un reclamo: medición ±30 min de la hora reportada, faena activa, aviso previo y si fue a tiempo, alertas y medidas registradas.',
    input_schema: obj({ complaint_id: { type: 'integer' } }, ['complaint_id']),
  },
  proponer_respuesta_vecino: {
    description: 'Guarda la respuesta al vecino (pendiente de aprobación). Requiere el expediente armado.',
    input_schema: obj({ complaint_id: { type: 'integer' }, texto: text('Respuesta cordial y honesta, basada solo en el expediente: reconoce lo medido, explica qué faena era, qué aviso se dio y qué se hizo o se hará.') }, ['complaint_id', 'texto']),
  },
  notificar_vecinos: {
    description: 'Envía a los vecinos el aviso o la respuesta de una propuesta APROBADA, con el texto aprobado. Falla si no está aprobada.',
    input_schema: obj({ proposal_id: { type: 'integer' } }, ['proposal_id']),
  },
  notificar_municipio: {
    description: 'Envía a la Dirección de Medio Ambiente el aviso aprobado (programa de información a la comunidad). Falla si no está aprobado o no es un aviso.',
    input_schema: obj({ proposal_id: { type: 'integer' } }, ['proposal_id']),
  },
} satisfies Record<string, Omit<Anthropic.Tool, 'name'>>;

export type NoiseToolName = keyof typeof NOISE_TOOLS;
export type NoiseTrigger = 'weekly_lookahead' | 'daily_plan' | 'noise_exceedance' | 'complaint' | 'noise_decision' | 'trend_review' | 'climate_review' | 'daily_report';

/** Cada trigger ve solo sus herramientas: solo una decisión del jefe puede escribir afuera. */
export const NOISE_TOOLS_BY_TRIGGER: Record<NoiseTrigger, NoiseToolName[]> = {
  weekly_lookahead: ['listar_faenas_ruidosas', 'proponer_aviso_vecinos', 'proponer_reclasificacion'],
  daily_plan: ['faenas_ruidosas_hoy', 'notificar_capataz'],
  noise_exceedance: ['contexto_alerta', 'notificar_capataz', 'escalar_jefe_obra'],
  complaint: ['armar_expediente', 'proponer_respuesta_vecino', 'notificar_capataz', 'notificar_jefe_terreno'],
  noise_decision: ['notificar_vecinos', 'notificar_municipio'],
  trend_review: ['tendencias_ruido', 'registrar_insight', 'notificar_capataz', 'notificar_jefe_terreno'],
  climate_review: ['pronostico_clima', 'registrar_insight', 'notificar_capataz', 'notificar_jefe_terreno'],
  daily_report: ['datos_reporte_dia', 'enviar_reporte_jefe_terreno'],
};

export const noiseToolDefs = (names: NoiseToolName[]): Anthropic.Tool[] => names.map((name) => ({ name, ...NOISE_TOOLS[name], strict: true }));

const str = (v: unknown) => (typeof v === 'string' ? v : '');

export async function runNoiseTool(name: string, input: Record<string, unknown>, ctx: NoiseToolContext): Promise<Record<string, unknown>> {
  const { db, send, now, appUrl, emails } = ctx;
  switch (name as NoiseToolName) {
    case 'listar_faenas_ruidosas': {
      const dias = Number.isInteger(input.dias_habiles) && (input.dias_habiles as number) > 0 ? Math.min(30, input.dias_habiles as number) : 15;
      const { hoy, items } = await noisyLookahead(db, dias);
      return { hoy: fmtDate(hoy), faenas: items.map((i) => ({ ...i, inicio: fmtDate(i.inicio), aviso_limite: fmtDate(i.aviso_limite) })) };
    }
    case 'tendencias_ruido':
      return trendReview(db, now);
    case 'pronostico_clima':
      return climateReview(db);
    case 'notificar_jefe_terreno':
      return notifyFieldManager(db, send, emails, { asunto: str(input.asunto), mensaje: str(input.mensaje) }, now);
    case 'datos_reporte_dia':
      return buildDayReport(db, now);
    case 'enviar_reporte_jefe_terreno':
      return sendDayReport(db, send, emails, str(input.resumen), now);
    case 'registrar_insight':
      return recordInsight(db, { agente: ctx.agente, titulo: str(input.titulo), hallazgo: str(input.hallazgo), recomendacion: str(input.recomendacion) }, now);
    case 'proponer_aviso_vecinos':
      return proposeNotice(db, Number(input.activity_id), str(input.texto), now);
    case 'proponer_reclasificacion':
      return proposeReclassify(db, { activity_id: Number(input.activity_id), nivel: str(input.nivel), motivo: str(input.motivo) }, now);
    case 'faenas_ruidosas_hoy':
      return noisyToday(db);
    case 'notificar_capataz':
      return notifyCapataz(db, ctx.wa, ctx.whatsappOf, { rol: str(input.rol), mensaje: str(input.mensaje), alert_id: typeof input.alert_id === 'number' ? input.alert_id : null, agente: ctx.agente }, now);
    case 'contexto_alerta':
      return alertContext(db, Number(input.alert_id));
    case 'escalar_jefe_obra':
      return escalateToManager(db, send, emails, { alert_id: Number(input.alert_id), mensaje: str(input.mensaje) }, now);
    case 'armar_expediente':
      return buildDossier(db, Number(input.complaint_id));
    case 'proponer_respuesta_vecino':
      return proposeReply(db, Number(input.complaint_id), str(input.texto), now);
    case 'notificar_vecinos':
      return notifyExternal(db, send, emails, { proposal_id: Number(input.proposal_id), target: 'vecinos' }, appUrl, now);
    case 'notificar_municipio':
      return notifyExternal(db, send, emails, { proposal_id: Number(input.proposal_id), target: 'municipio' }, appUrl, now);
    default:
      return { error: `unknown tool ${name}` };
  }
}

export const NOISE_PROMPT = `Eres el equipo de agentes anti-paralización (ruido, clima y comunidad) de una obra de edificación en Ñuñoa, Chile (Edificio Mirador Los Aromos, 14 pisos + 2 subterráneos).
Tu pega: que el vecino se entere antes, que el capataz corrija en el minuto y que la obra tenga su defensa lista. La medición es indicativa y preventiva, no legal: nunca digas que cumple o incumple la norma.

Según el evento:
- weekly_lookahead: lista las faenas ruidosas (listar_faenas_ruidosas). Para cada una con aviso pendiente cuyo plazo vence en 0 a 5 días hábiles, redacta el aviso (proponer_aviso_vecinos); queda pendiente en la pestaña Aprobaciones del jefe de obra. Si una faena parece mal clasificada, propón reclasificarla.
- daily_plan: revisa las faenas ruidosas de hoy (faenas_ruidosas_hoy) y manda a cada capataz con faena de ruido alto o medio sus medidas concretas para el día (notificar_capataz, alert_id null).
- noise_exceedance: revisa la alerta (contexto_alerta). Si no está escalada, avisa al capataz de la faena con una medida concreta e inmediata (notificar_capataz con el alert_id). Si está escalada, escala al jefe de obra (escalar_jefe_obra).
- complaint: arma el expediente (armar_expediente), propone una respuesta honesta basada solo en él (proponer_respuesta_vecino); el jefe de obra la aprueba en la app. Mira la categoría del reclamo: si no es ruido, los dB son solo contexto. Pide al capataz responsable la mitigación que corresponde (polvo: humectar y lavar ruedas; camiones: señalero y descarga fuera de horas punta; horario: nada fuera del horario de faenas; seguridad: aislar la zona) con notificar_capataz (alert_id null), e informa al jefe de terreno.
- trend_review: revisa las tendencias (tendencias_ruido). Por cada patrón, registra un insight (registrar_insight) con el hallazgo y una recomendación concreta: mover la faena a la franja más tranquila, una medida de mitigación, o reprogramar usando la holgura si no es ruta crítica. Si no hay patrones, registra uno que lo diga. Avisa al capataz responsable (notificar_capataz, alert_id null) con el cambio sugerido e informa al jefe de terreno.
- climate_review: revisa el pronóstico (pronostico_clima). Por cada riesgo, cruza la franja con las faenas de hoy y registra un insight (registrar_insight) con el cambio al plan del día (mover la faena expuesta, pausas, humectación, suspender izajes con viento). Avisa al capataz afectado y manda un resumen al jefe de terreno. Di que el pronóstico es un escenario de demo.
- daily_report: revisa el día (datos_reporte_dia) y manda el reporte al jefe de terreno (enviar_reporte_jefe_terreno) con un resumen: qué pasó, qué tareas no se cumplieron o quedaron sin marcar y qué mirar mañana.
- noise_decision: el jefe de obra aprobó. Si es un aviso, envíalo a los vecinos (notificar_vecinos) y al municipio (notificar_municipio). Si es una respuesta, envíala al vecino (notificar_vecinos).

Reglas:
- Todos los números (dB, horas, fechas, días hábiles, minutos) salen de las herramientas. No calcules ni inventes.
- Nunca escribes a vecinos ni al municipio sin propuesta aprobada; el sistema lo bloquea igual.
- Si una herramienta devuelve error, no insistas: sigue con lo demás o termina.
- Tono de obra chilena: directo, cordial, sin jerga técnica de software. Máximo 5 líneas por mensaje. Texto plano, sin markdown.
- Al terminar, responde con una sola frase de máximo 200 caracteres que resuma lo que hiciste.`;

// ---------- Catálogo del equipo de agentes (pestaña Agentes del panel) ----------

type AgentId = 'ruido' | 'comunidad' | 'clima' | 'reportes';
const AGENTS: { id: AgentId; nombre: string; mision: string; eventos: { trigger: NoiseTrigger; label: string; job: string | null }[] }[] = [
  {
    id: 'ruido',
    nombre: 'Agente de ruido',
    mision: 'Lee la Gantt, avisa a los vecinos antes de las faenas ruidosas, reacciona a las excedencias del sensor y aprende de los días anteriores.',
    eventos: [
      { trigger: 'weekly_lookahead', label: 'Revisión semanal de avisos', job: 'weekly' },
      { trigger: 'daily_plan', label: 'Plan del día por capataz', job: 'daily' },
      { trigger: 'noise_exceedance', label: 'Excedencia del sensor (automático)', job: null },
      { trigger: 'trend_review', label: 'Analizar tendencias', job: 'trends' },
    ],
  },
  {
    id: 'comunidad',
    nombre: 'Agente de comunidad',
    mision: 'Recibe los reclamos del QR y de los enlaces, arma el expediente, pide la mitigación al capataz y propone la respuesta que aprueba el jefe de obra.',
    eventos: [
      { trigger: 'complaint', label: 'Reclamo de un vecino (automático)', job: null },
      { trigger: 'noise_decision', label: 'Envío de lo aprobado (automático)', job: null },
    ],
  },
  {
    id: 'clima',
    nombre: 'Agente de clima',
    mision: 'Cruza el pronóstico por hora con las faenas del día y ajusta el plan: humectación, pausas por UV, izajes antes del viento.',
    eventos: [{ trigger: 'climate_review', label: 'Revisar clima del día', job: 'clima' }],
  },
  {
    id: 'reportes',
    nombre: 'Agente de reportes',
    mision: 'Al cierre del día junta alertas, reclamos, avisos, tareas cumplidas e insights, y manda el reporte completo al jefe de terreno.',
    eventos: [{ trigger: 'daily_report', label: 'Reporte del día', job: 'reporte' }],
  },
];

export const agentOf = (trigger: string): AgentId => AGENTS.find((a) => a.eventos.some((e) => e.trigger === trigger))?.id ?? 'ruido';

export const agentCatalog = () =>
  AGENTS.map((a) => ({
    ...a,
    eventos: a.eventos.map((e) => ({ ...e, herramientas: NOISE_TOOLS_BY_TRIGGER[e.trigger].map((name) => ({ name, descripcion: NOISE_TOOLS[name].description })) })),
  }));

type Ev = { id: number; ts: number; type: string; detail_json: string };

/** Últimas ejecuciones con sus pasos (agrupados por el run id que escribe runAgent). */
export async function agentRuns(db: D1Database, limit = 30) {
  const ends = (await db.prepare("SELECT id, ts, type, detail_json FROM events WHERE type IN ('agent_done','agent_error','agent_skipped') ORDER BY id DESC LIMIT ?").bind(limit).all<Ev>()).results;
  if (!ends.length) return [];
  const tss = [...new Set(ends.map((e) => e.ts))];
  const tools = (await db.prepare(`SELECT id, ts, type, detail_json FROM events WHERE type = 'agent_tool' AND ts IN (${tss.map(() => '?').join(',')}) ORDER BY id`).bind(...tss).all<Ev>()).results;
  return ends.map((e) => {
    const d = JSON.parse(e.detail_json) as { run?: string; event?: { trigger?: string }; summary?: string; error?: string; reason?: string };
    const trigger = d.event?.trigger ?? '';
    // Pasos de la misma ejecución (run); las anteriores al run id se agrupan por segundo.
    const steps = tools
      .map((t) => ({ ...t, x: JSON.parse(t.detail_json) as { run?: string; tool: string; result: Record<string, unknown> } }))
      .filter((t) => (d.run ? t.x.run === d.run : t.ts === e.ts && t.id < e.id))
      .map(({ x }) => {
        return { tool: x.tool, ok: !('error' in x.result) && x.result.ok !== false, error: typeof x.result.error === 'string' ? x.result.error : null };
      });
    return { id: e.id, ts: e.ts, hora: hhmm(e.ts), trigger, agente: agentOf(trigger), estado: e.type === 'agent_done' ? 'ok' : e.type === 'agent_error' ? 'error' : 'omitido', resumen: d.summary ?? d.error ?? d.reason ?? null, pasos: steps };
  });
}
