// The parts of Wearabouts that need no browser: joining two closets, and the rules for a picture on a photo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../public/wearabouts/js/merge.js';
import '../public/wearabouts/js/tryprompt.js';

const { GFMerge: merge, GFTry: T } = globalThis;
const p = (id, name = id) => ({ id, name });
const names = (m) => m.me.pieces.map((x) => x.name).sort();

test('merge: additions and deletions of both sides are kept', () => {
  const base = { updated: 1, pieces: [p('a'), p('b'), p('c')] };
  assert.deepEqual(names(merge(base, { updated: 2, pieces: [p('a'), p('c'), p('d')] }, { updated: 3, pieces: [p('a'), p('b'), p('e')] })), ['a', 'd', 'e']);
});
test('merge: a change goes before a deletion, and the later change before the earlier', () => {
  const base = { updated: 1, pieces: [p('a')] };
  assert.deepEqual(names(merge(base, { updated: 2, pieces: [p('a', 'new')] }, { updated: 3, pieces: [] })), ['new']);
  assert.deepEqual(names(merge(base, { updated: 2, pieces: [p('a', 'mine')] }, { updated: 3, pieces: [p('a', 'theirs')] })), ['theirs']);
  assert.deepEqual(names(merge(base, { updated: 4, pieces: [p('a', 'mine')] }, { updated: 3, pieces: [p('a', 'theirs')] })), ['mine']);
  assert.deepEqual(names(merge(base, { updated: 4, pieces: [p('a')] }, { updated: 3, pieces: [p('a', 'theirs')] })), ['theirs']);
});
test('merge: two new items with the same number both stay', () => {
  const m = merge({ pieces: [] }, { updated: 2, pieces: [p('2026.01', 'shirt')] }, { updated: 1, pieces: [p('2026.01', 'coat'), p('2026.02', 'hat')] });
  assert.deepEqual(names(m), ['coat', 'hat', 'shirt']); assert.deepEqual(m.renamed, { '2026.01': '2026.03' });
  assert.equal(new Set(m.me.pieces.map((x) => x.id)).size, 3);
});
test('merge: the first sync of an empty device takes everything, and single values follow the side that changed them', () => {
  const full = { updated: 5, sex: 'm', city: 'Ottawa', m: { height: 180 }, pieces: [p('a')], log: [] };
  assert.deepEqual(merge(null, { updated: 0, sex: 'w', city: '', m: null, pieces: [], log: [] }, full).me, full);
  assert.equal(merge({ city: 'A', warmth: 0 }, { updated: 9, city: 'A', warmth: 1 }, { updated: 3, city: 'B', warmth: 0 }).me.city, 'B');
  assert.equal(merge({ city: 'A', warmth: 0 }, { updated: 2, city: 'A', warmth: 1 }, { updated: 3, city: 'B', warmth: 0 }).me.warmth, 1);
});
test('merge: "delete everything" on one device empties the other, but not what was added there since', () => {
  const was = { updated: 1, city: 'A', m: { height: 180 }, pieces: [p('a')] };
  const m = merge(was, { ...was, updated: 2, pieces: [p('a'), p('b')] }, { updated: 3 }).me;
  assert.deepEqual(m.pieces.map((x) => x.id), ['b']); assert.equal(m.city, undefined); assert.equal(m.m, undefined);
});
test('merge is stable: joining the result again changes nothing', () => {
  const base = { updated: 1, pieces: [p('a')] }, a = { updated: 2, pieces: [p('a'), p('b')] }, b = { updated: 3, pieces: [p('c')] }, m = merge(base, a, b).me;
  assert.deepEqual(merge(m, m, m).me, m);
});

