import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mailer, panelLink } from './send.ts';
import { esc, renderMail } from './template.ts';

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

test('mail HTML escapes text from Claude and the DB', () => {
  assert.equal(esc(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  const html = renderMail({ title: 'OC <1>', paragraphs: ['<script>alert(1)</script>'], cta: { label: 'Ver', href: 'https://x.example/a?b="c"' } });
  assert.ok(!html.includes('<script>'));
  assert.ok(html.includes('OC &lt;1&gt;'));
  assert.ok(html.includes('href="https://x.example/a?b=&quot;c&quot;"'));
});

test('panel links in mails use APP_URL, or drop the button without it', () => {
  const cta = { label: 'Ver', href: '/alertas' };
  assert.deepEqual(panelLink(cta, 'https://obra.example/'), { label: 'Ver', href: 'https://obra.example/alertas' });
  assert.equal(panelLink(cta, undefined), undefined);
  assert.deepEqual(panelLink({ label: 'Ver', href: 'https://x.example/v/1' }, undefined), { label: 'Ver', href: 'https://x.example/v/1' });
});
