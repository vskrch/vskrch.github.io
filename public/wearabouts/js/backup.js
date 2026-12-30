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
  /* after a sign-in. The shared AI is used only when the server has one: with an invitation link, or with a code when no AI is set up yet.
     Changing the AI reloads the page, so a note makes Backup and sync open again. -> true when the page reloads */
  const NEXT = 'wearabouts-next';
  function joined(me, link) {
    const ai = window.GoFigureAI, cfg = ai && ai.api.cfg(), shared = !!cfg && cfg.provider === 'shared';
    const stale = shared && cfg.key !== window.GFServer.load().code; // the shared AI still holds the code from before
    const how = !ai ? '' : me.ai !== false ? (link || !cfg || stale ? 'useServer' : '') : shared ? 'leftServer' : '';
    if (!how) return false;
    try { sessionStorage.setItem(NEXT, '1'); } catch (e) { /* then the person opens it from the menu */ }
    ai[how](); return true;
  }

  /* ---- signing in. At the website that is also the server, a code can come by email (GET /v1/signup says so); elsewhere only the code is asked.
     o: { goal: a line about why to sign in, focus: go to the first field, here: only this server, code: ask for the code first, back: the way back } ---- */
  const ASKCODE = 'Enter your access code, or paste your invitation link.';
  function signIn(d, el, say, draw, o) {
    const S = window.GFServer, home = S.home();
    const link = (id, text) => '<button type="button" class="link gftap" data-' + id + '>' + text + '</button>';
    el.innerHTML = '<form novalidate><p data-goal></p><p data-lead></p><div data-urlrow><label class="lab" for="bakurl">Server address</label><input class="field" id="bakurl" type="url" placeholder="https://" autocapitalize="off" spellcheck="false"></div><div data-mailrow><label class="lab" for="bakmail">Email</label><input class="field" id="bakmail" type="email" autocomplete="email" autocapitalize="off" spellcheck="false"></div><div data-coderow><label class="lab" for="bakcode"></label><input class="field" id="bakcode" autocapitalize="off" spellcheck="false"></div><p class="gferr" id="bakerr" role="alert"></p><div class="acts-row"><button type="submit" class="btn solid"></button>' + link('have', 'I have a code or an invitation link') + link('bymail', 'Get a code by email') + link('again', 'Send it again') + link('another', 'Use another address') + link('other', 'Use another server') + (o.back ? link('back', 'Back') : '') + '</div></form>';
    const q = (x) => el.querySelector(x), url = q('#bakurl'), mail = q('#bakmail'), code = q('#bakcode'), err = q('#bakerr'), go = q('[type=submit]');
    let on = false, step = 'code', far = !home, sentTo = '', busy = false; // on: this server sends codes by email
    if (o.here) q('[data-other]').remove();
    const other = q('[data-other]');
    const calm = () => { err.textContent = ''; [url, mail, code].forEach((f) => { f.removeAttribute('aria-invalid'); f.removeAttribute('aria-describedby'); }); };
    const bad = (f, t) => { calm(); err.textContent = t; f.setAttribute('aria-invalid', 'true'); f.setAttribute('aria-describedby', 'bakerr'); f.focus(); };
    let sure = ''; url.oninput = mail.oninput = code.oninput = () => { calm(); if (sure) { sure = ''; go.textContent = 'Sign in'; say(''); } };
    q('[data-goal]').textContent = o.goal || ''; q('[data-goal]').hidden = !o.goal;
    const first = () => (step === 'email' ? mail : far && !url.value ? url : code);
    function show(to, focus) {
      step = to; calm();
      q('[data-urlrow]').hidden = !far; q('[data-mailrow]').hidden = step !== 'email'; q('[data-coderow]').hidden = step === 'email';
      q('[data-lead]').textContent = step === 'email' ? 'Enter your email address, and we send you a code. No password. The code works for 24 hours; after that, it and the copy of your closet on the server are deleted. Wearabouts does not store your email address, but the mail service that sends the code may keep a copy of the message.'
        : step === 'sent' ? 'We sent a code to ' + sentTo + '. It can take a minute; look in the spam folder too.'
          : !home ? 'Sync needs a Wearabouts server. ' + ASKCODE + ' You get one from the person who runs the server.'
            : far ? ASKCODE + ' You get one from the person who runs that server.'
              : on ? ASKCODE : ASKCODE + ' You get one from the person who runs this Wearabouts. If that is you, make one with: npm run people -- add "Me" 5 (in the folder server).';
      q('label[for=bakcode]').textContent = step === 'sent' ? 'Code from the email' : 'Access code or invitation link';
      code.type = step === 'sent' ? 'text' : 'password'; code.autocomplete = step === 'sent' ? 'one-time-code' : 'off';
      go.textContent = step === 'email' ? 'Email me a code' : 'Sign in';
      q('[data-have]').hidden = step !== 'email'; q('[data-bymail]').hidden = !(on && step === 'code' && !far); q('[data-again]').hidden = q('[data-another]').hidden = step !== 'sent';
      if (other) { other.hidden = !home || step === 'sent'; other.textContent = far ? 'Use this server' : 'Use another server'; }
      if (focus) { const f = first(); f.focus(); f.scrollIntoView({ block: 'nearest' }); }
    }
    const to = (id, f) => { q('[data-' + id + ']').onclick = () => { say(''); f(); }; };
    to('have', () => show('code', true));
    to('bymail', () => show('email', true));
    to('again', () => { mail.value = sentTo; code.value = ''; show('email', true); }); // it is sent only when the button is pressed
    to('another', () => { mail.value = code.value = ''; show('email', true); });
    if (other) to('other', () => { far = !far; show(on && !far ? 'email' : 'code', true); });
    if (o.back) to('back', o.back);
    const wait = (text) => { busy = !!text; el.querySelectorAll('button').forEach((b) => { b.disabled = busy; }); go.textContent = text || (step === 'email' ? 'Email me a code' : 'Sign in'); };
    async function send() {
      const to = mail.value.trim(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return bad(mail, 'Enter your email address, for example name@example.com.');
      calm(); say(''); wait('Sending…');
      try { await S.call('/v1/signup', { creds: { url: home }, body: { email: to } }); } catch (e) {
        wait(''); const own = e.data && e.data.error && e.data.error.message;
        return bad(mail, own || (e.status === 429 ? 'Too many codes were asked for. Try again later.' : e.status === 502 ? 'The email could not be sent. Try again later.' : e.message));
      }
      wait(''); sentTo = to; code.value = ''; show('sent', true); say('The code is sent. Check your email.');
    }
    q('form').onsubmit = async (ev) => {
      ev.preventDefault(); if (busy || !step) return; if (step === 'email') return send();
      const typed = far ? url.value.trim().replace(/\/+$/, '') : '', r = window.GFConnect.readInvite(code.value, far ? '' : home);
      if (far && !typed && !code.value.trim()) return bad(url, 'Enter the server address and your access code.');
      if (r.error) return bad(code, r.error);
      if (typed && r.url && r.url !== typed) return bad(url, 'The link is for ' + new URL(r.url).host + ', not for this address. Clear the address, or change it.');
      const x = { url: r.url || typed, code: r.code }; if (!S.okUrl(x.url)) return bad(far ? url : code, 'Enter the server address. It starts with https://.');
      calm(); wait('Signing in…');
      try {
        const me = await S.call('/v1/me', { creds: x });
        if (me.own === true && sure !== x.code) { wait(''); sure = x.code; go.textContent = 'Use this copy'; say(S.shared(x.code)); return; } // as in the box of the link: asked once more
        S.save(Object.assign(x, { name: me.name, own: me.own === true })); say('');
        if (!joined(me, false)) { if (S.load().sync) window.GFSync.now(); draw(); const next = el.querySelector('#bakon'); if (next) next.focus(); }
      } catch (e) { wait(''); bad(e.code === 'offline' && far ? url : code, e.message); }
    };
    if (!home) return show('code', o.focus);
    el.querySelectorAll('[data-urlrow], [data-mailrow], [data-coderow], .acts-row, [data-lead]').forEach((x) => { x.hidden = true; });
    step = '';
    S.call('/v1/signup', { creds: { url: home }, signal: AbortSignal.timeout(8000) }).then((r) => r.on === true, () => false).then((yes) => {
      if (!el.contains(url)) return; on = yes; el.querySelectorAll('[data-lead], .acts-row').forEach((x) => { x.hidden = false; });
      show(on && !o.code ? 'email' : 'code', o.focus);
    });
  }

  /* ---- the connector: a key for an AI app, and the steps for each app ---- */
  const ASK = 'Look at my Wearabouts closet and the weather on Friday. What should I wear to dinner?';
  const el = (tag, props, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const button = (text, cls, onclick) => el('button', { type: 'button', className: 'btn' + (cls ? ' ' + cls : ''), textContent: text, onclick });

  async function copy(field, b, note) {
    b.parentNode.after(note); // what went wrong is said beside the text that it is about
    try { await navigator.clipboard.writeText(field.value); }
    catch (e) { field.focus(); field.select(); note.textContent = 'The browser did not allow copying. The text is selected: copy it yourself.'; return; }
    note.textContent = ''; b.textContent = 'Copied'; window.GFSay('Copied'); clearTimeout(b.timer); b.timer = setTimeout(() => { b.textContent = 'Copy'; }, 2000);
  }
  /* the choice of the AI app (a group of radio buttons), and below it what to do there */
  function steps(d, box, list, intro, more) {
    const group = el('div', { className: 'gfapps' }), pane = el('div', {}), note = el('p', { className: 'say' });
    group.setAttribute('role', 'radiogroup'); group.setAttribute('aria-label', 'Your AI app'); note.setAttribute('role', 'status');
    const pick = (i) => {
      d.gfapp = list[i].id;
      [...group.children].forEach((b, k) => { b.setAttribute('aria-checked', k === i); b.tabIndex = k === i ? 0 : -1; b.classList.toggle('solid', k === i); });
      let n = 0; note.textContent = '';
      pane.replaceChildren(el('ol', { className: 'gfsteps' }, ...list[i].steps.map((s) => el('li', {}, el('p', { textContent: s.text }), ...s.copy.flatMap(([label, value]) => {
        const id = 'gfc' + n++, f = el('textarea', { className: 'field', id, readOnly: true, spellcheck: false, rows: Math.max(value.split('\n').length, Math.min(4, Math.ceil(value.length / 34))) }); f.value = value;
        const b = button('Copy', 'sm', () => copy(f, b, note)); b.dataset.copy = id; b.setAttribute('aria-label', 'Copy: ' + label);
        return [el('label', { className: 'lab', htmlFor: id, textContent: label }), el('div', { className: 'gfcopy' }, f, b)];
      })))), note);
      if (more && list[i].id === 'other') pane.append(more());
    };
    list.forEach((a, i) => { const b = button(a.name, 'sm', () => pick(i)); b.setAttribute('role', 'radio'); b.dataset.aiapp = a.id; group.append(b); });
    group.onkeydown = (ev) => {
      const at = [...group.children].indexOf(ev.target), n = list.length, to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: n - 1 }[ev.key];
      if (at < 0 || to === undefined) return; ev.preventDefault(); const i = (to + n) % n; pick(i); group.children[i].focus();
    };
    box.append(el('p', { textContent: intro }), group, pane, el('p', { className: 'm', textContent: 'Then ask in the chat: “' + ASK + '”' }));
    pick(Math.max(0, list.findIndex((a) => a.id === d.gfapp)));
  }
  /* the apps that signed in, each with its End button */
  function connected(S, box, apps, say, again) {
    if (!apps.length) { box.replaceChildren(el('h3', { textContent: 'Connected apps' }), el('p', { className: 'm', textContent: 'None yet. An app appears here after you press Allow.' })); return; }
    box.replaceChildren(el('h3', { textContent: 'Connected apps' }), el('ul', { className: 'gflist gfconnected' }, ...apps.map((a) => {
      const name = window.GFConnect.appName(a);
      const end = button('End', 'sm', async () => { end.disabled = true; try { await S.call('/v1/connector/apps/' + encodeURIComponent(a.id), { method: 'DELETE' }); await again(); say(name + ' can no longer use your closet.'); } catch (e) { end.disabled = false; say(name + ' is still connected. ' + e.message); } });
      end.setAttribute('aria-label', 'End ' + name + ' (' + a.host + ')'); end.dataset.end = a.id;
      return el('li', {}, el('span', {}, el('b', { textContent: name }), el('span', { className: 'm', textContent: a.host + ' · ' + (a.used ? 'last used ' + new Date(a.used).toLocaleString() : 'not used yet') })), end);
    })));
  }
  async function connector(d, host, synced) {
    const S = window.GFServer, url = () => S.load().url.replace(/\/+$/, '') + '/mcp';
    host.innerHTML = '<h3>Use your closet in an AI chat</h3><p>A connector (MCP) lets ChatGPT, Claude, Muse, Cursor or another AI app look at your closet, get the forecast and suggest outfits. It cannot delete anything, and you can undo what it adds. The AI app then sees your clothes, measurements, skin colour and city.</p><div></div><p class="say" role="status"></p><div data-apps></div>';
    const box = host.querySelector('div'), list = host.querySelector('[data-apps]'), say = (t) => { host.querySelector(':scope > .say').textContent = t || ''; };
    const first = () => { const b = box.querySelector('[aria-checked="true"], button'); if (b) b.focus(); return b; };
    const gap = (t) => el('p', { className: 'gfgap', textContent: t });
    const end = (label) => button(label, '', async (ev) => { ev.target.disabled = true; try { await S.call('/v1/connector', { method: 'DELETE' }); d.gfkey = null; await show(); say('The key no longer works.'); first(); } catch (e) { say(e.message); ev.target.disabled = false; } });
    const makeKey = async (b) => { b.disabled = true; say(''); try { d.gfkey = await S.call('/v1/connector', { body: {} }); d.gfapp = null; await show(); first(); } catch (e) { say(e.message); b.disabled = false; b.focus(); } };
    let signin = false; // this server lets an AI app sign in
    const read = () => S.call('/v1/connector');
    const apps = (r) => connected(S, list, r.apps, say, async () => { const x = await read(); apps(x); const next = list.querySelector('button') || box.querySelector('button'); if (next) next.focus(); });
    const show = async () => {
      let r = null, failed = '';
      try { r = await read(); } catch (e) { failed = e.message; }
      if (!box.isConnected) return; box.textContent = ''; say(failed);
      const far = r && r.connector, row = el('div', { className: 'acts-row' }), used = () => (far.used ? 'Last used ' + new Date(far.used).toLocaleString() + '.' : 'No app has used it yet.');
      signin = !!(r && Array.isArray(r.apps)) || (failed && signin);
      if (r && signin) apps(r); else if (!signin) list.textContent = '';
      if (d.gfkey) { // the key is shown only now
        steps(d, box, window.GFConnect.apps(d.gfkey.url, d.gfkey.key), 'Choose your AI app. The key is shown only now, and it works like a password: give it to nobody.'); row.append(end('End the connector'));
      } else if (failed) row.append(button('Try again', '', show));
      else if (signin) {
        if (!synced) box.append(gap('Sync is off. The AI app sees the copy of your closet on the server, so turn on sync above, or do it when Wearabouts asks you to allow the app.'));
        const need = () => { const b = button('My app needs a key instead', '', () => { if (!synced) return say('First turn on sync above: an app with a key sees the copy of your closet on the server.'); makeKey(b); }); b.dataset.needkey = ''; return el('div', { className: 'acts-row' }, b); };
        if (d.gfshow) steps(d, box, window.GFConnect.signInApps(url()), 'Choose your AI app. You paste only the address. The app then opens Wearabouts, where you press Allow.', need);
        else row.append(button('Connect an AI app', 'solid', () => { d.gfshow = true; show().then(first); }));
        if (far) { box.append(el('p', { className: 'm', textContent: 'A connector key exists too. ' + used() })); row.append(end('End the key')); }
      } else {
        if (!synced) box.append(gap('First turn on sync above: the AI chat sees the copy of your closet on the server.'));
        if (far) box.append(el('p', { className: 'm', textContent: (far.used ? 'Connected. ' : 'A key exists. ') + used() + ' A key is shown only once. A new key stops the old one.' }));
        if (synced) { const b = button(far ? 'Make a new key' : 'Connect an AI app', far ? '' : 'solid', () => makeKey(b)); row.append(b); }
        if (far) row.append(end('End the connector'));
      }
      box.append(row);
    };
    /* the person allows the app in another tab, and comes back: the list is read again */
    const back = async () => { if (!box.isConnected) return document.removeEventListener('visibilitychange', back); if (document.hidden || !signin || list.contains(document.activeElement)) return; try { const r = await read(); if (r.apps) apps(r); } catch (e) {} };
    document.addEventListener('visibilitychange', back);
    await show();
    /* the person came here to connect an AI app: go to the next thing to press */
    if (d.gfgoal && box.isConnected) { d.gfgoal = false; const sw = d.querySelector('#bakon'); if (signin && !d.gfkey && !d.gfshow) { d.gfshow = true; await show(); } const to = signin || synced ? first() : sw; if (to) { to.focus(); host.scrollIntoView({ block: 'nearest' }); } }
  }

  /* ---- no code, at the website that is also the server: connect an AI app, or turn on sync. Nothing is made before a press that says so ---- */
  function ownWay(d, box, say, draw, o) {
    const S = window.GFServer, url = S.home() + '/mcp', stored = 'a copy of your closet on ' + new URL(S.home()).host + '. ' + S.HOLDS;
    box.innerHTML = '<p class="gfgap" data-note></p><h3>Your own AI</h3><p>Use your own ChatGPT, Claude or Muse with your closet. No code, no account: paste one address there, and press Allow here.</p><div data-mcpbox></div><p class="say" role="status" data-aisay></p><h3>Several devices</h3><p>Keep your closet the same on your phone and your computer.</p><p class="m" data-stored></p><div class="acts-row"><button type="button" class="btn" data-turnon>Turn on sync</button></div><p class="say" role="status" data-onsay></p><p><button type="button" class="link gftap" data-code>I have a code or an invitation link</button></p>';
    const q = (x) => box.querySelector(x), ai = q('[data-mcpbox]'), on = q('[data-turnon]');
    q('[data-note]').textContent = o.note || ''; q('[data-note]').hidden = !o.note;
    q('[data-stored]').textContent = 'Sync keeps ' + stored;
    /* a new copy, then the view of an account. A second press while it runs does nothing */
    const begin = async (b, out, then) => {
      if (b.disabled) return; b.disabled = true; out.textContent = 'Making the copy…';
      try { await S.start(true); } catch (e) { out.textContent = e.message; b.disabled = false; b.focus(); return; }
      then(); window.GFSync.now();
    };
    on.onclick = () => begin(on, q('[data-onsay]'), () => { draw(); const f = d.querySelector('#bakon'); if (f) f.focus(); });
    const need = () => {
      const wrap = el('div', {}), b = button('My app needs a key instead', '', () => {
        const make = button('Make the copy and a key', 'solid', () => begin(make, q('[data-aisay]'), async () => {
          let key = null, failed = ''; try { key = await S.call('/v1/connector', { body: {} }); } catch (e) { failed = e.message; }
          d.gfkey = key; d.gfapp = null; d.gfgoal = !!key; draw(); say(failed);
        }));
        wrap.replaceChildren(el('p', { textContent: 'A key lets an app use your closet without the Allow page. The app sees ' + stored }), el('div', { className: 'acts-row' }, make)); make.focus();
      });
      b.dataset.needkey = ''; wrap.append(el('div', { className: 'acts-row' }, b)); return wrap;
    };
    const show = (focus) => {
      ai.textContent = ''; d.gfsteps = true;
      steps(d, ai, window.GFConnect.signInApps(url), 'Choose your AI app. You paste only the address. The app then opens Wearabouts, where you press Allow.', need);
      if (focus) { const f = ai.querySelector('[aria-checked="true"]'); f.focus(); f.scrollIntoView({ block: 'nearest' }); }
    };
    if (d.gfsteps || o.goal) show(o.goal || o.held); else {
      const b = button('Connect an AI app', 'solid', () => show(true)); ai.append(el('div', { className: 'acts-row' }, b));
      if (o.focus) b.focus();
    }
    q('[data-code]').onclick = () => {
      const h = d.querySelector('[data-several]'); h.hidden = false; box.textContent = ''; const form = el('div', {}); box.append(form);
      signIn(d, form, say, draw, { focus: true, code: true, back: () => { delete box.dataset.account; d.gffocus = true; draw(); } });
    };
  }
  /* no account here. Where this website gives own copies, the two ways above; elsewhere the sign-in form */
  function noAccount(d, box, say, draw, o) {
    const S = window.GFServer, h = d.querySelector('[data-several]'), who = box.dataset.account;
    const form = () => { h.hidden = false; signIn(d, box, say, draw, { goal: o.over ? S.ENDED + ' Your closet is still on this device.' : S.gone() ? S.GONE : o.goal ? 'Sign in first. Then you can connect your AI app.' : '', focus: o.focus || o.goal }); };
    if (!S.home()) return form();
    h.hidden = true; box.textContent = '';
    S.starts().then((yes) => {
      if (!box.isConnected || box.dataset.account !== who || box.childElementCount) return;
      if (!yes) return form();
      ownWay(d, box, say, draw, Object.assign(o, { note: o.over ? S.ENDED + ' Your closet is still on this device.' : S.gone() ? S.GONE : '' }));
    });
  }

  /* the private link to an own copy, and the deleting of it */
  function ownActs(d, box, c, say, draw) {
    const S = window.GFServer, more = box.querySelector('[data-more]'), out = box.querySelector('[data-out]'), other = box.querySelector('[data-device]');
    const open = (b) => { more.textContent = ''; [other, out].forEach((x) => x.setAttribute('aria-expanded', x === b)); };
    other.onclick = () => {
      open(other);
      const f = el('textarea', { className: 'field', id: 'baklink', readOnly: true, spellcheck: false, rows: 3 }); f.value = c.url + '/#join=' + encodeURIComponent(c.url) + '~' + c.code;
      const note = el('p', { className: 'say' }), b = button('Copy', 'sm', () => copy(f, b, note)); note.setAttribute('role', 'status'); b.setAttribute('aria-label', 'Copy: private link');
      more.append(el('label', { className: 'lab', htmlFor: 'baklink', textContent: 'Private link for your other device' }), el('div', { className: 'gfcopy' }, f, b), el('p', { textContent: 'Open this link on your other device. It works like a password: give it to nobody.' }));
      if (!S.load().sync) more.append(el('p', { className: 'gfgap', textContent: 'Sync is off here. Turn it on, so that the other device gets your closet.' }));
      f.focus(); f.select(); f.scrollIntoView({ block: 'nearest' });
    };
    out.onclick = () => {
      open(out);
      const keep = button('Keep it', '', () => { open(null); out.focus(); });
      const yes = button('Delete the copy', 'solid', async () => {
        yes.disabled = keep.disabled = true; say('');
        try { await S.call('/v1/me', { method: 'DELETE' }); } catch (e) { if (!e.gone) { say('The copy was not deleted. ' + e.message); yes.disabled = keep.disabled = false; yes.focus(); return; } }
        S.forget(); d.gfkey = d.gfapp = d.gfshow = d.gfsteps = null; d.gffocus = true; draw(); say('The copy on the server is deleted. Your closet stays on this device.');
      });
      more.append(el('p', { textContent: 'This disconnects your AI apps and your other devices from this copy. Your closet stays on this device.' }), el('div', { className: 'acts-row' }, yes, keep));
      keep.focus(); keep.scrollIntoView({ block: 'nearest' });
    };
  }

  /* ---- signed in: the switch for sync, its state, and the connector. Only what changed is drawn again, so the focus stays ---- */
  function signedIn(d, box, c, say, draw) {
    const S = window.GFServer;
    box.innerHTML = '<p class="m" data-until hidden></p><label class="ck"><input type="checkbox" id="bakon"> <span>Keep my closet the same on every device where I sign in with this code. The profile and the pictures of the clothes are then kept on <b></b>. The person who runs that server can read them.</span></label><p class="m" role="status" id="bakstate"></p><div class="acts-row"><button type="button" class="btn" data-now>Sync now</button><button type="button" class="btn" data-out>Sign out</button></div><div id="bakmcp"></div>';
    if (c.own) {
      box.querySelector('.ck span').innerHTML = 'Keep my closet the same on my devices, through a copy on <b></b>. The person who runs that server can read it. The copy is deleted after 30 days without use.';
      box.querySelector('[data-out]').textContent = 'Delete the server copy';
      box.querySelector('[data-out]').insertAdjacentHTML('beforebegin', '<button type="button" class="btn" data-device>Use on another device</button>');
      box.querySelector('#bakmcp').insertAdjacentHTML('beforebegin', '<div data-more></div>');
    }
    box.querySelector('b').textContent = new URL(c.url).host;
    if (c.until) {
      const u = box.querySelector('[data-until]'); u.hidden = false;
      u.textContent = 'Your code works until ' + new Date(c.until).toLocaleString([], { weekday: 'long', hour: 'numeric', minute: '2-digit' }) + '. Then the copy on the server is deleted and connected AI apps stop. Your closet stays on this device.';
      setTimeout(() => window.dispatchEvent(new Event('gf-sync')), Math.min(c.until - Date.now() + 100, 2 ** 31 - 1)); // the end comes while the box is open
    }
    box.querySelector('#bakon').onchange = (ev) => { S.save(Object.assign(S.load(), { sync: ev.target.checked })); draw(); window.GFSync.now(); };
    box.querySelector('[data-now]').onclick = () => { if (!window.GFSync.state.busy) window.GFSync.now(); };
    if (c.own) return ownActs(d, box, c, say, draw);
    box.querySelector('[data-out]').onclick = () => { S.forget(); d.gfkey = d.gfapp = d.gfshow = null; if (window.GoFigureAI) window.GoFigureAI.leftServer(); d.gffocus = true; draw(); say(c.until ? 'Signed out. The clothes stay on this device. The copy on the server is deleted when the code ends.' : 'Signed out. The clothes stay on this device, and the server keeps its copy.'); };
  }
  function state(d, box, c) {
    const s = window.GFSync.state, p = box.querySelector('#bakstate'), now = box.querySelector('[data-now]');
    box.querySelector('#bakon').checked = c.sync; now.hidden = !c.sync; now.setAttribute('aria-disabled', s.busy);
    const t = !c.sync ? 'Sync is off.' : s.busy ? 'Syncing…' : s.err ? 'Not synced: ' + s.err : s.at ? 'Synced at ' + new Date(s.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.' + (s.big ? ' Some pictures are too large for the server copy; they stay on this device.' : '') : 'Waiting…';
    if (p.textContent !== t) p.textContent = t;
    if (box.dataset.synced !== String(c.sync)) { box.dataset.synced = c.sync; connector(d, box.querySelector('#bakmcp'), c.sync); }
  }

  /* goal 'connect': the person wants to connect an AI app */
  function open(goal) {
    const A = window.GoFigureApp, S = window.GFServer, n = A.state.me.pieces.length, np = Object.keys(A.cuts).length;
    const d = window.GFBox('bakbox', 'Backup and sync', '<h3>A file</h3><p>' + (n ? n + (n === 1 ? ' item' : ' items') + ' and ' + np + (np === 1 ? ' picture' : ' pictures') : 'Your profile') + '. The file also holds your measurements, skin colour and style. It does not hold your AI key.</p><div class="acts-row"><button type="button" class="btn solid" id="baksave">Save a backup</button><label class="btn" for="bakfile">Restore from a file</label><input class="sr" type="file" id="bakfile" accept="application/json,.json"></div><div id="bakask"></div>' +
      '<h3 data-several>Several devices</h3><div id="baksync"></div><p class="say" role="status"></p>');
    d.gfgoal = goal === 'connect';
    const say = (t) => { d.querySelector(':scope > .say').textContent = t || ''; };
    d.querySelector('#baksave').onclick = () => { const b = new Blob([J(file())], { type: 'application/json' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'wearabouts-backup-' + A.S.today() + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); window.GFWear.quiet(); say('Saved: ' + a.download + ' (' + Math.max(1, Math.round(b.size / 1024)) + ' KB).'); };
    d.querySelector('#bakfile').onchange = async (ev) => {
      const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; let b; try { b = check(await f.text()); } catch (e) { return say(e.message); } say('');
      const q = d.querySelector('#bakask'); q.innerHTML = '<p>The file is from <b></b>: ' + b.n + (b.n === 1 ? ' item' : ' items') + ', ' + Object.keys(b.pics).length + ' pictures.</p><div class="acts-row"><button type="button" class="btn solid" data-r="0">Replace my profile</button><button type="button" class="btn" data-r="1">Only add its clothes</button></div>'; q.querySelector('b').textContent = b.at || 'an unknown day';
      q.querySelectorAll('[data-r]').forEach((x) => { x.onclick = () => { d.close(); restore(b, x.dataset.r === '1'); }; });
    };
    const draw = () => {
      const box = d.querySelector('#baksync'); if (!box || !d.isConnected) return window.removeEventListener('gf-sync', draw);
      const c = S.load(), over = S.ended(), who = c ? c.url + ' ' + c.code + (over ? ' over' : '') : 'nobody';
      if (box.dataset.account !== who) {
        const held = box.contains(document.activeElement); box.dataset.account = who; delete box.dataset.synced;
        if (c && !over) { d.querySelector('[data-several]').hidden = false; signedIn(d, box, c, say, draw); }
        else {
          if (!c) d.gfkey = null;
          noAccount(d, box, say, draw, { over, goal: d.gfgoal, held, focus: held || d.gffocus });
          d.gfgoal = d.gffocus = false;
        }
      }
      if (c && !over) state(d, box, c);
    };
    window.addEventListener('gf-sync', draw); draw();
  }
  window.addEventListener('gf-ready', () => { try { if (!sessionStorage.getItem(NEXT)) return; sessionStorage.removeItem(NEXT); } catch (e) { return; } if (!(window.GFConsent && window.GFConsent.pending())) open(); }); // a waiting request of an AI app goes first
  document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('[data-backup]'); if (!b) return; ev.preventDefault(); ev.stopImmediatePropagation(); const m = document.getElementById('whomenu'); if (m) { m.remove(); document.getElementById('whobtn').setAttribute('aria-expanded', 'false'); } open(); }, true);
  window.GoFigureBackup = { file, check, restore, open, joined, signIn };
})();
