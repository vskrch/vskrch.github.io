// The sync of js/server.js with js/merge.js, against an invented server: another code never empties the closet on the device.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const H = 'https://wear.example', DAY = 864e5, copy = (x) => JSON.parse(JSON.stringify(x));
const code = ['merge.js', 'server.js'].map((f) => readFileSync(new URL(`../public/wearabouts/js/${f}`, import.meta.url), 'utf8'));
const ann = () => ({ updated: 5, name: 'Ann', pieces: [{ id: 'top.01' }, { id: 'top.02' }] });
// accounts: code -> { rev, profile, pics }. hold(code, method, path): the answer waits for it
function device({ accounts, base, hold = () => null, me = ann(), cuts = {} }) {
  const sent = [], kv = { syncbase: base && copy(base) }, ls = {};
  const w = Object.assign(new EventTarget(), { crypto, TextEncoder, URL, URLSearchParams, AbortSignal, Event, CustomEvent, setTimeout, clearTimeout, console,
    location: { origin: H, hash: '', search: '' }, document: Object.assign(new EventTarget(), { querySelector: () => null, hidden: false }),
    localStorage: { getItem: (k) => ls[k] ?? null, setItem: (k, v) => { ls[k] = v; }, removeItem: (k) => delete ls[k] } });
  w.fetch = async (u, o) => {
    const who = o.headers.authorization.slice(7), p = u.slice(H.length), s = accounts[who]; let out; sent.push(`${who} ${o.method} ${p}`);
    if (p === '/v1/inbox') out = { items: [] };
    else if (o.method === 'GET') out = copy(s);
    else if (p.startsWith('/v1/pics/')) out = { ok: true };
    else if (o.method === 'DELETE') { s.rev++; s.profile = { v: 3, units: 'cm', me: {} }; out = { ok: true }; }
    else { const b = JSON.parse(o.body); if (b.rev !== s.rev) return { ok: false, status: 409, json: async () => ({}) }; s.rev++; s.profile = b.profile; out = { rev: s.rev }; }
    await hold(who, o.method, p); return { ok: true, status: 200, json: async () => out };
  };
  w.GFStore = { get: async (k) => kv[k], set: async (k, v) => { kv[k] = v; }, del: async (k) => { delete kv[k]; }, cleanPic: (x) => x };
  w.GoFigureApp = { state: { me: copy(me), units: 'cm' }, cuts, safe: () => false, editing: () => false, takeProfile: (p) => { w.GoFigureApp.state.me = p.me; }, deliver() {} };
  w.window = w; vm.createContext(w); for (const c of code) vm.runInContext(c, w);
  return { w, kv, sent, me: () => copy(w.GoFigureApp.state.me) };
}
const full = (me = ann()) => ({ rev: 3, profile: { v: 3, units: 'cm', me }, pics: [] }), none = () => ({ rev: 0, profile: null, pics: [] });
const signIn = (d, c, more) => d.w.GFServer.save({ url: H, code: c, name: 'Guest', sync: false, until: Date.now() + DAY, ...more });
const ids = (me) => (me.pieces ?? []).map((p) => p.id).sort();

test('a new code while a sync with the old code runs: the closet stays, and the new account gets it', async () => {
  for (const stage of ['GET /v1/closet', 'GET /v1/inbox']) {
    let free, reached; const wait = new Promise((r) => { free = r; }), there = new Promise((r) => { reached = r; });
    const accounts = { OLD: full(), NEW: none() }, d = device({ accounts, hold: (who, m, p) => { if (who === 'OLD' && `${m} ${p}` === stage) { reached(); return wait; } } });
    signIn(d, 'OLD', { sync: true }); d.kv.syncbase = { me: ann(), units: 'cm', pics: {} };
    d.w.GFSync.now(); await there; signIn(d, 'NEW'); assert.equal(d.w.GFServer.load().sync, true, 'the wish for sync stays'); free();
    assert.equal(await d.w.GFSync.done(5000), true);
    assert.deepEqual(ids(d.me()), ['top.01', 'top.02'], stage); assert.equal(d.me().name, 'Ann');
    assert.deepEqual(ids(accounts.NEW.profile.me), ['top.01', 'top.02'], stage);
    assert.deepEqual(accounts.OLD, full(), 'the old account is not changed');
  }
});

test('a server without a profile, or a base of another account, deletes nothing on the device', async () => {
  const base = { me: ann(), units: 'cm', pics: {} };
  const a = device({ accounts: { X: none() } }); signIn(a, 'X', { sync: true }); a.kv.syncbase = copy(base);
  assert.equal(await a.w.GFSync.done(5000), true); assert.deepEqual(ids(a.me()), ['top.01', 'top.02']);
  // the second device of the new account: its server copy has one other piece
  const b = device({ accounts: { X: full({ updated: 6, name: 'Ann', pieces: [{ id: 'bag.01' }] }) } }); signIn(b, 'X', { sync: true }); b.kv.syncbase = { ...copy(base), who: 'another account' };
  assert.equal(await b.w.GFSync.done(5000), true); assert.deepEqual(ids(b.me()), ['bag.01', 'top.01', 'top.02']);
});

test('what another device of the same account deleted is still deleted here', async () => {
  const d = device({ accounts: { X: full({ updated: 6, name: 'Ann', pieces: [{ id: 'top.01' }] }) } }); signIn(d, 'X', { sync: true }); d.kv.syncbase = { me: ann(), units: 'cm', pics: {} };
  assert.equal(await d.w.GFSync.done(5000), true); assert.deepEqual(ids(d.me()), ['top.01']); assert.ok(d.kv.syncbase.who);
});

