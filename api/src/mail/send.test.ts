import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mailer } from './send.ts';

function fakeDb() {
  const writes: unknown[][] = [];
  const db = { prepare: (sql: string) => ({ bind: (...a: unknown[]) => ({ run: async () => (writes.push([sql, ...a]), {}) }) }) };
  return { db: db as unknown as D1Database, writes };
}

test('without Gmail secrets: dry run logged, nothing sent', async () => {
  const { db, writes } = fakeDb();
  const r = await mailer({ DB: db }, () => 1)({ to: 'a@example.com', subject: 's', textBody: 'b' });
  assert.match(r.messageId, /^dry-run-/);
  assert.match(String(writes[0][0]), /mail_dry_run/);
});
