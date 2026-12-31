// Requests that wait in Wearabouts until the person's own AI picks them up. Run in server/: node --test test/requests.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { free, settings } from './boot.mjs';
import '../../public/wearabouts/js/merge.js';
import '../../public/wearabouts/js/shopkit.js';

const O = 'https://wear.example', T0 = Date.now(), HOUR = 36e5, DAY = 864e5;
const NONE = { requests: [], how: 'Nothing is waiting. Stop here, and do not write to the person.' };
let base = process.env.TEST_DATABASE_URL, embedded, dir, made, url, app, ips = 0;
async function sql(at, text, values) { const c = new pg.Client({ connectionString: at }); await c.connect(); try { return (await c.query(text, values)).rows; } finally { await c.end(); } }
before(async () => {
  if (!base) {
    const { default: EmbeddedPostgres } = await import('embedded-postgres');
    dir = await mkdtemp(path.join(tmpdir(), 'gf-requests-pg-')); const port = await free();
    embedded = new EmbeddedPostgres({ databaseDir: path.join(dir, 'data'), user: 'postgres', password: 'pw', port, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: () => {} });
    await embedded.initialise(); await embedded.start(); base = `postgres://postgres:pw@127.0.0.1:${port}/postgres`;
  }
  made = `gf_r_${randomBytes(6).toString('hex')}`; await sql(base, `CREATE DATABASE ${made}`); const u = new URL(base); u.pathname = `/${made}`; url = u.href;
  const { createServer } = await import('../src/node.mjs');
  app = await createServer({ env: { ...settings('http://127.0.0.1:1'), NOW: () => T0 }, connectionString: url });
});
after(async () => {
  if (app) await app.close();
  if (embedded) await embedded.stop(); else if (made) await sql(base, `DROP DATABASE IF EXISTS ${made} WITH (FORCE)`);
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5 });
});

async function call(at, { method, bearer, json } = {}) {
  const r = await app.fetch(new Request(O + at, { method: method ?? (json !== undefined ? 'POST' : 'GET'), body: json === undefined ? undefined : JSON.stringify(json), headers: { 'x-real-ip': `10.7.${++ips % 250}.1`, 'content-type': 'application/json', ...(bearer ? { authorization: `Bearer ${bearer}` } : {}) } }));
  const text = await r.text(); return { status: r.status, text, d: text ? JSON.parse(text) : null };
}
// a new guest with a connector key. asks === undefined: no closet was ever saved
async function person(asks) {
  const s = await call('/v1/start', { method: 'POST' }); assert.equal(s.status, 200, s.text); const code = s.d.code;
  const c = await call('/v1/connector', { bearer: code, json: {} }); assert.equal(c.status, 200, c.text); const key = c.d.key;
  let rev = 0;
  const p = {
    id: async () => (await sql(url, 'SELECT id FROM wb_people WHERE code = $1', [createHash('sha256').update(code).digest('hex')]))[0].id,
    async put(list) { const r = await call('/v1/closet', { method: 'PUT', bearer: code, json: { rev, profile: { v: 3, units: 'cm', me: { name: 'Sam', pieces: [], ...(list === null ? {} : { asks: list }) } }, pics: [] } }); assert.equal(r.status, 200, r.text); rev = r.d.rev; },
    rpc: async (method, params) => { const r = await call('/mcp', { bearer: key, json: { jsonrpc: '2.0', id: 1, method, params } }); assert.equal(r.status, 200, r.text); return r.d; },
    async tool(name, args = {}) { const d = await p.rpc('tools/call', { name, arguments: args }); assert.ok(d.result, `${name}: ${JSON.stringify(d.error)}`); return d.result; },
    async ok(name, args) { const r = await p.tool(name, args); assert.equal(r.isError, false, `${name}: ${r.content[0].text}`); return r.structuredContent; },
    // an error that the AI can read and act on
    async no(name, args) { const r = await p.tool(name, args); assert.equal(r.isError, true, `${name} ${JSON.stringify(args)} was not refused`); assert.notEqual(r.content[0].text, 'This did not work. Try again.'); return r.content[0].text; },
    waiting: () => p.ok('get_requests'),
    ids: async () => (await p.waiting()).requests.map((x) => x.request_id).sort(),
    inbox: async () => { const r = await call('/v1/inbox', { bearer: code }); assert.equal(r.status, 200, r.text); return r.d.items; },
    taken: async (n) => { const r = await call('/v1/inbox', { bearer: code, json: { taken: n } }); assert.equal(r.status, 200, r.text); },
  };
  if (asks !== undefined) await p.put(asks);
  return p;
}
const ask = (id, more = {}) => ({ id, want: 'A warm coat', sites: '', place: '', budget: '', sizes: '', at: T0 - HOUR, ...more });
const day = (at) => new Date(at).toISOString().slice(0, 10);
const COAT = { name: 'Parka', kind: 'layer', url: 'https://www.shop-of-a-test.com/products/parka' };

