// Several days at once, the packing list, the wear diary and the closet search, with the app's own warmth and colour rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const win = { document: { createElement: () => ({ getContext: () => null, style: {} }), documentElement: { style: {} } }, navigator: {}, location: { search: '' }, console, Intl, Date, Math, setTimeout, clearTimeout }; win.window = win; vm.createContext(win);
for (const f of ['data', 'logic', 'kits', 'weather', 'plan', 'days']) vm.runInContext(readFileSync(new URL(`../public/wearabouts/js/${f}.js`, import.meta.url), 'utf8'), win, { filename: f });
const { SL: S, SP, GFDays: D } = win, plain = (x) => JSON.parse(JSON.stringify(x));
let n = 0; const P = (kind, name, hex = '#222831', o = {}) => S.cleanPiece({ id: '26.' + String(++n).padStart(2, '0'), kind, name, colours: [{ n: 'White', hex, share: 100 }], added: '2026-01-01', ...o });
const closet = [P('top', 'Navy sweater', '#1f2a44', { cut: 'knit', sleeve: 'long' }), P('top', 'White shirt', '#f5f5f0', { cut: 'shirt', sleeve: 'long' }), P('top', 'Grey T-shirt', '#888888', { sleeve: 'short', neck: 'crew' }), P('top', 'Black T-shirt', '#111111', { sleeve: 'short', neck: 'crew' }),
  P('trousers', 'Blue jeans', '#2b3a55', { cut: 'jeans', cloth: 'Denim' }), P('trousers', 'Grey suit trousers', '#555555', { cut: 'tailored', cloth: 'Wool' }), P('trousers', 'Linen shorts', '#d8cdb8', { hem: 'short', cloth: 'Linen' }),
  P('layer', 'Long wool coat', '#333333', { hem: 'knee', cloth: 'Wool' }), P('layer', 'Raincoat', '#b8a068', { hem: 'thigh', cloth: 'Nylon' }), P('layer', 'Navy blazer', '#1b2741', { hem: 'hip', cloth: 'Wool' }),
  P('shoes', 'White sneakers', '#ffffff', { cut: 'sneaker', hem: 'low' }), P('shoes', 'Brown boots', '#5a3a26', { hem: 'ankle' }), P('shoes', 'Black loafers', '#111111', { cut: 'loafer', hem: 'low' }), P('bag', 'Black tote', '#111111')];
const wx = (lo, hi, o = {}) => ({ kind: 'live', tempC: [lo, hi], rainChance: 0, sky: 'cloud', ...o }), days = (list, occ = 'day') => list.map((w, i) => ({ day: D.addDays('2027-01-04', i), occ: Array.isArray(occ) ? occ[i] : occ, wx: w }));
const names = (r) => r.ids.map((id) => closet.find((p) => p.id === id).name), go = (d, o = {}) => D.plan({ pieces: closet, days: d, trip: true, diary: [], warmth: 0, ...o }, S, SP);

test('a cold day gets the coat and the boots, a hot day gets neither', () => {
  const [a, b] = go(days([wx(-12, -5, { sky: 'snow' }), wx(28, 34, { sky: 'sun' })])); assert.ok(names(a).includes('Long wool coat') && names(a).includes('Brown boots'), names(a).join()); assert.ok(!names(b).some((x) => /coat|boots|blazer|sweater/i.test(x)), names(b).join()); });
test('rain gets the raincoat; without one the plan says so', () => {
  assert.ok(names(go(days([wx(10, 14, { rainChance: 90, sky: 'rain' })]))[0]).includes('Raincoat'));
  const r = D.plan({ pieces: closet.filter((p) => p.name !== 'Raincoat'), days: days([wx(10, 14, { rainChance: 90, sky: 'rain' })]), trip: true }, S, SP)[0]; assert.match(r.gaps.join(), /umbrella/); });
test('work is more formal than a walk', () => { const [w, o] = go(days([wx(14, 18), wx(14, 18)], ['work', 'outdoor'])); assert.ok(names(w).includes('Grey suit trousers') && !names(w).some((x) => /T-shirt|jeans|sneakers/.test(x)), names(w).join()); assert.ok(names(o).includes('White sneakers'), names(o).join()); });
test('a trip of four days does not repeat a top while another fits, and packs few shoes and coats', () => {
  const r = go(days(Array(4).fill(wx(16, 20)))), tops = r.map((x) => names(x).find((y) => /shirt|sweater/i.test(y))); assert.equal(new Set(tops).size, 4, tops.join()); assert.ok(new Set(r.flatMap(names).filter((x) => /sneakers|boots|loafers|coat|blazer/i.test(x))).size <= 3); });
