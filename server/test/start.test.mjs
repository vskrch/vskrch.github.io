// An own space: connect your own AI without a code, an email or an account; it ends 30 days after its last use. Run in server/: node --test test/start.test.mjs
// Everything goes through createServer(...).fetch with a real Postgres (TEST_DATABASE_URL or a temporary one), and the rows are read afterwards.
// env.NOW is a clock that stands still until a test moves it, so the 30 days are tested to the millisecond. env.MAIL is a mailbox, for guests by email.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { ADMIN, boot, free, settings } from './boot.mjs';

const O = 'https://wear.example', CB = 'https://app.example/callback', PAGES = 'https://vskrch.github.io';
const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN, DAY = 86400000, IDLE = 2592000000; // 30 days
const CODE = /\b[A-Z0-9]{4}(?:-[A-Z0-9]{4}){3}\b/, YES = { ok: true, hours: 24 };
const sha = (s) => createHash('sha256').update(s).digest('hex');
const times = (n, f) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
const tally = (list) => list.reduce((t, r) => ({ ...t, [r.status]: (t[r.status] ?? 0) + 1 }), {});

// ---------- the database ----------

const outside = process.env.TEST_DATABASE_URL;
let base = outside, embedded, dir; const made = [];
before(async () => {
  if (outside) return;
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  dir = await mkdtemp(path.join(tmpdir(), 'gf-start-pg-')); const port = await free(); let log = '';
  embedded = new EmbeddedPostgres({ databaseDir: path.join(dir, 'data'), user: 'postgres', password: 'pw', port, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'max_connections=300'], onLog: (m) => { log += m; }, onError: (m) => { log += m; } });
  try { await embedded.initialise(); await embedded.start(); } catch (e) { throw new Error(`Postgres did not start: ${e?.message ?? e}\n${log}`); }
  base = `postgres://postgres:pw@127.0.0.1:${port}/postgres`;
});
after(async () => {
  try {
    if (outside) for (const name of made) await sql(base, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    else await embedded?.stop();
  } finally { if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5 }); }
});
async function sql(url, text, values) { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(text, values)).rows; } finally { await c.end(); } }
async function database() {
  const name = `gf_o_${randomBytes(6).toString('hex')}`; await sql(base, `CREATE DATABASE ${name}`); made.push(name);
  const u = new URL(base); u.pathname = `/${name}`; return u.href;
}
// every row of every table, as text: { table: [row, ...] }
async function dump(url) {
  const tables = await sql(url, "SELECT table_schema AS s, table_name AS t FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema') AND table_type = 'BASE TABLE' ORDER BY 1, 2"), out = {};
  for (const { s, t } of tables) out[t] = (await sql(url, `SELECT x::text AS x FROM "${s}"."${t}" x`)).map((r) => r.x).sort();
  return out;
}
// what a person has: the tables that the brief names, and the column with the person
const HAS = { wb_people: 'id', wb_connectors: 'person', wb_grants: 'person', wb_tokens: 'person', wb_codes: 'person', wb_doc: 'person', wb_pics: 'person', wb_inbox: 'person' };
async function rowsOf(url, id) { const out = {}; for (const [t, k] of Object.entries(HAS)) out[t] = (await sql(url, `SELECT x::text AS x FROM ${t} x WHERE ${k} = $1`, [id])).map((r) => r.x).sort(); return out; }
const NOTHING = Object.fromEntries(Object.keys(HAS).map((t) => [t, []]));
const people = async (c) => (await sql(c.url, 'SELECT count(*)::int AS n FROM wb_people'))[0].n;

// ---------- servers and requests ----------

function talk(app) {
  const call = async (at, { method, bearer, json, form, raw, headers = {} } = {}) => {
    const body = json !== undefined ? JSON.stringify(json) : form ? new URLSearchParams(form).toString() : raw;
    const r = await app.fetch(new Request(at.startsWith('http') ? at : O + at, { method: method ?? (body !== undefined ? 'POST' : 'GET'), body, redirect: 'manual', duplex: 'half',
      headers: { ...(json !== undefined || raw !== undefined ? { 'content-type': 'application/json' } : {}), ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...headers } }));
    const text = await r.text(); let d = null; try { d = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, head: r.headers, text, d };
  };
  return { call, app };
}
// servers on one database with one clock and one mailbox, as several Vercel instances. c.mail.fail: the mail service refuses
async function cluster({ n = 1, url, env = {}, ai = 'http://127.0.0.1:1' } = {}) {
  const { createServer } = await import('../src/node.mjs');
  const T0 = Date.now(), clock = { t: T0 }, sent = [], mail = { fail: null }, at = url ?? await database(), all = [];
  const MAIL = async (m) => { sent.push(m); if (mail.fail) throw mail.fail(m); };
  const open = async (more = {}) => { const s = talk(await createServer({ env: { ...settings(ai), NOW: () => clock.t, MAIL, ...env, ...more }, connectionString: at, max: 5 })); all.push(s); return s; };
  for (let i = 0; i < n; i++) await open();
  return { all: [...all], open, url: at, sent, mail, T0, at: (ms) => { clock.t = T0 + ms; }, now: () => clock.t, stop: () => Promise.all(all.map((s) => s.app.close())) };
}
async function world(run, o) { const c = await cluster(o); try { await run(c.all[0], c); } finally { await c.stop(); } }

// each request has its own address of the internet, unless the test gives one: headers replaces it
let ips = 0, names = 0;
const newIp = () => { const n = ++ips; return `10.${(n >> 16) & 255}.${(n >> 8) & 255}.${n & 255}`; };
const newMail = (tag = 'reader') => `${tag}.${++names}@post.example`;
const signup = (s, email, { headers = { 'x-real-ip': newIp() }, json = { email } } = {}) => s.call('/v1/signup', { json, headers });
const fault = (r, status, code) => { assert.equal(r.status, status, r.text); if (code) assert.equal(r.d?.error?.code, code, r.text); };
const accepted = (r) => { assert.equal(r.status, 200, r.text); assert.deepEqual(r.d, YES); };
const codeIn = (m) => { const x = CODE.exec(m?.text ?? '')?.[0]; assert.ok(x, `no code XXXX-XXXX-XXXX-XXXX in the text of the mail: ${m?.text}`); return x; };
const mailsTo = (c, email) => c.sent.filter((m) => String(m.to).toLowerCase() === email.toLowerCase());
async function guest(s, c, email = newMail()) {
  accepted(await signup(s, email)); const code = codeIn(mailsTo(c, email).at(-1)), id = (await sql(c.url, 'SELECT id FROM wb_people WHERE code = $1', [sha(code)]))[0]?.id;
  assert.ok(id, 'the person of the code is in wb_people, with the sha-256 of the code'); return { email, code, id };
}
async function invited(s, name = `Friend ${++names}`) { const r = await s.call('/admin/people', { bearer: ADMIN, json: { name, monthly: 1 } }); assert.equal(r.status, 200, r.text); return r.d; }
const me = (s, who) => s.call('/v1/me', { bearer: who.code });
const listed = async (s) => { const r = await s.call('/admin/people', { bearer: ADMIN }); assert.equal(r.status, 200, r.text); return r.d.people; };
const sweep = async (s) => { const r = await s.call('/v1/sweep'); assert.equal(r.status, 200, r.text); assert.deepEqual(r.d, { ok: true }); };

// ---------- the ways into a closet: the code, a connector key, an AI app that signed in ----------

