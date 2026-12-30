// Sign-up by email: a code that works 24 hours, and nothing of the person after that. Run in server/: node --test test/signup.test.mjs
// Everything goes through createServer(...).fetch with a real Postgres (TEST_DATABASE_URL or a temporary one), and the rows are read afterwards.
// env.MAIL is a mailbox of the test. env.NOW is a clock that stands still until a test moves it, so the 24 hours are tested to the millisecond.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { ADMIN, fakeAI, free, settings } from './boot.mjs';

const O = 'https://wear.example', CB = 'https://app.example/callback', PAGES = 'https://vskrch.github.io';
const SEC = 1000, MIN = 60 * SEC, HOUR = 60 * MIN, DAY = 86400000;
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
  dir = await mkdtemp(path.join(tmpdir(), 'gf-signup-pg-')); const port = await free(); let log = '';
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
  const name = `gf_s_${randomBytes(6).toString('hex')}`; await sql(base, `CREATE DATABASE ${name}`); made.push(name);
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
  return { all: [...all], open, url: at, sent, mail, T0, at: (ms) => { clock.t = T0 + ms; }, stop: () => Promise.all(all.map((s) => s.app.close())) };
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
async function start(s, client) {
  const verifier = randomBytes(32).toString('base64url'), q = { response_type: 'code', client_id: client, redirect_uri: CB, code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url') };
  const r = await s.call(`/oauth/v1.0/authorize?${new URLSearchParams(q)}`); assert.equal(r.status, 302, r.text);
  return { client, verifier, id: new URL(r.head.get('location')).searchParams.get('connect') };
}
async function approve(s, who, client) {
  const req = await start(s, client), r = await s.call(`/v1/oauth/request/${req.id}`, { bearer: who.code, json: { allow: true } }); assert.equal(r.status, 200, r.text);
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

describe('Sign-up by email', { concurrency: 6 }, () => {
  // ---------- the usual way ----------

  test('an address gets a code by email, and the code opens an own closet for 24 hours, on several devices', () => world(async (s, c) => {
    const [, b] = c.all, on = await s.call('/v1/signup'); assert.equal(on.status, 200, on.text); assert.deepEqual(on.d, { on: true, hours: 24 });
    const email = newMail(), r = await signup(s, email); accepted(r);
    assert.equal(c.sent.length, 1); assert.equal(String(c.sent[0].to).toLowerCase(), email); const code = codeIn(c.sent[0]);
    for (const x of [r.text, JSON.stringify([...r.head])]) assert.ok(!x.includes(code), 'the answer holds the code');
    for (const d of [s, b]) {
      const m = await me(d, { code }); assert.equal(m.status, 200, m.text);
      assert.equal(m.d.name, 'Guest'); assert.strictEqual(m.d.until, c.T0 + DAY); assert.strictEqual(m.d.limit, 0); assert.strictEqual(m.d.spent, 0);
    }
    await put(s, { code }, 'mine'); assert.equal((await b.call('/v1/closet', { bearer: code })).d.profile.me.tag, 'mine');
    fault(await s.call('/v1/ai', { bearer: code, json: { text: 'hello' } }), 402, 'limit');
    fault(await s.call('/admin/people', { bearer: code }), 401); assert.equal(await mcp(s, code), 401, 'the code is not a connector key');
  }, { n: 2 }));

  test('the same address again: the same answer, another person and another code, and the first code still works', () => world(async (s, c) => {
    const email = newMail(), one = await signup(s, email), two = await signup(s, email); accepted(one); assert.equal(two.text, one.text); assert.equal(two.status, one.status);
    const [a, b] = mailsTo(c, email).map((m) => ({ code: codeIn(m) })); assert.notEqual(a.code, b.code);
    await put(s, a, 'first');
    const [x, y] = [await me(s, a), await me(s, b)]; assert.equal(x.status, 200); assert.equal(y.status, 200); assert.notEqual(x.d.id, y.d.id);
    assert.equal((await s.call('/v1/closet', { bearer: b.code })).d.profile, null, 'who has the address does not get the closet of the first code');
  }));

  test('the mail: subject, code and link in text and html, what the person must know, and nothing that was typed', () => world(async (s, c) => {
    accepted(await signup(s, 'zyxlocal@zyxdomain.example', { json: { email: 'zyxlocal@zyxdomain.example', name: 'Zyxname', subject: 'Zyxsubject', url: 'https://zyxurl.example' }, headers: { 'x-real-ip': newIp(), 'user-agent': 'Zyxagent' } }));
    const m = c.sent[0], code = codeIn(m), link = `${O}/#join=${encodeURIComponent(O)}~${code}`;
    assert.equal(m.subject, 'Your Wearabouts code');
    for (const k of ['text', 'html']) {
      assert.equal(typeof m[k], 'string', k); assert.ok(m[k].includes(link), `${k} has no ${link}`);
      assert.ok(m[k].replaceAll(link, '').includes(code), `${k} has the code only inside the link`);
      for (const word of [/24 hours/i, /delete/i, /private/i, /ignore/i]) assert.match(m[k], word, k);
      assert.doesNotMatch(m[k], /zyx/i, k);
    }
    assert.doesNotMatch(m.subject, /zyx/i);
  }));

  // ---------- what is kept ----------

  test('only the hash of the code is stored; the address is in no table and in no log', async () => {
    const logs = [], real = {}; for (const k of ['log', 'info', 'warn', 'error', 'debug']) { real[k] = console[k]; console[k] = (...x) => { logs.push(x.map((v) => (v instanceof Error ? `${v.stack} ${JSON.stringify(v, Object.getOwnPropertyNames(v))}` : typeof v === 'string' ? v : JSON.stringify(v))).join(' ')); real[k](...x); }; }
    try {
      await world(async (s, c) => {
        await invited(s, 'Findable Name');
        const typed = 'Qwxz.Findable+Tag@Qwxzdomain.Example', ip = '203.0.113.77', headers = { 'x-real-ip': ip }, codes = [];
        for (let i = 0; i < 2; i++) accepted(await signup(s, typed, { headers }));
        c.mail.fail = (m) => Object.assign(new Error(`550 no such mailbox <${m.to}>`), { rejected: [m.to], envelope: { to: [m.to] } }); fault(await signup(s, typed, { headers }), 502, 'failed');
        c.mail.fail = null; fault(await signup(s, typed, { headers }), 429, 'rate_limited'); fault(await signup(s, `${typed}, ${typed}`, { headers }), 400, 'bad');
        for (const m of c.sent) codes.push(codeIn(m)); assert.equal(codes.length, 3);
        await sweep(s);
        const tables = await dump(c.url), everything = Object.values(tables).flat().join('\n'), log = logs.join('\n');
        assert.ok(everything.includes('Findable Name'), 'the scan reads the data');
        for (const [where, t] of [['a table', everything], ['the log', log]]) {
          assert.ok(!/qwxz/i.test(t), `the address is in ${where}`); assert.ok(!t.includes(ip), `the IP is in ${where}`);
          for (const secret of [typed, typed.toLowerCase(), ip]) for (const form of [Buffer.from(secret).toString('hex'), Buffer.from(secret).toString('base64').replace(/=+$/, ''), Buffer.from(secret).toString('base64url'), sha(secret), createHash('sha256').update(secret).digest('base64').replace(/=+$/, ''), createHash('sha256').update(secret).digest('base64url')]) assert.ok(!t.includes(form), `${secret} can be found in ${where} (${form.slice(0, 12)}...): only a hash with the key may stay`);
          for (const code of codes) for (const form of [code, code.replaceAll('-', ''), code.toLowerCase()]) assert.ok(!t.includes(form), `the code is in ${where}`);
        }
        const kept = (await sql(c.url, "SELECT code FROM wb_people WHERE name = 'Guest'")).map((r) => r.code).sort();
        assert.deepEqual(kept, codes.slice(0, 2).map(sha).sort());
      });
    } finally { Object.assign(console, real); }
  });

  // ---------- which addresses ----------

  const long = (n) => { const tail = `@${'d'.repeat(60)}.${'e'.repeat(60)}.${'f'.repeat(60)}.example`; return 'a'.repeat(n - tail.length) + tail; }; // exactly n characters
  test('what is not one plain address gets 400: nothing is sent, stored or counted', () => world(async (s, c) => {
    await invited(s); const was = await dump(c.url), headers = { 'x-real-ip': newIp() };
    const bad = [undefined, null, 7, true, {}, [], ['a@b.example'], '', '   ', 'a', 'a.b.example', '@b.example', 'a@', 'a@localhost', 'a@@b.example', 'a@b@c.example',
      'a b@c.example', 'a@b .example', 'a\t@b.example', 'a@b.example,c@d.example', 'a@b.example;c@d.example', 'a@b.example c@d.example', '"a"@b.example', '<a@b.example>', 'Ann <a@b.example>',
      'a@b.example\nBcc: c@d.example', 'a@b.example\r\nBcc: c@d.example', 'a\u0000@b.example', 'a@b\u0007.example', 'a\u007f@b.example', long(255), long(5000)];
    for (const email of bad) { const r = await signup(s, email, { headers }), what = JSON.stringify(email)?.slice(0, 60); assert.equal(r.status, 400, `${what}: ${r.text}`); assert.equal(r.d.error.code, 'bad', what); }
    for (const raw of ['', '{', 'null', '"a@b.example"', '["a@b.example"]', 'email=a@b.example']) { const r = await s.call('/v1/signup', { raw, headers }); assert.equal(r.status, 400, `${raw}: ${r.text}`); assert.equal(r.d.error.code, 'bad', raw); }
    assert.equal(c.sent.length, 0); assert.deepEqual(await dump(c.url), was);
    for (let i = 0; i < 10; i++) accepted(await signup(s, newMail(), { headers })); // all ten of this IP are left
  }));

  test('usable addresses are taken: spaces around are cut, and 254 characters are not too many', () => world(async (s, c) => {
    assert.equal(long(254).length, 254);
    for (const [typed, to] of [['  ann@post.example ', 'ann@post.example'], ['a.b+tag_1-x@mail.post.example', 'a.b+tag_1-x@mail.post.example'], ['1@2.example', '1@2.example'], [long(254), long(254)], [` ${long(254)} `, long(254)]]) {
      accepted(await signup(s, typed)); assert.equal(typeof c.sent.at(-1).to, 'string'); assert.equal(c.sent.at(-1).to.toLowerCase(), to);
    }
  }));

  test('a page of a strange website may not ask; the pages of this server and of the owner may', () => world(async (s, c) => {
    const ask = (origin) => signup(s, newMail(), { headers: { 'x-real-ip': newIp(), origin } });
    fault(await ask('https://evil.example'), 403); assert.equal(c.sent.length, 0);
    for (const origin of [O, PAGES]) { const r = await ask(origin); accepted(r); assert.equal(r.head.get('access-control-allow-origin'), origin); }
    assert.equal(c.sent.length, 2); assert.equal(await people(c), 2);
  }));

  // ---------- limits ----------

  test('3 codes in any 24 hours for one address, in whatever case; a refused request sends, stores and counts nothing', () => world(async (s, c) => {
    accepted(await signup(s, 'Ann@Post.Example')); c.at(HOUR); accepted(await signup(s, 'ann@post.example')); c.at(2 * HOUR); accepted(await signup(s, ' ANN@POST.EXAMPLE '));
    const was = await dump(c.url);
    for (const h of [2, 12, 23]) { c.at(h * HOUR); fault(await signup(s, 'aNN@post.example'), 429, 'rate_limited'); }
    c.at(DAY - 1); fault(await signup(s, 'ann@post.example'), 429, 'rate_limited');
    assert.equal(c.sent.length, 3); assert.deepEqual(await dump(c.url), was); accepted(await signup(s, 'ben@post.example'));
    // the first of the three is older than 24 hours now, the others are not: the window moves, it does not start again
    c.at(DAY + SEC); accepted(await signup(s, 'ann@post.example')); fault(await signup(s, 'ann@post.example'), 429, 'rate_limited');
    c.at(DAY + HOUR + SEC); accepted(await signup(s, 'ann@post.example')); fault(await signup(s, 'ann@post.example'), 429, 'rate_limited');
  }));

  test('10 codes in any 24 hours for one IP: x-real-ip, else the first of x-forwarded-for, else one bucket for all', () => world(async (s, c) => {
    const [one, two] = [newIp(), newIp()], ways = {
      'x-real-ip': (i) => ({ 'x-real-ip': one, 'x-forwarded-for': `${newIp()}, 192.0.2.${i}` }),
      'x-forwarded-for': (i) => ({ 'x-forwarded-for': `${two}, 192.0.2.${i}` }),
      'no header': () => ({}),
    };
    for (const [what, headers] of Object.entries(ways)) {
      for (let i = 0; i < 10; i++) { const r = await signup(s, newMail(), { headers: headers(i) }); assert.equal(r.status, 200, `${what}, ${i + 1}: ${r.text}`); }
      const n = c.sent.length; for (let i = 0; i < 2; i++) fault(await signup(s, newMail(), { headers: headers(10 + i) }), 429, 'rate_limited');
      assert.equal(c.sent.length, n, what);
    }
    accepted(await signup(s, newMail())); // another IP is free
    c.at(DAY + SEC); for (const headers of Object.values(ways)) accepted(await signup(s, newMail(), { headers: headers(0) }));
  }));

  test('a request that one limit refuses does not count for the other', () => world(async (s) => {
    const headers = { 'x-real-ip': newIp() }, full = newMail(), late = newMail();
    for (let i = 0; i < 3; i++) accepted(await signup(s, full, { headers }));
    for (let i = 0; i < 9; i++) fault(await signup(s, full, { headers }), 429); // the address: not for the IP
    for (let i = 0; i < 7; i++) accepted(await signup(s, newMail(), { headers }));
    for (let i = 0; i < 4; i++) fault(await signup(s, late, { headers }), 429); // the IP: not for the address
    for (let i = 0; i < 3; i++) accepted(await signup(s, late)); fault(await signup(s, late), 429);
  }));

  test('many requests at the same moment on two instances do not pass the limit of an address or of an IP', () => world(async (_, c) => {
    const email = newMail(), a = await times(16, (i) => signup(c.all[i % 2], email)); assert.deepEqual(tally(a), { 200: 3, 429: 13 }); assert.equal(c.sent.length, 3); assert.equal(await people(c), 3);
    const headers = { 'x-real-ip': newIp() }, b = await times(24, (i) => signup(c.all[i % 2], newMail(), { headers })); assert.deepEqual(tally(b), { 200: 10, 429: 14 }); assert.equal(c.sent.length, 13); assert.equal(await people(c), 13);
  }, { n: 2 }));

  test('100 codes in any 24 hours for the server, also at the same moment on two instances; the codes are random and easy to read', () => world(async (s, c) => {
    const all = await times(115, (i) => signup(c.all[i % 2], newMail())); assert.deepEqual(tally(all), { 200: 100, 429: 15 }); assert.equal(c.sent.length, 100); assert.equal(await people(c), 100);
    c.at(12 * HOUR); const late = newMail(); for (let i = 0; i < 4; i++) fault(await signup(s, late), 429, 'rate_limited'); assert.equal(c.sent.length, 100);
    c.at(DAY + SEC); for (let i = 0; i < 3; i++) accepted(await signup(s, late));
    const codes = c.sent.slice(0, 100).map(codeIn), n = {}; assert.equal(new Set(codes).size, 100);
    for (const x of codes.join('').replaceAll('-', '')) n[x] = (n[x] ?? 0) + 1;
    assert.ok(Object.keys(n).length >= 30, `only ${Object.keys(n).length} different symbols in 1600`);
    for (const [x, y] of ['O0', 'I1']) assert.ok(!(n[x] && n[y]), `${x} and ${y} look the same`);
    for (const [x, k] of Object.entries(n)) assert.ok(k < 2 * 1600 / 30, `${x} comes ${k} times in 1600`); // about 50 are usual
  }, { n: 2 }));

  test('mail that is not sent: 502, no code that works, no person; the attempt counts', () => world(async (s, c) => {
    const email = newMail(); c.mail.fail = () => new Error('the mail service is away');
    for (let i = 0; i < 3; i++) { const r = await signup(s, email); fault(r, 502, 'failed'); const code = codeIn(c.sent[i]); assert.ok(!r.text.includes(code)); fault(await me(s, { code }), 401); assert.equal(await people(c), 0); }
    c.mail.fail = null; fault(await signup(s, email), 429, 'rate_limited'); assert.equal(c.sent.length, 3);
    accepted(await signup(s, newMail())); assert.equal(await people(c), 1);
  }));

  // ---------- off ----------

  test('without a way to send mail, or without a good ADMIN_TOKEN, sign-up is off', () => world(async (s, c) => {
    const off = { 'no mail': { MAIL: undefined }, 'MAIL is not a function': { MAIL: 'yes' }, 'no ADMIN_TOKEN': { ADMIN_TOKEN: undefined }, 'an empty ADMIN_TOKEN': { ADMIN_TOKEN: '' }, 'ADMIN_TOKEN of 23': { ADMIN_TOKEN: 'x'.repeat(23) } };
    accepted(await signup(s, newMail())); const was = await dump(c.url);
    for (const [what, env] of Object.entries(off)) {
      const o = await c.open(env), r = await o.call('/v1/signup'); assert.equal(r.status, 200, what); assert.deepEqual(r.d, { on: false }, what);
      assert.equal((await signup(o, newMail())).status, 404, what);
    }
    assert.equal(c.sent.length, 1); assert.deepEqual(await dump(c.url), was);
    const ok = await c.open({ ADMIN_TOKEN: 'x'.repeat(24) }); assert.deepEqual((await ok.call('/v1/signup')).d, { on: true, hours: 24 });
  }));

  test('SMTP_URL alone turns sign-up on; a mail server that does not answer is a 502 without a person', () => world(async (s, c) => {
    assert.deepEqual((await s.call('/v1/signup')).d, { on: true, hours: 24 });
    fault(await signup(s, newMail()), 502, 'failed'); assert.equal(await people(c), 0); assert.equal(c.sent.length, 0);
  }, { env: { MAIL: undefined, SMTP_URL: 'smtp://user%40post.example:secret@127.0.0.1:1' } }));

  // ---------- the end after 24 hours ----------

  test('at exactly 24 hours the code, the connector key and everything of OAuth stop, before any sweep and on every instance', () => world(async (s, c) => {
    const [, b] = c.all, g = await guest(s, c), friend = await invited(s), client = await register(s); await put(s, g, 'mine');
    const key = await connectorKey(s, g), friendKey = await connectorKey(s, friend);
    c.at(DAY - 30 * MIN); const one = await connect(s, g, client), two = await connect(s, g, client);
    c.at(DAY - 30 * SEC); const [soon, waiting] = [await approve(s, g, client), await approve(s, g, client)], open = await start(s, client), friendOpen = await approve(s, friend, client);
    c.at(DAY - 1); // the last millisecond: all of it works
    for (const i of c.all) { assert.equal((await me(i, g)).status, 200); assert.equal(await mcp(i, key), 200); assert.equal(await mcp(i, one.access), 200); }
    const three = tokens(await refresh(s, two), client), four = tokens(await exchange(s, soon), client); assert.equal(await mcp(s, three.access), 200); assert.equal(await mcp(s, four.access), 200);
    assert.equal((await s.call(`/v1/oauth/request/${open.id}`, { bearer: g.code })).status, 200);
    c.at(DAY);
    for (const i of c.all) {
      const no = await me(i, g), never = await me(i, { code: 'ABCD-EFGH-JKMN-PQRS' }); fault(no, 401); assert.deepEqual(no.d, never.d, 'the answer is as for a code that never was');
      for (const p of ['/v1/closet', '/v1/inbox', '/v1/connector', `/v1/oauth/request/${open.id}`]) fault(await i.call(p, { bearer: g.code }), 401);
      for (const t of [key, one.access, three.access, four.access]) assert.equal(await mcp(i, t), 401);
    }
    fault(await s.call(`/v1/oauth/request/${open.id}`, { bearer: g.code, json: { allow: true } }), 401); fault(await s.call('/v1/connector', { bearer: g.code, json: {} }), 401);
    for (const t of [one, three, four]) invalid(await refresh(b, t)); invalid(await exchange(b, waiting));
    // the friend goes on, with a code of the same age
    assert.equal((await me(b, friend)).status, 200); assert.equal(await mcp(b, friendKey), 200); assert.equal(await mcp(b, tokens(await exchange(b, friendOpen), client).access), 200);
  }, { n: 2 }));

  test('no money is taken for a code that ends while its request arrives', async () => {
    const ai = await fakeAI();
    try {
      await world(async (s, c) => {
        const g = await guest(s, c), json = { text: 'hello' }; c.at(DAY - 1);
        const before = await s.call('/v1/ai', { bearer: g.code, json }); assert.equal(before.status, 200, before.text); assert.equal(ai.seen.length, 1);
        const late = lateBody(json, () => c.at(DAY)); fault(await s.call('/v1/ai', { method: 'POST', bearer: g.code, raw: late.raw }), 401);
        assert.ok(late.ran()); assert.equal(ai.seen.length, 1, 'the AI was asked for a person who has ended');
      }, { ai: ai.url, env: { SIGNUP_LIMIT: '1' } });
    } finally { ai.close(); }
  });

  // ---------- the sweep ----------

  for (const how of ['GET /v1/sweep', 'the next sign-up']) test(`${how} removes everything of an ended guest, and nothing of invited people or of a guest who has time left`, () => world(async (s, c) => {
    const run = () => (how === 'the next sign-up' ? guest(s, c) : sweep(s)), client = await register(s);
    const ended = await guest(s, c), friend = await invited(s); const his = await fill(s, friend, client); await fill(s, ended, client);
    c.at(HOUR); const live = await guest(s, c), hers = await fill(s, live, client), stay = () => Promise.all([friend, live].map((w) => rowsOf(c.url, w.id)));
    full(await rowsOf(c.url, ended.id), 'the ended guest'); full(await rowsOf(c.url, friend.id), 'the friend'); full(await rowsOf(c.url, live.id), 'the live guest');
    c.at(DAY - 1); await run(); for (const t of ['wb_people', 'wb_connectors', 'wb_grants', 'wb_doc', 'wb_pics', 'wb_inbox']) assert.ok((await rowsOf(c.url, ended.id))[t].length, `${t} was emptied too early`);
    const was = await stay(); c.at(DAY); await run();
    assert.deepEqual(await rowsOf(c.url, ended.id), NOTHING);
    // codes and tokens that ran out may go at any time; all else is as it was
    const now = await stay(); for (const x of [...was, ...now]) { delete x.wb_codes; delete x.wb_tokens; } assert.deepEqual(now, was);
    for (const [who, has] of [[friend, his], [live, hers]]) {
      assert.equal((await me(s, who)).status, 200); assert.equal(await mcp(s, has.key), 200); assert.equal(await mcp(s, tokens(await refresh(s, has.app), client).access), 200);
      assert.equal((await s.call('/v1/closet', { bearer: who.code })).d.profile.me.tag, `closet of ${who.id}`);
    }
    fault(await me(s, ended), 401);
  }));

  test('after a sweep the database is as it was before the guests: also the hashes of addresses and IPs are gone', () => world(async (s, c) => {
    const friend = await invited(s); await put(s, friend, 'his'); const was = await dump(c.url);
    for (let i = 0; i < 3; i++) await put(s, await guest(s, c), 'hers'); c.mail.fail = () => new Error('away'); fault(await signup(s, newMail()), 502); c.mail.fail = null;
    const during = await dump(c.url); assert.notDeepEqual(during, was); c.at(DAY - 1); await sweep(s); assert.deepEqual(await dump(c.url), during);
    c.at(DAY + SEC); const quiet = await c.open({ MAIL: undefined }); await sweep(quiet); // also when sign-up was turned off since
    assert.deepEqual(await dump(c.url), was); await sweep(s); await sweep(s); assert.deepEqual(await dump(c.url), was);
  }));

  test('sweeps and sign-ups at the same moment on two instances do not disturb each other', () => world(async (s, c) => {
    const old = []; for (let i = 0; i < 4; i++) { const g = await guest(s, c); await put(s, g, 'old'); old.push(g); } c.at(DAY + SEC);
    const all = await times(40, (i) => (i % 4 < 2 ? c.all[i % 2].call('/v1/sweep') : signup(c.all[i % 2], newMail()))); assert.deepEqual(tally(all), { 200: 40 });
    for (const g of old) assert.deepEqual(await rowsOf(c.url, g.id), NOTHING); assert.equal(await people(c), 20);
  }, { n: 2 }));

  test('a write that arrives while the sweep removes its person leaves nothing behind after the next sweep', () => world(async (s, c) => {
    const [, b] = c.all, friend = await invited(s), client = await register(s); await fill(s, friend, client);
    const writes = {
      closet: async (g, raw) => s.call('/v1/closet', { method: 'PUT', bearer: g.code, raw }),
      picture: async (g, raw) => s.call('/v1/pics/p1', { method: 'PUT', bearer: g.code, raw }),
      inbox: async (g, raw) => s.call('/mcp', { method: 'POST', bearer: g.key, raw }),
    }, bodies = { closet: { rev: 0, profile: profile('late'), pics: [] }, picture: PIC, inbox: COAT };
    let at = 0;
    for (const [what, write] of Object.entries(writes)) {
      c.at(at); const g = await guest(s, c); g.key = await connectorKey(s, g); at += DAY; const end = at;
      const late = lateBody(bodies[what], async () => { c.at(end); await sweep(b); }), r = await write(g, late.raw);
      assert.ok(late.ran(), what); assert.ok(r.status < 500, `${what}: ${r.text}`);
      at += MIN; c.at(at); await sweep(b); assert.deepEqual(await rowsOf(c.url, g.id), NOTHING, what);
    }
    const his = await rowsOf(c.url, friend.id); for (const t of ['wb_people', 'wb_doc', 'wb_pics', 'wb_inbox']) assert.equal(his[t].length, 1, t);
  }, { n: 2 }));

  // ---------- the owner ----------

  test('the owner sees until when a guest stays, and can remove one; invited people have no until', () => world(async (s, c) => {
    const friend = await invited(s), g = await guest(s, c); c.at(HOUR); const h = await guest(s, c), list = await listed(s), of = (w) => list.find((p) => p.id === w.id);
    assert.equal(list.length, 3); assert.strictEqual(of(g).until, c.T0 + DAY); assert.strictEqual(of(h).until, c.T0 + HOUR + DAY); assert.equal(of(g).name, 'Guest'); assert.ok(!('until' in of(friend)));
    const m = await me(s, friend); assert.equal(m.status, 200); assert.ok(!('until' in m.d)); assert.equal(m.d.name, friend.name);
    await put(s, g, 'mine'); const key = await connectorKey(s, g), remove = () => s.call(`/admin/people/${g.id}`, { method: 'DELETE', bearer: ADMIN });
    fault(await s.call(`/admin/people/${g.id}`, { method: 'DELETE', bearer: h.code }), 401);
    assert.equal((await remove()).status, 200); fault(await me(s, g), 401); assert.equal(await mcp(s, key), 401); fault(await remove(), 404);
    await sweep(s); assert.deepEqual(await rowsOf(c.url, g.id), NOTHING); assert.deepEqual((await listed(s)).map((p) => p.id).sort(), [friend.id, h.id].sort());
  }));

  test('SIGNUP_LIMIT is the monthly limit of a guest in dollars; without it a guest spends nothing', () => world(async (s, c) => {
    for (const [value, limit] of [[undefined, 0], ['0', 0], ['0.25', 0.25], ['3', 3]]) {
      const i = await c.open({ SIGNUP_LIMIT: value }), g = await guest(i, c); assert.strictEqual((await me(i, g)).d.limit, limit, String(value)); assert.strictEqual((await listed(i)).find((p) => p.id === g.id).limit, limit, String(value));
    }
  }));

  // ---------- a database that is in use ----------

  // the tables for AI apps at commit 2d16a23, copied from server/src/pg.mjs; schema-b106dc1.sql has the others
  const OAUTH = `CREATE TABLE wb_clients (id text PRIMARY KEY, secret text, method text NOT NULL, name text NOT NULL, uris text NOT NULL, made bigint NOT NULL);
    CREATE TABLE wb_requests (id text PRIMARY KEY, client text NOT NULL, uri text NOT NULL, state text, challenge text NOT NULL, resource text NOT NULL, expires bigint NOT NULL);
    CREATE TABLE wb_codes (code text PRIMARY KEY, client text NOT NULL, person text NOT NULL, uri text NOT NULL, challenge text NOT NULL, resource text NOT NULL, expires bigint NOT NULL, gid text);
    CREATE TABLE wb_grants (id text PRIMARY KEY, person text NOT NULL, client text NOT NULL, name text NOT NULL, uri text NOT NULL, resource text NOT NULL, made text NOT NULL, used text, expires bigint NOT NULL);
    CREATE INDEX wb_grants_person ON wb_grants (person);
    CREATE TABLE wb_tokens (hash text PRIMARY KEY, kind text NOT NULL, gid text NOT NULL, person text NOT NULL, expires bigint NOT NULL, replaced bigint);
    CREATE INDEX wb_tokens_gid ON wb_tokens (gid);`;
  for (const version of ['2d16a23', 'b106dc1']) test(`a database of ${version} gains guests with two instances starting at once; the people in it do not end`, async () => {
    const url = await database(), who = { id: '00000000-0000-4000-8000-000000000001', code: 'old-access-code-of-before' }, key = 'old-connector-key-of-before', app = { client: 'old-client', refresh: 'old-refresh-token-of-before' }, oauth = version === '2d16a23';
    await sql(url, await readFile(new URL('./schema-b106dc1.sql', import.meta.url), 'utf8'));
    await sql(url, 'INSERT INTO wb_people (id, code, name, monthly, made) VALUES ($1, $2, $3, 3000000, $4)', [who.id, sha(who.code), 'Old friend', '2026-12-01T00:00:00.000Z']);
    await sql(url, 'INSERT INTO wb_spent VALUES ($1, $2, 1234, 1)', [who.id, new Date().toISOString().slice(0, 7)]);
    await sql(url, 'INSERT INTO wb_connectors (person, code, made) VALUES ($1, $2, $3)', [who.id, sha(key), '2026-12-01T00:00:00.000Z']);
    await sql(url, 'INSERT INTO wb_doc VALUES ($1, 7, $2)', [who.id, JSON.stringify(profile('old'))]);
    await sql(url, "INSERT INTO wb_pics VALUES ($1, 'p1', '0123456789abcdef', '{}')", [who.id]); await sql(url, 'INSERT INTO wb_inbox (person, body) VALUES ($1, $2)', [who.id, '{"wearabouts":1}']);
    if (oauth) {
      await sql(url, OAUTH); const far = Date.now() + 50 * DAY;
      await sql(url, "INSERT INTO wb_clients VALUES ($1, NULL, 'none', 'Old app', $2, $3)", [app.client, JSON.stringify([CB]), Date.now()]);
      await sql(url, "INSERT INTO wb_grants (id, person, client, name, uri, resource, made, expires) VALUES ('g1', $1, $2, 'Old app', $3, $4, '2026-12-01T00:00:00.000Z', $5)", [who.id, app.client, CB, `${O}/mcp`, far]);
      await sql(url, "INSERT INTO wb_tokens (hash, kind, gid, person, expires) VALUES ($1, 'r', 'g1', $2, $3)", [sha(app.refresh), who.id, far]);
    }
    const c = await cluster({ n: 2, url }), [a, b] = c.all;
    try {
      const first = await Promise.all([signup(a, newMail()), signup(b, newMail()), me(a, who), me(b, who)]); assert.deepEqual(first.map((r) => r.status), [200, 200, 200, 200], first.map((r) => r.text).join('\n'));
      for (const m of first.slice(2)) { assert.equal(m.d.name, 'Old friend'); assert.equal(m.d.limit, 3); assert.equal(m.d.spent, 0.001234); assert.ok(!('until' in m.d)); }
      assert.deepEqual(await sql(url, "SELECT data_type, is_nullable FROM information_schema.columns WHERE table_name = 'wb_people' AND column_name = 'expires'"), [{ data_type: 'bigint', is_nullable: 'YES' }]);
      assert.strictEqual((await sql(url, 'SELECT expires FROM wb_people WHERE id = $1', [who.id]))[0].expires, null);
      // the step is done: an instance that starts now alters nothing, so it does not wait for a writer that is at work
      const writer = new pg.Client({ connectionString: url }); await writer.connect(); let late;
      try {
        await writer.query('BEGIN'); await writer.query(`LOCK TABLE ${Object.keys(await dump(url)).join(', ')} IN ROW EXCLUSIVE MODE`); const fresh = await c.open();
        const r = await Promise.race([me(fresh, who), new Promise((_, no) => { late = setTimeout(() => no(new Error('a new instance waited for a writer')), 5000); })]); assert.equal(r.status, 200, r.text);
      } finally { clearTimeout(late); await writer.query('ROLLBACK'); await writer.end(); }
      c.at(40 * DAY); await sweep(a); assert.deepEqual((await listed(b)).map((p) => p.id), [who.id], 'the two guests are gone, the friend is not');
      assert.equal((await me(b, who)).status, 200); assert.equal(await mcp(a, key), 200); if (oauth) assert.equal(await mcp(b, tokens(await refresh(a, app), app.client).access), 200);
      const d = (await b.call('/v1/closet', { bearer: who.code })).d; assert.strictEqual(d.rev, 7); assert.equal(d.profile.me.tag, 'old'); assert.deepEqual(d.pics, [{ id: 'p1', sum: '0123456789abcdef' }]);
      assert.equal((await a.call('/v1/inbox', { bearer: who.code })).d.items.length, 1);
    } finally { await c.stop(); }
  });
});
