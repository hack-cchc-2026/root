import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { adminAuth, checkCredentials, parseLogin, safeEqual, SESSION_S, startSession, type AuthEnv } from './auth.ts';

const env: AuthEnv = { ADMIN_TOKEN: 'tok-123', ADMIN_USER: 'jefe', ADMIN_PASSWORD: 'clave-larga' };

test('safeEqual', async () => {
  assert.equal(await safeEqual('abc', 'abc'), true);
  assert.equal(await safeEqual('abc', 'abd'), false);
  assert.equal(await safeEqual('abc', 'abcd'), false);
});

test('checkCredentials fails closed and checks both fields', async () => {
  assert.equal(await checkCredentials(env, 'jefe', 'clave-larga'), true);
  assert.equal(await checkCredentials(env, 'jefe', 'otra'), false);
  assert.equal(await checkCredentials(env, 'otro', 'clave-larga'), false);
  assert.equal(await checkCredentials({ ...env, ADMIN_PASSWORD: '' }, 'jefe', ''), false);
  assert.equal(await checkCredentials({ ...env, ADMIN_TOKEN: undefined }, 'jefe', 'clave-larga'), false);
});

test('parseLogin', () => {
  assert.deepEqual(parseLogin({ usuario: 'jefe', password: 'x' }), { usuario: 'jefe', password: 'x' });
  assert.equal(typeof parseLogin({ usuario: '', password: 'x' }), 'string');
  assert.equal(typeof parseLogin(null), 'string');
});

function app(clock: { t: number }, e: AuthEnv = env) {
  const a = new Hono<{ Bindings: AuthEnv }>();
  a.post('/login', async (c) => {
    await startSession(c, clock.t);
    return c.json({ ok: true });
  });
  a.get('/secret', adminAuth(() => clock.t), (c) => c.json({ ok: true }));
  return { req: (path: string, init?: RequestInit) => a.request(`https://x${path}`, init, e) };
}

test('adminAuth: bearer, session cookie, expiry, tampering, missing secret', async () => {
  const clock = { t: 1_000_000 };
  const { req } = app(clock);
  assert.equal((await req('/secret')).status, 401);
  assert.equal((await req('/secret', { headers: { Authorization: 'Bearer tok-123' } })).status, 200);
  assert.equal((await req('/secret', { headers: { Authorization: 'Bearer nope' } })).status, 401);

  const login = await req('/login', { method: 'POST' });
  const setCookie = login.headers.get('set-cookie') ?? '';
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  const cookie = setCookie.split(';')[0];
  assert.equal((await req('/secret', { headers: { Cookie: cookie } })).status, 200);

  const [name, value] = cookie.split('=');
  const forged = `${name}=${String(clock.t + 999_999)}.${decodeURIComponent(value).split('.').slice(1).join('.')}`;
  assert.equal((await req('/secret', { headers: { Cookie: forged } })).status, 401);

  clock.t += SESSION_S + 1;
  assert.equal((await req('/secret', { headers: { Cookie: cookie } })).status, 401);

  const noSecret = app(clock, {});
  assert.equal((await noSecret.req('/secret', { headers: { Authorization: 'Bearer tok-123' } })).status, 503);
});
