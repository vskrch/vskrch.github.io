/* AI settings for Wearabouts: ChatGPT with a plan or a key, OpenRouter with one sign-in, Gemini, Claude, or any OpenAI-compatible server.
   The page was written for a host that gives it window.claude.use('sample'). This file gives it the same function,
   backed by the provider and key that the person sets. Requests go straight from the browser to that provider. */
(function () {
  'use strict';
  if (window.claude && window.claude.use) return; // inside Claude: the host has its own
  const KEY = 'styler-booth-ai';
  const trim = (s) => String(s || '').trim();
  const P = {
    chatgpt: { name: 'ChatGPT', by: 'your ChatGPT plan', url: '', model: 'auto', keys: '' },
    openrouter: { name: 'OpenRouter', by: 'many models, one sign-in', url: 'https://openrouter.ai/api/v1', model: 'openrouter/auto', keys: 'https://openrouter.ai/settings/keys' },
    muse: { name: 'Muse', by: 'Meta', url: 'https://api.meta.ai/v1', model: 'muse-spark-1.3', keys: 'https://dev.meta.ai' },
    anthropic: { name: 'Claude', by: 'Anthropic', url: 'https://api.anthropic.com/v1', model: 'claude-sonnet-5-6', keys: 'https://platform.claude.com/settings/keys' },
    openai: { name: 'ChatGPT', by: 'OpenAI key', url: 'https://api.openai.com/v1', model: 'gpt-6.2-sol', keys: 'https://platform.openai.com/api-keys' },
    gemini: { name: 'Gemini', by: 'Google', url: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-3.8-flash', keys: 'https://aistudio.google.com/apikey' },
    shared: { name: 'Shared AI', by: 'with an access code', url: '', model: 'server', keys: '' },
    custom: { name: 'Any other AI', by: 'OpenAI-compatible address, or a local model', url: 'http://localhost:11434/v1', model: '', keys: '' },
  };

  /* the version on the person's own computer (local/wearabouts.mjs) can use the ChatGPT plan. The public page cannot: OpenAI allows that only to approved sites */
  const LOCAL = location.protocol === 'http:' && location.hostname === '127.0.0.1';
  async function plan(path, body, signal) {
    let r; try { r = await fetch('/chatgpt/' + path, { method: body ? 'POST' : 'GET', signal, headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); } catch (e) { throw fail(signal && signal.aborted ? 'cancelled' : 'failed', 'Wearabouts on this computer has stopped. Start it again.'); }
    let d = null; try { d = await r.json(); } catch (e) {} if (r.ok && d) return d; const er = (d && d.error) || {}; throw fail(er.code === 'not_eligible' ? 'not_granted' : er.code || 'failed', er.message || 'Status ' + r.status);
  }

  function load() {
    for (const st of ['sessionStorage', 'localStorage']) {
      try { const c = JSON.parse(window[st].getItem(KEY) || 'null'); if (c && c.provider === 'shared') { const s = window.GFServer && window.GFServer.load(); if (s && !s.own) return { provider: 'shared', model: 'server', key: s.code, url: s.url, keep: true }; continue; }
        if (c && c.provider === 'chatgpt') { if (LOCAL) return { provider: 'chatgpt', model: c.model || 'auto', keep: true }; continue; }
        if (c && P[c.provider] && c.model && (c.key || c.provider === 'custom')) return Object.assign({ keep: st === 'localStorage' }, c); } catch (e) {}
    }
    return null;
  }
  function forget() { for (const st of ['sessionStorage', 'localStorage']) try { window[st].removeItem(KEY); } catch (e) {} }
  function useServer() { forget(); localStorage.setItem(KEY, JSON.stringify({ provider: 'shared' })); location.reload(); }
  function save(c) { forget(); window[c.keep ? 'localStorage' : 'sessionStorage'].setItem(KEY, JSON.stringify({ provider: c.provider, key: c.key, model: c.model, url: c.url })); }

  /* ---- requests ---- */
  const fail = (code, message, x) => Object.assign(new Error(message || code), { code }, x);
  const b64 = (blob) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(fail('failed', 'The picture could not be read.')); r.readAsDataURL(blob); });
  const base = (c) => trim(c.provider === 'custom' ? c.url : P[c.provider].url).replace(/\/+$/, '');
  function headers(c) {
    if (c.provider === 'anthropic') return { 'x-api-key': c.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' };
    if (c.provider === 'gemini') return { 'x-goog-api-key': c.key };
    return c.key ? { Authorization: 'Bearer ' + c.key } : {};
  }
  async function http(c, path, body, signal) {
    let res;
    try {
      res = await fetch(base(c) + path, { method: body ? 'POST' : 'GET', signal, headers: Object.assign(body ? { 'content-type': 'application/json' } : {}, headers(c)), body: body ? JSON.stringify(body) : undefined, referrerPolicy: 'no-referrer', credentials: 'omit' });
    } catch (e) {
      if (signal && signal.aborted) throw fail('cancelled');
      throw fail('failed', 'No answer from ' + new URL(base(c)).host + '. Check the connection' + (c.provider === 'custom' ? ', the address, and that the server allows requests from ' + location.origin : '') + '.');
    }
    let data = null;
    try { data = await res.json(); } catch (e) { if (signal && signal.aborted) throw fail('cancelled'); }
    if (res.ok && data) return data;
    const er = data && (Array.isArray(data) ? data[0] : data).error, msg = trim(er && (er.message || er)) || 'Status ' + res.status;
    const badKey = res.status === 401 || res.status === 403 || /api key not valid/i.test(msg);
    throw fail(badKey ? 'not_granted' : res.status === 429 || res.status === 529 ? 'rate_limited' : 'failed', msg, { status: res.status });
  }
  async function complete(c, text, o) {
    o = o || {};
    const pics = await Promise.all((o.images || []).map(async (b) => ({ type: b.type || 'image/jpeg', data: await b64(b) })));
    let out = '';
    if (c.provider === 'chatgpt') return (await plan('ask', { text, images: pics, model: c.model === 'auto' ? '' : c.model }, o.signal)).text;
    if (c.provider === 'shared') return (await window.GFServer.call('/v1/ai', { creds: { url: c.url, code: c.key }, signal: o.signal, body: { text, images: pics } })).text;
    if (c.provider === 'anthropic') {
      const r = await http(c, '/messages', { model: c.model, max_tokens: 8192, messages: [{ role: 'user', content: pics.map((p) => ({ type: 'image', source: { type: 'base64', media_type: p.type, data: p.data } })).concat({ type: 'text', text }) }] }, o.signal);
      if (r.stop_reason === 'refusal') throw fail('refused');
      out = (r.content || []).filter((x) => x.type === 'text').map((x) => x.text).join('');
    } else if (c.provider === 'gemini') {
      const r = await http(c, '/models/' + encodeURIComponent(c.model) + ':generateContent', { contents: [{ role: 'user', parts: pics.map((p) => ({ inlineData: { mimeType: p.type, data: p.data } })).concat({ text }) }] }, o.signal);
      const k = (r.candidates || [])[0];
      if (!k || /SAFETY|PROHIBITED|BLOCKLIST/.test(k.finishReason || '')) throw fail('refused');
      out = ((k.content && k.content.parts) || []).filter((x) => x.text && !x.thought).map((x) => x.text).join('');
    } else {
      const content = pics.length ? pics.map((p) => ({ type: 'image_url', image_url: { url: 'data:' + p.type + ';base64,' + p.data } })).concat({ type: 'text', text }) : text;
      const r = await http(c, '/chat/completions', { model: c.model, messages: [{ role: 'user', content }] }, o.signal);
      const m = ((r.choices || [])[0] || {}).message || {};
      if (m.refusal) throw fail('refused');
      out = Array.isArray(m.content) ? m.content.map((x) => x.text || '').join('') : m.content || '';
    }
    out = out.replace(/^\s*<think>[\s\S]*?<\/think>/, '').trim();
    if (!out) throw fail('failed', 'The answer was empty.');
    return out;
  }
  /* the AI searches the web itself. o: { image, domains, country, signal }. -> what GFShop.read gives: the text, and the pages that the search really gave */
  const canSearch = () => !!cfg && cfg.provider !== 'custom';
  async function search(text, o) {
    const G = window.GFShop, c = cfg, pics = o.image ? [{ type: o.image.type || 'image/jpeg', data: await b64(o.image) }] : [], send = { text, images: pics, domains: o.domains || [], country: o.country || '' };
    if (c.provider === 'chatgpt') return plan('search', Object.assign({ model: c.model === 'auto' ? '' : c.model }, send), o.signal);
    if (c.provider === 'shared') return window.GFServer.call('/v1/search', { creds: { url: c.url, code: c.key }, signal: o.signal, body: send });
    const tries = G.requests(c.provider, c.model, text, pics, o), all = { text: '', urls: [], sites: [], pics: [], hints: '', searched: 0 }; let again = [];
    for (let i = 0, n = 0; i < tries.length && n < 8; n++) {
      const q = JSON.parse(JSON.stringify(tries[i].body)); if (again.length) q.messages.push({ role: 'assistant', content: again }); let r;
      try { r = G.read(c.provider, await http(c, tries[i].path, q, o.signal)); } catch (e) { if ((e.status === 400 || e.status === 404 || e.status === 422) && !again.length && i + 1 < tries.length) { i++; continue; } if (e.code === 'not_granted') open('The key was refused: ' + e.message); throw e; }
      all.text = r.text || all.text; all.hints = r.hints || all.hints; all.searched += r.searched; ['urls', 'sites', 'pics'].forEach((k) => all[k].push(...r[k])); if (r.refused) throw fail('refused', 'The AI did not answer this request.'); if (!r.more) { const v = c.provider === 'gemini' ? G.toVisit(all.text, all) : []; if (v.length) { try { const q2 = G.visit(c.model, v); all.urls.push(...G.read('gemini', await http(c, q2.path, q2.body, o.signal)).urls); } catch (e) { if (e.code === 'cancelled') throw e; } } return all; } again = again.concat(r.more);
    }
    return all;
  }
  /* one page or picture of a shop, through the server that the person signed in to, the website itself when it is also a server, or the version on their own computer. Without one: null */
  const reader = () => (LOCAL ? 'local' : window.GFServer && window.GFServer.load() ? 'server' : window.GFServer && window.GFServer.home() ? 'home' : '');
  async function shopRead(url, image, signal) {
    if (LOCAL) { const r = await fetch('/shop/read', { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, image }) }), d = await r.json(); if (!r.ok) throw fail('failed', d.error && d.error.message); return d; }
    const how = reader(); return how ? window.GFServer.call('/v1/shop', { signal, body: { url, image }, ...(how === 'home' ? { creds: { url: window.GFServer.home() } } : {}) }) : null;
  }
  function parse(text) {
    const a = text.indexOf('{'), b = text.lastIndexOf('}');
    try { return JSON.parse(text.slice(a, b + 1)); } catch (e) { throw fail('invalid_json', 'The answer was not JSON.', { text }); }
  }
  async function models(c) {
    if (c.provider === 'chatgpt') return (await plan('models')).models.map((m) => m.id);
    const r = await http(c, c.provider === 'gemini' ? '/models?pageSize=1000' : c.provider === 'anthropic' ? '/models?limit=1000' : '/models');
    const list = c.provider === 'gemini' ? (r.models || []).filter((m) => (m.supportedGenerationMethods || []).includes('generateContent')).map((m) => m.name.replace(/^models\//, '')) : (r.data || []).map((m) => m.id);
    return list.filter((id) => !/embed|whisper|tts|audio|realtime|moderation|image|transcribe|dall-e|sora/i.test(id)).sort();
  }

  /* ---- what the page sees ---- */
  let cfg = load();
  const guard = (fn) => async (text, o) => { try { return await fn(await complete(cfg, text, o), o); } catch (e) { if (e.code === 'not_granted') open('The key was refused: ' + e.message); else if (e.status === 402 && window.GoFigureApp) window.GoFigureApp.slip(e.message); throw e; } };
  const sample = guard((text, o) => { if (o && typeof o.onText === 'function') o.onText({ text }); return { text }; });
  sample.json = guard(parse);
  sample.limits = async () => ({ images: { maxCount: 6 }, tools: null }); // no tools: the page then gathers its facts itself and sends them in one request
  if (cfg) window.claude = { use: async (n) => (n === 'sample' ? sample : null) };

  /* The page's words name Claude. With another provider they must name that one: they say where the data goes.
     Links that really open a Claude chat, and texts already sent, stay as they are. */
  const label = !cfg ? 'AI' : cfg.provider !== 'anthropic' ? P[cfg.provider].name : '', chat = (s) => s.replace(/\b([Aa]) Claude chat\b/g, '$1n AI chat').replace(/\bClaude chat\b/g, 'AI chat');
  /* nothing connected: "the AI", and "The AI" at the start of a sentence */
  const swap = (s) => { s = chat(s); if (!label) return s; if (cfg) return s.replace(RE, label); return s.replace(/\bClaude \(AI\)/g, 'Claude').replace(RE, (m, i) => (/(^|[.!?:“]\s*)$/.test(s.slice(0, i)) && !/: $/.test(s.slice(0, i)) ? 'The AI' : 'the AI')); };
  const SKIP = '#agentbox,#bakbox,#connectbox,#picksbox,#shopopen,#hubopen,[data-gpt],#hubfold,pre,textarea,#shopmsg,#invite,#aibox,script,style', RE = /\bClaude\b(?! (?:chat|account|or ChatGPT)\b)/g;
  function words(root) {
    const fix = (n) => { if (n.nodeValue.includes('Claude') && !(n.parentElement && n.parentElement.closest(SKIP))) { const v = swap(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; } };
    if (root.nodeType === 3) return fix(root);
    if (root.nodeType !== 1 || root.closest(SKIP)) return;
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); while (w.nextNode()) fix(w.currentNode);
    [root, ...root.querySelectorAll('[title*="Claude"],[placeholder*="Claude"],[aria-label*="Claude"]')].forEach((el) => { if (!el.closest(SKIP)) for (const a of ['title', 'placeholder', 'aria-label']) { const v = el.getAttribute(a), t = v && v.includes('Claude') ? swap(v) : v; if (t !== v) el.setAttribute(a, t); } });
  }
  {
    new MutationObserver((l) => l.forEach((m) => (m.type === 'childList' ? m.addedNodes.forEach(words) : words(m.target)))).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder', 'aria-label'] });
  }

  /* ---- one sign-in at OpenRouter (OAuth with PKCE): the page gets a key of its own, that the person can limit or delete there ---- */
  const OR = 'styler-booth-or', url64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  /* purpose.outfit: the sign-in was started in “This outfit on you”, which opens again with it. With another AI connected, the key is kept only for pictures */
  const ORIMG = 'styler-booth-orimg', BACK = 'styler-booth-orback';
  const pictureKey = () => { try { return localStorage.getItem(ORIMG) || ''; } catch (e) { return ''; } };
  const forgetPictureKey = () => { try { localStorage.removeItem(ORIMG); } catch (e) {} };
  async function openRouter(purpose) {
    const v = url64(crypto.getRandomValues(new Uint8Array(48))), state = url64(crypto.getRandomValues(new Uint8Array(24))), ch = url64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(v)));
    sessionStorage.setItem(OR, JSON.stringify({ v, state, outfit: purpose && purpose.outfit, shop: purpose && purpose.shop })); location.href = 'https://openrouter.ai/auth?' + new URLSearchParams({ callback_url: location.origin + location.pathname, code_challenge: ch, code_challenge_method: 'S256', state, key_label: 'Wearabouts' });
  }
  async function back() {
    const q = new URLSearchParams(location.search), code = q.get('code'), cg = LOCAL && q.get('chatgpt'); let o = null; try { o = JSON.parse(sessionStorage.getItem(OR) || 'null'); } catch (e) {}
    if (!code && !cg) return; history.replaceState(null, '', location.pathname + location.hash);
    if (cg) { if (cg === 'yes') { forget(); localStorage.setItem(KEY, JSON.stringify({ provider: 'chatgpt', model: 'auto' })); return location.reload(); }
      return open({ no: 'Nothing was connected: you did not allow it.', noplan: 'You are signed in, but the use of your ChatGPT plan was not allowed. Press “Continue with ChatGPT” again to allow it.', expired: 'The sign-in took too long. Try again.' }[cg] || 'The sign-in with ChatGPT did not work. Try again.'); }
    if (!o || q.get('state') !== o.state) return; sessionStorage.removeItem(OR); // not a sign-in that this page started
    try { const r = await fetch('https://openrouter.ai/api/v1/auth/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, code_verifier: o.v, code_challenge_method: 'S256' }), credentials: 'omit', referrerPolicy: 'no-referrer' }), d = await r.json(); if (!r.ok || !d.key) throw new Error((d.error && d.error.message) || 'Status ' + r.status);
      if (o.shop) sessionStorage.setItem('styler-booth-orshop', JSON.stringify(o.shop)); // js/picks.js goes on with the search
      if (o.outfit) { sessionStorage.setItem(BACK, JSON.stringify(o.outfit)); if (cfg) { localStorage.setItem(ORIMG, d.key); if (window.GoFigureTryOn) window.GoFigureTryOn.resume(); return; } }
      save({ provider: 'openrouter', key: d.key, model: P.openrouter.model, keep: true }); location.reload(); } catch (e) { open('The sign-in with OpenRouter did not work: ' + e.message); }
  }

  /* ---- the settings box ---- */
  const CSS = '#aibox{width:min(460px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;border:0;border-radius:18px;padding:22px 24px;background:#fff;color:#000;font:400 14px/1.5 var(--text)}#aibox::backdrop{background:rgba(0,0,0,.45)}#aibox h2{font:400 34px/1 var(--display);text-transform:uppercase;letter-spacing:.02em;margin:0 0 8px}#aibox p{margin:0 0 10px}#aibox h3{font:600 15px/1.3 var(--text);margin:14px 0 4px}#aibox .field{border:1px solid rgba(0,0,0,.3);font-size:16px}#aibox .ck{display:flex;gap:8px;margin:14px 0 0}#aibox .m{color:var(--ink2);font-size:13px;margin-top:10px}#aibox a{color:inherit}#aisay{min-height:20px;margin:12px 0 0!important;font-weight:600}';
  function open(note) {
    let d = document.getElementById('aibox');
    if (d) d.remove();
    d = document.createElement('dialog'); d.id = 'aibox'; d.setAttribute('aria-labelledby', 'aih');
    const home = window.GFServer.home();
    d.innerHTML = '<style>' + CSS + '</style><h2 id="aih">AI settings</h2><p class="gfhelp">Optional. Connect an AI for better outfit ideas. The app works without it.</p>' + (home ? '<h3>Use ChatGPT or Muse without a key</h3><p>There the AI works in its own chat, with this closet.</p><div class="acts-row"><button class="btn solid" type="button" id="aiconnect">Connect ChatGPT or Muse</button></div><h3>An AI inside this page</h3>' : '') + '<p>Connect an AI to search shops for you, answer questions about outfits and read photos. Everything else works without one.</p><p class="m">No key? <button type="button" class="link" data-agents>Let an AI agent work in here instead (MCP)</button></p>' +
      '<div class="acts-row">' + (LOCAL ? '<button class="btn solid" type="button" id="aiplan">Continue with ChatGPT</button>' : '') + '<button class="btn' + (LOCAL || home ? '' : ' solid') + '" type="button" id="aior">Continue with OpenRouter</button></div><p class="m">' + (LOCAL ? 'ChatGPT: uses your Plus or Pro plan, no key and no extra bill. ' : '') + 'OpenRouter: one sign-in for GPT, Gemini, Claude and others. You pay OpenRouter for use, and you set the limit there.' + (LOCAL ? '' : ' To use your ChatGPT Plus or Pro plan, <a href="https://github.com/vskrch/vskrch.github.io/tree/main/local" target="_blank" rel="noopener">run Wearabouts on your computer</a>.') + '</p><details' + (cfg && cfg.provider !== 'chatgpt' || note ? ' open' : '') + '><summary>Use a key or another server</summary>' +
      '<form><label class="lab" for="aiprov">AI</label><select class="field" id="aiprov">' + Object.keys(P).filter((k) => k !== 'chatgpt').map((k) => '<option value="' + k + '">' + P[k].name + ' (' + P[k].by + ')</option>').join('') + '</select>' +
      '<div id="aiurlrow"><label class="lab" for="aiurl">Address</label><input class="field" id="aiurl" type="url" autocapitalize="off" spellcheck="false"></div>' +
      '<label class="lab" for="aikey">API key</label><input class="field" id="aikey" type="password" autocomplete="off" spellcheck="false"><p class="m" id="aikeys"></p>' +
      '<div id="aimodrow"><label class="lab" for="aimodel">Model</label><input class="field" id="aimodel" list="aimodels" autocapitalize="off" spellcheck="false"><datalist id="aimodels"></datalist></div>' +
      '<label class="ck" for="aikeep"><input type="checkbox" id="aikeep"> <span>Remember the key on this device. Otherwise it is forgotten when the page closes.</span></label>' +
      '<div class="acts-row"><button class="btn solid" id="aisave">Test and save</button><button class="btn" type="button" id="ailist">List models</button>' + '</div></form>' +
      '<p class="m">The key is kept unencrypted in this browser and is sent only to the AI that you choose. Your provider bills you for use: set a spending limit on the key. A chat subscription is not an API key.</p></details><p id="aisay" role="status"></p>';
    d.insertAdjacentHTML('beforeend', '<div class="acts-row">' + (cfg ? '<button class="btn" type="button" id="aioff">Disconnect ' + P[cfg.provider].name + '</button>' : '') + '<button class="btn" type="button" id="aiclose">Close</button></div>');
    document.body.appendChild(d);
    const $ = (i) => d.querySelector('#' + i), say = (t) => { $('aisay').textContent = t || ''; if (t) $('aisay').scrollIntoView({ block: 'nearest' }); };
    const now = () => ({ provider: $('aiprov').value, key: trim($('aikey').value), model: trim($('aimodel').value), url: trim($('aiurl').value), keep: $('aikeep').checked });
    const show = (c) => {
      const p = P[$('aiprov').value]; const sh = $('aiprov').value === 'shared', kept = window.GFServer.load(), sv = kept && !kept.own ? kept : null; $('aiurlrow').hidden = $('aiprov').value !== 'custom' && !sh; $('aimodrow').hidden = $('ailist').hidden = sh; d.querySelector('label[for=aikey]').textContent = sh ? 'Access code' : 'API key'; d.querySelector('label[for=aikeep]').hidden = sh;
      $('aiurl').value = sh ? (sv ? sv.url : window.GFServer.home()) : (c && c.url) || P.custom.url; $('aikey').value = sh ? (sv ? sv.code : '') : (c && c.key) || ''; $('aimodel').value = (c && c.model) || p.model; $('aimodels').innerHTML = '';
      $('aikeys').innerHTML = p.keys ? '<a href="' + p.keys + '" target="_blank" rel="noopener">Get a key</a>' : sh ? 'The person who runs the server gives you the address and the code. You need no key of your own.' : 'Leave empty if the server needs none. For Ollama, start it with OLLAMA_ORIGINS=' + location.origin;
      say('');
    };
    $('aiprov').value = cfg && cfg.provider !== 'chatgpt' ? cfg.provider : 'openai';
    if ($('aiplan')) $('aiplan').onclick = () => { location.href = '/chatgpt/login'; };
    $('aior').onclick = () => { say('Opening OpenRouter…'); openRouter().catch((e) => say(e.message)); };
    $('aikeep').checked = cfg ? cfg.keep : true; show(cfg); say(note);
    $('aiprov').onchange = () => show(cfg && cfg.provider === $('aiprov').value ? cfg : null);
    $('aiclose').onclick = () => d.close();
    if (home) $('aiconnect').onclick = () => { d.close(); window.GoFigureBackup.open('connect'); };
    $('ailist').onclick = async () => { say('Asking for the list…'); try { const l = await models(now()); $('aimodels').replaceChildren(...l.map((id) => Object.assign(document.createElement('option'), { value: id }))); $('aimodel').value = ''; $('aimodel').focus(); say(l.length + ' models. Choose one in the Model box.'); } catch (e) { say(e.message); } };
    if (cfg) $('aioff').onclick = async () => { if (cfg.provider === 'chatgpt') { try { const r = await plan('logout', {}); if (r.note) alert(r.note); } catch (e) {} } forget(); location.reload(); };
    d.querySelector('form').onsubmit = async (ev) => {
      ev.preventDefault(); const c = now();
      if (!c.model) return say('Enter a model, or press “List models”.');
      if (!c.key && c.provider !== 'custom') return say('Enter your API key.');
      if (c.provider === 'custom' && !/^https?:\/\/[^/]/.test(c.url)) return say('Enter an address that starts with https:// or http://.');
      $('aisave').disabled = true; say('Testing…');
      if (c.provider === 'shared') { c.url = c.url.replace(/\/+$/, ''); if (!window.GFServer.okUrl(c.url)) { $('aisave').disabled = false; return say('Enter an address that starts with https://.'); }
        try { const me = await window.GFServer.call('/v1/me', { creds: { url: c.url, code: c.key } }), old = window.GFServer.load(); if (me.ai === false) { $('aisave').disabled = false; return say('This server does not answer AI questions, so nothing was changed. Choose another AI.'); } window.GFServer.save({ url: c.url, code: c.key, name: me.name, sync: !!(old && old.sync && old.url === c.url && old.code === c.key) }); useServer(); } catch (e) { say(e.message); $('aisave').disabled = false; } return; }
      try { await complete(c, 'Reply with the single word: ready'); save(c); say('Connected.'); location.reload(); } catch (e) { say(e.code === 'rate_limited' ? 'The key works, or the account has no credit left: ' + e.message : e.message); $('aisave').disabled = false; }
    };
    d.addEventListener('keydown', (ev) => ev.stopPropagation()); d.addEventListener('close', () => d.remove()); window.GFKeep(d);
    d.showModal();
  }
  document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('[data-ai]'); if (!b) return; ev.preventDefault(); ev.stopImmediatePropagation(); const m = document.getElementById('whomenu'); if (m) { m.remove(); document.getElementById('whobtn').setAttribute('aria-expanded', 'false'); } open(); }, true);
  /* "Open ChatGPT" carries the same message as the Claude link beside it. This runs before the page notes what was sent. */
  document.addEventListener('click', (ev) => { const a = ev.target.closest && ev.target.closest('[data-gpt]'), from = a && document.getElementById(a.dataset.gpt); if (from) a.href = 'https://chatgpt.com/?q=' + (from.getAttribute('href').split('?q=')[1] || ''); }, true);
  if (cfg) document.addEventListener('DOMContentLoaded', () => { const b = document.getElementById('aibtn'); if (b) { b.textContent = 'AI: ' + P[cfg.provider].name; b.setAttribute('aria-label', b.textContent + ', change the AI settings'); } });
  window.addEventListener('load', back);
  /* forget: “Delete everything” uses it, so the key that is kept only for pictures goes too */
  window.GoFigureAI = { open, useServer, forget: () => { forget(); forgetPictureKey(); try { sessionStorage.removeItem(BACK); } catch (e) {} }, name: cfg ? P[cfg.provider].name : '',
    leftServer: () => { if (cfg && cfg.provider === 'shared') { forget(); location.reload(); } },
    api: { cfg: () => cfg, http, complete, parse, canSearch, search, reader, shopRead, model: (p) => P[p].model, openRouter, pictureKey, forgetPictureKey } }; // for js/tryon.js
})();
