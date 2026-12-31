// Own copies without a code: the rulings that start.test.mjs does not cover. Run in server/: node --test test/start-extra.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { ADMIN, free, settings } from './boot.mjs';

const O = 'https://wear.example', CB = 'https://app.example/callback', DAY = 864e5, IDLE = 30 * DAY;
const sha = (s) => createHash('sha256').update(s).digest('hex');
let base = process.env.TEST_DATABASE_URL, embedded, dir; const made = [];
before(async () => {
  if (base) return;
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  dir = await mkdtemp(path.join(tmpdir(), 'gf-start-x-pg-')); const port = await free();
  embedded = new EmbeddedPostgres({ databaseDir: path.join(dir, 'data'), user: 'postgres', password: 'pw', port, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: () => {} });
  await embedded.initialise(); await embedded.start(); base = `postgres://postgres:pw@127.0.0.1:${port}/postgres`;
});
after(async () => {
  if (embedded) await embedded.stop(); else for (const name of made) await sql(base, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5 });
});
async function sql(url, text, values) { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(text, values)).rows; } finally { await c.end(); } }

let ips = 0;
async function world(run, env = {}) {
  const { createServer } = await import('../src/node.mjs');
  const name = `gf_x_${randomBytes(6).toString('hex')}`; await sql(base, `CREATE DATABASE ${name}`); made.push(name);
  const u = new URL(base); u.pathname = `/${name}`; const T0 = Date.now(), apps = [];
  const open = async (more = {}) => {
    const app = await createServer({ env: { ...settings('http://127.0.0.1:1'), NOW: () => T0, SHOP_GET: async () => new Response('<title>Coat</title>', { headers: { 'content-type': 'text/html' } }), ...env, ...more }, connectionString: u.href }); apps.push(app);
    return async (at, { method, bearer, json, form, raw, ip = `10.9.0.${++ips % 250}` } = {}) => {
      const body = json !== undefined ? JSON.stringify(json) : form ? new URLSearchParams(form).toString() : raw;
      const r = await app.fetch(new Request(O + at, { method: method ?? (body !== undefined ? 'POST' : 'GET'), body, redirect: 'manual', headers: { 'x-real-ip': ip, 'content-type': form ? 'application/x-www-form-urlencoded' : 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) } }));
      const text = await r.text(); let d = null; try { d = JSON.parse(text); } catch { /* not JSON */ }
      return { status: r.status, head: r.headers, text, d };
    };
  };
  const call = await open();
  const space = async () => { const r = await call('/v1/start', { method: 'POST' }); assert.equal(r.status, 200, r.text); return { code: r.d.code, id: (await sql(u.href, 'SELECT id FROM wb_people WHERE code = $1', [sha(r.d.code)]))[0].id }; };
  const end = async (who, ms) => sql(u.href, 'UPDATE wb_people SET expires = $2 WHERE id = $1', [who.id, ms]);
  const endOf = async (who) => Number((await sql(u.href, 'SELECT expires FROM wb_people WHERE id = $1', [who.id]))[0].expires);
  try { await run({ call, open, space, end, endOf, url: u.href, T0 }); } finally { await Promise.all(apps.map((a) => a.close())); }
}
// an AI app asks, and the person with this code allows it
async function allow(call, who) {
  const client = (await call('/oauth/register', { json: { client_name: 'Test app', redirect_uris: [CB] } })).d.client_id, verifier = randomBytes(32).toString('base64url');
  const q = new URLSearchParams({ response_type: 'code', client_id: client, redirect_uri: CB, code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url') });
  const id = new URL((await call(`/oauth/v1.0/authorize?${q}`)).head.get('location')).searchParams.get('connect');
  const yes = await call(`/v1/oauth/request/${id}`, { bearer: who.code, json: { allow: true } }); assert.equal(yes.status, 200, yes.text);
  return { grant_type: 'authorization_code', client_id: client, code: new URL(yes.d.redirect).searchParams.get('code'), redirect_uri: CB, code_verifier: verifier };
}

test('START_LIMIT: empty or Infinity is the default, a fraction is rounded down', () => world(async ({ open }) => {
  for (const [START_LIMIT, on] of [['', true], ['Infinity', true], ['0.9', false], ['1.9', true]]) assert.equal((await (await open({ START_LIMIT }))('/v1/start')).d.on, on, START_LIMIT);
  const one = await open({ START_LIMIT: '1.9' }); assert.equal((await one('/v1/start', { method: 'POST' })).status, 200); assert.equal((await one('/v1/start', { method: 'POST' })).status, 429);
}));

test('MAX_DB_MB: not a number above 0 is 400; a full database still says on', () => world(async ({ open }) => {
  for (const MAX_DB_MB of ['0', '-1', 'much', '']) assert.equal((await (await open({ MAX_DB_MB }))('/v1/start', { method: 'POST' })).status, 200, MAX_DB_MB);
  const tight = await open({ MAX_DB_MB: '1' }); assert.equal((await tight('/v1/start')).d.on, true); assert.equal((await tight('/v1/start', { method: 'POST' })).status, 503);
}));

test('a large body is refused and stores nothing', () => world(async ({ call, url }) => {
  assert.equal((await call('/v1/start', { raw: 'x'.repeat(1001) })).status, 413); await call('/health');
  assert.equal((await sql(url, "SELECT count(*)::int AS n FROM wb_people"))[0].n, 0); assert.equal((await sql(url, "SELECT count(*)::int AS n FROM wb_hits"))[0].n, 0);
  assert.equal((await call('/v1/start', { raw: 'x'.repeat(1000) })).status, 200);
}));

test('START_PER_IP: new copies of one IP in 24 hours; empty or not a number is 5', () => world(async ({ open }) => {
  for (const [START_PER_IP, n] of [['2', 2], ['', 5], ['x', 5]]) { const some = await open({ START_PER_IP }), ip = `10.8.${START_PER_IP.length}.${START_PER_IP === 'x' ? 9 : n}`, got = []; for (let i = 0; i <= n; i++) got.push((await some('/v1/start', { method: 'POST', ip })).status); assert.deepEqual(got, [...Array(n).fill(200), 429], `“${START_PER_IP}”`); }
}));
test('the exchange of a code moves the end; a use refused with 429 does not', () => world(async ({ call, space, end, endOf, T0 }) => {
  const g = await space(), form = await allow(call, g), near = T0 + 5 * DAY; await end(g, near);
  assert.equal((await call('/oauth/token', { form })).status, 200); assert.equal(await endOf(g), T0 + IDLE);
  const key = (await call('/v1/connector', { bearer: g.code, json: {} })).d.key, list = { jsonrpc: '2.0', id: 1, method: 'tools/list' }, shop = { url: 'https://www.shop-of-a-test.com/products/coat' };
  for (let i = 0; i < 40; i++) await call('/v1/shop', { bearer: g.code, json: shop });
  for (let i = 0; i < 60; i++) await call('/mcp', { bearer: key, json: list });
  await end(g, near);
  assert.equal((await call('/v1/shop', { bearer: g.code, json: shop })).status, 429); assert.equal((await call('/mcp', { bearer: key, json: list })).status, 429); assert.equal(await endOf(g), near);
}));

test('/v1/ask works while start is off; a yes to an unknown question is 401', () => world(async ({ call, open }) => {
  const off = await open({ START_LIMIT: '0', ADMIN_TOKEN: '' }), client = (await call('/oauth/register', { json: { client_name: 'A', redirect_uris: [CB] } })).d.client_id;
  const q = new URLSearchParams({ response_type: 'code', client_id: client, redirect_uri: CB, code_challenge_method: 'S256', code_challenge: 'A'.repeat(43) }), id = new URL((await call(`/oauth/v1.0/authorize?${q}`)).head.get('location')).searchParams.get('connect');
  assert.equal((await off(`/v1/ask/${id}`)).status, 200); assert.equal((await off(`/v1/ask/${id}`, { json: { allow: false } })).status, 200);
  assert.equal((await call(`/v1/ask/${randomBytes(32).toString('base64url')}`, { json: { allow: true } })).status, 401);
}));

test('a full database: a picture of an own copy only replaces one that is not shorter', () => world(async ({ call, open, space }) => {
  const g = await space(), tight = await open({ MAX_DB_MB: '0.001' });
  const pic = (s, id, n) => s(`/v1/pics/${id}`, { method: 'PUT', bearer: g.code, json: { sum: '0123456789abcdef', pic: { url: `data:image/png;base64,${'A'.repeat(n)}`, w: 1, h: 1 } } });
  assert.equal((await pic(call, 'p1', 100)).status, 200);
  assert.equal((await pic(tight, 'p1', 100)).status, 200); assert.equal((await pic(tight, 'p1', 96)).status, 200); assert.equal((await pic(tight, 'p1', 100)).status, 413); assert.equal((await pic(tight, 'p2', 4)).status, 413);
}));

test('what a deleted guest spent stays for its month', () => world(async ({ call, space, url }) => {
  const g = await space(); await sql(url, 'INSERT INTO wb_spent VALUES ($1, $2, 5, 1)', [g.id, new Date().toISOString().slice(0, 7)]);
  assert.equal((await call('/v1/me', { method: 'DELETE', bearer: g.code })).status, 200); await call('/v1/sweep');
  assert.equal((await sql(url, 'SELECT count(*)::int AS n FROM wb_spent WHERE person = $1', [g.id]))[0].n, 1);
  assert.equal((await call('/admin/people', { bearer: ADMIN })).d.people.length, 0);
}));

test('a guest without an allowance never reaches the AI of the owner, also when its price is 0', () => world(async ({ call, space }) => {
  const g = await space(), friend = (await call('/admin/people', { bearer: ADMIN, json: { name: 'Ann', monthly: 1 } })).d;
  for (const p of ['/v1/ai', '/v1/search', '/v1/tryon']) { const r = await call(p, { bearer: g.code, json: { text: 'Hello' } }); assert.equal(r.status, 402, `${p} ${r.text}`); }
  assert.notEqual((await call('/v1/ai', { bearer: friend.code, json: { text: 'Hello' } })).status, 402); // the invented AI is not there, but it was asked
}, { PRICE_IN: '0', PRICE_OUT: '0', SEARCH_PRICE: '0', IMAGE_PRICE: '0' }));

test('far above MAX_DB_MB a guest adds nothing, and what is there still works; an invited person goes on', () => world(async ({ call, open, space, url }) => {
  const g = await space(), friend = (await call('/admin/people', { bearer: ADMIN, json: { name: 'Ann', monthly: 1 } })).d, tight = await open({ MAX_DB_MB: '0.001' });
  const put = (who, rev, n) => tight('/v1/closet', { method: 'PUT', bearer: who.code, json: { rev, profile: { v: 3, units: 'cm', me: { name: 'x'.repeat(n), pieces: [] } }, pics: [] } });
  const key = async (who) => (await call('/v1/connector', { bearer: who.code, json: {} })).d.key, keys = [await key(g), await key(friend)];
  const add = (k) => tight('/mcp', { bearer: k, json: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'add_clothes', arguments: { items: [{ name: 'Coat', kind: 'layer', colour: '#112233' }] } } } });
  assert.equal((await put(g, 0, 100)).status, 200, 'a little above, sync goes on'); assert.ok(!(await add(keys[0])).d.result.isError);
  await sql(url, "CREATE TABLE filler AS SELECT repeat(md5(i::text), 200) AS x FROM generate_series(1, 9000) i"); await sql(url, 'ALTER TABLE filler ALTER x SET STORAGE EXTERNAL'); await sql(url, "INSERT INTO filler SELECT repeat(md5(i::text), 200) FROM generate_series(1, 9000) i");
  assert.equal((await put(g, 1, 101)).status, 413); assert.equal((await put(g, 1, 90)).status, 200); assert.equal((await tight('/v1/closet', { bearer: g.code })).status, 200); assert.equal((await add(keys[0])).d.result.isError, true);
  assert.equal((await put(friend, 0, 500)).status, 200); assert.ok(!(await add(keys[1])).d.result.isError);
}));

