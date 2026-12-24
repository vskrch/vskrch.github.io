/* The outfit on a photo of the person. The picture is made by the image model of OpenAI or Google, with their safety filters as they are, or by the
   server of server/, which uses the same two. Never by another address: a server that a person runs has no such filter. */
(function () {
  'use strict';
  const KEY = 'styler-booth-img', NAME = { openai: 'ChatGPT (OpenAI)', gemini: 'Gemini (Google)' }, T = window.GFTry, MODEL = T.MODEL;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

  const load = () => { try { const c = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return c && MODEL[c.provider] && c.key ? c : null; } catch (e) { return null; } };
  function maker() { const AI = window.GoFigureAI, c = AI && AI.api.cfg(); if (c && c.provider === 'shared') return { provider: 'shared' }; if (c && MODEL[c.provider]) return { provider: c.provider, key: c.key, model: c.model }; return load(); }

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
      const c = { provider: m.provider, key: m.key, model: m.model || AI.model(m.provider) }, blob = await (await fetch(photo)).blob();
      T.judge(AI.parse(await AI.complete(c, T.CHECK, { images: [blob], signal })));
      r = T.answer(m.provider, m.provider === 'openai' ? await AI.http(c, '/images/edits', T.openai(MODEL.openai, T.prompt(items), bare(photo), pics, shape), signal) : await AI.http(c, '/models/' + MODEL.gemini + ':generateContent', T.gemini(T.prompt(items), bare(photo), pics, shape), signal));
    }
    return 'data:' + r.type + ';base64,' + r.data;
  }

  async function open() {
    const A = window.GoFigureApp; let items = A.outfit().map((p) => ({ name: p.name, kind: p.kind, hem: p.hem, sleeve: p.sleeve, hex: p.colours && p.colours[0] ? p.colours[0].hex : p.hex, own: !!p.own, cut: p.pick && window.GFPicks.picNow(p.pick) ? window.GFPicks.picNow(p.pick).url : p.own && A.isMe() && A.cuts[p.id] ? A.cuts[p.id].url : '' }));
    if (!items.length) return A.slip('Choose an outfit first.');
    try { T.clean(items); } catch (e) { return A.slip(e.message); }
    const own = items.filter((p) => p.cut).length;
    const d = window.GFBox('trybox', 'This outfit on you', '<div id="trymk"></div><div id="tryform"><p>' + items.length + ' pieces: ' + esc(items.map((p) => p.name).join(', ')) + '. ' + (own ? own + ' of them with a photo.' : 'None has a photo of yours, so the AI goes by the words. Add photos of your clothes for a closer picture.') + '</p><div class="acts-row"><label class="btn" for="tryfile" tabindex="0">Choose a photo of you</label><input class="sr" type="file" id="tryfile" accept="image/*"></div><img id="trypic" alt="Your photo" hidden><p class="m">Best: standing, from head to feet, in light, fitted clothes.</p>' +
      '<label class="ck"><input type="checkbox" id="tryme"> <span>This is a photo of me, and I am 18 or older.</span></label><p class="m" id="trysent"></p><div class="acts-row"><button type="button" class="btn solid" id="trygo" disabled>Make the picture</button></div></div><div id="tryout"></div><p class="say" role="status"></p>');
    const $ = (i) => d.querySelector('#' + i), say = (t) => { d.querySelector('.say').textContent = t || ''; }; let photo = null, ctl = null;
    d.addEventListener('close', () => { if (ctl) ctl.abort(); });
    const ready = () => { $('trygo').disabled = !!ctl || !(photo && $('tryme').checked && maker()); };
    const who = () => {
      const m = maker(); $('trymk').innerHTML = m ? '' : '<p>The picture is made by an image AI. Connect one: ' + (window.GoFigureAI && window.GoFigureAI.name ? esc(window.GoFigureAI.name) + ' cannot make this picture, so this box needs a second key.' : 'nothing is connected yet.') + '</p><label class="lab" for="tryprov">Image AI</label><select class="field" id="tryprov"><option value="openai">ChatGPT (OpenAI)</option><option value="gemini">Gemini (Google)</option></select><label class="lab" for="trykey">API key</label><input class="field" id="trykey" type="password" autocomplete="off" spellcheck="false"><div class="acts-row"><button type="button" class="btn" id="tryuse">Use this key</button></div><p class="m">It is kept until this tab closes.</p>';
      if (!m) $('tryuse').onclick = () => { const key = $('trykey').value.trim(); if (!key) return say('Enter a key.'); sessionStorage.setItem(KEY, JSON.stringify({ provider: $('tryprov').value, key })); say(''); who(); };
      $('trysent').textContent = m ? (m.provider === 'shared' ? 'Your photo and the pictures of these clothes go through ' + new URL(window.GFServer.load().url).host + ' to its image AI. Each picture counts toward your limit there.' : 'Your photo and the pictures of these clothes go to ' + NAME[m.provider] + '. It bills you for each picture.') + ' This page does not keep the photo.' : ''; ready();
    };
    $('tryme').onchange = ready;
    $('tryfile').onchange = async (ev) => { const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; try { photo = await toJpeg(f, 1536); $('trypic').src = photo.url; $('trypic').hidden = false; $('tryme').checked = false; say(''); } catch (e) { photo = null; say('This photo could not be opened. Export it as JPEG.'); } ready(); };
    $('trygo').onclick = async () => {
      ctl = new AbortController(); ready(); const t0 = Date.now(), tick = setInterval(() => say('Making the picture… ' + Math.round((Date.now() - t0) / 1000) + ' s. It can take a minute or two.'), 1000); say('Making the picture…');
      try {
        const list = []; for (const p of items) list.push(Object.assign({}, p, { pic: p.cut && list.filter((x) => x.pic).length < 6 ? (await toJpeg(p.cut, 768, true)).url : '' }));
        const r = photo.w / photo.h, out = await make(photo.url, T.clean(list), r < 0.87 ? 'tall' : r > 1.15 ? 'wide' : 'square', ctl.signal); if (!d.isConnected) return;
        $('tryform').hidden = true; $('tryout').innerHTML = '<img id="tryres" alt="You in this outfit, a picture made by AI"><p><b>Made by AI.</b> It shows the idea. Real fit, length and fabric can differ.</p><div class="acts-row"><button type="button" class="btn" id="trycmp" aria-pressed="false">Show my photo</button><a class="btn" id="trysave" download="wearabouts-outfit-ai.jpg">Save</a><button type="button" class="btn" id="trymore">Again</button></div>';
        $('tryres').src = $('trysave').href = out; $('trycmp').onclick = (ev) => { const on = ev.target.getAttribute('aria-pressed') !== 'true'; ev.target.setAttribute('aria-pressed', on); ev.target.textContent = on ? 'Show the AI picture' : 'Show my photo'; $('tryres').src = on ? photo.url : out; $('tryres').alt = on ? 'Your photo' : 'You in this outfit, a picture made by AI'; };
        $('trymore').onclick = () => { $('tryout').innerHTML = ''; $('tryform').hidden = false; }; clearInterval(tick); say('');
      } catch (e) { clearInterval(tick); if (e.code !== 'cancelled') say((e.code === 'not_granted' ? 'The key was refused, or it may not make pictures: ' : '') + e.message); if (e.code === 'not_granted' && load()) { sessionStorage.removeItem(KEY); who(); } }
      ctl = null; if (d.isConnected) ready();
    };
    who();
  }
  document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('[data-tryon]'); if (!b) return; ev.preventDefault(); ev.stopImmediatePropagation(); open(); }, true);
  window.GoFigureTryOn = { open };
})();
