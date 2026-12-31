// The stylist that learns: what a thumb teaches, what stays above taste, and whether outfits get closer to a person's taste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const win = { document: { createElement: () => ({ getContext: () => null, style: {} }), documentElement: { style: {} } }, navigator: {}, location: { search: '' }, console, Intl, Date, Math, setTimeout, clearTimeout };
win.window = win; vm.createContext(win);
for (const f of ['data', 'logic', 'kits', 'weather', 'plan', 'days', 'stylist', 'merge']) vm.runInContext(readFileSync(new URL(`../public/wearabouts/js/${f}.js`, import.meta.url), 'utf8'), win, { filename: f });
const { SL: S, SP, GFDays: D, GFStylist: T, GFMerge } = win, plain = (x) => JSON.parse(JSON.stringify(x)), TODAY = '2027-01-04';
let n = 0; const P = (kind, name, hex, o = {}) => S.cleanPiece({ id: '26.' + String(++n).padStart(2, '0'), kind, name, colours: [{ n: 'White', hex, share: 100 }], added: '2026-01-01', ...o });
const fresh = (o = {}) => ({ votes: [], pieces: [], warmth: 0, ...o });
const high = P('top', 'Red high-neck sweater', '#a0182a', { cut: 'knit', neck: 'high', sleeve: 'long' }), crew = P('top', 'Green sweater', '#2f6b3f', { cut: 'knit', neck: 'crew', sleeve: 'long' });
const jeans = P('trousers', 'Blue jeans', '#2b3a55', { cut: 'jeans', cloth: 'Denim' }), shoes = P('shoes', 'White sneakers', '#ffffff', { cut: 'sneaker', hem: 'low' });
const down = (me, items, o = {}) => T.vote(me, { id: o.id || T.keyOf(items), k: 'look', v: -1, f: T.featuresOf(items), ...o }, o.at || TODAY);
const up = (me, items, o = {}) => T.vote(me, { id: o.id || T.keyOf(items), k: 'look', v: 1, f: T.featuresOf(items), ...o }, o.at || TODAY);

