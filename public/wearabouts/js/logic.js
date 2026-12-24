/* PART 2 of 9: logic. Colour and measurement arithmetic, checks of saved data. Nothing here draws. */
/* What the page knows: colour arithmetic, Wada's dictionary, how a cloth reads beside a skin, the closet, the figure's lines. Nothing here draws. */
(function () {
  'use strict';
  const cl = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---- colour arithmetic ---- */
  function rgbLab(r, g, b) {
    const c = [r, g, b].map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    const x = (c[0] * 0.4124 + c[1] * 0.3576 + c[2] * 0.1805) / 0.95047, y = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722, z = (c[0] * 0.0193 + c[1] * 0.1192 + c[2] * 0.9505) / 1.08883;
    const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
  }
  const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const hexLab = h => { const c = hexRgb(h); return rgbLab(c[0], c[1], c[2]); };
  const rgbHex = (r, g, b) => '#' + [r, g, b].map(v => cl(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');
  const dE = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const labRgb = lab => { const fy = (lab[0] + 16) / 116, fx = fy + lab[1] / 500, fz = fy - lab[2] / 200, g = t => t > 0.206893 ? t * t * t : (t - 16 / 116) / 7.787,
    X = 0.95047 * g(fx), Y = g(fy), Z = 1.08883 * g(fz), lin = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.2040 * Y + 1.0570 * Z];
    return lin.map(v => v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055); };
  const lchLab = c => [c[0], c[1] * Math.cos(c[2] * Math.PI / 180), c[1] * Math.sin(c[2] * Math.PI / 180)];
  const labLch = l => [l[0], Math.hypot(l[1], l[2]), (Math.atan2(l[2], l[1]) * 180 / Math.PI + 360) % 360];
  const inGamut = c => labRgb(lchLab(c)).every(v => v >= -0.002 && v <= 1.002);
  /* a colour the screen cannot show is brought in by lowering its strength, never by changing its hue */
  function lchHex(c) { let C = c[1]; if (!inGamut([c[0], C, c[2]])) { let lo = 0, hi = C; for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (inGamut([c[0], mid, c[2]])) lo = mid; else hi = mid; } C = lo; }
    const r = labRgb(lchLab([c[0], C, c[2]])); return rgbHex(r[0] * 255, r[1] * 255, r[2] * 255); }
  const labHex = lab => lchHex(labLch(lab));
  /* one colour on its way to another, through Lab so it never greys or brightens on the way */
  const mixHex = (a, b, t) => { const A = hexLab(a), B = hexLab(b); return labHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]); };
  /* black or white ink, whichever shows on this colour */
  const inkOn = hex => hexLab(hex)[0] > 58 ? '#000000' : '#ffffff';

  /* ---- Wada's dictionary ---- */
  const W = {}, COMBO = {}, WLIST = [];
  WADA.forEach(([name, hex, combos], i) => { const o = { name, hex, combos, lab: hexLab(hex), no: i + 1 }; W[name] = o; WLIST.push(o); combos.forEach(k => (COMBO[k] = COMBO[k] || []).push(name)); });
  /* the plain colours of city clothes. Wada's dictionary has no true camel, charcoal or denim blue. They have names and can be kept, but they are not in the colour chart */
  const CLOTH = [['Ivory', '#efe9dc'], ['Cream', '#e7dcc6'], ['Stone', '#cbc2b0'], ['Camel', '#b88f5f'], ['Tan', '#a0744a'], ['Chocolate', '#3d2b22'], ['Charcoal', '#2e3035'], ['Grey', '#7b7c80'], ['Light grey', '#b8b9bb'], ['Navy', '#1b2741'], ['Denim blue', '#4a6892'], ['Light denim', '#8fa8c3'], ['Army green', '#53553a'], ['Burgundy', '#5c1a27']]
    .map(([name, hex]) => (W[name] = { name, hex, combos: [], lab: hexLab(hex), no: 0, cloth: true }));
  function nearestWada(lab) { let best = WLIST[0], bd = 1e9; WLIST.forEach(w => { const d = dE(lab, w.lab); if (d < bd) { bd = d; best = w; } }); return { w: best, d: bd }; }
  /* the chart: greys first from light to dark, then round the colour wheel, each hue from light to dark */
  const CHART = WLIST.map(w => { const C = Math.hypot(w.lab[1], w.lab[2]), H = (Math.atan2(w.lab[2], w.lab[1]) * 180 / Math.PI + 360) % 360; return { w, grey: C < 11, bin: Math.floor(((H + 15) % 360) / 30) }; })
    .sort((a, b) => (a.grey ? -1 : a.bin) - (b.grey ? -1 : b.bin) || b.w.lab[0] - a.w.lab[0]).map(x => x.w);

  /* ---- the skin ---- */
  const ITA_BANDS = [[55, 'Very light'], [41, 'Light'], [28, 'Medium'], [10, 'Medium dark'], [-30, 'Dark'], [-1e9, 'Very dark']];
  const hueOf = (a, b) => (Math.atan2(b, a) * 180 / Math.PI + 360) % 360;
  /* a step with no edge: 0 below 0, 1 above 1, and a smooth rise between. The limits inside the colour score are of this kind, so that a small change of a number cannot turn a result over */
  const smooth = t => { t = cl(t, 0, 1); return t * t * (3 - 2 * t); };
  /* The middle between red and yellow, as a hue angle. Deep skins are redder as a group, so the middle is lower for them:
     56 degrees for a skin of L* 52 or lighter, 50 degrees for L* 26 or darker, a smooth change between. (From memory of published skin measurements; not yet checked against data.) */
  const leanMid = L => 56 - 6 * smooth((52 - L) / 26);
  /* which way the skin leans: +1 clearly more yellow than the middle, -1 clearly more red, 0 in the middle or when the skin has little colour of its own.
     The angle is signed, so a skin with a blue cast in a photo counts as red, not as yellow. */
  const skinLean = sk => cl((Math.atan2(sk[2], sk[1]) * 180 / Math.PI - leanMid(sk[0])) / 14, -1, 1) * Math.min(1, Math.hypot(sk[1], sk[2]) / 20);
  /* The words use the same measure as the rule. A deep skin is never called pink: the word is red. */
  function skinWords(hex) { const lab = hexLab(hex), ita = Math.atan2(lab[0] - 50, lab[2]) * 180 / Math.PI, hue = Math.atan2(lab[2], lab[1]) * 180 / Math.PI, g = skinLean(lab), deep = lab[0] < 60;
    return { tone: ITA_BANDS.find(b => ita > b[0])[1], lean: g <= -0.45 ? (deep ? 'coolDeep' : 'cool') : g >= 0.45 ? 'warm' : deep ? 'neutralDeep' : 'neutral', g, ita: Math.round(ita), L: lab[0], a: lab[1], b: lab[2], hue }; }
  const famOf = lab => { const C = Math.hypot(lab[1], lab[2]), h = hueOf(lab[1], lab[2]); return C < 9 ? 'neutral' : h >= 292 && h < 335 ? 'violet' : h >= 335 || h < 45 ? 'red' : h < 110 ? 'yellow' : h < 200 ? 'green' : 'blue'; };
  /* ---- the rest of a colouring ----
     A skin is not seen alone. Hair, eyes and lips set how much contrast and how much colour a person already carries,
     and a cloth that repeats one of them looks as if it belongs. None of this sees the shape of a face: it is a first sorting. */
  const TONES = {
    hair: [['#17120f', 'Black'], ['#2b1d16', 'Dark brown'], ['#4b3222', 'Brown'], ['#6f4e31', 'Light brown'], ['#93703f', 'Dark blond'], ['#c19a5b', 'Blond'], ['#dcc38c', 'Pale blond'], ['#7b3219', 'Auburn'], ['#b25a2b', 'Copper'], ['#8d8d8b', 'Grey'], ['#d9d7d0', 'White']],
    eyes: [['#2a1a12', 'Dark brown'], ['#573a22', 'Brown'], ['#8b6832', 'Amber'], ['#7b7a48', 'Hazel'], ['#5c7c58', 'Green'], ['#6e8c9c', 'Blue-grey'], ['#4c7cb0', 'Blue'], ['#7d8388', 'Grey']],
    lips: [['#e2a59b', 'Pale rose'], ['#d38a85', 'Rose'], ['#c47170', 'Deep rose'], ['#bb6a55', 'Terracotta'], ['#a15250', 'Brick rose'], ['#8c4a4c', 'Mauve'], ['#723839', 'Plum'], ['#59292b', 'Deep plum']]
  };
  const PATCH_K = { hair: 1, eyes: 0.42, lips: 0.6 };
  const TONE_KEYS = ['hair', 'eyes', 'lips'], okHex = h => typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h);
  const toneName = (k, hex) => { if (!TONES[k] || !okHex(hex)) return ''; const l = hexLab(hex); let best = '', bd = 1e9; TONES[k].forEach(t => { const d = dE(l, hexLab(t[0])); if (d < bd) { bd = d; best = t[1]; } }); return best; };
  const cleanTone = t => { const o = {}; if (t && typeof t === 'object') TONE_KEYS.forEach(k => { if (okHex(t[k])) o[k] = t[k].toLowerCase(); }); return o; };
  function colouring(skinHex, tone) {
    const t = cleanTone(tone), parts = (okHex(skinHex) ? [{ k: 'skin', hex: skinHex }] : []).concat(TONE_KEYS.filter(k => t[k]).map(k => ({ k, hex: t[k] }))).map(p => { const lab = hexLab(p.hex); return Object.assign(p, { lab, L: lab[0], C: Math.hypot(lab[1], lab[2]) }); });
    const sk = parts[0] && parts[0].k === 'skin' ? parts[0] : null, rest = parts.filter(p => p.k !== 'skin'); let contrast = null, by = '';
    if (sk) rest.forEach(p => { if (p.k !== 'lips' && (contrast == null || Math.abs(p.L - sk.L) > contrast)) { contrast = Math.abs(p.L - sk.L); by = p.k; } });
    return { parts, key: parts.map(p => p.k[0] + p.hex).join(''), contrast, by, level: contrast == null ? '' : contrast < 30 ? 'low' : contrast < 55 ? 'medium' : 'high', strength: rest.length ? Math.max.apply(null, rest.map(p => p.C)) : null, full: rest.length === TONE_KEYS.length };
  }
  const LEVEL = { low: 'low contrast', medium: 'medium contrast', high: 'strong contrast' }, LEAN = { cool: 'slightly pink', warm: 'slightly yellow', neutral: 'neither yellow nor pink', coolDeep: 'slightly red', neutralDeep: 'neither yellow nor red' };
  const colWords = col => !col || !col.level ? '' : cap1(LEVEL[col.level]) + ' between ' + col.by + ' and skin';
  /* a cloth repeats a feature when it shares its hue, or, for a feature with little colour of its own, its depth */
  function nuance(e, col, lab) {
    if (!col || col.parts.length < 2 || e.s === -1) return e;
    const L = lab[0], C = Math.hypot(lab[1], lab[2]), h = hueOf(lab[1], lab[2]); let echo = null;
    col.parts.forEach(p => { if (p.k === 'skin') return; const dh = Math.abs(((h - hueOf(p.lab[1], p.lab[2]) + 540) % 360) - 180), d = dE(lab, p.lab);
      const lip = p.k === 'lips', near = p.C >= 12 ? C >= (lip ? 20 : 10) && dh <= (lip ? 15 : 22) && Math.abs(L - p.L) <= (lip ? 22 : 32) : Math.abs(L - p.L) <= 14 && C <= 26 && (C < 12 || dh <= 40);
      if (near && (!echo || d < echo.d)) echo = { k: p.k, d }; });
    const fit = col.contrast == null ? null : cl(1 - Math.abs(e.dL - col.contrast) / 34, 0, 1), step = col.contrast == null ? 0 : e.dL - col.contrast;
    return Object.assign(e, { s: e.s + (echo ? 0.08 : 0) + (fit == null ? 0 : 0.12 * (fit - 0.5)), echo, fit, own: col.contrast,
      more: echo ? 'Close to the ' + (echo.k === 'lips' ? 'lip' : echo.k === 'eyes' ? 'eye' : 'hair') + ' colour' : fit != null && fit >= 0.75 ? 'Differs from the skin about as much as the ' + (col.by === 'eyes' ? 'eyes do' : 'hair does') : '', moreK: echo ? echo.k : fit != null && fit >= 0.75 ? col.by : '', step, by: col.by });
  }
  /* After Chevreul: a cloth pushes the look of the skin toward the cloth's opposite colour. That is the effect, and `why` says it.
     Whether the push helps is this page's own rule, and it is a small part of the score:
     a skin that is clearly more yellow than the middle gains from a push toward red (a green cloth) and loses from a push toward yellow-green (a violet, red or blue cloth);
     a skin that is clearly more red gains and loses the other way round; for a skin in the middle the hue of the cloth counts for nothing.
     So no hue is good for every skin and no hue is ruled out for every skin. The larger parts of the score are things the page can measure with more certainty:
     how different the cloth is from the skin, how different it is in depth, and whether it is stronger than this colouring carries.
     s is the whole score. sep, dep, hue and plain add to it; pen takes from it. fx = hue + plain is kept for the code that used it. */
  const RULE = { GOOD: 0.58, NO: 0.15, LEAN: 0.10, PLAIN: 0.12 };
  function clothEffect(sk, lab, col) {
    const L = lab[0], C = Math.hypot(lab[1], lab[2]), d = dE(sk, lab), k = Math.min(1, C / 30), g = skinLean(sk), fam = famOf(lab), step = L - sk[0];
    /* a deeper skin carries a stronger colour, and so does a vivid eye or lip. Hair, eyes or lips with little colour lower the limit only when all three are known:
       what the page has not seen cannot count against a colour */
    const tol = 30 + 12 * cl((75 - sk[0]) / 40, 0, 1) + (col && col.strength != null ? cl((col.strength - 24) * 0.3, col.full ? -5 : 0, 8) : 0);
    if (d < 15) return { s: -1, fx: 0, hue: 0, plain: 0, sep: 0, dep: 0, pen: 0, fam, d, dL: Math.abs(step), C, tol, why: 'Almost the same colour as the skin' };
    /* the effect in words. It depends on the cloth only, never on the verdict. A pale or greyed colour does the same thing, less. Pink is a word for a light skin; for a deeper skin the word is red */
    const soft = C < 17 ? 'a little ' : '', rosy = sk[0] < 60 ? 'red' : 'pink';
    const why = fam === 'neutral' ? (step <= -34 ? 'Much darker than the skin' : step < -12 ? 'Darker than the skin' : step >= 34 ? 'Much lighter than the skin' : step > 12 ? 'Lighter than the skin' : sk[0] < 60 ? 'About as dark as the skin' : 'About as light as the skin')
      : 'Can make the skin look ' + soft + (fam === 'violet' ? 'more yellow and less ' + rosy : fam === 'red' ? 'less ' + rosy : fam === 'yellow' ? 'less yellow' : fam === 'green' ? (rosy === 'red' ? 'redder' : 'pinker') : 'more yellow');
    /* the hue part. turn is +1 when the cloth pushes the look of the skin toward red (a green cloth) and -1 when it pushes it toward yellow-green (a violet cloth); it changes smoothly round the colour wheel.
       A stronger cloth pushes more (k). A very dark cloth pushes about half as much. */
    const turn = Math.sin((hueOf(lab[1], lab[2]) - leanMid(sk[0])) * Math.PI / 180);
    const hue = RULE.LEAN * k * (0.5 + 0.5 * smooth((L - 22) / 20)) * g * turn;
    /* plain white, black and dark grey are steady beside most skins. The amount fades as the cloth takes on colour or moves toward a middle grey; black counts less beside a very light skin */
    const plain = RULE.PLAIN * (1 - smooth((C - 5) / 10)) * Math.max(smooth((40 - L) / 10) * (1 - 0.67 * smooth((sk[0] - 80) / 10)), smooth((L - 75) / 10));
    const sep = 0.5 * Math.min(1, d / 36), dep = 0.2 * Math.min(1, Math.abs(step) / 34), pen = 0.5 * Math.max(0, (C - tol) / 40);
    return nuance({ s: sep + dep + hue + plain - pen, fx: hue + plain, hue, plain, sep, dep, pen, fam, d, dL: Math.abs(step), C, tol, why }, col, lab);
  }
  /* the job a colour does in a closet: a white, a dark, a neutral, or a colour */
  const slotOf = lab => { const L = lab[0], C = Math.hypot(lab[1], lab[2]), h = hueOf(lab[1], lab[2]); return L >= 83 && C <= 28 && (C < 9 || (h >= 60 && h <= 105)) ? 'White' : L <= 31 && C <= 23.5 ? 'Dark' : C <= 12 || (C <= 23 && (h <= 115 || h >= 345)) ? 'Neutral' : 'Colour'; };
  /* The verdict comes from the whole score and from nothing else. Good asks for a clear difference from the skin, a step in depth and a strength within the limit;
     the bar is 0.58 of the 0.70 that those three can give, so that the page still says "good" to about 45 colours in 100, as it did when it ruled out whole hues */
  const isGood = o => o.s >= RULE.GOOD;
  /* The sentence beside a verdict is the reason for the verdict, not the effect. For a good colour: the hue, when the hue helped; if not, the plain reason.
     For the others: the part of the score that lost the most. The effect of the cloth on the look of the skin stays in `why` and can be shown as its own sentence */
  const whyGood = e => e.fam === 'neutral' || e.hue >= 0.03 ? e.why : 'Clearly different from the skin, and not too strong';
  const whyNot = e => e.s === -1 ? 'Almost the same colour as the skin' : [[0.5 - e.sep, 'Not very different from the skin colour'], [0.2 - e.dep, 'Not much lighter or darker than the skin'],
    [e.pen, e.pen >= 0.1 ? 'Very strong. People may notice the colour before the face' : 'A strong colour'], [-e.hue, e.why],
    [e.fit == null ? 0 : 0.12 * (0.5 - e.fit), 'Differs from the skin ' + (e.step > 0 ? 'more' : 'less') + ' than the ' + (e.by === 'eyes' ? 'eyes do' : 'hair does')]].sort((a, b) => b[0] - a[0])[0][1];
  const reasonOf = e => isGood(e) ? whyGood(e) : whyNot(e);
  const verdictOf = o => isGood(o) ? 'yes' : o.s < RULE.NO ? 'no' : 'care';
  const VERDICT = { yes: 'Good near the face', care: 'OK near the face', no: 'Not good near the face' };
  /* r93: the same verdict in softer words, for a card: what the colour does next to the skin. A good colour complements it. A colour that is close to the skin
     blends with it (or washes it out). A strong colour contrasts with it. e: { v, reason } */
  const softOf = (e, mine) => { const v = e.v, r = e.reason || '', c = mine ? 'your complexion' : 'the complexion';
    if (v === 'yes') return 'Complements ' + c;
    if (/^(Almost the same|Not very different|Not much lighter)/.test(r)) return (v === 'no' ? 'Washes out ' : 'Blends with ') + c;
    if (/^(Very strong|A strong colour)/.test(r)) return (v === 'no' ? 'Contrasts strongly with ' : 'Contrasts with ') + c;
    return (v === 'no' ? 'Not the best with ' : 'Fine with ') + c; };
  const palCache = {};
  /* the palette a skin asks for: what to wear near the face, and what to keep lower down */
  function complexion(hex, tone) {
    const col = colouring(hex, tone), ck = col.key; if (palCache[ck]) return palCache[ck]; const sk = hexLab(hex), all = WLIST.map(w => Object.assign({ w, slot: slotOf(w.lab) }, clothEffect(sk, w.lab, col))).sort((x, y) => y.s - x.s), near = [], away = [];
    const far = (list, w, d) => list.every(o => dE(o.w.lab, w.lab) > d), fams = {};
    ['White', 'Dark', 'Neutral'].forEach(sl => { const o = all.find(x => x.slot === sl && isGood(x)); if (o) near.push(o); });
    all.forEach(o => { if (near.length < 6 && o.slot === 'Colour' && isGood(o) && !fams[o.fam] && far(near, o.w, 20)) { fams[o.fam] = 1; near.push(o); } });
    const close = all.filter(o => o.s === -1).sort((x, y) => dE(sk, x.w.lab) - dE(sk, y.w.lab))[0]; if (close) away.push(close);
    all.slice().reverse().forEach(o => { if (away.length < 3 && o.s > -1 && verdictOf(o) === 'no' && far(away, o.w, 20) && away.every(x => x.fam !== o.fam)) away.push(o); });
    const by = {}; all.forEach(o => by[o.w.name] = o);
    return (palCache[ck] = { near, away, all, by, col });
  }
  /* a wider list of good colours, for a helper that chooses clothes: the palette, then the best good colours of each hue family in turn, so that no family is left out by the length of the list */
  function goodSpread(pal, n) { const out = pal.near.slice(), fams = ['red', 'yellow', 'green', 'blue', 'violet', 'neutral'];
    for (let round = 0; round < 3; round++) fams.forEach(f => { if (out.length >= n) return; const o = pal.all.find(x => x.fam === f && isGood(x) && out.indexOf(x) < 0 && out.every(y => dE(y.w.lab, x.w.lab) > 14)); if (o) out.push(o); });
    return out; }
  const readCloth = (skinHex, clothHex, tone) => { const e = clothEffect(hexLab(skinHex), hexLab(clothHex), tone ? colouring(skinHex, tone) : null); return Object.assign(e, { v: verdictOf(e), reason: reasonOf(e) }); };

  /* ---- any colour, by three numbers ----
     h: the hue, in degrees round the colour wheel. l: lightness (L*), 100 is white and 3 is black.
     s: strength, 0 is grey and 1 is the strongest colour a screen can show at this hue and lightness. So every position of the three sliders is a colour the screen shows truly.
     For each slider the page finds the parts that are good near this face while the other two numbers stay as they are. The ends of those parts are the pins. */
  const DIAL = { L0: 100, L1: 3, N: 73 };
  const maxC = (L, h) => { if (inGamut([L, 134, h])) return 134; let lo = 0, hi = 134; for (let i = 0; i < 13; i++) { const mid = (lo + hi) / 2; if (inGamut([L, mid, h])) lo = mid; else hi = mid; } return lo; };
  const dialAt = (m, ax, t) => ax === 'h' ? { h: (360 * t) % 360, l: m.l, s: m.s } : ax === 'l' ? { h: m.h, l: DIAL.L0 + (DIAL.L1 - DIAL.L0) * t, s: m.s } : { h: m.h, l: m.l, s: t };
  const dialT = (m, ax) => ax === 'h' ? (((m.h % 360) + 360) % 360) / 360 : ax === 'l' ? (DIAL.L0 - m.l) / (DIAL.L0 - DIAL.L1) : m.s;
  const dialLab = m => lchLab([m.l, m.s * maxC(m.l, m.h), m.h]);
  const dialHex = m => { const r = labRgb(dialLab(m)); return rgbHex(r[0] * 255, r[1] * 255, r[2] * 255); };
  /* the three numbers of a given colour. A grey has no hue of its own: it keeps the hue the slider had */
  const dialOf = (hex, was) => { const c = labLch(hexLab(hex)), l = cl(c[0], DIAL.L1, DIAL.L0), h = c[1] < 2.5 && was ? was.h : c[2], mc = maxC(l, h); return { h, l, s: mc > 0.5 ? cl(c[1] / mc, 0, 1) : 0 }; };
  function dialRanges(sk, col, m, ax) {
    const N = DIAL.N, good = t => isGood(clothEffect(sk, dialLab(dialAt(m, ax, t)), col)), g = [], stops = [];
    for (let i = 0; i < N; i++) { const t = i / (N - 1), lab = dialLab(dialAt(m, ax, t)), r = labRgb(lab); g.push(isGood(clothEffect(sk, lab, col))); stops.push(rgbHex(r[0] * 255, r[1] * 255, r[2] * 255)); }
    const edge = i => { let lo = i / (N - 1), hi = (i + 1) / (N - 1); for (let k = 0; k < 7; k++) { const mid = (lo + hi) / 2; if (good(mid) === g[i]) lo = mid; else hi = mid; } return (lo + hi) / 2; };
    const runs = []; let start = g[0] ? 0 : null;
    for (let i = 0; i < N - 1; i++) if (g[i] !== g[i + 1]) { const e = edge(i); if (g[i]) { runs.push([start, e]); start = null; } else start = e; }
    if (start != null) runs.push([start, 1]);
    /* a gap or a piece of one or two pixels would only make the pins jump: a gap under 1.2 in 100 is closed, a piece under 0.8 in 100 is left out */
    const out = []; runs.forEach(r => { const p = out[out.length - 1]; if (p && r[0] - p[1] < 0.012) p[1] = r[1]; else out.push(r.slice()); });
    return { good: out.filter(r => r[1] - r[0] >= 0.008), stops };
  }
  /* a plain name for any colour: how light, how strong, which hue. Brown, beige and pink are hues to the eye, so they have their own words */
  function plainName(lab) {
    const L = lab[0], C = Math.hypot(lab[1], lab[2]), h = hueOf(lab[1], lab[2]);
    if (C < 6) return L >= 92 ? 'White' : L >= 70 ? 'Light grey' : L >= 40 ? 'Grey' : L >= 17 ? 'Dark grey' : 'Black';
    const mc = Math.max(1, maxC(L, h)), rel = C / mc; let hue, own = false;
    if (h >= 40 && h < 100 && L < 60 && C < 52 && !(h >= 86 && C > 30)) { hue = 'brown'; own = true; }
    else if (h >= 45 && h < 100 && L >= 72 && C < 26) { hue = 'beige'; own = true; }
    else if ((h >= 335 || h < 40) && L >= 62) hue = 'pink';
    else hue = h >= 345 || h < 42 ? 'red' : h < 76 ? 'orange' : h < 108 ? 'yellow' : h < 125 ? 'yellow-green' : h < 168 ? 'green' : h < 222 ? 'blue-green' : h < 292 ? 'blue' : h < 328 ? 'purple' : 'pink-purple';
    const light = L >= 84 ? 'very light ' : L >= 68 ? 'light ' : L >= 38 ? '' : L >= 20 ? 'dark ' : 'very dark ';
    const strong = own ? '' : rel < 0.3 || C < 16 ? 'greyish ' : rel > 0.82 && C > 45 ? 'strong ' : '';
    const lw = hue === 'yellow' && L >= 84 ? 'light ' : hue === 'pink' && L >= 68 ? (L >= 84 ? 'light ' : '') : light;
    return cap1(strong === 'strong ' ? strong + lw + hue : lw + strong + hue);
  }
  /* everything the three sliders show for one position */
  function dialRead(skinHex, tone, m) {
    const sk = hexLab(skinHex), col = tone ? colouring(skinHex, tone) : null, lab = dialLab(m), e = clothEffect(sk, lab, col);
    return { hex: dialHex(m), lab, name: plainName(lab), e: Object.assign(e, { v: verdictOf(e), reason: reasonOf(e) }), t: { h: dialT(m, 'h'), l: dialT(m, 'l'), s: dialT(m, 's') }, h: dialRanges(sk, col, m, 'h'), l: dialRanges(sk, col, m, 'l'), s: dialRanges(sk, col, m, 's') };
  }

  /* ---- chest, waist and hips from height and weight, and from widths on a photo ----
     The numbers were fitted on 2,018 measured people and checked on 400 other people who were photographed in ordinary rooms (the BodyM data of Amazon, CC BY-NC 4.0).
     From height and weight: for 1 person in 2 each estimate is within 3 cm, for 9 in 10 within 7 cm.
     From a width on a front photo alone: within 5 cm for 1 person in 2. A body is not an ellipse: its girth is 3.2 (chest), 3.1 (waist) and 2.75 (hips) times its width from the front.
     With both, the two estimates are joined; the photo counts for a fifth to a third. Shoulders: the data measures between the two shoulder bones; this page measures to the outside edges, about 4 cm more. */
  const BODYFIT0 = { shoulders: { hw: [-0.67, 21.5622, 0.1536] }, bust: { hw: [-9.4181, 160.7864, 0.0302], mult: 3.2, join: 0.2 }, waist: { hw: [-35.7936, 189.6671, 0.0034], mult: 3.1, join: 0.3 }, hip: { hw: [21.9282, 145.6276, -0.0889], mult: 2.75, join: 0.25 } };
  /* o: { height (cm), weight (kg, or nothing), widths: { shoulders, bust, waist, hip } in cm from a front photo (or nothing) }. A value that cannot be estimated is null. */
  /* the same from height and weight for men: fitted on the 4,082 men of ANSUR II. Half of them are within 1 cm (shoulders), 2.5 (chest), 3.5 (waist) and 2 (hips) */
  const BODYFITM = { shoulders: { hw: [10.4004, 14.5381, 0.1199] }, bust: { hw: [-3.5036, 154.9283, 0.0094], mult: 3.2, join: 0.2 }, waist: { hw: [-34.1899, 197.4132, -0.0514], mult: 3.1, join: 0.3 }, hip: { hw: [-11.0163, 132.7954, 0.1175], mult: 2.75, join: 0.25 } };
  function bodyFrom(o) { const BODYFIT = (o.sex || (window.SK && window.SK.man ? 'm' : 'w')) === 'm' ? BODYFITM : BODYFIT0, H = +o.height, r = +o.weight > 0 ? Math.sqrt(o.weight / H) : null, out = { height: H };
    Object.keys(BODYFIT).forEach(id => { const f = BODYFIT[id], hw = r != null ? f.hw[0] + f.hw[1] * r + f.hw[2] * H : null, w = o.widths && o.widths[id] > 0 ? o.widths[id] : null, ph = w == null ? null : id === 'shoulders' ? w : w * f.mult;
      out[id] = id === 'shoulders' ? (ph != null ? ph : hw) : ph != null && hw != null ? f.join * ph + (1 - f.join) * hw : ph != null ? ph : hw; });
    return out; }

  /* ---- the skin log: readings kept as numbers and a chip, never as photographs ---- */
  const dayMs = 864e5, isoDay = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const today = () => isoDay(new Date());
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayWords = iso => { const p = iso.split('-'); return (+p[2]) + ' ' + MONTHS[+p[1] - 1]; };
  /* an invented log for an example: sixteen weeks, a spell of sun, one flare of redness that settles */
  /* Four invented logs, one per example. Each row is a reading: days ago, then how far it sits from today's skin in
     L*, a*, b*, how uneven the patch was, and the note written that day. */
  const STORIES = [
    [[112, 0.6, -0.4, 0.2, 1.3, 'First entry. By the window, in the morning, with white paper.'], [98, 0.3, 0.2, 0.0, 1.4, ''], [84, -0.4, 2.1, 0.3, 2.2, 'A week of cold wind. My cheeks hurt.'], [70, -0.9, 4.3, 0.5, 3.4, 'I tried a new acid toner. My skin is redder.'], [57, -0.7, 3.6, 0.4, 3.1, 'I stopped the toner. Only moisturiser now.'], [43, -0.3, 2.0, 0.2, 2.3, ''], [29, 0.0, 0.9, 0.1, 1.7, 'Less red.'], [15, 0.1, 0.3, 0.0, 1.4, ''], [2, 0, 0, 0, 1.2, 'The same as the first entry.']],
    [[112, 1.4, -0.5, -1.1, 1.5, 'First entry. By the window, in the morning, with white paper.'], [98, 0.6, -0.1, -0.3, 1.6, ''], [84, -1.8, 0.9, 1.6, 1.8, 'I am back from two weeks at the beach.'], [70, -3.1, 1.4, 2.4, 2.0, 'Still tanned. I use SPF 50 sunscreen every morning now.'], [57, -2.4, 1.0, 1.9, 1.8, ''], [43, -1.5, 0.6, 1.2, 1.6, 'The tan is fading.'], [29, -0.8, 0.3, 0.6, 1.5, ''], [15, -0.3, 0.1, 0.2, 1.4, ''], [2, 0, 0, 0, 1.4, 'Almost the same as before the holiday.']],
    [[112, -0.4, 0.3, 0.2, 2.1, 'First entry. Same lamp and white paper every time, at 8 pm.'], [98, -1.1, 0.9, 0.1, 3.6, 'Spots on my cheek.'], [84, -1.9, 1.3, -0.2, 4.4, 'The spots left dark marks.'], [70, -1.6, 1.0, -0.1, 4.0, 'I started azelaic acid at night.'], [57, -1.2, 0.8, 0.0, 3.3, ''], [43, -0.8, 0.5, 0.1, 2.7, 'The marks are lighter.'], [29, -0.4, 0.3, 0.0, 2.2, ''], [15, -0.2, 0.1, 0.0, 1.9, ''], [2, 0, 0, 0, 1.6, 'The most even entry so far.']],
    [[112, 1.9, -1.2, -2.3, 2.4, 'First entry. Dry and a little grey. The heating is on.'], [98, 2.2, -1.4, -2.6, 2.6, ''], [84, 1.7, -1.1, -2.0, 2.4, 'I changed to a thicker cream at night.'], [70, 1.1, -0.7, -1.3, 2.1, ''], [57, 0.7, -0.4, -0.8, 1.9, 'Less grey near my mouth.'], [43, 0.4, -0.2, -0.5, 1.7, ''], [29, 0.2, -0.1, -0.2, 1.6, 'I added a face oil.'], [15, 0.1, 0.0, -0.1, 1.5, ''], [2, 0, 0, 0, 1.4, 'My normal colour is back.']]
  ];
  function exampleLog(skinHex, i) {
    const base = hexLab(skinHex), now = new Date(), deep = cl((70 - base[0]) / 40, 0, 1), k = 1 - 0.25 * deep;
    return STORIES[i % STORIES.length].map((r, n, all) => ({ id: 'x' + n, at: isoDay(new Date(now.getTime() - r[0] * dayMs)), hex: n === all.length - 1 ? skinHex : labHex([base[0] + r[1] * 2.5 * k, base[1] + r[2] * 1.5 * k, base[2] + r[3] * 1.5 * k]), zone: 'cheek', even: +(r[4] * 2.5).toFixed(1), note: r[5], sample: true, w: 1 }));
  }
  /* the diary in words. Lighter or darker, redder or less red, more or less yellow, more or less even: no numbers */
  /* What a photo can show. Measured on real photos (the MST-E set: 1,385 photos of 19 people, used for measuring only): two photos of the same cheek, taken within
     20 seconds in the same light, differ by 5 in lightness for 1 pair in 2 and by more than 10 for 1 pair in 4; by 2 in redness and in yellowness (1 pair in 2);
     and by 1.5 in evenness (3 for 1 pair in 4). So the diary names a change only when it is larger than FLOOR.photo.
     With white paper in both photos the page corrects the light. FLOOR.paper is an estimate: it is not measured yet. */
  const FLOOR = { photo: { L: 10, a: 4, b: 4, dE: 12 }, paper: { L: 4, a: 2, b: 2, dE: 5 }, even: 3 };
  const floorOf = (a, b) => a && b && a.w && b.w ? FLOOR.paper : FLOOR.photo;
  const joinW = w => w.length > 1 ? w.slice(0, -1).join(', ') + ' and ' + w[w.length - 1] : w[0] || '';
  const stepW = (d, more, less, f) => Math.abs(d) < f ? null : (Math.abs(d) >= 2 * f ? 'much ' : '') + (d > 0 ? more : less);
  const evenStep = (a, b) => !(a.even > 0 && b.even > 0) ? null : a.even - b.even >= FLOOR.even ? 'less even' : b.even - a.even >= FLOOR.even ? 'more even' : null;
  const evenWord = v => !(v > 0) ? '' : v < 4.5 ? 'even' : v < 8 ? 'a little uneven' : 'uneven';
  /* how entry a differs from entry b */
  function cmpWords(a, b) { const A = hexLab(a.hex), B = hexLab(b.hex), f = floorOf(a, b); return joinW([stepW(A[0] - B[0], 'lighter', 'darker', f.L), stepW(A[1] - B[1], 'redder', 'less red', f.a), stepW(A[2] - B[2], 'more yellow', 'less yellow', f.b), evenStep(a, b)].filter(Boolean)); }
  /* the latest entry against the first, one phrase for each of the three lines the diary draws */
  function trendWords(log) { if (log.length < 2) return null; const a = log[0], z = log[log.length - 1], A = hexLab(a.hex), Z = hexLab(z.hex), f = floorOf(a, z);
    return { L: stepW(Z[0] - A[0], 'lighter', 'darker', f.L) || 'the same', R: stepW(Z[1] - A[1], 'redder', 'less red', f.a) || 'the same', E: evenStep(z, a) || 'the same' }; }
  /* the entry that differs most from the latest one, when the difference can be seen */
  function farEntry(log) { if (log.length < 3) return -1; const last = log[log.length - 1], z = hexLab(last.hex); let k = -1, best = 0; log.forEach((e, i) => { const d = dE(hexLab(e.hex), z); if (d >= floorOf(e, last).dE && d >= best) { best = d; k = i; } }); return k; }
  function logWords(log) {
    if (!log.length) return 'No entries yet.'; if (log.length === 1) return 'One entry. Add a second entry in the same light to see a change.';
    const last = log[log.length - 1], z = hexLab(last.hex), p = hexLab(log[log.length - 2].hex);
    let far = null; log.forEach(e => { const d = dE(hexLab(e.hex), z); if (!far || d > far.d) far = { e, d }; });
    const w = far && far.d >= floorOf(far.e, last).dE ? cmpWords(far.e, last) : '', peak = w ? 'The biggest difference from the latest entry was on ' + dayWords(far.e.at) + ': ' + w + '. ' : '', d = dE(z, p), fl = floorOf(last, log[log.length - 2]).dE;
    return peak + 'The last two entries ' + (d < fl ? 'look the same.' : d < 2 * fl ? 'are a little different.' : 'are clearly different.');
  }

  /* ---- a patch of a photograph, read on this device ---- */
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }, unlin = v => { v = cl(v, 0, 1); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)); };
  /* f: { src: 2d context, sw, sh, size }. The mean of a square patch, without its highlights and deepest shadows; and how even it is. */
  function patchMean(f, cx, cy, trim, k) {
    const s = Math.max(4, Math.round(f.size * (k || 1) * Math.min(f.sw, f.sh))), x0 = cl(Math.round(cx * f.sw - s / 2), 0, f.sw - s), y0 = cl(Math.round(cy * f.sh - s / 2), 0, f.sh - s), px = f.src.getImageData(x0, y0, s, s).data, rows = [];
    for (let i = 0; i < px.length; i += 4) { const r = lin(px[i]), g = lin(px[i + 1]), b = lin(px[i + 2]); rows.push([0.2126 * r + 0.7152 * g + 0.0722 * b, r, g, b, px[i], px[i + 1], px[i + 2]]); }
    rows.sort((p, q) => p[0] - q[0]); const a = trim ? Math.floor(rows.length * 0.2) : 0, z = trim ? Math.ceil(rows.length * 0.9) : rows.length, m = [0, 0, 0]; for (let i = a; i < z; i++) { m[0] += rows[i][1]; m[1] += rows[i][2]; m[2] += rows[i][3]; } const n = Math.max(1, z - a);
    const mean = [m[0] / n, m[1] / n, m[2] / n], ml = rgbLab(unlin(mean[0]), unlin(mean[1]), unlin(mean[2])); let sp = 0; for (let i = a; i < z; i++) sp += dE(ml, rgbLab(rows[i][4], rows[i][5], rows[i][6]));
    return { lin: mean, even: sp / n };
  }
  /* skin from a photo: the patch, corrected against a patch of white paper when one is in the frame */
  function readSkin(f) {
    const p = patchMean(f, f.cx, f.cy, true); let m = p.lin, whiteOk = false;
    if (f.white) { const w = patchMean(f, f.wx, f.wy, false).lin; whiteOk = w.every(v => v > 0.05); if (whiteOk) m = m.map((v, i) => v * 0.86 / w[i]); }
    const tone = {}; if (f.more && f.pts) TONE_KEYS.forEach(k => { let t = patchMean(f, f.pts[k][0], f.pts[k][1], true, PATCH_K[k]).lin; if (f.white && whiteOk) { const w = patchMean(f, f.wx, f.wy, false).lin; t = t.map((v, i) => Math.min(1, v * 0.86 / w[i])); } tone[k] = rgbHex(unlin(t[0]), unlin(t[1]), unlin(t[2])); });
    const hex = rgbHex(unlin(m[0]), unlin(m[1]), unlin(m[2]));
    /* dark: measured skin is almost never darker than L* 30, so a darker reading is a dark room. (On the test photos this is true for 2 in 100 photos in good light and for 57 in 100 in poor light.) */
    return { hex, even: +p.even.toFixed(1), whiteOk, tone, dark: !whiteOk && hexLab(hex)[0] < 30 };
  }
  /* cloth from a photo: up to three colours and their shares, each named by its nearest neighbour in Wada */
  function countCloth(bmp, ph) {
    const N = 44, cv = document.createElement('canvas'); cv.width = cv.height = N; const cx = cv.getContext('2d', { willReadFrequently: true });
    const side = Math.min(ph.w, ph.h) * ph.size, sx = cl(ph.cx * ph.w - side / 2, 0, ph.w - side), sy = cl(ph.cy * ph.h - side / 2, 0, ph.h - side);
    cx.drawImage(bmp, sx, sy, side, side, 0, 0, N, N); let data; try { data = cx.getImageData(0, 0, N, N).data; } catch (e) { return null; }
    const px = []; for (let i = 0; i < data.length; i += 4) px.push({ rgb: [data[i], data[i + 1], data[i + 2]], lab: rgbLab(data[i], data[i + 1], data[i + 2]) });
    const sorted = px.slice().sort((a, b) => a.lab[0] - b.lab[0]); let cents = [0.1, 0.37, 0.63, 0.9].map(q => sorted[Math.floor(q * (sorted.length - 1))].lab.slice()), groups = [];
    for (let it = 0; it < 10; it++) { groups = cents.map(() => []); px.forEach(p => { let bi = 0, bd = 1e9; cents.forEach((c, i) => { const d = dE(p.lab, c); if (d < bd) { bd = d; bi = i; } }); groups[bi].push(p); });
      cents = cents.map((c, i) => groups[i].length ? [0, 1, 2].map(j => groups[i].reduce((a, p) => a + p.lab[j], 0) / groups[i].length) : c); }
    let cs = groups.map((g, i) => ({ lab: cents[i], n: g.length, rgb: g.length ? [0, 1, 2].map(j => g.reduce((a, p) => a + p.rgb[j], 0) / g.length) : [0, 0, 0] })).filter(c => c.n);
    const merge = (a, b) => { const n = a.n + b.n; return { n, lab: [0, 1, 2].map(j => (a.lab[j] * a.n + b.lab[j] * b.n) / n), rgb: [0, 1, 2].map(j => (a.rgb[j] * a.n + b.rgb[j] * b.n) / n) }; };
    for (let again = true; again && cs.length > 1;) { again = false; let bi = -1, bj = -1, bd = 14; for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) { const d = dE(cs[i].lab, cs[j].lab); if (d < bd) { bd = d; bi = i; bj = j; } } if (bi >= 0) { cs[bi] = merge(cs[bi], cs[bj]); cs.splice(bj, 1); again = true; } }
    cs.sort((a, b) => b.n - a.n); cs = cs.filter((c, i) => i === 0 || c.n / px.length >= 0.06).slice(0, 3);
    const kept = cs.reduce((a, c) => a + c.n, 0), raw = cs.map(c => c.n / kept * 100), fl = raw.map(Math.floor); let rest = 100 - fl.reduce((a, b) => a + b, 0);
    raw.map((r, i) => [r - fl[i], i]).sort((a, b) => b[0] - a[0]).forEach(x => { if (rest > 0) { fl[x[1]]++; rest--; } });
    const out = []; cs.forEach((c, i) => { const nw = nearestWada(c.lab), same = out.find(o => o.n === nw.w.name); if (same) same.share += fl[i]; else out.push({ n: nw.w.name, hex: rgbHex(c.rgb[0], c.rgb[1], c.rgb[2]), share: fl[i] }); });
    return out;
  }

  /* ---- pieces ---- */
  const KINDS = [['top', 'Top'], ['skirt', 'Skirt'], ['trousers', 'Trousers'], ['dress', 'Dress'], ['layer', 'Jacket or coat'], ['shoes', 'Shoes'], ['bag', 'Bag'], ['hat', 'Hat or cap'], ['scarf', 'Scarf']];
  const HEMS = { top: [['cropped', 'Above the waist'], ['waist', 'Waist'], ['hip', 'Hip'], ['thigh', 'Thigh']], skirt: [['short', 'Mid-thigh'], ['knee', 'Knee'], ['calf', 'Calf'], ['ankle', 'Ankle']], dress: [['short', 'Mid-thigh'], ['knee', 'Knee'], ['calf', 'Calf'], ['ankle', 'Ankle']], trousers: [['short', 'Mid-thigh'], ['knee', 'Knee'], ['cropped', 'Calf'], ['ankle', 'Above the ankle'], ['full', 'Ankle'], ['floor', 'Floor']], layer: [['waist', 'Waist'], ['hip', 'Hip'], ['thigh', 'Thigh'], ['knee', 'Knee'], ['calf', 'Calf']], shoes: [['low', 'Below the ankle'], ['ankle', 'Above the ankle'], ['calf', 'Calf'], ['knee', 'Below the knee']], bag: [['hand', 'In the hand'], ['cross', 'Across the body'], ['back', 'On the back']], belt: [['waist', 'At the waist']], tights: [['full', 'Whole leg']], hat: [['head', 'On the head']], scarf: [['hang', 'Ends hang in front'], ['tuck', 'Ends inside the coat']] };
  const SLEEVES = [['none', 'None'], ['cap', 'Very short'], ['short', 'Short'], ['elbow', 'Elbow'], ['threeq', 'Below the elbow'], ['long', 'Long']];
  const NECKS = [['crew', 'Round, high'], ['scoop', 'Round, low'], ['v', 'V'], ['boat', 'Wide'], ['square', 'Square'], ['high', 'High, covers the neck'], ['strap', 'Straps'], ['hood', 'Hood']];
  const CUTS = { top: [['', 'Plain'], ['knit', 'Sweater'], ['shirt', 'Shirt']], dress: [['', 'Straight'], ['shirt', 'Shirt dress'], ['slip', 'Thin, with straps'], ['full', 'Full skirt'], ['column', 'Long and narrow'], ['knit', 'Sweater dress']], trousers: [['', 'Straight'], ['jeans', 'Jeans'], ['tailored', 'Formal'], ['wide', 'Wide'], ['slim', 'Narrow'], ['flare', 'Wider below the knee']], skirt: [['', 'Wider at the bottom'], ['pencil', 'Straight'], ['full', 'Very wide'], ['pleated', 'Pleated'], ['slip', 'Thin and smooth']], layer: [['tailored', 'Blazer or coat'], ['knit', 'Cardigan'], ['jacket', 'Short jacket with a collar'], ['trench', 'Coat with a belt'], ['', 'No collar']], shoes: [['', 'Flat'], ['pointed', 'Pointed toe'], ['loafer', 'Loafer'], ['sneaker', 'Sports shoe'], ['chunky', 'Thick sole'], ['block', 'Low heel'], ['pump', 'High heel'], ['sandal', 'Sandal'], ['heelsandal', 'Sandal with a heel']], bag: [['', 'Small'], ['big', 'Large']], belt: [['', 'Narrow'], ['wide', 'Wide']], tights: [['', 'Thick'], ['sheer', 'Thin']], hat: [['cap', 'Baseball cap'], ['beanie', 'Knitted hat'], ['pom', 'Knitted hat with a pom-pom'], ['sun', 'Sun hat']], scarf: [['', 'Ends to the waist'], ['long', 'Ends to the hip']] };
  const PATTERNS = [['', 'One colour'], ['stripe', 'Stripes across'], ['pin', 'Thin stripes down'], ['check', 'Checks'], ['herringbone', 'Herringbone: lines in rows of V'], ['houndstooth', 'Houndstooth: a small broken check'], ['glen', 'Glen check: a fine check'], ['pane', 'Thin lines in large squares'], ['dot', 'Dots']];
  const SLEEVE_WORDS = { none: 'Sleeveless', cap: 'Very short sleeves', short: 'Short sleeves', elbow: 'Sleeves to the elbow', threeq: 'Sleeves below the elbow', long: 'Long sleeves' };
  const HEM_WORDS = { top: { cropped: 'ends above the waist', waist: 'ends at the waist', hip: 'ends at the hip', thigh: 'ends at the thigh' }, skirt: { short: 'ends mid-thigh', knee: 'ends at the knee', calf: 'ends at the calf', ankle: 'ends at the ankle' }, dress: { short: 'ends mid-thigh', knee: 'ends at the knee', calf: 'ends at the calf', ankle: 'ends at the ankle' }, trousers: { short: 'ends mid-thigh', knee: 'ends at the knee', cropped: 'ends at the calf', ankle: 'ends above the ankle', full: 'ends at the ankle', floor: 'ends at the floor' }, layer: { waist: 'ends at the waist', hip: 'ends at the hip', thigh: 'ends at the thigh', knee: 'ends at the knee', calf: 'ends at the calf' }, shoes: { low: 'ends below the ankle', ankle: 'ends above the ankle', calf: 'ends at the calf', knee: 'ends below the knee' }, bag: { hand: 'carried in the hand', cross: 'worn across the body', back: 'worn on the back' }, belt: { waist: 'worn at the waist' }, tights: { full: 'cover the legs' }, hat: { head: 'worn on the head' }, scarf: { hang: 'two ends hang in front', tuck: 'the ends are inside the coat' } };
  const NECK_WORDS = { crew: 'high round neck', scoop: 'low round neck', v: 'V neck', boat: 'wide neck', square: 'square neck', high: 'high neck', strap: 'straps', hood: 'hood' };
  const cap1 = s => s.charAt(0).toUpperCase() + s.slice(1);
  function autoName(p) {
    const neck = NECK_WORDS[p.neck] || 'low round neck', len = { short: 'mid-thigh', knee: 'to the knee', calf: 'to the calf', ankle: 'to the ankle' }[p.hem];
    if (p.kind === 'layer') return (p.cut === 'knit' ? 'Cardigan' : p.cut === 'trench' ? 'Coat with a belt' : p.cut === 'jacket' ? 'Jacket' : p.hem === 'waist' || p.hem === 'hip' ? (p.cut === 'tailored' ? 'Blazer' : p.sleeve === 'none' ? 'Waistcoat' : 'Jacket') : 'Coat') + ', ' + HEM_WORDS.layer[p.hem].replace('ends ', '');
    if (p.kind === 'shoes') return p.hem === 'low' || !p.hem ? ({ pointed: 'Flat shoes with a pointed toe', loafer: 'Loafers', sneaker: 'Sports shoes', chunky: 'Shoes with a thick sole', block: 'Shoes with a low heel', pump: 'High-heeled shoes', sandal: 'Sandals', heelsandal: 'Sandals with a heel' }[p.cut] || 'Flat shoes') : (p.hem === 'ankle' ? 'Ankle boots' : 'Tall boots') + (p.cut === 'block' || p.cut === 'pump' ? ' with a heel' : p.cut === 'chunky' ? ' with a thick sole' : '');
    if (p.kind === 'scarf') return p.colours.length > 1 ? 'Scarf, two colours' : 'Scarf';
    if (p.kind === 'bag') return p.hem === 'back' ? 'Backpack' : p.hem === 'cross' ? (p.cut === 'big' ? 'Large bag with a long strap' : 'Small bag with a long strap') : p.cut === 'big' ? 'Large bag' : 'Hand bag';
    if (p.kind === 'belt') return p.cut === 'wide' ? 'Wide belt' : 'Belt';
    if (p.kind === 'tights') return p.cut === 'sheer' ? 'Thin tights' : 'Tights';
    if (p.kind === 'hat') return ({ beanie: 'Knitted hat', pom: 'Knitted hat with a pom-pom', sun: 'Sun hat' })[p.cut] || 'Baseball cap';
    if (p.kind === 'top' && p.neck === 'hood') return p.cut === 'knit' ? 'Hoodie' : 'Top with a hood';
    if (p.kind === 'top') return (p.cut === 'knit' ? 'Sweater, ' : p.cut === 'shirt' ? 'Shirt, ' : p.sleeve === 'long' ? 'Long-sleeved top, ' : p.colours.length > 1 ? 'Two-colour top, ' : 'Top, ') + neck;
    if (p.kind === 'dress') return 'Dress, ' + len;
    if (p.kind === 'skirt') return 'Skirt, ' + len;
    return p.hem === 'short' ? 'Shorts' : p.hem === 'knee' ? 'Shorts, to the knee' : 'Trousers, ' + (p.hem === 'cropped' ? 'to the calf' : p.hem === 'ankle' ? 'above the ankle' : p.hem === 'floor' ? 'to the floor' : 'to the ankle');
  }
  const detailOf = p => (p.kind === 'top' || p.kind === 'dress' || (p.kind === 'layer' && p.sleeve === 'none') ? SLEEVE_WORDS[p.sleeve || 'none'] + ', ' : '') + (p.kind === 'dress' || p.kind === 'top' ? (NECK_WORDS[p.neck || 'scoop'] || 'low round neck') + ', ' : '') + (p.kind === 'layer' ? (p.open === false ? 'worn closed, ' : 'worn open, ') : '') + (HEM_WORDS[p.kind][p.hem] || '');
  const cleanPiece = p => (p && typeof p.id === 'string' && HEMS[p.kind] && Array.isArray(p.colours) && p.colours.length && p.colours.every(c => c && W[c.n] && /^#[0-9a-f]{6}$/i.test(c.hex))) ? { id: p.id.slice(0, 12), kind: p.kind, hem: HEMS[p.kind].some(h => h[0] === p.hem) ? p.hem : ({ top: 'hip', trousers: 'full', skirt: 'knee', dress: 'knee', layer: 'hip' })[p.kind] || HEMS[p.kind][0][0], neck: NECKS.some(n => n[0] === p.neck) ? p.neck : p.cut === 'knit' && (p.kind === 'top' || p.kind === 'dress') ? 'crew' : 'scoop', sleeve: SLEEVES.some(n => n[0] === p.sleeve) ? p.sleeve : p.kind === 'layer' || ((p.kind === 'top' || p.kind === 'dress') && (p.cut === 'knit' || p.cut === 'shirt')) ? 'long' : p.kind === 'top' ? 'short' : 'none', cut: (CUTS[p.kind] || []).some(c => c[0] === p.cut) ? p.cut : '', cloth: String(p.cloth || '').slice(0, 40), pattern: p.colours.length > 1 && PATTERNS.some(x => x[0] === p.pattern) ? p.pattern : '', open: p.kind === 'layer' ? p.open !== false : undefined, kit: typeof p.kit === 'string' ? p.kit.slice(0, 24) : undefined, vol: p.vol === 'big' || p.vol === 'puff' ? p.vol : undefined, name: String(p.name || '').slice(0, 60) || 'Piece', colours: p.colours.slice(0, 3).map(c => ({ n: c.n, hex: c.hex.toLowerCase(), share: cl(Math.round(+c.share || 0), 1, 100) })), status: p.status === 'storage' ? 'storage' : p.status === 'consider' ? 'consider' : 'view', worn: typeof p.worn === 'string' ? p.worn.slice(0, 24) : '', added: typeof p.added === 'string' ? p.added.slice(0, 10) : '', want: typeof p.want === 'string' ? p.want.slice(0, 140) : '', pic: typeof p.pic === 'string' && /^p\.\d\d$/.test(p.pic) ? p.pic : undefined, wash: p.wash === true || undefined, price: +p.price > 0 && +p.price <= 1e6 ? Math.round(+p.price * 100) / 100 : undefined } : null;
  const EX = EX_RAW.map((e, i) => Object.assign({}, e, { log: null, i, pieces: e.pieces.map(p => Object.assign({ status: 'view', cut: '' }, p, { sample: true, colours: p.colours.map(([n, share]) => ({ n, hex: W[n].hex, share })) })) }));
  EX.forEach((e, i) => { e.log = exampleLog(e.skin, i); });

  /* ---- pairings from Wada ---- */
  const isUpper = p => p.kind === 'top', isLower = p => p.kind === 'skirt' || p.kind === 'trousers', isLayer = p => p.kind === 'layer', isShoes = p => p.kind === 'shoes', isAcc = p => p.kind === 'bag' || p.kind === 'belt' || p.kind === 'tights' || p.kind === 'hat' || p.kind === 'scarf', isOver = p => p.kind === 'layer' || p.kind === 'shoes' || isAcc(p);
  const yours = p => p.status !== 'consider';
  const goesWith = (p, q) => q !== p && q.id !== p.id && yours(q) && (isUpper(p) ? isLower(q) : isLower(p) ? isUpper(q) : false);
  function pairsAll(p, list, mate) {
    const out = []; mate = mate || goesWith;
    list.forEach(q => { if (!mate(p, q)) return; let best = null;
      p.colours.forEach(a => q.colours.forEach(b => W[a.n].combos.forEach(k => { if (a.n !== b.n && W[b.n].combos.indexOf(k) >= 0 && (!best || COMBO[k].length < COMBO[best].length)) best = k; })));
      if (best) out.push({ q, k: best }); });
    out.sort((x, y) => COMBO[x.k].length - COMBO[y.k].length || (x.q.status === 'view' ? 0 : 1) - (y.q.status === 'view' ? 0 : 1));
    return out;
  }
  function missingFor(p, list) {
    if (!p.colours.length) return [];
    const owned = {}; list.forEach(q => { if (yours(q)) q.colours.forEach(c => owned[c.n] = 1); }); const main = p.colours[0].n;
    const count = {}; W[main].combos.forEach(k => COMBO[k].forEach(n => { if (n !== main && !owned[n]) count[n] = (count[n] || 0) + 1; }));
    return Object.keys(count).sort((a, b) => count[b] - count[a] || (a < b ? -1 : 1)).slice(0, 3);
  }
  function defaultPartner(p, list) {
    if (!p || p.kind === 'dress') return null; const pr = pairsAll(p, list); if (pr[0]) return pr[0].q.id;
    const c = list.filter(q => goesWith(p, q)).sort((a, b) => (a.status === 'view' ? 0 : 1) - (b.status === 'view' ? 0 : 1)); return c[0] ? c[0].id : null;
  }
  function capsule(list, skinHex, tone) {
    const ps = list.filter(yours), up = ps.filter(p => !isLower(p) && !isOver(p)), tops = ps.filter(isUpper).length, low = ps.filter(isLower).length, out = { pieces: ps.length, outfits: tops * low + ps.filter(p => p.kind === 'dress').length, next: null };
    const pal = complexion(skinHex, tone).near; ['White', 'Dark', 'Neutral'].some(sl => { const o = pal.find(x => x.slot === sl); if (o && !up.some(p => p.colours.length && slotOf(hexLab(p.colours[0].hex)) === sl)) { out.next = { slot: sl, hex: o.w.hex, n: o.w.name, name: sl === 'Neutral' ? 'A grey or beige top' : 'A ' + sl.toLowerCase() + ' top' }; return true; } return false; });
    return out;
  }
  /* r142: what an item that is not owned yet is compared with: a top with skirts and trousers; a jacket, a coat, shoes or a bag with every top, skirt, pair of trousers and dress */
  const buyMate = (p, q) => q !== p && q.id !== p.id && yours(q) && (isOver(p) ? !isOver(q) : goesWith(p, q));
  function buyCheck(p, list) {
    const own = list.filter(q => yours(q) && q.id !== p.id), halves = own.filter(q => buyMate(p, q)), pairs = p.colours.length ? pairsAll(p, list, buyMate) : [];
    const lab = p.colours.length ? hexLab(p.colours[0].hex) : null, close = lab ? own.filter(q => q.kind === p.kind && dE(lab, hexLab(q.colours[0].hex)) < 12) : [];
    return { own, halves, pairs, close };
  }
  const halfWord = (p, n) => isOver(p) ? (n === 1 ? 'item' : 'other items') : isUpper(p) ? (n === 1 ? 'skirt or pair of trousers' : 'skirts or trousers') : (n === 1 ? 'top' : 'tops');
  /* in a sentence: what a piece you do not own yet would go with */
  function buyWords(p, list) {
    const c = buyCheck(p, list); let head;
    if (!c.own.length) head = 'You have no clothes here yet, so there is nothing to compare it with.';
    else if (p.kind === 'dress') head = 'A dress is worn without a second item.';
    else if (!c.halves.length) head = isOver(p) ? 'You do not own any clothes to wear with it.' : 'You do not own any ' + halfWord(p, 2) + ' to wear with it.';
    else if (p.colours.length && famOf(hexLab(p.colours[0].hex)) === 'neutral') head = 'Black, white and grey go with every colour.';
    else if (!c.pairs.length) head = c.halves.length === 1 ? 'Its colour is not a recommended colour pair with the one item you could wear with it.' : 'Its colour is a recommended colour pair with none of your ' + c.halves.length + ' ' + halfWord(p, c.halves.length) + '.';
    else head = c.halves.length === 1 ? 'Its colour is a recommended colour pair with the one item you could wear with it.' : 'Its colour is a recommended colour pair with ' + c.pairs.length + ' of your ' + c.halves.length + ' ' + halfWord(p, c.halves.length) + '.';
    return head + (c.close.length ? ' You already own something similar: ' + c.close[0].name + '.' : '');
  }

  /* ---- a piece described in words ---- */
  const KIND_WORDS = [['scarf', /\b(scarf|scarves)\b/], ['hat', /\b(hats?|beanies?|caps?(?![ -]sleeve))\b/], ['dress', /\b(dress|gown)\b/], ['skirt', /\bskirts?\b/], ['trousers', /\b(trousers?|pants?|jeans?|slacks|chinos|leggings|shorts)\b/], ['top', /\b(tops?|shirts?|tee|t-shirt|blouse|sweater|jumper|knit|cardigan|tank|camisole|cami|turtleneck|polo|blazer|jacket|coat|hoodie|sweatshirt|bodysuit)\b/]];
  const COLOUR_WORDS = [['light blue', '#a9c3de'], ['off white', '#f1eadc'], ['black', '#141414'], ['white', '#f4f2ec'], ['cream', '#efe6d2'], ['ivory', '#f1eadc'], ['beige', '#d4c2a5'], ['camel', '#b58a55'], ['chocolate', '#4a3225'], ['brown', '#6b4a35'], ['taupe', '#8b7b6e'], ['charcoal', '#3c3f44'], ['grey', '#8a8d91'], ['gray', '#8a8d91'], ['navy', '#1f2a44'], ['denim', '#3f5878'], ['blue', '#3d5a8c'], ['burgundy', '#5e1f2c'], ['wine', '#5e1f2c'], ['red', '#b3262b'], ['blush', '#ecc9c5'], ['pink', '#e3a7b5'], ['rust', '#a4502c'], ['orange', '#d9722e'], ['mustard', '#c49a2a'], ['yellow', '#e2c341'], ['olive', '#6b6a3a'], ['sage', '#9aa88f'], ['khaki', '#a69a6f'], ['green', '#3f7a4f'], ['plum', '#5a2f4d'], ['lilac', '#b9a7d1'], ['lavender', '#b9a7d1'], ['purple', '#5f4a82'], ['teal', '#2f6f73'], ['gold', '#bf9b45'], ['silver', '#b8bcc2'], ['tan', '#b99a6f']];
  function parseWant(text) {
    const raw = text.trim().replace(/\s+/g, ' ').slice(0, 140), t = ' ' + raw.toLowerCase() + ' ', out = { want: raw, name: cap1(raw).slice(0, 60) }, k = KIND_WORDS.find(x => x[1].test(t));
    out.kind = k ? k[0] : 'top'; const cw = COLOUR_WORDS.find(c => new RegExp('\\b' + c[0] + '\\b').test(t)); if (cw) out.hex = cw[1];
    if (out.kind === 'top' || out.kind === 'dress') { out.sleeve = /long[- ]sleeve|sweater|jumper|knit|cardigan|turtleneck|blazer|jacket|coat|hoodie|sweatshirt/.test(t) ? 'long' : /short[- ]sleeve|\btee\b|t-shirt|polo/.test(t) ? 'short' : /sleeveless|tank|cami/.test(t) ? 'none' : undefined; out.neck = /\bhood/.test(t) ? 'hood' : /v[- ]neck/.test(t) ? 'v' : /crew|turtleneck|high neck/.test(t) ? 'crew' : /scoop/.test(t) ? 'scoop' : undefined; }
    out.cut = out.kind === 'hat' ? (/pom|bobble/.test(t) ? 'pom' : /beanie|knit|wool|winter/.test(t) ? 'beanie' : /straw|sun|brim/.test(t) ? 'sun' : 'cap') : out.kind === 'top' ? (/sweater|jumper|knit|cardigan|turtleneck|cashmere|merino|hoodie|hoody|sweatshirt/.test(t) ? 'knit' : /\bshirt\b|blouse|poplin|oxford/.test(t) ? 'shirt' : '') : out.kind === 'trousers' ? (/jeans?|denim/.test(t) ? 'jeans' : /tailored|wool|suit|pleat/.test(t) ? 'tailored' : '') : out.kind === 'dress' && /shirt/.test(t) ? 'shirt' : out.kind === 'skirt' ? (/pencil|straight|fitted|column/.test(t) ? 'pencil' : /full|circle|pleat|gather|flare|swing/.test(t) ? 'full' : '') : '';
    out.hem = out.kind === 'hat' ? 'head' : out.kind === 'scarf' ? 'hang' : out.kind === 'top' ? (/crop/.test(t) ? 'cropped' : /tunic|longline|sweater|shirt\b|hoodie|hoody/.test(t) ? 'hip' : 'waist') : out.kind === 'trousers' ? (/\bshorts\b/.test(t) ? 'short' : /crop|ankle|capri/.test(t) ? 'cropped' : 'full') : (/mini|short/.test(t) ? 'short' : /midi|maxi|calf|long/.test(t) ? 'calf' : 'knee');
    if (!k) out.note = 'Choose the type below.';
    return out;
  }

  /* ---- the figure's lines ---- */
  const FIELDS = [{ id: 'height', key: '', name: 'Height', min: 145, max: 205, how: 'Stand straight, without shoes.' }, { id: 'shoulders', key: 'a', name: 'Shoulder width', min: 32, max: 50, how: 'Across your back, from the outside edge of one shoulder to the other.' }, { id: 'bust', key: 'b', name: 'Chest', min: 72, max: 150, how: 'Around the widest part of your chest. Keep the tape level.' }, { id: 'waist', key: 'c', name: 'Waist', min: 56, max: 140, how: 'Around your body, at the place where it bends when you lean to one side.' }, { id: 'hip', key: 'd', name: 'Hips', min: 78, max: 156, how: 'Around the widest part of your hips and bottom.' }];
  const shown = (cm, units) => units === 'in' ? (Math.round(cm / 2.54 * 2) / 2).toString().replace('.5', '½').replace(/^0½/, '½') + ' in' : Math.round(cm) + ' cm';
  /* where each garment begins and ends, as shares of the height from the floor. hems: the renderer's table. */
  function spanOf(p, hems) { const H = hems;
    if (p.kind === 'top') return [0.816, p.tuck ? 0.636 : H.top[p.hem] || H.top.waist]; if (p.kind === 'dress') return [0.816, H.dress[p.hem] || H.dress.knee];
    if (p.kind === 'layer') return [0.816, (p.cut === 'tailored' && p.hem === 'hip' && H.blazer) || (H.layer && H.layer[p.hem]) || 0.492]; if (p.kind === 'shoes') return [p.hem === 'knee' ? 0.262 : p.hem === 'calf' ? 0.215 : p.hem === 'ankle' ? 0.112 : 0.040, 0];
    return [0.636, (H[p.kind][p.hem]) || 0.288]; }
  /* how the lengths divide, shoulder to floor */
  function proportion(items, hems) {
    if (!items.length) return []; const top = 0.816, segs = []; let y = top;
    const hexOf = p => p.colours && p.colours.length ? p.colours[0].hex : null, upper = items.find(isUpper) || items.find(p => p.kind === 'dress'), lower = items.find(isLower);
    if (upper) { const s = spanOf(upper, hems); segs.push({ name: upper.kind === 'dress' ? 'Dress' : 'Top', a: top, b: s[1], hex: hexOf(upper) }); y = s[1]; }
    if (lower) { const s = spanOf(lower, hems); if (upper && s[0] < y - 0.004) segs.push({ name: 'Skin', a: y, b: s[0], hex: null }); if (!upper) segs.push({ name: 'Skin', a: top, b: s[0], hex: null }); segs.push({ name: lower.kind === 'skirt' ? 'Skirt' : 'Trousers', a: upper ? Math.min(y, s[0]) : s[0], b: s[1], hex: hexOf(lower) }); y = s[1]; }
    segs.push({ name: 'Skin', a: y, b: 0, hex: null });
    /* a closed jacket or coat is what the eye measures: it covers what is under it down to its hem. An open one shows the top, so it does not change the split */
    const layer = items.find(isLayer);
    if (layer && layer.open === false) { const hb = spanOf(layer, hems)[1], rest = segs.filter(s => s.b < hb - 0.004).map(s => Object.assign({}, s, { a: Math.min(s.a, hb) })); segs.length = 0; segs.push({ name: hb < 0.45 ? 'Coat' : 'Jacket', a: top, b: hb, hex: hexOf(layer) }); rest.forEach(s => segs.push(s)); }
    /* shoes and boots cover the last part */
    const shoes = items.find(isShoes);
    if (shoes) { const hs = spanOf(shoes, hems)[0], last = segs[segs.length - 1]; if (last && last.name === 'Skin' && last.a > hs + 0.004) { last.b = hs; segs.push({ name: hs > 0.09 ? 'Boots' : 'Shoes', a: hs, b: 0, hex: hexOf(shoes) }); } else if (last && last.name === 'Skin') { last.name = hs > 0.09 ? 'Boots' : 'Shoes'; last.hex = hexOf(shoes); } }
    const raw = segs.map(s => (s.a - s.b) / top * 100), fl = raw.map(Math.floor); let rest = 100 - fl.reduce((a, b) => a + b, 0);
    raw.map((r, i) => [r - fl[i], i]).sort((a, b) => b[0] - a[0]).forEach(x => { if (rest > 0) { fl[x[1]]++; rest--; } });
    segs.forEach((s, i) => s.pct = fl[i]); return segs.filter(s => s.pct > 0);
  }
  /* The tailor's notes: three facts about the lines of the figure and what follows from each. at: where on the figure, as a share of height. */
  function tailorRules(m, units) {
    /* like with like: the shoulder measure is straight across, so the hip is taken across too, from the same oval the figure is drawn with */
    const hipAcross = m.hip * 0.3723, r1 = hipAcross / m.shoulders, r2 = m.waist / m.hip, len = f => shown(f * m.height, units), by = shown(Math.abs(hipAcross - m.shoulders), units).replace(/^(\S+) in$/, (x, n) => n + (n === '1' || n === '½' ? ' inch' : ' inches'));
    if (window.SK && window.SK.man) { const drop = m.bust - m.waist, d = shown(Math.abs(drop), units);
      return [{ at: 0.80, side: 'sh', t: 'Check the shoulder seam first. It must end at the shoulder point: ' + shown(m.shoulders, units) + ' across the back. A tailor can change almost everything on a jacket, but not the shoulders.' },
        drop >= 18 ? { at: 0.628, side: 'waist', t: 'Look for slim or athletic cuts, or have shirts and jackets taken in. The chest is ' + d + ' larger than the waist. Many ready-made suits are cut for about ' + shown(15, units) + '.' } : drop >= 8 ? { at: 0.628, side: 'waist', t: 'Regular cuts fit this body. The chest is ' + d + ' larger than the waist, which is close to what most ready-made shirts and suits are cut for.' } : { at: 0.628, side: 'waist', t: 'Choose straight cuts and trousers with room at the waist. The chest and the waist are close in size, so slim shirts pull at the buttons.' },
        { at: 0.288, side: 'knee', t: 'Check the trouser length. From the waist to the ankle is ' + len(0.562) + ', and from the waist to the knee is ' + len(0.340) + '. Compare them with the size chart of the shop.' }]; }
    /* each tip: what to choose, the measurement it comes from, and what the choice does */
    return [r1 > 1.04 ? { at: 0.80, side: 'sh', t: 'Choose tops with a wide neck. Seen from the front, the hips are ' + by + ' wider than the shoulders. A wide neck makes the shoulders look wider.' } : r1 < 0.96 ? { at: 0.528, side: 'hip', t: 'Choose skirts or trousers that get wider at the bottom. Seen from the front, the shoulders are ' + by + ' wider than the hips. Clothes that are wider at the bottom make the hips look as wide as the shoulders.' } : { at: 0.80, side: 'sh', t: 'Most clothes hang in a straight line on this body. The shoulders and the hips are almost the same width.' },
      r2 < 0.78 ? { at: 0.628, side: 'waist', t: 'Wear a belt, or clothes that are narrower at the waist. The waist is much smaller than the hips. Straight clothes do not show this difference.' } : { at: 0.628, side: 'waist', t: 'Choose straight clothes, or clothes that get a little wider at the bottom. The waist and the hips are close in size.' },
      { at: 0.288, side: 'knee', t: 'Check two lengths when you shop: waist to knee, and waist to ankle. From waist to knee is ' + len(0.340) + '. From waist to ankle is ' + len(0.562) + '. Compare them with the size chart of the shop.' }];
  }

  window.SL = { cl, rgbLab, hexRgb, hexLab, rgbHex, dE, labLch, lchHex, labHex, mixHex, inkOn, W, COMBO, WLIST, CHART, nearestWada, skinWords, TONES, TONE_KEYS, PATCH_K, toneName, cleanTone, colouring, colWords, LEVEL, LEAN, cmpWords, trendWords, evenWord, FLOOR, floorOf, clothEffect, skinLean, leanMid, RULE, slotOf, isGood, reasonOf, verdictOf, VERDICT, softOf, complexion, goodSpread, readCloth, famOf, DIAL, maxC, dialAt, dialT, dialLab, dialHex, dialOf, dialRanges, dialRead, plainName, BODYFIT: BODYFIT0, bodyFrom,
    today, isoDay, dayWords, dayMs, MONTHS, exampleLog, logWords, farEntry, patchMean, readSkin, countCloth, KINDS, HEMS, SLEEVES, NECKS, CUTS, PATTERNS, NECK_WORDS, isLayer, isShoes, isOver, isAcc, CLOTH, autoName, detailOf, cleanPiece, cap1, EX, isUpper, isLower, yours, goesWith, pairsAll, missingFor, defaultPartner, capsule, buyCheck, buyWords, parseWant, FIELDS, shown, spanOf, proportion, tailorRules };
})();

