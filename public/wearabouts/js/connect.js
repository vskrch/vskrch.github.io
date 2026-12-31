/* Connecting an AI app by signing in, and asking ChatGPT or Muse from Style me.
   window.GFConsent: the question “may this app use your closet?” when the page opens with ?connect=<id>.
   window.GFAskAI: the two buttons under an outfit of the app, and in Picked for you, where no AI is connected here. window.GFConnect gets the parts that need no browser. */
(function (g) {
  'use strict';
  const C = g.GFConnect, AI = { chatgpt: 'ChatGPT', muse: 'Muse' };
  /* ?connect=<id> in the address -> { id, rest: the address part without it }, or null */
  const connectId = (search) => { const q = new URLSearchParams(search), id = q.get('connect'); if (!id || !/^[\w-]{16,64}$/.test(id)) return null; q.delete('connect'); const rest = q.toString(); return { id, rest: rest ? '?' + rest : '' }; };
  /* where the answer may go: https, or an app on the person's own computer */
  const safeRedirect = (u) => { try { const x = new URL(u); return x.protocol === 'https:' || (x.protocol === 'http:' && /^(127\.0\.0\.1|localhost|\[::1\])$/.test(x.hostname)); } catch (e) { return false; } };
  const appName = (a) => a.known || '“' + (a.name || a.client || 'An app without a name') + '”';
  const askPrompt = (words) => String(words || '').replace(/\s+/g, ' ').trim().slice(0, 300) + '\n\nUse my Wearabouts connector: look at my closet and the forecast, choose an outfit, show it with try_outfit, and send it to my app at once with save_outfit. I can undo it.';
  /* Muse has no documented link with a question. Some report that ?prompt= fills it in, so a short one is tried; it is copied too */
  const askUrl = (ai, prompt) => { const q = encodeURIComponent(prompt); return ai === 'chatgpt' ? 'https://chatgpt.com/?q=' + q : 'https://muse.ai/' + (q.length <= 4000 ? '?prompt=' + q : ''); };
  /* the apps that signed in -> which of the two chats can use this closet */
  const linkedTo = (apps) => Object.keys(AI).filter((ai) => (apps || []).some((a) => [a.known, a.name, a.host].join(' ').toLowerCase().includes(ai)));
  /* for a chat that is connected (GFShop.askLinked): it sends the products itself, and the code block is only for when that fails */
  const linkedPrompt = (question, named) => question + (named ? '' : '\n' + g.GFShop.PHOTOS.trim()) + '\nDo not buy anything. Then tell me in one sentence what you sent. If the connector does not work, say so, and give the same products as JSON in one code block: {"items":[…],"outfits":[…]}, with the fields of pick_for_me.';
  /* the same for shopping. question: all that a chat needs (GFShop.ask), so that it works in any chat, connected to Wearabouts or not. named: the person named shops, so none is preferred. The answer comes back by copy and paste, or by itself from a connected chat */
  const shopPrompt = (question, connected, named) => question + '\n\nOnly the name, the kind and the address of the product page are a must. Give a product also when its size, stock or photo is not known: leave those fields empty and say so in the note. Never send an empty list when you found product pages. Try to find the address of each product photo.' + (named ? '' : g.GFShop.PHOTOS) + '\n\nPut the JSON in one code block, so that I can copy it. Do not buy anything.' + (connected ? ' If this chat has my Wearabouts connector, also send the same products with its pick_for_me tool, once. When that does not work, the code block is enough.' : '');
  /* sent one time to Muse: from then on it looks by itself for requests that wait in Wearabouts (js/picks.js) */
  const checkPrompt = () => ['Set up a recurring task that runs every hour, and run it once now. Each time:',
    '1. Use my Wearabouts connector (or the skill that you saved for it) and call get_requests. This tool is new, so read the list of tools of the connector again first.',
    '2. If a request is waiting, do what it says, and send the products with pick_for_me and its request_id. When nothing suits, call close_request.',
    '3. If nothing is waiting, stop, and write nothing to me.',
    'If it is possible, allow this task to use Wearabouts without asking me each time. Do not buy anything.'].join('\n');
  Object.assign(C, { connectId, safeRedirect, appName, askPrompt, askUrl, shopPrompt, linkedPrompt, linkedTo, checkPrompt });
  if (typeof window === 'undefined') return; // the tests load only the part above

  const S = () => window.GFServer, el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const button = (text, cls, onclick) => el('button', { type: 'button', className: 'btn' + (cls ? ' ' + cls : ''), textContent: text, onclick });

  /* ---- consent. The number of the request leaves the address at once, and is kept for this tab only: a sign-in can reload the page ---- */
  const KEEP = 'wearabouts-connect';
  const pending = () => { try { return sessionStorage.getItem(KEEP) || ''; } catch (e) { return ''; } };
  const drop = () => { try { sessionStorage.removeItem(KEEP); } catch (e) {} };
  let held = '';
  if (S().home()) { const r = connectId(location.search); if (r) { history.replaceState(history.state, '', location.pathname + r.rest + location.hash); held = r.id; try { sessionStorage.setItem(KEEP, r.id); } catch (e) {} } }

  function open() {
    const id = pending() || held, home = S().home(); if (!id || !home) return;
    const d = window.GFBox('connectbox', 'Connect an AI app', '<div></div><p class="say" role="status"></p>'), box = d.querySelector('.gfhead + div');
    const say = (t) => { d.querySelector(':scope > .say').textContent = t || ''; if (t) d.querySelector(':scope > .say').scrollIntoView({ block: 'nearest' }); };
    d.addEventListener('close', () => { held = ''; drop(); }); // closed is not answered, and it is not asked again
    const path = '/v1/oauth/request/' + encodeURIComponent(id);
    const gone = () => { held = ''; drop(); say(''); box.replaceChildren(el('p', { textContent: 'This request has expired or was already answered. Go back to your AI app and start the connection again.' })); };
    const signIn = (why, back) => {
      const form = el('div', {}); box.replaceChildren(form);
      window.GoFigureBackup.signIn(d, form, say, show, { goal: (why ? why + ' ' : '') + 'An AI app wants to use your closet. Sign in first. Then you can answer.', here: true, focus: true, back, code: !!back }); // here: the request is on this server
    };
    async function show() {
      if (!d.isConnected) return; say('');
      let c = S().load(); const none = !c || c.url !== home || S().ended();
      box.replaceChildren(el('p', { textContent: 'Looking up who asks…' }));
      const fresh = none && await S().starts(); // no code, and this server gives own copies: the question comes at once
      if (!d.isConnected) return; c = S().load();
      if (none && !fresh) return signIn(c && c.url === home && S().ended() ? S().ENDED : S().gone() ? S().GONE : '');
      let info; try { info = await (fresh ? S().call('/v1/ask/' + encodeURIComponent(id), { creds: { url: home } }) : S().call(path)); } catch (e) {
        if (!d.isConnected) return; if (e.status === 404) return gone(); if (e.gone) return show(); if (e.status === 401 && !fresh) return signIn(S().ended() ? S().ENDED : 'This access code is no longer valid.');
        box.replaceChildren(el('p', { textContent: e.message }), el('div', { className: 'acts-row' }, button('Try again', 'solid', show))); return;
      }
      if (d.isConnected) ask(info, !fresh && !c.sync, fresh);
    }
    /* fresh: there is no account yet. Allow makes one, and Don't allow makes none */
    function ask(info, unsynced, fresh) {
      let made = ''; // the code of the account that this question made
      const who = info.known || '“' + (info.client || 'An app without a name') + '”', host = String(info.host || '');
      const bold = (before, b, after) => el('p', {}, before, el('b', { textContent: b }), after || '');
      const head = el('div', { className: 'gfwho' + (info.known ? '' : ' unknown') }, el('p', { className: 'gfname', textContent: who + ' asks to use your closet.' }));
      if (info.known) head.append(bold('After your answer you go back to ', host, '.'));
      else head.append(el('p', { textContent: 'After your answer you go back to' }), el('p', { className: 'gfhost', textContent: host }), el('p', { className: 'gfwarn', textContent: 'Wearabouts does not know this app. The name is only what the app says. Allow it only if you started this yourself and you trust this address.' }));
      const list = el('ul', { className: 'gfsees' }, ...['It sees your clothes, measurements, skin colour, style and city. No photos.', 'It cannot delete anything. It can add things, such as outfits and clothes, and you can undo them.', 'End it at any time: menu, Backup and sync, Connected apps.'].map((t) => el('li', { textContent: t })));
      const yes = button(unsynced ? 'Turn on sync and allow' : 'Allow', 'solid', () => answer(true)), no = button('Don’t allow', '', () => answer(false));
      yes.dataset.allow = ''; no.dataset.deny = '';
      box.replaceChildren(head, list);
      if (unsynced) box.append(el('p', { className: 'gfgap', textContent: 'The AI app sees the copy of your closet on the server, and sync is off. Turning it on keeps your profile and the pictures of your clothes on ' + new URL(home).host + ', where the person who runs it can read them.' }));
      const was = fresh ? S().load() : null;
      if (fresh) box.append(el('p', { textContent: 'To answer, the AI app needs a copy of your closet on ' + new URL(home).host + '. ' + S().HOLDS + (was && was.url !== home ? ' This device then stops syncing with ' + new URL(was.url).host + '.' : '') }));
      box.append(el('div', { className: 'acts-row' }, yes, no));
      if (fresh) { const own = button('I have a code or an invitation link', '', () => { say(''); signIn('', show); }); own.className = 'link gftap'; own.dataset.code = ''; box.append(el('p', {}, own)); }
      /* nothing was allowed, so the account that was made for it goes again. When the server cannot be reached, it is kept with sync off, to be deleted or used later */
      async function remove() {
        const c = S().load(); if (!c || c.code !== made) return true;
        try { const r = await S().call('/v1/connector'); if (r.connector || (r.apps && r.apps.length)) { made = ''; return true; } } catch (e) { if (e.gone) { made = ''; if (was) S().save(was); return true; } /* else the next step says it */ } // another tab connected an app to it meanwhile
        try { await S().call('/v1/me', { method: 'DELETE' }); } catch (e) { if (!e.gone) { S().save(Object.assign(S().load() || c, { sync: false })); return false; } }
        S().forget(); made = ''; if (was) S().save(was); return true;
      }
      /* -> true when the copy is there and synced. One tab at a time: another one waits, and then finds the account */
      async function copy() {
        let c; try { c = await S().start(true); } catch (e) { say(e.message); return false; }
        if (c.made) made = c.code;
        say('Syncing your closet…');
        const done = await window.GFSync.done(60000), now = S().load();
        if (done && d.open && now && now.code === c.code) return true;
        const why = window.GFSync.state.err, removed = await remove();
        say('Your closet was not synced' + (why ? ': ' + why : '.') + ' Nothing was allowed. ' + (removed ? 'Try again.' : 'The copy on the server could not be removed: delete it in Backup and sync.'));
        return false;
      }
      async function answer(allow) {
        const busy = (on) => { yes.disabled = no.disabled = on; };
        busy(true); say('');
        if (fresh && allow) {
          say('Making the copy of your closet…');
          const ok = await (navigator.locks ? navigator.locks.request('wearabouts-allow', copy) : copy());
          if (!d.open) return; if (!ok) { busy(false); yes.focus(); return; }
        } else if (fresh) await remove();
        if (allow && unsynced) {
          const code = S().load().code, undo = () => { const c = S().load(); if (c && c.code === code) S().save(Object.assign(c, { sync: false })); }; // nothing was allowed, so sync is off again
          S().save(Object.assign(S().load(), { sync: true })); say('Syncing your closet…');
          const done = await window.GFSync.done(60000); if (!done || !d.open) undo();
          if (!done && S().ended()) return signIn(S().ENDED);
          if (!done) { busy(false); const why = window.GFSync.state.err; say('Your closet was not synced' + (why ? ': ' + why : '.') + ' Nothing was allowed. Try again.'); yes.focus(); return; }
          unsynced = false;
        }
        if (!d.open) return; // closed while it ran
        /* without an account, the only answer is no */
        const send = fresh && !allow ? S().call('/v1/ask/' + encodeURIComponent(id), { creds: { url: home }, body: { allow } }) : S().call(path, { body: { allow } });
        let to; try { to = (await send).redirect; } catch (e) { busy(false); if (e.status === 404) { const left = fresh && !(await remove()); gone(); if (left) say('Nothing was allowed, but the copy on the server could not be removed: delete it in Backup and sync.'); return; } if (e.gone) return show(); say(e.message); return; }
        held = ''; drop();
        if (!safeRedirect(to)) { say('The address to go back to is not safe, so the page did not open it. Start again in your AI app.'); return; }
        say('Going back to ' + host + '…'); location.assign(to);
      }
    }
    show();
  }
  window.addEventListener('gf-ready', () => { if (pending() || held) open(); });
  window.GFConsent = { pending: () => !!(pending() || held), open };

  /* ---- Ask ChatGPT, Ask Muse: the AI works in its own chat with this closet, and its outfit comes back through the inbox (js/server.js) ---- */
  const CHECKED = 'wearabouts-musecheck', checked = () => { try { return localStorage.getItem(CHECKED) === '1'; } catch (e) { return false; } };
  const LAST = 'wearabouts-askai', EVERY = 15000, LIMIT = 600000;
  /* one wait for an outfit and one for products, each ended by its own answer. waits[kind]: { ai, until, copied } */
  const waits = {}, falls = {}, SHOP = 'wearabouts-askshop', SHOPLIMIT = 1800000; let timer = 0;
  /* a phone may load the page again while the person is in the chat: the wait for products is kept */
  try { const w = JSON.parse(localStorage.getItem(SHOP) || 'null'); if (w && AI[w.ai] && w.until > Date.now() && w.until < Date.now() + SHOPLIMIT + 1000) waits.shop = { ai: w.ai, until: w.until, copied: !!w.copied, linked: !!w.linked }; } catch (e) {}
  const keep = () => { try { if (waits.shop) localStorage.setItem(SHOP, JSON.stringify(waits.shop)); else localStorage.removeItem(SHOP); } catch (e) {} };
  const last = () => { try { return localStorage.getItem(LAST) === 'muse' ? 'muse' : 'chatgpt'; } catch (e) { return 'chatgpt'; } };
  const can = () => { const c = S() && S().load(); return !!(c && c.sync) && !S().ended() && !window.claude; }; // an AI that is connected here answers itself
  const esc = (s) => String(s).replace(/[&<>"]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
  /* which chats are connected: asked when the buttons are shown, at most once a minute */
  let linked = [], seen = 0, museAt; // when Muse last used the connector: '' never, undefined not asked yet
  async function look() {
    if (!can() || Date.now() - seen < 60000) return; seen = Date.now();
    try {
      const apps = (await S().call('/v1/connector')).apps || [], now = linkedTo(apps), used = apps.filter((a) => linkedTo([a]).includes('muse')).map((a) => a.used || '').sort().pop() || '', later = used !== museAt; museAt = used;
      if (now.join() !== linked.join()) { linked = now; paint(); }
      if (later && window.GFPicks && window.GFPicks.waiting()) window.GFPicks.draw();
    } catch (e) { /* then the long question is used, which needs no connection */ }
  }
  const isLinked = (ai) => can() && linked.includes(ai);
  function inner(kind) {
    let h = ''; const wait = waits[kind], fallback = falls[kind], shop = kind === 'shop';
    if (fallback) h += '<p class="m">' + esc(fallback.say) + '</p>' + (fallback.text ? '<textarea class="field" readonly rows="4" aria-label="Text for ' + AI[fallback.ai] + '">' + esc(fallback.text) + '</textarea>' : '') + '<p><a class="btn sm" target="_blank" rel="noopener noreferrer" href="' + esc(fallback.url) + '">Open ' + AI[fallback.ai] + '</a></p>';
    if (wait && shop && wait.linked) return h + '<ol class="pksteps"><li>Send the question in ' + AI[wait.ai] + '.' + (wait.copied ? ' If it is not filled in, paste it.' : '') + '</li><li>If ' + AI[wait.ai] + ' asks whether it may use Wearabouts, allow it.</li><li>Come back here. The products appear by themselves.</li></ol><div class="acts-row"><button type="button" class="btn" data-pkpasteclip>Paste the answer</button><button type="button" class="link gftap" data-askstop>Start over</button></div><p class="m">Nothing appears? Copy the answer of ' + AI[wait.ai] + ' and press “Paste the answer”.</p>';
    if (wait && shop) return h + '<ol class="pksteps"><li>' + (wait.ai === 'muse' ? 'Paste the question in Muse and send it.' : 'Send the question in ChatGPT.' + (wait.copied ? ' If it is not filled in, paste it.' : '')) + '</li><li>When the answer is complete, copy it.</li><li>Come back and press the button.</li></ol><div class="acts-row"><button type="button" class="btn solid" data-pkpasteclip>Paste the answer</button><button type="button" class="link gftap" data-askstop>Start over</button></div>' + (can() ? '<p class="m">If ' + AI[wait.ai] + ' is connected to Wearabouts, the products can also appear by themselves.</p>' : '');
    if (wait) return h + '<p class="m">' + (wait.copied ? 'Copied. Paste it in Muse and send it. ' : '') + 'Waiting for ' + AI[wait.ai] + '. ' + 'Its outfit appears here.' + '</p><button type="button" class="link gftap" data-askstop>Stop waiting</button>';
    const two = (last() === 'muse' ? ['muse', 'chatgpt'] : ['chatgpt', 'muse']).sort((a, b) => isLinked(b) - isLinked(a)), on = two.filter(isLinked).map((ai) => AI[ai]);
    const setup = '<button type="button" id="gfmusesetup" data-musesetup class="';
    if (shop && isLinked('muse') && checked()) return h + '<p class="m">Your request waits here until Muse looks, for example every hour. Muse may ask you to allow it. Nothing is bought.</p><div class="acts-row"><button type="button" class="btn sm solid" id="gfaskqueue" data-askqueue>Ask Muse to shop</button><button type="button" class="btn sm" data-askai="muse">Do it in Muse now</button><button type="button" class="btn sm" data-askai="chatgpt">Ask ChatGPT to shop</button></div><p>' + setup + 'link gftap">Set up Muse again</button></p>';
    const quiet = shop && isLinked('muse') ? '<h3>Let Muse pick up requests from here</h3><p class="m">Set it up one time in Muse. After that your request waits here, and Muse picks it up by itself, for example every hour.</p><div class="acts-row">' + setup + 'btn sm">Set it up in Muse</button></div>' : '';
    return h + '<p class="m">' + (shop && on.length ? on.join(' and ') + (on.length > 1 ? ' are' : ' is') + ' connected. Press the button and send the question there: it looks at your closet, shops, and the products appear here. Nothing is bought.' : shop ? 'No key and no connection needed. The chat gets your words, these boxes, your colours and style, and the names of your clothes. Nothing is bought.' : 'Or ask in your own AI chat.') + '</p><div class="acts-row">' + two.map((ai, i) => '<button type="button" class="btn sm' + (i ? '' : ' solid') + '" data-askai="' + ai + '">Ask ' + AI[ai] + (shop ? ' to shop' : '') + '</button>').join('') + (shop || on.length ? '' : '<button type="button" class="link gftap" data-asksetup>Connect it first</button>') + '</div>' + quiet;
  }
  /* words: what the person asked for; mine: the outfit is from the person's own closet */
  const html = (words, mine) => (mine && words && can() ? look() && '<div class="gfask" data-gfask="' + esc(words) + '">' + inner('outfit') + '</div>' : '');
  /* in Picked for you (js/picks.js): the words are read from its boxes at the press */
  const shopHTML = () => look() && '<div class="gfask" data-gfshop>' + inner('shop') + '</div>';
  const kindOf = (box) => ('gfshop' in box.dataset ? 'shop' : 'outfit');
  const paint = () => document.querySelectorAll('.gfask').forEach((x) => { const had = x.contains(document.activeElement); x.innerHTML = inner(kindOf(x)); if (had) { const f = x.querySelector('[data-pkpasteclip], [data-askstop], [data-askqueue], [data-askai]'); if (f) f.focus(); } });
  /* no kind: both */
  function stop(kind, said) { (kind ? [kind] : ['outfit', 'shop']).forEach((k) => { delete waits[k]; delete falls[k]; }); keep(); if (!waits.outfit && !waits.shop) clearTimeout(timer); paint(); if (kind !== 'outfit' && window.GFPicks) window.GFPicks.draw(); if (said) window.GFSay(said); }
  function tick() {
    clearTimeout(timer);
    for (const k in waits) if (waits[k].until <= Date.now()) stop(k, k === 'shop' ? '' : 'Stopped waiting. If the outfit is saved later, it still appears here.');
    const left = Object.values(waits).map((w) => w.until - Date.now()); if (!left.length) return;
    timer = setTimeout(() => { if (can() && !document.hidden && Object.values(waits).some((w) => Date.now() < w.until)) window.GFSync.now(); tick(); }, Math.min(EVERY, ...left));
  }
  /* first the copy, because a browser refuses it when another tab is in front; then the new tab, while the browser still counts the press; the address follows after the sync */
  async function hand(ai, copying, prompt) {
    let copy = null; if (copying) { try { copy = navigator.clipboard.writeText(prompt).then(() => true, () => false); } catch (e) { copy = Promise.resolve(false); } }
    const copied = copy ? await Promise.race([copy, new Promise((ok) => setTimeout(() => ok(false), 800))]) : false, tab = window.open('', '_blank');
    if (tab) { try { tab.opener = null; tab.document.title = 'Opening ' + AI[ai]; tab.document.body.textContent = 'Syncing your closet…'; } catch (e) {} }
    return { copied, tab };
  }
  async function send(kind, ai, prompt) {
    try { localStorage.setItem(LAST, ai); } catch (e) {}
    const url = askUrl(ai, prompt), { copied, tab } = await hand(ai, ai === 'muse' || kind === 'shop', prompt);
    const direct = kind === 'shop' && isLinked(ai), synced = !can() || await window.GFSync.done(4000);
    if (kind === 'outfit' && S().gone()) { if (tab && tab.close) tab.close(); stop(); window.GoFigureBackup.open(); return; } // the copy is gone: say so here, not in the AI chat
    if (tab) tab.location.replace(url);
    const notes = []; if (!tab) notes.push('The browser did not open a new tab.'); if (ai === 'muse' && !copied) notes.push('The browser did not allow copying. Copy this text and paste it in Muse.'); if (!synced) notes.push('The closet could not be synced just now, so ' + AI[ai] + ' may see an older copy.');
    falls[kind] = notes.length ? { ai, url, say: notes.join(' '), text: ai === 'muse' && !copied ? prompt : '' } : null;
    waits[kind] = { ai, until: Date.now() + (kind === 'shop' ? SHOPLIMIT : LIMIT), copied, linked: direct }; keep(); paint(); if (kind === 'shop') window.GFPicks.draw(); tick();
    window.GFSay((copied && ai === 'muse' ? 'Copied. Paste it in Muse. ' : '') + (direct ? 'The products appear here by themselves.' : kind === 'shop' ? 'Copy its answer, and paste it here.' : 'Waiting for ' + AI[ai] + '.'));
  }
  /* one time: Muse gets the words that set up its own task. A request that is in the boxes is saved first, so that the first run finds it */
  async function setUp() {
    const more = window.GFPicks.queue(true) || '', prompt = checkPrompt(), url = askUrl('muse', prompt); window.GoFigureApp.noteSent(prompt, {});
    const { copied, tab } = await hand('muse', true, prompt), synced = await window.GFSync.done(4000);
    if (S().gone()) { if (tab && tab.close) tab.close(); stop(); window.GoFigureBackup.open(); return; }
    if (tab) tab.location.replace(url);
    try { localStorage.setItem(CHECKED, '1'); } catch (e) {}
    const notes = []; if (!tab) notes.push('The browser did not open a new tab.'); if (!copied) notes.push('The browser did not allow copying. Copy this text and paste it in Muse.'); if (!synced) notes.push('The closet could not be synced just now, so Muse may see an older copy.');
    falls.shop = notes.length ? { ai: 'muse', url, say: notes.join(' '), text: copied ? '' : prompt } : null;
    window.GFPicks.say('Send the message in Muse, and allow Wearabouts when it asks.' + (copied ? ' It is copied: paste it if it is not filled in.' : '') + more);
  }
  /* the request waits in the closet until Muse looks: no tab is opened */
  async function wait() {
    delete falls.shop; const more = window.GFPicks.queue() || ''; window.GFPicks.say('');
    const synced = await window.GFSync.done(8000); if (S().gone()) { window.GFPicks.say(''); window.GoFigureBackup.open(); return; } // the copy on the server is gone: no sync will come
    window.GFPicks.say((synced ? 'Waiting for Muse.' : 'Saved on this device. Muse sees it after the next sync.') + more);
  }
  let sending = false;
  document.addEventListener('click', (ev) => {
    const t = ev.target.closest && ev.target.closest('[data-askai], [data-askstop], [data-asksetup], [data-askqueue], [data-musesetup]'), box = t && t.closest('.gfask'); if (!box) return;
    const kind = kindOf(box);
    if (t.matches('[data-askstop]')) { stop(kind, 'Stopped waiting.'); const f = box.querySelector('[data-askai]'); if (f) f.focus(); }
    else if (t.matches('[data-asksetup]')) window.GoFigureBackup.open('connect');
    else if (!sending) {
      sending = true;
      if (t.matches('[data-askqueue], [data-musesetup]')) (t.matches('[data-askqueue]') ? wait() : setUp()).finally(() => { sending = false; });
      else send(kind, t.dataset.askai, kind === 'shop' ? (isLinked(t.dataset.askai) ? C.linkedPrompt(window.GFPicks.asked(true), window.GFPicks.named()) : C.shopPrompt(window.GFPicks.asked(), can(), window.GFPicks.named())) : askPrompt(box.dataset.gfask)).finally(() => { sending = false; });
    }
  });
  window.addEventListener('gf-delivered', (ev) => { const d = ev.detail; if (d && d.outfit && waits.outfit) stop('outfit'); if (d && d.picks && waits.shop) stop('shop'); });
  if (waits.shop) tick();
  window.GFAskAI = { html, shopHTML, stop, can, waiting: (kind) => !!waits[kind], museUsed: () => { look(); return can() ? museAt : undefined; } };
})(globalThis);
