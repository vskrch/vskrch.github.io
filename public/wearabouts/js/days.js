/* Several days at once: outfits for a trip or a week from the clothes that the person owns, the packing list, and the diary of what was worn.
   No page and no network: tests/days.test.mjs runs it in Node. window.GFDays. The warmth and colour rules come from logic.js (S) and plan.js (SP). */
(function (root) {
  'use strict';
  const ISO = /^\d{4}-\d\d-\d\d$/, okDay = (d) => typeof d === 'string' && ISO.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d + 'T12:00:00Z').toISOString().slice(0, 10) === d;
  const addDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10), gap = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
  const text = (x, n) => String(x == null ? '' : x).replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const OCC = [{ id: 'day', name: 'Everyday', formal: 1 }, { id: 'work', name: 'Work', formal: 2 }, { id: 'dinner', name: 'Dinner out', formal: 1.8 }, { id: 'outdoor', name: 'Outdoors', formal: 0.4, out: true }, { id: 'formal', name: 'Formal event', formal: 2.8 }], occOf = (id) => (id && typeof id === 'object' ? id : OCC.find((o) => o.id === id) || OCC[0]);

  /* how formal a garment is, from 0 (sports) to 3 (a suit) */
  function dressy(p) {
    const n = String(p.name || '').toLowerCase(), c = p.cut || '';
    if (p.kind === 'trousers') return p.hem === 'short' || p.hem === 'knee' || /jogger|sweatpants|legging|track/.test(n) ? 0.2 : c === 'jeans' || /jean|denim/.test(n) ? 0.8 : c === 'tailored' || /suit|dress pants|chino/.test(n) ? 2.4 : 1.6;
    if (p.kind === 'skirt') return p.hem === 'short' ? 1.2 : 1.8;
    if (p.kind === 'dress') return p.hem === 'short' ? 1.4 : /gown|evening|cocktail/.test(n) ? 3 : 2;
    if (p.kind === 'top') return /hoodie|sweatshirt|jersey|tank/.test(n) || p.neck === 'hood' || p.neck === 'strap' ? 0.3 : c === 'shirt' || /blouse|shirt(?!.*t-shirt)/.test(n) && !/t-?shirt|tee/.test(n) ? 2.3 : c === 'knit' ? 1.5 : p.sleeve === 'short' || p.sleeve === 'none' ? 0.7 : 1.2;
    if (p.kind === 'layer') return /blazer|suit|tuxedo/.test(n) ? 2.7 : /hoodie|fleece|puffer|parka|anorak|bomber|denim/.test(n) || p.vol === 'puff' ? 0.7 : 1.9;
    if (p.kind === 'shoes') return c === 'sneaker' || /sneaker|trainer|running|sport|hiking|flip/.test(n) ? 0.4 : c === 'pump' || c === 'block' || c === 'pointed' || /oxford|derby|heel|dress shoe/.test(n) ? 2.7 : c === 'loafer' || /loafer/.test(n) ? 2.1 : 1.4;
    return 1.5;
  }
  const slot = (p) => (p.kind === 'skirt' || p.kind === 'trousers' ? 'lower' : p.kind), usable = (p) => p.status === 'view' && !p.wash, high = (p) => p.hem !== 'low' || /\bboots?\b/i.test(p.name);

  /* opt: { pieces, days: [{ day, occ, wx, ids? (fixed), skip? [lines not to repeat] }], trip, diary, warmth, skin, tone }. -> [{ ids, gaps: [..], line }] or null when the closet has no whole outfit */
  function plan(opt, S, SP) {
    const own = opt.pieces.filter(usable), of = (k) => own.filter((p) => p.kind === k), tops = of('top'), lows = own.filter(S.isLower), dresses = of('dress'); if (!(tops.length && lows.length) && !dresses.length) return null;
    const like = opt.like || null, inf = new Map(own.map((p) => { const lab = S.hexLab(p.colours[0].hex); return [p, { w: SP.warmthOf(p), f: dressy(p), grey: Math.hypot(lab[1], lab[2]) < 13, face: opt.skin && (p.kind === 'top' || p.kind === 'dress') ? S.readCloth(opt.skin, p.colours[0].hex, opt.tone).v : 'yes', rain: p.kind === 'layer' && (/rain|trench|mac\b|parka|shell|waterproof/i.test(p.name) || p.cut === 'trench' || /nylon/i.test(p.cloth || '')) }]; }));
    const pair = new Map(); tops.forEach((t) => { const good = new Set(S.pairsAll(t, lows).map((x) => x.q)); lows.forEach((l) => pair.set(t.id + ' ' + l.id, good.has(l) ? 0 : inf.get(t).grey || inf.get(l).grey ? 0.15 : 0.9)); });
    const bases = []; tops.forEach((t) => lows.forEach((l) => bases.push([t, l]))); dresses.forEach((d) => bases.push([d]));
    const used = {}, last = {}, byId = new Map(own.map((p) => [p.id, p])), worn = (id, i) => { used[id] = (used[id] || 0) + 1; last[id] = i; };
    /* a fixed day counts before the others are chosen */
    opt.days.forEach((d, i) => (d.ids || []).forEach((id) => worn(id, i)));
    const recent = {}; if (!opt.trip && opt.days[0]) (opt.diary || []).forEach((e) => { const g = gap(e.id, opt.days[0].day); if (g > 0 && g <= 4) e.ids.forEach((id) => { recent[id] = 1; }); });
    return opt.days.map((d, i) => {
      const occ = occOf(d.occ), wx = SP.cleanWeather(d.wx), need = SP.needOf(wx, { out: occ.out }, opt.warmth || 0) || { lo: 3, hi: 7, band: 'mild' }, cold = need.band === 'freezing' || need.band === 'cold', snow = !!(wx && wx.sky === 'snow') || (need.band === 'freezing' && !!(d.wx && d.wx.rainChance >= 45));
      const gaps = [], done = (items) => ({ ids: items.map((p) => p.id), line: items.map((p) => p.id).sort().join(' '), gaps });
      const tell = (items) => { const w = items.reduce((a, p) => a + inf.get(p).w, 0); if (w < need.lo - 1) gaps.push('This is not warm enough, and your closet has nothing warmer.'); if (need.wet && !items.some((p) => inf.get(p).rain)) gaps.push('No raincoat: take an umbrella.'); if (snow && !items.some((p) => p.kind === 'shoes' && high(p))) gaps.push('No boots for snow.'); if (occ.formal >= 2.5 && items.filter((p) => slot(p) !== 'bag').reduce((a, p) => a + inf.get(p).f, 0) / items.length < 1.8) gaps.push('Your closet has nothing formal enough.'); if (!items.some((p) => p.kind === 'shoes')) gaps.push('No shoes in your closet.'); };
      if (d.ids && d.ids.length) { const items = d.ids.map((id) => byId.get(id)).filter(Boolean); if (items.length === d.ids.length) { tell(items); return done(items); } }
      /* what an item costs: new in the suitcase, worn before, too plain or too formal */
      const cost = (p) => { const u = used[p.id] || 0, x = inf.get(p); let c = Math.abs(x.f - occ.formal) * (p.kind === 'layer' ? 0.5 : 0.9);
        if (p.kind === 'top' || p.kind === 'dress') c += u * (opt.trip ? 2.4 : 3.2) + (x.face === 'no' ? 0.7 : 0); else if (p.kind === 'trousers' || p.kind === 'skirt') c += Math.max(0, u - 1) * 1.3 + (last[p.id] === i - 1 ? 0.5 : 0) + (opt.trip ? 0 : u * 0.6);
        if (like) c -= Math.max(-1, Math.min(1, like.piece(p) * 0.6)); if (opt.trip && !u) c += p.kind === 'shoes' || p.kind === 'layer' ? 1.6 : p.kind === 'trousers' || p.kind === 'skirt' ? 0.9 : 0; if (recent[p.id]) c += p.kind === 'top' || p.kind === 'dress' ? 1.6 : 0.4; return c; };
      const pickOne = (list, f) => list.map((p) => ({ p, c: f(p) })).sort((a, b) => a.c - b.c)[0], bi = ['freezing', 'cold', 'cool', 'mild', 'warm', 'hot'].indexOf(need.band);
      const shoe = pickOne(of('shoes'), (p) => cost(p) + ((need.wet || cold) && !high(p) ? (snow ? 2.4 : 1) : 0) + (bi >= 4 && high(p) ? 2 : 0) + (occ.out && inf.get(p).f > 2 ? 2 : 0)), acc = []; if (cold) ['hat', 'scarf'].forEach((k) => { const x = pickOne(of(k).filter((p) => k !== 'hat' || !/cap|sun|straw/i.test(p.name + p.cut)), cost); if (x) acc.push(x.p); });
      const bag = pickOne(of('bag'), (p) => cost(p) + (opt.trip && !used[p.id] && own.some((q) => q.kind === 'bag' && used[q.id]) ? 1.5 : 0)), fix = (shoe ? [shoe.p] : []).concat(acc), wFix = fix.reduce((a, p) => a + inf.get(p).w, 0);
      const layers = [null].concat(of('layer')).map((p) => ({ p, w: p ? inf.get(p).w : 0, c: p ? cost(p) + (need.wet && !inf.get(p).rain ? 1.2 : 0) + (bi >= 4 && !need.wet ? 1.5 : 0) : need.wet ? 1.4 : cold ? 3 : 0 })), costs = new Map(tops.concat(lows, dresses).map((p) => [p, cost(p)]));
      let best = null; const skip = new Set(d.skip || []);
      for (const b of bases) { let bw = wFix, bc = b.length === 2 ? pair.get(b[0].id + ' ' + b[1].id) - (like ? Math.max(-0.6, Math.min(0.6, like.pair(b[0], b[1]))) : 0) : 0.2; for (const p of b) { bw += inf.get(p).w; bc += costs.get(p); }
        for (const l of layers) { const w = bw + l.w, off = w < need.lo ? need.lo - w : w > need.hi ? (w - need.hi) * 0.8 : 0, c = bc + l.c + off * 1.6; if (best && c >= best.c) continue; const items = b.concat(l.p ? [l.p] : [], fix, bag ? [bag.p] : []); if (skip.size && skip.has(items.map((p) => p.id).sort().join(' '))) continue; best = { c, items }; } }
      if (!best) return { ids: [], line: '', gaps: ['There is no other outfit for this day.'] };
      best.items.forEach((p) => worn(p.id, i)); tell(best.items); return done(best.items);
    });
  }

  /* the packing list of a plan: [{ id, name, n, piece? }] */
  function pack(p, pieces) {
    const out = [], n = p.days.length, seen = {}, wx = p.days.map((d) => d.wx).filter(Boolean), lo = Math.min(...wx.map((w) => w.lo)), hi = Math.max(...wx.map((w) => w.hi)); p.days.forEach((d) => d.ids.forEach((id) => { seen[id] = (seen[id] || 0) + 1; }));
    ['layer', 'dress', 'top', 'trousers', 'skirt', 'shoes', 'hat', 'scarf', 'bag'].forEach((k) => pieces.filter((x) => x.kind === k && seen[x.id]).forEach((x) => out.push({ id: x.id, name: x.name, n: seen[x.id], piece: x })));
    const add = (id, name) => out.push({ id: 'b:' + id, name, n: 0 }), most = Math.min(n, 8), has = (k) => out.some((x) => x.piece && x.piece.kind === k);
    add('under', 'Underwear × ' + most + (n > most ? ', and wash once' : '')); add('socks', 'Socks × ' + most); add('sleep', 'Something to sleep in'); if (wx.some((w) => w.rain >= 45)) add('umbrella', 'Umbrella'); if (wx.length && lo <= 2) { add('gloves', 'Gloves'); if (!has('hat')) add('hat', 'Warm hat'); } if (wx.length && hi >= 22) { add('sun', 'Sunglasses and sunscreen'); add('swim', 'Swimwear'); }
    add('wash', 'Toothbrush and toiletries'); add('charger', 'Phone charger'); add('papers', 'Tickets, ID and medicines'); (p.own || []).forEach((t, i) => out.push({ id: 'o:' + i, name: t, n: 0, own: i })); return out;
  }

  /* ---- the diary: me.diary = [{ id: day, ids: [piece ids] }], one entry for a day. A piece keeps the last day in "worn" ---- */
  function cleanDiary(a) { const by = {}; (Array.isArray(a) ? a : []).forEach((e) => { if (!e || !okDay(e.id) || !Array.isArray(e.ids)) return; const ids = [...new Set(e.ids.filter((x) => typeof x === 'string' && /^[\w.-]{1,12}$/.test(x)))].slice(0, 20); if (ids.length) by[e.id] = { id: e.id, ids }; }); return Object.keys(by).sort().slice(-1100).map((k) => by[k]); }
  function cleanPlans(a) {
    return (Array.isArray(a) ? a : []).filter((p) => p && typeof p.id === 'string' && /^t[a-z0-9]{3,12}$/.test(p.id) && okDay(p.from) && Array.isArray(p.days) && p.days.length).slice(-8).map((p) => ({ id: p.id, place: text(p.place, 60), from: p.from, trip: p.trip !== false,
      days: p.days.slice(0, 14).map((d, i) => { const w = d && d.wx, t = (x) => Math.max(-60, Math.min(60, Math.round(+x || 0))); return { day: addDays(p.from, i), occ: occOf(d && d.occ).id, ids: (d && Array.isArray(d.ids) ? d.ids : []).filter((x) => typeof x === 'string' && /^[\w.-]{1,12}$/.test(x)).slice(0, 9), wx: w && typeof w === 'object' ? { lo: t(w.lo), hi: t(w.hi), rain: Math.max(0, Math.min(100, Math.round(+w.rain || 0))), wind: Math.max(0, Math.min(300, Math.round(+w.wind || 0))), feels: Array.isArray(w.feels) ? [t(w.feels[0]), t(w.feels[1])] : null, sky: /^(sun|cloud|fog|rain|snow|storm)$/.test(w.sky) ? w.sky : '', live: !!w.live } : null }; }),
      ticks: (Array.isArray(p.ticks) ? p.ticks : []).filter((x) => typeof x === 'string').map((x) => x.slice(0, 14)).slice(0, 120), own: (Array.isArray(p.own) ? p.own : []).map((x) => text(x, 60)).filter(Boolean).slice(0, 40) }));
  }
  function refresh(me) { const last = {}; (me.diary || []).forEach((e) => e.ids.forEach((id) => { if (!last[id] || e.id > last[id]) last[id] = e.id; })); me.pieces.forEach((p) => { if (last[p.id]) p.worn = last[p.id]; else if (ISO.test(p.worn || '')) p.worn = ''; }); }
  function log(me, day, ids) { const old = (me.diary || []).find((e) => e.id === day), all = [...new Set((old ? old.ids : []).concat(ids))]; me.diary = cleanDiary((me.diary || []).filter((e) => e.id !== day).concat({ id: day, ids: all })); refresh(me); }
  function unlog(me, day, ids) { me.diary = cleanDiary((me.diary || []).map((e) => (e.id !== day ? e : { id: day, ids: ids ? e.ids.filter((x) => ids.indexOf(x) < 0) : [] }))); refresh(me); }
  const count = (me, id) => (me.diary || []).reduce((n, e) => n + (e.ids.indexOf(id) >= 0 ? 1 : 0), 0);
  function stats(me, today) {
    const own = me.pieces.filter((p) => p.status !== 'consider'), row = own.map((p) => ({ p, n: count(me, p.id), last: ISO.test(p.worn || '') ? p.worn : '' })), first = (me.diary || [])[0];
    /* "not worn" needs a diary that is old enough to know it */
    const since = first ? gap(first.id, today) : 0, idle = since < 60 ? [] : row.filter((r) => r.p.status === 'view' && gap(r.last || (ISO.test(r.p.added || '') && r.p.added > first.id ? r.p.added : first.id), today) >= 60);
    return { own: own.length, days: (me.diary || []).length, since, used: row.filter((r) => r.last && gap(r.last, today) <= 90).length, most: row.filter((r) => r.n).sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1)).slice(0, 5), idle, value: row.filter((r) => r.p.price > 0 && r.n).map((r) => Object.assign(r, { per: r.p.price / r.n })).sort((a, b) => a.per - b.per).slice(0, 5), paid: own.reduce((a, p) => a + (p.price || 0), 0) };
  }

  /* ---- the closet: which items a search and a filter show ---- */
  const KIND = { top: 'top shirt sweater', trousers: 'trousers pants jeans', skirt: 'skirt', dress: 'dress', layer: 'jacket coat layer', shoes: 'shoes boots', bag: 'bag', hat: 'hat cap', scarf: 'scarf' };
  function hit(p, q, f, today) {
    if (f === 'wash' ? !p.wash : f === 'storage' ? p.status !== 'storage' : f === 'consider' ? p.status !== 'consider' : f === 'idle' ? !(p.status === 'view' && gap(ISO.test(p.worn || '') ? p.worn : ISO.test(p.added || '') ? p.added : today, today) >= 60) : f && f !== 'all' && p.kind !== f) return false;
    const words = String(q || '').toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return true;
    const t = ' ' + [p.name, KIND[p.kind], p.cloth, p.cut, ...p.colours.map((c) => c.n)].join(' ').toLowerCase().replace(/[^a-z0-9\u00c0-\uffff]+/g, ' '); return words.every((w) => t.includes(' ' + w));
  }
  root.GFDays = { OCC, occOf, plan, pack, okDay, addDays, gap, cleanDiary, cleanPlans, log, unlog, count, stats, hit, dressy, refresh };
})(typeof window === 'undefined' ? globalThis : window);