test('after signing out, deleting everything or another code, a running sync sends nothing more for the old account', async () => {
  const cuts = () => Object.fromEntries(ann().pieces.map((p) => [p.id, { url: 'data:image/png;base64,AAAA', w: 1, h: 1 }]));
  for (const how of ['out', 'delete', 'other']) {
    let free, reached; const wait = new Promise((r) => { free = r; }), there = new Promise((r) => { reached = r; });
    const d = device({ accounts: { OLD: none(), NEW: none() }, cuts: cuts(), hold: (who, m, p) => { if (who === 'OLD' && m === 'PUT' && p.startsWith('/v1/pics/')) { reached(); return wait; } } });
    signIn(d, 'OLD', { sync: true }); d.w.GFSync.now(); await there;
    if (how === 'delete') await d.w.GFServer.call('/v1/closet', { method: 'DELETE' });
    if (how === 'other') signIn(d, 'NEW'); else d.w.GFServer.forget();
    const before = d.sent.filter((x) => x.startsWith('OLD')).length; free();
    for (let i = 0; i < 200 && d.w.GFSync.state.busy; i++) await new Promise((r) => setTimeout(r, 5));
    assert.equal(d.w.GFSync.state.busy, false); assert.deepEqual(d.sent.filter((x) => x.startsWith('OLD')).slice(before), [], how);
    assert.equal(d.w.GFSync.state.err, '', how); assert.deepEqual(ids(d.me()), ['top.01', 'top.02'], how);
    if (how === 'other') assert.ok(d.sent.includes('NEW PUT /v1/closet'));
  }
});

// a server that refuses: status(method, path) -> a status, or 0 to answer as usual
function refuse(d, status, bare) { // bare: an answer that is not from the server itself
  const ok = d.w.fetch;
  d.w.fetch = async (u, o) => { const n = status(o.method, u.slice(H.length)); return n ? { ok: false, status: n, json: async () => (n === 401 && !bare ? { error: { code: 'not_granted', message: 'This access code is not valid.' } } : {}) } : ok(u, o); };
}
const pictures = () => Object.fromEntries(ann().pieces.map((p) => [p.id, { url: 'data:image/png;base64,AAAA', w: 1, h: 1 }]));
const own = (d, c) => d.w.GFServer.save({ url: H, code: c, own: true, sync: true });

test('a picture too large for an own copy stays here, and the rest is synced; for another code the sync fails as before', async () => {
  const accounts = { X: none() }, d = device({ accounts, cuts: pictures() });
  own(d, 'X'); refuse(d, (m, p) => (m === 'PUT' && p === '/v1/pics/top.01' ? 413 : 0));
  assert.equal(await d.w.GFSync.done(5000), true); assert.equal(d.w.GFSync.state.big, true);
  assert.deepEqual(ids(accounts.X.profile.me), ['top.01', 'top.02']); assert.ok(d.sent.includes('X PUT /v1/pics/top.02'));
  assert.deepEqual(Object.keys(d.kv.syncbase.pics), ['top.02']); assert.ok(d.w.GoFigureApp.cuts['top.01']);
  const e = device({ accounts: { X: none() }, cuts: pictures() }); signIn(e, 'X', { sync: true }); refuse(e, (m, p) => (p.startsWith('/v1/pics/') ? 413 : 0));
  assert.equal(await e.w.GFSync.done(5000), false); assert.ok(e.w.GFSync.state.err);
});

test('an own code that the server no longer knows is forgotten at once, the closet stays, and nothing more is sent', async () => {
  const d = device({ accounts: { X: full() } }); own(d, 'X'); let asked = 0; refuse(d, () => { asked++; return 401; });
  assert.equal(await d.w.GFSync.done(5000), false);
  assert.equal(d.w.GFSync.state.err, d.w.GFServer.GONE); assert.equal(d.w.GFServer.load(), null); assert.equal(d.w.GFServer.gone(), true);
  await d.w.GFSync.now(); assert.equal(asked, 1); assert.deepEqual(ids(d.me()), ['top.01', 'top.02']);
  own(d, 'Y'); assert.equal(d.w.GFServer.gone(), false, 'a new code ends the message');
  // another code, not of the page: kept, as before
  const e = device({ accounts: {} }); signIn(e, 'Z', { sync: true }); refuse(e, () => 401);
  assert.equal(await e.w.GFSync.done(5000), false); assert.equal(e.w.GFServer.load().code, 'Z'); assert.equal(e.w.GFServer.gone(), false);
});

test('two presses make one own copy, and a code that is there already is not replaced', async () => {
  const d = device({ accounts: {} }); let made = 0;
  d.w.document.querySelector = () => ({}); d.w.navigator = {}; // the website is the server
  d.w.fetch = async (u, o) => { assert.equal(o.headers.authorization, undefined); made++; return { ok: true, status: 200, json: async () => ({ code: 'NEW' }) }; };
  const [a, b] = await Promise.all([d.w.GFServer.start(true), d.w.GFServer.start(true)]);
  assert.equal(made, 1); assert.equal(a.code, 'NEW'); assert.equal(b.own, true); assert.equal(a.made, true);
  const again = await d.w.GFServer.start(true); assert.equal(made, 1); assert.equal(again.made, undefined);
});

test('a 401 that is not from the server itself does not make the device forget its own code', async () => {
  const d = device({ accounts: { X: full() } }); d.w.GFServer.save({ url: H, code: 'X', own: true, sync: true }); refuse(d, () => 401, true);
  assert.equal(await d.w.GFSync.done(5000), false); assert.equal(d.w.GFServer.load().code, 'X'); assert.deepEqual(ids(d.me()), ['top.01', 'top.02']);
});
