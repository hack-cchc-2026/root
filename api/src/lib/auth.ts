// Admin login: user + password (secrets ADMIN_USER / ADMIN_PASSWORD) → signed HttpOnly session cookie.
// Scripts and the demo operator keep using Authorization: Bearer ADMIN_TOKEN. Fail closed: no secrets, no access.
import { createMiddleware } from 'hono/factory';
import { deleteCookie, getSignedCookie, setSignedCookie } from 'hono/cookie';
import type { Context } from 'hono';

export type AuthEnv = { ADMIN_TOKEN?: string; ADMIN_USER?: string; ADMIN_PASSWORD?: string };

const COOKIE = 'root_session';
export const SESSION_S = 8 * 3600;

/** Constant-time string compare (SHA-256 first so the length does not leak either). */
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const u = new Uint8Array(x);
  const v = new Uint8Array(y);
  let diff = 0;
  for (let i = 0; i < u.length; i++) diff |= u[i] ^ v[i];
  return diff === 0;
}

export function parseLogin(body: unknown): { usuario: string; password: string } | string {
  if (typeof body !== 'object' || body === null) return 'body must be a JSON object';
  const b = body as Record<string, unknown>;
  if (typeof b.usuario !== 'string' || !b.usuario || b.usuario.length > 100) return 'usuario: string 1-100';
  if (typeof b.password !== 'string' || !b.password || b.password.length > 200) return 'password: string 1-200';
  return { usuario: b.usuario, password: b.password };
}

/** Both compares always run, so a wrong user and a wrong password take the same time. */
export async function checkCredentials(env: AuthEnv, usuario: string, password: string): Promise<boolean> {
  if (!env.ADMIN_USER || !env.ADMIN_PASSWORD || !env.ADMIN_TOKEN) return false;
  const [u, p] = await Promise.all([safeEqual(usuario, env.ADMIN_USER), safeEqual(password, env.ADMIN_PASSWORD)]);
  return u && p;
}

// The cookie is signed with ADMIN_TOKEN: rotating that secret logs everyone out.
export async function startSession<E extends { Bindings: AuthEnv }>(c: Context<E>, now: number) {
  await setSignedCookie(c, COOKIE, String(now + SESSION_S), c.env.ADMIN_TOKEN!, {
    httpOnly: true,
    secure: new URL(c.req.url).protocol === 'https:',
    sameSite: 'Strict', // blocks cross-site POSTs (CSRF) without a token
    path: '/',
    maxAge: SESSION_S,
  });
}

export function endSession(c: Context) {
  deleteCookie(c, COOKIE, { path: '/' });
}

/** true if the request carries a valid, unexpired session cookie. */
export async function hasSession<E extends { Bindings: AuthEnv }>(c: Context<E>, now: number): Promise<boolean> {
  if (!c.env.ADMIN_TOKEN) return false;
  const v = await getSignedCookie(c, c.env.ADMIN_TOKEN, COOKIE);
  return typeof v === 'string' && Number(v) > now;
}

async function hasBearer<E extends { Bindings: AuthEnv }>(c: Context<E>) {
  const h = c.req.header('Authorization') ?? '';
  return !!c.env.ADMIN_TOKEN && h.startsWith('Bearer ') && (await safeEqual(h.slice(7), c.env.ADMIN_TOKEN));
}

/** Admin routes: session cookie (browser) or Bearer ADMIN_TOKEN (scripts). 503 if the secret is missing. */
export const adminAuth = (now: () => number) =>
  createMiddleware<{ Bindings: AuthEnv }>(async (c, next) => {
    if (!c.env.ADMIN_TOKEN) return c.json({ ok: false as const, error: 'ADMIN_TOKEN not configured' }, 503);
    if ((await hasBearer(c)) || (await hasSession(c, now()))) return next();
    return c.json({ ok: false as const, error: 'unauthorized' }, 401);
  });
