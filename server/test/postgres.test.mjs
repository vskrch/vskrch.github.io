// The server on Node with a real Postgres: npm test. TEST_DATABASE_URL: a server where the user may make databases.
// Without it a temporary Postgres is started (embedded-postgres) and removed at the end. No real AI service is asked.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import dns from 'node:dns';
import http from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { ADMIN, client, fakeAI, free, settings } from './boot.mjs';
import { contract, ONE } from './contract.mjs';

const outside = process.env.TEST_DATABASE_URL;
let base = outside, embedded, dir; const made = [];
before(async () => {
  if (outside) return;
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  dir = await mkdtemp(path.join(tmpdir(), 'gf-pg-')); const port = await free(); let log = '';
  embedded = new EmbeddedPostgres({ databaseDir: path.join(dir, 'data'), user: 'postgres', password: 'pw', port, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'max_connections=300'], onLog: (m) => { log += m; }, onError: (m) => { log += m; } });
  try { await embedded.initialise(); await embedded.start(); } catch (e) { throw new Error(`Postgres did not start: ${e?.message ?? e}\n${log}`); }
  base = `postgres://postgres:pw@127.0.0.1:${port}/postgres`;
});
after(async () => {
  try {
    if (outside) for (const name of made) await admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    else await embedded?.stop();
  } finally { if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5 }); }
});
async function admin(sql) { const c = new pg.Client({ connectionString: base }); await c.connect(); try { await c.query(sql); } finally { await c.end(); } }
// an empty database for each server, as each Worker of the tests has an empty store
async function database() {
  const name = `gf_${randomBytes(6).toString('hex')}`; await admin(`CREATE DATABASE ${name}`); made.push(name);
  const u = new URL(base); u.pathname = `/${name}`; return u.href;
}
// one instance, as one Vercel instance, behind a real port so that the tests talk to it as to the Worker
async function instance(connectionString, env) {
  const { createServer } = await import('../src/node.mjs');
  const app = await createServer({ env: { ...env }, connectionString, max: 5 });
  const web = http.createServer(async (req, res) => {
    try {
      const parts = []; for await (const c of req) parts.push(c);
      const r = await app.fetch(new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(parts) }));
      res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
    } catch (e) { console.error(e); res.writeHead(599).end(); } // fetch must not throw
  });
  await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
  let open = true;
  const close = async () => { if (!open) return; open = false; web.close(); web.closeAllConnections(); await app.close(); };
  return { ...client(`http://127.0.0.1:${web.address().port}`), close };
}
// several instances on one database with one AI service
async function cluster({ vars, answer, n = 2, connectionString } = {}) {
  const ai = await fakeAI(answer), env = settings(ai.url, vars), url = connectionString ?? await database(), all = [];
  const open = async () => { const i = await instance(url, env); all.push(i); return i; };
  const stop = async () => { await Promise.all(all.map((i) => i.close())); ai.close(); };
  try { for (let i = 0; i < n; i++) await open(); } catch (e) { await stop(); throw e; }
  return { all: [...all], open, stop, seen: ai.seen, url };
}
async function boot(o = {}) { const c = await cluster({ ...o, n: 1 }); return { ...c.all[0], seen: c.seen, stop: c.stop }; }

const times = (n, f) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
const tally = (list) => list.reduce((t, r) => ({ ...t, [r.status]: (t[r.status] ?? 0) + 1 }), {});
const near = (a, b) => assert.ok(Math.abs(a - b) < 2e-6, `${a} is not ${b}`);
const rpc = (name, args) => ({ jsonrpc: '2.0', id: 1, method: name ? 'tools/call' : 'tools/list', params: name ? { name, arguments: args } : {} });
const PICTURE = (s) => ({ sum: '0123456789abcdef', pic: { url: `data:image/jpeg;base64,${s.PIXEL}`, w: 1, h: 1 } });
const profile = (tag) => ({ v: 3, units: 'cm', me: { tag, pieces: [] } });
async function key(s, code) { const r = await s.call('/v1/connector', { code, method: 'POST', body: {} }); assert.equal(r.status, 200); return r.d.key; }

