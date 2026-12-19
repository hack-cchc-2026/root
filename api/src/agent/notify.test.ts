import { test } from 'node:test';
import assert from 'node:assert/strict';
import { notifyForeman, notifySupplier, type SendMail } from './notify.ts';

const plan = JSON.stringify({ new_window_id: 5, crew_changes: [{ crew_id: 'crew-a', activity_id: 'act-losa-8' }] });

/** Minimal D1 stand-in: every SELECT returns `row`; writes are recorded. */
function fakeDb(row: Record<string, unknown> | null) {
  const writes: unknown[][] = [];
  const db = {
    prepare: (sql: string) => ({
      bind: (...args: unknown[]) => ({
        first: async () => row,
        run: async () => (writes.push([sql, ...args]), { meta: { changes: 1 } }),
      }),
    }),
  };
  return { db: db as unknown as D1Database, writes };
}

function spySend() {
  const sent: Parameters<SendMail>[0][] = [];
  const send: SendMail = async (m) => (sent.push(m), { messageId: `msg-${sent.length}` });
  return { send, sent };
}

const proposal = (status: string, extra: Record<string, unknown> = {}) => ({
  id: 7, status, order_id: 'OC-1001', plan_json: plan, to_email: 'despacho@aceros-sur.example.com', ...extra,
});

test('notificar_proveedor fails with a pending proposal and sends nothing', async () => {
  const { db, writes } = fakeDb(proposal('pending'));
  const { send, sent } = spySend();
  const r = await notifySupplier(db, send, { proposal_id: 7, message: 'x' }, 0);
  assert.equal(r.ok, false);
  assert.match((r as { error: string }).error, /pending/);
  assert.equal(sent.length, 0);
  assert.match(String(writes[0][0]), /notification_blocked/);
});

test('rejected or missing proposals are blocked too', async () => {
  for (const row of [proposal('rejected'), null]) {
    const { send, sent } = spySend();
    const r = await notifySupplier(fakeDb(row).db, send, { proposal_id: 7, message: 'x' }, 0);
    assert.equal(r.ok, false);
    assert.equal(sent.length, 0);
  }
});

test('approved proposal notifies the supplier and logs the event', async () => {
  const { db, writes } = fakeDb(proposal('approved'));
  const { send, sent } = spySend();
  const r = await notifySupplier(db, send, { proposal_id: 7, message: 'Nueva ventana 12:00' }, 0);
  assert.deepEqual(r, { ok: true, message_id: 'msg-1' });
  assert.equal(sent[0].to, 'despacho@aceros-sur.example.com');
  assert.equal(writes[0][2], 'notify_supplier');
});

test('foreman: only crews that are part of the approved plan', async () => {
  const { send, sent } = spySend();
  const ok = await notifyForeman(fakeDb(proposal('approved')).db, send, { proposal_id: 7, crew_id: 'crew-a', message: 'x' }, 0);
  assert.equal(ok.ok, true);
  const other = await notifyForeman(fakeDb(proposal('approved')).db, send, { proposal_id: 7, crew_id: 'crew-b', message: 'x' }, 0);
  assert.equal(other.ok, false);
  const pending = await notifyForeman(fakeDb(proposal('pending')).db, send, { proposal_id: 7, crew_id: 'crew-a', message: 'x' }, 0);
  assert.equal(pending.ok, false);
  assert.equal(sent.length, 1);
});

test('supplier notice needs a window change in the plan', async () => {
  const { send, sent } = spySend();
  const r = await notifySupplier(fakeDb(proposal('approved', { plan_json: '{"crew_changes":[]}' })).db, send, { proposal_id: 7, message: 'x' }, 0);
  assert.equal(r.ok, false);
  assert.equal(sent.length, 0);
});