test('tools/list offers get_requests and close_request, and pick_for_me takes an optional request_id', async () => {
  const p = await person(), tools = (await p.rpc('tools/list')).result.tools, by = Object.fromEntries(tools.map((t) => [t.name, t]));
  assert.equal(tools.filter((t) => t.name === 'get_requests').length, 1); assert.equal(tools.filter((t) => t.name === 'close_request').length, 1);
  assert.equal(by.get_requests.annotations.readOnlyHint, true); assert.deepEqual(Object.keys(by.get_requests.inputSchema.properties ?? {}), []);
  assert.notEqual(by.close_request.annotations.readOnlyHint, true); assert.deepEqual(Object.keys(by.close_request.inputSchema.properties).sort(), ['reason', 'request_id']);
  assert.ok(by.pick_for_me.inputSchema.properties.request_id); assert.deepEqual(by.pick_for_me.inputSchema.required, ['items']);
  for (const name of ['get_closet', 'get_forecast', 'save_outfit', 'add_clothes', 'try_outfit']) assert.ok(by[name], name);
  assert.match((await p.rpc('initialize', { protocolVersion: '2025-06-18' })).result.instructions, /request/i);
});

test('get_requests gives each waiting request, with empty fields left out', async () => {
  const full = ask('rfull001', { want: 'Snow boots', sites: 'shop-of-a-test.com', place: 'Ottawa', budget: 'under 200 CAD', sizes: 'US 9', at: T0 - 2 * DAY }), bare = ask('rbare001', { want: '' });
  const p = await person([full, bare]), r = await p.waiting();
  assert.deepEqual(r.requests.sort((a, b) => a.request_id.localeCompare(b.request_id)), [
    { request_id: 'rbare001', what: 'what would add most to the closet', asked_on: day(bare.at) },
    { request_id: 'rfull001', what: 'Snow boots', asked_on: day(full.at), shops: 'shop-of-a-test.com', deliver_to: 'Ottawa', budget: 'under 200 CAD', sizes: 'US 9' },
  ]);
  assert.equal(typeof r.how, 'string'); assert.ok(r.how.length > 20); assert.notEqual(r.how, NONE.how);
  assert.deepEqual(await p.ids(), ['rbare001', 'rfull001'], 'reading takes nothing away'); assert.deepEqual(await p.inbox(), []);
});

test('get_requests with no closet, no asks or an unreadable list says that nothing is waiting', async () => {
  for (const asks of [undefined, null, [], 'rtext001', 7, { id: 'robj0001' }, [null, 'x', 3, [], {}, [[{}]]]]) assert.deepEqual(await (await person(asks)).waiting(), NONE, JSON.stringify(asks) ?? 'no closet');
});

test('get_requests drops malformed, old, future and duplicate asks', async () => {
  const bad = [null, 'r', 12, [], {}, ask('x1234567'), ask('r12345'), ask('r' + 'a'.repeat(21)), ask('rABCDEF1'), ask('r_bad-id1'), ask(12345678), ask('rnotime1', { at: undefined }), ask('rtexttime', { at: 'yesterday' }),
    ask('rold00001', { at: T0 - 3 * DAY - HOUR }), ask('rfuture01', { at: T0 + DAY + HOUR })];
  const good = ['r' + 'a'.repeat(6), 'r' + 'b'.repeat(20), 'rnearold1', 'rnearnew1'];
  const list = [...bad, ask(good[0]), ask(good[0]), ask(good[1]), ask(good[2], { at: T0 - 3 * DAY + HOUR }), ask(good[3], { at: T0 + DAY - HOUR })];
  assert.deepEqual(await (await person(list)).ids(), [...good].sort());
  const odd = await person([ask('rnested01', { want: { a: { b: 1 } }, sites: ['x'], place: 5, budget: null, sizes: {} }), ask('rplain001')]);
  assert.ok((await odd.ids()).includes('rplain001'), 'nested junk in one ask does not break the others');
});

test('get_requests keeps the newest 5, cuts long texts and removes markup and control characters', async () => {
  const seven = [4, 1, 7, 2, 6, 3, 5].map((h) => ask(`rhour00${h}`, { at: T0 - h * HOUR }));
  assert.deepEqual(await (await person(seven)).ids(), [1, 2, 3, 4, 5].map((h) => `rhour00${h}`));
  const long = (await (await person([ask('rlong0001', { want: 'w'.repeat(1000), sites: 's'.repeat(1000), place: 'p'.repeat(1000), budget: 'b'.repeat(1000), sizes: 'z'.repeat(1000) })])).waiting()).requests[0];
  assert.deepEqual([long.what, long.shops, long.deliver_to, long.budget, long.sizes], ['w'.repeat(400), 's'.repeat(200), 'p'.repeat(60), 'b'.repeat(80), 'z'.repeat(80)]);
  const dirty = '<script>Warm</script>\u0000\r\n\tcoat\u001b';
  const [r] = (await (await person([ask('rmark0001', { want: dirty, sites: dirty, place: dirty, budget: dirty, sizes: dirty })])).waiting()).requests;
  for (const k of ['what', 'shops', 'deliver_to', 'budget', 'sizes']) { assert.doesNotMatch(r[k], /[<>\u0000-\u001f]/, k); assert.match(r[k], /Warm/, k); assert.match(r[k], /coat/, k); }
});