// The AI keeps every request open until the others are refused, so that all of them are under way at the same moment
function gate(refusals) {
  let open, no = 0; const wait = new Promise((ok) => { open = ok; }), late = setTimeout(() => open(), 10000); late.unref();
  const done = () => { clearTimeout(late); open(); };
  return { answer: async () => { await wait; }, watch: (p) => p.then((r) => { if (r.status !== 200 && ++no === refusals) done(); return r; }), done };
}

describe('on Postgres', { concurrency: true }, () => {
  contract(boot);

  describe('many instances on one database', { concurrency: true }, () => {
    test('several instances that start together on an empty database all work', async () => {
      for (let round = 0; round < 3; round++) {
        const c = await cluster({ n: 6 });
        try {
          const all = await Promise.all(c.all.map(async (s, i) => [await s.call('/health'), await s.call('/admin/people', { code: ADMIN, body: { name: `p${i}`, monthly: 1 } })]));
          for (const [h, p] of all) { assert.equal(h.status, 200); assert.equal(p.status, 200); }
          const l = (await c.all[0].call('/admin/people', { code: ADMIN })).d.people; assert.deepEqual(l.map((x) => x.name).sort(), ['p0', 'p1', 'p2', 'p3', 'p4', 'p5']);
          for (const [i, [, p]] of all.entries()) assert.equal((await c.all[(i + 1) % 6].call('/v1/closet', { code: p.d.code })).status, 200);
        } finally { await c.stop(); }
      }
    });

    test('12 requests at once over two instances cannot pass the limit of a person', async () => {
      const g = gate(10), c = await cluster({ answer: g.answer });
      try {
        const [a, b] = c.all, p = await a.person('C', 0.2); // each one reserves about 0.082 dollars: two fit
        const all = await times(12, (i) => g.watch((i % 2 ? a : b).call('/v1/ai', { code: p.code, body: { text: 'hello' } })));
        assert.deepEqual(tally(all), { 200: 2, 402: 10 }); assert.equal(c.seen.length, 2);
        near((await b.call('/v1/me', { code: p.code })).d.spent, 2 * ONE);
        assert.equal((await a.call('/admin/people', { code: ADMIN })).d.people[0].calls, 2);
      } finally { g.done(); await c.stop(); }
    });

    test('12 requests at once over two instances cannot pass the limit of the server', async () => {
      const g = gate(10), c = await cluster({ answer: g.answer, vars: { MONTH_LIMIT: '0.2' } });
      try {
        const [a, b] = c.all, people = []; for (let i = 0; i < 4; i++) people.push(await a.person(`p${i}`, 50));
        const all = await times(12, (i) => g.watch((i % 2 ? a : b).call('/v1/ai', { code: people[i % 4].code, body: { text: 'hello' } })));
        assert.deepEqual(tally(all), { 200: 2, 402: 10 }); assert.equal(c.seen.length, 2);
        const l = (await b.call('/admin/people', { code: ADMIN })).d.people; near(l.reduce((n, x) => n + x.spent, 0), 2 * ONE);
      } finally { g.done(); await c.stop(); }
    });

    test('20 AI requests a minute for a person, however many instances answer', async () => {
      const c = await cluster({ vars: { MONTH_LIMIT: '100' } });
      try {
        const [a, b] = c.all, p = await a.person('D', 100), q = await a.person('E', 100);
        const all = await times(30, (i) => (i % 2 ? a : b).call('/v1/ai', { code: p.code, body: { text: 'x' } }));
        assert.deepEqual(tally(all), { 200: 20, 429: 10 }); assert.equal(c.seen.length, 20);
        near((await a.call('/v1/me', { code: p.code })).d.spent, 20 * ONE); // a refused request costs nothing
        assert.equal((await (await c.open()).call('/v1/ai', { code: p.code, body: { text: 'x' } })).status, 429); // a new instance knows it too
        assert.equal((await b.call('/v1/ai', { code: q.code, body: { text: 'x' } })).status, 200);
      } finally { await c.stop(); }
    });

    test('the limits a minute of the shop reader and of the connector hold across instances', async () => {
      const c = await cluster();
      try {
        const [a, b] = c.all, p = await a.person('R', 1), k = await key(a, p.code);
        const shop = await times(70, (i) => (i % 2 ? a : b).call('/v1/shop', { code: p.code, body: { url: 'file:///etc/passwd' } }));
        assert.deepEqual(tally(shop), { 422: 60, 429: 10 });
        const chat = await times(70, (i) => (i % 2 ? a : b).call('/mcp', { code: k, body: rpc() }));
        assert.deepEqual(tally(chat), { 200: 60, 429: 10 });
      } finally { await c.stop(); }
    });

    test('two closet writes from the same version: one wins, the other gets 409 and changes nothing', async () => {
      const c = await cluster();
      try {
        const [a, b] = c.all, p = await a.person('F', 0);
        for (let rev = 0; rev < 10; rev++) {
          for (const id of ['a', 'b']) assert.equal((await a.call(`/v1/pics/${id}`, { code: p.code, method: 'PUT', body: PICTURE(a) })).status, 200);
          const put = (s, id) => s.call('/v1/closet', { code: p.code, method: 'PUT', body: { rev, profile: profile(`${id}${rev}`), pics: [id] } });
          const [x, y] = await Promise.all([put(a, 'a'), put(b, 'b')]);
          assert.deepEqual([x.status, y.status].sort(), [200, 409], `round ${rev}`);
          const won = x.status === 200 ? 'a' : 'b', d = (await b.call('/v1/closet', { code: p.code })).d;
          assert.strictEqual((x.status === 200 ? x : y).d.rev, rev + 1); assert.strictEqual(d.rev, rev + 1);
          assert.deepEqual(d.profile, profile(`${won}${rev}`)); assert.deepEqual(d.pics.map((v) => v.id), [won]);
        }
      } finally { await c.stop(); }
    });

    test('400 pictures and 50 inbox entries for one person, also when they arrive at once on two instances', async () => {
      const c = await cluster();
      try {
        const [a, b] = c.all, p = await a.person('G', 0), put = (s, id) => s.call(`/v1/pics/${id}`, { code: p.code, method: 'PUT', body: PICTURE(s) });
        for (let i = 0; i < 398; i += 20) assert.deepEqual(tally(await times(Math.min(20, 398 - i), (j) => put(j % 2 ? a : b, `s${i + j}`))), { 200: Math.min(20, 398 - i) });
        assert.deepEqual(tally(await times(12, (i) => put(i % 2 ? a : b, `n${i}`))), { 200: 2, 413: 10 });
        assert.equal((await put(b, 's0')).status, 200); // one that is there can still be changed
        assert.equal((await a.call('/v1/closet', { code: p.code })).d.pics.length, 400);
        const k = await key(a, p.code), left = await times(58, (i) => (i % 2 ? a : b).call('/mcp', { code: k, body: rpc('add_clothes', { items: [{ name: `Coat ${i}`, kind: 'layer', colour: '#777777' }] }) }));
        const full = left.filter((r) => r.d.result.isError); assert.equal(full.length, 8); for (const r of full) assert.match(r.d.result.content[0].text, /inbox is full/);
        const box = (await b.call('/v1/inbox', { code: p.code })).d.items; assert.equal(box.length, 50);
        assert.ok(box.every((x, i) => Number.isInteger(x.n) && (!i || x.n > box[i - 1].n)), 'numbers, oldest first');
        await a.call('/v1/inbox', { code: p.code, body: { taken: box[19].n } });
        assert.deepEqual((await b.call('/v1/inbox', { code: p.code })).d.items.map((x) => x.n), box.slice(20).map((x) => x.n));
      } finally { await c.stop(); }
    });

    test('everything is still there after all instances are closed and a new one starts', async () => {
      const c = await cluster();
      try {
        const [a, b] = c.all, p = await a.person('H', 3), o = await a.person('I', 1);
        assert.equal((await a.call('/v1/ai', { code: p.code, body: { text: 'x' } })).status, 200);
        assert.equal((await a.call('/v1/pics/a', { code: p.code, method: 'PUT', body: PICTURE(a) })).status, 200);
        assert.equal((await b.call('/v1/closet', { code: p.code, method: 'PUT', body: { rev: 0, profile: profile('kept'), pics: ['a'] } })).status, 200);
        const k = await key(b, p.code); assert.equal((await a.call('/mcp', { code: k, body: rpc('add_clothes', { items: [{ name: 'Coat', kind: 'layer', colour: '#777777' }] }) })).d.result.isError, false);
        await Promise.all([a.close(), b.close()]);
        const s = await c.open(), me = (await s.call('/v1/me', { code: p.code })).d;
        assert.strictEqual(me.limit, 3); near(me.spent, ONE);
        const d = (await s.call('/v1/closet', { code: p.code })).d; assert.strictEqual(d.rev, 1); assert.deepEqual(d.profile, profile('kept')); assert.deepEqual(d.pics, [{ id: 'a', sum: '0123456789abcdef' }]);
        assert.equal((await s.call('/v1/pics/a', { code: p.code })).d.pic.url, PICTURE(s).pic.url);
        assert.equal((await s.call('/v1/pics/a', { code: o.code })).status, 404); assert.equal((await s.call('/v1/closet', { code: o.code })).d.rev, 0);
        assert.equal((await s.call('/mcp', { code: k, body: rpc() })).status, 200);
        const box = (await s.call('/v1/inbox', { code: p.code })).d.items; assert.equal(box.length, 1); assert.equal(box[0].body.pieces[0].name, 'Coat');
        assert.equal((await s.call('/v1/inbox', { code: p.code, body: { taken: box[0].n } })).status, 200);
        const l = (await s.call('/admin/people', { code: ADMIN })).d.people.find((x) => x.name === 'H'); assert.strictEqual(l.calls, 1); assert.strictEqual(l.limit, 3);
      } finally { await c.stop(); }
    });

    test('a removed person and a replaced or ended connector key stop at once on every instance', async () => {
      const c = await cluster();
      try {
        const [a, b] = c.all, p = await a.person('J', 1), mcp = (k) => b.call('/mcp', { code: k, body: rpc() }).then((r) => r.status);
        const first = await key(a, p.code); assert.equal(await mcp(first), 200);
        const second = await key(a, p.code); assert.equal(await mcp(first), 401); assert.equal(await mcp(second), 200);
        await a.call('/v1/connector', { code: p.code, method: 'DELETE' }); assert.equal(await mcp(second), 401);
        const third = await key(a, p.code); assert.equal(await mcp(third), 200); assert.equal((await b.call(`/mcp/${third}`, { body: rpc() })).status, 200);
        assert.equal((await a.call(`/admin/people/${p.id}`, { code: ADMIN, method: 'DELETE' })).status, 200);
        assert.equal(await mcp(third), 401); assert.equal((await b.call(`/mcp/${third}`, { body: rpc() })).status, 401);
        assert.equal((await b.call('/v1/me', { code: p.code })).status, 401); assert.equal((await b.call('/v1/ai', { code: p.code, body: { text: 'x' } })).status, 401); assert.equal(c.seen.length, 0);
      } finally { await c.stop(); }
    });
  });

  describe('when the database is away', { concurrency: true }, () => {
    test('/health answers 503 with no detail when the database is unreachable', async () => {
      const port = await free(), c = await cluster({ n: 1, connectionString: `postgres://postgres:pw-never-shown@127.0.0.1:${port}/nothing` });
      try {
        const [s] = c.all, h = await s.call('/health'); assert.equal(h.status, 503); assert.deepEqual(h.d, { ok: false });
        const r = await s.call('/v1/me', { code: 'x' }); assert.ok(r.status >= 500, String(r.status));
        const t = JSON.stringify(r.d); for (const secret of ['pw-never-shown', String(port), 'ECONNREFUSED', '127.0.0.1']) assert.ok(!t.includes(secret), t);
      } finally { await c.stop(); }
    });

    const local = !outside || ['127.0.0.1', 'localhost'].includes(new URL(outside).hostname);
    test('/health follows a database that stops and comes back, and the server stays up', { skip: !local && 'needs a local database' }, async () => {
      const real = new URL(await database()), sockets = new Set(); let down = false;
      const proxy = net.createServer((from) => {
        if (down) return from.destroy();
        const to = net.connect(Number(real.port || 5432), real.hostname);
        for (const [x, y] of [[from, to], [to, from]]) { sockets.add(x); x.pipe(y); x.on('error', () => y.destroy()); x.on('close', () => { sockets.delete(x); y.destroy(); }); }
      });
      await new Promise((ok) => proxy.listen(0, '127.0.0.1', ok));
      const via = new URL(real); via.hostname = '127.0.0.1'; via.port = String(proxy.address().port);
      let c;
      try {
        c = await cluster({ n: 1, connectionString: via.href }); const [s] = c.all, p = await s.person('K', 1); assert.equal((await s.call('/health')).status, 200);
        down = true; for (const x of sockets) x.destroy();
        const h = await s.call('/health'); assert.equal(h.status, 503); assert.deepEqual(h.d, { ok: false });
        down = false;
        assert.deepEqual((await s.call('/health')).d, { ok: true }); assert.equal((await s.call('/v1/me', { code: p.code })).status, 200);
      } finally { await c?.stop(); proxy.close(); for (const x of sockets) x.destroy(); }
    });
  });
});

