// Strangers cannot fill the database through the sign-in pages for AI apps. Run in server/: npm test.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { free, settings } from './boot.mjs';

const O = 'https://wear.example', CB = 'https://app.example/callback';
const outside = process.env.TEST_DATABASE_URL, name = `gf_l_${randomBytes(6).toString('hex')}`;
let base = outside, embedded, dir, db, app;
before(async () => {
  if (!outside) {
    const { default: EmbeddedPostgres } = await import('embedded-postgres');
    dir = await mkdtemp(path.join(tmpdir(), 'gf-limits-pg-')); const port = await free();
    embedded = new EmbeddedPostgres({ databaseDir: path.join(dir, 'data'), user: 'postgres', password: 'pw', port, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog() {}, onError() {} });
    await embedded.initialise(); await embedded.start(); base = `postgres://postgres:pw@127.0.0.1:${port}/postgres`;
  }
  const c = new pg.Client({ connectionString: base }); await c.connect(); await c.query(`CREATE DATABASE ${name}`); await c.end();
  const u = new URL(base); u.pathname = `/${name}`;
  const { createServer } = await import('../src/node.mjs');
  app = await createServer({ env: settings('http://127.0.0.1:1'), connectionString: u.href, max: 5 });
  db = new pg.Client({ connectionString: u.href }); await db.connect();
});
after(async () => {
  try {
    await app?.close(); await db?.end();
    if (outside) { const c = new pg.Client({ connectionString: base }); await c.connect(); await c.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); await c.end(); }
    else await embedded?.stop();
  } finally { if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5 }); }
});
const count = async (table) => Number((await db.query(`SELECT count(*) n FROM ${table}`)).rows[0].n);
const register = (redirect_uris = [CB]) => app.fetch(new Request(`${O}/oauth/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'x', redirect_uris }) }));
const authorize = (id) => app.fetch(new Request(`${O}/oauth/v1.0/authorize?${new URLSearchParams({ response_type: 'code', client_id: id, redirect_uri: CB, code_challenge_method: 'S256', code_challenge: 'a'.repeat(43) })}`, { redirect: 'manual' }));

test('one app cannot start sign-ins without end: a plain 429, no redirect, nothing stored; another app still can', async () => {
  const [a, b] = [(await (await register()).json()).client_id, (await (await register()).json()).client_id];
  let last; for (let i = 0; i < 75; i++) last = await authorize(a); // more than two windows of a minute
  assert.equal(last.status, 429); assert.equal(last.headers.get('location'), null); assert.ok(last.headers.get('retry-after'));
  const n = await count('wb_requests'); assert.ok(n >= 30 && n <= 60, `${n} requests stored`);
  assert.equal((await authorize(b)).status, 302);
});

test('apps that nobody allowed are kept to the newest 1000; an allowed one stays, however old', async () => {
  const t = Date.now();
  await db.query("INSERT INTO wb_clients SELECT 'old' || i, NULL, 'none', 'x', '[]', $1::bigint - 100000 + i FROM generate_series(1, 1500) i", [t]);
  await db.query("INSERT INTO wb_grants (id, person, client, name, uri, resource, made, expires) VALUES ('g', 'p', 'old1', 'x', $1, $2, '', $3)", [CB, `${O}/mcp`, t + 1e9]);
  const r = await register(); assert.equal(r.status, 201); const { client_id } = await r.json();
  assert.equal(await count('wb_clients'), 1001);
  const has = async (id) => (await db.query('SELECT 1 FROM wb_clients WHERE id = $1', [id])).rowCount === 1;
  assert.ok(await has('old1')); assert.ok(await has('old1500')); assert.ok(await has(client_id)); assert.ok(!await has('old2'));
});

test('the counts of sign-ins of apps that never came back are removed', async () => {
  await db.query("INSERT INTO wb_hits (k, at) VALUES ('oauth:authorize:gone', now() - interval '2 minutes'), ('oauth:authorize:here', now()), ('mcp:p', now() - interval '2 minutes')");
  assert.equal((await register()).status, 201);
  assert.deepEqual((await db.query("SELECT k FROM wb_hits WHERE k IN ('oauth:authorize:gone', 'oauth:authorize:here', 'mcp:p') ORDER BY k")).rows.map((r) => r.k), ['mcp:p', 'oauth:authorize:here']);
});

test('redirect addresses have a total length', async () => {
  const long = (i) => `${CB}/${i}${'a'.repeat(1500)}`, r = await register([1, 2, 3].map(long));
  assert.equal(r.status, 400); assert.equal((await r.json()).error, 'invalid_redirect_uri');
});