test('GFShop.cleanAsks, which the page uses too, never throws and always gives a list within the rules', () => {
  const clean = globalThis.GFShop.cleanAsks; assert.equal(typeof clean, 'function');
  for (const junk of [undefined, null, 0, 'text', true, {}, { length: 3 }, [null], ['a'], [[[]]], [{ id: {} }], [{ id: 'rjunk0001', at: {} }]]) assert.deepEqual(clean(junk, T0), [], JSON.stringify(junk));
  const values = [undefined, null, 5, '', 'x<y>\n'.repeat(200), {}, [], { toString: 1 }];
  const list = Array.from({ length: 40 }, (_, i) => ({ id: `rprop${String(i % 20).padStart(4, '0')}`, want: values[i % 8], sites: values[(i + 1) % 8], place: values[(i + 2) % 8], budget: values[(i + 3) % 8], sizes: values[(i + 4) % 8], at: T0 - (i % 9) * 12 * HOUR }));
  const out = clean(list, T0); assert.equal(out.length, 5); assert.equal(new Set(out.map((x) => x.id)).size, 5);
  for (const x of out) { assert.ok(T0 - x.at <= 3 * DAY); for (const [k, n] of [['want', 400], ['sites', 200], ['place', 60], ['budget', 80], ['sizes', 80]]) { const v = x[k] ?? ''; assert.equal(typeof v, 'string', k); assert.ok(v.length <= n, k); assert.doesNotMatch(v, /[<>\u0000-\u001f]/, k); } }
  assert.deepEqual(clean(out, T0).map((x) => x.id).sort(), out.map((x) => x.id).sort(), 'the server keeps what the page kept');
});

test('a person never sees, answers or closes the requests of another', async () => {
  const a = await person([ask('ranna0001', { want: 'Secret gift' })]), b = await person([ask('rben00001')]), c = await person();
  assert.deepEqual(await b.ids(), ['rben00001']); assert.deepEqual(await c.waiting(), NONE);
  await b.no('close_request', { request_id: 'ranna0001', reason: 'no' }); assert.deepEqual(await b.inbox(), []);
  await b.ok('pick_for_me', { items: [COAT], request_id: 'ranna0001' });
  const got = await b.inbox(); assert.equal(got.length, 1); assert.equal(got[0].body.picks.ask, undefined);
  assert.deepEqual(await a.inbox(), []); assert.deepEqual(await a.ids(), ['ranna0001']); assert.deepEqual(await b.ids(), ['rben00001']);
});

test('pick_for_me marks the request it answers, and that request no longer waits; otherwise it is as before', async () => {
  const p = await person([ask('rfirst001'), ask('rsecond01')]), outfits = [{ name: 'Cold day', items: [0] }];
  await p.no('pick_for_me', { items: [], request_id: 'rfirst001' }); assert.deepEqual(await p.ids(), ['rfirst001', 'rsecond01'], 'a refused answer closes nothing');
  await p.ok('pick_for_me', { items: [COAT], outfits, wish_list: true, request_id: 'rfirst001' });
  assert.deepEqual((await p.inbox()).map((x) => x.body), [{ wearabouts: 1, picks: { items: [COAT], outfits, wish: true, ask: 'rfirst001' } }]);
  assert.deepEqual(await p.ids(), ['rsecond01'], 'before the app took it');
  for (const more of [{}, { request_id: 'rnosuch01' }, { request_id: 12 }, { request_id: { id: 'rsecond01' } }]) {
    const before = await p.inbox(), r = await p.ok('pick_for_me', { items: [COAT], ...more }); assert.equal(r.added, 1); assert.equal(r.left_out && Object.keys(r.left_out).length, 0);
    assert.deepEqual((await p.inbox()).slice(before.length).map((x) => x.body), [{ wearabouts: 1, picks: { items: [COAT], wish: false } }], JSON.stringify(more));
  }
  assert.deepEqual(await p.ids(), ['rsecond01']);
  await p.ok('pick_for_me', { items: [COAT], request_id: 'rsecond01' }); assert.deepEqual(await p.waiting(), NONE);
});