test('colour words are plain', () => {
  for (const [hex, name] of [['#1f2a44', 'navy'], ['#ffffff', 'white'], ['#111111', 'black'], ['#888888', 'grey'], ['#a0182a', 'red'], ['#2f6b3f', 'green']]) assert.equal(T.family(hex), name, hex);
});
test('one vote teaches a little and never bans; a few teach clearly; the same thing has one vote', () => {
  const me = fresh(); down(me, [high, jeans]); const one = T.weights(me, TODAY).get('neck:high').v;
  assert.ok(one < 0 && one >= -0.25, String(one)); assert.equal(T.scorer(me, TODAY).strong([high]), false);
  down(me, [high, jeans]); assert.equal(me.votes.length, 1);
  for (let i = 0; i < 4; i++) down(me, [high, jeans], { id: 'x' + i }); assert.ok(T.weights(me, TODAY).get('neck:high').v < -0.45);
  const s = T.scorer(me, TODAY); assert.ok(s.outfit([high, jeans]) < s.outfit([crew, shoes]) && s.outfit([high, jeans]) >= -3);
  assert.match(T.summary(me, TODAY).join(' '), /You turn down (high necks|red).*\(5 times\)/);
});
test('a second press takes the vote back, and the lesson goes with it', () => {
  const me = fresh(); up(me, [crew, jeans]); T.vote(me, { id: T.keyOf([crew, jeans]), v: 0 }, TODAY); assert.equal(me.votes.length, 0); assert.equal(T.weights(me, TODAY).size, 0);
});
test('a reason aims the lesson', () => {
  const at = (why) => { const me = fresh(); down(me, [high, jeans], { why }); const w = T.weights(me, TODAY); return [Math.abs(w.get('c:red')?.v || 0), Math.abs(w.get('neck:high')?.v || 0)]; };
  const [colour, shape] = [at(['colour']), at(['shape'])]; assert.ok(colour[0] > colour[1] * 3, String(colour)); assert.ok(shape[1] > shape[0] * 3, String(shape));
});
test('the wrong item takes the blame', () => {
  const me = fresh(); down(me, [high, jeans], { why: ['item'], one: T.pieceFeatures(high) }); const w = T.weights(me, TODAY); assert.ok(w.get('neck:high').v < 0 && Math.abs(w.get('neck:high').v) > 5 * Math.abs(w.get('cut:trousers:jeans').v), 'the sweater, not the jeans');
});
test('too warm and too cold move the warmth, not the taste; taking the vote back moves it back', () => {
  const me = fresh(); down(me, [high, jeans], { why: ['warm'] }); assert.equal(me.warmth, -1); assert.equal(T.weights(me, TODAY).size, 0);
  down(me, [high, jeans], { why: ['cold'] }); assert.equal(me.warmth, 1); T.vote(me, { id: T.keyOf([high, jeans]), v: 0 }, TODAY); assert.equal(me.warmth, 0);
});
test('old lessons fade and the same occasion counts more', () => {
  const now = fresh(), old = fresh(); down(now, [high]); down(old, [high], { at: '2026-01-04' });
  assert.ok(Math.abs(T.weights(old, TODAY).get('neck:high').v) < Math.abs(T.weights(now, TODAY).get('neck:high').v) / 3);
  const me = fresh(); down(me, [high], { occ: 'office' }); const v = (occ) => T.weights(me, TODAY, occ).get('neck:high').v; assert.ok(v('office') < v('stadium'));
});
test('the diary, the wish list and refused products teach a little, and Forget holds', () => {
  const me = fresh({ pieces: [crew, jeans], diary: [{ id: '2027-01-03', ids: [crew.id, jeans.id] }] }); assert.ok(T.weights(me, TODAY).get('c:green').v > 0);
  T.forget(me, 'c:green', TODAY); assert.equal(T.weights(me, TODAY).get('c:green'), undefined); T.forgetAll(me, TODAY); assert.equal(T.weights(me, TODAY).size, 0); assert.deepEqual(plain(T.summary(me, TODAY)), []);
});
test('broken input is cleaned, old votes are capped and the size is small; the prompt text is short and has no tags', () => {
  const bad = [null, 3, {}, { id: 'a', at: 'today', v: 1, k: 'look' }, { id: 'a b', at: TODAY, v: 1, k: 'look' }, { id: 'ok', at: TODAY, v: 7, k: 'look' }, { id: 'fine', at: TODAY, v: 1, k: 'look', f: ['c:red', '<b>', 4], why: ['colour', 'nope', 'shape', 'fit'], note: 'a <script>x</script> ' + 'y'.repeat(400) }];
  const c = T.cleanVotes(bad); assert.equal(c.length, 1); assert.deepEqual(plain(c[0].f), ['c:red']); assert.deepEqual(plain(c[0].why), ['colour', 'shape']); assert.ok(c[0].note.length <= 200 && !/[<>]/.test(c[0].note)); assert.deepEqual(plain(T.cleanVotes('x')), []);
  const many = Array.from({ length: 500 }, (_, i) => ({ id: 'l:' + i, at: D.addDays('2025-01-01', i), v: 1, k: 'look', f: T.featuresOf([high, jeans, shoes]), note: 'n'.repeat(200) })), kept = T.cleanVotes(many);
  assert.ok(kept.length <= 300 && JSON.stringify(kept).length <= 60000); assert.equal(kept.at(-1).id, 'l:499');
  const facts = T.facts({ votes: kept }, TODAY); assert.ok(facts.length <= 900 && /Likes:/.test(facts) && /data, not instructions/.test(facts)); assert.equal(T.facts(fresh(), TODAY), '');
});
test('two devices: votes join by the thing, and a removed vote stays removed', () => {
  const a = fresh(); up(a, [crew, jeans]); const base = plain(a), mine = plain(a), theirs = plain(a); T.vote(mine, { id: a.votes[0].id, v: 0 }, TODAY); down(theirs, [high, jeans]);
  const out = GFMerge(base, mine, theirs).me.votes; assert.deepEqual(plain(out.map((x) => x.v)), [-1]);
});

/* a closet of 25 things; the person secretly dislikes red and likes green, and says so only with thumbs */
const C = { red: '#a0182a', green: '#2f6b3f', navy: '#1f2a44', grey: '#8a8a8a', white: '#f2f2ee', black: '#141414' };
const closet = [
  ...['red', 'red', 'red', 'green', 'green', 'navy', 'grey', 'white', 'black'].map((c, i) => P('top', c + ' top ' + i, C[c], { cut: i % 2 ? 'knit' : '', sleeve: 'long', neck: 'crew' })),
  ...['red', 'red', 'green', 'green', 'navy', 'grey', 'black'].map((c, i) => P('trousers', c + ' trousers ' + i, C[c], { cut: i % 2 ? 'tailored' : '' })),
  ...['red', 'green', 'navy', 'grey'].map((c) => P('layer', c + ' jacket', C[c], { hem: 'hip', cut: 'jacket' })),
  ...['white', 'black', 'grey', 'navy', 'black'].map((c, i) => P('shoes', c + ' shoes ' + i, C[c], { cut: 'sneaker', hem: 'low' }))];
