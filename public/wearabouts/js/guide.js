/* The guided tour. Opened once when the app is opened in a browser session, and again from the "?" button. */
(function () {
  'use strict';
  var KEY = 'wearabouts.guide', M = 12, GAP = 10, HOLE = 6;
  var help = null, root = null, card = null, dim = null, spot = null, countEl = null, titleEl = null, textEl = null, backBtn = null, nextBtn = null;
  var steps = [], at = 0, previous = null, onKey = null, marked = null;

  /* session storage can be off in some browser modes: then the tour simply opens every time */
  function seen() { try { return sessionStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
  function markSeen() { try { sessionStorage.setItem(KEY, '1'); } catch (e) {} }

  function txt(el) { return (el && el.textContent || '').replace(/\s+/g, ' ').trim(); }

  /* a control counts when it has a real box on the screen now */
  function onScreen(el) {
    if (!el || !el.isConnected || !el.getClientRects().length) return false;
    var r = el.getBoundingClientRect(), s = getComputedStyle(el);
    if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false;
    if (r.width < 2 || r.height < 2) return false;
    return r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  }
  function pickVisible(sel) {
    var all = document.querySelectorAll(sel);
    for (var i = 0; i < all.length; i++) if (onScreen(all[i])) return all[i];
    return null;
  }

  /* the tour, in the order of the screen: intro, header, tabs, figure, ask, actions, menu, end */
  function buildSteps() {
    var out = [];
    function add(sel, title, text) {
      var el = pickVisible(sel);
      if (el) out.push({ el: el, title: typeof title === 'function' ? title(el) : title, text: typeof text === 'function' ? text(el) : text });
    }

    out.push({ el: null, title: 'How to use this app',
      text: 'Tap or click to choose things. Drag the figure, or swipe on a phone, to turn it. Your data stays on this device, so use Backup and sync in the menu to save a copy. Add the app to your home screen to open it like other apps.' });

    /* header */
    add('#whobtn', function (el) { return txt(el) || 'Menu'; }, 'The menu: your profile, trips, diary, backup and settings.');
    add('#hubbtn', function (el) { return txt(el) || 'Create my profile'; }, 'Start here: add your photo, body and clothes so the outfits are yours.');
    add('#aibtn', 'Connect AI', 'Connect an AI like ChatGPT or Gemini, and ask it for outfit ideas.');
    add('#aboutbtn', 'About', 'Read what this app is and how it works.');

    /* the main tabs */
    var tabText = {
      '3': 'See outfits on the figure and try the next one.',
      '2': 'Your body sizes, and how clothes fit you.',
      '1': 'The colours that suit your skin, hair and eyes.',
      '0': 'Your skin colour, hair and eyes.'
    };
    Array.prototype.forEach.call(document.querySelectorAll('#acts button'), function (b) {
      if (!b.hasAttribute('hidden') && onScreen(b)) out.push({ el: b, title: txt(b) || 'Tab', text: tabText[b.dataset.act] || 'Open this part of the app.' });
    });

    /* the sub tabs of the open tab */
    var subText = {
      style: 'Outfits picked for you, for today or for a plan.',
      clothes: 'Your own clothes: add them, and mark what is in the wash.',
      shop: 'Find a missing piece to buy and try kinds on the figure.'
    };
    Array.prototype.forEach.call(document.querySelectorAll('[data-sub]'), function (b) {
      if (!onScreen(b)) return;
      out.push({ el: b, title: txt(b) || 'Part', text: subText[b.dataset.sub] || 'Open this part of the app.' });
    });

    /* the buttons over the figure */
    add('#figtool [data-labels]', 'Labels', 'Show the name of each piece on the figure.');
    add('#viewbtn', 'View', 'Opens the figure choices: women or men, the angle, your photo and your face.');
    if (pickVisible('#viewbtn')) { var ft = document.getElementById('figtool'); ft.classList.add('open'); }
    add('#figtool [data-sex="w"]', 'Women', 'Show the figure with a woman’s body shape.');
    add('#figtool [data-sex="m"]', 'Men', 'Show the figure with a man’s body shape.');
    add('#figtool [data-view="0"]', 'Front', 'Turn the figure to face you.');
    add('#figtool [data-view="1.5707963"]', 'Side', 'Turn the figure to the side.');
    add('#figtool [data-view="3.1415927"]', 'Back', 'Turn the figure around to see the back.');
    add('#figtool [data-spin]', '360°', 'Turn the figure all the way round, slowly.');
    add('#figtool [data-tryon]', 'My photo', 'Put this outfit on a photo of you.');
    add('#figtool [data-face]', 'My face', 'Give the figure your face and your body.');

    /* outfit pager, ask box and quick ideas */
    add('#pager', 'Outfits', 'See the outfit before or the next one. You can also swipe or drag the figure.');
    add('.askbar', 'Ask box', 'Type a place or an event, like “a walk in the park”, and press Ask.');
    add('.cta.asks', 'Quick ideas', 'Tap one of these to ask for an outfit right away.');

    /* on a phone the actions are in the closed panel */
    if (!pickVisible('[data-gfshare]')) add('#grip', 'Panel handle', 'The small line at the top of the panel. Tap it for more: Share, Plan days, Diary and your clothes.');

    /* actions under an outfit */
    add('[data-gfshare]', 'Share', 'Make a picture of this outfit to share with friends.');
    add('[data-gfplan]', 'Plan days', 'Plan outfits for a trip or a whole week, with a packing list.');
    add('[data-gfdiary]', 'Diary', 'Keep a note of what you wore, and what you did not wear.');

    /* the menu, one step, a line for each entry */
    add('#whobtn', 'Inside the menu', 'My profile: your body and colours.\nShopping list: things to buy.\nTrips and weeks: outfits and a packing list.\nDiary: what you wore.\nBackup and sync: save or move your data.\nAI: connect an AI.\nAbout: what this app is.');

    out.push({ el: null, title: 'All done', text: 'That is the end of the tour. Tap ? at the top of the page at any time to see it again.' });
    return out;
  }

  /* put the card where it fits fully on the screen and does not cover the target (padded by HOLE) */
  function place(target) {
    var vw = innerWidth, vh = innerHeight, cw = card.offsetWidth, ch = card.offsetHeight;
    card.style.maxHeight = '';
    if (!target) {
      dim.hidden = false; spot.hidden = true;
      card.style.left = Math.max(M, Math.round((vw - cw) / 2)) + 'px';
      card.style.top = Math.max(M, Math.round((vh - ch) / 2)) + 'px';
      return;
    }
    dim.hidden = true; spot.hidden = false;
    var r = target.getBoundingClientRect();
    var t = { l: r.left - HOLE, t: r.top - HOLE, r: r.right + HOLE, b: r.bottom + HOLE };
    var sx = Math.max(0, t.l), sy = Math.max(0, t.t), ex = Math.min(vw, t.r), ey = Math.min(vh, t.b);
    spot.style.left = Math.round(sx) + 'px'; spot.style.top = Math.round(sy) + 'px';
    spot.style.width = Math.max(1, Math.round(ex - sx)) + 'px'; spot.style.height = Math.max(1, Math.round(ey - sy)) + 'px';

    var clampX = function (x) { return Math.max(M, Math.min(vw - M - cw, x)); };
    var clampY = function (y) { return Math.max(M, Math.min(vh - M - ch, y)); };
    var fits = function (x, y) { return x >= M - 0.5 && y >= M - 0.5 && x + cw <= vw - M + 0.5 && y + ch <= vh - M + 0.5; };
    var clears = function (x, y) { return x + cw <= t.l + 0.5 || x >= t.r - 0.5 || y + ch <= t.t + 0.5 || y >= t.b - 0.5; };
    var midX = (t.l + t.r) / 2, midY = (t.t + t.b) / 2;
    var cands = [
      [clampX(midX - cw / 2), t.b + GAP],
      [clampX(midX - cw / 2), t.t - GAP - ch],
      [t.r + GAP, clampY(midY - ch / 2)],
      [t.l - GAP - cw, clampY(midY - ch / 2)],
      [t.l, t.b + GAP],
      [t.r - cw, t.t - GAP - ch],
      [t.l, t.t - GAP - ch],
      [t.r - cw, t.b + GAP]
    ];
    var pick = null;
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (fits(c[0], c[1]) && clears(c[0], c[1])) { pick = c; break; }
    }
    /* last resort: scan the free parts of the screen and take the spot nearest the control */
    if (!pick) {
      var best = Infinity;
      for (var y = M; y <= vh - M - ch; y += 8) {
        for (var x = M; x <= vw - M - cw; x += 8) {
          if (!clears(x, y)) continue;
          var d = Math.abs(x + cw / 2 - midX) + Math.abs(y + ch / 2 - midY);
          if (d < best) { best = d; pick = [x, y]; }
        }
      }
    }
    /* the target is very big: keep the card in the larger space above or below it and let it scroll */
    if (!pick) {
      var above = t.t - GAP - M, below = vh - M - (t.b + GAP);
      if (below >= above) { card.style.maxHeight = Math.max(120, Math.floor(below)) + 'px'; ch = Math.min(ch, Math.floor(below)); pick = [clampX(midX - cw / 2), t.b + GAP]; }
      else { card.style.maxHeight = Math.max(120, Math.floor(above)) + 'px'; ch = Math.min(ch, Math.floor(above)); pick = [clampX(midX - cw / 2), Math.max(M, t.t - GAP - ch)]; }
    }
    card.style.left = Math.round(pick[0]) + 'px';
    card.style.top = Math.round(pick[1]) + 'px';
  }

  function clearMark() { if (marked) { marked.removeAttribute('data-guide-now'); marked = null; } }

  function show() {
    var s = steps[at], target = null;
    if (s.el && onScreen(s.el)) target = s.el;
    var ft = document.getElementById('figtool'); if (ft) ft.classList.toggle('open', !!(target && ft.contains(target) && target.id !== 'viewbtn' && target.closest('.seg')));
    clearMark();
    if (target) { target.setAttribute('data-guide-now', ''); marked = target; card.setAttribute('data-guide-target', s.title); }
    else card.removeAttribute('data-guide-target');
    countEl.textContent = 'Step ' + (at + 1) + ' of ' + steps.length;
    titleEl.textContent = s.title;
    textEl.textContent = s.text;
    backBtn.disabled = at === 0;
    nextBtn.textContent = at === steps.length - 1 ? 'Done' : 'Next';
    backBtn.hidden = steps.length === 1; countEl.style.visibility = steps.length === 1 ? 'hidden' : '';
    place(target);
  }

  function next() { if (at >= steps.length - 1) return close(); at++; show(); card.focus({ preventScroll: true }); }
  function back() { if (at === 0) return; at--; show(); card.focus({ preventScroll: true }); }

  function onResize() { if (root && steps.length) show(); }

  function onKeyDown(ev) {
    if (!root) return;
    var k = ev.key;
    if (k === 'Escape') { ev.preventDefault(); ev.stopPropagation(); close(); return; }
    if (k === 'Tab') {
      var f = Array.prototype.filter.call(card.querySelectorAll('button'), function (b) { return !b.disabled; });
      if (!f.length) { ev.preventDefault(); card.focus(); return; }
      var first = f[0], last = f[f.length - 1], a = document.activeElement;
      if (ev.shiftKey && (a === first || a === card || !card.contains(a))) { ev.preventDefault(); last.focus(); }
      else if (!ev.shiftKey && (a === last || !card.contains(a))) { ev.preventDefault(); first.focus(); }
      return;
    }
    if (k === 'ArrowRight' && ev.target && card.contains(ev.target)) { ev.preventDefault(); next(); }
    else if (k === 'ArrowLeft' && ev.target && card.contains(ev.target)) { ev.preventDefault(); back(); }
  }

  function close() {
    if (!root) return;
    clearMark();
    document.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('resize', onResize);
    var ft = document.getElementById('figtool'); if (ft) ft.classList.remove('open');
    root.remove(); root = card = dim = spot = null; steps = []; at = 0;
    var p = previous; previous = null;
    if (p && p.isConnected && p !== document.body && p !== document.documentElement && typeof p.focus === 'function') { try { p.focus({ preventScroll: true }); } catch (e) {} }
    else if (help && help.isConnected && p === help) { try { help.focus({ preventScroll: true }); } catch (e) {} }
  }

  /* the other parts of the app: a card with a line for each control, the first time a part is opened */
  var PARTS = {
    clothes: ['My clothes', 'Describe one: type a piece, like “blue jeans”.\nAdd photos: add clothes from pictures.\nSearch and filters: find a piece.\nPress a piece: it goes on the figure.\nChange, Delete and Put in the wash act on that piece.\nAll clean: everything is out of the wash.'],
    shop: ['Shop for me', 'Type what you need, or tap a kind of thing.\nSearch for me: looks for it in shops.\nThe card on the figure shows price and shop. Save or skip it.'],
    fit: ['Fit', 'Measurements: use − and +, drag a ruler, or tap a number to type.\ncm or in: choose the unit.\nFrom my height and weight: a quick estimate.\nFrom a photo: measure from one picture.\nFit advice: what suits your shape.'],
    colour: ['Colour', 'Skin colour: tap the one closest to yours.\nHair, eyes and skin diary: the fuller colour page.\nColour near the face: tap a colour to try it on the figure.\nCompare: put two colours side by side.\nShop for this colour: find clothes in it.'],
    skin: ['Skin, hair and eyes', 'From a photo or Pick a colour: set your skin colour.\nHair, Eyes, Lips: choose each.\nColours to wear: what suits you.\nSkin diary: note changes over time.']
  };
  function partNow() {
    var b = document.querySelector('#acts button[aria-pressed="true"], #acts button[aria-current="true"], #acts button[aria-selected="true"], #acts button.on'), act = b && b.dataset.act, s = pickVisible('[data-sub][aria-pressed="true"], [data-sub][aria-selected="true"], [data-sub][aria-current="true"]');
    if (act === '2') return 'fit'; if (act === '1') return 'colour'; if (act === '0') return 'skin';
    return s && PARTS[s.dataset.sub] ? s.dataset.sub : '';
  }
  function partCard() {
    if (root || location.search) return;
    var k = partNow(); if (!k) return;
    try { if (sessionStorage.getItem(KEY + '.' + k)) return; sessionStorage.setItem(KEY + '.' + k, '1'); } catch (e) { return; }
    open([{ el: null, title: PARTS[k][0], text: PARTS[k][1] }]);
  }
  document.addEventListener('click', function (ev) { if (ev.target.closest && ev.target.closest('#acts button, [data-sub], [data-skinmore]') && !ev.target.closest('#guide')) setTimeout(partCard, 900); });

  function open(only) {
    if (root) return;
    previous = document.activeElement;
    steps = only || buildSteps(); at = 0;
    root = document.createElement('div'); root.id = 'guide';
    root.innerHTML =
      '<div class="guide-block"></div>' +
      '<div class="guide-dim"></div>' +
      '<div class="guide-spot" hidden></div>' +
      '<div class="guide-card" role="dialog" aria-modal="true" tabindex="-1" aria-labelledby="guide-title" aria-describedby="guide-text">' +
        '<div class="guide-top"><span class="guide-count" id="guide-count"></span><button type="button" class="guide-skip" id="guide-skip">Skip</button></div>' +
        '<h2 class="guide-title" id="guide-title"></h2>' +
        '<p class="guide-text" id="guide-text" aria-live="polite"></p>' +
        '<div class="guide-foot"><button type="button" class="guide-btn" id="guide-back">Back</button><button type="button" class="guide-btn guide-next" id="guide-next">Next</button></div>' +
      '</div>';
    document.body.appendChild(root);
    card = root.querySelector('.guide-card'); dim = root.querySelector('.guide-dim'); spot = root.querySelector('.guide-spot');
    countEl = root.querySelector('#guide-count'); titleEl = root.querySelector('#guide-title'); textEl = root.querySelector('#guide-text');
    backBtn = root.querySelector('#guide-back'); nextBtn = root.querySelector('#guide-next');
    root.querySelector('#guide-skip').addEventListener('click', close);
    backBtn.addEventListener('click', back);
    nextBtn.addEventListener('click', next);
    document.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);
    if (!only) markSeen();
    show();
    card.focus({ preventScroll: true });
  }

  /* the small "?" button in the header, right after the name of the app */
  function addHelp() {
    var top = document.getElementById('top'); if (!top || document.getElementById('guidehelp')) return;
    help = document.createElement('button');
    help.type = 'button'; help.id = 'guidehelp'; help.className = 'guide-help';
    help.textContent = '?'; help.title = 'Show the guided tour'; help.setAttribute('aria-label', 'Show the guided tour');
    help.addEventListener('click', function () { open(); });
    var wm = top.querySelector('.wordmark');
    if (wm && wm.nextSibling) top.insertBefore(help, wm.nextSibling); else top.appendChild(help);
  }

  /* the view buttons come only when the 3D figure is up: wait for them, but not for ever */
  function whenFigure(n, run) { var v = document.getElementById('figview'); if ((v && !v.hidden) || document.body.classList.contains('no-gl') || n > 60) run(); else setTimeout(function () { whenFigure(n + 1, run); }, 200); }

  function boot() {
    addHelp();
    /* the page is still opening its closet: wait until it is ready, then a moment more so it stops moving */
    if (!document.body || document.body.classList.contains('booting')) { setTimeout(boot, 150); return; }
    /* a test opens the page with parameters of its own: no tour then */
    if (location.search || seen()) return;
    whenFigure(0, function () { setTimeout(function () { if (!root && !seen()) open(); }, 500); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.GFGuide = { open: open, close: close };
})();
