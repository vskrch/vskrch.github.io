/* The thumbs under an outfit and on a product, the questions after a press, and "What your stylist has learned" in My profile.
   js/stylist.js does the learning; in here are only the buttons. window.GFRate */
(function () {
  'use strict';
  const T = window.GFStylist, W = window.GFWear, esc = W.esc, app = () => window.GoFigureApp, me = () => app().state.me, today = () => app().S.today(), J = JSON.stringify;
  const thumb = (up) => '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"' + (up ? '' : ' style="transform:rotate(180deg)"') + '><path d="M7 11v9H4v-9zM7 11l4-7c1.6 0 2.4 1 2.4 2.4L13 10h5.6a1.8 1.8 0 0 1 1.8 2.1l-1.1 6.3A2 2 0 0 1 17.3 20H7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  const things = new Map(); // what each pair of buttons on the page is about
  let open = null, why = [], wrong = -1, note = '', said = {}; // said: id -> what the last answer taught

  /* ---- the buttons ---- */
  function block(id) {
    const x = things.get(id); if (!x) return ''; const e = T.find(me(), id), v = e ? e.v : 0, of = x.k === 'pick' ? 'product' : 'outfit';
    const btn = (n, label) => '<button type="button" class="gfthumb" data-v="' + n + '" aria-pressed="' + (v === n) + '" aria-label="' + label + '" title="' + label + '">' + thumb(n > 0) + '</button>';
    const chip = (attr, val, label, on) => '<button type="button" class="btn sm" ' + attr + '="' + val + '" aria-pressed="' + on + '">' + esc(label) + '</button>';
    let h = '<div class="gfrate" data-rate="' + esc(id) + '"><div class="gfthumbrow" role="group" aria-label="What you think of this ' + of + (x.name ? ': ' + esc(x.name) : '') + '">' + (x.ask ? '<span class="gfask1">' + esc(x.ask) + '</span>' : '') + btn(1, x.k === 'pick' ? 'I like this' : 'I like this outfit') + btn(-1, 'Not for me') + '</div>';
    if (open === id && v) {
      const reasons = T.REASONS[v > 0 ? 'up' : 'down'].filter((r) => (r[0] !== 'price' || x.k === 'pick') && (r[0] !== 'item' || x.items.length > 1));
      h += '<div class="gfwhy"><p class="gfq">What was it?' + (v > 0 ? ' <span class="m">(if you like)</span>' : '') + '</p><div class="gfrow" role="group" aria-label="Reasons, at most two">' + reasons.map((r) => chip('data-why', r[0], r[1], why.indexOf(r[0]) >= 0)).join('') + '</div>' +
        (why.indexOf('item') >= 0 ? '<div class="gfrow" role="group" aria-label="Which item is wrong">' + x.items.map((p, i) => chip('data-wrong', i, p.name || p.kind, wrong === i)).join('') + '</div>' : '') +
        '<label class="lab">Tell your stylist <span class="m">(optional)</span><input class="field" data-note maxlength="200" autocomplete="off" value="' + esc(note) + '"></label><div class="gfrow"><button type="button" class="btn sm solid" data-ratesave>Save</button></div></div>';
    }
    if (v && said[id]) h += '<p class="m gfnoted">' + esc(said[id]) + '</p>';
    if (v < 0 && x.again) h += '<div class="gfrow"><button type="button" class="btn sm" data-another>Show me another</button></div>';
    return h + '</div>';
  }
  /* an outfit. o: { items, occ, band, style, src, again, ask } */
  function look(o) {
    const items = (o.items || []).filter(Boolean); if (!items.length) return ''; const id = o.id || T.keyOf(items);
    things.set(id, Object.assign({ k: 'look' }, o, { items, f: T.featuresOf(items, { style: o.style }) })); return block(id);
  }
  /* a product of "Picked for you". set(st): marks it as refused, or takes that back */
  function pick(p, o) {
    const id = 'p:' + p.id; things.set(id, Object.assign({ k: 'pick', name: p.name, items: [{ kind: p.kind, name: p.name, colours: [{ hex: p.hex || '#8a8a8a' }] }], f: T.productFeatures(p, me()), ids: [p.id] }, o)); return block(id);
  }
  function paint(id) {
    document.querySelectorAll('.gfrate[data-rate="' + CSS.escape(id) + '"]').forEach((old) => { const box = document.createElement('div'); box.innerHTML = block(id); if (box.firstChild) old.replaceWith(box.firstChild); });
  }
  /* the focus stays on the same button after a redraw; when the thing left the page (a refused product), on the next thumb */
  function focus(id, sel) {
    const all = [...document.querySelectorAll('.gfrate[data-rate="' + CSS.escape(id) + '"]')], now = all.find((x) => x.getClientRects().length), f = now ? now.querySelector(sel) || now.querySelector('[data-v]') : document.querySelector('dialog[open] .gfrate [data-v]');
    if (f) f.focus({ preventScroll: true });
  }

  /* ---- an answer ---- */
  const snap = () => J({ votes: me().votes || [], warmth: me().warmth || 0 });
  let start = null; /* how it was before the thumb that opened the questions: Undo goes back to there */
  function save(id, o, x) {
    const before = JSON.parse(snap()), e = T.vote(me(), o, today()), v = e ? e.v : 0, was = x.set ? x.set(v, open === id) : null;
    if (!start || start.id !== id) start = { id, before, was };
    const back = start, say = T.noted(me(), back.before, id, today()); said[id] = e ? say : ''; app().persist(true); if (x.redraw) x.redraw(); paint(id);
    app().slip(say, () => { me().votes = T.cleanVotes(back.before.votes); me().warmth = back.before.warmth; if (back.was) back.was(); app().persist(true); open = null; start = null; said[id] = ''; if (x.redraw) x.redraw(); paint(id); });
  }
  const base = (id, x, v) => ({ id, k: x.k, v, f: x.f, occ: x.occ, band: x.band, src: x.src, ids: x.ids || x.items.map((p) => p.id).filter(Boolean) });
  function press(id, v) {
    const x = things.get(id), e = T.find(me(), id); if (!x) return; start = null;
    if (e && e.v === v) { open = null; save(id, { id, v: 0 }, x); }
    else { open = id; why = []; wrong = -1; note = (e && e.note) || ''; save(id, Object.assign(base(id, x, v), { note }), x); }
    focus(id, '[data-v="' + v + '"]');
  }
  function answer(id) {
    const x = things.get(id), e = T.find(me(), id); if (!x || !e) return; const bad = why.indexOf('item') >= 0 && x.items[wrong];
    open = null; save(id, Object.assign(base(id, x, e.v), { f: e.f, why, note, one: bad ? T.pieceFeatures(x.items[wrong]) : undefined }), x); focus(id, '[data-v="' + e.v + '"]');
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest && ev.target.closest('.gfrate button'); if (!b) return; ev.preventDefault(); ev.stopImmediatePropagation();
    const id = b.closest('.gfrate').dataset.rate, s = b.dataset, x = things.get(id);
    if (s.v) press(id, +s.v);
    else if (s.why) { why = why.indexOf(s.why) >= 0 ? why.filter((w) => w !== s.why) : why.concat(s.why).slice(-2); paint(id); focus(id, '[data-why="' + s.why + '"]'); }
    else if (s.wrong) { wrong = +s.wrong; paint(id); focus(id, '[data-wrong="' + s.wrong + '"]'); }
    else if ('ratesave' in s) answer(id);
    else if ('another' in s && x && x.again) x.again();
  }, true);
  document.addEventListener('input', (ev) => { if (ev.target.matches && ev.target.matches('.gfrate [data-note]')) note = ev.target.value.slice(0, 200); });
  /* the keys of the page (arrows, Enter) are not for this box */
  document.addEventListener('keydown', (ev) => { const t = ev.target; if (!t.matches || !t.matches('.gfrate [data-note]') || ev.key === 'Tab') return; ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); answer(t.closest('.gfrate').dataset.rate); } }, true);

  /* ---- in My profile ---- */
  function profile() {
    const l = T.lessons(me(), today()), n = (me().votes || []).length;
    return '<section class="gftaste" aria-labelledby="gftasteh"><h3 id="gftasteh" tabindex="-1">What your stylist has learned</h3><p class="note">' + (n ? n + (n === 1 ? ' answer' : ' answers') + ' from you. ' : '') + (l.length ? 'From your answers, your diary, kept outfits and wish list.' : 'Nothing yet. Press a thumb under an outfit in Style me.') + '</p>' +
      (l.length ? '<ul class="gflist">' + l.map((x) => '<li><span>' + esc(x.text) + '</span><button type="button" class="btn sm" data-forget="' + esc(x.f) + '" aria-label="Forget: ' + esc(x.text) + '">Forget</button></li>').join('') + '</ul>' : '') +
      (n || l.length ? '<button type="button" class="btn sm" data-forgetall>Forget everything</button>' : '') + '</section>';
  }
  document.addEventListener('click', (ev) => {
    const b = ev.target.closest && ev.target.closest('.gftaste button'); if (!b) return; ev.preventDefault(); ev.stopImmediatePropagation();
    const m = me(), was = J({ votes: m.votes || [], forgot: m.forgot || [], learn: m.learn || {} }), sec = b.closest('.gftaste');
    const redraw = (old) => { const box = document.createElement('div'); box.innerHTML = profile(); old.replaceWith(box.firstChild); const h = document.getElementById('gftasteh'); if (h) h.focus({ preventScroll: true }); };
    if ('forgetall' in b.dataset) T.forgetAll(m, today()); else T.forget(m, b.dataset.forget, today());
    open = null; said = {}; app().persist(true); redraw(sec);
    app().slip('forgetall' in b.dataset ? 'Your stylist forgot everything.' : 'Forgotten.', () => { Object.assign(me(), JSON.parse(was)); app().persist(true); const s = document.querySelector('.gftaste'); if (s) redraw(s); });
  }, true);
  window.GFRate = { look, pick, profile };
})();
