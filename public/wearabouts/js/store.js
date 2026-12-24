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
  window.GFBox = function (id, title, html) {
    const old = document.getElementById(id); if (old) old.remove();
    const d = document.createElement('dialog'); d.id = id; d.className = 'gfbox'; d.setAttribute('aria-labelledby', id + '-h');
    d.innerHTML = '<div class="gfhead"><h2 id="' + id + '-h">' + title + '</h2><button type="button" class="btn sm" data-close>Close</button></div>' + html;
    d.addEventListener('keydown', (ev) => ev.stopPropagation());
    d.addEventListener('close', () => d.remove());
    d.querySelector('[data-close]').onclick = () => d.close();
    document.body.appendChild(d); d.showModal(); window.dispatchEvent(new Event('gf-box')); return d;
  };
})();
