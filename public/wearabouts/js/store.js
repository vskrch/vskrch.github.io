/* Pictures and larger records, in IndexedDB of this browser (localStorage holds only about 5 MB). window.GFStore
   pics: the cut-out picture of each piece of clothing, by its id. kv: single records, such as the last synced copy. */
(function () {
  'use strict';
  let known = {}; // what the database holds: id -> url
  const opening = new Promise((ok) => {
    try {
      const r = indexedDB.open('go-figure', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('pics'); r.result.createObjectStore('kv'); };
      r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); };
      r.onerror = r.onblocked = () => ok(null); // a private window can refuse it
    } catch (e) { ok(null); }
  });
  const run = async (name, mode, fn) => {
    const db = await opening; if (!db) return undefined;
    return new Promise((ok, no) => { const t = db.transaction(name, mode), q = fn(t.objectStore(name)); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => no(t.error || new Error('not saved')); });
  };
  const good = (v) => v && typeof v.url === 'string' && /^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v.url) && v.w > 0 && v.h > 0;
  const cleanPic = (v) => (good(v) ? { url: v.url, w: +v.w, h: +v.h, card: !!v.card } : null);
  window.GFStore = {
    cleanPic,
    async pics() {
      const db = await opening; if (!db) return null;
      return new Promise((ok) => {
        const out = {}, c = db.transaction('pics').objectStore('pics').openCursor();
        c.onsuccess = () => { const x = c.result; if (!x) return ok(out); const v = cleanPic(x.value); if (v) { out[x.key] = v; known[x.key] = v.url; } x.continue(); };
        c.onerror = () => ok(null);
      });
    },
    /* true: every picture is saved. false: there is no database, or no room */
    async savePics(all) {
      if (!(await opening)) return false;
      const put = Object.keys(all).filter((k) => known[k] !== all[k].url), del = Object.keys(known).filter((k) => !all[k]);
      if (!put.length && !del.length) return true;
      try {
        await run('pics', 'readwrite', (s) => { put.forEach((k) => s.put(all[k], k)); del.forEach((k) => s.delete(k)); });
        put.forEach((k) => { known[k] = all[k].url; }); del.forEach((k) => { delete known[k]; });
        if (put.length && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
        return true;
      } catch (e) { return false; }
    },
    get: (k) => run('kv', 'readonly', (s) => s.get(k)).catch(() => undefined),
    set: (k, v) => run('kv', 'readwrite', (s) => { s.put(v, k); }).catch(() => {}),
    del: (k) => run('kv', 'readwrite', (s) => { s.delete(k); }).catch(() => {}),
    async clear() { known = {}; try { await run('pics', 'readwrite', (s) => { s.clear(); }); await run('kv', 'readwrite', (s) => { s.clear(); }); } catch (e) {} },
  };

  /* one kind of box for the newer parts of the page */
  /* A person who works with the keys keeps the place: when a button is drawn again, the same button gets the focus, and when a box closes, the button that opened it. */
  const CAN = 'a[href], button:not(:disabled), input:not(:disabled):not([hidden]):not([type="hidden"]), select:not(:disabled), textarea:not(:disabled), summary, [tabindex="0"]';
  const seen = (d, q) => [...d.querySelectorAll(q)].filter((e) => e.checkVisibility());
  function mark(d, e) { const q = e.id ? '#' + CSS.escape(e.id) : e.tagName.toLowerCase() + [...e.attributes].filter((a) => /^data-/.test(a.name)).map((a) => '[' + a.name + '="' + CSS.escape(a.value) + '"]').join(''); return { q, i: seen(d, q).indexOf(e), n: seen(d, CAN).indexOf(e), text: /^(INPUT|TEXTAREA)$/.test(e.tagName) }; }
  function put(d, m) { if (m.text && !matchMedia('(pointer: fine)').matches) return; const same = seen(d, m.q), all = seen(d, CAN), e = same[Math.min(m.i, same.length - 1)]; for (const x of [e, all[Math.min(m.n, all.length - 1)], d.querySelector('[data-close]')]) if (x) { x.focus(); if (document.activeElement === x) return; } }
  const lost = () => { const a = document.activeElement; return !a || a === document.body || !a.isConnected; };
  window.GFKeep = function (d, from) {
    let last = null; const back = from || (document.activeElement !== document.body && document.activeElement) || null, menu = !!(back && back.closest && back.closest('#whomenu')); d._back = back;
    d.addEventListener('focusin', (ev) => { if (ev.target !== d && !ev.target.closest('.slip')) last = d._last = mark(d, ev.target); });
    new MutationObserver(() => { if (d.open && last && (lost() || document.activeElement === d)) put(d, last); }).observe(d, { childList: true, subtree: true });
    d.addEventListener('close', () => setTimeout(() => { if (!lost() || document.querySelector('dialog[open]')) return; const e = back && back.isConnected && !menu ? back : document.getElementById('whobtn'); if (e) e.focus(); }, 0));
  };
  /* what a screen reader says: one place for all short messages. A box covers the page, so an open box has a place of its own. */
  window.GFSay = function (text) {
    if (!text) return; const d = [...document.querySelectorAll('dialog[open]')].pop() || document.body; let r = [...d.children].find((x) => x.classList.contains('gfsay')), wait = 0;
    if (!r) { r = document.createElement('div'); r.className = 'sr gfsay'; r.setAttribute('role', 'log'); r.setAttribute('aria-live', 'polite'); d.appendChild(r); wait = 250; }
    setTimeout(() => { const p = document.createElement('p'); p.textContent = text; r.appendChild(p); setTimeout(() => p.remove(), 12000); }, wait);
  };
  /* what each pop-up is for, in one line */
  const HELP = {
    picksbox: 'Things to buy. Say what you need, and keep what you like on your wish list.',
    weekbox: 'Pick a place and days. You get an outfit for each day and a packing list.',
    diarybox: 'Note what you wore. See what you wear most, and what you never wear.',
    bakbox: 'Save your closet to a file, bring it back, or keep two devices the same.',
    sharebox: 'Send the picture to someone, or save it on this device.'
  };
  window.GFBox = function (id, title, html) {
    const old = document.getElementById(id), was = old && old.open ? { back: old._back, last: old._last } : null; if (old) old.remove();
    const d = document.createElement('dialog'); d.id = id; d.className = 'gfbox'; d.setAttribute('aria-labelledby', id + '-h');
    d.innerHTML = '<div class="gfhead"><h2 id="' + id + '-h">' + title + '</h2><button type="button" class="btn sm" data-close>Close</button></div>' + (HELP[id] ? '<p class="gfhelp">' + HELP[id] + '</p>' : '') + html;
    d.addEventListener('keydown', (ev) => ev.stopPropagation());
    d.addEventListener('close', () => d.remove());
    d.querySelector('[data-close]').onclick = () => d.close();
    window.GFKeep(d, was && was.back); document.body.appendChild(d); d.showModal(); if (was && was.last) queueMicrotask(() => put(d, was.last)); window.dispatchEvent(new Event('gf-box')); return d;
  };
})();