test('the inbox of a guest holds at most 1,000,000 characters', () => world(async ({ call, space }) => {
  const g = await space(), key = (await call('/v1/connector', { bearer: g.code, json: {} })).d.key, seen = [];
  const item = { name: 'Coat', kind: 'layer', colour: '#112233', url: 'https://www.shop-of-a-test.com/products/coat', junk: 'x'.repeat(150000) };
  for (let i = 0; i < 8; i++) seen.push((await call('/mcp', { bearer: key, json: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'pick_for_me', arguments: { items: [item] } } } })).d.result.isError === true);
  assert.deepEqual(seen, [false, false, false, false, false, false, true, true]);
}));

test('an own copy keeps at most 20 apps and 200 tokens for one; an invited person is not limited', () => world(async ({ call, space, url }) => {
  const g = await space(), friend = (await call('/admin/people', { bearer: ADMIN, json: { name: 'Ann', monthly: 1 } })).d, last = {};
  const connect = async (who) => { const form = await allow(call, who), r = await call('/oauth/token', { form }); assert.equal(r.status, 200, r.text); return { ...r.d, client: form.client_id }; };
  const first = await connect(g); await sql(url, "UPDATE wb_grants SET made = '2000-01-01T00:00:00.000Z' WHERE person = $1", [g.id]); for (let i = 0; i < 24; i++) last.g = await connect(g); for (let i = 0; i < 25; i++) last.f = await connect(friend);
  const n = async (table, who) => (await sql(url, `SELECT count(*)::int AS n FROM ${table} WHERE person = $1`, [who.id]))[0].n, list = { jsonrpc: '2.0', id: 1, method: 'tools/list' };
  assert.equal(await n('wb_grants', g), 20); assert.equal(await n('wb_tokens', g), 40); assert.equal(await n('wb_codes', g), 20); assert.equal(await n('wb_grants', friend), 25);
  assert.equal((await call('/mcp', { bearer: last.g.access_token, json: list })).status, 200); assert.equal((await call('/mcp', { bearer: first.access_token, json: list })).status, 401);
  await sql(url, "INSERT INTO wb_tokens (hash, kind, gid, person, expires) SELECT 'h' || i, 'r', gid, person, expires - i FROM wb_tokens, generate_series(1, 300) i WHERE hash = $1", [sha(last.g.refresh_token)]);
  const r = await call('/oauth/token', { form: { grant_type: 'refresh_token', refresh_token: last.g.refresh_token, client_id: last.g.client } }); assert.equal(r.status, 200, r.text);
  assert.equal(await n('wb_tokens', g), 38 + 200); assert.equal((await call('/mcp', { bearer: r.d.access_token, json: list })).status, 200);
}));