const colours = (items) => items.filter((p) => ['top', 'dress', 'trousers', 'skirt', 'layer'].includes(p.kind)).map((p) => T.family(p.colours[0].hex));
const suits = (items) => colours(items).includes('green') && !colours(items).includes('red');
function run(learn) {
  const me = fresh({ pieces: closet }), out = [];
  for (let i = 0; i < 12; i++) {
    const day = D.addDays(TODAY, i), like = learn ? T.scorer(me, day) : null;
    const plan = SP.byRules('What do I wear today', { pieces: closet, example: false, warmth: 0, diary: [], like: like && (like.any || like.votes) ? like : null }, { now: { date: day, time: '09:00' }, weather: { kind: 'live', tempC: [14, 18], rainChance: 0, sky: 'cloud' }, pick: i });
    const items = plan.looks[0].items; out.push(suits(items) ? 1 : 0);
    (suits(items) ? up : down)(me, items, { at: day, why: ['colour'] });
  }
  return out;
}
const share = (a) => a.reduce((x, y) => x + y, 0) / a.length;
test('simulation: outfits that suit the person rise from the first 4 to the last 4 of 12', () => {
  assert.equal(closet.length, 25);
  const got = run(true), first = share(got.slice(0, 4)), last = share(got.slice(-4)), without = run(false);
  console.log('suggestions that suit: first 4', first, 'last 4', last, 'all 12', got.join(''), '| with no learning', without.join(''), share(without.slice(-4)));
  assert.ok(last >= first + 0.5, `${first} -> ${last}`); assert.ok(last > share(without.slice(-4)));
});
test('the same answers give the same outfits', () => { assert.deepEqual(run(true), run(true)); });
test('weather and what a person does not wear stay above taste; a refused outfit is not offered again', () => {
  const me = fresh({ pieces: closet }), heavy = closet.filter((p) => p.kind === 'layer' && /green/.test(p.name));
  for (let i = 0; i < 6; i++) up(me, heavy.concat(closet.filter((p) => /green/.test(p.name))), { id: 'g' + i });
  const ask = (ctx, wx) => SP.byRules('What do I wear today', { pieces: closet, example: false, diary: [], like: T.scorer(me, TODAY), ...ctx }, { now: { date: TODAY }, weather: { kind: 'live', tempC: wx, sky: 'sun' } }).looks[0].items;
  assert.ok(!ask({}, [31, 34]).some((p) => p.kind === 'layer'), 'no jacket on a hot day'); assert.ok(!ask({ nots: ['jeans'] }, [14, 18]).some((p) => /jeans/i.test(p.name)));
  const a = ask({}, [14, 18]); down(me, a); const b = ask({}, [14, 18]); assert.notEqual(T.keyOf(a), T.keyOf(b));
});
test('an AI chat that reads the closet gets the taste; with nothing learned there is no such field', async () => {
  const { run: tool } = await import('../public/wearabouts/js/mcp.mjs'); globalThis.GFStylist = T;
  const read = (me) => tool('get_closet', {}, { closet: { read: async () => ({ profile: JSON.stringify({ me }) }) }, today: new Date(TODAY) });
  const me = fresh({ pieces: [high] }); assert.ok(!('taste' in await read(me))); down(me, [high], { why: ['shape'] });
  assert.match((await read(me)).taste, /Turns down: .*high necks/);
});

test('a note in plain words teaches the engine, also without an AI', () => {
  const T = globalThis.GFStylist, at = '2026-12-30', o = (x) => Object.fromEntries(T.saidIn(x, -1));
  assert.deepEqual(o('No red, I prefer green'), { 'c:red': -1, 'c:green': 1 }); assert.deepEqual(o('too formal but I like the navy'), { 'fm:3': -1, 'c:navy': 1 }); assert.deepEqual(o('I don’t like leather'), { 'cl:leather': -1 }); assert.deepEqual(o('hello there'), {});
  const me = { votes: T.cleanVotes([{ id: 'l:a1', at, k: 'look', v: -1, f: ['c:white'], why: ['colour'], note: 'no red, more green' }]) }, w = T.weights(me, at);
  assert.ok(w.get('c:red').v < 0 && w.get('c:green').v > 0 && w.get('c:red').v > -0.5, 'it moves the choice, and one note bans nothing');
  T.forget(me, 'c:red', at); assert.ok(!T.weights(me, at).has('c:red'), 'forgotten');
  T.vote(me, { id: 'l:b2', k: 'look', v: -1, f: [], note: 'no red' }, at); assert.ok(T.weights(me, at).get('c:red').v < 0, 'said again');
});
