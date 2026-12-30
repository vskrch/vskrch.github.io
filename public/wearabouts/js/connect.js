/* Connecting an AI app by signing in, and asking ChatGPT or Muse from Style me.
   window.GFConsent: the question “may this app use your closet?” when the page opens with ?connect=<id>.
   window.GFAskAI: the two buttons under an outfit of the app, where no AI is connected here. window.GFConnect gets the parts that need no browser. */
(function (g) {
  'use strict';
  const C = g.GFConnect, AI = { chatgpt: 'ChatGPT', muse: 'Muse' };
  /* ?connect=<id> in the address -> { id, rest: the address part without it }, or null */
  const connectId = (search) => { const q = new URLSearchParams(search), id = q.get('connect'); if (!id || !/^[\w-]{16,64}$/.test(id)) return null; q.delete('connect'); const rest = q.toString(); return { id, rest: rest ? '?' + rest : '' }; };
  /* where the answer may go: https, or an app on the person's own computer */
  const safeRedirect = (u) => { try { const x = new URL(u); return x.protocol === 'https:' || (x.protocol === 'http:' && /^(127\.0\.0\.1|localhost|\[::1\])$/.test(x.hostname)); } catch (e) { return false; } };
  const appName = (a) => a.known || '“' + (a.name || a.client || 'An app without a name') + '”';
  const askPrompt = (words) => String(words || '').replace(/\s+/g, ' ').trim().slice(0, 300) + '\n\nUse my Wearabouts connector: look at my closet and the forecast, show me your idea with try_outfit, and save it with save_outfit when I like it.';
  const askUrl = (ai, prompt) => (ai === 'chatgpt' ? 'https://chatgpt.com/?q=' + encodeURIComponent(prompt) : 'https://muse.ai/');
  Object.assign(C, { connectId, safeRedirect, appName, askPrompt, askUrl });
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
  const LAST = 'wearabouts-askai', EVERY = 15000, LIMIT = 600000;
  let wait = null, timer = 0, fallback = null; // wait: { ai, until, copied }
  const last = () => { try { return localStorage.getItem(LAST) === 'muse' ? 'muse' : 'chatgpt'; } catch (e) { return 'chatgpt'; } };
  const can = () => { const c = S() && S().load(); return !!(c && c.sync) && !S().ended() && !window.claude; }; // an AI that is connected here answers itself
  const esc = (s) => String(s).replace(/[&<>"]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[x]));
  function inner() {
    let h = '';
    if (fallback) h += '<p class="m">' + esc(fallback.say) + '</p>' + (fallback.text ? '<textarea class="field" readonly rows="4" aria-label="Text for ' + AI[fallback.ai] + '">' + esc(fallback.text) + '</textarea>' : '') + '<p><a class="btn sm" target="_blank" rel="noopener noreferrer" href="' + esc(fallback.url) + '">Open ' + AI[fallback.ai] + '</a></p>';
    if (wait) return h + '<p class="m">' + (wait.copied ? 'Copied. Paste it in Muse and send it. ' : '') + 'Waiting for ' + AI[wait.ai] + '. Its outfit appears here.</p><button type="button" class="link gftap" data-askstop>Stop waiting</button>';
    const two = last() === 'muse' ? ['muse', 'chatgpt'] : ['chatgpt', 'muse'];
    return h + '<p class="m">Or ask in your own AI chat.</p><div class="acts-row">' + two.map((ai, i) => '<button type="button" class="btn sm' + (i ? '' : ' solid') + '" data-askai="' + ai + '">Ask ' + AI[ai] + '</button>').join('') + '<button type="button" class="link gftap" data-asksetup>Connect it first</button></div>';
  }
  /* words: what the person asked for; mine: the outfit is from the person's own closet */
  const html = (words, mine) => (mine && words && can() ? '<div class="gfask" data-gfask="' + esc(words) + '">' + inner() + '</div>' : '');
  const paint = () => document.querySelectorAll('.gfask').forEach((x) => { const had = x.contains(document.activeElement); x.innerHTML = inner(); if (had) { const f = x.querySelector('[data-askstop], [data-askai]'); if (f) f.focus(); } });
  function stop(said) { clearTimeout(timer); wait = null; fallback = null; paint(); if (said) window.GFSay(said); }
  function tick() {
    clearTimeout(timer); if (!wait) return; const left = wait.until - Date.now();
    if (left <= 0) return stop('Stopped waiting. If the outfit is saved later, it still appears here.');
    timer = setTimeout(() => { if (wait && !document.hidden && Date.now() < wait.until) window.GFSync.now(); tick(); }, Math.min(EVERY, left));
  }
  async function send(ai, words) {
    try { localStorage.setItem(LAST, ai); } catch (e) {}
    const prompt = askPrompt(words), url = askUrl(ai, prompt);
    /* the copy and the new tab come first, while the browser still counts the press; the address follows after the sync */
    let copy = null; if (ai === 'muse') { try { copy = navigator.clipboard.writeText(prompt).then(() => true, () => false); } catch (e) { copy = Promise.resolve(false); } }
    const tab = window.open('', '_blank');
    if (tab) { try { tab.opener = null; tab.document.title = 'Opening ' + AI[ai]; tab.document.body.textContent = 'Syncing your closet…'; } catch (e) {} }
    const copied = copy ? await copy : false, synced = await window.GFSync.done(4000);
    if (S().gone()) { if (tab && tab.close) tab.close(); stop(); window.GoFigureBackup.open(); return; } // the copy is gone: say so here, not in the AI chat
    if (tab) tab.location.replace(url);
    const notes = []; if (!tab) notes.push('The browser did not open a new tab.'); if (ai === 'muse' && !copied) notes.push('The browser did not allow copying. Copy this text and paste it in Muse.'); if (!synced) notes.push('The closet could not be synced just now, so ' + AI[ai] + ' may see an older copy.');
    fallback = notes.length ? { ai, url, say: notes.join(' '), text: ai === 'muse' && !copied ? prompt : '' } : null;
    wait = { ai, until: Date.now() + LIMIT, copied }; paint(); tick();
    window.GFSay((copied ? 'Copied. Paste it in Muse. ' : '') + 'Waiting for ' + AI[ai] + '.');
  }
  let sending = false;
  document.addEventListener('click', (ev) => {
    const t = ev.target.closest && ev.target.closest('[data-askai], [data-askstop], [data-asksetup]'), box = t && t.closest('.gfask'); if (!box) return;
    if (t.matches('[data-askstop]')) { stop('Stopped waiting.'); const f = box.querySelector('[data-askai]'); if (f) f.focus(); }
    else if (t.matches('[data-asksetup]')) window.GoFigureBackup.open('connect');
    else if (!sending) { sending = true; send(t.dataset.askai, box.dataset.gfask).finally(() => { sending = false; }); }
  });
  window.addEventListener('gf-delivered', (ev) => { if (wait && ev.detail && ev.detail.outfit) stop(); });
  window.GFAskAI = { html, stop };
})(globalThis);
