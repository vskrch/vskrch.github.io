/* The figure that looks like the person: their face on the head of the 3D figure, and their body from a photo (that part is in js/app.js, openBody).
   Everything happens on this device. The face stays in this browser: it is in no backup file, in no sync, and is sent to no AI. window.GoFigureFace */
(function () {
  'use strict';
  const W = 512, H = 704, SPAN = H / 1.1; // the texture: 0.8 heads wide, from the top of the head to a little under the chin
  let face = null; // { url, img, mean, hair, tag }
  const set = (f) => { face = f; const A = window.GoFigureApp; if (A) A.applyStage(); };
  async function show(rec) { if (!rec || !/^data:image\/(png|webp);base64,/.test(rec.url)) return set(null); const img = new Image(); img.src = rec.url; await img.decode(); set({ url: rec.url, img, mean: rec.mean, hair: rec.hair, tag: rec.tag }); }

  /* the middle value of each colour in a patch, so that a mole or a highlight does not count */
  function read(g, x, y, r) { const d = g.getImageData(Math.round(x - r), Math.round(y - r), 2 * r, 2 * r).data, c = [[], [], []]; for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) c[j].push(d[i + j]); return c.map((v) => v.sort((a, b) => a - b)[v.length >> 1]); }
  const hex = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

  function open() {
    const A = window.GoFigureApp, S = A.S, me = A.state.me;
    const d = window.GFBox('facebox', 'A figure like you', (A.has3d() ? '' : '<p><b>This device could not draw the 3D figure, so a face cannot be shown on it.</b> The body measurements still work.</p>') +
      '<h3>Your face</h3><div id="facenow"></div><div class="acts-row"><label class="btn' + (face ? '' : ' solid') + '" for="facefile" tabindex="0">' + (face ? 'Another photo' : 'Choose a photo of your face') + '</label><input class="sr" type="file" id="facefile" accept="image/*">' + (face ? '<button type="button" class="btn" id="faceoff">Remove my face</button>' : '') + '</div><div id="faceedit" hidden><p>Drag the photo until your face fills the shape: the top of your head at the top, your chin at the bottom, your eyes on the line.</p><canvas id="facecv" width="' + W + '" height="' + H + '" tabindex="0" role="img" aria-label="Your photo behind a face shape. Arrow keys move it, plus and minus change its size"></canvas><label class="lab" for="facesize">Size</label><input type="range" id="facesize" min="0" max="100" value="30"><label class="lab" for="faceturn">Tilt</label><input type="range" id="faceturn" min="-25" max="25" step="0.5" value="0"><label class="ck"><input type="checkbox" id="facehair" checked> <span>Paint my hair colour on the head</span></label><label class="ck"><input type="checkbox" id="facecol"' + (me.skin ? '' : ' checked') + '> <span>Take my skin and hair colour from this photo' + (me.skin ? ' (your saved skin colour is replaced)' : '') + '</span></label><label class="ck"><input type="checkbox" id="faceme"> <span>This is a photo of me, and I am 18 or older.</span></label><div class="acts-row"><button type="button" class="btn solid" id="facego" disabled>Put it on the figure</button></div></div>' +
      '<p class="m">Best: straight at the camera, in even daylight, hair away from the face. The photo stays on this device. Only the cut-out face is kept, in this browser.</p>' +
      '<h3>Your body</h3><p>' + (me.m ? 'The figure has your measurements: ' + me.m.height + ' cm tall, chest ' + me.m.bust + ', waist ' + me.m.waist + ', hips ' + me.m.hip + '. A new photo can correct them.' : 'From one photo of your whole body and your height, the page works out your measurements and shapes the figure.') + '</p><div class="acts-row"><label class="btn' + (me.m ? '' : ' solid') + '" for="facebody" tabindex="0">Choose a photo of your whole body</label><input class="sr" type="file" id="facebody" accept="image/*"></div><p class="say" role="status"></p>');
    const $ = (i) => d.querySelector('#' + i), say = (t) => { d.querySelector('.say').textContent = t || ''; };
    if (face) { const im = document.createElement('img'); im.alt = 'The face on your figure now'; im.src = face.url; im.className = 'facethumb'; $('facenow').append(im); $('faceoff').onclick = () => { forget(); d.close(); A.slip('Your face is removed.'); }; }
    $('facebody').onchange = (ev) => { const f = ev.target.files[0]; if (!f) return; d.close(); A.bodyPhoto(f); };
    let pic = null, x = 0, y = 0; const cv = $('facecv'), g = cv.getContext('2d', { willReadFrequently: true });
    const scale = () => pic.fit * Math.pow(6, $('facesize').value / 100), oval = (c, grow) => { c.beginPath(); c.ellipse(W / 2, SPAN / 2, SPAN * 0.35 * (grow || 1), SPAN / 2 * (grow || 1), 0, 0, 7); };
    const put = (c) => { c.save(); c.translate(W / 2 + x, SPAN / 2 + y); c.rotate($('faceturn').value * Math.PI / 180); const k = scale(); c.drawImage(pic.c, -pic.c.width / 2 * k, -pic.c.height / 2 * k, pic.c.width * k, pic.c.height * k); c.restore(); };
    const draw = () => {
      if (!pic) return; g.fillStyle = '#ddd'; g.fillRect(0, 0, W, H); put(g); g.save(); g.fillStyle = 'rgba(255,255,255,.62)'; g.beginPath(); g.rect(0, 0, W, H); g.ellipse(W / 2, SPAN / 2, SPAN * 0.35, SPAN / 2, 0, 0, 7); g.fill('evenodd');
      g.strokeStyle = '#000'; g.lineWidth = 3; oval(g); g.stroke(); g.setLineDash([10, 8]); g.beginPath(); for (const v of [0.5, 0.79]) { g.moveTo(W * 0.2, SPAN * v); g.lineTo(W * 0.8, SPAN * v); } g.stroke(); g.setLineDash([]); g.fillStyle = '#000'; g.font = '600 20px sans-serif'; g.fillText('Eyes', W * 0.82, SPAN * 0.5 + 6); g.fillText('Mouth', W * 0.82, SPAN * 0.79 + 6); g.restore();
    };
    $('facesize').oninput = $('faceturn').oninput = draw; $('faceme').onchange = () => { $('facego').disabled = !pic || !$('faceme').checked; };
    let grab = null; cv.onpointerdown = (ev) => { grab = [ev.clientX, ev.clientY, x, y]; cv.setPointerCapture(ev.pointerId); }; cv.onpointermove = (ev) => { if (!grab) return; const k = W / cv.getBoundingClientRect().width; x = grab[2] + (ev.clientX - grab[0]) * k; y = grab[3] + (ev.clientY - grab[1]) * k; draw(); }; cv.onpointerup = cv.onpointercancel = () => { grab = null; };
    cv.onkeydown = (ev) => { const m = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[ev.key]; if (m) { x += m[0]; y += m[1]; } else if (ev.key === '+' || ev.key === '=' || ev.key === '-') $('facesize').value = +$('facesize').value + (ev.key === '-' ? -2 : 2); else return; ev.preventDefault(); draw(); };
    cv.onwheel = (ev) => { ev.preventDefault(); $('facesize').value = +$('facesize').value - Math.sign(ev.deltaY) * 2; draw(); };
    $('facefile').onchange = async (ev) => {
      const f = ev.target.files[0]; ev.target.value = ''; if (!f) return; let b; try { b = await createImageBitmap(f); } catch (e) { return say('This photo could not be opened. Export it as JPEG.'); }
      const k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close(); pic = { c, fit: Math.max(W / c.width, SPAN / c.height) * 0.7 }; x = y = 0; $('facesize').value = 20;
      /* some browsers can find a face by themselves */
      try { if (window.FaceDetector) { const r = (await new window.FaceDetector({ maxDetectedFaces: 1 }).detect(c))[0]; if (r) { const q = r.boundingBox, want = SPAN * 0.80 / q.height; $('facesize').value = Math.max(0, Math.min(100, Math.log(want / pic.fit) / Math.log(6) * 100)); const s = scale(); x = (c.width / 2 - q.x - q.width / 2) * s; y = (c.height / 2 - q.y - q.height / 2) * s + SPAN * 0.09; } } } catch (e) { /* by hand, then */ }
      $('faceedit').hidden = false; $('faceme').checked = false; $('facego').disabled = true; say(''); draw(); $('faceedit').scrollIntoView({ block: 'nearest' });
    };
    $('facego').onclick = async () => {
      const c = document.createElement('canvas'); c.width = W; c.height = H; const q = c.getContext('2d', { willReadFrequently: true }); put(q);
      const l = read(q, W / 2 - SPAN * 0.17, SPAN * 0.64, 16), r = read(q, W / 2 + SPAN * 0.17, SPAN * 0.64, 16), mean = l.map((v, i) => (v + r[i]) / 2), hair = read(q, W / 2, SPAN * 0.05, 9);
      if (Math.max(...mean) < 25) return say('The photo is too dark here.');
      /* skin of every depth is redder than it is green, and greener than it is blue; two cheeks are nearly the same colour */
      const skinny = (v) => v[0] - v[2] > 6 && v[0] >= v[1] && v[1] > v[2] * 0.86; if (!skinny(l) || !skinny(r) || S.dE(S.hexLab(hex(l)), S.hexLab(hex(r))) > 30) return say('Your cheeks are not where the page expects them. Make the face larger, or move it, until it fills the shape. Even light helps too.');
      /* one side of a face is often brighter: each side is brought to the mean, softly across the nose */
      const im = q.getImageData(0, 0, W, H), D = im.data; for (let i = 0; i < W; i++) { const t = Math.max(0, Math.min(1, (i - W / 2) / (SPAN * 0.34) + 0.5)), m = [0, 1, 2].map((j) => Math.max(0.6, Math.min(1.7, mean[j] / Math.max(1, l[j] * (1 - t) + r[j] * t)))); for (let j = 0; j < H; j++) { const o = (j * W + i) * 4; D[o] *= m[0]; D[o + 1] *= m[1]; D[o + 2] *= m[2]; } } q.putImageData(im, 0, 0);
      /* a soft edge that runs out into the painted skin and hair */
      const a = document.createElement('canvas'); a.width = W; a.height = H; const e = a.getContext('2d'); e.translate(W / 2, SPAN * 0.54); e.scale(0.285 * SPAN, 0.47 * SPAN); const gr = e.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, '#000'); gr.addColorStop(0.74, '#000'); gr.addColorStop(1, 'rgba(0,0,0,0)'); e.fillStyle = gr; e.fillRect(-2, -2, 4, 4);
      q.globalCompositeOperation = 'destination-in'; q.drawImage(a, 0, 0);
      const tone = $('facecol').checked, rec = { url: c.toDataURL('image/png'), mean: hex(mean), hair: $('facehair').checked ? (tone || !me.tone || !me.tone.hair ? hex(hair) : me.tone.hair) : '', tag: 'f' + Date.now().toString(36) };
      await window.GFStore.set('face', rec); d.close(); A.setWho('me'); if (tone) A.readSkin(hex(mean), { hair: hex(hair) }); await show(rec);
      A.slip(A.has3d() ? 'The figure has your face. Turn it with 360°.' : 'Your face is saved. It shows where the 3D figure can be drawn.');
    };
  }
  function forget() { window.GFStore.del('face'); set(null); }
  window.GoFigureFace = { now: () => face, open, forget: () => { window.GFStore.del('face'); face = null; } };
  window.addEventListener('gf-ready', () => { window.GFStore.get('face').then((r) => { if (r) return show(r); }).catch(() => {}); });
  document.addEventListener('click', (ev) => { const b = ev.target.closest && ev.target.closest('[data-face]'); if (!b) return; ev.preventDefault(); ev.stopImmediatePropagation(); open(); }, true);
})();