test('things in the wash, stored or not bought are never planned; an empty closet gives null', () => {
  const p = closet.map((x) => (x.kind === 'trousers' && x.name !== 'Linen shorts' ? { ...x, ...(x.cut === 'jeans' ? { wash: true } : { status: 'storage' }) } : x)); const r = D.plan({ pieces: p, days: days([wx(5, 8)]), trip: true }, S, SP)[0]; assert.ok(names(r).includes('Linen shorts')); assert.equal(D.plan({ pieces: closet.filter((x) => x.kind === 'shoes'), days: days([wx(5, 8)]) }, S, SP), null); });
test('a fixed day stays, "Another" gives a new one, and a missing piece plans the day again', () => {
  const d = days([wx(16, 20), wx(16, 20)]), a = go(d); d[0].ids = a[0].ids; d[1].skip = [a[1].line]; const b = go(d); assert.deepEqual(plain(b[0].ids), plain(a[0].ids)); assert.notEqual(b[1].line, a[1].line); d[0].ids = ['gone']; assert.ok(go(d)[0].ids.length >= 3); });
test('a closet of 400 items and 14 days is planned in under two seconds', () => { const big = []; for (let i = 0; i < 400; i++) big.push({ ...closet[i % closet.length], id: 'x.' + i }); const t = Date.now(); assert.equal(D.plan({ pieces: big, days: days(Array(14).fill(wx(8, 14))), trip: true }, S, SP).length, 14); assert.ok(Date.now() - t < 2000, Date.now() - t + ' ms'); });
test('the packing list: each garment once, basics by days and weather, own lines', () => {
  const w = { lo: -10, hi: -2, rain: 60, sky: 'snow' }, l = D.pack({ days: Array(10).fill({ ids: [closet[0].id, closet[4].id], wx: w }), own: ['Passport'] }, closet), t = l.map((x) => x.name); assert.equal(t.filter((x) => x === 'Navy sweater').length, 1); assert.equal(l.find((x) => x.name === 'Blue jeans').n, 10); assert.ok(t.includes('Gloves') && t.includes('Umbrella') && t.includes('Passport') && !t.some((x) => /sunscreen/.test(x))); assert.match(t.find((x) => /^Underwear/.test(x)), /8, and wash once/); });
test('the diary: one entry a day, last worn follows it, undo takes it back', () => {
  const me = { pieces: closet.map((p) => ({ ...p })), diary: [] }, [a, b] = me.pieces; D.log(me, '2027-01-04', [a.id]); D.log(me, '2027-01-04', [b.id]); D.log(me, '2027-01-06', [a.id]); assert.equal(me.diary.length, 2); assert.equal(D.count(me, a.id), 2); assert.equal(a.worn, '2027-01-06'); D.unlog(me, '2027-01-06', [a.id]); assert.equal(a.worn, '2027-01-04'); D.unlog(me, '2027-01-04'); assert.equal(a.worn, ''); assert.equal(me.diary.length, 0); });
test('statistics: not worn is said only when the diary is old enough; price per wear', () => {
  const me = { pieces: closet.map((p) => ({ ...p })), diary: [] }; me.pieces[0].price = 90; D.log(me, '2027-01-04', [me.pieces[0].id]); assert.equal(D.stats(me, '2027-01-20').idle.length, 0); D.log(me, '2027-03-20', [me.pieces[0].id]); const s = D.stats(me, '2027-03-21'); assert.equal(s.value[0].per, 45); assert.equal(s.idle.length, closet.length - 1); assert.equal(s.used, 1); });
test('saved plans and diaries from a file are cleaned', () => {
  assert.deepEqual(plain(D.cleanDiary([{ id: '2027-02-30', ids: ['a'] }, { id: '2027-02-01', ids: ['<b>', 'a', 'a', 5] }, null])), [{ id: '2027-02-01', ids: ['a'] }]);
  const [p] = D.cleanPlans([{ id: 'tabcd', place: '<img src=x>Paris', from: '2027-01-04', days: Array(40).fill({ occ: 'x', ids: ['26.01', { a: 1 }], wx: { lo: 'NaN', hi: 900, sky: '<' } }), ticks: [1, 'b:sun'], own: ['<script>', ''] }, { id: 'bad id' }]); assert.equal(p.days.length, 14); assert.equal(p.days[3].day, '2027-01-07'); assert.doesNotMatch(JSON.stringify(p), /[<>]/); assert.equal(p.days[0].wx.hi, 60); assert.deepEqual(plain(p.ticks), ['b:sun']); });
test('the search looks at names, colours, cloth and kind, by the start of words', () => {
  const f = (q, k) => closet.filter((p) => D.hit(p, q, k, '2027-01-04')).map((p) => p.name); assert.deepEqual(plain(f('navy')), ['Navy sweater', 'Navy blazer']); assert.deepEqual(plain(f('wool coat')), ['Long wool coat', 'Navy blazer']); assert.deepEqual(plain(f('', 'shoes')).length, 3); assert.equal(f('zzz').length, 0); });
