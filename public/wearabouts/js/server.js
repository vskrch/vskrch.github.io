/* The optional server (folder server/ of the repository): one shared AI key behind personal access codes, and the closet on several devices.
   window.GFServer: load, save, forget, call, home. window.GFSync: now, done, state. window.GFConnect: the parts that need no browser. */
(function (g) {
  'use strict';
  const okUrl = (u) => /^https:\/\/[^/?#\s]+(\/[^?#\s]*)?$/.test(u) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(u);
  const bare = (u) => u.replace(/\/+$/, '');

  /* what a person pasted: an access code, or a whole invitation link. home: the only server that is accepted here, or '' for any.
     -> { url, code } (url is '' for a bare code without a home) or { error } */
  function readInvite(text, home) {
    const t = String(text || '').trim(), broken = { error: 'This invitation link is not complete. Copy the whole link again.' };
    if (!t) return { error: 'Enter your access code, or paste your invitation link.' };
    if (!t.includes('#join=')) return /^[\w-]+$/.test(t) ? { url: home || '', code: t } : { error: 'This is not an access code or an invitation link. Copy it again.' };
    const m = /#join=([^~\s]+)~([\w-]+)$/.exec(t); if (!m) return broken;
    let url, far; try { url = bare(decodeURIComponent(m[1])); far = new URL(url); } catch (e) { return broken; }
    if (!okUrl(url)) return broken;
    if (home && bare(far.href) !== home) return { error: 'This link is for another server: ' + far.host + '. Ask for a link to this one, or press “Use another server”.' };
    return { url: home || url, code: m[2] };
  }

  /* how each AI app is connected. url: the address of the MCP server. Every step is { text, copy: [[label, value]] }.
     The names of the menus of other companies change, so they are few and careful. */
  function apps(url, key) {
    const one = url + '/' + key, head = 'Authorization: Bearer ' + key, step = (text, ...copy) => ({ text, copy });
    return [
      { id: 'claude', name: 'Claude', steps: [step('In Claude, open Settings, then Connectors, and add a custom connector.'), step('Name it Wearabouts and paste this address. It holds the key, so leave any sign-in fields empty.', ['Address with the key', one]), step('Turn the connector on in a chat.')] },
      { id: 'chatgpt', name: 'ChatGPT', steps: [step('In ChatGPT on the web, open Settings and look for Apps or Connectors. Some plans need developer mode first.'), step('Create a custom connector named Wearabouts with this address. For sign-in, choose no authentication.', ['Address with the key', one]), step('Select it in a chat.')] },
      { id: 'code', name: 'Claude Code', steps: [step('Run this in a terminal.', ['Command', 'claude mcp add --transport http wearabouts ' + url + ' --header "' + head + '"']), step('Start Claude Code and type /mcp to check that wearabouts is connected.')] },
      { id: 'cursor', name: 'Cursor', steps: [step('In Cursor, open the settings for MCP and add a server. This opens the file mcp.json.'), step('Put this in the file and save it. If the file already has servers, add only the wearabouts part.', ['Text for mcp.json', JSON.stringify({ mcpServers: { wearabouts: { url, headers: { Authorization: 'Bearer ' + key } } } }, null, 2)])] },
      { id: 'muse', name: 'Muse', steps: [step('Send this message in a Muse chat.', ['Message for Muse', 'Create a custom connector called Wearabouts for the MCP server at ' + url + ' (streamable HTTP). It needs an API key in the header "Authorization: Bearer <key>". Ask me for the key in your secure prompt.']), step('When Muse asks for the key in its secure prompt, paste this.', ['Key', key])] },
      { id: 'other', name: 'Other', steps: [step('If the app can send a header, use this address and this header.', ['Address', url], ['Header', head]), step('If it has only one field for an address, use this one. It holds the key.', ['Address with the key', one])] },
    ];
  }
  /* the same apps where the server has a sign-in: only the address is pasted, and the app opens Wearabouts, where the person presses Allow */
  function signInApps(url) {
    const step = (text, ...copy) => ({ text, copy }), address = ['Address', url];
    return [
      { id: 'chatgpt', name: 'ChatGPT', steps: [step('In ChatGPT on the web, open Settings and turn on developer mode. Custom apps need it; look under Apps or Connectors.'), step('Create a custom app (connector) named Wearabouts with this address. For sign-in, choose OAuth.', address), step('ChatGPT opens Wearabouts: press Allow there. Then select Wearabouts in a chat. ChatGPT may ask before it saves something.')] },
      { id: 'claude', name: 'Claude', steps: [step('In Claude, open Settings, then Connectors, and add a custom connector.'), step('Name it Wearabouts and paste this address. Leave the other fields empty.', address), step('Press Connect. Claude opens Wearabouts: press Allow there. Then turn the connector on in a chat.')] },
      { id: 'muse', name: 'Muse', steps: [step('In muse.ai, open Settings, then Connectors, and add a custom connector with this address.', address), step('Or send this message in a Muse chat and ask it to add the connector.', ['Message for Muse', 'Add a custom connector called Wearabouts for the MCP server at ' + url + ' (streamable HTTP, with sign-in by OAuth).']), step('If Muse opens Wearabouts, press Allow there. Meta may change or limit custom connectors, so it may not work for every account.')] },
      { id: 'code', name: 'Claude Code', steps: [step('Run this in a terminal.', ['Command', 'claude mcp add --transport http wearabouts ' + url]), step('Start Claude Code, type /mcp, choose wearabouts and sign in. Wearabouts opens: press Allow.')] },
      { id: 'cursor', name: 'Cursor', steps: [step('In Cursor, open the settings for MCP and add a server. This opens the file mcp.json.'), step('Put this in the file and save it. If the file already has servers, add only the wearabouts part.', ['Text for mcp.json', JSON.stringify({ mcpServers: { wearabouts: { url } } }, null, 2)]), step('Cursor shows that the server needs a sign-in. Start it, and press Allow in Wearabouts.')] },
      { id: 'other', name: 'Other', steps: [step('Add this address as a remote MCP server (streamable HTTP).', address), step('The app must support sign-in with OAuth. It opens Wearabouts: press Allow there.')] },
    ];
  }
  g.GFConnect = { okUrl, readInvite, apps, signInApps };
})(globalThis);

(function () {
  'use strict';
  if (typeof window === 'undefined') return; // the tests load only the part above
  const KEY = 'styler-booth-server', okUrl = window.GFConnect.okUrl;
  /* this website is also the server, when the build said so in the page */
  const home = () => (document.querySelector('meta[name="wearabouts-server"][content="same-origin"]') ? location.origin : '');
  const load = () => { try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); return c && okUrl(c.url) && c.code ? c : null; } catch (e) { return null; } };
  const save = (c) => {
    const was = load(); if (was && (was.url !== c.url || was.code !== c.code) && window.GFStore) window.GFStore.del('syncbase'); // another account: what was last synced says nothing about it
    localStorage.setItem(KEY, JSON.stringify({ url: c.url, code: c.code, name: c.name || '', sync: !!c.sync }));
  };
  const forget = () => { try { localStorage.removeItem(KEY); } catch (e) {} if (window.GFStore) window.GFStore.del('syncbase'); };
  async function call(path, o) {
    o = o || {}; const c = o.creds || load(); if (!c) throw Object.assign(new Error('Not signed in to a server.'), { code: 'not_granted' });
    let r;
    try { r = await fetch(c.url.replace(/\/+$/, '') + path, { method: o.method || (o.body ? 'POST' : 'GET'), signal: o.signal, headers: Object.assign({ authorization: 'Bearer ' + c.code }, o.body ? { 'content-type': 'application/json' } : {}), body: o.body ? JSON.stringify(o.body) : undefined, credentials: 'omit', referrerPolicy: 'no-referrer' }); }
    catch (e) { throw Object.assign(new Error('No answer from ' + new URL(c.url).host + '. Check the connection and the address.'), { code: o.signal && o.signal.aborted ? 'cancelled' : 'offline' }); }
    let d = null; try { d = await r.json(); } catch (e) {}
    if (r.ok && d) return d;
    const er = (d && d.error) || {}; throw Object.assign(new Error(er.message || (r.status === 413 && !d ? 'These pictures are too large for the server. Use fewer or smaller ones.' : 'The server answered with status ' + r.status + '.')), { status: r.status, data: d, code: r.status === 401 ? 'not_granted' : r.status === 402 || r.status === 429 ? 'rate_limited' : er.code || 'failed' });
  }
  window.GFServer = { load, save, forget, call, okUrl, home };

  /* ---- sync: the profile is joined three ways (js/merge.js), a picture is sent only when it changed ---- */
  const st = { busy: false, at: 0, err: '', again: false }; let timer = 0;
  const say = () => window.dispatchEvent(new Event('gf-sync'));
  const sum = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
  const J = JSON.stringify;
  async function round() {
    const A = window.GoFigureApp, base = (await window.GFStore.get('syncbase')) || null, far = await call('/v1/closet'), seen = A.state.me.updated || 0;
    const mine = JSON.parse(J(A.state.me)), theirs = far.profile ? far.profile.me : {}, m = window.GFMerge(base && base.me, mine, theirs);
    const cuts = Object.assign({}, A.cuts); for (const a in m.renamed) if (cuts[a]) { cuts[m.renamed[a]] = cuts[a]; delete cuts[a]; }
    // the pictures: the same rule, by their sums
    const had = (base && base.pics) || {}, there = {}; far.pics.forEach((p) => { there[p.id] = p.sum; });
    const pics = {}, send = [], get = [];
    for (const p of m.me.pieces) {
      const h = cuts[p.id] ? await sum(cuts[p.id].url) : '', t = there[p.id] || '';
      if (h === t) { if (h) pics[p.id] = h; } else if (t && (!h || h === had[p.id])) { get.push(p.id); pics[p.id] = t; } else { send.push(p.id); pics[p.id] = h; }
    }
    for (const id of send) await call('/v1/pics/' + encodeURIComponent(id), { method: 'PUT', body: { sum: pics[id], pic: cuts[id] } });
    for (const id of get) { const r = await call('/v1/pics/' + encodeURIComponent(id)), v = window.GFStore.cleanPic(r.pic); if (v) cuts[id] = v; }
    const units = base && base.units === A.state.units && far.profile ? far.profile.units : A.state.units;
    const keep = new Set(m.me.pieces.map((p) => p.id)), stale = Object.keys(there).some((id) => !keep.has(id));
    if (J(m.me) !== J(theirs) || !far.profile || far.profile.units !== units || stale) await call('/v1/closet', { method: 'PUT', body: { rev: far.rev, profile: { v: 3, units, me: m.me }, pics: [...keep] } });
    if ((A.state.me.updated || 0) !== seen) return false; // changed here while this ran: once more, with the new state
    A.takeProfile({ v: 3, units, me: m.me }, cuts, J(m.me) !== J(mine));
    await window.GFStore.set('syncbase', { me: JSON.parse(J(m.me)), units, pics });
    /* what an AI chat left through the connector. It is taken off the server first, so that two devices do not both add it */
    const box = (await call('/v1/inbox')).items; if (box.length) { await call('/v1/inbox', { body: { taken: box[box.length - 1].n } }); box.forEach((x) => { try { if (A.deliver(x.body)) window.dispatchEvent(new CustomEvent('gf-delivered', { detail: x.body })); } catch (e) {} }); }
    return true;
  }
  async function now() {
    const c = load(), A = window.GoFigureApp; if (!c || !c.sync || !A || A.safe()) return; if (st.busy) { st.again = true; return; }
    if (A.editing()) return later(8000);
    st.busy = true; st.err = ''; say();
    try { for (let i = 0; i < 4; i++) { try { if (await round()) break; } catch (e) { if (e.status !== 409 || i === 3) throw e; } } st.at = Date.now(); }
    catch (e) { st.err = e.message; }
    st.busy = false; say(); if (st.again) { st.again = false; later(500); }
  }
  const later = (ms) => { clearTimeout(timer); timer = setTimeout(now, ms); };
  /* a sync that starts after this call has finished. -> true when it worked */
  const done = (ms) => new Promise((ok) => {
    const from = Date.now(), end = (v) => { clearTimeout(t); window.removeEventListener('gf-sync', look); ok(v); };
    const look = () => { if (!st.busy && !st.again && (st.err || st.at >= from)) end(!st.err && st.at >= from); }, t = setTimeout(() => end(false), ms);
    window.addEventListener('gf-sync', look); now();
  });
  window.GFSync = { now, done, state: st };
  window.addEventListener('gf-ready', () => later(1200));
  window.addEventListener('gf-saved', () => later(4000));
  window.addEventListener('online', () => later(1000));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) later(800); });

  /* An invitation link: …/wearabouts/#join=<address>~<code>. The part after # is never sent to a server. It is used only after a yes. */
  window.addEventListener('gf-ready', () => {
    const m = /^#join=(.+)~([\w-]+)$/.exec(location.hash); if (!m) return; history.replaceState(null, '', location.pathname + location.search);
    let url = ''; try { url = decodeURIComponent(m[1]); } catch (e) {} if (!okUrl(url)) return;
    const d = window.GFBox('joinbox', 'Sign in', '<p>This link signs you in to the Wearabouts server <b></b>.</p><p>Then your closet can be the same on your devices, if you turn sync on. If this server has a shared AI, you can use it without a key of your own, and the words and photos that you give the AI go through this server. Continue only if you know who sent you the link.</p><p class="say" role="status"></p><div class="acts-row"><button type="button" class="btn solid" data-yes>Sign in</button></div>');
    d.querySelector('b').textContent = new URL(url).host;
    d.querySelector('[data-yes]').onclick = async (ev) => {
      const b = ev.target; b.disabled = true;
      try {
        const me = await call('/v1/me', { creds: { url, code: m[2] } }), old = load(); save({ url, code: m[2], name: me.name, sync: !!(old && old.sync && old.url === url && old.code === m[2]) });
        d.close(); if (!window.GoFigureBackup.joined(me, true)) window.GoFigureBackup.open(); // the next step: the switch for sync
      } catch (e) { d.querySelector('.say').textContent = e.message; b.disabled = false; b.focus(); }
    };
  });
})();
