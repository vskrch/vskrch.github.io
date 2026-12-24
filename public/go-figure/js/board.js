/* PART 7 of 9: board. Reads a photo of a garment: cuts it out, reads its colours and its kind. Flat drawings of clothes. */
/* Board: clothes laid flat.
   1. flat(piece): a flat drawing of a garment (what the trade calls a "flat" or technical sketch), made from the same facts the figure uses:
      type, cut, length, neck, sleeve, cloth, pattern, colour. All sizes are in centimetres, so pieces keep their true size next to each other.
   2. cutout(picture): cuts a garment out of a photo or screenshot. It learns the background from the border of the picture, grows the background
      inward from the border (region growing), and keeps what is left. It says how sure it is; when it is not sure the whole photo is used as a card.
   3. board(items): lays the pieces of one outfit out like clothes on a bed (a "flat lay"): coat left, top over trousers, shoes and bag beside them. */
(function () {
  'use strict';
  const S = window.SL;
  let uid = 0;
  const r1 = v => Math.round(v * 10) / 10;
  const P = pts => pts.map((p, i) => (i ? 'L' : 'M') + r1(p[0]) + ' ' + r1(p[1])).join(' ');
  const mirror = pts => pts.slice().reverse().map(p => [-p[0], p[1]]);
  const mix = (a, b, t) => S.mixHex(a, b, t);
  const lum = hex => S.hexLab(hex)[0];
  /* the line colour: darker than the cloth, or lighter when the cloth is very dark */
  const inkOf = hex => lum(hex) > 30 ? mix(hex, '#101012', 0.62) : mix(hex, '#ffffff', 0.42);
  const softOf = hex => lum(hex) > 30 ? mix(hex, '#101012', 0.22) : mix(hex, '#ffffff', 0.16);

  /* ---- cloth: a pattern fill ---- */
  function fillOf(p, defs) {
    const c1 = p.colours[0].hex, c2 = p.colours[1] && p.colours[1].hex, pat = p.pattern;
    if (!pat || !c2) return c1; const id = 'sbp' + (++uid); let w = 4, h = 4, body = '';
    if (pat === 'stripe') { w = 4; h = 3.4; body = '<rect width="4" height="3.4" fill="' + c1 + '"/><rect y="2.1" width="4" height="1.3" fill="' + c2 + '"/>'; }
    else if (pat === 'pin') { w = 1.7; h = 4; body = '<rect width="1.7" height="4" fill="' + c1 + '"/><rect x="0.75" width="0.2" height="4" fill="' + c2 + '" opacity="0.8"/>'; }
    else if (pat === 'check') { w = 7; h = 7; body = '<rect width="7" height="7" fill="' + c1 + '"/><rect x="0" width="2.6" height="7" fill="' + c2 + '" opacity="0.5"/><rect y="0" width="7" height="2.6" fill="' + c2 + '" opacity="0.5"/><rect x="4.6" width="0.3" height="7" fill="' + c2 + '" opacity="0.7"/><rect y="4.6" width="7" height="0.3" fill="' + c2 + '" opacity="0.7"/>'; }
    else if (pat === 'herringbone') { w = 2.4; h = 1.2; body = '<rect width="2.4" height="1.2" fill="' + c1 + '"/><path d="M0 1.2L1.2 0M1.2 0L2.4 1.2" stroke="' + c2 + '" stroke-width="0.34" fill="none" opacity="0.85"/>'; }
    else if (pat === 'houndstooth') { w = 2; h = 2; body = '<rect width="2" height="2" fill="' + c2 + '"/><path d="M0 0H1V1H0ZM1 1L2 0V1ZM1 1V2L0 2ZM1 0L1.5 0L1 0.5ZM1 1H2L1.5 1.5L1 1.5Z" fill="' + c1 + '"/>'; }
    else if (pat === 'glen') { w = 6; h = 6; body = '<rect width="6" height="6" fill="' + mix(c1, c2, 0.38) + '"/>' + [0, 0.6, 1.2, 1.8].map(x => '<rect x="' + x + '" width="0.3" height="6" fill="' + c1 + '"/><rect y="' + x + '" width="6" height="0.3" fill="' + c1 + '"/>').join('') + '<rect x="3" width="3" height="3" fill="' + c2 + '" opacity="0.25"/><rect y="3" width="3" height="3" fill="' + c2 + '" opacity="0.25"/>'; }
    else if (pat === 'pane') { w = 9; h = 9; body = '<rect width="9" height="9" fill="' + c1 + '"/><rect x="4.4" width="0.28" height="9" fill="' + c2 + '"/><rect y="4.4" width="9" height="0.28" fill="' + c2 + '"/>'; }
    else if (pat === 'dot') { w = 5; h = 5; body = '<rect width="5" height="5" fill="' + c1 + '"/><circle cx="1.25" cy="1.25" r="0.62" fill="' + c2 + '"/><circle cx="3.75" cy="3.75" r="0.62" fill="' + c2 + '"/>'; }
    else return c1;
    defs.push('<pattern id="' + id + '" width="' + w + '" height="' + h + '" patternUnits="userSpaceOnUse">' + body + '</pattern>'); return 'url(#' + id + ')';
  }
  const KNIT = /merino|cashmere|knit|jersey|wool jersey/i, DENIM = /denim/i, SHINE = /silk|leather|velvet|nylon/i;

  /* ---- shapes. x is across (0 = centre), y is down from the highest point, in cm ---- */
  const TOP_LEN = { cropped: 43, waist: 53, hip: 63, thigh: 78 }, LAYER_LEN = { waist: 50, hip: 68, thigh: 84, knee: 102, calf: 120 };
  const SLEEVE = { none: 0, cap: 7, short: 19, elbow: 31, threeq: 46, long: 61 };
  const LEG = { short: 40, knee: 54, cropped: 80, ankle: 93, full: 101, floor: 108 }, SKIRT = { short: 43, knee: 60, calf: 79, ankle: 95 }, DRESS = { short: 86, knee: 101, calf: 119, ankle: 136 };
  /* the upper body of a top, a dress or a jacket: returns the pieces of a drawing */
  function bodice(o) {
    /* o: sw shoulder width, bw chest width, hw hem width, len, nw neck width, nd neck depth, slope, arm (armhole depth), sleeve length, cuff width, strap */
    const out = [], s = o;
    const N = [s.nw / 2, 0], Sh = [s.sw / 2, s.slope], A = [s.bw / 2, s.arm], W = [s.ww != null ? s.ww / 2 : s.bw / 2 - 1.2, Math.min(s.len, 42)], H = [s.hw / 2, s.len];
    const th = (s.sleeveAngle != null ? s.sleeveAngle : 24) * Math.PI / 180, dir = [Math.sin(th), Math.cos(th)], perp = [-Math.cos(th), Math.sin(th)];
    let sleeve = null;
    if (s.sleeve > 0) { const top = 20, cw = s.cuff, L = s.sleeve, Co = [Sh[0] + dir[0] * L, Sh[1] + dir[1] * L], Ci = [Co[0] + perp[0] * cw, Co[1] + perp[1] * cw]; sleeve = { Co, Ci, dir, perp, cw, top }; }
    return { N, Sh, A, W, H, sleeve };
  }
  /* neck line of the front, as a path piece from the right neck point to the left neck point */
  function neckPath(kind, nw, nd) {
    const x = nw / 2;
    if (kind === 'v') return 'L0 ' + r1(nd) + ' L' + r1(-x) + ' 0';
    if (kind === 'square') { const e = x > 0 ? 0.6 : -0.6; return 'L' + r1(x - e) + ' ' + r1(nd) + ' L' + r1(-x + e) + ' ' + r1(nd) + ' L' + r1(-x) + ' 0'; }
    return 'C' + r1(x * 0.92) + ' ' + r1(nd * 0.9) + ' ' + r1(x * 0.55) + ' ' + r1(nd) + ' 0 ' + r1(nd) + ' C' + r1(-x * 0.55) + ' ' + r1(nd) + ' ' + r1(-x * 0.92) + ' ' + r1(nd * 0.9) + ' ' + r1(-x) + ' 0';
  }
  function garment(p) {
    const defs = [], c1 = p.colours[0].hex, fill = fillOf(p, defs), ink = inkOf(c1), soft = softOf(c1), cloth = String(p.cloth || ''), knit = p.cut === 'knit' || KNIT.test(cloth), denim = DENIM.test(cloth);
    const thread = denim ? '#c9a063' : ink, line = (d, w, dash, col, op) => '<path d="' + d + '" fill="none" stroke="' + (col || ink) + '" stroke-width="' + (w || 0.45) + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + (op ? ' opacity="' + op + '"' : '') + ' stroke-linecap="round" stroke-linejoin="round"/>';
    const gid = 'sbg' + (++uid), sh = SHINE.test(cloth) ? 0.2 : 0.09, dark = lum(c1) < 14;
    defs.push('<linearGradient id="' + gid + '" gradientUnits="userSpaceOnUse" x1="-30" x2="30" y1="0" y2="14"><stop offset="0" stop-color="#fff" stop-opacity="' + (dark ? sh * 0.9 : sh * 1.5) + '"/><stop offset="0.5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="' + (dark ? 0 : sh * 1.7) + '"/></linearGradient>');
    const shape = (d, f) => '<path d="' + d + '" fill="' + (f || fill) + '" stroke="' + ink + '" stroke-width="0.55" stroke-linejoin="round"/><path d="' + d + '" fill="url(#' + gid + ')"/>';
    let g = '', w = 60, h = 60, y0 = 0;
    const k = p.kind;
    if (k === 'top' || k === 'dress' || k === 'layer') {
      const layer = k === 'layer', dress = k === 'dress', strap = p.neck === 'strap', big = p.vol === 'big', puff = p.vol === 'puff', ribN = /nylon/i.test(cloth) && !puff;
      const len = layer ? LAYER_LEN[p.hem] || 68 : dress ? DRESS[p.hem] || 101 : TOP_LEN[p.hem] || 63, sl = SLEEVE[p.sleeve] != null ? SLEEVE[p.sleeve] : 61;
      const sw = (layer ? 45 : knit ? 43 : 41) + (big ? 5 : puff ? 3 : 0), bw = (layer ? 54 : knit ? 52 : p.cut === 'shirt' ? 51 : 48) + (big ? 6 : puff ? 5 : 0);
      const nwBy = { crew: 17, scoop: 20, v: 17, high: 15, boat: 27, square: 19, strap: 22, hood: 18 }, ndBy = { crew: 6.5, scoop: 10.5, v: 15, high: 3.2, boat: 3.2, square: 9.5, strap: 0, hood: 8.5 };
      const shirt = p.cut === 'shirt', nw = layer ? 17 : shirt ? 15 : nwBy[p.neck] || 17, nd = layer ? 4 : shirt ? 5.5 : ndBy[p.neck] != null ? ndBy[p.neck] : 6.5;
      let hw = bw - (layer ? 0 : 2), ww = bw - 3;
      if (dress) { hw = p.cut === 'full' ? 118 : p.cut === 'column' ? 44 : p.cut === 'slip' ? 62 : p.cut === 'shirt' ? 60 : p.cut === 'knit' ? 46 : 54; ww = p.cut === 'full' ? 37 : p.cut === 'column' || p.cut === 'knit' ? 42 : 41; }
      else if (layer) { hw = p.cut === 'trench' ? bw + 10 : p.hem === 'knee' || p.hem === 'calf' ? bw + 6 : bw; ww = p.cut === 'tailored' ? bw - 5 : p.cut === 'trench' ? bw - 6 : bw - 1; }
      else if (p.hem === 'cropped') { hw = bw - 1; ww = bw - 1; }
      const B = bodice({ sw, bw, hw, ww, len, nw, nd, slope: strap ? 0 : layer ? 4.2 : 3.8, arm: layer ? 25 : 22.5, sleeve: strap ? 0 : sl, cuff: sl > 40 ? (layer ? 13.5 : knit ? 10 : 11) : sl > 25 ? 14 : 17, sleeveAngle: layer ? 20 : 23 });
      const T = strap ? 13 : 0;       /* a top with straps starts lower: the straps go up from it */
      /* body outline, right side then left side */
      let d;
      if (strap) { const tx = bw / 2 - 2.5; d = 'M' + r1(tx) + ' ' + (T + 3) + ' L' + r1(B.W[0]) + ' ' + B.W[1] + ' L' + r1(B.H[0]) + ' ' + len + ' L' + r1(-B.H[0]) + ' ' + len + ' L' + r1(-B.W[0]) + ' ' + B.W[1] + ' L' + r1(-tx) + ' ' + (T + 3) + ' L' + r1(-nw / 2 + 1) + ' ' + T + ' Q0 ' + (T + 9) + ' ' + r1(nw / 2 - 1) + ' ' + T + ' Z'; }
      else {
        d = 'M' + r1(B.N[0]) + ' 0 ' + neckPath(layer ? 'v' : shirt ? 'v' : p.neck === 'high' ? 'crew' : p.neck === 'hood' ? 'v' : p.neck, nw, layer ? Math.min(len - 8, p.cut === 'tailored' ? 30 : p.cut === 'knit' ? 26 : 9) : nd) + ' L' + r1(-B.Sh[0]) + ' ' + r1(B.Sh[1]) + ' L' + r1(-B.A[0]) + ' ' + r1(B.A[1]) + (len > 44 ? ' L' + r1(-B.W[0]) + ' ' + r1(B.W[1]) : '') + ' L' + r1(-B.H[0]) + ' ' + len + (dress && p.cut === 'full' ? ' Q0 ' + (len + 6) + ' ' : ' L') + r1(B.H[0]) + ' ' + len + (len > 44 ? ' L' + r1(B.W[0]) + ' ' + r1(B.W[1]) : '') + ' L' + r1(B.A[0]) + ' ' + r1(B.A[1]) + ' L' + r1(B.Sh[0]) + ' ' + r1(B.Sh[1]) + ' Z'; }
      /* sleeves go under the body */
      if (B.sleeve) { const s = B.sleeve, a = [B.A[0], B.A[1] + 1.5]; [1, -1].forEach(m => { g += shape('M' + r1(m * B.Sh[0]) + ' ' + r1(B.Sh[1]) + ' L' + r1(m * s.Co[0]) + ' ' + r1(s.Co[1]) + ' L' + r1(m * s.Ci[0]) + ' ' + r1(s.Ci[1]) + ' L' + r1(m * a[0]) + ' ' + r1(a[1]) + ' Z');
        const cb = knit || ribN ? 5 : puff ? 3.4 : shirt ? 4.5 : layer ? 0 : 0; if (cb && sl > 40) { const q = [s.Co[0] - s.dir[0] * cb, s.Co[1] - s.dir[1] * cb], q2 = [s.Ci[0] - s.dir[0] * cb, s.Ci[1] - s.dir[1] * cb]; g += line('M' + r1(m * q[0]) + ' ' + r1(q[1]) + ' L' + r1(m * q2[0]) + ' ' + r1(q2[1]), 0.35);
          if (knit || ribN) for (let i = 1; i < 6; i++) { const t = i / 6, a1 = [q[0] + (q2[0] - q[0]) * t, q[1] + (q2[1] - q[1]) * t]; g += line('M' + r1(m * a1[0]) + ' ' + r1(a1[1]) + ' l' + r1(m * s.dir[0] * cb) + ' ' + r1(s.dir[1] * cb), 0.22, '', ink, 0.6); } }
        if (puff) for (let i = 1; i < 8; i++) { const t = i / 8, o = [B.Sh[0] + (s.Co[0] - B.Sh[0]) * t, B.Sh[1] + (s.Co[1] - B.Sh[1]) * t], n = [a[0] + (s.Ci[0] - a[0]) * t, a[1] + (s.Ci[1] - a[1]) * t]; if (t * sl < 9) continue;   /* r169: the seams across a padded sleeve */
          g += line('M' + r1(m * o[0]) + ' ' + r1(o[1]) + ' Q' + r1(m * ((o[0] + n[0]) / 2 + s.dir[0] * 1.1)) + ' ' + r1((o[1] + n[1]) / 2 + s.dir[1] * 1.1) + ' ' + r1(m * n[0]) + ' ' + r1(n[1]), 0.3, '', soft); }
        if (layer && p.cut === 'tailored' && sl > 40) for (let i = 0; i < 3; i++) { const bx = s.Co[0] - s.dir[0] * (3 + i * 2.2) + s.perp[0] * 1.6, by = s.Co[1] - s.dir[1] * (3 + i * 2.2) + s.perp[1] * 1.6; g += '<circle cx="' + r1(m * bx) + '" cy="' + r1(by) + '" r="0.6" fill="' + ink + '"/>'; } }); }
      /* the inside of the back shows in the neck opening */
      if (!strap) { const bx = nw / 2, bd = layer ? 1.2 : 1.6; g += '<path d="M' + r1(bx) + ' 0 Q0 ' + r1(bd * 2) + ' ' + r1(-bx) + ' 0 ' + (layer ? 'L0 ' + r1(Math.min(len - 8, p.cut === 'tailored' ? 30 : p.cut === 'knit' ? 26 : 9)) + ' Z' : neckPath(p.neck === 'high' ? 'crew' : shirt || p.neck === 'hood' ? 'v' : p.neck, -nw, nd) + ' Z') + '" fill="' + mix(c1, '#101012', 0.34) + '" stroke="' + ink + '" stroke-width="0.4"/>'; }
      g += shape(d);
      if (strap) { [1, -1].forEach(m => { g += line('M' + r1(m * (nw / 2 - 1)) + ' ' + T + ' L' + r1(m * (nw / 2 - 2.2)) + ' 0', 0.9, '', c1) + line('M' + r1(m * (nw / 2 - 1)) + ' ' + T + ' L' + r1(m * (nw / 2 - 2.2)) + ' 0', 0.28); }); }
      /* waist seam, darts and folds */
      if (dress && (p.cut === 'full' || p.cut === 'shirt')) g += line('M' + r1(-B.W[0]) + ' ' + B.W[1] + ' Q0 ' + (B.W[1] + 1.4) + ' ' + r1(B.W[0]) + ' ' + B.W[1], 0.4);
      if (dress && p.cut === 'full') for (let i = -3; i <= 3; i++) if (i) g += line('M' + r1(i * B.W[0] / 4) + ' ' + (B.W[1] + 1.5) + ' L' + r1(i * B.H[0] / 3.6) + ' ' + (len - 2), 0.3, '', soft);
      if (dress && (p.cut === 'slip' || p.cut === 'column' || p.cut === '')) [-1, 1].forEach(m => { g += line('M' + r1(m * 8) + ' ' + (len - 30) + ' Q' + r1(m * 10) + ' ' + (len - 14) + ' ' + r1(m * 9) + ' ' + (len - 1.5), 0.3, '', soft); });
      /* neck finish */
      if (!layer && !strap && !shirt && p.neck === 'hood') {
        /* r167: a hood, laid flat above the shoulders. Its opening shows the inside; a cord hangs from each side of the place where its edges meet */
        const hx = nw / 2, top = -22.5;
        g += shape('M' + r1(hx + 0.9) + ' 0.7 C' + r1(hx + 6.4) + ' -6 ' + r1(hx + 3.2) + ' ' + r1(top + 0.6) + ' 0 ' + top + ' C' + r1(-hx - 3.2) + ' ' + r1(top + 0.6) + ' ' + r1(-hx - 6.4) + ' -6 ' + r1(-hx - 0.9) + ' 0.7 L0 ' + r1(nd + 0.4) + ' Z');
        g += '<path d="M0 ' + r1(nd - 0.6) + ' C' + r1(hx - 1.2) + ' ' + r1(nd - 8) + ' ' + r1(hx - 2.4) + ' ' + r1(top + 5.5) + ' 0 ' + r1(top + 4.2) + ' C' + r1(-hx + 2.4) + ' ' + r1(top + 5.5) + ' ' + r1(-hx + 1.2) + ' ' + r1(nd - 8) + ' 0 ' + r1(nd - 0.6) + ' Z" fill="' + mix(c1, '#101012', 0.34) + '" stroke="' + ink + '" stroke-width="0.4" stroke-linejoin="round"/>';
        g += line('M0 ' + r1(top + 0.3) + ' L0 ' + r1(top + 4), 0.3, '', soft);
        [1, -1].forEach(m => { g += line('M' + r1(m * 2.3) + ' ' + r1(nd + 1.2) + ' q' + r1(m * 1.1) + ' 7 ' + r1(m * 0.5) + ' 13.5', 0.55) + '<circle cx="' + r1(m * 2.3) + '" cy="' + r1(nd + 1.2) + '" r="0.7" fill="none" stroke="' + ink + '" stroke-width="0.3"/>'; });
        if (!dress && len > 56) { const yB = len - (knit ? 4.6 : 1.2), yT = yB - 15.5; g += line('M-9 ' + r1(yT) + ' L9 ' + r1(yT) + ' L14.6 ' + r1(yT + 7.5) + ' L14.6 ' + r1(yB) + ' M-14.6 ' + r1(yB) + ' L-14.6 ' + r1(yT + 7.5) + ' L-9 ' + r1(yT), 0.35); }
        y0 = top - 1.4; }
      else if (!layer && !strap && !shirt) { if (p.neck === 'high') { g += shape('M' + r1(nw / 2 + 0.6) + ' 0.6 L' + r1(nw / 2 - 0.4) + ' -7 Q0 -8.4 ' + r1(-nw / 2 + 0.4) + ' -7 L' + r1(-nw / 2 - 0.6) + ' 0.6 Q0 ' + r1(nd + 1.2) + ' ' + r1(nw / 2 + 0.6) + ' 0.6 Z') + line('M' + r1(nw / 2 - 0.2) + ' -3.4 Q0 -1.2 ' + r1(-nw / 2 + 0.2) + ' -3.4', 0.3, '', soft); y0 = -8.6; }
        else if (p.neck !== 'boat') { const off = knit ? 1.9 : 1.1; g += '<g transform="translate(0 ' + off + ')">' + line('M' + r1(nw / 2 + off * 0.5) + ' -0.4 ' + neckPath(p.neck, nw + off, nd), 0.3, '', soft) + '</g>'; } }
      if (shirt && !layer) { /* collar, placket and buttons */
        [1, -1].forEach(m => { g += shape('M' + r1(m * nw / 2) + ' 0 L' + r1(m * (nw / 2 + 1.2)) + ' -2.6 Q' + r1(m * 3) + ' -3.6 0 -2.2 L0 ' + r1(nd - 0.4) + ' L' + r1(m * 7.4) + ' ' + r1(nd + 5.2) + ' Z'); });
        g += line('M-1.5 ' + r1(nd) + ' L-1.5 ' + (len - 0.6), 0.3, '', soft) + line('M1.5 ' + r1(nd) + ' L1.5 ' + (len - 0.6), 0.3, '', soft); for (let y = nd + 5; y < len - 4; y += dress ? 10.5 : 9) g += '<circle cx="0" cy="' + r1(y) + '" r="0.55" fill="' + (lum(c1) > 60 ? ink : mix(c1, '#ffffff', 0.7)) + '"/>'; y0 = -3.8;
        if (!dress) g += line('M' + r1(-B.H[0] + 0.5) + ' ' + (len - 0.2) + ' Q' + r1(-B.H[0] * 0.5) + ' ' + (len + 2.2) + ' 0 ' + (len + 0.2) + ' Q' + r1(B.H[0] * 0.5) + ' ' + (len + 2.2) + ' ' + r1(B.H[0] - 0.5) + ' ' + (len - 0.2), 0.3, '', soft); }
      if (knit && !layer) { const hb = 4.6; g += line('M' + r1(-B.H[0] + 0.3) + ' ' + (len - hb) + ' L' + r1(B.H[0] - 0.3) + ' ' + (len - hb), 0.35); for (let x = -B.H[0] + 1.6; x < B.H[0] - 1; x += 1.7) g += line('M' + r1(x) + ' ' + (len - hb + 0.4) + ' l0 ' + (hb - 0.8), 0.2, '', ink, 0.55); }
      if (layer) { /* front edges, collar, buttons, pockets, belt */
        const cut = p.cut, deep = Math.min(len - 8, cut === 'tailored' ? 30 : cut === 'knit' ? 26 : 9), nylon = /nylon/i.test(cloth), leather = /leather|suede/i.test(cloth);
        g += line('M0 ' + r1(deep) + ' L0 ' + len, 0.45);
        if (cut === 'tailored') { [1, -1].forEach(m => { g += shape('M' + r1(m * nw / 2) + ' 0 L' + r1(m * (nw / 2 + 3.4)) + ' 5.4 L' + r1(m * (nw / 2 + 7.6)) + ' 7.6 L' + r1(m * (nw / 2 + 6.4)) + ' 10.6 L0 ' + r1(deep) + ' L' + r1(m * (nw / 2 - 1.5)) + ' 5 Z') + line('M' + r1(m * (nw / 2 + 3.4)) + ' 5.4 L' + r1(m * (nw / 2 + 6.4)) + ' 10.6', 0.3, '', soft); });
          const nb = len > 90 ? 3 : 2; for (let i = 0; i < nb; i++) g += '<circle cx="-2.2" cy="' + r1(deep + 4 + i * 9) + '" r="0.85" fill="' + ink + '"/>';
          [1, -1].forEach(m => { g += line('M' + r1(m * 9) + ' ' + r1(deep + 16) + ' l' + r1(m * 13) + ' 0.8', 0.4) + line('M' + r1(m * 9) + ' ' + r1(deep + 18.4) + ' l' + r1(m * 13) + ' 0.8', 0.3, '', soft); }); g += line('M-21 23 l-8 0.6', 0.35, '', soft); }
        else if (cut === 'trench') { [1, -1].forEach(m => { g += shape('M' + r1(m * nw / 2) + ' 0 L' + r1(m * (nw / 2 + 2.4)) + ' -2.4 L' + r1(m * (nw / 2 + 9.5)) + ' 6.2 L' + r1(m * 5) + ' ' + r1(deep + 4) + ' L0 ' + r1(deep) + ' L' + r1(m * (nw / 2 - 1.5)) + ' 5 Z'); });
          for (let i = 0; i < 3; i++) [-6, 6].forEach(x => { g += '<circle cx="' + x + '" cy="' + r1(deep + 9 + i * 10.5) + '" r="0.85" fill="' + mix(c1, '#3a2a1c', 0.7) + '"/>'; });
          g += '<path d="M' + r1(-B.W[0] - 0.6) + ' ' + (B.W[1] - 1) + ' L' + r1(B.W[0] + 0.6) + ' ' + (B.W[1] - 1) + ' l0 4.2 L' + r1(-B.W[0] - 0.6) + ' ' + (B.W[1] + 3.2) + ' Z" fill="' + fill + '" stroke="' + ink + '" stroke-width="0.45"/><rect x="-3.2" y="' + (B.W[1] - 2) + '" width="5.6" height="6.2" rx="0.8" fill="none" stroke="' + ink + '" stroke-width="0.7"/>' + line('M3 ' + (B.W[1] + 3) + ' q5 12 2 24', 1.6, '', c1) + line('M3 ' + (B.W[1] + 3) + ' q5 12 2 24', 0.3);
          y0 = -2.8; }
        else if (cut === 'knit') { [1, -1].forEach(m => { g += line('M' + r1(m * (nw / 2 + 2.4)) + ' 0.8 L' + r1(m * 2.6) + ' ' + r1(deep + 1) + ' L' + r1(m * 2.6) + ' ' + len, 0.32, '', soft); }); for (let y = deep + 5; y < len - 3; y += 9.5) g += '<circle cx="-1.2" cy="' + r1(y) + '" r="0.75" fill="' + ink + '"/>';
          g += line('M' + r1(-B.H[0] + 0.3) + ' ' + (len - 5) + ' L' + r1(B.H[0] - 0.3) + ' ' + (len - 5), 0.35); for (let x = -B.H[0] + 1.6; x < B.H[0] - 1; x += 1.7) g += line('M' + r1(x) + ' ' + (len - 4.6) + ' l0 3.8', 0.2, '', ink, 0.55); }
        else if (puff) { /* r169: a padded collar that stands, tubes sewn across, a zip, a pocket each side */
          g += shape('M' + r1(nw / 2 + 1.6) + ' 1.4 L' + r1(nw / 2 + 0.6) + ' -4.6 Q0 -6.4 ' + r1(-nw / 2 - 0.6) + ' -4.6 L' + r1(-nw / 2 - 1.6) + ' 1.4 Q0 ' + r1(deep + 3) + ' ' + r1(nw / 2 + 1.6) + ' 1.4 Z') + line('M' + r1(-nw / 2 - 1) + ' -1.7 Q0 -3.3 ' + r1(nw / 2 + 1) + ' -1.7', 0.3, '', soft);
          const xAt = y => y < B.A[1] ? B.Sh[0] + (B.A[0] - B.Sh[0]) * (y - B.Sh[1]) / (B.A[1] - B.Sh[1]) : y < B.W[1] ? B.A[0] + (B.W[0] - B.A[0]) * (y - B.A[1]) / (B.W[1] - B.A[1]) : B.W[0] + (B.H[0] - B.W[0]) * (y - B.W[1]) / (len - B.W[1]);
          for (let y = len - 8.5; y > 10; y -= 8.5) { const x = xAt(y) - 0.4; g += line('M' + r1(-x) + ' ' + r1(y) + ' Q0 ' + r1(y + 1.2) + ' ' + r1(x) + ' ' + r1(y), 0.3, '', soft); }
          g += line('M0.9 ' + r1(deep) + ' L0.9 ' + (len - 0.6), 0.3, '0.5 0.7');
          [1, -1].forEach(m => { g += line('M' + r1(m * 12) + ' ' + r1(len - 22) + ' l' + r1(m * 4.6) + ' 9', 0.45); });
          y0 = -6.8; }
        else if (nylon) { /* ribbed collar and hem, zip */
          g += shape('M' + r1(nw / 2 + 1) + ' 1 L' + r1(nw / 2) + ' -3.6 Q0 -5 ' + r1(-nw / 2) + ' -3.6 L' + r1(-nw / 2 - 1) + ' 1 Q0 ' + r1(deep + 3) + ' ' + r1(nw / 2 + 1) + ' 1 Z'); for (let x = -nw / 2 + 1; x < nw / 2; x += 1.5) g += line('M' + r1(x) + ' -3.6 l0 4.4', 0.2, '', ink, 0.55);
          g += line('M' + r1(-B.H[0] + 0.3) + ' ' + (len - 5.5) + ' L' + r1(B.H[0] - 0.3) + ' ' + (len - 5.5), 0.35); for (let x = -B.H[0] + 1.6; x < B.H[0] - 1; x += 1.7) g += line('M' + r1(x) + ' ' + (len - 5.1) + ' l0 4.4', 0.2, '', ink, 0.55);
          g += line('M0.9 ' + r1(deep) + ' L0.9 ' + (len - 5.5), 0.3, '0.5 0.7') + line('M10 30 l9 6', 0.4) ; y0 = -5.2; }
        else { /* a collar that lies flat: shirt jackets, denim and leather jackets, coats */
          [1, -1].forEach(m => { g += shape('M' + r1(m * nw / 2) + ' 0 L' + r1(m * (nw / 2 + 1.6)) + ' -2.8 Q' + r1(m * 3) + ' -3.8 0 -2.4 L0 ' + r1(deep - 0.2) + ' L' + r1(m * 9.5) + ' ' + r1(deep + 4.4) + ' Z'); }); y0 = -4;
          if (p.sleeve !== 'none') for (let y = deep + 6; y < len - 4; y += len > 90 ? 13 : 9) g += '<circle cx="-1.6" cy="' + r1(y) + '" r="' + (leather ? 0 : 0.8) + '" fill="' + (denim ? '#b08a56' : ink) + '"/>';
          if (leather) g += line('M1 ' + r1(deep) + ' L1 ' + len, 0.3, '0.5 0.7');
          if (len < 80 && p.sleeve !== 'none') [1, -1].forEach(m => { g += '<path d="M' + r1(m * 8.5) + ' 20 l' + r1(m * 11) + ' 0 l0 9 l' + r1(-m * 5.5) + ' 2.4 l' + r1(-m * 5.5) + ' -2.4 Z" fill="none" stroke="' + thread + '" stroke-width="0.32"' + (denim ? ' stroke-dasharray="0.9 0.6"' : '') + '/>'; });
          else if (len >= 80) [1, -1].forEach(m => { g += line('M' + r1(m * 13) + ' 56 l' + r1(m * 4.5) + ' 12', 0.4); });
          if (denim) { g += line('M' + r1(-B.H[0] + 0.4) + ' ' + (len - 4) + ' L' + r1(B.H[0] - 0.4) + ' ' + (len - 4), 0.3, '0.9 0.6', thread) + line('M-3 ' + r1(deep + 3) + ' L-3 ' + (len - 4), 0.3, '0.9 0.6', thread) + line('M3 ' + r1(deep + 3) + ' L3 ' + (len - 4), 0.3, '0.9 0.6', thread); } }
        if (p.sleeve === 'none') [1, -1].forEach(m => { g += line('M' + r1(m * (B.Sh[0] - 0.9)) + ' ' + r1(B.Sh[1] + 0.8) + ' Q' + r1(m * (B.Sh[0] - 4)) + ' ' + r1(B.A[1] * 0.6) + ' ' + r1(m * (B.A[0] - 0.9)) + ' ' + r1(B.A[1] - 0.4), 0.3, '', soft); }); }
      const sx = B.sleeve ? Math.max(B.sleeve.Co[0], B.H[0]) : Math.max(B.H[0], B.A[0], B.Sh[0]); w = sx * 2 + 3; h = (B.sleeve ? Math.max(len, B.sleeve.Co[1]) : len) + (dress && p.cut === 'full' ? 4 : 1.5) - y0;
    } else if (k === 'trousers' || k === 'tights') {
      const tights = k === 'tights', len = tights ? 100 : LEG[p.hem] || 101, cut = p.cut, wb = tights ? 17 : 19.5, hip = tights ? 20 : cut === 'wide' ? 26 : 24.5, rise = 28, hemw = tights ? 8 : ({ slim: 13, jeans: 17.5, tailored: 19, wide: 30, flare: 25 })[cut] || 18.5, legc = tights ? 9.5 : cut === 'wide' ? 15.5 : 12.5;
      const kneeY = rise + (len - rise) * 0.48, kneeW = cut === 'flare' ? 16 : null, short = len < 60;
      const outer = short ? [[wb, 0], [hip, 18], [legc + hemw / 2 + 1, len]] : [[wb, 0], [hip, 19], kneeW ? [legc + kneeW / 2 + 1.4, kneeY] : [(hip + legc + hemw / 2) / 2 + 0.6, kneeY], [legc + hemw / 2, len]];
      const inner = short ? [[legc - hemw / 2 + 1, len], [0, rise]] : [[legc - hemw / 2, len], kneeW ? [legc - kneeW / 2 + 1, kneeY] : [(legc - hemw / 2) / 2 + 0.8, kneeY], [0, rise]];
      const right = outer.concat(inner), d = P(right) + ' ' + P(mirror(right)).replace(/^M/, 'L') + ' Z';
      g += tights ? '<path d="' + d + '" fill="' + c1 + '" fill-opacity="' + (cut === 'sheer' ? 0.42 : 0.92) + '" stroke="' + ink + '" stroke-width="0.45" stroke-linejoin="round"/>' : shape(d);
      g += line('M' + r1(-wb + 0.3) + ' ' + (tights ? 5 : 3.8) + ' L' + r1(wb - 0.3) + ' ' + (tights ? 5 : 3.8), 0.35);
      if (!tights) { g += line('M0 3.8 L0 ' + (rise - 1), 0.35) + line('M0 4 Q4.6 14 0.6 ' + (rise - 7), 0.3, denim ? '0.9 0.6' : '', thread);
        [1, -1].forEach(m => { g += line('M' + r1(m * (wb - 7)) + ' 3.9 Q' + r1(m * (wb - 5.5)) + ' 11 ' + r1(m * (hip - 1.3)) + ' 13.5', 0.32, denim ? '0.9 0.6' : '', thread);
          if (cut === 'tailored' || cut === 'wide' || cut === '') g += line('M' + r1(m * (legc + 0.4)) + ' 7 L' + r1(m * legc) + ' ' + (len - 1), 0.28, '', soft);
          if (denim) g += line('M' + r1(m * (legc - hemw / 2 + 0.5)) + ' ' + (len - 2) + ' L' + r1(m * (legc + hemw / 2 - 0.5)) + ' ' + (len - 2), 0.3, '0.9 0.6', thread) + '<circle cx="' + r1(m * (wb - 7)) + '" cy="4.4" r="0.45" fill="#b08a56"/>';
          if (/jersey/i.test(cloth) && !short) g += line('M' + r1(m * (legc - hemw / 2 + 0.3)) + ' ' + (len - 5) + ' L' + r1(m * (legc + hemw / 2 - 0.3)) + ' ' + (len - 5), 0.32); });
        g += '<circle cx="0" cy="1.9" r="0.7" fill="' + (denim ? '#b08a56' : ink) + '"/>'; for (const x of [-11, 11]) g += '<rect x="' + (x - 0.6) + '" y="-0.3" width="1.2" height="4.4" fill="' + fill + '" stroke="' + ink + '" stroke-width="0.3"/>'; }
      w = Math.max(hip, legc + hemw / 2) * 2 + 3; h = len + 1.5;
    } else if (k === 'skirt') {
      const len = SKIRT[p.hem] || 60, cut = p.cut, wb = 18.5, hipw = cut === 'full' ? 30 : 24.5, hw = ({ pencil: 22.5, pleated: 38, slip: 30, full: 56 })[cut] || 33, hy = cut === 'full' ? 10 : 19;
      const right = [[wb, 0], [hipw, hy], [hw, len]], d = P(right) + ' Q0 ' + (len + (cut === 'pencil' ? 1.5 : 5)) + ' ' + r1(-hw) + ' ' + len + ' L' + r1(-hipw) + ' ' + hy + ' L' + r1(-wb) + ' 0 Z';
      g += shape(d) + line('M' + r1(-wb + 0.2) + ' 3.6 L' + r1(wb - 0.2) + ' 3.6', 0.35);
      if (cut === 'pleated') for (let i = -6; i <= 6; i++) g += line('M' + r1(i * wb / 6.6) + ' 3.8 L' + r1(i * hw / 6.3) + ' ' + (len + 1.6 - Math.abs(i) * 0.3), 0.28, '', i % 2 ? soft : ink, i % 2 ? 1 : 0.75);
      else if (cut === 'full') for (let i = -4; i <= 4; i++) { if (i) g += line('M' + r1(i * wb / 5) + ' 4 Q' + r1(i * hw / 6) + ' ' + r1(len * 0.5) + ' ' + r1(i * hw / 4.6) + ' ' + (len + 1), 0.28, '', soft); }
      else if (cut === 'pencil') g += line('M-6 4 l0.6 9', 0.28, '', soft) + line('M6 4 l-0.6 9', 0.28, '', soft) + line('M0 ' + (len - 13) + ' L0 ' + (len + 0.6), 0.32);
      else if (cut === 'slip') [-1, 1].forEach(m => { g += line('M' + r1(m * 9) + ' ' + r1(len * 0.45) + ' Q' + r1(m * 13) + ' ' + r1(len * 0.75) + ' ' + r1(m * 12) + ' ' + (len + 1), 0.28, '', soft); });
      else g += line('M0 3.8 L0 ' + (denim ? 16 : 3.8), 0.32, denim ? '0.9 0.6' : '', thread);
      if (denim) { g += line('M' + r1(-hw + 0.6) + ' ' + (len - 2.2) + ' Q0 ' + (len + 2.6) + ' ' + r1(hw - 0.6) + ' ' + (len - 2.2), 0.3, '0.9 0.6', thread) + '<circle cx="0" cy="1.8" r="0.7" fill="#b08a56"/>'; [1, -1].forEach(m => { g += line('M' + r1(m * 11) + ' 3.8 Q' + r1(m * 13) + ' 10 ' + r1(m * 21) + ' 12', 0.3, '0.9 0.6', thread); }); }
      w = Math.max(hw, hipw) * 2 + 3; h = len + 6;
    } else if (k === 'shoes') {
      /* a pair seen from the side, toe to the left; the second shoe lies a little behind the first.
         Ground is y = 0. s: sole thickness. hh: how far the heel is lifted. The line where upper meets sole runs flat under the toes and rises to the heel. */
      const cut = p.cut || '', tall = p.hem === 'knee' || p.hem === 'calf', boot = tall || p.hem === 'ankle', point = cut === 'pointed' || cut === 'pump', sneak = cut === 'sneaker', thick = cut === 'chunky' || sneak, sand = cut === 'sandal' || cut === 'heelsandal';
      const hh = cut === 'pump' ? 7.6 : cut === 'block' ? 4.4 : cut === 'heelsandal' ? 4.6 : cut === 'sandal' ? 0.5 : thick ? (sneak ? 0.8 : 1.6) : boot ? 2.6 : cut === 'loafer' ? 1.3 : 0.7, sl = thick ? (sneak ? 2.5 : 2.8) : 0.7;
      const shaft = tall ? (p.hem === 'knee' ? 41 : 31) : boot ? 12.5 : 0, toeX = point ? -15.2 : -13.6, f = -(sl), hy = -(sl + hh), soleCol = sneak ? '#f3f1ec' : mix(c1, '#101012', 0.6);
      const one = () => { let o = '';
        /* sole and heel */
        if (thick) o += '<path d="M' + toeX + ' ' + r1(f) + ' L-3 ' + r1(f) + ' Q2 ' + r1(f) + ' 5 ' + r1(hy) + ' L11.4 ' + r1(hy) + ' L11.4 0 L' + r1(toeX + 1) + ' 0 Q' + r1(toeX - 0.8) + ' ' + r1(f * 0.5) + ' ' + toeX + ' ' + r1(f) + ' Z" fill="' + soleCol + '" stroke="' + ink + '" stroke-width="0.4" stroke-linejoin="round"/>';
        else { if (cut === 'pump') o += '<path d="M11 ' + r1(hy) + ' L10.4 0 L9.5 0 L7.6 ' + r1(hy + 1.2) + ' Z" fill="' + soleCol + '" stroke="' + ink + '" stroke-width="0.35" stroke-linejoin="round"/>';
          else if (hh > 1) o += '<path d="M11.2 ' + r1(hy) + ' L11 0 L' + (hh > 3 ? 5.2 : 4.4) + ' 0 L' + (hh > 3 ? 5 : 4) + ' ' + r1(hy + hh * 0.42) + ' Z" fill="' + soleCol + '" stroke="' + ink + '" stroke-width="0.35" stroke-linejoin="round"/>';
          o += '<path d="M' + toeX + ' ' + r1(f + 0.2) + ' L-3 ' + r1(f + 0.2) + ' Q2 ' + r1(f) + ' 5.4 ' + r1(hy + 0.2) + ' L11.2 ' + r1(hy + 0.2) + '" fill="none" stroke="' + soleCol + '" stroke-width="0.8" stroke-linecap="round"/>'; }
        if (sand) {
          /* r170: a thicker sole, a band over the toes, a band over the instep, a strap round the ankle with a small buckle, a narrow strap up the back of the heel */
          const yS = x => x <= -3 ? f : x >= 5.4 ? hy : f + (hy - f) * (x + 3) / 8.4, Ya = hy - 9.2;
          o += line('M' + toeX + ' ' + r1(f + 0.45) + ' L-3 ' + r1(f + 0.45) + ' Q2 ' + r1(f + 0.3) + ' 5.4 ' + r1(hy + 0.45) + ' L11.2 ' + r1(hy + 0.45), 1.5, '', soleCol);
          o += shape('M9.7 ' + r1(hy) + ' L9.9 ' + r1(Ya) + ' L11.1 ' + r1(Ya) + ' L11.2 ' + r1(hy) + ' Z');
          o += shape('M-11.4 ' + r1(f) + ' Q-11 ' + r1(f - 3.2) + ' -8.8 ' + r1(f - 3.5) + ' Q-6.6 ' + r1(f - 3.6) + ' -6.2 ' + r1(f) + ' Z');
          o += shape('M-3.4 ' + r1(f) + ' Q-3 ' + r1(f - 5.6) + ' -0.6 ' + r1(yS(0) - 6.4) + ' Q1.4 ' + r1(yS(1.6) - 6) + ' 1.6 ' + r1(yS(1.6)) + ' Z');
          o += shape('M4.6 ' + r1(Ya + 0.5) + ' Q7.8 ' + r1(Ya + 1.3) + ' 11.1 ' + r1(Ya + 0.2) + ' L11.1 ' + r1(Ya - 1.2) + ' Q7.8 ' + r1(Ya - 0.1) + ' 4.6 ' + r1(Ya - 0.9) + ' Z');
          o += '<circle cx="6.3" cy="' + r1(Ya + 0.15) + '" r="0.55" fill="#c9b98f" stroke="' + ink + '" stroke-width="0.25"/>';
          return o; }
        /* upper */
        const toe = 'M' + toeX + ' ' + r1(f) + ' Q' + r1(toeX - 0.3) + ' ' + r1(f - (point ? 1.2 : 2.6)) + ' ' + r1(toeX + (point ? 4.5 : 2.6)) + ' ' + r1(f - (point ? 2.2 : 3.3));
        const under = ' L11.2 ' + r1(hy) + ' L5.4 ' + r1(hy) + ' Q2 ' + r1(f) + ' -3 ' + r1(f) + ' Z';
        let up;
        if (shaft) { const top = -(shaft + sl + hh); up = toe + ' Q-6 ' + r1(f - 4.4) + ' -2.6 ' + r1(hy - 6.2) + ' Q0.2 ' + r1(hy - 9) + ' 0.6 ' + r1(hy - 12) + ' L' + (tall ? 0 : 0.8) + ' ' + r1(top) + ' L' + (tall ? 10.2 : 9.6) + ' ' + r1(top) + ' L10.4 ' + r1(hy - 8) + ' Q11.6 ' + r1(hy - 3) + ' 11.2 ' + r1(hy) + under.replace(' L11.2 ' + r1(hy), ''); }
        else if (sneak) up = toe + ' Q-7 ' + r1(f - 4.6) + ' -4.4 ' + r1(hy - 6.4) + ' L-0.6 ' + r1(hy - 9.4) + ' Q2.4 ' + r1(hy - 7.6) + ' 4.6 ' + r1(hy - 7) + ' Q8 ' + r1(hy - 6.8) + ' 10.2 ' + r1(hy - 8.6) + ' Q11.8 ' + r1(hy - 4) + ' 11.2 ' + r1(hy) + under.replace(' L11.2 ' + r1(hy), '');
        else { const vh = cut === 'loafer' ? 5.2 : point ? 2.9 : 3.5, vx = cut === 'loafer' ? -3.4 : -6.2; up = toe + ' Q' + r1((toeX + vx) / 2) + ' ' + r1(f - vh + 0.2) + ' ' + vx + ' ' + r1(f - vh) + ' Q0 ' + r1(hy - (cut === 'loafer' ? 3.2 : 1.2)) + ' 4 ' + r1(hy - (cut === 'loafer' ? 3.6 : 2.2)) + ' Q8 ' + r1(hy - 3.4) + ' 10.2 ' + r1(hy - 5.8) + ' Q11.9 ' + r1(hy - 3) + ' 11.2 ' + r1(hy) + under.replace(' L11.2 ' + r1(hy), ''); }
        o += shape(up);
        /* details */
        if (sneak) { o += line('M' + r1(toeX + 3.4) + ' ' + r1(f - 3.5) + ' Q' + r1(toeX + 5) + ' ' + r1(f - 1.6) + ' ' + r1(toeX + 4.4) + ' ' + r1(f - 0.1), 0.3, '', soft); for (let i = 0; i < 4; i++) o += line('M' + r1(-8.2 + i * 1.5) + ' ' + r1(f - 4.4 - i * 1.1 - hh * 0.2) + ' l1.5 1.3', 0.32, '', soft); o += line('M6.6 ' + r1(hy - 6.9) + ' L7.4 ' + r1(hy - 0.3), 0.3, '', soft); }
        if (cut === 'loafer') o += line('M-3.4 ' + r1(f - 5.2) + ' Q-9.4 ' + r1(f - 4.6) + ' -10 ' + r1(f - 0.5), 0.3, '', soft) + line('M-5 ' + r1(f - 5) + ' L-5.8 ' + r1(f - 0.6), 1.1, '', mix(c1, '#101012', 0.32));
        if (boot && !tall) o += line('M3.4 ' + r1(-(shaft + sl + hh) + 0.8) + ' Q4.6 ' + r1(hy - 7) + ' 3.6 ' + r1(hy - 1), 0.3, '', soft);
        if (tall) o += line('M9.2 ' + r1(-(shaft + sl + hh) + 1.5) + ' L9.8 ' + r1(hy - 6), 0.3, '0.7 0.7', soft);
        if (boot) o += line('M-2.6 ' + r1(hy - 6.2) + ' Q4 ' + r1(hy - 4) + ' 10.8 ' + r1(hy - 6.6), 0.26, '', soft, 0.7);
        return o; };
      const high = (shaft ? shaft + sl + hh : sl + hh + (sneak ? 9.6 : sand ? 10.6 : 6)) + 1;
      g += '<g transform="translate(6.2 ' + r1(-(tall ? 3.2 : 2.6)) + ')">' + one() + '</g><g transform="translate(-3.2 0)">' + one() + '</g>';
      w = 39; h = high + 4.4; y0 = -(high + 3.4); return wrap(g, defs, w, h, y0);
    } else if (k === 'bag' && p.hem === 'back') {
      /* a backpack, seen from the front: a loop at the top, a zip round the top, a pocket with a zip, and a strap showing at each side */
      const dark = mix(c1, '#101012', 0.25), metal = '#c9b98f', zip = lum(c1) > 30 ? soft : mix(c1, '#ffffff', 0.34);
      g += '<path d="M-3.6 -0.6 C-3.6 -7 3.6 -7 3.6 -0.6" fill="none" stroke="' + dark + '" stroke-width="1.7"/><path d="M-3.6 -0.6 C-3.6 -7 3.6 -7 3.6 -0.6" fill="none" stroke="' + ink + '" stroke-width="0.3" opacity="0.5"/>';
      [1, -1].forEach(m => { const d = 'M' + (m * 10) + ' 2 C' + (m * 20.5) + ' 7 ' + (m * 20) + ' 30 ' + (m * 13.6) + ' 39.4'; g += '<path d="' + d + '" fill="none" stroke="' + dark + '" stroke-width="2.7" stroke-linecap="round"/><path d="' + d + '" fill="none" stroke="' + ink + '" stroke-width="0.3" opacity="0.45"/>'; });
      g += shape('M-11 0 C-14 2 -15 8 -15 16 L-15 36.5 Q-15 41 -10.5 41 L10.5 41 Q15 41 15 36.5 L15 16 C15 8 14 2 11 0 Q0 -2.2 -11 0 Z');
      g += line('M-13.7 11.5 C-12.2 2.6 12.2 2.6 13.7 11.5', 0.5, '1 0.55', zip) + line('M-14.6 14.6 Q0 12.6 14.6 14.6', 0.25, '', soft);
      g += shape('M-10.6 21.4 Q-10.6 18.8 -8 18.8 L8 18.8 Q10.6 18.8 10.6 21.4 L10.6 35 Q10.6 37.6 8 37.6 L-8 37.6 Q-10.6 37.6 -10.6 35 Z') + line('M-9.2 22.6 L9.2 22.6', 0.5, '1 0.55', zip);
      g += '<rect x="7.4" y="22" width="1.3" height="2.9" rx="0.4" fill="' + metal + '" stroke="' + ink + '" stroke-width="0.22"/><rect x="11.4" y="9.6" width="1.3" height="2.9" rx="0.4" fill="' + metal + '" stroke="' + ink + '" stroke-width="0.22" transform="rotate(-24 12 11)"/>';
      w = 43; y0 = -7.6; h = 50.4; return wrap(g, defs, w, h, y0);
    } else if (k === 'scarf') {
      /* a scarf folded once and laid down: the fold at the top, the two ends below, one a little longer than the other, each with a fringe.
         A knitted scarf shows its ribs; a second colour is its pattern */
      const long = p.cut === 'long', L = long ? 45 : 38, hw = 7.6, ribs = knit || /knit/i.test(cloth), fr = lum(c1) > 30 ? mix(c1, '#101012', 0.5) : mix(c1, '#ffffff', 0.5);
      const end = (dx, yb, back) => { let e = ''; const x0 = dx - hw, x1 = dx + hw;
        for (let x = x0 + 0.5; x <= x1 - 0.3; x += 1.05) e += line('M' + r1(x) + ' ' + r1(yb - 0.2) + ' l' + r1(((Math.round(x * 7) % 3) - 1) * 0.16) + ' 2.9', 0.3, '', fr, 0.9);
        e += shape('M' + r1(x0 + 1.4) + ' 0 Q' + r1(x0) + ' 0 ' + r1(x0) + ' 1.6 L' + r1(x0) + ' ' + yb + ' L' + r1(x1) + ' ' + yb + ' L' + r1(x1) + ' 1.6 Q' + r1(x1) + ' 0 ' + r1(x1 - 1.4) + ' 0 Z');
        if (ribs) for (let x = x0 + 1.5; x < x1 - 0.6; x += 1.5) e += line('M' + r1(x) + ' 1 L' + r1(x) + ' ' + r1(yb - 0.6), 0.2, '', ink, back ? 0.3 : 0.42);
        e += line('M' + r1(x0 + 0.4) + ' ' + r1(yb - 1.3) + ' L' + r1(x1 - 0.4) + ' ' + r1(yb - 1.3), 0.25, '', soft); return e; };
      g += '<g transform="rotate(-5 0 0)">' + end(-2.6, L, true) + '</g>' + end(1.6, L - 4.4, false);
      g += line('M' + r1(1.6 - hw + 0.8) + ' 1.5 Q' + r1(1.6) + ' 3.1 ' + r1(1.6 + hw - 0.8) + ' 1.5', 0.25, '', soft);
      w = 24; y0 = -1.6; h = L + 5.6; return wrap(g, defs, w, h, y0);
    } else if (k === 'bag') {
      const cross = p.hem === 'cross', big = p.cut === 'big', bw = big ? 38 : cross ? 21 : 28, bh = big ? 31 : cross ? 14.5 : 20, metal = '#c9b98f';
      if (cross) { g += '<path d="M' + r1(-bw / 2 + 1.5) + ' 0 C-34 -52 30 -62 ' + r1(bw / 2 - 1.5) + ' 0" fill="none" stroke="' + mix(c1, '#101012', 0.2) + '" stroke-width="1.5"/><path d="M' + r1(-bw / 2 + 1.5) + ' 0 C-34 -52 30 -62 ' + r1(bw / 2 - 1.5) + ' 0" fill="none" stroke="' + ink + '" stroke-width="0.3" opacity="0.5"/>';
        g += '<rect x="' + r1(-bw / 2) + '" y="0" width="' + bw + '" height="' + bh + '" rx="2.2" fill="' + fill + '" stroke="' + ink + '" stroke-width="0.55"/>' + line('M' + r1(-bw / 2) + ' 1.5 L0 ' + r1(bh * 0.62) + ' L' + r1(bw / 2) + ' 1.5', 0.4) + '<rect x="-1.3" y="' + r1(bh * 0.62 - 1.6) + '" width="2.6" height="2.4" rx="0.5" fill="' + metal + '" stroke="' + ink + '" stroke-width="0.25"/>'; y0 = -47; h = bh + 49; w = 44; }
      else { const tw = bw * (big ? 0.92 : 0.8), hr = big ? 19 : 11;
        g += '<path d="M' + r1(-tw * 0.3) + ' 0 C' + r1(-tw * 0.34) + ' ' + (-hr * 1.25) + ' ' + r1(tw * 0.34) + ' ' + (-hr * 1.25) + ' ' + r1(tw * 0.3) + ' 0" fill="none" stroke="' + mix(c1, '#101012', 0.2) + '" stroke-width="1.6"/><path d="M' + r1(-tw * 0.3) + ' 0 C' + r1(-tw * 0.34) + ' ' + (-hr * 1.25) + ' ' + r1(tw * 0.34) + ' ' + (-hr * 1.25) + ' ' + r1(tw * 0.3) + ' 0" fill="none" stroke="' + ink + '" stroke-width="0.3" opacity="0.5"/>';
        g += shape('M' + r1(-tw / 2) + ' 0 L' + r1(tw / 2) + ' 0 L' + r1(bw / 2) + ' ' + r1(bh - 2) + ' Q' + r1(bw / 2) + ' ' + bh + ' ' + r1(bw / 2 - 2) + ' ' + bh + ' L' + r1(-bw / 2 + 2) + ' ' + bh + ' Q' + r1(-bw / 2) + ' ' + bh + ' ' + r1(-bw / 2) + ' ' + r1(bh - 2) + ' Z');
        if (big) g += line('M' + r1(-tw / 2 + 0.6) + ' 3 L' + r1(tw / 2 - 0.6) + ' 3', 0.3, '', soft); else g += line('M' + r1(-tw / 2 - 0.4) + ' ' + r1(bh * 0.36) + ' L' + r1(tw / 2 + 0.4) + ' ' + r1(bh * 0.36), 0.35) + '<rect x="-1.5" y="' + r1(bh * 0.36 - 1.2) + '" width="3" height="3.2" rx="0.6" fill="' + metal + '" stroke="' + ink + '" stroke-width="0.25"/>';
        [1, -1].forEach(m => { g += '<circle cx="' + r1(m * tw * 0.3) + '" cy="0.9" r="0.75" fill="' + metal + '" stroke="' + ink + '" stroke-width="0.2"/>'; }); y0 = -hr - 1; h = bh + hr + 2.5; w = bw + 3; }
      return wrap(g, defs, w, h, y0);
    } else if (k === 'hat') {
      /* a knitted hat and a sun hat are seen from the front and a little from above; a cap at three-quarters. A second colour: the brim and the button of a cap, the band and the pom-pom of a knitted hat, the ribbon of a sun hat */
      const c2 = p.colours[1] ? p.colours[1].hex : null, cut = p.cut || 'cap', ink2 = c2 ? inkOf(c2) : ink, soft2 = c2 ? softOf(c2) : soft;
      const part = (dd, col) => '<path d="' + dd + '" fill="' + col + '" stroke="' + inkOf(col) + '" stroke-width="0.5" stroke-linejoin="round"/>';
      if (cut === 'beanie' || cut === 'pom') {
        if (cut === 'pom') { g += '<circle cx="0" cy="-17" r="3.5" fill="' + (c2 || c1) + '" stroke="' + ink2 + '" stroke-width="0.5"/>'; for (let i = 0; i < 9; i++) { const a = i * 0.7 + 0.2, r = 1.1 + (i % 3) * 0.7; g += line('M' + r1(Math.cos(a) * r) + ' ' + r1(-17 + Math.sin(a) * r) + ' l' + r1(Math.cos(a) * 0.9) + ' ' + r1(Math.sin(a) * 0.9), 0.22, '', ink2, 0.6); } }
        g += shape('M-10 -4 C-10.6 -19 10.6 -19 10 -4 Z');
        for (let x = -8; x <= 8; x += 2) g += line('M' + r1(x) + ' -4.6 Q' + r1(x * 0.9) + ' -10.5 ' + r1(x * 0.36) + ' -14.9', 0.22, '', ink, 0.45);
        g += c2 ? part('M-10.5 -4.7 Q0 -3.5 10.5 -4.7 L10.5 0 Q0 1.3 -10.5 0 Z', c2) : shape('M-10.5 -4.7 Q0 -3.5 10.5 -4.7 L10.5 0 Q0 1.3 -10.5 0 Z');
        for (let x = -9.4; x <= 9.5; x += 1.45) { const dy = 1.2 * (1 - x * x / 110); g += line('M' + r1(x) + ' ' + r1(-4.6 + dy) + ' l0 4.3', 0.2, '', ink2, 0.5); }
        w = 24; y0 = cut === 'pom' ? -21.6 : -16.6; h = -y0 + 2.6;
      } else if (cut === 'sun') {
        const R = p.vol === 'big' ? 21.5 : 18.5, ry = 6.4, el = (a, b) => 'M' + r1(-a) + ' 0 A' + r1(a) + ' ' + r1(b) + ' 0 1 0 ' + r1(a) + ' 0 A' + r1(a) + ' ' + r1(b) + ' 0 1 0 ' + r1(-a) + ' 0 Z';
        g += shape(el(R, ry)) + line(el(R * 0.84, ry * 0.82), 0.2, '', soft) + line(el(R * 0.66, ry * 0.62), 0.2, '', soft);
        g += shape('M-8.4 -0.6 C-8.8 -10.4 -6.4 -11.4 0 -11.4 C6.4 -11.4 8.8 -10.4 8.4 -0.6 Q0 2 -8.4 -0.6 Z') + line('M-8.1 -7 Q0 -4.9 8.1 -7', 0.2, '', soft) + line('M-7.2 -9.4 Q0 -7.6 7.2 -9.4', 0.2, '', soft);
        g += part('M-8.56 -4 Q0 -1.5 8.56 -4 L8.4 -0.6 Q0 2 -8.4 -0.6 Z', c2 || mix(c1, '#101012', 0.55));
        w = R * 2 + 3; y0 = -13; h = 13 + ry + 2;
      } else {
        /* a cap seen at three-quarters, its front to the left: the round crown with its seams and its button, and the brim that stands out to the front */
        g += '<g transform="translate(3 0)">';
        g += shape('M-6.6 1.2 C-8.2 -11.6 8.6 -14 10.4 -0.4 C10.5 1 9.8 1.9 8.8 2.1 Q1.5 3.6 -6.6 1.2 Z');
        g += line('M1 -9.1 Q-3.4 -6.4 -4.6 1.7', 0.25, '', soft) + line('M1 -9.1 Q3.7 -4.4 3.3 2.9', 0.25, '', soft) + line('M1 -9.1 Q7 -7 8.9 -1', 0.25, '', soft);
        [[-1.5, -5.2], [5.6, -5.6]].forEach(e => { g += '<circle cx="' + e[0] + '" cy="' + e[1] + '" r="0.38" fill="' + ink + '" opacity="0.7"/>'; });
        const brim = 'M-6.6 1.2 Q-1.5 3.3 3.4 3 C1 5.8 -6.5 8.3 -14.6 7.3 C-16.3 7 -16.5 5.6 -15.2 4.6 C-12.6 2.6 -9.6 1.4 -6.6 1.2 Z'; g += c2 ? part(brim, c2) : shape(brim);
        g += line('M-13.9 5.7 C-9 6.6 -3 5.2 1.3 3.7', 0.22, '0.8 0.6', soft2);
        g += '<circle cx="1" cy="-9.5" r="0.9" fill="' + (c2 || c1) + '" stroke="' + ink2 + '" stroke-width="0.35"/></g>';
        w = 29; y0 = -11.6; h = 20.8;
      }
      return wrap(g, defs, w, h, y0);
    } else if (k === 'belt') {
      /* a belt rolled up, seen from above */
      const bwid = p.cut === 'wide' ? 5.2 : 3.2, metal = '#c9b98f'; let d = ''; for (let i = 0; i <= 150; i++) { const t = i / 150, a = t * Math.PI * 2 * 3.1, r = 3.4 + t * 6.6; d += (i ? 'L' : 'M') + r1(Math.cos(a) * r) + ' ' + r1(Math.sin(a) * r * 0.62); }
      g += '<path d="' + d + '" fill="none" stroke="' + mix(c1, '#101012', 0.38) + '" stroke-width="' + r1(bwid + 0.6) + '" stroke-linejoin="round"/><path d="' + d + '" fill="none" stroke="' + c1 + '" stroke-width="' + bwid + '" stroke-linejoin="round" stroke-linecap="round"/><path d="' + d + '" fill="none" stroke="' + ink + '" stroke-width="0.25" opacity="0.55"/>';
      g += '<rect x="9" y="' + r1(-bwid / 2 - 3.2) + '" width="5.4" height="' + r1(bwid + 1.6) + '" rx="0.9" fill="none" stroke="' + metal + '" stroke-width="1.1" transform="rotate(14 11 0)"/>';
      w = 30; h = 18 + bwid; y0 = -h / 2; return wrap(g, defs, w, h, y0);
    }
    return wrap(g, defs, w, h, y0);
  }
  /* one drawing as SVG text. Width and height are in cm: the board uses them to keep true sizes */
  function wrap(g, defs, w, h, y0) {
    return { w, h, svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + r1(-w / 2) + ' ' + r1(y0) + ' ' + r1(w) + ' ' + r1(h) + '" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><defs>' + defs.join('') + '</defs>' + g + '</svg>' };
  }
  const cache = new Map();
  function flat(p) { const key = [p.kind, p.cut, p.hem, p.neck, p.sleeve, p.cloth, p.pattern, p.vol, p.colours.map(c => c.hex).join('+')].join('|'); let f = cache.get(key); if (!f) { f = garment(p); if (cache.size > 400) cache.clear(); cache.set(key, f); } return f; }

  /* ---- the board: one outfit laid flat ----
     Places are in cm on a sheet. Coat on the left; top over trousers or skirt in the middle, the top a little over the waistband;
     shoes below on the right; hat, scarf, bag, belt and tights beside them. Every piece is turned a little, the way clothes lie when they are put down by hand. */
  function board(items, opts) {
    opts = opts || {}; const cut = opts.cuts || {}, by = {}; items.forEach(p => { const sl = p.kind === 'skirt' || p.kind === 'trousers' ? 'bottom' : p.kind; if (!by[sl]) by[sl] = p; });
    const sized = p => { const c = cut[p.id], f = c ? null : flat(p); if (c && p.kind === 'shoes') { const real = flat(p), ww = Math.min(real.w, 31); return { p, w: ww, h: ww * c.h / c.w, img: c.url }; }
      if (c) { const real = flat(p), hh = real.h, ww = hh * c.w / c.h; return { p, w: Math.min(ww, real.w * 1.5), h: Math.min(ww, real.w * 1.5) * c.h / c.w, img: c.url }; } return { p, w: f.w, h: f.h, svg: f.svg }; };
    const put = [], add = (sl, x, y, rot, z) => { const p = by[sl]; if (!p) return null; const s = sized(p); s.x = x; s.y = y; s.rot = rot; s.z = z; s.sl = sl; put.push(s); return s; };
    const layer = by.layer ? sized(by.layer) : null, mainX = layer ? layer.w * 0.78 + 34 : 44;
    if (layer) add('layer', layer.w / 2 + 2, 2, -3, 1);
    let yb = 6, mainW = 50;
    if (by.dress) { const s = add('dress', mainX, 6, 2, 2); yb = 6 + s.h; mainW = s.w; }
    else { const t = add('top', mainX, 6, 2.5, 3), top = t ? t.h : 0, b = add('bottom', mainX + 2, 6 + (t ? (by.top.tuck ? top - 13 : top - 7) : 0), -1.5, 2); yb = b ? b.y + b.h : 6 + top; mainW = Math.max(t ? t.w : 0, b ? b.w : 0); }
    const right = mainX + mainW / 2, lowY = Math.max(yb, layer ? layer.h + 2 : 0);
    const sh = by.shoes ? sized(by.shoes) : null; let ax = right + 8, ay = 10;
    if (by.hat) { const s = add('hat', right + 22, 4, -6, 4); ay = s.y + s.h + 7; }
    if (by.scarf) { const s = add('scarf', right + 21, by.hat ? ay - 1 : 6, 5, 3); ay = s.y + s.h + 6; }
    if (by.bag) { const s = add('bag', right + 24, 34, 5, 4); s.y = by.scarf ? ay : Math.max(34 + (s.h > 60 ? 0 : 8), by.hat ? ay - 2 : 0); ay = s.y + s.h + 8; }
    if (by.belt) { const s = add('belt', right + 20, ay, -8, 4); ay += s.h + 8; }
    if (by.tights) { const s = add('tights', right + 22, Math.max(ay - 4, 40), 7, 1); s.scale = 0.62; }
    if (sh) { const tallBoot = sh.h > 30; add('shoes', layer ? layer.w / 2 + 6 : right + 20, tallBoot ? lowY - sh.h + 6 : lowY - sh.h + 10, layer ? -6 : 8, 5); const s = put[put.length - 1]; if (layer) { s.y = Math.max(layer.h + 8, lowY - sh.h + 2); } else if (!by.bag && !by.belt && !by.scarf) s.y = lowY - sh.h; else s.y = Math.max(ay + 4, lowY - sh.h - 2); }
    /* the sheet: the box that holds everything */
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; put.forEach(s => { const k = s.scale || 1, w2 = s.w * k / 2, hh = s.h * k; x0 = Math.min(x0, s.x - w2 - 3); x1 = Math.max(x1, s.x + w2 + 3); y0 = Math.min(y0, s.y - 3); y1 = Math.max(y1, s.y + hh + 4); });
    if (!put.length) return ''; const W = x1 - x0, H = y1 - y0;
    const html = put.sort((a, b) => a.z - b.z).map(s => { const k = s.scale || 1, w = s.w * k, h = s.h * k, st = 'left:' + r1((s.x - w / 2 - x0) / W * 100) + '%;top:' + r1((s.y - y0) / H * 100) + '%;width:' + r1(w / W * 100) + '%;height:' + r1(h / H * 100) + '%;transform:rotate(' + s.rot + 'deg)';
      return '<span class="bp' + (s.img ? ' photo' : '') + '" data-k="' + s.sl + '" style="' + st + '" title="' + String(s.p.name || '').replace(/[<>"&]/g, '') + '">' + (s.img ? '<img alt="" src="' + s.img + '">' : s.svg) + '</span>'; }).join('');
    return '<div class="board" style="aspect-ratio:' + r1(W) + '/' + r1(H) + ';--ar:' + (W / H).toFixed(3) + '" role="img" aria-label="' + (opts.label || 'The outfit laid flat') + '">' + html + '</div>';
  }

  /* ---- cut a garment out of a photo ----
     Works on a small copy (at most 256 px). 1 The border of the picture is taken as background and its colours are grouped into two (k-means in Lab).
     2 Every pixel gets a distance to the nearest background colour. 3 Background grows inward from the border through pixels that are close to it,
     or that change only slowly (a soft shadow). 4 What is not reached is the garment: small specks go, the edge is softened by one pixel.
     Returns { canvas, w, h, sure (0 to 1), why } — "sure" is low when the border is not one plain background or the garment fills almost all or almost none of the picture. */
  function cutout(src, sw, sh, opts) {
    opts = opts || {}; const max = opts.work || 256, k = Math.min(1, max / Math.max(sw, sh)), W = Math.max(8, Math.round(sw * k)), H = Math.max(8, Math.round(sh * k));
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0, W, H);
    const im = x.getImageData(0, 0, W, H), px = im.data, n = W * H, Lb = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const l = S.rgbLab(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]); Lb[i * 3] = l[0]; Lb[i * 3 + 1] = l[1]; Lb[i * 3 + 2] = l[2]; }
    /* 1. border pixels, grouped into two colours */
    const ring = Math.max(2, Math.round(Math.min(W, H) * 0.035)), bidx = []; for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) if (xx < ring || yy(y) || xx >= W - ring) bidx.push(y * W + xx);
    function yy(y) { return y < ring || y >= H - ring; }
    let m = [[0, 0, 0], [0, 0, 0]]; { const a = bidx[0], b = bidx[bidx.length >> 1]; m[0] = [Lb[a * 3], Lb[a * 3 + 1], Lb[a * 3 + 2]]; let far = a, fd = -1; for (const i of bidx) { const d = dist(i, m[0]); if (d > fd) { fd = d; far = i; } } m[1] = [Lb[far * 3], Lb[far * 3 + 1], Lb[far * 3 + 2]]; }
    function dist(i, q) { const a = (Lb[i * 3] - q[0]) * 0.7, b = Lb[i * 3 + 1] - q[1], cc = Lb[i * 3 + 2] - q[2]; return Math.sqrt(a * a + b * b + cc * cc); }
    let cnt = [0, 0];
    for (let it = 0; it < 6; it++) { const sum = [[0, 0, 0], [0, 0, 0]]; cnt = [0, 0]; for (const i of bidx) { const g = dist(i, m[0]) <= dist(i, m[1]) ? 0 : 1; cnt[g]++; sum[g][0] += Lb[i * 3]; sum[g][1] += Lb[i * 3 + 1]; sum[g][2] += Lb[i * 3 + 2]; } for (let g = 0; g < 2; g++) if (cnt[g]) m[g] = [sum[g][0] / cnt[g], sum[g][1] / cnt[g], sum[g][2] / cnt[g]]; }
    /* a group that holds little of the border is not background: it is the garment touching the edge */
    const models = [0, 1].filter(g => cnt[g] > bidx.length * 0.22).map(g => m[g]); if (!models.length) models.push(cnt[0] >= cnt[1] ? m[0] : m[1]);
    const D = new Float32Array(n); for (let i = 0; i < n; i++) { let d = 1e9; for (const q of models) d = Math.min(d, dist(i, q)); D[i] = d; }
    let fit = 0; for (const i of bidx) if (D[i] < 9) fit++; fit /= bidx.length;
    /* 2-3. background grows inward from the border. Two ways are tried and the better result is kept:
       "wide" also follows slow changes of colour (soft shadows, a wall that gets darker); "tight" takes only pixels that are close to the background colour
       and never steps over an edge. Wide is better on shadows; tight is better when the garment is nearly the colour of the background. */
    const q = new Int32Array(n), lab = new Int32Array(n);
    function attempt(T0, T1, TS, STEP, EDGE) {
      const bg = new Uint8Array(n); let qh = 0, qt = 0;
      for (const i of bidx) if (D[i] < T1 && !bg[i]) { bg[i] = 1; q[qt++] = i; }
      while (qh < qt) { const i = q[qh++], xx = i % W, y = (i / W) | 0; for (let d = 0; d < 4; d++) { const nx = xx + (d === 0 ? 1 : d === 1 ? -1 : 0), ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0); if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const j = ny * W + nx; if (bg[j]) continue;
          const step = Math.abs(Lb[j * 3] - Lb[i * 3]) * 0.7 + Math.abs(Lb[j * 3 + 1] - Lb[i * 3 + 1]) + Math.abs(Lb[j * 3 + 2] - Lb[i * 3 + 2]);
          if (step < EDGE && (D[j] < T0 || (D[j] < T1 && step < 5) || (D[j] < TS && step < STEP))) { bg[j] = 1; q[qt++] = j; } } }
      /* 4. what is left, as connected pieces. The largest stays; a smaller piece stays when it is large too (the second shoe of a pair) and is not a corner of the picture */
      lab.fill(0); const sizes = [0], onEdge = [0]; let best = 0, all = 0;
      for (let s0 = 0; s0 < n; s0++) { if (bg[s0] || lab[s0]) continue; const id = sizes.length; let area = 0, ed = 0; qh = qt = 0; q[qt++] = s0; lab[s0] = id; while (qh < qt) { const i = q[qh++], xx = i % W, y = (i / W) | 0; area++; if (xx === 0 || y === 0 || xx === W - 1 || y === H - 1) ed++; if (xx + 1 < W && !bg[i + 1] && !lab[i + 1]) { lab[i + 1] = id; q[qt++] = i + 1; } if (xx > 0 && !bg[i - 1] && !lab[i - 1]) { lab[i - 1] = id; q[qt++] = i - 1; } if (y + 1 < H && !bg[i + W] && !lab[i + W]) { lab[i + W] = id; q[qt++] = i + W; } if (y > 0 && !bg[i - W] && !lab[i - W]) { lab[i - W] = id; q[qt++] = i - W; } } sizes.push(area); onEdge.push(ed); all += area; if (area > sizes[best]) best = id; }
      const keep = sizes.map((a, id) => id === best || (a >= sizes[best] * 0.22 && onEdge[id] < 3)); let fg = 0, bx0 = W, bx1 = 0, by0 = H, by1 = 0, edge = 0, peri = 0; const A = new Float32Array(n);
      for (let i = 0; i < n; i++) { if (!bg[i] && keep[lab[i]]) { A[i] = 1; fg++; const xx = i % W, y = (i / W) | 0; if (xx < bx0) bx0 = xx; if (xx > bx1) bx1 = xx; if (y < by0) by0 = y; if (y > by1) by1 = y; if (xx === 0 || y === 0 || xx === W - 1 || y === H - 1) edge++;
          if (xx === 0 || y === 0 || xx === W - 1 || y === H - 1 || bg[i - 1] || bg[i + 1] || bg[i - W] || bg[i + W] || !keep[lab[i - 1]] || !keep[lab[i + 1]]) peri++; } }
      if (!fg) return { sure: 0, why: 'no item stands out from the background', frac: 0, fg: 0 };
      /* how sure: the border is one plain background; the garment has a sensible size; its outline is one smooth shape, not many torn pieces; the picture does not cut it */
      const frac = fg / n, touch = edge / (2 * (W + H)), rag = peri / (2 * Math.sqrt(Math.PI * fg)), whole = fg / Math.max(1, all);
      const shapeOk = Math.min(1, Math.max(0, (4.6 - rag) / 1.8)) * Math.min(1, Math.max(0, (whole - 0.5) / 0.35));
      const sure = shapeOk * (0.45 + 0.55 * Math.min(1, Math.max(0, (fit - 0.4) / 0.4))) * (frac < 0.03 ? 0 : frac < 0.08 ? 0.5 : frac > 0.9 ? 0 : frac > 0.8 ? 0.5 : 1) * (touch > 0.3 ? 0.3 : touch > 0.12 ? 0.7 : 1);
      const why = frac >= 0.8 ? 'the item fills the picture' : frac < 0.08 ? 'no item stands out from the background' : shapeOk < 0.5 ? 'the item and the background have nearly the same colour' : fit < 0.6 ? 'the background is not plain' : touch > 0.12 ? 'the item is cut by the edge of the picture' : '';
      return { A, sure, why, frac, fit, touch, rag, fg, bx0, bx1, by0, by1 };
    }
    const wide = attempt(opts.near || 7.5, opts.far || 13, 30, 2.4, 1e9), tight = attempt(8.5, 8.5, 0, 0, 3.4);
    /* tight wins when it is clearly more sure, or when it is sure and finds a much larger garment: then wide has run into a garment that is nearly the colour of the background */
    const r = (wide.sure < 0.75 && tight.sure > wide.sure + 0.08) || (tight.sure >= 0.7 && tight.frac > wide.frac * 1.5 && tight.frac < 0.75 && tight.rag < wide.rag + 0.25) ? tight : wide;
    if (!r.fg) return { sure: 0, why: r.why, frac: 0 };
    const A = r.A, sure = r.sure, why = r.why, frac = r.frac, touch = r.touch;
    /* thin lines that hang on the garment (a gap between floor boards, the hook of a hanger) go: a pixel stays only when it is near a part that is at least 3 pixels wide */
    { const E = new Uint8Array(n), G = new Uint8Array(n); for (let y = 1; y < H - 1; y++) for (let xx = 1; xx < W - 1; xx++) { const i = y * W + xx; if (A[i] && A[i - 1] && A[i + 1] && A[i - W] && A[i + W] && A[i - W - 1] && A[i - W + 1] && A[i + W - 1] && A[i + W + 1]) E[i] = 1; }
      for (let pass = 0; pass < 2; pass++) { const src2 = pass ? G.slice() : E; for (let y = 1; y < H - 1; y++) for (let xx = 1; xx < W - 1; xx++) { const i = y * W + xx; if (src2[i] || src2[i - 1] || src2[i + 1] || src2[i - W] || src2[i + W] || src2[i - W - 1] || src2[i - W + 1] || src2[i + W - 1] || src2[i + W + 1]) G[i] = 1; } }
      for (let i = 0; i < n; i++) if (A[i] && !G[i]) A[i] = 0; }
    let bx0 = W, bx1 = 0, by0 = H, by1 = 0; for (let i = 0; i < n; i++) if (A[i]) { const xx = i % W, y = (i / W) | 0; if (xx < bx0) bx0 = xx; if (xx > bx1) bx1 = xx; if (y < by0) by0 = y; if (y > by1) by1 = y; }
    if (bx1 < bx0) return { sure: 0, why: 'no item stands out from the background', frac: 0 };
    /* 5. the colours of the garment, read on the garment only (not on the background), away from its edge.
       Folds and shadows change how light a cloth looks much more than they change its hue, so lightness counts for about a third here:
       a grey trouser leg with a dark fold is one colour, not two. A second colour is reported when it covers at least 15 % of the garment.
       "striped" says that the two colours lie in rows across the garment; a print or a check is not striped. */
    function coloursOf(idx) {
      if (idx.length < 30) return null; const f = i => [Lb[i * 3] * 0.35, Lb[i * 3 + 1], Lb[i * 3 + 2]], d2 = (a, b) => (a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]) + (a[2] - b[2]) * (a[2] - b[2]);
      const step = Math.max(1, Math.floor(idx.length / 3000)), smp = []; for (let i = 0; i < idx.length; i += step) smp.push(idx[i]);
      let cen = [f(smp[smp.length >> 1])]; for (let c = 1; c < 3; c++) { let far = smp[0], fd = -1; for (const i of smp) { const v = f(i); let dm = 1e9; for (const q of cen) dm = Math.min(dm, d2(v, q)); if (dm > fd) { fd = dm; far = i; } } cen.push(f(far)); }
      const asg = new Uint8Array(smp.length); let cnt = [0, 0, 0];
      for (let it = 0; it < 8; it++) { const sum = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; cnt = [0, 0, 0]; smp.forEach((i, k) => { const v = f(i); let b = 0, bd = 1e9; for (let c = 0; c < cen.length; c++) { const dd = d2(v, cen[c]); if (dd < bd) { bd = dd; b = c; } } asg[k] = b; cnt[b]++; sum[b][0] += v[0]; sum[b][1] += v[1]; sum[b][2] += v[2]; }); for (let c = 0; c < 3; c++) if (cnt[c]) cen[c] = [sum[c][0] / cnt[c], sum[c][1] / cnt[c], sum[c][2] / cnt[c]]; }
      /* groups that are close are one colour */
      const grp = [0, 1, 2]; for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) if (cnt[a] && cnt[b] && Math.sqrt(d2(cen[a], cen[b])) < 12) { const to = grp[a], from = grp[b]; for (let c = 0; c < 3; c++) if (grp[c] === from) grp[c] = to; }
      const tot = {}; smp.forEach((i, k) => { const g = grp[asg[k]]; (tot[g] = tot[g] || []).push(i); });
      const list = Object.keys(tot).map(g => ({ g: +g, px: tot[g] })).sort((a, b) => b.px.length - a.px.length).filter((c, i) => i === 0 || c.px.length >= smp.length * 0.15).slice(0, 2), kept = list.reduce((a, c) => a + c.px.length, 0);
      const cols = list.map(c => { const Ls = c.px.map(i => Lb[i * 3]).sort((a, b) => a - b); let a = 0, b = 0; c.px.forEach(i => { a += Lb[i * 3 + 1]; b += Lb[i * 3 + 2]; }); const lab = [Ls[Math.floor(Ls.length * 0.6)], a / c.px.length, b / c.px.length], hex = S.labHex(lab); return { n: S.nearestWada(lab).w.name, hex, share: Math.round(c.px.length / kept * 100) }; });
      let striped = false;
      if (cols.length === 2) { cols[1].share = 100 - cols[0].share; const rows = {}; smp.forEach((i, k) => { const y = (i / W) | 0, r = rows[y] = rows[y] || [0, 0]; r[1]++; if (grp[asg[k]] === list[1].g) r[0]++; });
        const fr = Object.keys(rows).map(Number).sort((a, b) => a - b).filter(y => rows[y][1] >= 5).map(y => rows[y][0] / rows[y][1]); if (fr.length > 8) { const p = cols[1].share / 100, mean = fr.reduce((a, v) => a + v, 0) / fr.length, vr = fr.reduce((a, v) => a + (v - mean) * (v - mean), 0) / fr.length; let turns = 0; for (let k = 1; k < fr.length; k++) if ((fr[k] > 0.5) !== (fr[k - 1] > 0.5)) turns++; striped = vr / Math.max(0.01, p * (1 - p)) > 0.4 && turns >= 4; } }
      return { cols, striped };
    }
    const inner = []; if (sure >= 0.7) { for (let y = 1; y < H - 1; y++) for (let xx = 1; xx < W - 1; xx++) { const i = y * W + xx; if (A[i] && A[i - 1] && A[i + 1] && A[i - W] && A[i + W]) inner.push(i); } }
    else { const sd = Math.round(Math.min(W, H) * 0.42), x0 = (W - sd) >> 1, y0c = (H - sd) >> 1; for (let y = y0c; y < y0c + sd; y++) for (let xx = x0; xx < x0 + sd; xx++) inner.push(y * W + xx); }
    const seen = coloursOf(inner);
    /* soften the edge: the mean of the 3 x 3 neighbours */
    const B = new Float32Array(n); for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) { let s = 0, c2 = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = xx + dx, ny = y + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; s += A[ny * W + nx]; c2++; } B[y * W + xx] = s / c2; }
    /* write the garment at a larger size: alpha is read from the small mask with smooth steps */
    const outMax = opts.out || 420, pad = 2, cw = bx1 - bx0 + 1 + pad * 2, ch = by1 - by0 + 1 + pad * 2, ko = Math.min(outMax / Math.max(cw, ch), 1 / k), OW = Math.max(4, Math.round(cw * ko)), OH = Math.max(4, Math.round(ch * ko));
    const mc = document.createElement('canvas'); mc.width = W; mc.height = H; const mx = mc.getContext('2d'), mi = mx.createImageData(W, H); for (let i = 0; i < n; i++) { mi.data[i * 4] = mi.data[i * 4 + 1] = mi.data[i * 4 + 2] = 255; mi.data[i * 4 + 3] = Math.round(Math.min(1, Math.max(0, (B[i] - 0.28) / 0.5)) * 255); } mx.putImageData(mi, 0, 0);
    const oc = document.createElement('canvas'); oc.width = OW; oc.height = OH; const ox = oc.getContext('2d'); ox.imageSmoothingQuality = 'high';
    const sx = (bx0 - pad) / k, sy = (by0 - pad) / k, sW = cw / k, sH = ch / k; ox.drawImage(src, sx, sy, sW, sH, 0, 0, OW, OH); ox.globalCompositeOperation = 'destination-in'; ox.drawImage(mc, bx0 - pad, by0 - pad, cw, ch, 0, 0, OW, OH); ox.globalCompositeOperation = 'source-over';
    return { canvas: oc, w: OW, h: OH, sure, why, frac, fit, touch, rag: r.rag, way: r === tight ? 'tight' : 'wide', colours: seen ? seen.cols : null, striped: !!(seen && seen.striped) };
  }
  /* ---- what kind of garment a cut-out is ----
     A small network reads the outline (12 x 12), a small grey picture (6 x 6) and how tall the cut-out is for its width.
     It learned from 3,068 open photos of single garments (clothing-dataset-small, public domain) and was tested on 372 other photos of the same set.
     On cut-outs that the page is sure of, it names the kind right for 84 of 100 photos. When it is at least 60 % sure, it speaks for 63 of 100 photos and is right for 93 of those.
     So the page uses the answer only when the network is sure, and says that it is a guess. */
  const NET = {"labels":["dress","hat","longsleeve","outwear","pants","shirt","shoes","shorts","skirt","t-shirt"],"hid":48,"s":[0.0173043,0.00577717,0.01278836,0.00182907],"w":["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","0fQb+eHsfz+P+Q=="]};
  const KMAP = { dress: ['dress', 'knee', 'short', ''], longsleeve: ['top', 'hip', 'long', ''], shirt: ['top', 'hip', 'long', 'shirt'], 't-shirt': ['top', 'hip', 'short', ''], outwear: ['layer', 'hip', 'long', ''], pants: ['trousers', 'full', 'none', ''], shorts: ['trousers', 'short', 'none', ''], shoes: ['shoes', 'low', 'none', ''], skirt: ['skirt', 'knee', 'none', ''], hat: ['other', '', '', ''] };
  let netW = null;
  function kindOf(cv) {
    try {
      if (!cv || cv.width < 8 || cv.height < 8) return null;
      if (!netW) netW = NET.w.map((b, i) => { const bin = atob(b), a = new Float32Array(bin.length); for (let k = 0; k < bin.length; k++) { const v = bin.charCodeAt(k); a[k] = (v > 127 ? v - 256 : v) * NET.s[i]; } return a; });
      const k = Math.min(1, 120 / Math.max(cv.width, cv.height)), a = document.createElement('canvas'); a.width = Math.max(4, Math.round(cv.width * k)); a.height = Math.max(4, Math.round(cv.height * k)); const ag = a.getContext('2d'); ag.imageSmoothingQuality = 'high'; ag.drawImage(cv, 0, 0, a.width, a.height);
      const small = (n, grey) => { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(a, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data, o = new Float32Array(n * n); for (let i = 0; i < n * n; i++) { const al = d[i * 4 + 3]; o[i] = (grey ? Math.round((0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) * al / 255) : al) / 255; } return o; };
      const pool = (src, n) => { const h = n / 2, o = new Float32Array(h * h); for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) o[y * h + x] = (src[2 * y * n + 2 * x] + src[2 * y * n + 2 * x + 1] + src[(2 * y + 1) * n + 2 * x] + src[(2 * y + 1) * n + 2 * x + 1]) / 4; return o; };
      const m = pool(small(24, false), 24), g = pool(small(12, true), 12), asp = cv.height / cv.width, X = new Float32Array(m.length + g.length + 1); X.set(m); X.set(g, m.length); X[X.length - 1] = Math.max(-1.2, Math.min(1.2, Math.log(asp)));
      const D = X.length, Hn = NET.hid, K = NET.labels.length, W1 = netW[0], b1 = netW[1], W2 = netW[2], b2 = netW[3]; if (W1.length !== D * Hn) return null;
      const h = new Float32Array(Hn); for (let j = 0; j < Hn; j++) { let t = b1[j]; for (let i = 0; i < D; i++) t += X[i] * W1[i * Hn + j]; h[j] = t > 0 ? t : 0; }
      const z = new Float32Array(K); let zm = -1e9; for (let c = 0; c < K; c++) { let t = b2[c]; for (let j = 0; j < Hn; j++) t += h[j] * W2[j * K + c]; z[c] = t; if (t > zm) zm = t; } let sum = 0; for (let c = 0; c < K; c++) { z[c] = Math.exp(z[c] - zm); sum += z[c]; }
      /* the kinds of the page: three of the classes are tops, two are trousers */
      const byKind = {}; let best = null; for (let c = 0; c < K; c++) { const p = z[c] / sum, mp = KMAP[NET.labels[c]]; if (!mp) continue; const q = byKind[mp[0]] = byKind[mp[0]] || { p: 0, top: 0, map: mp }; q.p += p; if (p > q.top) { q.top = p; q.map = mp; } } Object.keys(byKind).forEach(key => { if (!best || byKind[key].p > best.p) best = byKind[key]; });
      if (!best) return null; const mp = best.map; let hem = mp[1]; if (mp[0] === 'dress') hem = asp > 2.2 ? 'calf' : 'knee'; if (mp[0] === 'skirt') hem = asp > 1.3 ? 'calf' : 'knee'; if (mp[0] === 'layer') hem = asp > 1.5 ? 'thigh' : 'hip';
      return { kind: mp[0], hem, sleeve: mp[2], cut: mp[3], p: Math.round(best.p * 100) / 100 };
    } catch (e) { return null; }
  }
  window.SB = { flat, board, cutout, kindOf };
})();