test('close_request leaves one short line in the inbox, once, for an open request only', async () => {
  const p = await person([ask('rclose001'), ask('rclose002'), ask('rpicked01'), ask('rstale001', { at: T0 - 4 * DAY })]);
  await p.ok('close_request', { request_id: 'rclose001', reason: 'No shop had your size.' });
  assert.deepEqual((await p.inbox()).map((x) => x.body), [{ wearabouts: 1, closed: { id: 'rclose001', reason: 'No shop had your size.' } }]);
  assert.deepEqual(await p.ids(), ['rclose002', 'rpicked01']);
  await p.ok('pick_for_me', { items: [COAT], request_id: 'rpicked01' });
  for (const request_id of ['rclose001', 'rpicked01', 'rstale001', 'rnosuch01', '', 5, undefined]) await p.no('close_request', { request_id, reason: 'again' });
  assert.equal((await p.inbox()).length, 2, 'a refused call leaves nothing');
  await p.ok('close_request', { request_id: 'rclose002', reason: `<b>Sold\nout</b>\u0000${'x'.repeat(500)}` });
  const { reason } = (await p.inbox())[2].body.closed; assert.equal(reason.length, 200); assert.doesNotMatch(reason, /[<>\u0000-\u001f]/); assert.match(reason, /Sold/);
  assert.deepEqual(await p.waiting(), NONE);
  await (await person()).no('close_request', { request_id: 'rclose001', reason: 'no closet' });
});

test('close_request with a full inbox says so, and the request goes on waiting', async () => {
  const p = await person([ask('rfullbox1')]);
  await sql(url, "INSERT INTO wb_inbox (person, body) SELECT $1, '{\"wearabouts\":1}' FROM generate_series(1, 50)", [await p.id()]);
  assert.match(await p.no('close_request', { request_id: 'rfullbox1', reason: 'Nothing found.' }), /inbox is full/i);
  assert.equal((await p.inbox()).length, 50); assert.deepEqual(await p.ids(), ['rfullbox1']);
});

test('after the app removed the ask and took the inbox, nothing waits', async () => {
  const p = await person([ask('rdone0001'), ask('rdone0002')]);
  await p.ok('pick_for_me', { items: [COAT], request_id: 'rdone0001' }); await p.ok('close_request', { request_id: 'rdone0002', reason: 'Nothing found.' });
  const got = await p.inbox(); assert.equal(got.length, 2);
  await p.put([]); await p.taken(got[1].n);
  assert.deepEqual(await p.inbox(), []); assert.deepEqual(await p.waiting(), NONE);
  await p.put([ask('rnext0001')]); assert.deepEqual(await p.ids(), ['rnext0001'], 'a new request waits');
});

test('GFMerge joins asks by id: a removed one stays removed, an added one is kept', () => {
  const [a, b, c, d] = ['rmerge00a', 'rmerge00b', 'rmerge00c', 'rmerge00d'].map((id) => ask(id));
  const ids = (base, mine, theirs) => globalThis.GFMerge(base, mine, theirs).me.asks.map((x) => x.id).sort(), me = (updated, asks) => ({ pieces: [], updated, asks });
  for (const [m, t] of [[2, 3], [3, 2]]) {
    assert.deepEqual(ids(me(1, [a, b]), me(m, [b, c]), me(t, [a, b, d])), [b.id, c.id, d.id], `removed here, ${m} ${t}`);
    assert.deepEqual(ids(me(1, [a, b]), me(m, [a, b, d]), me(t, [b, c])), [b.id, c.id, d.id], `removed there, ${m} ${t}`);
    assert.deepEqual(ids(null, me(m, [a]), me(t, [b])), [a.id, b.id], 'first sync');
  }
  assert.deepEqual(ids(me(1, [a]), me(2, []), me(3, [a])), [], 'the last one removed');
});

test('a page from before the requests leaves the list out: the requests stay; an empty list removes them', async () => {
  const p = await person([ask('rkeep0001')]); await p.put(null); assert.deepEqual(await p.ids(), ['rkeep0001'], 'the old page saved'); await p.put(null); assert.deepEqual(await p.ids(), ['rkeep0001'], 'and once more');
  await p.put([]); assert.deepEqual(await p.ids(), []); await p.put(null); assert.deepEqual(await p.ids(), [], 'removed stays removed');
});

test('an answered request leaves the server when the app takes the inbox, also when the app never syncs again', async () => {
  const p = await person([ask('rdone0001'), ask('rnone0001'), ask('rstay0001')]); await p.ok('pick_for_me', { items: [COAT], request_id: 'rdone0001' }); await p.ok('close_request', { request_id: 'rnone0001', reason: 'Nothing' });
  await p.taken((await p.inbox()).at(-1).n); assert.deepEqual(await p.inbox(), []); assert.deepEqual(await p.ids(), ['rstay0001']);
});
