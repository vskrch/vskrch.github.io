/* AI agents that work in Wearabouts without a key: the page is their tool box (js/mcp.mjs). Everything is off until the person turns it on.
   In the browser: the page offers the tools itself, with WebMCP (document.modelContext, a trial in Chrome and Edge).
   On the computer: local/wearabouts.mjs is an MCP server, and hands each call to the open page. */
(function () {
  'use strict';
  /* the origin trial key of this website for WebMCP, from https://developer.chrome.com/origintrials/ (the owner of the website asks for it). Empty: WebMCP works only where the person turned it on in the browser */
  const TRIAL = '';
  if (TRIAL) { const m = document.createElement('meta'); m.httpEquiv = 'origin-trial'; m.content = TRIAL; document.head.append(m); }
  const LS = 'wearabouts-agents', app = () => window.GoFigureApp, LOCAL = location.protocol === 'http:' && location.hostname === '127.0.0.1', $ = (i) => document.getElementById(i);
  const load = () => { try { const x = JSON.parse(localStorage.getItem(LS) || '{}'); return { web: x.web === true, local: x.local === true, key: /^[\w-]{24,64}$/.test(x.key || '') ? x.key : '' }; } catch (e) { return { web: false, local: false, key: '' }; } }, save = (x) => { try { localStorage.setItem(LS, JSON.stringify(x)); } catch (e) { /* for this visit only */ } };
  let set = load(), mod = null, stop = null, stream = null, on = { web: false, local: false }; const log = [];
  const tools = () => mod || (mod = import('./mcp.mjs')), web = () => document.modelContext && typeof document.modelContext.registerTool === 'function';

  const live = {
    show: (ids) => { app().wearIds(ids); return { shown: app().outfit().map((p) => p.name), note: 'These clothes are on the figure now.' }; },
    worn: (ids, date) => { const day = date || app().S.today(); if (!window.GFDays.okDay(day) || day > app().S.today()) throw new Error('Give a day that is not in the future.'); window.GFWear.log(ids, day); return { logged: ids.length, date: day, note: 'It is in the diary, and the person can undo it.' }; },
    plan: async (o) => { const p = await window.GFWeek.make(o); window.GFWeek.open(p.id); return { place: p.place, days: p.days.map((d) => ({ date: d.day, weather: d.wx, outfit: d.ids.map((id) => (app().state.me.pieces.find((x) => x.id === id) || {}).name), missing: d.gaps || [] })), note: 'The plan is open on the screen.' }; },
  };
  /* one call of an agent. It works on the profile that is open here */
  async function exec(name, args, from) {
    const m = await tools(), A = app(); if (!A.isMe()) A.setWho('me'); if (A.safe()) throw new Error('Wearabouts is not ready.'); log.unshift({ at: new Date(), name, from }); log.length = Math.min(log.length, 30); draw();
    const closet = { read: async () => ({ profile: JSON.stringify(A.payload()) }), leave: async (b) => { if (A.editing()) throw new m.Say('The person is changing an item now. Try again in a moment.'); const d = $('weekbox'); if (d) d.close(); return A.deliver(JSON.parse(b)) !== false; } };
    try { return await m.run(name, args && typeof args === 'object' ? args : {}, { closet, live }); } catch (e) { throw e instanceof m.Say || !(e instanceof TypeError || e instanceof ReferenceError) ? e : new Error('This did not work. Try again.'); }
  }

  async function startWeb() {
    if (!web() || stop) return; const m = await tools(); stop = new AbortController(); const s = stop, names = [...m.TOOLS, ...m.LIVE];
    const all = Promise.all(names.map((t) => document.modelContext.registerTool({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: !!t.annotations.readOnlyHint, untrustedContentHint: t.name === 'get_closet' || t.name === 'get_forecast' }, execute: async (input) => { try { return await exec(t.name, input, 'browser'); } catch (e) { return { error: e.message }; } } }, { signal: s.signal })));
    if (document.modelContext.waitForToolsUntil) document.modelContext.waitForToolsUntil(all); try { await all; on.web = true; } catch (e) { s.abort(); stop = null; on.web = false; say('The browser did not accept the tools: ' + e.message); } draw();
  }
  function endWeb() { if (stop) stop.abort(); stop = null; on.web = false; }
  function startLocal() {
    if (!LOCAL || stream) return; if (!set.key) { set.key = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_'); save(set); }
    const send = (b) => fetch('/agent/done', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).catch(() => {}); stream = new EventSource('/agent/stream?key=' + set.key); stream.onopen = () => { on.local = true; draw(); }; stream.onerror = () => { on.local = false; draw(); };
    stream.onmessage = async (ev) => { let c; try { c = JSON.parse(ev.data); } catch (e) { return; } try { send({ id: c.id, result: await exec(c.name, c.args, 'computer') }); } catch (e) { send({ id: c.id, say: e.message }); } };
  }
  function endLocal() { if (stream) stream.close(); stream = null; on.local = false; }

  let note = ''; const say = (t) => { note = t; draw(); };
  const WHAT = { get_closet: 'looked at your closet', get_forecast: 'asked for the weather', save_outfit: 'suggested an outfit', add_clothes: 'added clothes', pick_for_me: 'picked products', show_outfit: 'dressed the figure', plan_days: 'planned days', log_worn: 'wrote into the diary' };
  function open() {
    const d = window.GFBox('agentbox', 'AI agents', (window.GFServer.home() ? '<div data-top></div>' : '') + '<p>Let an AI agent work in here for you, without a key: it can look at your closet and the weather, dress the figure, suggest outfits, plan a trip, pick products and add clothes. It cannot delete anything, and you can undo what it adds. It sees your clothes, measurements, skin colour, style and city, but no photos.</p><div data-body></div>');
    d.addEventListener('change', (ev) => { if (ev.target.id === 'agweb') { set.web = ev.target.checked; save(set); note = ''; if (set.web) startWeb(); else endWeb(); draw(); } if (ev.target.id === 'aglocal') { set.local = ev.target.checked; if (!set.local) set.key = ''; save(set); if (set.local) startLocal(); else endLocal(); draw(); } });
    d.addEventListener('click', async (ev) => { const b = ev.target.closest('[data-copy]'); if (b) { try { await navigator.clipboard.writeText($(b.dataset.copy).value); b.textContent = 'Copied'; } catch (e) { $(b.dataset.copy).select(); } } if (ev.target.closest('[data-tobackup]')) { d.close(); window.GoFigureBackup.open(ev.target.closest('[data-tobackup]').dataset.tobackup); } });
    note = ''; draw();
  }
  function draw() {
    const d = $('agentbox'); if (!d) return; const row = (id, l, v) => '<label class="lab" for="' + id + '">' + l + '</label><div class="gfrow"><input class="field" id="' + id + '" readonly><button type="button" class="btn sm" data-copy="' + id + '">Copy</button></div>', url = location.origin + '/mcp/' + set.key, home = window.GFServer.home();
    /* where this website is also the server, the AI chats come first: one button leads to the connector */
    const chats = home ? '<h3>In an AI chat</h3><p>Claude, ChatGPT, Muse, Cursor and other AI apps can use your closet from anywhere, through a connector (MCP).</p><div class="acts-row"><button type="button" class="btn solid" data-tobackup="connect">Connect an AI app</button></div>' : '';
    const top = d.querySelector('[data-top]'); if (top) top.innerHTML = chats;
    d.querySelector('[data-body]').innerHTML = '<h3>In this browser</h3>' + (web() ? '<label class="ck"><input type="checkbox" id="agweb"' + (set.web ? ' checked' : '') + '> <span>Offer the tools to the AI agent of this browser while this page is open.</span></label><p class="m">' + (on.web ? 'On. Ask the agent: “What should I wear today? Look in Wearabouts.”' : 'Off.') + '</p>' : '<p>This browser does not offer it to this page yet. The technique (WebMCP) is a trial in Chrome and Edge. To try it, open <b>chrome://flags/#enable-webmcp-testing</b>, turn it on and restart the browser.</p>') +
      '<h3>On this computer</h3>' + (LOCAL ? '<label class="ck"><input type="checkbox" id="aglocal"' + (set.local ? ' checked' : '') + '> <span>Let agents on this computer, such as Claude Code, Codex or Cursor, use this page while it is open.</span></label>' + (set.local ? '<p class="m">' + (on.local ? 'Ready.' : 'Connecting…') + '</p>' + row('agurl', 'Address of the MCP server (streamable HTTP). It holds a key: share it with nobody', url) + row('agcc', 'For Claude Code, in a terminal', '') + row('agio', 'For an app that starts a command (stdio)', '') : '') : '<p>Run Wearabouts on your computer, and any agent there that can use MCP works with it. <a href="https://github.com/vskrch/vskrch.github.io/tree/main/local" target="_blank" rel="noopener">How to do it</a></p>') +
      (home ? '' : '<h3>In an AI chat on the internet</h3><p>Meta Muse, ChatGPT and other chats need an address that they can reach: a Wearabouts server. <button type="button" class="link" data-tobackup>Open Backup and sync</button></p>') + (log.length ? '<h3>What agents did</h3><ul class="gflist">' + log.slice(0, 8).map((x) => '<li><span>An agent ' + (x.from === 'browser' ? 'in the browser' : 'on this computer') + ' ' + (WHAT[x.name] || 'did something') + '</span><span class="m">' + x.at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '</span></li>').join('') + '</ul>' : '') + '<p class="say" role="status"></p>';
    d.querySelector('.say').textContent = note; if ($('agurl')) { $('agurl').value = url; $('agcc').value = 'claude mcp add --transport http wearabouts ' + url; $('agio').value = 'node local/wearabouts.mjs --agent ' + url; }
  }
  window.addEventListener('gf-ready', () => { if (set.web) startWeb(); if (set.local) startLocal(); });
  document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('[data-agents]'); if (!b) return; ev.preventDefault(); ev.stopImmediatePropagation(); const m = $('whomenu'), a = $('aibox'); if (m) { m.remove(); $('whobtn').setAttribute('aria-expanded', 'false'); } if (a) a.close(); open(); }, true);
  window.GFAgents = { open, exec, forget: () => { endWeb(); endLocal(); set = { web: false, local: false, key: '' }; try { localStorage.removeItem(LS); } catch (e) { /* nothing is there */ } }, state: on };
})();
