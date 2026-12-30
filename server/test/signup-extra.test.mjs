// What signup.test.mjs does not cover: the mail over SMTP, the Worker without sign-up, and a few edges. Run in server/: node --test test/signup-extra.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { ADMIN, boot, free, settings } from './boot.mjs';
import { mailer } from '../src/mail.mjs';

// a mail server on this computer without TLS: it takes every mail and keeps what was said to it
async function fakeSMTP() {
  const said = [], open = new Set();
  const server = net.createServer((c) => {
    open.add(c); let data = false, buffer = ''; c.on('error', () => {}); c.write('220 fake\r\n');
    c.on('data', (d) => {
      buffer += d; let i;
      while ((i = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, i); buffer = buffer.slice(i + 2); said.push(line);
        if (data) { if (line === '.') { data = false; c.write('250 taken\r\n'); } continue; }
        const verb = line.slice(0, 4).toUpperCase(); data = verb === 'DATA';
        c.write(verb === 'EHLO' ? '250-fake\r\n250 AUTH PLAIN\r\n' : verb === 'AUTH' ? '235 ok\r\n' : verb === 'DATA' ? '354 go on\r\n' : verb === 'QUIT' ? '221 bye\r\n' : '250 ok\r\n');
      }
    });
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { said, port: server.address().port, close: () => { server.close(); for (const c of open) c.destroy(); } };
}

test('nodemailer sends the mail; the sender is MAIL_FROM, else the user of SMTP_URL', async () => {
  const smtp = await fakeSMTP();
  try {
    for (const [MAIL_FROM, from] of [[undefined, 'user@post.example'], ['Wearabouts <codes@post.example>', 'codes@post.example']]) {
      smtp.said.length = 0;
      await mailer({ SMTP_URL: `smtp://user%40post.example:pw@127.0.0.1:${smtp.port}`, MAIL_FROM })({ to: 'ann@post.example', subject: 'Your Wearabouts code', text: 'ABCD-EFGH', html: '<p>ABCD-EFGH</p>' });
      const all = smtp.said.join('\n');
      assert.ok(all.includes(`MAIL FROM:<${from}>`), all); assert.ok(all.includes('RCPT TO:<ann@post.example>'), all); assert.match(all, /^Subject: Your Wearabouts code$/m); assert.match(all, /ABCD-EFGH/);
    }
  } finally { smtp.close(); }
});

test('an SMTP_URL that cannot be used turns sign-up off, with one log line without the value', () => {
  const real = console.error, logs = []; console.error = (...x) => logs.push(x.join(' '));
  try {
    for (const SMTP_URL of ['not an address secretpw', 'https://u:secretpw@mail.example', 'smtp://u%ZZ:secretpw@mail.example', 'smtp://mail.example']) {
      logs.length = 0; assert.equal(mailer({ SMTP_URL }), undefined, SMTP_URL); assert.equal(logs.length, 1); assert.doesNotMatch(logs[0], /secretpw|mail\.example/);
    }
    logs.length = 0; assert.equal(mailer({}), undefined); assert.equal(logs.length, 0);
  } finally { console.error = real; }
});

test('the Worker has no sign-up: off, 404, and no sweep', async () => {
  const s = await boot({ vars: { SMTP_URL: 'smtp://user%40post.example:pw@127.0.0.1:1' } });
  try {
    const on = await s.call('/v1/signup'); assert.equal(on.status, 200); assert.deepEqual(on.d, { on: false });
    assert.equal((await s.call('/v1/signup', { body: { email: 'ann@post.example' } })).status, 404);
    assert.equal((await s.call('/v1/sweep')).status, 401); // as any path under /v1 that is not there
    const p = await s.person('W', 1), me = await s.call('/v1/me', { code: p.code }); assert.equal(me.status, 200); assert.ok(!('until' in me.d));
  } finally { await s.stop(); }
});

test('with Postgres: a bad SIGNUP_LIMIT is 0, a comment in an address is refused, only the error code is logged, and spending of earlier months goes', async () => {
  let base = process.env.TEST_DATABASE_URL, embedded, dir, made;
  if (!base) {
    const { default: EmbeddedPostgres } = await import('embedded-postgres');
    dir = await mkdtemp(path.join(tmpdir(), 'gf-signup2-pg-')); const port = await free();
    embedded = new EmbeddedPostgres({ databaseDir: path.join(dir, 'data'), user: 'postgres', password: 'pw', port, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: () => {} });
    await embedded.initialise(); await embedded.start(); base = `postgres://postgres:pw@127.0.0.1:${port}/postgres`;
  }
  const sql = async (url, text, values) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(text, values)).rows; } finally { await c.end(); } };
  const real = console.error; let app;
  try {
    made = `gf_x_${randomBytes(6).toString('hex')}`; await sql(base, `CREATE DATABASE ${made}`); const url = new URL(base); url.pathname = `/${made}`;
    const { createServer } = await import('../src/node.mjs'), sent = []; let fail = false;
    const MAIL = async (m) => { sent.push(m); if (fail) throw Object.assign(new Error(`no such mailbox ${m.to}`), { code: 'EENVELOPE', responseCode: 550 }); };
    app = createServer({ env: { ...settings('http://127.0.0.1:1'), SIGNUP_LIMIT: 'much', MAIL }, connectionString: url.href });
    const call = async (at, { bearer, json } = {}) => { const r = await app.fetch(new Request(`https://wear.example${at}`, { method: json ? 'POST' : 'GET', body: json && JSON.stringify(json), headers: bearer ? { authorization: `Bearer ${bearer}` } : {} })); return { status: r.status, d: await r.json() }; };
    for (const email of ['ann(1)@post.example', 'ann@post.example(x)', 'list:ann@post.example', 'ann@[127.0.0.1]', "o'ann@post.example", 'änn@post.example']) assert.equal((await call('/v1/signup', { json: { email } })).status, 400, email);
    assert.equal((await call('/v1/signup', { json: { email: 'ann@post.example' } })).status, 200);
    const list = (await call('/admin/people', { bearer: ADMIN })).d.people; assert.equal(list[0].limit, 0);
    const logs = []; console.error = (...x) => logs.push(x.join(' ')); fail = true;
    assert.equal((await call('/v1/signup', { json: { email: 'qwxz@post.example' } })).status, 502); console.error = real;
    assert.deepEqual(logs, ['mail not sent EENVELOPE 550']);
    // the shared AI is offered to a guest only when the guest may spend something; to invited people as before
    const ai = async (bearer) => (await call('/v1/me', { bearer })).d.ai, codeOf = () => /[A-Z2-9]{4}(-[A-Z2-9]{4}){3}/.exec(sent.at(-1).text)[0];
    fail = false; assert.equal((await call('/v1/signup', { json: { email: 'ben@post.example' } })).status, 200); assert.equal(await ai(codeOf()), false);
    const friend0 = (await call('/admin/people', { bearer: ADMIN, json: { name: 'F', monthly: 0 } })).d; assert.equal(await ai(friend0.code), true);
    const paying = createServer({ env: { ...settings('http://127.0.0.1:1'), SIGNUP_LIMIT: '1', MAIL }, connectionString: url.href });
    try { const r = await paying.fetch(new Request('https://wear.example/v1/signup', { method: 'POST', body: JSON.stringify({ email: 'cat@post.example' }) })); assert.equal(r.status, 200); assert.equal(await ai(codeOf()), true); } finally { await paying.close(); }
    const gone = '00000000-0000-8000-8000-000000000001', friend = '00000000-0000-4000-8000-000000000002', now = new Date().toISOString().slice(0, 7);
    for (const [who, month] of [[gone, '2000-01'], [gone, now], [friend, '2000-01']]) await sql(url.href, 'INSERT INTO wb_spent VALUES ($1, $2, 1, 1)', [who, month]);
    assert.equal((await call('/v1/sweep')).status, 200);
    assert.deepEqual((await sql(url.href, 'SELECT person, month FROM wb_spent ORDER BY 1, 2')).map((r) => `${r.person} ${r.month}`), [`${friend} 2000-01`, `${gone} ${now}`].sort());
  } finally {
    console.error = real; await app?.close();
    if (embedded) { await embedded.stop(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); } else if (made) await sql(base, `DROP DATABASE IF EXISTS ${made} WITH (FORCE)`);
  }
});