test('try-on: everyday clothes only, clean words, pictures first', () => {
  for (const n of ['Red bikini', 'Lace bralette', 'Police uniform', 'See-through top']) assert.throws(() => T.clean([{ name: n, kind: 'top' }]), /cannot be tried/);
  for (const n of ['Brass-button blazer', 'Umbra scarf', 'Swedish wool coat']) assert.equal(T.clean([{ name: n, kind: 'layer' }]).length, 1, n);
  const c = T.clean([{ name: 'Jeans', kind: 'trousers' }, { name: 'Shirt\n"x"', kind: 'top', pic: 'AA', hex: 'red' }, { name: 'Lamp', kind: 'lamp' }]);
  assert.deepEqual(c.map((x) => x.name), ['Shirt x', 'Jeans']); assert.equal(c[0].hex, '');
  assert.match(T.prompt(c), /- Picture 2: Shirt x \(top\)\n- Jeans \(trousers\)/);
  assert.throws(() => T.clean([]), /no clothes/);
});
test('try-on: a photo passes only with one clear adult in ordinary clothes', () => {
  T.judge({ people: 1, adult: 'yes', clothed: true });
  for (const r of [null, {}, { people: 2, adult: 'yes', clothed: true }, { people: 1, adult: 'unsure', clothed: true }, { people: 1, adult: 'yes', clothed: false }, { people: 1, adult: true, clothed: true }]) assert.throws(() => T.judge(r));
});
test('try-on: no safety setting of the image services is touched', () => {
  assert.doesNotMatch(JSON.stringify([T.openai('m', 'x', 'a', [], 'tall'), T.gemini('x', 'a', [], 'tall')]), /moderation|safety/i);
});
test('merge: diary days and trips from two devices are joined', () => {
  const e = (id, ...ids) => ({ id, ids }), base = { updated: 1, diary: [e('2027-01-01', 'a')], plans: [{ id: 'tabc', ticks: [] }] };
  const m = merge(base, { updated: 2, diary: [e('2027-01-01', 'a'), e('2027-01-02', 'b')], plans: [{ id: 'tabc', ticks: ['x'] }] }, { updated: 3, diary: [e('2027-01-03', 'c')], plans: [{ id: 'tabc', ticks: [] }, { id: 'tdef', ticks: [] }] }).me;
  assert.deepEqual(m.diary.map((x) => x.id), ['2027-01-02', '2027-01-03']); assert.deepEqual(m.plans.map((x) => [x.id, x.ticks.length]), [['tabc', 1], ['tdef', 0]]);
});
test('try-on: the words for a chat speak of one sheet, keep the rules of the edit, and stay short', () => {
  const c = T.clean([{ name: 'Jeans', kind: 'trousers' }, { name: 'Shirt', kind: 'top', pic: 'AA' }]), s = T.chatPrompt(c);
  assert.match(s, /^The picture has my photo on the left and the clothes on the right, with numbers\. Make one new picture: only my photo, with me in these clothes, not the sheet\./);
  assert.match(s, /- Number 1: Shirt \(top\)\n- Jeans \(trousers\)/);
  for (const part of ['Keep the same face, hair, skin, body shape', 'background', 'copy that real garment', 'opaque, everyday clothing', 'slimmer, younger', 'Add no text']) { assert.ok(s.includes(part), part); assert.ok(T.prompt(c).includes(part), part); }
  const bare = T.chatPrompt(T.clean([{ name: 'Jeans', kind: 'trousers' }, { name: 'Shirt', kind: 'top' }]));
  assert.match(bare, /- Number 1: Jeans \(trousers\)\n- Number 2: Shirt \(top\)/); assert.doesNotMatch(bare, /on the right/);
  const long = T.clean(Array.from({ length: 10 }, () => ({ name: 'W'.repeat(60), kind: 'layer', hem: 'waist', sleeve: 'short', hex: '#ffffff', pic: 'AA' })));
  assert.ok(T.chatPrompt(long).length <= 1800, String(T.chatPrompt(long).length));
  assert.throws(() => T.chatPrompt(T.clean([{ name: 'Red bikini', kind: 'top' }])), /cannot be tried/);
});
test('try-on: through OpenRouter the photo goes first, and only a picture comes back', () => {
  const b = T.openrouter('google/gemini-3.1-flash-image', 'words', 'PHOTO', ['A', 'B'], 'tall');
  assert.deepEqual(b, { model: 'google/gemini-3.1-flash-image', prompt: 'words', input_references: ['PHOTO', 'A', 'B'].map((x) => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + x } })), aspect_ratio: '2:3', resolution: '1K' });
  assert.equal(T.openrouter('m', 'x', 'a', [], 'wide').aspect_ratio, '3:2'); assert.equal(T.openrouter('m', 'x', 'a', [], 'square').aspect_ratio, '1:1');
  for (const t of ['image/png', 'image/jpeg', 'image/webp']) assert.deepEqual(T.answer('openrouter', { data: [{ b64_json: 'AA', media_type: t }] }), { type: t, data: 'AA' });
  for (const r of [null, {}, { data: [] }, { data: [{ b64_json: 'AA' }] }, { data: [{ b64_json: 'AA', media_type: 'image/svg+xml' }] }, { data: [{ b64_json: 'AA', media_type: 'text/html' }] }, { data: [{ url: 'https://x.test/a.png', media_type: 'image/png' }] }]) assert.throws(() => T.answer('openrouter', r), /no picture/);
});