test('a visitor with no account reads shop pages only from the page itself, within the limits', () => world(async ({ open, url }) => {
  let asked = 0; const more = { SHOP_VISITS: '45', SHOP_GET: async () => { asked++; return new Response('<title>Coat</title>', { headers: { 'content-type': 'text/html' } }); } };
  const { createServer } = await import('../src/node.mjs'), app = await createServer({ env: { ...settings('http://127.0.0.1:1'), ORIGIN: 'https://pages.example', ...more }, connectionString: url });
  const read = (ip, headers = { origin: O }) => app.fetch(new Request(`${O}/v1/shop`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': ip, ...headers }, body: JSON.stringify({ url: 'https://www.shop-of-a-test.com/products/coat' }) })).then((r) => r.status);
  try {
    assert.equal(await read('10.1.1.1', {}), 401, 'no origin'); assert.equal(await read('10.1.1.1', { origin: 'https://pages.example' }), 401, 'another page'); assert.equal(await read('10.1.1.1', { origin: 'https://evil.example' }), 403); assert.equal(await read('10.1.1.1', { origin: O, authorization: 'Bearer wrong' }), 401); assert.equal(asked, 0);
    const one = await Promise.all(Array.from({ length: 43 }, () => read('10.1.1.1'))); assert.equal(one.filter((x) => x === 200).length, 40); assert.equal(one.filter((x) => x === 429).length, 3);
    const two = await Promise.all(Array.from({ length: 8 }, () => read('10.1.1.2'))); assert.equal(two.filter((x) => x === 200).length, 5, 'the limit for all'); assert.equal(asked, 45);
    assert.equal((await sql(url, "SELECT count(*)::int AS n FROM wb_hits WHERE k LIKE '%10.1.1%'"))[0].n, 0, 'no IP is kept');
  } finally { await app.close(); }
  const off = await createServer({ env: { ...settings('http://127.0.0.1:1'), SHOP_VISITS: '0' }, connectionString: url });
  try { assert.equal((await off.fetch(new Request(`${O}/v1/shop`, { method: 'POST', headers: { origin: O, 'content-type': 'application/json' }, body: '{}' }))).status, 401); } finally { await off.close(); }
}));

test('a visitor: the day limits of one IP and of all say so, a flood of one IP does not wait for the others, old counts go, pictures are smaller', () => world(async ({ url }) => {
  const { createServer } = await import('../src/node.mjs'); let now = Date.now(), size = 10;
  const env = { ...settings('http://127.0.0.1:1'), NOW: () => now, SHOP_GET: async () => new Response(new Uint8Array(size), { headers: { 'content-type': 'image/png' } }) }, apps = [createServer({ env, connectionString: url }), createServer({ env, connectionString: url }), createServer({ env: { ...env, SHOP_VISITS: '1' }, connectionString: url })];
  const read = async (app, ip, bearer) => { const r = await app.fetch(new Request(`${O}/v1/shop`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': ip, origin: O, ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) }, body: JSON.stringify({ url: 'https://www.shop-of-a-test.com/a.png', image: true }) })), d = await r.json(); return r.status === 200 ? 'ok' : `${r.status} ${d.error.code}`; };
  const db = new pg.Client({ connectionString: url }); await db.connect();
  try {
    const sixty = await Promise.all(Array.from({ length: 60 }, (_, i) => read(apps[i % 2], '10.2.0.1'))); assert.equal(sixty.filter((x) => x === 'ok').length, 40, 'over two servers'); assert.equal(sixty.filter((x) => x === '429 rate_limited').length, 20);
    await db.query('BEGIN'); await db.query("SELECT pg_advisory_xact_lock(hashtextextended('wb:visit', 0))"); assert.equal(await Promise.race([read(apps[0], '10.2.0.1'), new Promise((ok) => setTimeout(ok, 3000, 'waited'))]), '429 rate_limited'); await db.query('ROLLBACK');
    await db.query("INSERT INTO wb_hits (k, at) SELECT k, 'epoch'::timestamptz + $1::bigint * interval '1 millisecond' FROM (SELECT k FROM wb_hits WHERE k LIKE 'visit:ip:%' LIMIT 1) x, generate_series(1, 359)", [now - 36e5]);
    now += 61000; assert.equal(await read(apps[0], '10.2.0.1'), 'ok', 'number 400'); assert.equal(await read(apps[1], '10.2.0.1'), '429 limit', 'number 401'); assert.equal(await read(apps[0], '10.2.0.2'), 'ok', 'another IP goes on'); assert.equal(await read(apps[2], '10.2.0.3'), '429 limit', 'the limit for all');
    size = 3e6; assert.equal(await read(apps[0], '10.2.0.4'), '422 failed'); const code = (await (await apps[0].fetch(new Request(`${O}/v1/start`, { method: 'POST', headers: { 'x-real-ip': '10.2.0.5' } }))).json()).code; assert.equal(await read(apps[0], '10.2.0.5', code), 'ok', 'a person with an own copy');
    now += DAY + 1000; await apps[0].fetch(new Request(`${O}/v1/sweep`)); assert.equal((await db.query("SELECT count(*)::int AS n FROM wb_hits WHERE k LIKE 'visit:%'")).rows[0].n, 0, 'the sweep');
  } finally { await db.end(); await Promise.all(apps.map((a) => a.close())); }
}));
