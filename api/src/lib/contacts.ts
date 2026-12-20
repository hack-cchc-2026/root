// Contactos de la obra editables por el jefe de obra (Bitácora y config). No van al repo ni al seed.
// Si un campo está vacío se usa la variable de entorno de antes, así producción sigue igual hasta que alguien los cargue.
import type { EmailFor, NoiseEnv, Recipient } from './noise.ts';
import { CAPATACES } from './noise.ts';

export const EMAIL_ROLES = ['jefe_obra', 'jefe_terreno', 'vecinos', 'municipio'] as const;
export const CONTACT_ROLES = [...EMAIL_ROLES, ...CAPATACES] as const;
type ContactRole = (typeof CONTACT_ROLES)[number];
type Row = { rol: string; email: string | null; whatsapp: string | null };

export type ContactsEnv = NoiseEnv & { DEMO_WHATSAPP_CAPATAZ?: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseContactPatch(body: unknown): { rol: ContactRole; email: string | null; whatsapp: string | null } | string {
  if (typeof body !== 'object' || body === null) return 'body must be a JSON object';
  const b = body as Record<string, unknown>;
  if (!CONTACT_ROLES.includes(b.rol as ContactRole)) return `rol: ${CONTACT_ROLES.join(' | ')}`;
  const rol = b.rol as ContactRole;
  const email = typeof b.email === 'string' && b.email.trim() ? b.email.trim() : null;
  if (email && (email.length > 120 || !EMAIL_RE.test(email))) return 'email: correo inválido';
  const wa = typeof b.whatsapp === 'string' ? b.whatsapp.replace(/[\s+()-]/g, '') : '';
  if (wa && !/^\d{8,15}$/.test(wa)) return 'whatsapp: número con código de país, solo dígitos (ej. 56912345678)';
  if (wa && !CAPATACES.includes(rol as never)) return 'whatsapp: solo para capataces';
  if (email && CAPATACES.includes(rol as never)) return 'email: a los capataces se les escribe por WhatsApp';
  return { rol, email, whatsapp: wa || null };
}

async function rows(db: D1Database) {
  return new Map((await db.prepare('SELECT rol, email, whatsapp FROM contacts').all<Row>()).results.map((r) => [r.rol, r]));
}

const ENV_EMAIL: Record<(typeof EMAIL_ROLES)[number], keyof NoiseEnv> = { jefe_obra: 'DEMO_EMAIL_JEFE_OBRA', jefe_terreno: 'DEMO_EMAIL_JEFE_TERRENO', vecinos: 'DEMO_EMAIL_VECINOS', municipio: 'DEMO_EMAIL_MUNICIPIO' };

/** Destinatarios efectivos: contacto del panel, o la variable de entorno si está vacío. */
export async function loadContacts(db: D1Database, env: ContactsEnv) {
  const m = await rows(db);
  const emails: EmailFor = (r: Recipient) => (m.get(r)?.email || (r in ENV_EMAIL ? env[ENV_EMAIL[r as keyof typeof ENV_EMAIL]] : undefined))?.trim() || null;
  const whatsapp = (rol: string) => (m.get(rol)?.whatsapp || env.DEMO_WHATSAPP_CAPATAZ)?.replace(/\D/g, '') || null;
  return { emails, whatsapp };
}

/** Para el panel: lo guardado y si hay respaldo en variables de entorno (sin mostrar su valor). */
export async function listContacts(db: D1Database, env: ContactsEnv) {
  const m = await rows(db);
  const people = new Map((await db.prepare('SELECT rol, nombre, cargo FROM people').all<{ rol: string; nombre: string; cargo: string }>()).results.map((p) => [p.rol, p]));
  const LABEL: Record<string, string> = { vecinos: 'Vecinos (avisos y respuestas)', municipio: 'Municipio (Medio Ambiente)' };
  return CONTACT_ROLES.map((rol) => {
    const isCap = CAPATACES.includes(rol as never);
    const p = people.get(rol);
    return {
      rol,
      nombre: LABEL[rol] ?? (p ? `${p.nombre} (${p.cargo})` : rol),
      canal: isCap ? ('whatsapp' as const) : ('email' as const),
      valor: (isCap ? m.get(rol)?.whatsapp : m.get(rol)?.email) ?? '',
      respaldo: isCap ? !!env.DEMO_WHATSAPP_CAPATAZ : !!env[ENV_EMAIL[rol as keyof typeof ENV_EMAIL]]?.trim(),
    };
  });
}

export async function saveContact(db: D1Database, c: { rol: string; email: string | null; whatsapp: string | null }, now: number) {
  await db.prepare('INSERT INTO contacts (rol, email, whatsapp, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(rol) DO UPDATE SET email = excluded.email, whatsapp = excluded.whatsapp, updated_at = excluded.updated_at').bind(c.rol, c.email, c.whatsapp, now).run();
  // Sin el valor en la bitácora: solo qué rol cambió.
  await db.prepare("INSERT INTO events (ts, actor, type, detail_json) VALUES (?, 'human', 'contact_changed', ?)").bind(now, JSON.stringify({ rol: c.rol, vacio: !c.email && !c.whatsapp })).run();
}