const PIC = { sum: '0123456789abcdef', pic: { url: 'data:image/png;base64,AAAA', w: 1, h: 1 } };
const profile = (tag) => ({ v: 3, units: 'cm', me: { tag, pieces: [] } });
const mcpBody = (method, params = {}) => ({ jsonrpc: '2.0', id: 1, method, params });
const COAT = mcpBody('tools/call', { name: 'add_clothes', arguments: { items: [{ name: 'Coat', kind: 'layer', colour: '#777777' }] } });
const mcp = async (s, bearer) => (await s.call('/mcp', { bearer, json: mcpBody('tools/list') })).status;
async function connectorKey(s, who) { const r = await s.call('/v1/connector', { bearer: who.code, json: {} }); assert.equal(r.status, 200, r.text); return r.d.key; }
async function register(s) { const r = await s.call('/oauth/register', { json: { client_name: 'Test app', redirect_uris: [CB], token_endpoint_auth_method: 'none' } }); assert.equal(r.status, 201, r.text); return r.d.client_id; }
async function begin(s, client, state) {
  const verifier = randomBytes(32).toString('base64url'), q = { response_type: 'code', client_id: client, redirect_uri: CB, code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url'), ...(state === undefined ? {} : { state }) };
  const r = await s.call(`/oauth/v1.0/authorize?${new URLSearchParams(q)}`); assert.equal(r.status, 302, r.text);
  return { client, verifier, id: new URL(r.head.get('location')).searchParams.get('connect') };
}
async function approve(s, who, client) {
  const req = await begin(s, client), r = await s.call(`/v1/oauth/request/${req.id}`, { bearer: who.code, json: { allow: true } }); assert.equal(r.status, 200, r.text);
  const code = new URL(r.d.redirect).searchParams.get('code'); assert.ok(code, r.text); return { ...req, code };
}
const exchange = (s, a) => s.call('/oauth/token', { form: { grant_type: 'authorization_code', client_id: a.client, code: a.code, redirect_uri: CB, code_verifier: a.verifier } });
const refresh = (s, t) => s.call('/oauth/token', { form: { grant_type: 'refresh_token', client_id: t.client, refresh_token: t.refresh } });
const tokens = (r, client) => { assert.equal(r.status, 200, r.text); return { client, access: r.d.access_token, refresh: r.d.refresh_token }; };
const connect = async (s, who, client) => tokens(await exchange(s, await approve(s, who, client)), client);
const invalid = (r) => { assert.equal(r.status, 400, r.text); assert.equal(r.d?.error, 'invalid_grant', r.text); assert.equal(r.d.access_token, undefined); };
async function put(s, who, tag) { const r = await s.call('/v1/closet', { method: 'PUT', bearer: who.code, json: { rev: 0, profile: profile(tag), pics: ['p1'] } }); assert.equal(r.status, 200, r.text); }
// a row in every table of HAS
async function fill(s, who, client) {
  await put(s, who, `closet of ${who.id}`); assert.equal((await s.call('/v1/pics/p1', { method: 'PUT', bearer: who.code, json: PIC })).status, 200);
  const key = await connectorKey(s, who), left = await s.call('/mcp', { bearer: key, json: COAT }); assert.equal(left.d?.result?.isError, false, left.text);
  const app = await connect(s, who, client); await approve(s, who, client);
  return { key, app };
}
const full = (rows, who) => { for (const [t, r] of Object.entries(rows)) assert.ok(r.length, `${who} has nothing in ${t}: the test proves nothing`); };
// a body that arrives after the server has checked who asks: act() runs in between
const lateBody = (json, act) => { let ran = false; return { ran: () => ran, raw: new ReadableStream({ async pull(k) { ran = true; await act(); k.enqueue(new TextEncoder().encode(JSON.stringify(json))); k.close(); } }, { highWaterMark: 0 }) }; };

// ---------- own spaces ----------

const from = (ip) => ({ 'x-real-ip': ip });
const start = (s, { headers = from(newIp()), json, raw = json === undefined ? '{}' : undefined } = {}) => s.call('/v1/start', { method: 'POST', json, raw, headers });
const started = (r) => { assert.equal(r.status, 200, r.text); assert.deepEqual(Object.keys(r.d), ['code'], r.text); assert.match(r.d.code, /^[\w-]{32}$/); return r.d.code; };
async function space(s, c, o) {
  const code = started(await start(s, o)), id = (await sql(c.url, 'SELECT id FROM wb_people WHERE code = $1', [sha(code)]))[0]?.id;
  assert.ok(id, 'the person of the code is in wb_people, with the sha-256 of the code'); return { code, id };
}
const row = async (c, who) => { const r = (await sql(c.url, 'SELECT expires, idle FROM wb_people WHERE id = $1', [who.id]))[0]; return r && { expires: r.expires && Number(r.expires), idle: r.idle && Number(r.idle) }; };
const setEnd = (c, who, ms) => sql(c.url, 'UPDATE wb_people SET expires = $2 WHERE id = $1', [who.id, ms]);
// the question of the Allow page, without an account
const ask = (s, id, o = {}) => s.call(`/v1/ask/${id}`, { headers: from(newIp()), ...o });
const asked = (s, who, id, json) => s.call(`/v1/oauth/request/${id}`, { bearer: who?.code, json });

// what counts as a use, with the answer at any time before the end, and at the end
const USES = {
  'its code': { use: (s, g) => me(s, g), end: 401 },
  'the connector key': { use: (s, g) => s.call('/mcp', { bearer: g.key, json: mcpBody('tools/list') }), end: 401 },
  'the connector key in the address': { use: (s, g) => s.call(`/mcp/${g.key}`, { json: mcpBody('tools/list') }), end: 401 },
  'an access token of an AI app': { use: (s, g) => s.call('/mcp', { bearer: g.app.access, json: mcpBody('tools/list') }), end: 401 },
  'a refresh token of an AI app': { use: (s, g) => refresh(s, g.app), end: 400 },
};
async function ways(s, who, client) { who.key = await connectorKey(s, who); who.app = await connect(s, who, client); return who; }

describe('An own space', { concurrency: 6 }, () => {
  // ---------- the usual way ----------

  test('from the address in an AI app to a tool call: no invited person, no email, no code that a person gets from someone', () => world(async (s, c) => {
    const [, b] = c.all, on = await s.call('/v1/start'); assert.equal(on.status, 200, on.text); assert.deepEqual(on.d, { on: true, days: 30 });
    const client = await register(s), req = await begin(s, client);
    const q = await ask(b, req.id); assert.equal(q.status, 200, q.text); assert.deepEqual(q.d, { client: 'Test app', host: 'app.example', known: '' });
    assert.equal(await people(c), 0, 'the question makes no person');
    const mine = await space(s, c); assert.equal(await people(c), 1); assert.equal(c.sent.length, 0);
    const [r] = await sql(c.url, 'SELECT * FROM wb_people'); assert.match(r.id, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    assert.equal(r.name, 'Guest'); assert.equal(Number(r.monthly), 0); assert.equal(Number(r.expires), c.T0 + IDLE); assert.equal(Number(r.idle), IDLE);
    await put(b, mine, 'mine');
    const yes = await asked(b, mine, req.id, { allow: true }); assert.equal(yes.status, 200, yes.text);
    const app = tokens(await exchange(s, { ...req, code: new URL(yes.d.redirect).searchParams.get('code') }), client);
    const coat = await b.call('/mcp', { bearer: app.access, json: COAT }); assert.equal(coat.status, 200, coat.text); assert.equal(coat.d.result.isError, false, coat.text);
    assert.equal((await s.call('/v1/inbox', { bearer: mine.code })).d.items.length, 1); assert.equal((await s.call('/v1/closet', { bearer: mine.code })).d.profile.me.tag, 'mine');
    fault(await s.call('/admin/people', { bearer: mine.code }), 401); assert.equal(await mcp(s, mine.code), 401, 'the code is not a connector key');
  }, { n: 2 }));

  test('whatever small thing is sent, it is ignored; every start is another space', () => world(async (s, c) => {
    const codes = []; for (const raw of [undefined, '', '{}', '[]', 'null', '7', '{', 'plain text', '\u0000\u0001', '{"code":"chosen","id":"chosen","name":"Zed","monthly":5,"days":9999,"idle":1,"own":false}']) codes.push(started(await s.call('/v1/start', { method: 'POST', raw, headers: from(newIp()) })));
    assert.equal(new Set(codes).size, codes.length);
    const rows = await sql(c.url, 'SELECT id, code, name, monthly, expires, idle FROM wb_people'); assert.deepEqual(rows.map((r) => r.code).sort(), codes.map(sha).sort()); assert.equal(new Set(rows.map((r) => r.id)).size, codes.length);
    for (const r of rows) assert.deepEqual([r.name, Number(r.monthly), Number(r.expires), Number(r.idle)], ['Guest', 0, c.T0 + IDLE, IDLE]);
    await put(s, { code: codes[0] }, 'first'); assert.equal((await s.call('/v1/closet', { bearer: codes[1] })).d.profile, null, 'one space does not see the closet of another');
  }));

  test('a page of a strange website may not start, ask, answer or delete; the pages of this server and of the owner may', () => world(async (s, c) => {
    const evil = { origin: 'https://evil.example' }, g = await space(s, c), req = await begin(s, await register(s)), was = await dump(c.url);
    fault(await s.call('/v1/start', { headers: evil }), 403); fault(await start(s, { headers: { ...from(newIp()), ...evil } }), 403);
    fault(await ask(s, req.id, { headers: evil }), 403); fault(await ask(s, req.id, { json: { allow: false }, headers: evil }), 403); fault(await s.call('/v1/me', { method: 'DELETE', bearer: g.code, headers: evil }), 403);
    assert.deepEqual(await dump(c.url), was);
    for (const origin of [O, PAGES]) { const r = await start(s, { headers: { ...from(newIp()), origin } }); started(r); assert.equal(r.head.get('access-control-allow-origin'), origin); assert.equal(r.head.get('cache-control'), 'no-store'); }
  }));

  // ---------- what is kept ----------

  test('stored: the sha-256 of the code, and the IP only as a hash with a key, for 24 hours. Nothing else of who asks, also not in the log', async () => {
    const logs = [], real = {}; for (const k of ['log', 'info', 'warn', 'error', 'debug']) { real[k] = console[k]; console[k] = (...x) => { logs.push(x.map((v) => (v instanceof Error ? v.stack : typeof v === 'string' ? v : JSON.stringify(v))).join(' ')); real[k](...x); }; }
    try {
      await world(async (s, c) => {
        assert.equal((await me(s, await invited(s, 'Findable Name'))).status, 200); const was = await dump(c.url), ip = '203.0.113.78', codes = [], client = await register(s), req = await begin(s, client);
        const headers = { ...from(ip), 'user-agent': 'Zyxagent', referer: `${O}/zyxpage`, cookie: 'zyx=1', 'accept-language': 'zyx' };
        for (let i = 0; i < 5; i++) codes.push(started(await start(s, { headers, json: { name: 'Zyxname', email: 'zyx@zyx.example' } })));
        fault(await start(s, { headers }), 429, 'rate_limited'); assert.equal((await ask(s, req.id, { headers })).status, 200); assert.equal((await ask(s, req.id, { headers, json: { allow: false } })).status, 200);
        const tables = await dump(c.url), everything = Object.values(tables).flat().join('\n'), log = logs.join('\n'); assert.ok(everything.includes('Findable Name'), 'the scan reads the data');
        const plain = [ip, `ip:${ip}`, `start:${ip}`, `start:ip:${ip}`, `ask:${ip}`, `ask:ip:${ip}`].flatMap((x) => [sha(x), createHash('sha256').update(x).digest('base64url'), Buffer.from(x).toString('hex'), Buffer.from(x).toString('base64url')]);
        for (const [where, t] of [['a table', everything], ['the log', log]]) {
          assert.ok(!/zyx/i.test(t), `something of the request is in ${where}`); assert.ok(!t.includes(ip), `the IP is in ${where}`); assert.ok(!t.includes(req.id), `the id of the request is in ${where}`);
          for (const x of plain) assert.ok(!t.includes(x), `the IP can be found in ${where} (${x.slice(0, 12)}...): only a hash with the key may stay`);
          for (const x of codes) for (const form of [x, Buffer.from(x, 'base64url').toString('hex'), Buffer.from(x, 'base64url').toString('base64').replace(/=+$/, '')]) assert.ok(!t.includes(form), `the code is in ${where}`);
        }
        assert.deepEqual((await sql(c.url, "SELECT code FROM wb_people WHERE name = 'Guest'")).map((r) => r.code).sort(), codes.map(sha).sort());
        // a day later only the spaces are left of it
        c.at(DAY + HOUR); await sweep(s); const later = await dump(c.url); assert.deepEqual(later.wb_hits, []); assert.equal(later.wb_people.length, 6);
        c.at(IDLE); await sweep(s); const end = await dump(c.url); for (const x of [was, end]) { delete x.wb_clients; delete x.wb_requests; delete x.wb_hits; } assert.deepEqual(end, was);
      });
    } finally { Object.assign(console, real); }
  });

  // ---------- limits ----------

  test('5 in any 24 hours for one IP: x-real-ip, else the first of x-forwarded-for, else one bucket for all; a refused start stores nothing', () => world(async (s, c) => {
    const [one, two] = [newIp(), newIp()], by = { 'x-real-ip': (i) => ({ 'x-real-ip': one, 'x-forwarded-for': `${newIp()}, 192.0.2.${i}` }), 'x-forwarded-for': (i) => ({ 'x-forwarded-for': `${two}, 192.0.2.${i}` }), 'no header': () => ({}) };
    for (const [what, headers] of Object.entries(by)) {
      for (let i = 0; i < 5; i++) { const r = await start(s, { headers: headers(i) }); assert.equal(r.status, 200, `${what}, ${i + 1}: ${r.text}`); }
      const was = await dump(c.url); for (let i = 0; i < 2; i++) fault(await start(s, { headers: headers(5 + i) }), 429, 'rate_limited'); assert.deepEqual(await dump(c.url), was, what);
    }
    started(await start(s)); c.at(DAY - 1); fault(await start(s, { headers: from(one) }), 429, 'rate_limited');
    c.at(DAY + SEC); for (const headers of Object.values(by)) started(await start(s, { headers: headers(0) }));
  }));

  test('the 24 hours move: a place is free when one start is older than that, not when a new day begins', () => world(async (s, c) => {
    const headers = from(newIp()); for (let h = 0; h < 5; h++) { c.at(h * HOUR); started(await start(s, { headers })); }
    for (const h of [5, 12, 23]) { c.at(h * HOUR); fault(await start(s, { headers }), 429, 'rate_limited'); }
    for (const h of [24, 25]) { c.at(h * HOUR + SEC); started(await start(s, { headers })); fault(await start(s, { headers }), 429, 'rate_limited'); }
  }));

  test('a start that one limit refuses does not count for the other', () => world(async (s, c) => {
    const [first, late] = [from(newIp()), from(newIp())];
    for (let i = 0; i < 5; i++) started(await start(s, { headers: first })); for (let i = 0; i < 4; i++) fault(await start(s, { headers: first }), 429, 'rate_limited'); // the IP: not for the server
    started(await start(s)); started(await start(s)); fault(await start(s), 429, 'rate_limited');
    c.at(2 * HOUR); for (let i = 0; i < 5; i++) fault(await start(s, { headers: late }), 429, 'rate_limited'); // the server: not for the IP
    c.at(DAY + SEC); for (let i = 0; i < 5; i++) started(await start(s, { headers: late })); assert.equal(await people(c), 12);
  }, { env: { START_LIMIT: '7' } }));

  test('starts at the same moment on two instances do not pass the limit of an IP or of the server', () => world(async (_, c) => {
    const headers = from(newIp()), a = await times(16, (i) => start(c.all[i % 2], { headers })); assert.deepEqual(tally(a), { 200: 5, 429: 11 }); assert.equal(await people(c), 5);
    const b = await times(20, (i) => start(c.all[i % 2])); assert.deepEqual(tally(b), { 200: 6, 429: 14 }); assert.equal(await people(c), 11);
    assert.equal(new Set([...a, ...b].filter((r) => r.status === 200).map((r) => r.d.code)).size, 11);
  }, { n: 2, env: { START_LIMIT: '11' } }));

  test('START_LIMIT: 200 without it, or when it is not a number of 0 or more; the sign-up by email has its own count', () => world(async (s, c) => {
    const word = await c.open({ START_LIMIT: 'much' }), less = await c.open({ START_LIMIT: '-1' }), more = await c.open({ START_LIMIT: '201' });
    for (const i of [s, word, less, more]) assert.deepEqual((await i.call('/v1/start')).d, { on: true, days: 30 });
    const all = await times(215, (i) => start([s, word, less][i % 3])); assert.deepEqual(tally(all), { 200: 200, 429: 15 }); assert.equal(await people(c), 200);
    for (const i of [s, word, less]) fault(await start(i), 429, 'rate_limited');
    accepted(await signup(s, newMail())); // its limit for the server is 100
    started(await start(more)); fault(await start(more), 429, 'rate_limited');
  }));

  test('starts and sign-ups by email do not count for each other, for an IP and for the server', () => world(async (s) => {
    const [one, two] = [from(newIp()), from(newIp())];
    for (let i = 0; i < 10; i++) accepted(await signup(s, newMail(), { headers: one })); fault(await signup(s, newMail(), { headers: one }), 429, 'rate_limited');
    for (let i = 0; i < 5; i++) started(await start(s, { headers: one })); fault(await start(s, { headers: one }), 429, 'rate_limited');
    for (let i = 0; i < 5; i++) started(await start(s, { headers: two }));
    for (let i = 0; i < 10; i++) accepted(await signup(s, newMail(), { headers: two }));
    fault(await start(s), 429, 'rate_limited');
  }, { env: { START_LIMIT: '10' } }));

  // ---------- off, and full ----------

  test('off: START_LIMIT 0, or no good ADMIN_TOKEN. Without mail it is on', () => world(async (s, c) => {
    const off = { 'START_LIMIT 0': { START_LIMIT: '0' }, 'no ADMIN_TOKEN': { ADMIN_TOKEN: undefined }, 'an empty ADMIN_TOKEN': { ADMIN_TOKEN: '' }, 'ADMIN_TOKEN of 23': { ADMIN_TOKEN: 'x'.repeat(23) } };
    const g = await space(s, c), was = await dump(c.url);
    for (const [what, env] of Object.entries(off)) {
      const o = await c.open(env), r = await o.call('/v1/start'); assert.equal(r.status, 200, what); assert.deepEqual(r.d, { on: false }, what);
      assert.equal((await start(o)).status, 404, what); assert.equal((await me(o, g)).status, 200, `${what}: a space from before goes on`);
    }
    assert.deepEqual(await dump(c.url), was);
    const plain = await c.open({ MAIL: undefined, ADMIN_TOKEN: 'x'.repeat(24) }); assert.deepEqual((await plain.call('/v1/signup')).d, { on: false }); assert.deepEqual((await plain.call('/v1/start')).d, { on: true, days: 30 }); started(await start(plain));
  }));

  test('off where the store cannot have guests (env.GUESTS is not true)', () => world(async (s, c) => {
    const [{ handle }, { openStore }] = await Promise.all([import('../src/api.mjs'), import('../src/pg.mjs')]), store = openStore({ connectionString: c.url, max: 2 });
    try {
      for (const GUESTS of [undefined, false, 'true', 1]) {
        const o = talk({ fetch: (r) => handle(r, { ...settings('http://127.0.0.1:1'), LEDGER: store.LEDGER, CLOSET: store.CLOSET, OAUTH: true, GUESTS }) }), r = await o.call('/v1/start'); assert.equal(r.status, 200, r.text); assert.deepEqual(r.d, { on: false });
        assert.equal((await start(o)).status, 404);
      }
      started(await start(s)); assert.equal(await people(c), 1);
    } finally { await store.close(); }
  }));

  test('the Worker has none of it: off, 404, and nothing of a person is deleted', async () => {
    const s = await boot();
    try {
      const on = await s.call('/v1/start'); assert.equal(on.status, 200); assert.deepEqual(on.d, { on: false }); assert.equal((await s.call('/v1/start', { body: {} })).status, 404);
      const id = randomBytes(32).toString('base64url'); assert.equal((await s.call(`/v1/ask/${id}`)).status, 404); assert.equal((await s.call(`/v1/ask/${id}`, { body: { allow: false } })).status, 404);
      const p = await s.person('W', 1); assert.equal((await s.call('/v1/me', { code: p.code, method: 'DELETE' })).status, 404); assert.equal((await s.call('/v1/me', { code: p.code })).status, 200);
    } finally { await s.stop(); }
  });

  test('a database larger than MAX_DB_MB takes no new space and no picture of an own space; all else goes on', () => world(async (s, c) => {
    const g = await space(s, c), mail = await guest(s, c), friend = await invited(s), tight = await c.open({ MAX_DB_MB: '0.001' }), roomy = await c.open({ MAX_DB_MB: '100000' }), headers = from(newIp()), was = await dump(c.url);
    for (let i = 0; i < 6; i++) fault(await start(tight, { headers }), 503, 'full'); assert.deepEqual(await dump(c.url), was);
    const pic = (i, who, id) => i.call(`/v1/pics/${id}`, { method: 'PUT', bearer: who.code, json: PIC });
    assert.equal((await pic(tight, g, 'p1')).status, 413); assert.deepEqual((await rowsOf(c.url, g.id)).wb_pics, []);
    for (const who of [mail, friend]) assert.equal((await pic(tight, who, 'p1')).status, 200); await put(tight, g, 'still'); assert.equal((await me(tight, g)).status, 200);
    assert.equal((await pic(roomy, g, 'p1')).status, 200); assert.equal((await pic(s, g, 'p2')).status, 200);
    for (let i = 0; i < 5; i++) started(await start(roomy, { headers })); fault(await start(s, { headers }), 429, 'rate_limited'); // what was refused did not count
  }));

  // ---------- the end moves ----------

  for (const [what, { use, end }] of Object.entries(USES)) test(`${what} moves the end to 30 days from now, up to the last millisecond, and never after it`, () => world(async (s, c) => {
    const [, b] = c.all, g = await ways(s, await space(s, c), await register(s)), t = c.now();
    for (const left of [5 * DAY, 1, IDLE - DAY - 1]) { await setEnd(c, g, t + left); const r = await use(b, g); assert.equal(r.status, 200, `${left}: ${r.text}`); assert.deepEqual(await row(c, g), { expires: t + IDLE, idle: IDLE }, `${left} ms were left`); }
    // less than a day after the last time: not written
    await setEnd(c, g, t + IDLE - DAY + 1); assert.equal((await use(s, g)).status, 200); assert.equal((await row(c, g)).expires, t + IDLE - DAY + 1);
    // the time of each space is its own
    await sql(c.url, 'UPDATE wb_people SET idle = $2 WHERE id = $1', [g.id, 10 * DAY]); await setEnd(c, g, t + DAY); assert.equal((await use(s, g)).status, 200); assert.equal((await row(c, g)).expires, t + 10 * DAY);
    for (const late of [0, 1, DAY]) for (const i of c.all) {
      await setEnd(c, g, t - late); const r = await use(i, g); assert.equal(r.status, end, r.text); if (end === 400) assert.equal(r.d.error, 'invalid_grant', r.text);
      assert.equal((await row(c, g)).expires, t - late, 'an ended space was changed');
    }
  }, { n: 2 }));

  test('the same uses do not move the end of a guest by email, and give no end to invited people', () => world(async (s, c) => {
    const client = await register(s), mail = await ways(s, await guest(s, c), client), friend = await ways(s, await invited(s), client), t = c.now();
    assert.deepEqual(await row(c, mail), { expires: t + DAY, idle: null }); assert.deepEqual(await row(c, friend), { expires: null, idle: null });
    for (const [what, { use, end }] of Object.entries(USES)) {
      await setEnd(c, mail, t + 1); for (const who of [mail, friend]) assert.equal((await use(s, who)).status, 200, what);
      assert.deepEqual(await row(c, mail), { expires: t + 1, idle: null }, what); assert.deepEqual(await row(c, friend), { expires: null, idle: null }, what);
      await setEnd(c, mail, t); assert.equal((await use(s, mail)).status, end, what); assert.equal((await use(s, friend)).status, 200, what);
    }
  }));

  test('what is refused is not a use: it does not move the end', () => world(async (s, c) => {
    const client = await register(s), other = await register(s), g = await ways(s, await space(s, c), client), old = g.app; g.app = tokens(await refresh(s, old), client);
    c.at(HOUR); const t = c.now(); await setEnd(c, g, t + 5 * DAY); const same = async (what) => assert.equal((await row(c, g)).expires, t + 5 * DAY, what);
    assert.equal(await mcp(s, g.app.access), 401); await same('an access token that ran out');
    invalid(await refresh(s, { client: other, refresh: g.app.refresh })); await same('a refresh token with another app');
    invalid(await refresh(s, { client, refresh: g.app.access })); await same('an access token as a refresh token');
    fault(await me(s, { code: g.key }), 401); await same('the connector key as the code'); assert.equal(await mcp(s, g.code), 401); await same('the code as a connector key');
    assert.equal((await s.call('/admin/people', { bearer: ADMIN })).status, 200); await same('the list of the owner');
    invalid(await refresh(s, old)); await same('a refresh token that was used long ago');
  }));

  test('the end is written at most about once a day, and a space in use stays for years; then 30 days without use end it', () => world(async (s, c) => {
    const [, b] = c.all, g = await space(s, c), idler = await space(s, c); g.key = await connectorKey(s, g); await put(s, g, 'kept');
    const version = async () => (await sql(c.url, 'SELECT xmin::text AS x FROM wb_people WHERE id = $1', [g.id]))[0].x, first = await version();
    for (const t of [SEC, HOUR, 12 * HOUR, DAY - 1]) { c.at(t); for (const i of c.all) { assert.equal((await me(i, g)).status, 200); assert.equal(await mcp(i, g.key), 200); } }
    assert.equal(await version(), first, 'the row was written within the first day'); assert.equal((await row(c, g)).expires, c.T0 + IDLE);
    let at = DAY + 1; c.at(at); assert.deepEqual(tally(await times(10, (i) => me(c.all[i % 2], g))), { 200: 10 }); assert.equal((await row(c, g)).expires, c.T0 + at + IDLE);
    const second = await version(); c.at(at + DAY - 1); await me(b, g); assert.equal(await version(), second);
    c.at(IDLE - 1); await sweep(s); assert.equal((await row(c, idler)).expires, c.T0 + IDLE, 'the use of one space does not move another'); assert.equal((await me(b, g)).status, 200); at = IDLE - 1;
    c.at(IDLE); fault(await me(s, idler), 401, 'not_granted');
    for (let i = 0; i < 25; i++) { at += IDLE - 1; c.at(at); await sweep(b); assert.equal((i % 2 ? await mcp(s, g.key) : (await me(b, g)).status), 200, `month ${i + 2}`); }
    assert.equal((await s.call('/v1/closet', { bearer: g.code })).d.profile.me.tag, 'kept');
    c.at(at + IDLE); for (const i of c.all) { fault(await me(i, g), 401, 'not_granted'); assert.equal(await mcp(i, g.key), 401); }
  }, { n: 2 }));

  test('at exactly the end it is as if it never was: every way in, before any sweep, on every instance', () => world(async (s, c) => {
    const client = await register(s), g = await space(s, c), friend = await invited(s); await fill(s, friend, client); const { key, app } = await fill(s, g, client);
    const waiting = await approve(s, g, client), open = await begin(s, client), end = c.now() + 30 * SEC; await setEnd(c, g, end); c.at(end - c.T0);
    for (const i of c.all) {
      const no = await me(i, g), never = await me(i, { code: randomBytes(24).toString('base64url') }); fault(no, 401, 'not_granted'); assert.deepEqual(no.d, never.d);
      for (const p of ['/v1/closet', '/v1/inbox', '/v1/connector', '/v1/pics/p1', `/v1/oauth/request/${open.id}`]) fault(await i.call(p, { bearer: g.code }), 401, 'not_granted');
      for (const t of [key, app.access]) assert.equal(await mcp(i, t), 401); invalid(await refresh(i, app)); invalid(await exchange(i, waiting));
      fault(await asked(i, g, open.id, { allow: true }), 401); fault(await i.call('/v1/connector', { bearer: g.code, json: {} }), 401); fault(await i.call('/v1/me', { method: 'DELETE', bearer: g.code }), 401);
    }
    assert.equal((await row(c, g)).expires, end); assert.deepEqual((await listed(s)).map((p) => p.id), [friend.id]);
    c.at(end - c.T0 + MIN); assert.equal((await me(s, friend)).status, 200); await sweep(s); assert.deepEqual(await rowsOf(c.url, g.id), NOTHING);
  }, { n: 2 }));

  // ---------- the sweep ----------

  for (const how of ['GET /v1/sweep', 'the next start']) test(`${how} removes everything of an ended space and of an ended guest by email, and nothing of others`, () => world(async (s, c) => {
    const run = () => (how === 'the next start' ? space(s, c) : sweep(s)), client = await register(s), [ended, live, friend, mail] = [await space(s, c), await space(s, c), await invited(s), await guest(s, c)], has = new Map();
    for (const w of [ended, live, friend, mail]) { has.set(w, await fill(s, w, client)); full(await rowsOf(c.url, w.id), w.id); }
    const end = c.now() + 30 * SEC; await setEnd(c, ended, end); await setEnd(c, mail, end); const stay = () => Promise.all([live, friend].map((w) => rowsOf(c.url, w.id))), was = await stay();
    c.at(end - 1 - c.T0); await run(); for (const w of [ended, mail]) full(await rowsOf(c.url, w.id), 'who has a millisecond left');
    c.at(end - c.T0); await run(); for (const w of [ended, mail]) assert.deepEqual(await rowsOf(c.url, w.id), NOTHING);
    assert.deepEqual(await stay(), was);
    for (const w of [live, friend]) { assert.equal((await me(s, w)).status, 200); assert.equal(await mcp(s, has.get(w).key), 200); assert.equal(await mcp(s, tokens(await refresh(s, has.get(w).app), client).access), 200); }
  }));

  test('starts, uses, sweeps and deletions at the same moment on two instances do not disturb each other', () => world(async (s, c) => {
    const client = await register(s), [old, used, gone] = [[], [], []]; for (let i = 0; i < 3; i++) { for (const l of [old, used, gone]) { const g = await space(s, c); await put(s, g, 'x'); l.push(g); } await ways(s, used[i], client); }
    c.at(2 * DAY); const t = c.now(); for (const g of old) await setEnd(c, g, t);
    const all = await times(48, (i) => { const a = c.all[i % 2], n = Math.floor(i / 2) % 3; switch (Math.floor(i / 6) % 8) { case 0: return a.call('/v1/sweep'); case 1: case 2: return start(a); case 3: return me(a, used[n]); case 4: return a.call('/mcp', { bearer: used[n].key, json: mcpBody('tools/list') }); case 5: return refresh(a, { ...used[n].app }).then((r) => ({ status: r.status === 200 || r.status === 400 ? 200 : r.status })); case 6: return a.call('/v1/closet', { bearer: used[n].code }); default: return a.call('/v1/me', { method: 'DELETE', bearer: gone[n].code }).then((r) => ({ status: r.status === 401 ? 200 : r.status })); } });
    assert.deepEqual(tally(all), { 200: 48 }); await sweep(s);
    for (const g of [...old, ...gone]) assert.deepEqual(await rowsOf(c.url, g.id), NOTHING); for (const g of used) assert.equal((await row(c, g)).expires, t + IDLE); assert.equal(await people(c), 3 + 12);
  }, { n: 2 }));

  // ---------- the person deletes it ----------

  for (const kind of ['an own space', 'a guest by email']) test(`DELETE /v1/me of ${kind} removes every row at once, and every code, key and token stops`, () => world(async (s, c) => {
    const [, b] = c.all, client = await register(s), make = () => (kind === 'an own space' ? space(s, c) : guest(s, c)), g = await make(), others = [await space(s, c), await guest(s, c), await invited(s)];
    for (const w of others) await fill(s, w, client); const { key, app } = await fill(s, g, client), waiting = await approve(s, g, client), open = await begin(s, client);
    full(await rowsOf(c.url, g.id), kind); const rest = () => Promise.all(others.map((w) => rowsOf(c.url, w.id))), was = await rest();
    // only the code itself may do it
    for (const bearer of [undefined, 'wrong', key, app.access, app.refresh, ADMIN]) fault(await s.call('/v1/me', { method: 'DELETE', bearer }), 401, 'not_granted'); full(await rowsOf(c.url, g.id), kind);
    const r = await s.call('/v1/me', { method: 'DELETE', bearer: g.code }); assert.equal(r.status, 200, r.text); assert.deepEqual(r.d, { ok: true });
    assert.deepEqual(await rowsOf(c.url, g.id), NOTHING); assert.deepEqual(await rest(), was);
    for (const i of c.all) { fault(await me(i, g), 401); for (const t of [key, app.access]) assert.equal(await mcp(i, t), 401); invalid(await refresh(i, app)); invalid(await exchange(i, waiting)); fault(await i.call('/v1/me', { method: 'DELETE', bearer: g.code }), 401); }
    for (const w of others) assert.equal((await me(b, w)).status, 200); assert.equal((await ask(s, open.id)).status, 200, 'the open question of the app is not of this person');
  }, { n: 2 }));

  test('an invited person cannot delete the account: 403, and nothing changes', () => world(async (s, c) => {
    const friend = await invited(s), client = await register(s), { key } = await fill(s, friend, client), was = await dump(c.url);
    fault(await s.call('/v1/me', { method: 'DELETE', bearer: friend.code }), 403, 'bad'); assert.deepEqual(await dump(c.url), was); assert.equal((await me(s, friend)).status, 200); assert.equal(await mcp(s, key), 200);
  }));

  test('what arrives while the person deletes the space gives no access, and leaves nothing after the next sweep', () => world(async (s, c) => {
    const [, b] = c.all, client = await register(s), writes = {
      closet: [(g, raw) => s.call('/v1/closet', { method: 'PUT', bearer: g.code, raw }), { rev: 0, profile: profile('late'), pics: [] }], picture: [(g, raw) => s.call('/v1/pics/p1', { method: 'PUT', bearer: g.code, raw }), PIC],
      inbox: [(g, raw) => s.call('/mcp', { method: 'POST', bearer: g.key, raw }), COAT], allow: [(g, raw) => s.call(`/v1/oauth/request/${g.open.id}`, { method: 'POST', bearer: g.code, raw }), { allow: true }],
    };
    for (const [what, [write, json]] of Object.entries(writes)) {
      const g = await space(s, c); g.key = await connectorKey(s, g); g.open = await begin(s, client);
      const late = lateBody(json, async () => assert.equal((await b.call('/v1/me', { method: 'DELETE', bearer: g.code })).status, 200)), r = await write(g, late.raw);
      assert.ok(late.ran(), what); assert.ok(r.status < 500, `${what}: ${r.text}`); if (what === 'allow') { assert.ok(r.status >= 400, r.text); assert.equal((await ask(s, g.open.id)).status, 200); }
      fault(await me(s, g), 401); await sweep(b); assert.deepEqual(await rowsOf(c.url, g.id), NOTHING, what);
    }
  }, { n: 2 }));

  // ---------- pictures and shops ----------

  const MOST = 8000000, wrap = (url) => JSON.stringify({ url, w: 1, h: 1, card: false }).length, HEAD = 'data:image/png;base64,';
  // a picture that takes exactly n characters in the table
  const picture = (n) => ({ sum: '0123456789abcdef', pic: { url: HEAD + 'A'.repeat(n - wrap(HEAD)), w: 1, h: 1 } });
  const setPic = (s, who, id, n) => s.call(`/v1/pics/${id}`, { method: 'PUT', bearer: who.code, json: picture(n) });
  const has = async (c, who) => Number((await sql(c.url, 'SELECT coalesce(sum(length(pic)), 0) AS n FROM wb_pics WHERE person = $1', [who.id]))[0].n);
  const seed = (c, who, n) => sql(c.url, "INSERT INTO wb_pics VALUES ($1, 'seed', '0123456789abcdef', repeat('x', $2))", [who.id, n]);

  test('an own space holds 8,000,000 characters of pictures, to the character; a replaced picture counts once', () => world(async (s, c) => {
    const g = await space(s, c), other = await space(s, c), pic = (id, n) => setPic(s, g, id, n); await seed(c, g, MOST - 500000);
    assert.equal((await pic('p1', 500001)).status, 413); assert.equal(await has(c, g), MOST - 500000);
    const ok = await pic('p1', 500000); assert.equal(ok.status, 200, ok.text); assert.equal(await has(c, g), MOST);
    assert.equal((await pic('p2', 100)).status, 413); assert.equal((await pic('p1', 500000)).status, 200, 'the same size again'); assert.equal((await pic('p1', 500001)).status, 413); assert.equal(await has(c, g), MOST, 'a refused replacement leaves the picture as it was');
    assert.equal((await pic('p1', 499900)).status, 200); assert.equal((await pic('p2', 100)).status, 200); assert.equal(await has(c, g), MOST);
    assert.equal((await setPic(s, other, 'p1', 500000)).status, 200, 'the limit is for each space alone');
    const w = await s.call('/v1/closet', { method: 'PUT', bearer: g.code, json: { rev: 0, profile: profile('less'), pics: ['p1', 'p2'] } }); assert.equal(w.status, 200, w.text); assert.equal((await pic('p3', 500000)).status, 200, 'what the closet no longer has takes no place');
  }));

  test('pictures at the same moment on two instances do not pass that limit', () => world(async (s, c) => {
    const g = await space(s, c); await seed(c, g, MOST - 250000); assert.deepEqual(tally(await times(8, (i) => setPic(c.all[i % 2], g, `p${i}`, 100000))), { 200: 2, 413: 6 }); assert.equal(await has(c, g), MOST - 50000);
  }, { n: 2 }));

  test('invited people and guests by email keep more than that', () => world(async (s, c) => {
    for (const who of [await invited(s), await guest(s, c)]) { await seed(c, who, MOST); assert.equal((await setPic(s, who, 'p1', 500000)).status, 200); assert.equal(await has(c, who), MOST + 500000); }
  }));

  test('an own space reads 40 shop pages a minute, others 60', async () => {
    const seen = [], SHOP_GET = async (url) => { seen.push(url); return new Response('<title>Coat</title>', { headers: { 'content-type': 'text/html' } }); };
    await world(async (s, c) => {
      const shop = (who, i, n) => c.all[i % 2].call('/v1/shop', { bearer: who.code, json: { url: `https://www.shop-of-a-test.com/products/coat-${n}` } }), [g, h] = [await space(s, c), await space(s, c)];
      const mine = await times(46, (i) => shop(g, i, 'g')); assert.deepEqual(tally(mine), { 200: 40, 429: 6 }, mine[0].text); for (const r of mine) if (r.status === 429) fault(r, 429, 'rate_limited'); assert.equal(seen.length, 40);
      assert.equal((await shop(h, 0, 'h')).status, 200); for (const who of [await invited(s), await guest(s, c)]) assert.deepEqual(tally(await times(64, (i) => shop(who, i, 'o'))), { 200: 60, 429: 4 });
    }, { n: 2, env: { SHOP_GET } });
  });

  // ---------- the question of the Allow page ----------

  test('GET /v1/ask/<id> answers as /v1/oauth/request/<id> does for a person with a code; that one still needs the code', () => world(async (s, c) => {
    const friend = await invited(s), claude = await s.call('/oauth/register', { json: { client_name: 'Named by itself', redirect_uris: ['https://claude.ai/api/mcp/auth_callback'], token_endpoint_auth_method: 'none' } });
    const q = { response_type: 'code', client_id: claude.d.client_id, redirect_uri: 'https://claude.ai/api/mcp/auth_callback', code_challenge_method: 'S256', code_challenge: 'A'.repeat(43) }, known = new URL((await s.call(`/oauth/v1.0/authorize?${new URLSearchParams(q)}`)).head.get('location')).searchParams.get('connect');
    const plain = (await begin(s, await register(s))).id;
    for (const [id, want] of [[known, { client: 'Named by itself', host: 'claude.ai', known: 'Claude' }], [plain, { client: 'Test app', host: 'app.example', known: '' }]]) {
      const a = await ask(s, id), b = await asked(s, friend, id); assert.equal(a.status, 200, a.text); assert.deepEqual(a.d, want); assert.equal(b.status, 200); assert.deepEqual(a.d, b.d); assert.equal((await ask(s, id)).status, 200, 'to look does not use it up');
      for (const json of [undefined, { allow: true }, { allow: false }]) { fault(await asked(s, null, id, json), 401, 'not_granted'); fault(await asked(s, { code: 'wrong' }, id, json), 401, 'not_granted'); }
      assert.equal((await ask(s, id)).status, 200);
    }
    for (const id of [randomBytes(32).toString('base64url'), sha(plain), 'a', 'a.b', 'x'.repeat(101), 'x'.repeat(5000), '%ZZ', '%00', '', `${plain}/`, `${plain}/x`]) assert.equal((await ask(s, id)).status, 404, id.slice(0, 50));
    c.at(10 * MIN - 1); assert.equal((await ask(s, plain)).status, 200); c.at(10 * MIN); assert.equal((await ask(s, plain)).status, 404); assert.equal((await ask(s, plain, { json: { allow: false } })).status, 404);
  }));

  test('POST /v1/ask/<id>: only a no is taken, once; a yes needs a code, and the question stays open', () => world(async (s, c) => {
    const friend = await invited(s), client = await register(s), [one, two, three] = [await begin(s, client, 'st &=1'), await begin(s, client, 'st &=1'), await begin(s, client)], codes = async () => (await sql(c.url, 'SELECT count(*)::int AS n FROM wb_codes'))[0].n;
    for (const bearer of [undefined, 'wrong', friend.code]) { fault(await ask(s, one.id, { bearer, json: { allow: true } }), 401, 'not_granted'); assert.equal((await ask(s, one.id)).status, 200); }
    for (const json of [{}, [], { allow: null }, { allow: 'false' }, { allow: 'true' }, { allow: 0 }, { allow: 1 }, { allow: [false] }]) { assert.equal((await ask(s, one.id, { json })).status, 400, JSON.stringify(json)); assert.equal((await ask(s, one.id)).status, 200); }
    for (const raw of ['', '{', 'null', 'allow=false']) { assert.equal((await ask(s, one.id, { method: 'POST', raw })).status, 400, raw); assert.equal((await ask(s, one.id)).status, 200); }
    const no = await ask(s, one.id, { json: { allow: false } }), usual = await asked(s, friend, two.id, { allow: false }); assert.equal(no.status, 200, no.text); assert.deepEqual(no.d, usual.d);
    const to = new URL(no.d.redirect); assert.equal(to.origin + to.pathname, CB); assert.deepEqual(Object.fromEntries(to.searchParams), { error: 'access_denied', state: 'st &=1', iss: O });
    assert.equal((await ask(s, one.id)).status, 404); assert.equal((await ask(s, one.id, { json: { allow: false } })).status, 404); assert.equal((await asked(s, friend, one.id, { allow: true })).status, 404); assert.equal(await codes(), 0); assert.equal(await people(c), 1);
    // a question that was refused without a code can still be allowed with one; a second answer is not taken
    fault(await ask(s, three.id, { json: { allow: true } }), 401); const yes = await asked(s, friend, three.id, { allow: true }); assert.equal(yes.status, 200, yes.text); assert.ok(new URL(yes.d.redirect).searchParams.get('code')); assert.equal((await ask(s, three.id, { json: { allow: false } })).status, 404);
    const four = await begin(s, client); assert.deepEqual(tally(await times(8, (i) => ask(c.all[i % 2], four.id, { json: { allow: false } }))), { 200: 1, 404: 7 });
  }, { n: 2 }));

  test('60 questions a minute for one IP, on all instances together; then 429, and the question stays open', () => world(async (s, c) => {
    const { id } = await begin(s, await register(s)), headers = from(newIp()), all = await times(70, (i) => ask(c.all[i % 2], i % 3 ? id : randomBytes(32).toString('base64url'), { headers }));
    assert.equal(tally(all)[429], 10); fault(await ask(s, id, { headers }), 429, 'rate_limited'); fault(await ask(s, id, { headers, json: { allow: false } }), 429, 'rate_limited'); assert.equal((await ask(s, id)).status, 200);
    started(await start(s, { headers }));
  }, { n: 2 }));

  // ---------- what the page and the owner see ----------

  test('/v1/me and /admin/people: own, days and until for each kind of person', () => world(async (s, c) => {
    const g = await space(s, c), mail = await guest(s, c), friend = await invited(s);
    const a = await me(s, g); assert.equal(a.status, 200); assert.equal(a.d.id, g.id); assert.equal(a.d.name, 'Guest'); assert.strictEqual(a.d.own, true); assert.strictEqual(a.d.days, 30); assert.strictEqual(a.d.ai, false); assert.ok(!('until' in a.d)); assert.strictEqual(a.d.limit, 0); assert.strictEqual(a.d.spent, 0);
    const b = (await me(s, mail)).d; assert.strictEqual(b.until, c.T0 + DAY); assert.ok(!b.own); assert.ok(!('days' in b)); const f = (await me(s, friend)).d; assert.ok(!f.own); assert.ok(!('until' in f) && !('days' in f)); assert.strictEqual(f.ai, true);
    fault(await s.call('/v1/ai', { bearer: g.code, json: { text: 'hello' } }), 402, 'limit');
    const list = await listed(s), of = (w) => list.find((p) => p.id === w.id); assert.equal(list.length, 3); assert.strictEqual(of(g).own, true); assert.strictEqual(of(g).until, c.T0 + IDLE); assert.ok(!of(mail).own); assert.strictEqual(of(mail).until, c.T0 + DAY); assert.ok(!of(friend).own); assert.ok(!('until' in of(friend)));
    c.at(2 * DAY); assert.ok(!('until' in (await me(s, g)).d)); assert.strictEqual((await listed(s)).find((p) => p.id === g.id).until, c.T0 + 2 * DAY + IDLE);
    await fill(s, g, await register(s)); assert.equal((await s.call(`/admin/people/${g.id}`, { method: 'DELETE', bearer: ADMIN })).status, 200); assert.deepEqual(await rowsOf(c.url, g.id), NOTHING); fault(await me(s, g), 401);
  }, { env: { SIGNUP_LIMIT: '1' } }));

  // ---------- a database that is in use ----------

  // the tables for AI apps at commit 2d16a23, copied from server/src/pg.mjs; schema-b106dc1.sql has the others
  const OAUTH = `CREATE TABLE wb_clients (id text PRIMARY KEY, secret text, method text NOT NULL, name text NOT NULL, uris text NOT NULL, made bigint NOT NULL);
    CREATE TABLE wb_requests (id text PRIMARY KEY, client text NOT NULL, uri text NOT NULL, state text, challenge text NOT NULL, resource text NOT NULL, expires bigint NOT NULL);
    CREATE TABLE wb_codes (code text PRIMARY KEY, client text NOT NULL, person text NOT NULL, uri text NOT NULL, challenge text NOT NULL, resource text NOT NULL, expires bigint NOT NULL, gid text);
    CREATE TABLE wb_grants (id text PRIMARY KEY, person text NOT NULL, client text NOT NULL, name text NOT NULL, uri text NOT NULL, resource text NOT NULL, made text NOT NULL, used text, expires bigint NOT NULL);
    CREATE INDEX wb_grants_person ON wb_grants (person);
    CREATE TABLE wb_tokens (hash text PRIMARY KEY, kind text NOT NULL, gid text NOT NULL, person text NOT NULL, expires bigint NOT NULL, replaced bigint);
    CREATE INDEX wb_tokens_gid ON wb_tokens (gid);`;
  for (const version of ['b106dc1', '2d16a23', 'only expires']) test(`a database of ${version} gains own spaces with two instances starting at once; the people in it are unharmed`, async () => {
    const url = await database(), T = Date.now(), who = { id: '00000000-0000-4000-8000-000000000001', code: 'old-access-code-of-before' }, key = 'old-connector-key-of-before', app = { client: 'old-client', refresh: 'old-refresh-token-of-before' }, oauth = version !== 'b106dc1';
    const mail = version === 'only expires' && { id: '00000000-0000-8000-8000-000000000002', code: 'ABCD-EFGH-JKMN-PQRS', ends: T + 6 * HOUR };
    await sql(url, await readFile(new URL('./schema-b106dc1.sql', import.meta.url), 'utf8')); if (oauth) await sql(url, OAUTH); if (mail) await sql(url, 'ALTER TABLE wb_people ADD COLUMN expires bigint');
    await sql(url, 'INSERT INTO wb_people (id, code, name, monthly, made) VALUES ($1, $2, $3, 3000000, $4)', [who.id, sha(who.code), 'Old friend', '2026-12-01T00:00:00.000Z']);
    if (mail) { await sql(url, "INSERT INTO wb_people (id, code, name, monthly, made, expires) VALUES ($1, $2, 'Guest', 0, $3, $4)", [mail.id, sha(mail.code), new Date(T - 18 * HOUR).toISOString(), mail.ends]); await sql(url, 'INSERT INTO wb_doc VALUES ($1, 3, $2)', [mail.id, JSON.stringify(profile('hers'))]); }
    await sql(url, 'INSERT INTO wb_connectors (person, code, made) VALUES ($1, $2, $3)', [who.id, sha(key), '2026-12-01T00:00:00.000Z']); await sql(url, 'INSERT INTO wb_doc VALUES ($1, 7, $2)', [who.id, JSON.stringify(profile('old'))]);
    await sql(url, "INSERT INTO wb_pics VALUES ($1, 'p1', '0123456789abcdef', '{}')", [who.id]);
    if (oauth) {
      const far = T + 50 * DAY; await sql(url, "INSERT INTO wb_clients VALUES ($1, NULL, 'none', 'Old app', $2, $3)", [app.client, JSON.stringify([CB]), T]);
      await sql(url, "INSERT INTO wb_grants (id, person, client, name, uri, resource, made, expires) VALUES ('g1', $1, $2, 'Old app', $3, $4, '2026-12-01T00:00:00.000Z', $5)", [who.id, app.client, CB, `${O}/mcp`, far]);
      await sql(url, "INSERT INTO wb_tokens (hash, kind, gid, person, expires) VALUES ($1, 'r', 'g1', $2, $3)", [sha(app.refresh), who.id, far]);
    }
    const c = await cluster({ n: 2, url }), [a, b] = c.all;
    try {
      const first = await Promise.all([start(a), start(b), me(a, who), me(b, who), ...(mail ? [me(a, mail), me(b, mail)] : [])]); assert.deepEqual(first.map((r) => r.status), first.map(() => 200), first.map((r) => r.text).join('\n'));
      const codes = first.slice(0, 2).map(started); for (const m of first.slice(2, 4)) { assert.equal(m.d.name, 'Old friend'); assert.equal(m.d.limit, 3); assert.ok(!('until' in m.d)); assert.ok(!m.d.own); } for (const m of first.slice(4)) { assert.strictEqual(m.d.until, mail.ends); assert.ok(!m.d.own); }
      assert.deepEqual(await sql(url, "SELECT column_name, data_type, is_nullable FROM information_schema.columns WHERE table_name = 'wb_people' AND column_name IN ('expires', 'idle') ORDER BY 1"), ['expires', 'idle'].map((column_name) => ({ column_name, data_type: 'bigint', is_nullable: 'YES' })));
      assert.deepEqual(await row(c, who), { expires: null, idle: null }); if (mail) assert.deepEqual(await row(c, mail), { expires: mail.ends, idle: null });
      // the step is done: an instance that starts now alters nothing, so it does not wait for a writer that is at work
      const writer = new pg.Client({ connectionString: url }); await writer.connect(); let late;
      try {
        await writer.query('BEGIN'); await writer.query(`LOCK TABLE ${Object.keys(await dump(url)).join(', ')} IN ROW EXCLUSIVE MODE`); const fresh = await c.open();
        const r = await Promise.race([me(fresh, who), new Promise((_, no) => { late = setTimeout(() => no(new Error('a new instance waited for a writer')), 5000); })]); assert.equal(r.status, 200, r.text);
      } finally { clearTimeout(late); await writer.query('ROLLBACK'); await writer.end(); }
      if (mail) { c.at(mail.ends - 1 - c.T0); await sweep(a); assert.equal((await me(a, mail)).status, 200); assert.equal((await b.call('/v1/closet', { bearer: mail.code })).d.profile.me.tag, 'hers'); c.at(mail.ends - c.T0); fault(await me(b, mail), 401); await sweep(b); assert.deepEqual(await rowsOf(url, mail.id), NOTHING); }
      c.at(20 * DAY); assert.equal((await me(a, { code: codes[0] })).status, 200);
      c.at(40 * DAY); await sweep(a); assert.deepEqual((await sql(url, 'SELECT code FROM wb_people ORDER BY seq')).map((r) => r.code), [sha(who.code), sha(codes[0])], 'the space that was used and the friend are there');
      assert.equal((await me(b, who)).status, 200); assert.equal(await mcp(a, key), 200); if (oauth) assert.equal(await mcp(b, tokens(await refresh(a, app), app.client).access), 200);
      const d = (await b.call('/v1/closet', { bearer: who.code })).d; assert.strictEqual(d.rev, 7); assert.equal(d.profile.me.tag, 'old'); assert.deepEqual(d.pics, [{ id: 'p1', sum: '0123456789abcdef' }]);
    } finally { await c.stop(); }
  });
});
