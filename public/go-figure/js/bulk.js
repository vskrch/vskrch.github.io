/* Clothes from many photos: each one is cut out and read on this device, named by the AI when one is connected, and shown in one list to check.
   Nothing goes into the closet before "Add". window.GoFigureBulk.add(files) */
(function () {
  'use strict';
  const MAX = 60, SURE = 0.75, SIDE = 1200;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const breath = () => new Promise((r) => setTimeout(r));

  async function read(file) {
    let bmp = null;
    try { bmp = await createImageBitmap(file); } catch (e) {
      // some browsers open a HEIC photo only as an <img>
      const u = URL.createObjectURL(file); try { const im = new Image(); im.src = u; await im.decode(); bmp = im; } catch (x) { return null; } finally { setTimeout(() => URL.revokeObjectURL(u), 1000); }
    }
    const w = bmp.naturalWidth || bmp.width, h = bmp.naturalHeight || bmp.height; if (!w || !h) return null;
    const k = Math.min(1, SIDE / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); if (bmp.close) bmp.close(); return c;
  }
  /* 64 bits of light and dark: two photos of the same thing differ in a few of them */
  function print(src) {
    const c = document.createElement('canvas'); c.width = 9; c.height = 8; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, 9, 8); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, 9, 8);
    const d = g.getImageData(0, 0, 9, 8).data, l = (x, y) => { const i = (y * 9 + x) * 4; return d[i] * 3 + d[i + 1] * 6 + d[i + 2]; }, out = []; for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) out.push(l(x, y) > l(x + 1, y) + 6 ? 1 : 0); return out;
  }
  const apart = (a, b) => a.reduce((n, v, i) => n + (v !== b[i] ? 1 : 0), 0);
  async function printOf(url) { try { const im = new Image(); im.src = url; await im.decode(); return print(im); } catch (e) { return null; } }

  async function add(files) {
    const A = window.GoFigureApp, S = A.S, all = [].slice.call(files), room = Math.max(0, A.MAX - A.state.me.pieces.length), list = all.slice(0, Math.min(MAX, room));
    if (!all.length || document.getElementById('bulkbox')) return;
    if (!list.length) return A.slip('The closet is full: it holds ' + A.MAX + ' items. Delete some first.');
    const rows = [], bad = []; let stopped = false, busy = true;
    const d = window.GFBox('bulkbox', 'Check the new clothes', '<p id="bulksay" role="status"></p><progress id="bulkbar" max="' + list.length + '" value="0"></progress><ul class="gfrows" id="bulkrows"></ul><p class="m" id="bulkbad"></p><div class="gffoot"><button type="button" class="btn solid" id="bulkadd" disabled>Add</button><button type="button" class="btn" data-no>Cancel</button><span class="m">Colours are read from the photo. Sleeve, length and fabric can be changed later: press an item in Clothes.</span></div>');
    const $ = (i) => d.querySelector('#' + i), over = all.length - list.length;
    d.addEventListener('close', () => { stopped = true; });
    d.querySelector('[data-no]').onclick = () => d.close();
    const count = () => {
      const on = rows.filter((r) => r.on), chk = on.filter((r) => r.check).length, wait = rows.some((r) => r.naming);
      $('bulksay').textContent = busy ? 'Working on photo ' + Math.min(list.length, rows.length + bad.length + 1) + ' of ' + list.length + '…' : on.length + (on.length === 1 ? ' item' : ' items') + ' to add.' + (chk ? ' Check the type of ' + chk + '.' : '') + (wait ? ' The AI is still naming some of them.' : '') + (over ? ' ' + over + ' more photos were left out: ' + (room < MAX ? 'the closet holds ' + A.MAX + ' items.' : MAX + ' at a time.') : '');
      $('bulkadd').textContent = on.length ? 'Add ' + on.length : 'Add'; $('bulkadd').disabled = busy || !on.length; $('bulkbar').value = rows.length + bad.length; $('bulkbar').hidden = !busy;
      $('bulkbad').textContent = bad.length ? 'Could not be opened: ' + bad.slice(0, 6).join(', ') + (bad.length > 6 ? ' and ' + (bad.length - 6) + ' more' : '') + '. This browser may not read HEIC photos: export them as JPEG.' : '';
    };
    const KN = Object.fromEntries(S.KINDS.map((k) => [k[0], k[1].toLowerCase()])), auto = (r) => S.cap1((r.d.colours.length > 1 ? 'patterned ' : '') + S.plainName(S.hexLab(r.d.colours[0].hex)).toLowerCase() + ' ' + (r.d.cut === 'jeans' ? 'jeans' : r.d.cut === 'shirt' ? 'shirt' : r.d.kind === 'top' && r.d.sleeve === 'short' ? 'T-shirt' : r.d.kind === 'layer' ? 'jacket' : r.d.kind === 'hat' ? 'hat' : KN[r.d.kind])).slice(0, 60);
    const paint = (r) => {
      const li = r.li; li.classList.toggle('off', !r.on); li.classList.toggle('chk', r.check && r.on);
      li.querySelector('[data-f=on]').checked = r.on; li.querySelector('[data-f=kind]').value = r.d.kind; li.querySelector('[data-f=col]').value = r.d.colours[0].hex;
      const n = li.querySelector('[data-f=name]'); if (document.activeElement !== n) n.value = r.name;
      li.querySelector('.say').textContent = r.same ? 'Looks the same as ' + r.same + '.' : r.naming ? 'The AI is naming it…' : r.check ? 'The page is not sure. Check the type.' : '';
    };
    const make = (r, i) => {
      const li = document.createElement('li'); r.li = li;
      li.innerHTML = '<input type="checkbox" data-f="on" aria-label="Add item ' + (i + 1) + '"><img alt="" src="' + r.cut.url + '"><div><input class="field" data-f="name" maxlength="60" aria-label="Name of item ' + (i + 1) + '"><div class="two"><select class="field" data-f="kind" aria-label="Type of item ' + (i + 1) + '">' + S.KINDS.map((k) => '<option value="' + k[0] + '">' + esc(k[1]) + '</option>').join('') + '</select><input type="color" data-f="col" aria-label="Main colour of item ' + (i + 1) + '"></div><span class="say m"></span></div>';
      li.addEventListener('input', (ev) => {
        const f = ev.target.dataset.f; if (!f) return;
        if (f === 'on') r.on = ev.target.checked;
        if (f === 'name') { r.name = ev.target.value; r.own = !!r.name.trim(); }
        if (f === 'kind') { r.d.kind = ev.target.value; r.d.hem = ''; r.d.cut = ''; r.d.cloth = ''; r.check = false; r.typed = true; }
        if (f === 'col') { const hex = ev.target.value; r.d.colours = [{ n: S.nearestWada(S.hexLab(hex)).w.name, hex, share: 100 }]; r.coloured = true; }
        if ((f === 'kind' || f === 'col') && !r.own) r.name = auto(r);
        paint(r); count();
      });
      $('bulkrows').appendChild(li); paint(r);
    };
    const name = async (r, c) => {
      r.naming = true; paint(r); const res = await A.nameCloth(c); r.naming = false;
      if (res && S.HEMS[res.kind]) {
        if (!r.typed) { Object.assign(r.d, { kind: res.kind, hem: res.hem, neck: res.neck, sleeve: res.sleeve, cut: typeof res.cut === 'string' ? res.cut : '', cloth: A.clothFrom(res.name) }); r.check = false; }
        if (!r.own) { if (typeof res.name === 'string' && res.name.trim() && !r.typed && !r.coloured) { r.name = S.cap1(res.name.trim()).slice(0, 60); r.own = true; } else r.name = auto(r); }
      }
      if (!stopped) { paint(r); count(); }
    };
    count();
    const have = (await Promise.all(A.state.me.pieces.map(async (p) => (A.cuts[p.id] ? { n: p.name, hex: p.colours[0].hex, h: await printOf(A.cuts[p.id].url) } : null)))).filter((x) => x && x.h);
    const open = new Set();
    for (const file of list) {
      await breath(); if (stopped) return;
      const c = await read(file), cut = c && A.cutFrom(c), cols = cut && (cut.cols && cut.cols.length ? cut.cols : S.countCloth(c, { w: c.width, h: c.height, cx: 0.5, cy: 0.5, size: 0.42 }));
      if (!cut || !cols || !cols.length) { bad.push(file.name || 'a photo'); count(); continue; }
      const r = { d: { id: 'x', kind: 'top', hem: 'hip', neck: 'crew', sleeve: 'long', cut: '', colours: cols, status: 'view', added: S.today() }, cut, on: true, check: true };
      if (A.useGuess(r.d, cut.guess) && cut.guess.p >= SURE) r.check = false;
      r.name = auto(r); const h = await printOf(cut.url), twin = h && have.find((x) => apart(x.h, h) <= 4 && S.dE(S.hexLab(x.hex), S.hexLab(cols[0].hex)) < 5); if (twin) { r.same = twin.n; r.on = false; }
      rows.push(r); make(r, rows.length - 1); if (h) have.push({ n: r.name + ' in this list', hex: cols[0].hex, h }); count();
      if (A.aiSees()) { const p = name(r, c).finally(() => open.delete(p)); open.add(p); if (open.size >= 3) await Promise.race(open); }
    }
    busy = false; if (stopped) return; count(); if (!rows.length) $('bulksay').textContent = 'None of these photos could be used.';
    $('bulkadd').onclick = () => { const on = rows.filter((r) => r.on); d.close(); A.addPieces(on.map((r) => ({ d: Object.assign({}, r.d), name: r.name.trim(), cut: { url: r.cut.url, w: r.cut.w, h: r.cut.h, card: !!r.cut.card } }))); };
  }
  window.GoFigureBulk = { add, MAX };
})();
