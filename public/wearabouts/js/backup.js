/* Backup and sync: the profile and the pictures of the clothes as one file, and the switch for the server copy. The AI key is never in the file. */
(function () {
  'use strict';
  const J = JSON.stringify;
  function file() { const A = window.GoFigureApp; return { app: 'wearabouts', v: 1, at: new Date().toISOString(), profile: JSON.parse(J(A.payload())), pics: Object.assign({}, A.cuts) }; }
  function check(text) {
    let x; try { x = JSON.parse(text); } catch (e) { throw new Error('This is not a backup file.'); }
    if (!x || (x.app !== 'wearabouts' && x.app !== 'go-figure') || !x.profile || typeof x.profile !== 'object' || !x.profile.me) throw new Error('This is not a backup file of Wearabouts.');
    if (x.v > 1) throw new Error('This file is from a newer version. Reload the page and try again.');
    const pics = {}; Object.keys(x.pics || {}).slice(0, 400).forEach((k) => { const v = window.GFStore.cleanPic(x.pics[k]); if (v && k.length <= 12) pics[k] = v; });
    return { at: String(x.at || '').slice(0, 10), profile: x.profile, pics, n: (Array.isArray(x.profile.me.pieces) ? x.profile.me.pieces : []).length };
  }
  function restore(b, add) {
    const A = window.GoFigureApp, was = { p: JSON.parse(J(A.payload())), c: Object.assign({}, A.cuts) }; let me = b.profile.me, cuts = b.pics;
    if (add) { const m = window.GFMerge(null, was.p.me, me); me = Object.assign({}, was.p.me, { pieces: m.me.pieces }); cuts = Object.assign({}, b.pics); for (const k in was.c) cuts[m.renamed[k] || k] = was.c[k]; }
    A.takeProfile({ v: 3, units: b.profile.units, me: Object.assign({}, me, { updated: Date.now() }) }, cuts, true, true); A.setWho('me');
    A.slip(add ? 'The clothes were added.' : 'The backup is restored.', () => { was.p.me.updated = Date.now(); A.takeProfile(was.p, was.c, true, true); A.slip('Undone.'); });
  }
  function open() {
    const A = window.GoFigureApp, S = window.GFServer, n = A.state.me.pieces.length, np = Object.keys(A.cuts).length;
    const d = window.GFBox('bakbox', 'Backup and sync', '<h3>A file</h3><p>' + (n ? n + (n === 1 ? ' item' : ' items') + ' and ' + np + (np === 1 ? ' picture' : ' pictures') : 'Your profile') + '. The file also holds your measurements, skin colour and style. It does not hold your AI key.</p><div class="acts-row"><button type="button" class="btn solid" id="baksave">Save a backup</button><label class="btn" for="bakfile" tabindex="0">Restore from a file</label><input class="sr" type="file" id="bakfile" accept="application/json,.json"></div><div id="bakask"></div>' +
      '<h3>Several devices</h3><div id="baksync"></div><p class="say" role="status"></p>');
    const say = (t) => { d.querySelector('.say').textContent = t || ''; };
    d.querySelector('#baksave').onclick = () => { const b = new Blob([J(file())], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'wearabouts-backup-' + A.S.today() + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); say('Saved: ' + a.download + ' (' + Math.max(1, Math.round(b.size / 1024)) + ' KB).'); };
    d.querySelector('#bakfile').onchange = async (ev) => {
      const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; let b; try { b = check(await f.text()); } catch (e) { return say(e.message); } say('');
      const q = d.querySelector('#bakask'); q.innerHTML = '<p>The file is from <b></b>: ' + b.n + (b.n === 1 ? ' item' : ' items') + ', ' + Object.keys(b.pics).length + ' pictures.</p><div class="acts-row"><button type="button" class="btn solid" data-r="0">Replace my profile</button><button type="button" class="btn" data-r="1">Only add its clothes</button></div>'; q.querySelector('b').textContent = b.at || 'an unknown day';
      q.querySelectorAll('[data-r]').forEach((x) => { x.onclick = () => { d.close(); restore(b, x.dataset.r === '1'); }; });
    };
    const draw = () => {
      const el = d.querySelector('#baksync'); if (!el || !d.isConnected) return window.removeEventListener('gf-sync', draw); const c = S.load(), s = window.GFSync.state;
      if (!c) { el.innerHTML = '<p>Sync needs a Wearabouts server and an access code from the person who runs it. Without one, use the file.</p><label class="lab" for="bakurl">Server address</label><input class="field" id="bakurl" type="url" placeholder="https://" autocapitalize="off" spellcheck="false"><label class="lab" for="bakcode">Access code</label><input class="field" id="bakcode" type="password" autocomplete="off"><div class="acts-row"><button type="button" class="btn" data-in>Sign in</button></div>';
        el.querySelector('[data-in]').onclick = async () => { const x = { url: el.querySelector('#bakurl').value.trim().replace(/\/+$/, ''), code: el.querySelector('#bakcode').value.trim() }; if (!S.okUrl(x.url) || !x.code) return say('Enter an address that starts with https:// and your code.'); say('Signing in…'); try { const me = await S.call('/v1/me', { creds: x }); S.save(Object.assign(x, { name: me.name })); say(''); draw(); } catch (e) { say(e.message); } }; return; }
      el.innerHTML = '<label class="ck"><input type="checkbox" id="bakon"' + (c.sync ? ' checked' : '') + '> <span>Keep my closet the same on every device where I sign in with this code. The profile and the pictures of the clothes are then kept on <b></b>. The person who runs that server can read them.</span></label><p class="m" role="status">' + (!c.sync ? 'Off.' : s.busy ? 'Syncing…' : s.err ? 'Not synced: <i></i>' : s.at ? 'Synced at ' + new Date(s.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.' : 'Waiting…') + '</p><div class="acts-row">' + (c.sync ? '<button type="button" class="btn" data-now' + (s.busy ? ' disabled' : '') + '>Sync now</button>' : '') + '<button type="button" class="btn" data-out>Sign out</button></div>';
      el.querySelector('b').textContent = new URL(c.url).host; const i = el.querySelector('i'); if (i) i.textContent = s.err;
      el.querySelector('#bakon').onchange = (ev) => { S.save(Object.assign(c, { sync: ev.target.checked })); draw(); window.GFSync.now(); };
      const nw = el.querySelector('[data-now]'); if (nw) nw.onclick = () => window.GFSync.now();
      el.querySelector('[data-out]').onclick = () => { S.forget(); if (window.GoFigureAI) window.GoFigureAI.leftServer(); draw(); say('Signed out. The clothes stay on this device, and the server keeps its copy.'); };
    };
    window.addEventListener('gf-sync', draw); draw();
  }
  document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('[data-backup]'); if (!b) return; ev.preventDefault(); ev.stopImmediatePropagation(); const m = document.getElementById('whomenu'); if (m) m.remove(); open(); }, true);
  window.GoFigureBackup = { file, check, restore, open };
})();
