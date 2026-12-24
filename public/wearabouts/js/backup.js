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
    d.querySelector('#baksave').onclick = () => { const b = new Blob([J(file())], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'wearabouts-backup-' + A.S.today() + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); window.GFWear.quiet(); say('Saved: ' + a.download + ' (' + Math.max(1, Math.round(b.size / 1024)) + ' KB).'); };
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
      if (c.sync) {
        const b = document.createElement('div'); el.append(b); b.innerHTML = '<h3>Use the closet in an AI chat</h3><p>A connector (MCP) lets Meta Muse, ChatGPT or another AI app look at your closet, get the forecast and suggest outfits. It cannot delete anything, and you can undo what it adds. The AI app then sees your clothes, measurements, skin colour and city.</p><div data-mcp></div>';
        const box = b.querySelector('[data-mcp]'), show = async (made) => {
          if (made) { box.innerHTML = '<p>Copy both now. The key is shown only once.</p><label class="lab" for="mcpurl">Address of the MCP server</label><input class="field" id="mcpurl" readonly><label class="lab" for="mcpkey">Key (header: Authorization: Bearer …)</label><input class="field" id="mcpkey" readonly><label class="lab" for="mcpone">Only one field in the AI app? Use this address instead, and share it with nobody</label><input class="field" id="mcpone" readonly><label class="lab" for="mcpsay">For Muse, send this in a chat. It asks for the key by itself</label><textarea class="field" id="mcpsay" rows="3" readonly></textarea>';
            const v = { mcpurl: made.url, mcpkey: made.key, mcpone: made.url + '/' + made.key, mcpsay: 'Create a custom connector called Wearabouts for the MCP server at ' + made.url + ' (streamable HTTP). It needs an API key in the header "Authorization: Bearer <key>". Ask me for the key in your secure prompt.' }; for (const k in v) { const f = box.querySelector('#' + k); f.value = v[k]; f.onclick = () => f.select(); } }
          const r = made ? { connector: {} } : await S.call('/v1/connector').catch(() => null); if (!r || !box.isConnected) return; const row = document.createElement('div'); row.className = 'acts-row'; if (!made) box.textContent = '';
          if (r.connector && !made) { const p = document.createElement('p'); p.className = 'm'; p.textContent = r.connector.used ? 'Connected. Last used ' + new Date(r.connector.used).toLocaleString() + '.' : 'A key exists. No app has used it yet.'; box.append(p); }
          const mk = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: r.connector ? 'Make a new key' : 'Make a connector' }); mk.onclick = async () => { mk.disabled = true; try { d.gfkey = await S.call('/v1/connector', { body: {} }); show(d.gfkey); } catch (e) { say(e.message); mk.disabled = false; } }; if (!made) row.append(mk);
          if (r.connector) { const off = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'End the connector' }); off.onclick = async () => { try { await S.call('/v1/connector', { method: 'DELETE' }); d.gfkey = null; say('The key no longer works.'); show(); } catch (e) { say(e.message); } }; row.append(off); } box.append(row); };
        if (d.gfkey) show(d.gfkey); else show();
      }
      const nw = el.querySelector('[data-now]'); if (nw) nw.onclick = () => window.GFSync.now();
      el.querySelector('[data-out]').onclick = () => { S.forget(); if (window.GoFigureAI) window.GoFigureAI.leftServer(); draw(); say('Signed out. The clothes stay on this device, and the server keeps its copy.'); };
    };
    window.addEventListener('gf-sync', draw); draw();
  }
  document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('[data-backup]'); if (!b) return; ev.preventDefault(); ev.stopImmediatePropagation(); const m = document.getElementById('whomenu'); if (m) { m.remove(); document.getElementById('whobtn').setAttribute('aria-expanded', 'false'); } open(); }, true);
  window.GoFigureBackup = { file, check, restore, open };
})();