// ---------- shop pages only from the public internet ----------

// names that exist only in this test, so that no internet is needed
const NAMES = { 'shop-private.example.com': ['127.0.0.1'], 'shop-mixed.example.com': ['93.184.215.14', '127.0.0.1'] };
async function withNames(run) {
  const real = dns.lookup, emit = net.Socket.prototype.emit, looked = [];
  dns.lookup = function (host, o, cb) {
    if (typeof o === 'function') { cb = o; o = {}; }
    if (!NAMES[host]) return real.call(this, host, o, cb);
    const list = NAMES[host].map((address) => ({ address, family: 4 })); process.nextTick(() => (o?.all ? cb(null, list) : cb(null, list[0].address, 4)));
  };
  // what a connection was told about its name: an address (it goes there) or an error (it goes nowhere)
  net.Socket.prototype.emit = function (name, ...a) { if (name === 'lookup' && NAMES[a[3]]) looked.push({ host: a[3], refused: !!a[0] }); return emit.call(this, name, ...a); };
  syncBuiltinESMExports();
  try { return await run(looked); } finally { dns.lookup = real; net.Socket.prototype.emit = emit; syncBuiltinESMExports(); }
}

describe('shop pages: only public addresses', () => {
  test('isHome knows the private addresses, and local/ uses the same functions', async () => {
    const { isHome, shopGet } = await import('../src/net.mjs');
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::', '::1', 'fd00::1', 'fe80::1', '64:ff9b::7f00:1', '::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:10.0.0.1']) assert.equal(isHome(ip), true, ip);
    for (const ip of ['1.1.1.1', '172.32.0.1', '100.128.0.1', '93.184.215.14', '2606:4700::1111']) assert.equal(isHome(ip), false, ip);
    const here = await import('../../local/wearabouts.mjs'); assert.equal(here.isHome, isHome); assert.equal(here.shopGet, shopGet);
  });

  test('shopGet makes no connection to a name that leads here', async () => {
    const { shopGet } = await import('../src/net.mjs'); let connections = 0;
    const port = await free(), listeners = [];
    for (const host of ['127.0.0.1', '::1']) { const l = net.createServer((s) => { connections++; s.destroy(); }); await new Promise((ok) => l.once('error', ok).listen(port, host, ok)); listeners.push(l); }
    try {
      await withNames(async () => {
        for (const host of ['localhost', 'shop-private.example.com', 'shop-mixed.example.com']) await assert.rejects(shopGet(`https://${host}:${port}/`, { headers: {}, signal: AbortSignal.timeout(3000) }), /public address/, host);
      });
      assert.equal(connections, 0);
    } finally { for (const l of listeners) l.close(); }
  });

  test('/v1/shop on Node does not connect to a public-looking name with a private address', async () => {
    const s = await boot();
    try {
      const p = await s.person('S', 1);
      await withNames(async (looked) => {
        for (const host of Object.keys(NAMES)) for (const [url, image] of [[`https://${host}/p/shirt-1234567`, false], [`https://${host}/i/shirt.jpg`, true]]) {
          const r = await s.call('/v1/shop', { code: p.code, body: { url, image } }); assert.equal(r.status, 422, url);
        }
        assert.deepEqual([...new Set(looked.map((x) => x.host))].sort(), Object.keys(NAMES).sort(), 'the server looked the names up');
        assert.deepEqual(looked.filter((x) => !x.refused), [], 'no connection was given an address');
        looked.length = 0; await fetch('https://shop-private.example.com/').catch(() => {}); // the control: an unguarded fetch is seen here
        assert.ok(looked.some((x) => !x.refused));
      });
    } finally { await s.stop(); }
  });
});
