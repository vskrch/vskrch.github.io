/* The closet in daily use: search and filters, the wash, the diary of what was worn, and an outfit as a picture to share.
   js/days.js does the arithmetic. js/app.js calls bar, hit, piece and acts when it draws; everything else is in here. */
(function () {
  'use strict';
  const D = window.GFDays, $ = (id) => document.getElementById(id), esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const app = () => window.GoFigureApp, me = () => app().state.me, today = () => app().S.today(), nice = (iso, y) => new Date(iso + 'T12:00:00').toLocaleDateString('en-GB', Object.assign({ day: 'numeric', month: 'short' }, y || iso.slice(0, 4) !== today().slice(0, 4) ? { year: 'numeric' } : {}));
  const many = (n, w) => n + ' ' + w + (n === 1 ? '' : 's'), money = (x) => (Math.round(x * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 });
  const save = () => { app().persist(true); app().redraw(); };

  /* ---- search and filter over the clothes ---- */
  let q = '', f = 'all', off = 0; const FILTERS = [['top', 'Tops'], ['trousers', 'Trousers'], ['skirt', 'Skirts'], ['dress', 'Dresses'], ['layer', 'Jackets and coats'], ['shoes', 'Shoes'], ['bag', 'Bags'], ['hat', 'Hats'], ['scarf', 'Scarves'], ['wash', 'In the wash'], ['storage', 'Stored'], ['consider', 'On my wish list'], ['idle', 'Not worn for 60 days']];
  const hit = (p) => !app().isMe() || app().editing() || D.hit(p, q, f, today());
  function bar(list) {
    if (!app().isMe() || app().editing()) return ''; const n = (k) => list.filter((p) => D.hit(p, '', k, today())).length, has = FILTERS.map((x) => [x[0], x[1], n(x[0])]).filter((x) => x[2]), wash = list.filter((p) => p.wash).length;
    if (f !== 'all' && !has.some((x) => x[0] === f)) f = 'all'; if (list.length < 8) { q = ''; if (f !== 'wash') f = 'all'; }
    return (list.length < 8 ? '' : '<div class="gfbar"><input class="field" id="gfq" type="search" placeholder="Search ' + list.length + ' items" aria-label="Search my clothes" autocomplete="off" value="' + esc(q) + '"><select class="field" id="gff" aria-label="Show"><option value="all">All</option>' + has.map((x) => '<option value="' + x[0] + '"' + (f === x[0] ? ' selected' : '') + '>' + x[1] + ' (' + x[2] + ')</option>').join('') + '</select></div><p class="note" id="gfnone" role="status"' + (list.some(hit) ? ' hidden' : '') + '>Nothing found. <button type="button" class="link" data-gfall>Show all</button></p>') +
      (wash ? '<p class="note gfwash">' + many(wash, 'item') + ' in the wash. Outfits leave ' + (wash === 1 ? 'it' : 'them') + ' out. <button type="button" class="link" data-gfclean>All clean</button></p>' : '');
  }
  function sift() {
    const rail = $('rail'); if (!rail) return; let n = 0; rail.querySelectorAll('[data-piece]').forEach((b) => { const p = me().pieces.find((x) => x.id === b.dataset.piece), on = !p || hit(p); b.hidden = !on; if (on) n++; });
    const cols = Math.max(4, Math.ceil((n + 1) / 2)); rail.style.setProperty('--cols', cols); rail.classList.toggle('r2', n + 1 > cols); rail.scrollLeft = 0; const none = $('gfnone'); if (none) none.hidden = n > 0; window.dispatchEvent(new Event('resize'));
  }
  document.addEventListener('input', (ev) => { if (ev.target.id === 'gfq') { q = ev.target.value.slice(0, 60); clearTimeout(off); off = setTimeout(sift, 80); } });
  document.addEventListener('keydown', (ev) => { if (ev.target.id === 'gfq' || ev.target.id === 'gff' || ev.target.id === 'gfprice') { ev.stopPropagation(); if (ev.key === 'Enter' && ev.target.id !== 'gff') ev.target.blur(); } }, true);
  document.addEventListener('change', (ev) => {
    const t = ev.target; if (t.id === 'gff') { f = t.value; sift(); }
    if (t.id === 'gfprice') { const p = me().pieces.find((x) => x.id === t.dataset.p), v = Math.max(0, Math.min(1e6, Math.round(parseFloat(String(t.value).replace(',', '.')) * 100) / 100 || 0)); if (p) { if (v) p.price = v; else delete p.price; save(); } }
  });

  /* ---- under the name of an item: how often it was worn, the wash, the price ---- */
  function piece(p) {
    if (p.status === 'consider' || !app().isMe() || app().editing()) return ''; const n = D.count(me(), p.id);
    return '<div class="gfpiece"><p class="note">' + (n ? 'Worn ' + (n === 1 ? 'one time' : n + ' times') + ', last on ' + nice(p.worn) + '.' + (p.price ? ' <b>' + money(p.price / n) + '</b> for each wear.' : '') : 'No wear in the diary yet.') + '</p><div class="gfrow"><button type="button" class="btn sm" data-gfwash="' + esc(p.id) + '" aria-pressed="' + !!p.wash + '">' + (p.wash ? 'Clean again' : 'Put in the wash') + '</button><label class="gfprice">Price <input class="field" id="gfprice" data-p="' + esc(p.id) + '" type="text" inputmode="decimal" autocomplete="off" value="' + (p.price || '') + '" placeholder="0"></label></div></div>';
  }
  /* ---- under an outfit: worn today, share, and the ways to several days and the diary ---- */
  const mine = (items) => (items || []).filter((x) => x.own !== false && me().pieces.some((p) => p.id === x.id && p.status !== 'consider')).map((x) => x.id);
  function acts(items) {
    const on = app().isMe(), ids = on ? mine(items) : [], e = (me().diary || []).find((x) => x.id === today()), did = ids.length > 0 && !!e && ids.every((id) => e.ids.indexOf(id) >= 0); lastItems = items;
    return '<div class="gfacts">' + (ids.length ? '<button type="button" class="btn sm" data-gfworn aria-pressed="' + did + '">' + (did ? 'Worn today ✓' : 'I wore this') + '</button>' : '') + '<button type="button" class="btn sm" data-gfshare>Share</button>' + (on ? '<button type="button" class="btn sm" data-gfplan>Plan days</button><button type="button" class="btn sm" data-gfdiary>Diary</button>' : '') + '</div>';
  }
  let lastItems = [];
  function worn(ids, day) { const m = me(), was = JSON.stringify(m.diary || []), put = (d) => { m.diary = D.cleanDiary(d); D.refresh(m); save(); }; D.log(m, day, ids); save(); app().slip('In the diary: ' + many(ids.length, 'item') + (day === today() ? ', worn today.' : ', worn on ' + nice(day) + '.'), () => put(JSON.parse(was))); }

  /* ---- the diary ---- */
  function diary() {
    const m = me(), s = D.stats(m, today()), name = (id) => { const p = m.pieces.find((x) => x.id === id); return p ? p.name : 'A deleted item'; }, show = app().isMe() ? mine(app().outfit()) : [];
    const list = (title, rows, say) => (rows.length ? '<h3>' + title + '</h3><ul class="gflist">' + rows.map((r) => '<li><button type="button" class="link" data-go="' + esc(r.p.id) + '">' + esc(r.p.name) + '</button><span class="m">' + say(r) + '</span></li>').join('') + '</ul>' : '');
    const d = window.GFBox('diarybox', 'Diary', (s.days ? '<div class="gfnums"><p><b>' + s.used + ' of ' + s.own + '</b>items worn in 90 days</p><p><b>' + s.days + '</b>' + (s.days === 1 ? 'day' : 'days') + ' in the diary</p>' + (s.paid ? '<p><b>' + money(s.paid) + '</b>paid for the closet</p>' : '') + '</div>' : '<p>Press “I wore this” under an outfit. The diary then shows what you wear, what you do not, and what each item costs for each wear.</p>') +
      (show.length ? '<h3>Add the outfit on the figure</h3><p class="m">' + esc(show.map(name).join(', ')) + '</p><div class="gfrow"><input class="field" id="diaryday" type="date" aria-label="Day" max="' + today() + '" value="' + today() + '"><button type="button" class="btn solid" data-add>Add</button></div>' : '') +
      list('Worn most', s.most, (r) => (r.n === 1 ? 'one time' : r.n + ' times')) + list('Best value', s.value, (r) => money(r.per) + ' for each wear') + list('Not worn for 60 days', s.idle.slice(0, 12), (r) => (r.last ? 'last on ' + nice(r.last) : 'never')) + (s.days && s.since < 60 ? '<p class="m">What you do not wear is shown when the diary is 60 days old.</p>' : '') +
      (s.days ? '<h3>Days</h3><ul class="gflist">' + m.diary.slice(-60).reverse().map((e) => '<li><span><b>' + nice(e.id) + '</b> ' + esc(e.ids.map(name).join(', ')) + '</span><button type="button" class="link" data-del="' + e.id + '" aria-label="Remove ' + nice(e.id) + '">Remove</button></li>').join('') + '</ul>' : '') + '<p class="say" role="status"></p>');
    d.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.go) { d.close(); app().showPiece(b.dataset.go); } else if (b.dataset.del) { D.unlog(m, b.dataset.del); save(); diary(); }
      else if ('add' in b.dataset) { const day = d.querySelector('#diaryday').value; if (!D.okDay(day) || day > today()) { d.querySelector('.say').textContent = 'Choose today or a day before.'; return; } D.log(m, day, show); save(); diary(); } });
  }

  /* ---- an outfit as a picture: the figure as it stands on the page, with the names ---- */
  const load = (u) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = u; });
  async function card(items) {
    const W = 1080, H = 1350, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = W; c.height = H; await Promise.all(['600 40px "Libre Franklin"', '40px "Bebas Neue"'].map((x) => document.fonts.load(x).catch(() => 0)));
    const st = getComputedStyle(document.body), text = st.getPropertyValue('--text') || 'sans-serif', disp = st.getPropertyValue('--display') || text, rows = items.slice(0, 7), foot = 150 + rows.length * 50, top = H - foot; g.fillStyle = '#6b8096'; g.fillRect(0, 0, W, H);
    const cv = $('stage'), flat = $('flat') && $('flat').querySelector('svg');
    if (app().has3d()) {
      /* the part of the picture that no panel covers, around the figure */
      const r = cv.getBoundingClientRect(), k = cv.width / r.width, pl = $('plate').getBoundingClientRect(), side = pl.left > innerWidth * 0.4, w = side ? pl.left - r.left : r.width, up = side ? null : [$('dock'), $('plate')].map((e) => e.getBoundingClientRect()).filter((b) => b.height > 20).map((b) => b.top), h = Math.min(r.height, up && up.length ? Math.max(200, Math.min(...up) - r.top) : r.height), t0 = Math.min(56, h * 0.1);
      const want = W / top, sh = h - t0, sw = Math.min(w, sh * want), z = Math.min(W / sw, top / sh); g.drawImage(cv, 2 * k, (t0 + 2) * k, 4 * k, 4 * k, 0, 0, W, top); g.imageSmoothingQuality = 'high'; const x0 = (w - sw) / 2, m = (W - sw * z) / 2, y0 = (top - sh * z) / 2; g.drawImage(cv, x0 * k, t0 * k, sw * k, sh * k, m, y0, sw * z, sh * z);
      /* a narrow window: the edges of the room go on to the sides */ if (m > 0) { g.drawImage(cv, x0 * k, t0 * k, 2, sh * k, 0, y0, m + 1, sh * z); g.drawImage(cv, (x0 + sw) * k - 2, t0 * k, 2, sh * k, W - m - 1, y0, m + 1, sh * z); }
    } else if (flat) { const s = flat.cloneNode(true), b = flat.getBoundingClientRect(); s.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); s.setAttribute('width', b.width); s.setAttribute('height', b.height); const i = await load('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(s))), z = Math.min(W / b.width, (top - 40) / b.height); g.drawImage(i, (W - b.width * z) / 2, 20, b.width * z, b.height * z); }
    g.fillStyle = '#fff'; g.fillRect(0, top, W, foot); g.fillStyle = '#000'; g.textBaseline = 'middle'; const fit = (t, w) => { while (g.measureText(t).width > w && t.length > 3) t = t.slice(0, -2).trimEnd() + '…'; return t; };
    rows.forEach((p, i) => { const y = top + 62 + i * 50; g.fillStyle = p.colours[0].hex; g.beginPath(); g.arc(80, y, 15, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; g.stroke(); g.fillStyle = '#000'; g.font = '500 34px ' + text; g.fillText(fit(p.name, W - 190), 120, y + 2); });
    g.font = '400 46px ' + disp; g.fillText('WEARABOUTS', 64, H - 52); return new Promise((ok) => c.toBlob(ok, 'image/png'));
  }
  async function share(items) {
    /* just after a change the figure is a rough draft: the picture waits for the sharp one */
    if (!app().sharp()) { app().slip('Making the picture…'); for (const end = Date.now() + 15000; !app().sharp() && Date.now() < end;) await new Promise((ok) => setTimeout(ok, 100)); }
    const b = await card(items).catch(() => null); if (!b) return app().slip('The picture could not be made.'); const file = new File([b], 'outfit-' + today() + '.png', { type: 'image/png' }), url = URL.createObjectURL(b), can = !!(navigator.canShare && navigator.canShare({ files: [file] })), face = app().has3d() && app().isMe() && !!window.GoFigureFace.now();
    const d = window.GFBox('sharebox', 'Share', '<img id="sharepic" alt="The outfit with the names of its clothes">' + (face ? '<p>Your face is on the figure, so it is in this picture.</p>' : '') + '<div class="acts-row">' + (can ? '<button type="button" class="btn solid" data-s>Share</button>' : '') + '<a class="btn' + (can ? '' : ' solid') + '" download="' + file.name + '">Save the picture</a></div><p class="say" role="status"></p>');
    d.querySelector('#sharepic').src = url; d.querySelector('a').href = url; d.addEventListener('close', () => setTimeout(() => URL.revokeObjectURL(url), 10000));
    if (can) d.querySelector('[data-s]').onclick = () => navigator.share({ files: [file], title: 'My outfit' }).catch((e) => { if (e.name !== 'AbortError') d.querySelector('.say').textContent = 'Sharing did not work. Save the picture instead.'; });
  }

  /* ---- a closet that is only in this browser can be lost with it: say so once a month ---- */
  const LSB = 'wearabouts-backup-at', since = () => { try { return Date.now() - (+localStorage.getItem(LSB) || 0); } catch (e) { return 0; } }, quiet = () => { try { localStorage.setItem(LSB, String(Date.now())); } catch (e) { /* asks again */ } };
  function nudge() { const c = window.GFServer.load(); return app().isMe() && !app().editing() && me().pieces.length >= 10 && !(c && c.sync) && since() > 30 * 864e5 ? '<p class="note gfnudge">Your closet is only in this browser. Keep a copy, in case it is cleared. <button type="button" class="link" data-backup>Backup</button> <button type="button" class="link" data-gflater>Not now</button></p>' : ''; }

  document.addEventListener('click', (ev) => {
    const c = (s) => ev.target.closest && ev.target.closest(s); let el; if (!c('[data-gfwash],[data-gfclean],[data-gfall],[data-gfworn],[data-gfshare],[data-gfdiary],[data-gflater]')) return; ev.preventDefault(); ev.stopImmediatePropagation(); const menu = $('whomenu'); if (menu) { menu.remove(); document.getElementById('whobtn').setAttribute('aria-expanded', 'false'); }
    if ((el = c('[data-gfwash]'))) { const p = me().pieces.find((x) => x.id === el.dataset.gfwash); if (p) { if (p.wash) delete p.wash; else p.wash = true; save(); app().slip(p.wash ? 'In the wash: ' + p.name + '.' : 'Clean again: ' + p.name + '.', () => { if (p.wash) delete p.wash; else p.wash = true; save(); }); } }
    else if (c('[data-gfclean]')) { const l = me().pieces.filter((p) => p.wash); l.forEach((p) => { delete p.wash; }); save(); app().slip(many(l.length, 'item') + ' clean again.', () => { l.forEach((p) => { p.wash = true; }); save(); }); }
    else if (c('[data-gfall]')) { q = ''; f = 'all'; app().redraw(); } else if (c('[data-gflater]')) { quiet(); app().redraw(); }
    else if (c('[data-gfworn]')) { const ids = mine(lastItems); if (el = c('[aria-pressed="true"]')) { const was = JSON.stringify(me().diary); D.unlog(me(), today(), ids); save(); app().slip('Taken out of the diary.', () => { me().diary = D.cleanDiary(JSON.parse(was)); D.refresh(me()); save(); }); } else if (ids.length) worn(ids, today()); }
    else if (c('[data-gfshare]')) share(lastItems); else diary();
  }, true);
  window.GFWear = { money, log: worn, bar, hit, piece, acts, diary, nudge, quiet, nice, many, esc, reset: () => { q = ''; f = 'all'; } };
})();
