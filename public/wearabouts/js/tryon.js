/* The outfit on a photo of the person. The picture is made by the image model of OpenAI or Google, with their safety filters as they are: asked
   directly, through OpenRouter (always Google's model, never one that OpenRouter picks), or by the server of server/, which uses the same two.
   Never by another address: a server that a person runs has no such filter. Without any of these, the person takes one sheet picture to an AI chat
   of their own; then this page sends nothing. */
(function () {
  'use strict';
  const KEY = 'styler-booth-img', NAME = { openai: 'ChatGPT (OpenAI)', gemini: 'Gemini (Google)', openrouter: 'Gemini (Google) through OpenRouter' }, T = window.GFTry, MODEL = Object.assign({ openrouter: 'google/gemini-3.1-flash-image' }, T.MODEL);
  const OR_CHECK = 'google/gemini-3.5-flash-lite'; // not in T.MODEL: the server of server/ offers only the two there
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  const load = () => { try { const c = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return c && MODEL[c.provider] && c.key ? c : null; } catch (e) { return null; } };
  function maker() {
    const AI = window.GoFigureAI, c = AI && AI.api.cfg(); if (c && c.provider === 'shared') return { provider: 'shared' }; if (c && c.provider === 'openrouter') return { provider: 'openrouter', key: c.key }; if (c && MODEL[c.provider]) return { provider: c.provider, key: c.key, model: c.model };
    const k = AI && AI.api.pictureKey(); return load() || (k ? { provider: 'openrouter', key: k, kept: true } : null);
  }

  async function toJpeg(src, side, white) { // drawing it again also removes the place and the camera data that a photo can carry
    let bmp; if (src instanceof Blob) bmp = await createImageBitmap(src); else { bmp = new Image(); bmp.src = src; await bmp.decode(); }
    const w = bmp.naturalWidth || bmp.width, h = bmp.naturalHeight || bmp.height, k = Math.min(1, side / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    const g = c.getContext('2d'); if (white) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(bmp, 0, 0, c.width, c.height); return { url: c.toDataURL('image/jpeg', 0.9), w: c.width, h: c.height };
  }
  const bare = (url) => url.split(',')[1];
  /* photo: a JPEG data URL. items: what GFTry.clean gives. Returns a data URL */
  async function make(photo, items, shape, signal) {
    const m = maker(), AI = window.GoFigureAI.api, pics = items.filter((x) => x.pic).map((x) => bare(x.pic)); let r;
    window.GoFigureApp.noteSent('For a picture by ' + (NAME[m.provider] || 'the shared AI') + ':\n' + T.prompt(items), { images: [photo].concat(pics) });
    if (m.provider === 'shared') r = await window.GFServer.call('/v1/tryon', { signal, body: { photo: bare(photo), items: items.map((x) => Object.assign({}, x, { pic: x.pic && bare(x.pic) })), shape } });
    else {
      const or = m.provider === 'openrouter', c = { provider: m.provider, key: m.key, model: or ? OR_CHECK : m.model || AI.model(m.provider) }, blob = await (await fetch(photo)).blob();
      T.judge(AI.parse(await AI.complete(c, T.CHECK, { images: [blob], signal })));
      r = T.answer(m.provider, or ? await AI.http(c, '/images', T.openrouter(MODEL.openrouter, T.prompt(items), bare(photo), pics, shape), signal) : m.provider === 'openai' ? await AI.http(c, '/images/edits', T.openai(MODEL.openai, T.prompt(items), bare(photo), pics, shape), signal) : await AI.http(c, '/models/' + MODEL.gemini + ':generateContent', T.gemini(T.prompt(items), bare(photo), pics, shape), signal));
    }
    return 'data:' + r.type + ';base64,' + r.data;
  }

  /* what is remembered of an outfit over the sign-in at OpenRouter: no pictures, only where they are found again */
  const BACK = 'styler-booth-orback';
  function outfit() {
    const A = window.GoFigureApp; return A.outfit().map((p) => ({ name: p.name, kind: p.kind, hem: p.hem, sleeve: p.sleeve, hex: p.colours && p.colours[0] ? p.colours[0].hex : p.hex, own: p.own !== false && A.isMe(), id: p.id, pick: p.pick || '', cut: p.pick && window.GFPicks.picNow(p.pick) ? window.GFPicks.picNow(p.pick).url : p.own !== false && A.isMe() && A.cuts[p.id] ? A.cuts[p.id].url : '' }));
  }
  let booted = false;
  function resume() {
    let list = null; const m = maker(); if (!booted || !m) return;
    try { list = JSON.parse(sessionStorage.getItem(BACK) || 'null'); sessionStorage.removeItem(BACK); } catch (e) {}
    if (!Array.isArray(list)) return; const A = window.GoFigureApp;
    const items = list.map((x) => { const n = x.pick ? window.GFPicks.picNow(x.pick) : x.own && A.cuts[x.id]; return Object.assign({}, x, { cut: x.had && n ? n.url : '' }); });
    if (items.some((x) => x.had && !x.cut)) return A.slip('OpenRouter is connected. Press On my photo again.');
    open(items);
  }
  window.addEventListener('gf-ready', () => { booted = true; setTimeout(resume, 300); });

  /* the clothes as they are sent or drawn: up to 6 pictures of them, made small, then the checks of GFTry.clean */
  async function listOf(items) {
    const list = []; for (const p of items) list.push(Object.assign({}, p, { pic: p.cut && list.filter((x) => x.pic).length < 6 ? (await toJpeg(p.cut, 768, true)).url : '' }));
    return T.clean(list);
  }
  const picture = async (url) => { const i = new Image(); i.src = url; await i.decode(); return i; };
  /* one picture for a chat: the photo on the left, the clothes with their numbers and names on the right. At most 2048 pixels on the long side */
  async function sheet(photo, list) {
    const worn = list.filter((x) => x.pic), cols = worn.length > 3 ? 2 : 1, W = 340, H = 380, gw = worn.length ? cols * W : 0, ph = Math.min(1400, Math.max(photo.h, 1140)), pw = Math.round(photo.w * ph / photo.h);
    const w = pw + gw, h = Math.max(ph, Math.ceil(worn.length / cols) * H), k = Math.min(1, 2048 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    const g = c.getContext('2d'); g.scale(k, k); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(await picture(photo.url), 0, 0, pw, ph); g.fillStyle = '#000'; g.font = '600 24px sans-serif'; g.textAlign = 'center';
    for (let i = 0; i < worn.length; i++) {
      const img = await picture(worn[i].pic), x = pw + (i % cols) * W, y = Math.floor(i / cols) * H, z = Math.min(300 / img.width, 300 / img.height);
      g.drawImage(img, x + (W - img.width * z) / 2, y + 20 + (300 - img.height * z) / 2, img.width * z, img.height * z); g.fillText((i + 1) + '. ' + worn[i].name, x + W / 2, y + 355, W - 20);
    }
    const blob = (type) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('The picture could not be made.'))), type, 0.9));
    return { png: await blob('image/png'), jpg: new File([await blob('image/jpeg')], 'my-outfit.jpg', { type: 'image/jpeg' }), text: T.chatPrompt(list) };
  }
  const SITE = { chatgpt: 'ChatGPT', gemini: 'Gemini', muse: 'Muse' };
  const touchShare = () => { try { return matchMedia('(pointer: coarse)').matches && !!navigator.canShare && navigator.canShare({ files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] }); } catch (e) { return false; } };
  const copyText = (t) => { try { return navigator.clipboard.writeText(t); } catch (e) { return Promise.reject(e); } };

  async function open(saved) {
    const A = window.GoFigureApp, AI = window.GoFigureAI, items = Array.isArray(saved) ? saved : outfit();
    if (!items.length) return A.slip('Choose an outfit first.');
    try { T.clean(items); } catch (e) { return A.slip(e.message); }
    const own = items.filter((p) => p.cut).length, send = touchShare();
    const d = window.GFBox('trybox', 'This outfit on you', '<div id="tryform"><p>' + items.length + ' pieces: ' + esc(items.map((p) => p.name).join(', ')) + '. ' + (own ? own + ' of them with a photo.' : 'None has a photo of yours, so the AI goes by the words. Add photos of your clothes for a closer picture.') + '</p><div class="acts-row"><label class="btn" for="tryfile">Choose a photo of you</label><input class="sr" type="file" id="tryfile" accept="image/*"></div><img id="trypic" alt="Your photo" hidden><p class="m">Best: standing, from head to feet, in light, fitted clothes.</p>' +
      '<label class="ck"><input type="checkbox" id="tryme"> <span>This is a photo of me, and I am 18 or older.</span></label>' +
      '<div id="tryone"><p class="m" id="trysent"></p><p class="m" id="trykept" hidden>Pictures are made with your OpenRouter sign-in. <button type="button" class="link" id="tryforget">Forget it</button></p><div class="acts-row"><button type="button" class="btn solid" id="trygo" disabled>Make the picture</button><button type="button" class="link" id="trytochat">Use my AI chat instead</button></div></div>' +
      '<div id="tryways"><section id="trychat" aria-labelledby="trychat-h"><h3 id="trychat-h">Use your AI chat</h3><p>No key and no sign-in. A free account works where that chat makes pictures. Your photo goes to the chat you choose, from you. This page does not keep or upload it.</p><p class="m" id="tryfirst">First choose your photo and tick the box.</p>' +
      '<div class="acts-row">' + (send ? '<button type="button" class="btn solid" id="trysend" disabled>Send to my AI app</button>' : '') + Object.keys(SITE).map((k) => '<button type="button" class="btn' + (!send && k === 'chatgpt' ? ' solid' : '') + '" data-site="' + k + '" disabled>Open ' + SITE[k] + '</button>').join('') + '</div>' +
      '<p id="trysteps" hidden></p><div class="acts-row" id="trywordsrow" hidden><button type="button" class="btn" id="trywords">Copy the words</button></div>' +
      '<div id="tryfall" hidden><p>The picture could not be copied here. Save it, add it to the chat, then copy these words.</p><div class="acts-row"><a class="btn" id="trysheet" download="my-outfit.png">Save the picture</a></div><label class="lab" for="trytext">The words</label><textarea class="field" id="trytext" rows="5" readonly></textarea></div>' +
      '<p class="m">Your chat may refuse, or have a daily limit. When it has made the picture, bring it back here: choose it, or paste it with Ctrl+V (Cmd+V on a Mac).</p><div class="acts-row"><label class="btn" for="tryback">Choose the picture</label><input class="sr" type="file" id="tryback" accept="image/*"></div><button type="button" class="link" id="trytoone" hidden>Use the connected AI</button></section>' +
      '<div id="tryor"><h3>Or OpenRouter</h3><p>One sign-in, no key to copy. OpenRouter bills you, about 7 US cents for each picture.</p><p class="m" id="tryagain" hidden>Choose your photo again afterwards.</p><div class="acts-row"><button type="button" class="btn" id="tryorgo">Continue with OpenRouter</button></div></div>' +
      '<details id="trymk"><summary>I have an API key</summary><p>' + (AI && AI.name ? esc(AI.name) + ' cannot make this picture, so this needs a second key.' : 'The picture is made by an image AI.') + '</p><label class="lab" for="tryprov">Image AI</label><select class="field" id="tryprov"><option value="openai">ChatGPT (OpenAI)</option><option value="gemini">Gemini (Google)</option></select><label class="lab" for="trykey">API key</label><input class="field" id="trykey" type="password" autocomplete="off" spellcheck="false"><div class="acts-row"><button type="button" class="btn" id="tryuse">Use this key</button></div><p class="m">It is kept until this tab closes.</p></details></div></div><div id="tryout"></div><p class="say" role="status"></p>');
    const $ = (i) => d.querySelector('#' + i), say = (t) => { d.querySelector('.say').textContent = t || ''; }, opens = d.querySelectorAll('[data-site]');
    let photo = null, ctl = null, chat = false, made = null, building = 0;
    const inChat = () => chat || !maker();
    const ready = () => {
      $('trygo').disabled = !!ctl || !(photo && $('tryme').checked && maker());
      $('tryagain').hidden = !photo; $('tryfirst').hidden = !!made; if ($('trysend')) $('trysend').disabled = !made; opens.forEach((b) => { b.disabled = !made; });
    };
    /* the sheet is made before a button is pressed: sharing and copying must happen inside the press */
    const prepare = async () => {
      const n = ++building; made = null; ready(); if (!inChat() || !photo || !$('tryme').checked) return;
      try { const s = await sheet(photo, await listOf(items)); if (n !== building) return; made = s; $('trytext').value = s.text; if ($('trysheet').href) URL.revokeObjectURL($('trysheet').href); $('trysheet').href = URL.createObjectURL(s.png); } catch (e) { say(e.message); }
      ready();
    };
    const who = () => {
      const m = maker(), a = inChat();
      $('tryone').hidden = a; $('tryways').hidden = !a; $('trymk').hidden = !!m; $('tryor').hidden = !!m || !AI; $('trytoone').hidden = !m; $('trykept').hidden = !(m && m.kept);
      $('trysent').textContent = !m ? '' : (m.provider === 'shared' ? 'Your photo and the pictures of these clothes go through ' + new URL(window.GFServer.load().url).host + ' to its image AI. Each picture counts toward your limit there.' : 'Your photo and the pictures of these clothes go to ' + NAME[m.provider] + '. It bills you for each picture.') + ' This page does not keep the photo.';
      prepare();
    };
    const result = (out) => {
      $('tryform').hidden = true; $('tryout').innerHTML = '<img id="tryres" alt="You in this outfit, a picture made by AI"><p><b>Made by AI.</b> It shows the idea. Real fit, length and fabric can differ.</p><div class="acts-row">' + (photo ? '<button type="button" class="btn" id="trycmp" aria-pressed="false">Show my photo</button>' : '') + '<a class="btn" id="trysave">Save</a><button type="button" class="btn" id="trymore">Again</button></div>';
      $('tryres').src = $('trysave').href = out; $('trysave').download = 'wearabouts-outfit-ai.' + (/^data:image\/(png|webp)/.exec(out) || [0, 'jpg'])[1];
      if (photo) $('trycmp').onclick = (ev) => { const on = ev.target.getAttribute('aria-pressed') !== 'true'; ev.target.setAttribute('aria-pressed', on); ev.target.textContent = on ? 'Show the AI picture' : 'Show my photo'; $('tryres').src = on ? photo.url : out; $('tryres').alt = on ? 'Your photo' : 'You in this outfit, a picture made by AI'; };
      $('trymore').onclick = () => { $('tryout').innerHTML = ''; $('tryform').hidden = false; who(); }; say(''); $('trymore').focus();
    };
    /* the picture that a chat made. It stays in the page */
    const bring = async (f) => { try { const x = await toJpeg(f, 2048, true); if (d.isConnected) result(x.url); } catch (e) { say('This picture could not be opened. Save it as JPEG or PNG.'); } };
    const paste = (ev) => {
      if (!d.isConnected) return document.removeEventListener('paste', paste, true);
      if (!inChat()) return; const f = [...((ev.clipboardData && ev.clipboardData.files) || [])].find((x) => /^image\//.test(x.type)); if (!f) return;
      ev.preventDefault(); ev.stopImmediatePropagation(); bring(f); // and not into the closet
    };
    document.addEventListener('paste', paste, true);
    d.addEventListener('close', () => { document.removeEventListener('paste', paste, true); if (ctl) ctl.abort(); });
    const noted = () => A.noteSent(made.text, { chat: true, images: [made.png] });
    const fallback = () => { $('tryfall').hidden = false; say('This browser did not copy the picture.'); };
    opens.forEach((b) => { b.onclick = () => {
      const k = b.dataset.site; let copied;
      try { copied = navigator.clipboard.write([new ClipboardItem({ 'image/png': Promise.resolve(made.png) })]); } catch (e) { copied = Promise.reject(e); }
      const ask = window.GFConnect.askUrl, url = k === 'gemini' ? 'https://gemini.google.com/app' : k === 'muse' ? 'https://muse.ai/' : ask(k, made.text + ' I paste the picture next; wait for it.'); noted();
      /* the copy comes first: a browser refuses it when another tab is in front */
      const go = () => { const t = window.open(url, '_blank'); if (t) t.opener = null; else { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'Open ' + SITE[k]; $('trysteps').append(' ', a); } };
      $('trysteps').hidden = false; $('trywordsrow').hidden = k === 'chatgpt'; $('trysteps').textContent = k === 'chatgpt' ? 'Paste the picture in the chat and send it.' : '1. Paste the picture in the chat (it is copied). 2. Come back, press Copy the words, paste them too and send.';
      say(''); copied.then(() => { $('tryfall').hidden = true; say('The picture is copied.'); }, fallback); Promise.race([copied.catch(() => {}), new Promise((ok) => setTimeout(ok, 800))]).then(go);
    }; });
    if ($('trysend')) $('trysend').onclick = () => {
      copyText(made.text).catch(() => {}); // many apps drop the words when a file comes along
      $('trysteps').hidden = false; $('trywordsrow').hidden = false; $('trysteps').textContent = 'If the words are missing in the chat, paste them.'; noted();
      navigator.share({ files: [made.jpg], text: made.text }).catch((e) => { if (e.name !== 'AbortError') { $('tryfall').hidden = false; say('Sharing did not work here.'); } });
    };
    $('trywords').onclick = () => copyText(made.text).then(() => say('The words are copied.'), () => { $('tryfall').hidden = false; $('trytext').select(); say('Copy the words from the box.'); });
    $('tryback').onchange = (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (f) bring(f); };
    $('trytochat').onclick = () => { chat = true; say(''); who(); $('trychat').querySelector('button:not(:disabled), label').focus(); };
    $('trytoone').onclick = () => { chat = false; say(''); who(); $('trytochat').focus(); };
    $('tryforget').onclick = () => { AI.api.forgetPictureKey(); say('The OpenRouter sign-in is forgotten.'); who(); };
    $('tryorgo').onclick = () => { say('Opening OpenRouter…'); AI.api.openRouter({ outfit: items.map((x) => Object.assign({}, x, { had: !!x.cut || !!x.had, cut: undefined })) }).catch((e) => say(e.message)); };
    $('tryuse').onclick = () => { const key = $('trykey').value.trim(); if (!key) return say('Enter a key.'); sessionStorage.setItem(KEY, JSON.stringify({ provider: $('tryprov').value, key })); say(''); who(); };
    $('tryme').onchange = prepare;
    $('tryfile').onchange = async (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; try { photo = await toJpeg(f, 1536); $('trypic').src = photo.url; $('trypic').hidden = false; $('tryme').checked = false; say(''); } catch (e) { photo = null; say('This photo could not be opened. Export it as JPEG.'); } prepare(); };
    $('trygo').onclick = async () => {
      ctl = new AbortController(); ready(); const t0 = Date.now(), tick = setInterval(() => say('Making the picture… ' + Math.round((Date.now() - t0) / 1000) + ' s. It can take a minute or two.'), 1000); say('Making the picture…');
      try {
        const r = photo.w / photo.h, out = await make(photo.url, await listOf(items), r < 0.87 ? 'tall' : r > 1.15 ? 'wide' : 'square', ctl.signal); clearInterval(tick); if (!d.isConnected) return;
        result(out);
      } catch (e) {
        clearInterval(tick); const m = maker();
        if (e.status === 402 && m && m.provider === 'openrouter') d.querySelector('.say').innerHTML = 'Your OpenRouter account has no credit. Add some at <a href="https://openrouter.ai/settings/credits" target="_blank" rel="noopener noreferrer">openrouter.ai/settings/credits</a>.';
        else if (e.code !== 'cancelled') say((e.code === 'not_granted' ? 'The key was refused, or it may not make pictures: ' : '') + e.message);
        if (e.code === 'not_granted') { if (load()) { sessionStorage.removeItem(KEY); who(); } else if (m && m.kept && e.status === 401) { AI.api.forgetPictureKey(); who(); } }
      }
      ctl = null; if (d.isConnected) ready();
    };
    who();
  }
  document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('[data-tryon]'); if (!b) return; ev.preventDefault(); ev.stopImmediatePropagation(); open(); }, true);
  window.GoFigureTryOn = { open, resume };
})();
