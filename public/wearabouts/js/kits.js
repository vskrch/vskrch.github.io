/* PART 3 of 9: kits. The library of garment shapes, the styles, the outfits. */
/* Kits: the garments the figure can wear, the styles that choose among them, and the outfits they make.
   A kit is one garment shape (a blazer, straight jeans, a silk dress with straps). A style is a way of choosing kits and colours.
   An outfit takes a person's own clothes first, fills the gaps with kits, and takes its colours from that person's colour list. */
(function () {
  'use strict';
  const S = window.SL, W = S.W;
  const K = (id, name, kind, o) => Object.assign({ id, name, kind, cut: '', cloth: 'Cotton', hem: '', neck: 'scoop', sleeve: 'none' }, o);
  const KITS = [
    /* tops */
    K('tee', 'T-shirt', 'top', { cloth: 'Thick cotton', hem: 'hip', neck: 'crew', sleeve: 'short' }),
    K('longtee', 'Long-sleeved top', 'top', { cloth: 'Soft cotton', hem: 'hip', neck: 'crew', sleeve: 'long' }),
    K('breton', 'Striped top', 'top', { cloth: 'Soft cotton', hem: 'hip', neck: 'boat', sleeve: 'threeq', pattern: 'stripe' }),
    K('tank', 'Sleeveless top', 'top', { cloth: 'Soft cotton', hem: 'hip', neck: 'scoop', sleeve: 'none' }),
    K('cami', 'Silk top with straps', 'top', { cloth: 'Silk', hem: 'waist', neck: 'strap', sleeve: 'none' }),
    K('shirt', 'Cotton shirt', 'top', { cut: 'shirt', cloth: 'Cotton', hem: 'hip', neck: 'v', sleeve: 'long' }),
    K('silkshirt', 'Silk shirt', 'top', { cut: 'shirt', cloth: 'Silk', hem: 'hip', neck: 'v', sleeve: 'long' }),
    K('stripeshirt', 'Striped shirt', 'top', { cut: 'shirt', cloth: 'Cotton', hem: 'hip', neck: 'v', sleeve: 'long', pattern: 'pin' }),
    K('highneck', 'Sweater with a high neck', 'top', { cut: 'knit', cloth: 'Merino', hem: 'hip', neck: 'high', sleeve: 'long' }),
    K('crewknit', 'Round-neck sweater', 'top', { cut: 'knit', cloth: 'Cashmere', hem: 'hip', neck: 'crew', sleeve: 'long' }),
    K('vknit', 'V-neck sweater', 'top', { cut: 'knit', cloth: 'Cashmere', hem: 'hip', neck: 'v', sleeve: 'long' }),
    K('shortknit', 'Short sweater', 'top', { cut: 'knit', cloth: 'Wool', hem: 'waist', neck: 'crew', sleeve: 'long' }),
    K('longknit', 'Long sweater', 'top', { cut: 'knit', cloth: 'Wool', hem: 'thigh', neck: 'v', sleeve: 'long' }),
    K('squaretop', 'Square-neck top', 'top', { cloth: 'Cotton', hem: 'waist', neck: 'square', sleeve: 'cap' }),
    K('boattop', 'Wide-neck top', 'top', { cloth: 'Soft cotton', hem: 'waist', neck: 'boat', sleeve: 'elbow' }),
    K('polo', 'Polo shirt', 'top', { cut: 'shirt', cloth: 'Thick cotton', hem: 'hip', neck: 'v', sleeve: 'short' }),
    K('linenshirt', 'Linen shirt', 'top', { cut: 'shirt', cloth: 'Linen', hem: 'hip', neck: 'v', sleeve: 'long' }),
    K('denimshirt', 'Denim shirt', 'top', { cut: 'shirt', cloth: 'Denim', hem: 'hip', neck: 'v', sleeve: 'long' }),
    K('checkshirt', 'Checked shirt', 'top', { cut: 'shirt', cloth: 'Flannel', hem: 'hip', neck: 'v', sleeve: 'long', pattern: 'check' }),
    K('tunic', 'Long shirt', 'top', { cut: 'shirt', cloth: 'Linen', hem: 'thigh', neck: 'v', sleeve: 'long' }),
    K('sweatshirt', 'Sweatshirt', 'top', { cut: 'knit', cloth: 'Thick cotton', hem: 'hip', neck: 'crew', sleeve: 'long' }),
    K('hoodie', 'Hoodie', 'top', { cut: 'knit', cloth: 'Thick cotton', hem: 'hip', neck: 'hood', sleeve: 'long' }),
    K('knitvest', 'Sleeveless sweater', 'top', { cut: 'knit', cloth: 'Wool', hem: 'waist', neck: 'v', sleeve: 'none' }),
    K('croptee', 'Short T-shirt', 'top', { cloth: 'Thick cotton', hem: 'cropped', neck: 'crew', sleeve: 'short' }),
    K('silktee', 'Silk T-shirt', 'top', { cloth: 'Silk', hem: 'hip', neck: 'crew', sleeve: 'short' }),
    /* trousers and shorts */
    K('jeans', 'Straight jeans', 'trousers', { cut: 'jeans', cloth: 'Denim', hem: 'full' }),
    K('narrow', 'Narrow trousers', 'trousers', { cut: 'slim', cloth: 'Cotton', hem: 'full' }),
    K('formal', 'Formal trousers', 'trousers', { cut: 'tailored', cloth: 'Wool', hem: 'full' }),
    K('wide', 'Wide trousers', 'trousers', { cut: 'wide', cloth: 'Wool', hem: 'full' }),
    K('cotton', 'Cotton trousers', 'trousers', { cut: '', cloth: 'Cotton', hem: 'full' }),
    K('cord', 'Corduroy trousers', 'trousers', { cut: '', cloth: 'Corduroy', hem: 'full' }),
    K('leathertr', 'Leather trousers', 'trousers', { cut: 'slim', cloth: 'Leather', hem: 'full' }),
    K('stripetr', 'Striped trousers', 'trousers', { cut: 'tailored', cloth: 'Wool', hem: 'full', pattern: 'pin' }),
    K('kneeshorts', 'Knee-length shorts', 'trousers', { cut: 'tailored', cloth: 'Cotton', hem: 'knee' }),
    K('shorts', 'Shorts', 'trousers', { cut: '', cloth: 'Cotton', hem: 'short' }),
    K('linentr', 'Linen trousers', 'trousers', { cut: '', cloth: 'Linen', hem: 'full' }),
    K('culottes', 'Short wide trousers', 'trousers', { cut: 'wide', cloth: 'Linen', hem: 'cropped' }),
    K('checktr', 'Checked trousers', 'trousers', { cut: 'tailored', cloth: 'Wool', hem: 'full', pattern: 'check' }),
    K('joggers', 'Soft sports trousers', 'trousers', { cut: 'slim', cloth: 'Jersey', hem: 'full' }),
    K('cropjeans', 'Jeans, above the ankle', 'trousers', { cut: 'jeans', cloth: 'Denim', hem: 'ankle' }),
    K('flarejeans', 'Jeans, wider below the knee', 'trousers', { cut: 'flare', cloth: 'Denim', hem: 'floor' }),
    K('widelong', 'Wide trousers, to the floor', 'trousers', { cut: 'wide', cloth: 'Wool', hem: 'floor' }),
    K('ankletr', 'Formal trousers, above the ankle', 'trousers', { cut: 'tailored', cloth: 'Wool', hem: 'ankle' }),
    K('glentr', 'Glen check trousers', 'trousers', { cut: 'tailored', cloth: 'Wool', hem: 'full', pattern: 'glen' }),
    K('slimjeans', 'Narrow jeans', 'trousers', { cut: 'slim', cloth: 'Denim', hem: 'full' }),   /* r168 */
    K('widejeans', 'Wide jeans', 'trousers', { cut: 'wide', cloth: 'Denim', hem: 'full' }),
    K('denimshorts', 'Denim shorts', 'trousers', { cut: '', cloth: 'Denim', hem: 'short' }),
    /* skirts */
    K('pencil', 'Straight skirt', 'skirt', { cut: 'pencil', cloth: 'Wool', hem: 'knee' }),
    K('aline', 'Skirt, wider at the bottom', 'skirt', { cut: '', cloth: 'Cotton', hem: 'knee' }),
    K('pleated', 'Pleated skirt', 'skirt', { cut: 'pleated', cloth: 'Wool', hem: 'calf' }),
    K('silkskirt', 'Silk skirt', 'skirt', { cut: 'slip', cloth: 'Silk', hem: 'calf' }),
    K('fullskirt', 'Full skirt', 'skirt', { cut: 'full', cloth: 'Cotton', hem: 'calf' }),
    K('shortskirt', 'Short skirt', 'skirt', { cut: '', cloth: 'Wool', hem: 'short' }),
    K('leatherskirt', 'Leather skirt', 'skirt', { cut: '', cloth: 'Leather', hem: 'short' }),
    K('longskirt', 'Long skirt', 'skirt', { cut: '', cloth: 'Linen', hem: 'ankle' }),
    K('denimskirt', 'Denim skirt', 'skirt', { cut: '', cloth: 'Denim', hem: 'short' }),
    K('checkskirt', 'Checked skirt', 'skirt', { cut: 'pleated', cloth: 'Wool', hem: 'short', pattern: 'check' }),
    K('longpencil', 'Long straight skirt', 'skirt', { cut: 'pencil', cloth: 'Wool', hem: 'calf' }),
    K('denimlong', 'Long denim skirt', 'skirt', { cut: 'pencil', cloth: 'Denim', hem: 'calf' }),
    K('toothskirt', 'Houndstooth skirt', 'skirt', { cut: 'pencil', cloth: 'Wool', hem: 'knee', pattern: 'houndstooth' }),
    /* dresses */
    K('slipdress', 'Silk dress with straps', 'dress', { cut: 'slip', cloth: 'Silk', hem: 'calf', neck: 'strap', sleeve: 'none' }),
    K('straightdress', 'Straight dress', 'dress', { cut: '', cloth: 'Wool', hem: 'knee', neck: 'boat', sleeve: 'none' }),
    K('shirtdress', 'Shirt dress', 'dress', { cut: 'shirt', cloth: 'Cotton', hem: 'calf', neck: 'v', sleeve: 'elbow' }),
    K('columndress', 'Long narrow dress', 'dress', { cut: 'column', cloth: 'Wool jersey', hem: 'ankle', neck: 'boat', sleeve: 'long' }),
    K('fulldress', 'Dress with a full skirt', 'dress', { cut: 'full', cloth: 'Cotton', hem: 'calf', neck: 'v', sleeve: 'short' }),
    K('knitdress', 'Sweater dress', 'dress', { cut: 'knit', cloth: 'Merino', hem: 'knee', neck: 'crew', sleeve: 'long' }),
    K('longdress', 'Long dress', 'dress', { cut: 'full', cloth: 'Linen', hem: 'ankle', neck: 'v', sleeve: 'none' }),
    K('velvetdress', 'Velvet dress', 'dress', { cut: 'column', cloth: 'Velvet', hem: 'calf', neck: 'v', sleeve: 'long' }),
    K('shortdress', 'Short dress', 'dress', { cut: '', cloth: 'Crepe', hem: 'short', neck: 'crew', sleeve: 'short' }),
    K('teedress', 'T-shirt dress', 'dress', { cut: '', cloth: 'Jersey', hem: 'knee', neck: 'crew', sleeve: 'short' }),
    K('stripedress', 'Striped shirt dress', 'dress', { cut: 'shirt', cloth: 'Cotton', hem: 'knee', neck: 'v', sleeve: 'long', pattern: 'pin' }),
    K('knitlong', 'Long sweater dress', 'dress', { cut: 'knit', cloth: 'Merino', hem: 'calf', neck: 'high', sleeve: 'long' }),
    K('wrapdress', 'Dress with a V neck and long sleeves', 'dress', { cut: '', cloth: 'Crepe', hem: 'knee', neck: 'v', sleeve: 'long' }),
    K('tankdress', 'Long sleeveless dress', 'dress', { cut: 'column', cloth: 'Jersey', hem: 'ankle', neck: 'scoop', sleeve: 'none' }),
    K('dotdress', 'Silk dress with dots', 'dress', { cut: '', cloth: 'Silk', hem: 'knee', neck: 'v', sleeve: 'long', pattern: 'dot' }),
    /* jackets and coats */
    K('blazer', 'Blazer', 'layer', { cut: 'tailored', cloth: 'Wool', hem: 'hip', sleeve: 'long' }),
    K('checkjacket', 'Checked jacket', 'layer', { cut: 'tailored', cloth: 'Tweed', hem: 'hip', sleeve: 'long', pattern: 'check' }),
    K('longcoat', 'Long coat', 'layer', { cut: 'tailored', cloth: 'Wool', hem: 'calf', sleeve: 'long' }),
    K('shortcoat', 'Short coat', 'layer', { cut: 'tailored', cloth: 'Wool', hem: 'thigh', sleeve: 'long', open: false }),
    K('beltcoat', 'Coat with a belt', 'layer', { cut: 'trench', cloth: 'Cotton', hem: 'knee', sleeve: 'long', open: false }),
    K('cardigan', 'Cardigan', 'layer', { cut: 'knit', cloth: 'Cashmere', hem: 'hip', sleeve: 'long' }),
    K('longcardigan', 'Long cardigan', 'layer', { cut: 'knit', cloth: 'Wool', hem: 'knee', sleeve: 'long' }),
    K('denimjacket', 'Denim jacket', 'layer', { cut: 'jacket', cloth: 'Denim', hem: 'waist', sleeve: 'long' }),
    K('leatherjacket', 'Leather jacket', 'layer', { cut: 'jacket', cloth: 'Leather', hem: 'waist', sleeve: 'long' }),
    K('shirtjacket', 'Corduroy jacket', 'layer', { cut: 'jacket', cloth: 'Corduroy', hem: 'hip', sleeve: 'long' }),
    K('waistcoat', 'Waistcoat', 'layer', { cut: '', cloth: 'Wool', hem: 'waist', sleeve: 'none', open: false }),
    K('pinblazer', 'Striped blazer', 'layer', { cut: 'tailored', cloth: 'Wool', hem: 'hip', sleeve: 'long', pattern: 'pin' }),
    K('velvetblazer', 'Velvet blazer', 'layer', { cut: 'tailored', cloth: 'Velvet', hem: 'hip', sleeve: 'long' }),
    K('linenblazer', 'Linen blazer', 'layer', { cut: 'tailored', cloth: 'Linen', hem: 'hip', sleeve: 'long' }),
    K('tweedjacket', 'Short jacket, no collar', 'layer', { cut: '', cloth: 'Tweed', hem: 'waist', sleeve: 'long' }),
    K('checkcoat', 'Checked coat', 'layer', { cut: 'tailored', cloth: 'Wool', hem: 'knee', sleeve: 'long', pattern: 'check' }),
    K('raincoat', 'Raincoat', 'layer', { cut: 'jacket', cloth: 'Cotton', hem: 'knee', sleeve: 'long', open: false }),   /* r135: a collar and buttons */
    K('longvest', 'Long waistcoat', 'layer', { cut: 'tailored', cloth: 'Wool', hem: 'thigh', sleeve: 'none' }),
    K('bigblazer', 'Large blazer', 'layer', { cut: 'tailored', cloth: 'Wool', hem: 'thigh', sleeve: 'long', vol: 'big' }),
    K('trench', 'Trench coat', 'layer', { cut: 'trench', cloth: 'Cotton', hem: 'calf', sleeve: 'long' }),
    K('leathercoat', 'Long leather coat', 'layer', { cut: 'tailored', cloth: 'Leather', hem: 'calf', sleeve: 'long' }),
    K('bomber', 'Bomber jacket', 'layer', { cut: 'jacket', cloth: 'Nylon', hem: 'waist', sleeve: 'long' }),
    K('puffer', 'Puffer jacket', 'layer', { cut: 'jacket', cloth: 'Nylon', hem: 'hip', sleeve: 'long', open: false, vol: 'puff' }),   /* r169 */
    K('puffervest', 'Puffer vest', 'layer', { cut: 'jacket', cloth: 'Nylon', hem: 'hip', sleeve: 'none', open: false, vol: 'puff' }),
    K('suedejacket', 'Suede jacket', 'layer', { cut: 'jacket', cloth: 'Suede', hem: 'hip', sleeve: 'long' }),
    K('herringcoat', 'Herringbone coat', 'layer', { cut: 'tailored', cloth: 'Wool', hem: 'calf', sleeve: 'long', pattern: 'herringbone' }),
    K('toothjacket', 'Houndstooth jacket', 'layer', { cut: 'tailored', cloth: 'Wool', hem: 'hip', sleeve: 'long', pattern: 'houndstooth' }),
    K('glenblazer', 'Glen check blazer', 'layer', { cut: 'tailored', cloth: 'Wool', hem: 'hip', sleeve: 'long', pattern: 'glen' }),
    K('panecoat', 'Coat with thin lines in large squares', 'layer', { cut: 'tailored', cloth: 'Wool', hem: 'knee', sleeve: 'long', pattern: 'pane' }),
    /* shoes */
    K('flats', 'Flat shoes', 'shoes', { cloth: 'Leather', hem: 'low' }),
    K('pointedflats', 'Flat shoes with a pointed toe', 'shoes', { cut: 'pointed', cloth: 'Leather', hem: 'low' }),
    K('loafers', 'Loafers', 'shoes', { cut: 'loafer', cloth: 'Leather', hem: 'low' }),
    K('chunkyloafers', 'Loafers with a thick sole', 'shoes', { cut: 'chunky', cloth: 'Leather', hem: 'low' }),
    K('whiteshoes', 'Sports shoes', 'shoes', { cut: 'sneaker', cloth: 'Leather', hem: 'low' }),
    K('sandals', 'Sandals', 'shoes', { cut: 'sandal', cloth: 'Leather', hem: 'low' }),
    K('heelsandals', 'Sandals with a heel', 'shoes', { cut: 'heelsandal', cloth: 'Leather', hem: 'low' }),
    K('blockheels', 'Shoes with a low heel', 'shoes', { cut: 'block', cloth: 'Leather', hem: 'low' }),
    K('pumps', 'High-heeled shoes', 'shoes', { cut: 'pump', cloth: 'Leather', hem: 'low' }),
    K('ankleboots', 'Ankle boots', 'shoes', { cloth: 'Leather', hem: 'ankle' }),
    K('heelboots', 'Ankle boots with a heel', 'shoes', { cut: 'block', cloth: 'Leather', hem: 'ankle' }),
    K('chunkyboots', 'Ankle boots with a thick sole', 'shoes', { cut: 'chunky', cloth: 'Leather', hem: 'ankle' }),
    K('thinboots', 'Ankle boots with a thin heel', 'shoes', { cut: 'pump', cloth: 'Leather', hem: 'ankle' }),
    K('tallboots', 'Tall boots', 'shoes', { cloth: 'Leather', hem: 'knee' }),
    K('heeltall', 'Tall boots with a heel', 'shoes', { cut: 'block', cloth: 'Leather', hem: 'knee' }),
    /* bags, belts and tights: the small things that finish an outfit */
    K('handbag', 'Hand bag', 'bag', { cloth: 'Leather', hem: 'hand' }),
    K('tote', 'Large bag', 'bag', { cut: 'big', cloth: 'Leather', hem: 'hand' }),
    K('crossbag', 'Small bag with a long strap', 'bag', { cloth: 'Leather', hem: 'cross' }),
    K('backpack', 'Backpack', 'bag', { cloth: 'Nylon', hem: 'back' }),
    /* scarves: worn round the neck. hem says how: 'hang' (two ends down the front) or 'tuck' (the ends inside the coat) */
    K('scarf', 'Scarf', 'scarf', { cloth: 'Wool knit', hem: 'hang' }),
    K('tuckscarf', 'Scarf, inside the coat', 'scarf', { cloth: 'Wool knit', hem: 'tuck' }),
    K('checkscarf', 'Checked scarf', 'scarf', { cloth: 'Wool', hem: 'hang', pattern: 'check' }),
    K('finescarf', 'Thin wool scarf', 'scarf', { cloth: 'Cashmere', hem: 'hang' }),
    K('belt', 'Belt', 'belt', { cloth: 'Leather', hem: 'waist' }),
    K('widebelt', 'Wide belt', 'belt', { cut: 'wide', cloth: 'Leather', hem: 'waist' }),
    K('tights', 'Tights', 'tights', { cloth: 'Nylon', hem: 'full' }),
    K('sheertights', 'Thin tights', 'tights', { cut: 'sheer', cloth: 'Nylon', hem: 'full' }),
    /* on the head. A second colour is the brim and button of a cap, the band and pom-pom of a knitted hat, the ribbon of a sun hat */
    K('cap', 'Baseball cap', 'hat', { cut: 'cap', cloth: 'Cotton', hem: 'head' }),
    K('twocap', 'Cap with a coloured brim', 'hat', { cut: 'cap', cloth: 'Cotton', hem: 'head', pattern: 'trim' }),
    K('beanie', 'Knitted hat', 'hat', { cut: 'beanie', cloth: 'Wool knit', hem: 'head' }),
    K('pombeanie', 'Knitted hat with a pom-pom', 'hat', { cut: 'pom', cloth: 'Wool knit', hem: 'head' }),
    K('sunhat', 'Straw sun hat', 'hat', { cut: 'sun', cloth: 'Straw', hem: 'head', pattern: 'trim' })
  ];
  const KBY = {}; KITS.forEach(k => KBY[k.id] = k);
  const KIND_WORD = { top: 'Tops', trousers: 'Trousers and shorts', skirt: 'Skirts', dress: 'Dresses', layer: 'Jackets and coats', shoes: 'Shoes', bag: 'Bags', scarf: 'Scarves', belt: 'Belts', tights: 'Tights', hat: 'Hats and caps' };

  /* ---- the colours one person can draw on ---- */
  const hueOf = lab => (Math.atan2(lab[2], lab[1]) * 180 / Math.PI + 360) % 360, chr = lab => Math.hypot(lab[1], lab[2]);
  const bankCache = {};
  function bank(skin, tone) {
    const pal = S.complexion(skin || '#d7bd96', tone || {}), key = pal.col.key; if (bankCache[key]) return bankCache[key];
    const sk = S.hexLab(skin || '#d7bd96'), all = pal.all, face = o => o.s >= 0.3;   /* acceptable near the face: the score alone decides, no hue is shut out */
    /* the plain cloth colours are read against this skin in the same way as Wada's */
    const by = Object.assign({}, pal.by); S.CLOTH.forEach(w => { by[w.name] = Object.assign({ w, slot: S.slotOf(w.lab), fam: S.famOf(w.lab) }, S.clothEffect(sk, w.lab, pal.col)); });
    /* the best colour that passes a test: one that is good near the face first, then one that is acceptable, then any */
    const best = (f, near) => all.find(o => f(o) && S.isGood(o)) || all.find(o => f(o) && face(o)) || (near ? null : all.find(f)) || null;
    const among = (names, near) => best(o => names.indexOf(o.w.name) >= 0, near);
    /* a neutral: the first in this order that is good near this face; if none is, the first that is acceptable; if none, the first */
    const pick = names => { const c = names.map(n => by[n]).filter(Boolean); return c.find(S.isGood) || c.find(face) || c[0]; };
    const L = o => o.w.lab[0], C = o => chr(o.w.lab), H = o => hueOf(o.w.lab), sl = n => o => o.slot === n;
    const named = n => by[n];
    const b = {
      pal,
      white: pick(['White', 'Ivory', 'Cream']), cream: pick(['Ivory', 'Cream', 'Ecru']),
      black: named('Black'), charcoal: pick(['Charcoal', 'Slate Color']),
      dark: best(sl('Dark'), true),
      navy: pick(['Navy', 'Dark Tyrian Blue', 'Deep Indigo']),
      grey: pick(['Grey', 'Deep Violet / Plumbeous', 'Warm Gray']), pale: pick(['Light grey', 'Neutral Gray', 'Warm Gray']),
      camel: pick(['Camel', 'Maple', 'Tan', 'Isabella Color']), stone: pick(['Stone', 'Ecru', 'Cream', 'Light grey']),
      chocolate: pick(['Chocolate', 'Vandyke Brown']), olive: pick(['Army green', 'Deep Grayish Olive', 'Lincoln Green']), burgundy: pick(['Burgundy', 'Pansy Purple', 'Vandyke Red']),
      light: null,
      mid: among(['Deep Violet / Plumbeous', 'Light Grayish Olive', 'Light Brownish Olive', 'Andover Green', 'Dark Medici Blue', 'Light Brown Drab', 'Slate Color'], true),
      accent: best(sl('Colour'), true),
      deep: best(o => o.slot === 'Colour' && L(o) < 40, true),
      soft: best(o => o.slot === 'Colour' && L(o) > 70 && C(o) < 27, true) || best(o => o.slot === 'Colour' && L(o) > 68 && C(o) < 42, true),
      soft2: null,
      bright: best(o => o.slot === 'Colour' && C(o) > 50 && L(o) > 40 && L(o) < 75, true),
      earth: best(o => o.slot === 'Colour' && L(o) > 26 && L(o) < 60 && C(o) > 20 && C(o) < 58 && H(o) > 28 && H(o) < 112, true),
      earth2: null,
      blue: best(o => o.slot === 'Colour' && o.fam === 'blue' && L(o) > 60, true),
      denim: named('Dark Tyrian Blue'), denimMid: named('Denim blue'), denimLight: named('Light denim'),
      /* a colour that is not good near the face still has a place: below the waist */
      below: pal.away.find(o => o.s > -1) || null,
      brown: named('Chocolate'), tan: named('Tan')
    };
    const apart = (o, f) => o ? best(x => f(x) && S.dE(x.w.lab, o.w.lab) > 22, true) : null;
    b.light = b.stone;
    b.soft2 = apart(b.soft, o => o.slot === 'Colour' && L(o) > 70 && C(o) < 27) || apart(b.soft, o => o.slot === 'Colour' && L(o) > 68 && C(o) < 42) || b.light;
    b.earth2 = apart(b.earth, o => o.slot === 'Colour' && L(o) > 26 && L(o) < 60 && C(o) > 20 && C(o) < 58 && H(o) > 28 && H(o) < 150) || b.mid;
    /* when a person has no good colour of one sort, the nearest sort that is good stands in for it */
    const back = { light: ['white', 'grey'], mid: ['grey', 'dark'], grey: ['mid', 'dark'], camel: ['light', 'mid', 'dark'], deep: ['accent', 'dark'], soft: ['light', 'white'], soft2: ['light', 'white'], bright: ['accent', 'deep'], earth: ['deep', 'accent', 'dark'], earth2: ['mid', 'dark'], blue: ['light', 'white'], accent: ['dark'], white: ['light'], dark: ['black'] };
    Object.keys(back).forEach(k => { if (!b[k]) { const alt = back[k].find(a => b[a]); b[k] = alt ? b[alt] : named('Black'); } });
    Object.keys(b).forEach(k => { if (k !== 'pal' && !b[k]) b[k] = named('Black'); });
    return (bankCache[key] = b);
  }

  /* ---- styles: each is a short rule and five outfits. l layer, t top, d dress, b bottom, s shoes, g bag, e belt, h tights; the word after ':' names a colour in the bank.
     tuck: the top goes into the waistband. That one change shows the waist and makes the legs read longer, so most outfits with trousers use it ---- */
  const STYLES = [
    { id: 'classic', name: 'Classic', say: 'Simple shapes that stay in fashion for many years. Dark blue, white, grey, beige and black.', rule: 'One dark colour, one white, and one more quiet colour.',
      looks: [
        { n: 'Blazer, T-shirt and jeans', y: 'A dark blazer, a white T-shirt tucked into blue jeans, a belt and loafers. Each piece also goes with most other clothes.', l: 'blazer:navy', t: 'tee:white', b: 'jeans:denimMid', e: 'belt:brown', s: 'loafers:brown', g: 'handbag:brown', tuck: 1 },
        { n: 'Trench coat, stripes and jeans', y: 'A long beige coat worn open over a striped top and jeans that show the ankle.', l: 'trench:camel', t: 'breton:white+navy', b: 'cropjeans:denim', s: 'pointedflats:black', g: 'crossbag:black', tuck: 1 },
        { n: 'Herringbone coat over black', y: 'A long grey wool coat. Its cloth is herringbone: fine lines that meet in rows of V. All under it is black.', l: 'herringcoat:charcoal+pale', t: 'highneck:black', b: 'formal:black', s: 'heelboots:black', g: 'handbag:black', tuck: 1 },
        { n: 'White shirt and black trousers', y: 'Only two colours. The shirt is tucked in, so the belt shows and the legs look long.', t: 'shirt:white', b: 'ankletr:black', e: 'belt:black', s: 'loafers:black', g: 'tote:tan', tuck: 1 },
        { n: 'Shirt dress, belt and tall boots', y: 'One dress with a belt at the waist. The boots meet the hem, so no skin breaks the line.', d: 'shirtdress:navy', e: 'belt:tan', s: 'tallboots:tan', g: 'handbag:tan' } ] },
    { id: 'minimal', name: 'Minimal', say: 'Few pieces and no decoration. One or two colours.', rule: 'All the pieces are close in colour.',
      looks: [
        { n: 'All black, wide trousers', y: 'One black line from the neck to the floor. The belt buckle is the only bright point.', t: 'highneck:black', b: 'widelong:black', e: 'belt:black', s: 'heelboots:black', g: 'handbag:black', tuck: 1 },
        { n: 'Light coat over black', y: 'One dark colour under a long light coat.', l: 'longcoat:stone', t: 'longtee:black', b: 'narrow:black', s: 'ankleboots:black', g: 'tote:black', tuck: 1 },
        { n: 'White T-shirt and light trousers', y: 'Two light colours that are close together, and white shoes.', t: 'tee:white', b: 'widelong:cream', e: 'belt:tan', s: 'whiteshoes:white', g: 'tote:tan', tuck: 1 },
        { n: 'Long sleeveless dress', y: 'One colour from the shoulder to the ankle, and flat pointed shoes.', d: 'tankdress:black', s: 'pointedflats:black', g: 'tote:black' },
        { n: 'Light sweater and silk skirt', y: 'One light colour in two cloths: wool above, silk below. Dark tall boots end the outfit.', t: 'shortknit:cream', b: 'silkskirt:stone', s: 'heeltall:chocolate', g: 'handbag:chocolate' } ] },
    { id: 'elegant', name: 'Elegant', say: 'Smooth cloth, long lines and quiet colours.', rule: 'The top and the bottom are one colour. That makes one long line.',
      looks: [
        { n: 'Silk shirt and wide trousers', y: 'The shirt and the trousers are one light colour. Silk above, wool below, and a heel under the long hem.', t: 'silkshirt:cream', b: 'widelong:cream', e: 'belt:tan', s: 'pumps:tan', g: 'handbag:tan', tuck: 1 },
        { n: 'Silk dress and large blazer', y: 'A black blazer over a silk dress: a matt cloth over a shiny cloth.', d: 'slipdress:deep', l: 'bigblazer:black', s: 'pumps:black', g: 'handbag:black' },
        { n: 'Long coat, three beige colours', y: 'Coat, sweater and trousers are three beige colours that are close together.', l: 'longcoat:camel', t: 'highneck:cream', b: 'formal:stone', s: 'heelboots:tan', g: 'handbag:chocolate', tuck: 1 },
        { n: 'Black sweater and silk skirt', y: 'A black sweater tucked into a silk skirt in a deep colour, with tall black boots.', t: 'highneck:black', b: 'silkskirt:deep', e: 'belt:black', s: 'heeltall:black', g: 'handbag:black', tuck: 1 },
        { n: 'Long sweater dress and wide belt', y: 'One long knit dress. The wide belt marks the waist.', d: 'knitlong:stone', e: 'widebelt:chocolate', s: 'heeltall:chocolate', g: 'handbag:chocolate' } ] },
    { id: 'relaxed', name: 'Relaxed', say: 'Soft, easy clothes for every day. Cotton, denim and knit.', rule: 'Soft cloth, easy shapes, flat shoes.',
      looks: [
        { n: 'Sweater and jeans', y: 'A light sweater, blue jeans and white sports shoes.', t: 'crewknit:cream', b: 'jeans:denimMid', s: 'whiteshoes:white', g: 'tote:tan' },
        { n: 'Denim jacket and black jeans', y: 'A blue denim jacket over a white T-shirt and black jeans.', l: 'denimjacket:denimMid', t: 'tee:white', b: 'jeans:black', e: 'belt:black', s: 'whiteshoes:white', tuck: 1 },
        { n: 'Linen shirt and linen trousers', y: 'Linen above and below, in two light colours. Good in hot weather.', t: 'linenshirt:white', b: 'linentr:stone', e: 'belt:tan', s: 'sandals:tan', g: 'tote:tan', tuck: 1 },
        { n: 'Long sweater and narrow trousers', y: 'A long loose sweater over narrow trousers: loose above, narrow below.', t: 'longknit:grey', b: 'narrow:black', s: 'chunkyboots:black', g: 'crossbag:black' },
        { n: 'Sweater dress and sports shoes', y: 'One soft dress, white sports shoes and a small bag.', d: 'knitdress:grey', s: 'whiteshoes:white', g: 'crossbag:black' } ] },
    { id: 'romantic', name: 'Romantic', say: 'Soft cloth and soft colours, in simple shapes.', rule: 'One soft colour. The other pieces are white, cream or black.',
      looks: [
        { n: 'Silk top, silk skirt and blazer', y: 'A small silk top and a silk skirt in a soft colour, under a light blazer.', l: 'linenblazer:cream', t: 'cami:cream', b: 'silkskirt:soft', s: 'pointedflats:tan', g: 'handbag:tan', tuck: 1 },
        { n: 'Dotted silk dress and tall boots', y: 'A dark silk dress with small light dots, a belt at the waist, and tall boots.', d: 'dotdress:navy+white', e: 'belt:black', s: 'heeltall:black', g: 'handbag:black' },
        { n: 'Square-neck top and flared jeans', y: 'A small white top with jeans that are wider below the knee, and a low heel.', t: 'squaretop:white', b: 'flarejeans:denim', e: 'belt:tan', s: 'blockheels:tan', g: 'handbag:tan', tuck: 1 },
        { n: 'Soft sweater and short skirt', y: 'A short sweater in a soft colour, a short skirt, thin tights and tall boots.', t: 'shortknit:soft', b: 'shortskirt:black', h: 'sheertights:black', s: 'heeltall:black', g: 'crossbag:black' },
        { n: 'Silk dress and short jacket', y: 'A long silk dress in a soft colour under a short jacket.', d: 'slipdress:soft', l: 'tweedjacket:cream', s: 'blockheels:tan', g: 'handbag:tan' } ] },
    { id: 'preppy', name: 'Preppy', say: 'Neat clothes that come from school and sport: stripes, checks, dark blue and white.', rule: 'Dark blue and white, with one bright colour or one pattern.',
      looks: [
        { n: 'Blazer, sweater and pleated skirt', y: 'A dark blazer and a light sweater with a short checked skirt, thin tights and loafers.', l: 'blazer:navy', t: 'crewknit:cream', b: 'checkskirt:navy+grey', h: 'sheertights:black', s: 'chunkyloafers:black', g: 'crossbag:black' },
        { n: 'Striped shirt and cotton trousers', y: 'A striped shirt tucked into light cotton trousers, with a brown belt and brown loafers.', t: 'stripeshirt:white+blue', b: 'cotton:stone', e: 'belt:brown', s: 'loafers:brown', g: 'tote:brown', tuck: 1 },
        { n: 'V-neck sweater and shorts', y: 'A bright sweater with dark shorts to the knee.', t: 'vknit:bright', b: 'kneeshorts:navy', s: 'loafers:brown', g: 'tote:tan' },
        { n: 'Polo shirt and white jeans', y: 'Dark blue above and white below, with a belt and white shoes.', t: 'polo:navy', b: 'jeans:white', e: 'belt:tan', s: 'whiteshoes:white', g: 'tote:tan', tuck: 1 },
        { n: 'Houndstooth jacket and jeans', y: 'The jacket is houndstooth: a small check in black and white. It is the only pattern. All the other pieces are plain.', l: 'toothjacket:black+white', t: 'highneck:black', b: 'cropjeans:denim', e: 'belt:black', s: 'loafers:black', g: 'handbag:black', tuck: 1 } ] },
    { id: 'edgy', name: 'Edgy', say: 'Sharp lines and strong contrast. Black, leather and boots.', rule: 'Black next to white: a strong contrast.',
      looks: [
        { n: 'Leather jacket and T-shirt', y: 'Black leather over a white T-shirt, black jeans and heavy boots.', l: 'leatherjacket:black', t: 'tee:white', b: 'jeans:black', e: 'belt:black', s: 'chunkyboots:black', tuck: 1 },
        { n: 'Long coat and leather skirt', y: 'All black: a long coat, a high neck, a leather skirt, thin tights and tall boots.', l: 'longcoat:black', t: 'highneck:black', b: 'leatherskirt:black', h: 'sheertights:black', s: 'heeltall:black', tuck: 1 },
        { n: 'Large blazer and leather trousers', y: 'A large blazer over a white top and leather trousers, with a thin heel.', l: 'bigblazer:black', t: 'tank:white', b: 'leathertr:black', s: 'thinboots:black', g: 'handbag:black', tuck: 1 },
        { n: 'Silk dress and leather jacket', y: 'A long black silk dress under a short leather jacket, with heavy boots.', d: 'slipdress:black', l: 'leatherjacket:black', s: 'chunkyboots:black', g: 'crossbag:black' },
        { n: 'Long leather coat', y: 'A long brown leather coat over black.', l: 'leathercoat:chocolate', t: 'longtee:black', b: 'jeans:black', e: 'belt:black', s: 'heelboots:black', tuck: 1 } ] },
    { id: 'bohemian', name: 'Bohemian', say: 'Brown, cream and denim, with suede, a wide belt and boots.', rule: 'Colours from earth and plants, and one wide shape.',
      looks: [
        { n: 'Suede jacket and flared jeans', y: 'A suede jacket, a white T-shirt and jeans that are wider below the knee, with a wide belt.', l: 'suedejacket:camel', t: 'tee:white', b: 'flarejeans:denim', e: 'widebelt:brown', s: 'heelboots:brown', g: 'crossbag:tan', tuck: 1 },
        { n: 'Long dress, belt and boots', y: 'A long dress in an earth colour. The belt marks the waist.', d: 'longdress:earth', e: 'widebelt:brown', s: 'heelboots:brown', g: 'tote:tan' },
        { n: 'Sweater and long denim skirt', y: 'A cream sweater with a long straight denim skirt and tall boots.', t: 'shortknit:cream', b: 'denimlong:denimMid', e: 'belt:brown', s: 'tallboots:brown', g: 'crossbag:tan' },
        { n: 'Silk shirt and corduroy trousers', y: 'A silk shirt in an earth colour tucked into brown corduroy trousers.', t: 'silkshirt:earth', b: 'cord:chocolate', e: 'belt:tan', s: 'heelboots:tan', g: 'tote:tan', tuck: 1 },
        { n: 'Waistcoat and wide trousers', y: 'A closed waistcoat and wide trousers in one beige colour.', l: 'waistcoat:stone', t: 'tank:white', b: 'widelong:stone', s: 'blockheels:tan', g: 'handbag:tan', tuck: 1 } ] }
  ];
  STYLES.push(
    { id: 'tailored', name: 'Tailored', say: 'Suits, jackets and straight trousers, with clear shoulders.', rule: 'A jacket with clear shoulders over straight trousers.',
      looks: [
        { n: 'Glen check suit and sports shoes', y: 'The jacket and the trousers are one cloth: a fine grey check. A white T-shirt and white shoes make the suit less formal.', l: 'glenblazer:charcoal+pale', t: 'tee:white', b: 'glentr:charcoal+pale', e: 'belt:black', s: 'whiteshoes:white', g: 'tote:black', tuck: 1 },
        { n: 'Black suit', y: 'A black jacket and black trousers to the floor, with a heel under the hem.', l: 'blazer:black', t: 'silktee:white', b: 'widelong:black', e: 'belt:black', s: 'pumps:black', g: 'handbag:black', tuck: 1 },
        { n: 'Striped suit', y: 'Thin stripes on the jacket and the trousers, and a plain black top under them.', l: 'pinblazer:charcoal+pale', t: 'highneck:black', b: 'stripetr:charcoal+pale', s: 'heelboots:black', tuck: 1 },
        { n: 'Coat with large squares and black', y: 'A beige coat with thin dark lines in large squares. It is the only pattern. All under it is black.', l: 'panecoat:camel+chocolate', t: 'highneck:black', b: 'formal:black', e: 'belt:black', s: 'heelboots:black', g: 'handbag:black', tuck: 1 },
        { n: 'Linen suit', y: 'A light linen suit with a white T-shirt and flat shoes.', l: 'linenblazer:stone', t: 'tee:white', b: 'linentr:stone', e: 'belt:tan', s: 'loafers:tan', g: 'tote:tan', tuck: 1 } ] },
    { id: 'sporty', name: 'Sporty', say: 'Clothes that come from sport: sweatshirts, soft trousers and sports shoes.', rule: 'Soft cotton, simple shapes and sports shoes.',
      looks: [
        { n: 'Puffer vest and grey sweatshirt', y: 'A dark blue padded vest over a grey sweatshirt and grey soft trousers.', l: 'puffervest:navy', t: 'sweatshirt:grey', b: 'joggers:grey', s: 'whiteshoes:white', g: 'crossbag:black' },
        { n: 'Polo shirt and shorts', y: 'White above, dark blue below, white shoes.', t: 'polo:white', b: 'kneeshorts:navy', e: 'belt:tan', s: 'whiteshoes:white', tuck: 1 },
        { n: 'Bomber jacket and jeans', y: 'A short green jacket over a white T-shirt and black jeans.', l: 'bomber:olive', t: 'tee:white', b: 'jeans:black', e: 'belt:black', s: 'whiteshoes:white', tuck: 1 },
        { n: 'T-shirt dress and denim jacket', y: 'One simple dress, a denim jacket and sports shoes.', d: 'teedress:black', l: 'denimjacket:denimMid', s: 'whiteshoes:white', g: 'crossbag:black' },
        { n: 'Sleeveless top and soft trousers', y: 'Two plain pieces for hot weather or for exercise.', t: 'tank:white', b: 'joggers:black', s: 'whiteshoes:white', g: 'crossbag:black', tuck: 1 } ] },
    { id: 'street', name: 'Street', say: 'Fashion from the city: large jackets, wide trousers, denim and sports shoes.', rule: 'One large or loose piece, and sports shoes or boots.',
      looks: [
        { n: 'Denim jacket and jeans', y: 'The jacket and the jeans are the same blue, with white between them.', l: 'denimjacket:denimMid', t: 'tee:white', b: 'jeans:denimMid', e: 'belt:black', s: 'whiteshoes:white', tuck: 1 },
        { n: 'Puffer jacket, hoodie and wide jeans', y: 'A black padded jacket over a grey hoodie and wide light blue jeans.', l: 'puffer:black', t: 'hoodie:grey', b: 'widejeans:denimLight', s: 'whiteshoes:white', g: 'crossbag:black' },
        { n: 'Short T-shirt and wide trousers', y: 'Small above, wide below. The belt sits between them.', t: 'croptee:white', b: 'widelong:black', e: 'belt:black', s: 'chunkyloafers:black', g: 'crossbag:black' },
        { n: 'Bomber jacket and short skirt', y: 'A black jacket, a white T-shirt and a short denim skirt, with tights and heavy boots.', l: 'bomber:black', t: 'tee:white', b: 'denimskirt:denim', h: 'tights:black', s: 'chunkyboots:black', tuck: 1 },
        { n: 'Leather jacket and long denim skirt', y: 'A short leather jacket above a long straight denim skirt.', l: 'leatherjacket:black', t: 'tee:black', b: 'denimlong:denimMid', e: 'belt:black', s: 'chunkyloafers:black', tuck: 1 } ] },
    { id: 'evening', name: 'Evening', say: 'Clothes for a dinner, a party or a formal event.', rule: 'One dark or deep colour, and cloth that shines a little.',
      looks: [
        { n: 'Long silk dress', y: 'Silk in one deep colour, high heels and a small bag.', d: 'slipdress:deep', s: 'pumps:black', g: 'handbag:black' },
        { n: 'Velvet blazer and wide trousers', y: 'All black. Velvet, silk and wool make the difference.', l: 'velvetblazer:black', t: 'cami:black', b: 'widelong:black', s: 'pumps:black', g: 'handbag:black', tuck: 1 },
        { n: 'White silk shirt and long skirt', y: 'A white silk shirt tucked into a long straight black skirt.', t: 'silkshirt:white', b: 'longpencil:black', e: 'belt:black', s: 'pumps:black', g: 'handbag:black', tuck: 1 },
        { n: 'Velvet dress', y: 'Velvet in a deep colour. The cloth is the decoration.', d: 'velvetdress:deep', s: 'pumps:black', g: 'handbag:black' },
        { n: 'Short dress and long coat', y: 'A short black dress and thin tights under a long coat.', d: 'shortdress:black', l: 'longcoat:camel', h: 'sheertights:black', s: 'pumps:black', g: 'handbag:black' } ] }
  );
  const MEN = {
    classic: ['Simple shapes that stay in fashion for many years. Dark blue, white, grey, beige and brown.', [
      { n: 'Navy blazer, white shirt and jeans', y: 'A navy blazer over a white shirt and blue jeans. Brown belt, brown loafers.', l: 'blazer:navy', t: 'shirt:white', b: 'jeans:denimMid', e: 'belt:brown', s: 'loafers:brown', tuck: 1 },
      { n: 'Trench coat, sweater and trousers', y: 'A beige trench coat over a navy sweater and grey trousers.', l: 'trench:camel', t: 'crewknit:navy', b: 'formal:charcoal', s: 'ankleboots:brown' },
      { n: 'Herringbone coat over black', y: 'A grey herringbone coat. All under it is black.', l: 'herringcoat:charcoal+pale', t: 'highneck:black', b: 'formal:black', s: 'ankleboots:black' },
      { n: 'Light blue shirt and cotton trousers', y: 'A light blue shirt tucked into beige trousers. The belt and the shoes are the same brown.', t: 'shirt:blue', b: 'cotton:stone', e: 'belt:brown', s: 'loafers:brown', tuck: 1 },
      { n: 'White T-shirt and dark jeans', y: 'Two plain pieces that fit well, and clean white shoes.', t: 'tee:white', b: 'jeans:denim', e: 'belt:brown', s: 'whiteshoes:white' } ]],
    minimal: ['Few pieces and no decoration. One or two colours.', [
      { n: 'All black', y: 'One black line from the neck to the floor.', t: 'highneck:black', b: 'formal:black', s: 'ankleboots:black' },
      { n: 'Long coat over black', y: 'One dark colour under a long light coat.', l: 'longcoat:stone', t: 'longtee:black', b: 'narrow:black', s: 'ankleboots:black' },
      { n: 'White T-shirt and black trousers', y: 'Two colours, no pattern, white shoes.', t: 'tee:white', b: 'narrow:black', s: 'whiteshoes:white' },
      { n: 'Grey sweater and grey trousers', y: 'Two greys that are close together.', t: 'crewknit:grey', b: 'formal:charcoal', s: 'whiteshoes:white' },
      { n: 'Black shirt and black jeans', y: 'One colour in two cloths: cotton and denim.', t: 'shirt:black', b: 'jeans:black', s: 'loafers:black' } ]],
    elegant: ['Smooth cloth, long lines and quiet colours.', [
      { n: 'Camel coat over cream', y: 'A camel coat over a cream sweater and beige trousers: three beige colours that are close together.', l: 'longcoat:camel', t: 'highneck:cream', b: 'formal:stone', s: 'ankleboots:chocolate' },
      { n: 'Charcoal suit with a high neck', y: 'A suit without a tie: a fine sweater takes the place of the shirt.', l: 'blazer:charcoal', t: 'highneck:black', b: 'formal:charcoal', s: 'loafers:black' },
      { n: 'Fine sweater and grey trousers', y: 'A V-neck sweater in a deep colour with grey wool trousers.', t: 'vknit:deep', b: 'formal:charcoal', s: 'loafers:brown' },
      { n: 'Suede jacket and cream trousers', y: 'Soft suede above, light wool below.', l: 'suedejacket:chocolate', t: 'crewknit:cream', b: 'formal:cream', s: 'loafers:chocolate' },
      { n: 'White shirt and navy trousers', y: 'A white shirt tucked into navy trousers, with a brown belt.', t: 'shirt:white', b: 'formal:navy', e: 'belt:brown', s: 'loafers:brown', tuck: 1 } ]],
    relaxed: ['Soft, easy clothes for every day. Cotton, denim and knit.', [
      { n: 'Sweater and jeans', y: 'A light sweater, blue jeans and white sports shoes.', t: 'crewknit:cream', b: 'jeans:denimMid', s: 'whiteshoes:white' },
      { n: 'Checked shirt over a T-shirt', y: 'A corduroy jacket over a checked shirt and dark jeans.', l: 'shirtjacket:olive', t: 'checkshirt:navy+cream', b: 'jeans:denim', s: 'chunkyboots:brown' },
      { n: 'Linen shirt and linen trousers', y: 'Linen above and below, in two light colours. Good in hot weather.', t: 'linenshirt:white', b: 'linentr:stone', s: 'loafers:tan' },
      { n: 'Denim jacket and black jeans', y: 'A blue denim jacket over a white T-shirt and black jeans.', l: 'denimjacket:denimMid', t: 'tee:white', b: 'jeans:black', s: 'whiteshoes:white' },
      { n: 'Sweatshirt and cotton trousers', y: 'A grey sweatshirt with beige trousers.', t: 'sweatshirt:grey', b: 'cotton:stone', s: 'whiteshoes:white', g: 'backpack:black' } ]],
    preppy: ['Neat clothes that come from school and sport: stripes, checks, dark blue and white.', [
      { n: 'Blazer, striped shirt and beige trousers', y: 'A navy blazer over a striped shirt, with beige trousers.', l: 'blazer:navy', t: 'stripeshirt:white+blue', b: 'cotton:stone', e: 'belt:brown', s: 'loafers:brown', tuck: 1 },
      { n: 'Polo shirt and cotton trousers', y: 'Navy above and beige below, with white shoes.', t: 'polo:navy', b: 'cotton:stone', e: 'belt:brown', s: 'whiteshoes:white', tuck: 1 },
      { n: 'V-neck sweater and shorts', y: 'A bright sweater with navy shorts to the knee.', t: 'vknit:bright', b: 'kneeshorts:navy', s: 'loafers:brown' },
      { n: 'Houndstooth jacket and jeans', y: 'The jacket is the only pattern. All the other pieces are plain.', l: 'toothjacket:charcoal+cream', t: 'shirt:white', b: 'jeans:denim', e: 'belt:brown', s: 'loafers:brown', tuck: 1 },
      { n: 'Sweater and corduroy trousers', y: 'A cream sweater with brown corduroy.', t: 'crewknit:cream', b: 'cord:chocolate', s: 'loafers:chocolate' } ]],
    edgy: ['Sharp lines and strong contrast. Black, leather and boots.', [
      { n: 'Leather jacket and T-shirt', y: 'Black leather over a white T-shirt, black jeans and heavy boots.', l: 'leatherjacket:black', t: 'tee:white', b: 'slimjeans:black', e: 'belt:black', s: 'chunkyboots:black' },
      { n: 'Long black coat', y: 'All black, with a long coat.', l: 'longcoat:black', t: 'highneck:black', b: 'slimjeans:black', s: 'chunkyboots:black' },
      { n: 'Black bomber and grey jeans', y: 'A short black jacket over a black T-shirt and dark grey jeans.', l: 'bomber:black', t: 'tee:black', b: 'jeans:charcoal', s: 'ankleboots:black' },
      { n: 'Long leather coat', y: 'A long brown leather coat over black.', l: 'leathercoat:chocolate', t: 'longtee:black', b: 'jeans:black', s: 'chunkyboots:black' },
      { n: 'Denim shirt and black jeans', y: 'A dark denim shirt over black jeans, with boots.', t: 'denimshirt:denim', b: 'jeans:black', e: 'belt:black', s: 'ankleboots:black' } ]],
    bohemian: ['Brown, cream and denim, with suede and boots.', [
      { n: 'Suede jacket and jeans', y: 'A camel suede jacket, a white T-shirt and blue jeans.', l: 'suedejacket:camel', t: 'tee:white', b: 'jeans:denimMid', e: 'belt:brown', s: 'ankleboots:brown' },
      { n: 'Long linen shirt', y: 'A long loose shirt over linen trousers.', t: 'tunic:white', b: 'linentr:stone', s: 'sandals:brown' },
      { n: 'Earth-colour shirt and corduroy', y: 'A linen shirt in an earth colour with brown corduroy trousers.', t: 'linenshirt:earth', b: 'cord:chocolate', e: 'belt:tan', s: 'ankleboots:tan' },
      { n: 'Cardigan and denim shirt', y: 'A brown cardigan open over a denim shirt.', l: 'cardigan:chocolate', t: 'denimshirt:denimMid', b: 'cotton:stone', s: 'ankleboots:brown' },
      { n: 'Waistcoat and white shirt', y: 'A closed waistcoat over a white shirt, with jeans.', l: 'waistcoat:chocolate', t: 'shirt:white', b: 'jeans:denim', s: 'ankleboots:brown', tuck: 1 } ]],
    tailored: ['Suits, jackets and straight trousers, with clear shoulders.', [
      { n: 'Navy suit and white shirt', y: 'The suit that does the most: work, a wedding or an interview.', l: 'blazer:navy', t: 'shirt:white', b: 'formal:navy', e: 'belt:brown', s: 'loafers:brown', tuck: 1 },
      { n: 'Glen check suit', y: 'The jacket and the trousers are one cloth: a fine grey check.', l: 'glenblazer:charcoal+pale', t: 'shirt:white', b: 'glentr:charcoal+pale', e: 'belt:black', s: 'loafers:black', tuck: 1 },
      { n: 'Striped suit', y: 'Thin stripes on the jacket and the trousers, with a light blue shirt.', l: 'pinblazer:navy+pale', t: 'shirt:blue', b: 'stripetr:navy+pale', e: 'belt:brown', s: 'loafers:brown', tuck: 1 },
      { n: 'Coat with large squares over black', y: 'The coat is the only pattern.', l: 'panecoat:camel+chocolate', t: 'highneck:black', b: 'formal:black', s: 'ankleboots:black' },
      { n: 'Linen suit', y: 'A light linen suit with a white shirt, for warm days.', l: 'linenblazer:stone', t: 'linenshirt:white', b: 'linentr:stone', e: 'belt:tan', s: 'loafers:tan', tuck: 1 } ]],
    sporty: ['Clothes that come from sport: sweatshirts, soft trousers and sports shoes.', [
      { n: 'Puffer vest and sweatshirt', y: 'A navy padded vest over a grey sweatshirt and soft trousers.', l: 'puffervest:navy', t: 'sweatshirt:grey', b: 'joggers:charcoal', s: 'whiteshoes:white' },
      { n: 'Polo shirt and shorts', y: 'White above, navy below, white shoes.', t: 'polo:white', b: 'kneeshorts:navy', s: 'whiteshoes:white' },
      { n: 'Bomber jacket and jeans', y: 'A short green jacket over a white T-shirt and black jeans.', l: 'bomber:olive', t: 'tee:white', b: 'jeans:black', s: 'whiteshoes:white' },
      { n: 'T-shirt and soft trousers', y: 'Two plain pieces for exercise or for home.', t: 'tee:charcoal', b: 'joggers:black', s: 'whiteshoes:white' },
      { n: 'Hoodie, shorts and cap', y: 'A hoodie with shorts to the knee.', t: 'hoodie:grey', b: 'kneeshorts:black', s: 'whiteshoes:white', c: 'cap:navy' } ]],
    street: ['Fashion from the city: large jackets, wide trousers, denim and sports shoes.', [
      { n: 'Puffer jacket, hoodie and wide jeans', y: 'A black padded jacket over a grey hoodie and wide light jeans.', l: 'puffer:black', t: 'hoodie:grey', b: 'widejeans:denimLight', s: 'whiteshoes:white' },
      { n: 'Denim jacket and jeans', y: 'The jacket and the jeans are the same blue, with white between them.', l: 'denimjacket:denimMid', t: 'tee:white', b: 'jeans:denimMid', s: 'whiteshoes:white' },
      { n: 'Bomber and wide trousers', y: 'Short above, wide below.', l: 'bomber:black', t: 'tee:white', b: 'wide:black', s: 'chunkyloafers:black' },
      { n: 'Hoodie and wide jeans', y: 'One loose shape, a cap and white shoes.', t: 'hoodie:black', b: 'widejeans:denimMid', s: 'whiteshoes:white', c: 'cap:black' },
      { n: 'Corduroy jacket and cap', y: 'A green jacket worn like a shirt, with black trousers.', l: 'shirtjacket:olive', t: 'tee:white', b: 'wide:black', s: 'whiteshoes:white', c: 'beanie:black' } ]],
    evening: ['Clothes for a dinner, a party or a formal event.', [
      { n: 'Black suit and white shirt', y: 'The formal choice. Black shoes, black belt.', l: 'blazer:black', t: 'shirt:white', b: 'formal:black', e: 'belt:black', s: 'loafers:black', tuck: 1 },
      { n: 'Velvet blazer and black trousers', y: 'Velvet and wool: the cloth is the decoration.', l: 'velvetblazer:deep', t: 'highneck:black', b: 'formal:black', s: 'loafers:black' },
      { n: 'Navy suit with a high neck', y: 'A suit without a tie, for a dinner.', l: 'blazer:navy', t: 'highneck:black', b: 'formal:navy', s: 'loafers:black' },
      { n: 'Black shirt and grey trousers', y: 'A black shirt tucked into dark grey trousers.', t: 'shirt:black', b: 'formal:charcoal', e: 'belt:black', s: 'loafers:black', tuck: 1 },
      { n: 'Dark coat over a white shirt', y: 'A long dark coat over a white shirt and black trousers.', l: 'longcoat:charcoal', t: 'shirt:white', b: 'formal:black', s: 'ankleboots:black', tuck: 1 } ]]
  };
  /* what stands in for a garment of the women's range when the page itself chooses for a man. A garment that the person names is always drawn as named. */
  const MANKIT = { breton: 'longtee', cami: 'tee', tank: 'tee', silkshirt: 'shirt', squaretop: 'tee', shortknit: 'crewknit', longknit: 'crewknit', boattop: 'tee', croptee: 'tee', silktee: 'tee', knitvest: 'vknit',
    flarejeans: 'jeans', widelong: 'formal', culottes: 'linentr', cropjeans: 'jeans', ankletr: 'formal', leathertr: 'slimjeans', shorts: 'kneeshorts', denimshorts: 'kneeshorts', bigblazer: 'blazer', beltcoat: 'trench', tweedjacket: 'checkjacket', longcardigan: 'cardigan', longvest: 'waistcoat',
    flats: 'loafers', pointedflats: 'loafers', blockheels: 'loafers', pumps: 'loafers', heelsandals: 'sandals', heelboots: 'ankleboots', thinboots: 'ankleboots', tallboots: 'ankleboots', heeltall: 'ankleboots', handbag: 'crossbag', widebelt: 'belt', sunhat: 'cap', pombeanie: 'beanie' };
  KITS.forEach(k => { if (k.kind === 'skirt') MANKIT[k.id] = 'formal'; });
  const SBY = {}; STYLES.forEach(s => { SBY[s.id] = s; s.w = { say: s.say, looks: s.looks }; if (MEN[s.id]) s.m = { say: MEN[s.id][0], looks: MEN[s.id][1] }; });
  const ALLST = STYLES.slice(), onFigure = [];
  /* the page shows one person at a time: the list of styles, and what the page chooses by itself, follow that person */
  function figure(sex) { const man = sex === 'm'; if (window.SK.man === man) return; window.SK.man = man; ALLST.forEach(s => Object.assign(s, man && s.m ? s.m : s.w)); STYLES.length = 0; ALLST.forEach(s => { if (!man || s.m) STYLES.push(s); }); onFigure.forEach(f => f(man)); }
  const forMan = id => window.SK.man && MANKIT[id] || id, manOk = k => !!k && k.kind !== 'dress' && k.kind !== 'tights' && !MANKIT[k.id];

  /* ---- from a kit and a colour to a piece the figure can wear ---- */
  const colOf = o => ({ n: o.w ? o.w.name : o.name, hex: (o.w ? o.w.hex : o.hex).toLowerCase() });
  function kitPiece(kit, a, b2, over) {
    const k = typeof kit === 'string' ? KBY[kit] : kit; if (!k || !a) return null;
    const c1 = colOf(a), c2 = b2 ? colOf(b2) : null, sh2 = ({ pin: 12, check: 32, herringbone: 50, houndstooth: 50, glen: 50, pane: 6, dot: 15 })[k.pattern] || 38, cols = k.pattern && c2 ? [Object.assign(c1, { share: 100 - sh2 }), Object.assign(c2, { share: sh2 })] : [Object.assign(c1, { share: 100 })];
    return Object.assign({ id: 'k-' + k.id, kit: k.id, name: k.name, kind: k.kind, cut: k.cut, cloth: k.cloth, hem: k.hem, neck: k.neck, sleeve: k.sleeve, pattern: k.pattern && c2 ? k.pattern : '', open: k.open, vol: k.vol, colours: cols, status: 'kit' }, over || {});
  }
  /* does one of the person's own clothes do the job of this kit? */
  const lenClass = p => p.kind === 'top' ? 't' : p.kind === 'trousers' ? (p.hem === 'short' || p.hem === 'knee' ? 's' : 'l') : p.kind === 'layer' ? (p.hem === 'waist' || p.hem === 'hip' ? 's' : 'l') : p.kind === 'shoes' ? (p.hem === 'low' ? 'low' : p.hem === 'ankle' ? 'ankle' : 'tall') : S.isAcc(p) ? p.hem : (p.hem === 'short' ? 's' : p.hem === 'knee' ? 'k' : 'l');
  /* shoes do the same job when they are the same sort: flat, sports, or with a heel */
  const SHOE_FAM = { '': 'f', pointed: 'f', loafer: 'f', chunky: 'f', sneaker: 's', block: 'h', pump: 'h', sandal: 'o', heelsandal: 'oh' };
  const SPECIAL = /silk|leather|velvet|denim|corduroy|tweed/i, NECKY = { high: 1, strap: 1, boat: 1, square: 1, hood: 1 };
  const clothWord = c => (String(c || '').match(SPECIAL) || [''])[0].toLowerCase();
  const fits = (own, k) => own.kind === k.kind && own.status !== 'consider' && lenClass(own) === lenClass(k) && (k.kind === 'shoes' ? SHOE_FAM[own.cut || ''] === SHOE_FAM[k.cut || ''] : S.isAcc(k) ? (own.cut || '') === (k.cut || '') : (own.cut || '') === (k.cut || '') && (k.kind !== 'layer' || ((own.sleeve === 'none') === (k.sleeve === 'none') && (own.vol === 'puff' || /puffer|padded|quilted|\bdown\b/i.test(own.name || '')) === (k.vol === 'puff'))) && (k.kind !== 'top' && k.kind !== 'dress' || ((own.sleeve === 'none') === (k.sleeve === 'none') && (!NECKY[k.neck] && !NECKY[own.neck] || own.neck === k.neck))) && clothWord(own.cloth) === clothWord(k.cloth) && !!k.pattern === own.colours.length > 1);
  /* and its colour must be able to do the job the outfit gives that piece */
  function roleOk(own, role, bk) { const lab = S.hexLab(own.colours[0].hex), L = lab[0], C = chr(lab), t = bk && bk[role];
    if (own.kind === 'shoes' || S.isAcc(own)) return true;
    if (role === 'soft' || role === 'soft2') return L > 62;
    if ((role === 'denim' || role === 'denimMid') && /denim/i.test(own.cloth || '') && L < 62 && C >= 5) return true;   /* r145: blue jeans are blue jeans, dark or middle */
    if (!t || /^(accent|deep|bright|earth|earth2|blue|below|mid|olive|burgundy)$/.test(role)) return true;
    /* a plain colour does the job of another plain colour when the two are about as light as each other */
    const tl = t.w.lab; return Math.abs(L - tl[0]) < 20 && (chr(tl) > 22 || C < 30); }
  const SLOT_OF = { t: 'top', b: 'bottom', d: 'dress', l: 'layer', s: 'shoes', g: 'bag', e: 'belt', h: 'tights', c: 'hat', k: 'scarf' };

  /* one outfit of a style. ctx: { skin, tone, pieces }. n: which of the style's outfits */
  function compose(style, n, ctx) {
    const st = typeof style === 'string' ? SBY[style] : style, r = st.looks[n % st.looks.length], bk = bank(ctx.skin, ctx.tone), own = (ctx.pieces || []).filter(p => p.status !== 'consider'), used = {}, items = [];
    ['l', 't', 'd', 'b', 's', 'g', 'e', 'h', 'c', 'k'].forEach(slot => {
      if (!r[slot]) return; const parts = r[slot].split(':'), k = KBY[parts[0]], cs = parts[1].split('+');
      /* r78: a striped piece does the job when one of its two colours does */
      const can = p => !used[p.id] && fits(p, k) && (roleOk(p, cs[0], bk) || (!!k.pattern && p.colours.length > 1 && roleOk(Object.assign({}, p, { colours: [p.colours[1]] }), cs[0], bk))), mine = own.find(p => can(p) && p.status === 'view') || own.find(can), tk = slot === 't' && r.tuck ? { tuck: true } : null;
      if (mine) { used[mine.id] = 1; items.push(Object.assign({}, mine, { own: true, slot }, tk)); return; }
      items.push(Object.assign(kitPiece(k, bk[cs[0]] || bk.black, cs[1] ? bk[cs[1]] || bk.white : null), { slot, role: cs[0] }, tk));
    });
    /* one strong colour is enough: if an own piece brings one, the kits beside it go quiet */
    const strong = items.filter(p => p.own && p.kind !== 'shoes' && !S.isAcc(p) && S.slotOf(S.hexLab(p.colours[0].hex)) === 'Colour');
    if (strong.length) items.forEach((p, i) => { if (!p.own && p.kind !== 'shoes' && !S.isAcc(p) && S.slotOf(S.hexLab(p.colours[0].hex)) === 'Colour' && S.dE(S.hexLab(p.colours[0].hex), S.hexLab(strong[0].colours[0].hex)) > 24) items[i] = Object.assign(kitPiece(p.kit, p.kind === 'top' || p.kind === 'dress' ? bk.white : bk.dark), { slot: p.slot, role: 'quiet' }); });
    const look = { id: st.id + ':' + (n % st.looks.length), style: st.id, styleName: st.name, name: r.n, rule: r.y || st.rule, items, tuck: !!r.tuck };
    look.mine = items.filter(p => p.own).length; look.why = whyOf(look, ctx);
    return look;
  }
  const ORDER = { layer: 0, top: 1, dress: 1, skirt: 2, trousers: 2, shoes: 3, bag: 4, scarf: 4.5, belt: 5, tights: 6, hat: 7 };
  const sortItems = items => items.slice().sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
  const faceItem = items => items.find(p => p.kind === 'layer' && p.open === false) || items.find(p => p.kind === 'top' || p.kind === 'dress') || items.find(p => p.kind === 'layer');
  /* why an outfit works, in plain words: the colour next to the face, then the rule of the style */
  function whyOf(look, ctx) {
    const out = [], f = faceItem(look.items);
    if (look.rule) out.push(look.rule);
    if (f && ctx.skin) { const rd = S.readCloth(ctx.skin, f.colours[0].hex, ctx.tone), c = f.colours[0].n; out.push('The colour next to the face is ' + c + '. It is ' + (rd.v === 'yes' ? 'good there.' : rd.v === 'care' ? 'OK there.' : 'not good there: a top or a scarf in a better colour helps.')); look.face = rd.v; }
    return out;
  }
  const looksFor = (style, ctx) => (typeof style === 'string' ? SBY[style] : style).looks.map((r, i) => compose(style, i, ctx));

  /* ---- an outfit written by Claude, as plain data, made safe: { name, why, items: [{ own: id } | { kit: id, colour: '#rrggbb', colour2 }] } ---- */
  const hexOk = h => typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h);
  const snap = hex => { const w = S.nearestWada(S.hexLab(hex)).w; return { name: w.name, hex: w.hex }; };
  function fromSpec(spec, ctx) {
    if (spec && typeof spec.wear === 'string' && !Array.isArray(spec.items)) {
      /* the outfit as one line in the short form */
      const r = readLine(spec.wear, ctx, []); if (!r || r.found < 1) return null; const lk = r.look; if (!lk.items.some(p => p.kind === 'dress') && r.found < 2) return null;
      lk.id = 'c:' + Math.random().toString(36).slice(2, 8); lk.styleName = 'Claude (AI)'; lk.typed = false; lk.claude = true; lk.name = String(spec.name || lk.name).replace(/[<>]/g, '').slice(0, 48);
      if (spec.tuck === true && !lk.items.some(p => p.kind === 'dress')) { lk.items = lk.items.map(p => p.kind === 'top' ? Object.assign({}, p, { tuck: true }) : p); lk.tuck = true; }
      lk.why = [String(spec.why || '').replace(/[<>]/g, '').slice(0, 260)].filter(Boolean); return lk;
    }
    if (!spec || !Array.isArray(spec.items)) return null; const own = ctx.pieces || [], bk = bank(ctx.skin, ctx.tone), seen = {}, items = [];
    spec.items.slice(0, 9).forEach(it => {
      if (!it) return; let p = null;
      if (typeof it.own === 'string') { const o = own.find(x => x.id === it.own); if (o) p = Object.assign({}, o, { own: true }); }
      else if (typeof it.kit === 'string' && KBY[it.kit]) { const k = KBY[it.kit], c = hexOk(it.colour) ? snap(it.colour) : (k.kind === 'shoes' || S.isAcc(k) ? bk.black.w : bk.dark.w), c2 = k.pattern ? (hexOk(it.colour2) ? snap(it.colour2) : bk.white.w) : null; p = kitPiece(k, c, c2); if (p && k.kind === 'layer' && typeof it.open === 'boolean') p.open = it.open; }
      if (!p) return; const slot = p.kind === 'skirt' || p.kind === 'trousers' ? 'bottom' : p.kind; if (seen[slot]) return; seen[slot] = 1; items.push(p);
    });
    if (seen.dress) { ['top', 'bottom'].forEach(s => { if (seen[s]) { const i = items.findIndex(p => (p.kind === 'skirt' || p.kind === 'trousers' ? 'bottom' : p.kind) === s); items.splice(i, 1); } }); }
    else if (!seen.top || !seen.bottom) return null;
    if (spec.tuck === true && !seen.dress) items.forEach((p, i) => { if (p.kind === 'top') items[i] = Object.assign({}, p, { tuck: true }); });
    const look = { id: 'c:' + Math.random().toString(36).slice(2, 8), style: 'claude', styleName: 'Claude (AI)', name: String(spec.name || 'Outfit').replace(/[<>]/g, '').slice(0, 48), items, claude: true, tuck: spec.tuck === true && !seen.dress };
    look.mine = items.filter(p => p.own).length; look.why = [String(spec.why || '').replace(/[<>]/g, '').slice(0, 260)].filter(Boolean);
    return look;
  }

  /* ---- an outfit written as one line ----
     In plain words:   navy blazer, white T-shirt tucked in, jeans, black loafers
     In short form:    blazer:navy tee:white/tucked jeans loafers:black        (a colour may also be written #1b2741)
     Each part names one piece: what it is, its colour if wanted, and how it is worn (open, closed, tucked). "no bag" takes a piece off.
     The page reads the line itself, at once. Claude answers in the short form too: it is a third the length of a list of objects. */
  const WORDS = {
    tee: 't shirt|tshirt|tee|top', longtee: 'long sleeved top|long sleeve top|long sleeved t shirt|long sleeve t shirt', breton: 'striped top|breton|striped t shirt', tank: 'sleeveless top|tank top|tank|vest top',
    cami: 'silk top with straps|silk top|camisole|cami', shirt: 'cotton shirt|shirt|button down', silkshirt: 'silk shirt|blouse|silk blouse', stripeshirt: 'striped shirt|stripe shirt',
    highneck: 'sweater with a high neck|turtleneck|polo neck|roll neck|high neck sweater|high neck', crewknit: 'round neck sweater|crew neck sweater|sweater|jumper|pullover|knit', vknit: 'v neck sweater|v neck jumper|v neck',
    shortknit: 'short sweater|cropped sweater', longknit: 'long sweater|long jumper', squaretop: 'square neck top|square neck', boattop: 'wide neck top|boat neck top|boat neck', polo: 'polo shirt|polo',
    linenshirt: 'linen shirt', denimshirt: 'denim shirt', checkshirt: 'checked shirt|check shirt|plaid shirt|flannel shirt', tunic: 'long shirt|tunic', sweatshirt: 'sweatshirt', hoodie: 'hoodie|hoody|hooded sweatshirt|hooded sweater|hooded top|sweatshirt with a hood|top with a hood',
    knitvest: 'sleeveless sweater|sweater vest|knit vest', croptee: 'short t shirt|cropped t shirt|crop top', silktee: 'silk t shirt|silk tee',
    jeans: 'straight jeans|jeans', narrow: 'narrow trousers|slim trousers|skinny trousers|leggings', formal: 'formal trousers|tailored trousers|suit trousers|trousers|pants|slacks', wide: 'wide trousers|wide leg trousers|wide pants',
    cotton: 'cotton trousers|chinos', cord: 'corduroy trousers|cords', leathertr: 'leather trousers|leather pants', stripetr: 'striped trousers|pinstripe trousers', kneeshorts: 'knee length shorts|long shorts|bermuda shorts',
    shorts: 'shorts', linentr: 'linen trousers|linen pants', culottes: 'short wide trousers|culottes', checktr: 'checked trousers|check trousers|plaid trousers', joggers: 'soft sports trousers|joggers|sweatpants|track pants',
    cropjeans: 'jeans above the ankle|cropped jeans|ankle jeans', flarejeans: 'jeans wider below the knee|flared jeans|flare jeans|bootcut jeans', widelong: 'wide trousers to the floor|palazzo trousers|long wide trousers',
    ankletr: 'formal trousers above the ankle|ankle trousers|cropped trousers', glentr: 'glen check trousers',
    pencil: 'straight skirt|pencil skirt|skirt', aline: 'skirt wider at the bottom|a line skirt', pleated: 'pleated skirt', silkskirt: 'silk skirt|slip skirt', fullskirt: 'full skirt', shortskirt: 'short skirt|mini skirt|miniskirt',
    leatherskirt: 'leather skirt', longskirt: 'long skirt|maxi skirt', denimskirt: 'denim skirt', checkskirt: 'checked skirt|check skirt|plaid skirt', longpencil: 'long straight skirt|long pencil skirt', denimlong: 'long denim skirt', toothskirt: 'houndstooth skirt',
    slipdress: 'silk dress with straps|slip dress|silk dress', straightdress: 'straight dress|dress', shirtdress: 'shirt dress', columndress: 'long narrow dress|column dress', fulldress: 'dress with a full skirt|full dress',
    knitdress: 'sweater dress|knit dress|jumper dress', longdress: 'long dress|maxi dress', velvetdress: 'velvet dress', shortdress: 'short dress|mini dress', teedress: 't shirt dress', stripedress: 'striped shirt dress|striped dress',
    knitlong: 'long sweater dress|long knit dress', wrapdress: 'dress with a v neck and long sleeves|wrap dress', tankdress: 'long sleeveless dress|tank dress', dotdress: 'silk dress with dots|dotted dress|polka dot dress|dress with dots',
    blazer: 'blazer|suit jacket|jacket', checkjacket: 'checked jacket|check jacket|checked blazer|plaid jacket', longcoat: 'long coat|overcoat|coat', shortcoat: 'short coat|pea coat', beltcoat: 'coat with a belt|belted coat|wrap coat',
    cardigan: 'cardigan', longcardigan: 'long cardigan', denimjacket: 'denim jacket|jean jacket', leatherjacket: 'leather jacket|biker jacket', shirtjacket: 'corduroy jacket|shirt jacket|overshirt', waistcoat: 'waistcoat|vest',
    pinblazer: 'striped blazer|pinstripe blazer|striped jacket', velvetblazer: 'velvet blazer|velvet jacket', linenblazer: 'linen blazer|linen jacket', tweedjacket: 'short jacket no collar|tweed jacket|short jacket|collarless jacket',
    checkcoat: 'checked coat|check coat|plaid coat', raincoat: 'raincoat|rain coat|mac', longvest: 'long waistcoat|long vest', bigblazer: 'large blazer|oversized blazer|big blazer', trench: 'trench coat|trench',
    leathercoat: 'long leather coat|leather coat', bomber: 'bomber jacket|bomber', puffer: 'puffer jacket|puffer coat|puffer|down jacket|down coat|quilted jacket|quilted coat|padded jacket|padded coat', puffervest: 'puffer vest|puffer gilet|down vest|quilted vest|padded vest|gilet|body warmer|bodywarmer', suedejacket: 'suede jacket', herringcoat: 'herringbone coat', toothjacket: 'houndstooth jacket|houndstooth blazer', glenblazer: 'glen check blazer|glen check jacket',
    panecoat: 'coat with thin lines in large squares|window pane coat|windowpane coat',
    sandals: 'sandals|flat sandals', heelsandals: 'sandals with a heel|heeled sandals|high heeled sandals|high heel sandals|block heel sandals|strappy heels|strappy sandals',
    flats: 'flat shoes|flats|ballet flats|shoes', pointedflats: 'flat shoes with a pointed toe|pointed flats', loafers: 'loafers', chunkyloafers: 'loafers with a thick sole|chunky loafers', whiteshoes: 'sports shoes|sneakers|trainers',
    blockheels: 'shoes with a low heel|low heels|block heels', pumps: 'high heeled shoes|high heels|heels|pumps', ankleboots: 'ankle boots|boots', heelboots: 'ankle boots with a heel|heeled boots', chunkyboots: 'ankle boots with a thick sole|chunky boots|combat boots',
    thinboots: 'ankle boots with a thin heel', tallboots: 'tall boots|knee boots|knee high boots|high boots', heeltall: 'tall boots with a heel',
    handbag: 'hand bag|handbag|purse|bag', tote: 'large bag|tote bag|tote', crossbag: 'small bag with a long strap|cross body bag|crossbody bag|crossbody|shoulder bag|small bag', belt: 'belt', widebelt: 'wide belt', tights: 'tights|stockings', sheertights: 'thin tights|sheer tights',
    backpack: 'backpack|back pack|rucksack|day pack|daypack', scarf: 'scarf|wool scarf|woollen scarf|knitted scarf|knit scarf|warm scarf|thick scarf', tuckscarf: 'scarf inside the coat|scarf inside coat|scarf in the coat|scarf under the coat|scarf tucked into the coat',
    checkscarf: 'checked scarf|check scarf|plaid scarf|tartan scarf', finescarf: 'thin wool scarf|thin scarf|light scarf|cashmere scarf|fine scarf',
    cap: 'baseball cap|ball cap|peaked cap|cap with a brim|cap', twocap: 'two colour cap|two color cap|two tone cap', beanie: 'knitted hat|beanie hat|beanie|knit hat|knit cap|knitted cap|wool hat|woolly hat|winter hat|warm hat',
    pombeanie: 'knitted hat with a pom pom|bobble hat|pom pom hat|beanie with a pom pom|hat with a pom pom', sunhat: 'straw sun hat|sun hat|straw hat|wide brim hat|summer hat|brimmed hat|hat with a brim|hat'
  };
  /* r168: everyday words for the same garments. A word here names the garment that is nearest in shape; the row under the figure says which garment that is.
     They are read after the words above, so none of them takes a word away from another garment.
     The same stand-ins as for Claude's answers (STAND_IN in plan.js): a parka is the puffer jacket (r169: a garment of its own), a windbreaker or a fleece the bomber jacket.
     What plan.js lists as not drawn (bucket hat, fedora, fanny pack, gloves ...) is not here. */
  const MORE = {
    tee: 'team shirt|football shirt|baseball shirt|rugby shirt|football jersey|baseball jersey|basketball jersey|team jersey|tee shirt|graphic tee|graphic t shirt|band tee|band t shirt|crew neck t shirt|crewneck t shirt|crew neck tee|crewneck tee|round neck t shirt', longtee: 'long sleeve tee|long sleeved tee|henley', shirt: 'oxford shirt|dress shirt|button up shirt|long sleeve shirt|long sleeved shirt|collared shirt',
    silkshirt: 'satin shirt|satin blouse', cami: 'satin top', denimshirt: 'denim top|chambray shirt', highneck: 'turtle neck|mock neck|mock turtleneck|turtleneck sweater|polo neck sweater|roll neck sweater',
    crewknit: 'crewneck sweater|knitted sweater|knitted jumper', sweatshirt: 'crewneck sweatshirt|crew neck sweatshirt|sweat shirt|fleece top', hoodie: 'zip hoodie|zip up hoodie', croptee: 'cropped top|crop tee|cropped tee',
    slimjeans: 'skinny jeans|slim jeans|slim fit jeans|tight jeans|jeggings', widejeans: 'wide leg jeans|baggy jeans|mom jeans|boyfriend jeans|dad jeans|relaxed jeans', denimshorts: 'jeans shorts|jorts|denim cut offs|cut offs',
    narrow: 'yoga pants|gym leggings|running tights|skinny pants|slim pants|cigarette trousers|cigarette pants', formal: 'dress pants|dress trousers|suit pants|smart trousers', wide: 'wide leg pants|baggy trousers|baggy pants',
    cotton: 'khakis|cargo pants|cargo trousers|cargos|combat trousers|casual trousers|casual pants|cotton pants', cord: 'corduroy pants|cord pants|cord trousers', leathertr: 'leather leggings', joggers: 'sweats|sweat pants|jogging bottoms|jogging pants|tracksuit bottoms|trackies',
    kneeshorts: 'bermudas|tailored shorts', ankletr: 'cropped pants|capri pants|capris', widelong: 'palazzo pants', fullskirt: 'midi skirt|circle skirt', shortskirt: 'tennis skirt|skater skirt|skort', silkskirt: 'satin skirt', denimskirt: 'jeans skirt',
    slipdress: 'satin dress|satin slip dress', straightdress: 'sheath dress|shift dress|bodycon dress|fitted dress|sleeveless dress', fulldress: 'skater dress|a line dress|sundress|sun dress|tea dress|midi dress', columndress: 'gown|evening gown|floor length dress',
    knitdress: 'knitted dress', wrapdress: 'v neck dress|long sleeved dress|long sleeve dress|dress with long sleeves',
    blazer: 'sport coat|sports coat|sports jacket|sport jacket|suit coat', shortcoat: 'peacoat|car coat|duffle coat|duffel coat', puffer: 'parka|ski jacket|winter jacket', raincoat: 'waterproof coat',
    bomber: 'windbreaker|wind breaker|wind jacket|track jacket|zip jacket|fleece jacket|varsity jacket|anorak|rain jacket|waterproof jacket|shell jacket|fleece', waistcoat: 'suit vest',
    shirtjacket: 'shacket|chore jacket|utility jacket|field jacket', denimjacket: 'trucker jacket', leatherjacket: 'moto jacket|motorcycle jacket', longcoat: 'top coat|topcoat',
    sandals: 'flip flops|slides|sliders|thongs|gladiator sandals|leather sandals|summer sandals',
    flats: 'ballet shoes|ballerinas|ballet pumps|mules|espadrilles|slippers',
    loafers: 'oxfords|oxford shoes|brogues|derbies|derby shoes|lace up shoes|lace ups|dress shoes|boat shoes|moccasins|driving shoes|penny loafers',
    whiteshoes: 'running shoes|tennis shoes|gym shoes|training shoes|sport shoes|athletic shoes|canvas shoes|plimsolls|high tops|converse|vans|kicks|runners',
    blockheels: 'kitten heels|wedges|wedge heels|platforms|platform shoes|platform heels|mary janes', pumps: 'stilettos|stiletto heels|court shoes',
    ankleboots: 'chelsea boots|desert boots|chukka boots|booties|ankle booties|ugg boots|uggs|sheepskin boots', heelboots: 'cowboy boots|western boots|heeled ankle boots',
    chunkyboots: 'hiking boots|work boots|lace up boots|doc martens|dr martens|docs|snow boots|winter boots|biker boots|army boots|platform boots|timberlands',
    tallboots: 'rain boots|wellies|wellington boots|wellingtons|riding boots|thigh high boots|long boots', heeltall: 'heeled tall boots|heeled knee boots|tall heeled boots|knee high boots with a heel|knee boots with a heel|high boots with a heel', thinboots: 'high heeled boots|stiletto boots',
    handbag: 'clutch bag|clutch|evening bag|top handle bag', tote: 'canvas tote|canvas bag|shopper|shopping bag|beach bag|duffel bag|duffle bag|gym bag|weekend bag|weekender|briefcase|laptop bag|work bag|big bag',
    crossbag: 'messenger bag|satchel|sling bag|cross body', backpack: 'school bag|book bag|bookbag|knapsack', cap: 'baseball hat|trucker cap|trucker hat|snapback|dad hat|dad cap',
    beanie: 'toque|tuque|wooly hat|stocking cap', sunhat: 'floppy hat|beach hat', tights: 'pantyhose|nylons'
  };
  /* r168: a cloth word. "suede skirt", "leather dress", "tweed blazer": the piece is made of that cloth and takes its name from it */
  const CLOTH_WORD = { wool: 'Wool', woollen: 'Wool', woolen: 'Wool', woolly: 'Wool', cotton: 'Cotton', canvas: 'Cotton', linen: 'Linen', silk: 'Silk', satin: 'Silk', silky: 'Silk', leather: 'Leather', suede: 'Suede', denim: 'Denim', velvet: 'Velvet',
    corduroy: 'Corduroy', tweed: 'Tweed', cashmere: 'Cashmere', merino: 'Merino', jersey: 'Jersey', nylon: 'Nylon' };
  const CLOTH_FLAG = {}; Object.keys(CLOTH_WORD).forEach(w => { if (!CLOTH_FLAG[CLOTH_WORD[w]]) CLOTH_FLAG[CLOTH_WORD[w]] = w; });
  const WOOLS = /wool|merino|cashmere/i, CLOTH_KIND = { top: /^(Cotton|Linen|Silk|Wool|Leather|Denim|Velvet|Corduroy|Jersey)$/, dress: /^(Cotton|Linen|Silk|Wool|Leather|Suede|Denim|Velvet|Corduroy|Jersey)$/,
    trousers: /^(Cotton|Linen|Silk|Wool|Leather|Suede|Denim|Velvet|Corduroy|Tweed|Jersey|Nylon)$/, skirt: /^(Cotton|Linen|Silk|Wool|Leather|Suede|Denim|Velvet|Corduroy|Tweed|Jersey)$/, layer: /^(Cotton|Linen|Silk|Wool|Leather|Suede|Denim|Velvet|Corduroy|Tweed|Nylon)$/,
    bag: /^(Leather|Suede|Nylon)$/, scarf: /^(Silk|Cashmere|Cotton|Linen)$/ };
  /* 1: the garment is of that cloth already, or the picture of it would be the same (shoes, a belt). 2: the garment can be made of it. 0: no */
  function clothFit(k, cloth) { const kc = String(k.cloth || '');
    if (kc.toLowerCase().indexOf(cloth.toLowerCase()) >= 0 || (WOOLS.test(cloth) && WOOLS.test(kc))) return 1;
    if (k.kind === 'shoes' || k.kind === 'belt') return /^(Leather|Suede|Cotton)$/.test(cloth) ? 1 : 0;
    if (k.kind === 'bag') return CLOTH_KIND.bag.test(cloth) ? 2 : 0;
    if (k.cut === 'knit') return cloth === 'Cotton' || WOOLS.test(cloth) ? 2 : 0;
    if (k.cut === 'jeans' || k.pattern || /denim|leather|suede|velvet|corduroy|tweed|silk|linen|straw|nylon/i.test(kc)) return 0;   /* the cloth is what this garment is */
    return CLOTH_KIND[k.kind] && CLOTH_KIND[k.kind].test(cloth) ? 2 : 0; }
  const clothName = (k, cloth) => { const n = k.name.replace(/\b(wool|cotton|silk|linen|leather|suede|denim|velvet|corduroy|tweed|cashmere|merino|jersey|nylon)\b\s*/i, ''); return cloth + ' ' + (/^(T-shirt|V-neck)/.test(n) ? n : n.charAt(0).toLowerCase() + n.slice(1)); };
  /* r169: the neck and the sleeves of a top or a dress can be said in words */
  const NECK_MOD = { 'v neck': 'v', 'vneck': 'v', 'v necked': 'v', 'crew neck': 'crew', 'crewneck': 'crew', 'round neck': 'crew', 'scoop neck': 'scoop', 'low neck': 'scoop', 'boat neck': 'boat', 'boatneck': 'boat', 'wide neck': 'boat', 'square neck': 'square',
    'high neck': 'high', 'turtleneck': 'high', 'turtle neck': 'high', 'mock neck': 'high', 'polo neck': 'high', 'roll neck': 'high' };
  const SLEEVE_MOD = { 'long sleeved': 'long', 'long sleeve': 'long', 'long sleeves': 'long', 'short sleeved': 'short', 'short sleeve': 'short', 'short sleeves': 'short', 'sleeveless': 'none', 'no sleeves': 'none', 'capsleeve': 'cap',
    'three quarter sleeves': 'threeq', 'three quarter sleeve': 'threeq', 'three quarter length sleeves': 'threeq', 'elbow sleeves': 'elbow', 'elbow length sleeves': 'elbow', 'elbow sleeve': 'elbow' };
  const MODS = Object.keys(NECK_MOD).map(w => ({ p: ' ' + w + ' ', neck: NECK_MOD[w] })).concat(Object.keys(SLEEVE_MOD).map(w => ({ p: ' ' + w + ' ', sleeve: SLEEVE_MOD[w] }))).sort((a, b) => b.p.length - a.p.length);
  const NECK_FLAG = { v: 'vneck', crew: 'crewneck', scoop: 'scoopneck', boat: 'boatneck', square: 'squareneck', high: 'highneck' }, SLEEVE_FLAG = { none: 'sleeveless', cap: 'capsleeve', short: 'shortsleeve', elbow: 'elbowsleeve', threeq: 'threeqsleeve', long: 'longsleeve' };
  const FLAG_NECK = {}, FLAG_SLEEVE = {}; Object.keys(NECK_FLAG).forEach(k => { FLAG_NECK[NECK_FLAG[k]] = k; }); Object.keys(SLEEVE_FLAG).forEach(k => { FLAG_SLEEVE[SLEEVE_FLAG[k]] = k; });
  const NECK_NAME = { v: 'V-neck', crew: 'Round-neck', scoop: 'Low-neck', boat: 'Wide-neck', square: 'Square-neck', high: 'High-neck' }, SLEEVE_NAME = { none: 'Sleeveless', cap: 'Cap-sleeved', short: 'Short-sleeved', elbow: 'Elbow-sleeved', threeq: 'Three-quarter-sleeved', long: 'Long-sleeved' };
  /* 0: this garment cannot have it. 1: it has it already. 2: it changes */
  const shapeFit = (k, o) => { if (!k || (k.kind !== 'top' && k.kind !== 'dress') || k.neck === 'strap') return 0; let how = 1;
    if (o.neck) { if (k.neck === 'hood' || k.cut === 'shirt') return 0; if (k.neck !== o.neck) how = 2; }
    if (o.sleeve && k.sleeve !== o.sleeve) how = 2; return how; };
  /* where the page has the changed garment as a garment of its own, that one is worn */
  const SWITCH = { 'tee|sleeve:long': 'longtee', 'longtee|sleeve:short': 'tee', 'crewknit|neck:v': 'vknit', 'vknit|neck:crew': 'crewknit', 'crewknit|neck:high': 'highneck', 'vknit|neck:high': 'highneck', 'highneck|neck:crew': 'crewknit', 'highneck|neck:v': 'vknit' };
  const lowName = n => /^(T-shirt|V-neck)/.test(n) ? n : n.charAt(0).toLowerCase() + n.slice(1);
  function shaped(p, o) {
    if (!p || p.own || !p.kit || !KBY[p.kit] || !o || (!o.neck && !o.sleeve)) return p;
    let k = KBY[p.kit]; const tn = o.neck && shapeFit(k, { neck: o.neck }) ? o.neck : p.neck, ts = o.sleeve && shapeFit(k, { sleeve: o.sleeve }) ? o.sleeve : p.sleeve;
    if (tn === p.neck && ts === p.sleeve) return p;
    let q = p;
    if (p.cloth === k.cloth && p.name === k.name) { let id = k.id; if (tn !== KBY[id].neck && SWITCH[id + '|neck:' + tn]) id = SWITCH[id + '|neck:' + tn]; if (ts !== KBY[id].sleeve && SWITCH[id + '|sleeve:' + ts]) id = SWITCH[id + '|sleeve:' + ts];
      if (id !== k.id) { const c = p.colours.map(x => ({ name: x.n, hex: x.hex })); q = kitPiece(KBY[id], c[0], c[1] || null, { tuck: p.tuck }) || p; k = KBY[q.kit]; } }
    if (q.neck === tn && q.sleeve === ts) return q;
    let nm = q.name; const pre = [];
    if (ts !== q.sleeve) { nm = nm.replace(/\b(long-sleeved|short-sleeved|sleeveless)\s+/i, '').replace(/ and long sleeves/i, '').replace(/ with long sleeves/i, ''); pre.push(SLEEVE_NAME[ts]); }
    if (tn !== q.neck) { nm = nm.replace(/\b(round-neck|v-neck|square-neck|wide-neck|high-neck|low-neck)\s+/i, '').replace(/ with a high neck/i, '').replace(/ with a v neck and long sleeves/i, ' with long sleeves').replace(/ with a v neck/i, ''); pre.push(NECK_NAME[tn]); }
    return Object.assign({}, q, { neck: tn, sleeve: ts, name: (pre.join(' ') + ' ' + lowName(nm.trim())).slice(0, 60) });
  }
  const clothed = (p, cloth) => { const k = p && p.kit && !p.own ? KBY[p.kit] : null; return k && cloth && clothFit(k, cloth) === 2 ? Object.assign({}, p, { cloth, name: clothName(k, cloth) }) : p; };
  /* a suit is two pieces in one word */
  const SUITS = { 'linen suit': ['linenblazer', 'linentr'], 'pants suit': ['blazer', 'formal'], 'pantsuit': ['blazer', 'formal'], 'skirt suit': ['blazer', 'pencil'], 'tracksuit': ['hoodie', 'joggers'], 'track suit': ['hoodie', 'joggers'], 'sweatsuit': ['hoodie', 'joggers'], 'sweat suit': ['hoodie', 'joggers'],
    'glen check suit': ['glenblazer', 'glentr'], 'check suit': ['glenblazer', 'glentr'], 'striped suit': ['pinblazer', 'stripetr'], 'pinstripe suit': ['pinblazer', 'stripetr'], 'trouser suit': ['blazer', 'formal'], 'suit': ['blazer', 'formal'] };
  const HUES = { 'light blue': '#9fb6d6', 'pale blue': '#b8c9e0', 'sky blue': '#8fb4dc', 'dark blue': '#1b2741', 'navy blue': '#1b2741', 'dark green': '#1f3a2e', 'forest green': '#234a36', 'olive green': '#5a6038', 'light grey': '#b9babd', 'light gray': '#b9babd',
    'dark grey': '#3a3b3f', 'dark gray': '#3a3b3f', 'off white': '#efe9dc', 'pale pink': '#ecd0cf', 'hot pink': '#d6387f', 'dark red': '#7a1f24', 'dark brown': '#3d2b22', 'light brown': '#a0744a', 'mid blue': '#4a6892',
    black: '#1c1c1c', white: '#ffffff', cream: '#efe9dc', ivory: '#efe9dc', ecru: '#e7dcc6', beige: '#cbb99a', sand: '#cbb99a', stone: '#bfb8a8', camel: '#b88f5f', tan: '#a0744a', brown: '#5a4130', chocolate: '#3d2b22',
    grey: '#8a8b8e', gray: '#8a8b8e', charcoal: '#3a3b3f', silver: '#c4c5c8', navy: '#1b2741', blue: '#4a6892', indigo: '#1e2f4d', teal: '#1f6a70', turquoise: '#3aa6a6', green: '#2f6b4a', olive: '#5a6038', khaki: '#9a8f6a',
    sage: '#a3ad92', mint: '#b9dcc8', emerald: '#1f7a55', red: '#a3262c', burgundy: '#5e1f2a', maroon: '#5e1f2a', wine: '#5e1f2a', rust: '#9a4a2a', orange: '#c8642a', coral: '#e07a62', peach: '#f0bfa0', pink: '#e3b7b6', blush: '#ecd0cf',
    rose: '#c98a8f', fuchsia: '#c2337c', purple: '#5b3a6b', lilac: '#bca9d2', lavender: '#bca9d2', violet: '#6a4a9a', plum: '#4a2545', yellow: '#e3c35a', mustard: '#c79a2b', gold: '#b8923c', lemon: '#eedc7a' };
  const ROLE_WORD = { black: 'black', white: 'white', cream: 'cream', charcoal: 'charcoal', navy: 'navy', grey: 'grey', gray: 'grey', camel: 'camel', stone: 'stone', chocolate: 'chocolate', olive: 'olive', burgundy: 'burgundy', brown: 'brown', tan: 'tan' };
  const OFF = { jacket: 'layer', coat: 'layer', blazer: 'layer', cardigan: 'layer', layer: 'layer', bag: 'bag', backpack: 'bag', belt: 'belt', tights: 'tights', shoes: 'shoes', hat: 'hat', cap: 'hat', beanie: 'hat', scarf: 'scarf' };
  const norm = t => ' ' + String(t || '').toLowerCase().replace(/[’']/g, '').replace(/[-_]/g, ' ').replace(/[^a-z0-9#:+/, ]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
  let PHRASES = null, DEFROLE = null, WITHS = null, COMMAS = null;
  /* the small words that the reader drops, and the form of a name after that. "with" inside a name is written "wth", so that the name stays whole: ankle boots with a heel */
  const dropSmall = t => { for (let i = 0; i < 2; i++) t = t.replace(/ (a|an|the|some|my|pair of|in|of) /g, ' '); return t; };
  /* r168: one rule for the words that are said in the plural, for what a person types and for the names of the garments ("ankle boots with a heel") */
  const plural = t => t.replace(/ (pant|shoe|boot|jean|trouser|heel|sneaker|loafer|trainer|sandal|legging|jogger|chino|stiletto|brogue|mule|slipper) /g, ' $1s ');
  function lexicon() {
    if (PHRASES) return; PHRASES = []; DEFROLE = {}; const seenP = {}; COMMAS = new RegExp(KITS.filter(k => k.name.indexOf(',') >= 0).map(k => k.name).join('|'), 'gi');
    const put = (k, list) => list.split('|').filter(Boolean).forEach(p => { const q = dropSmall(plural(norm(p))).replace(/ with /g, ' wth ').replace(/ and /g, ' nd '); if (seenP[q]) return; seenP[q] = 1; PHRASES.push({ p: q, kit: [k.id] }); });
    KITS.forEach(k => put(k, (WORDS[k.id] || '') + '|' + k.name)); KITS.forEach(k => put(k, MORE[k.id] || ''));
    Object.keys(SUITS).forEach(p => PHRASES.push({ p: ' ' + p + ' ', kit: SUITS[p] }));
    PHRASES.sort((a, b) => b.p.length - a.p.length); WITHS = PHRASES.filter(ph => ph.p.indexOf(' wth ') >= 0 || ph.p.indexOf(' nd ') >= 0).map(ph => ph.p);
    /* the colour a piece has when none is given: the one the styles give it most often */
    const cnt = {}; STYLES.forEach(st => st.looks.forEach(r => ['l', 't', 'd', 'b', 's', 'g', 'e', 'h', 'c', 'k'].forEach(sl => { if (!r[sl]) return; const a = r[sl].split(':'); (cnt[a[0]] = cnt[a[0]] || {})[a[1]] = (cnt[a[0]][a[1]] || 0) + 1; })));
    Object.keys(cnt).forEach(id => { DEFROLE[id] = Object.keys(cnt[id]).sort((a, b) => cnt[id][b] - cnt[id][a])[0]; });
    Object.assign(DEFROLE, { jeans: 'denimMid', denimshirt: 'denimMid', flats: 'black', blockheels: 'black', tallboots: 'black', loafers: 'black', tote: 'black', widebelt: 'black', wide: 'black', pencil: 'black', aline: 'navy', pleated: 'navy', fullskirt: 'black', longskirt: 'black',
      sandals: 'tan', heelsandals: 'black', slimjeans: 'denim', widejeans: 'denimLight', denimshorts: 'denimLight', toothskirt: 'black+white', checkjacket: 'navy+grey', checkcoat: 'camel+chocolate', checktr: 'charcoal+pale', checkshirt: 'navy+white', stripedress: 'white+blue', shortcoat: 'navy', beltcoat: 'camel', cardigan: 'grey', longcardigan: 'grey', shirtjacket: 'olive', raincoat: 'stone', longvest: 'black',
      straightdress: 'black', columndress: 'black', fulldress: 'navy', wrapdress: 'black', boattop: 'navy', tunic: 'white', knitvest: 'grey', hoodie: 'grey', shorts: 'stone', culottes: 'black', slipdress: 'black', longdress: 'black', blazer: 'navy', longcoat: 'camel', bomber: 'olive', puffer: 'black', puffervest: 'navy', cap: 'navy', twocap: 'navy+white', beanie: 'charcoal', pombeanie: 'burgundy', sunhat: 'stone+black', scarf: 'accent', tuckscarf: 'accent', finescarf: 'accent', checkscarf: 'camel+chocolate', backpack: 'black' });
  }
  const slotKind = p => p.kind === 'skirt' || p.kind === 'trousers' ? 'bottom' : p.kind;
  /* read a line. ctx: { skin, tone, pieces }. base: the outfit worn now; pieces the line does not speak of are kept from it.
     useOwn: words that are typed by the person use the person's own piece of a shape where the closet has it. The reader of Claude's answers does not ask for this.
     Returns { look, found: how many pieces were read, unknown: [words that were not understood] }, or null if the line names no piece.
     Steps for each part between commas: 1 pieces to take off, 2 short-form words, 3 colours and ways of wearing are lifted out (so "long camel coat" is read as "long coat" in camel),
     4 the longest piece name is matched first, 5 each colour goes to the piece it stands before, or to the last piece. */
  const GENERIC = { jacket: p => p.kind === 'layer' && !/coat/i.test(p.name), coat: p => p.kind === 'layer' && /coat/i.test(p.name), top: p => p.kind === 'top', shirt: p => p.kind === 'top' && /shirt/i.test(p.name) && !/t-shirt/i.test(p.name),
    sweater: p => p.kind === 'top' && /sweater/i.test(p.name), jumper: p => p.kind === 'top' && /sweater/i.test(p.name), dress: p => p.kind === 'dress', skirt: p => p.kind === 'skirt', trousers: p => p.kind === 'trousers' && /trousers/i.test(p.name), pants: p => p.kind === 'trousers' && /trousers/i.test(p.name),
    jeans: p => p.kind === 'trousers' && /jeans/i.test(p.name), shoes: p => p.kind === 'shoes', boots: p => p.kind === 'shoes' && /boots/i.test(p.name), bag: p => p.kind === 'bag', belt: p => p.kind === 'belt', tights: p => p.kind === 'tights', hat: p => p.kind === 'hat', scarf: p => p.kind === 'scarf', backpack: p => p.kind === 'bag' && p.hem === 'back' };
  const SMALL = /^(little|summer|winter|spring|autumn|fall|work|office|tennis|golf|yoga|wedding|party|ski|skiing|evening|cocktail|beach|prom|club|rain|training|school|interview|church|festival|concert|travel|weekend|dinner|cycling|swimming|climbing|camping|garden|warm|cosy|cozy|comfy|nice|cute|pretty|simple|favourite|favorite|running|walking|hiking|gym|everyday|up|done|worn|it|is|are|to|for|please|wear|wearing|put|on|out|make|change|turn|into|i|id|want|would|like|give|me|add|swap|replace|instead|try|show|use|but|that|this|one|ones|all|too|also|keep|same|just|now|be|should|can|you|have|has|its|them|they|take|get|go|new|colour|color|coloured|colored|casual|classic|basic|plain|solid|vintage|old|fancy|smart|dressy|lightweight|faux|vegan|fake|real|genuine|graphic|regular|normal|stylish|elegant|chic|mens|womens|ladies|unisex)$/;
  /* r163: the colour that a word names and the colour of an own piece. Near (dE under 14), or the same family of colour at a similar lightness:
     "red sweater" is the person's red sweater also when its red is brighter than the red of the word. Grey, black and white go only with grey, black and white. */
  const sameCol = (a, b) => { if (S.dE(a, b) < 14) return true; const Ca = Math.hypot(a[1], a[2]), Cb = Math.hypot(b[1], b[2]); if (Ca < 9 || Cb < 9) return Ca < 9 && Cb < 9 && Math.abs(a[0] - b[0]) < 18;
    let dh = Math.abs(Math.atan2(a[2], a[1]) - Math.atan2(b[2], b[1])) * 180 / Math.PI; if (dh > 180) dh = 360 - dh; return dh < 30 && Math.abs(a[0] - b[0]) < 40; };
  /* r171: the name of a typed outfit is never cut inside a word: a long one is made of the short words ("Puffer jacket, sweater and trousers") */
  const nameFit = (nm, sorted) => { if (nm.length <= 46) return nm; let f = null; try { f = window.SP && window.SP.nameOf; } catch (e) {} const s = f ? f(sorted) : ''; return s && s.length <= 60 ? s : nm.length <= 60 ? nm : nm.slice(0, 59).replace(/[\s,]+\S*$/, '') + '…'; };
  function readLine(line, ctx, base, useOwn) {
    lexicon(); const bk = bank(ctx.skin, ctx.tone), own = ctx.pieces || [];
    const ownIds = [], raw = String(line || '').slice(0, 400).replace(COMMAS, m => m.replace(/,/g, '')).replace(/\bown:([^\s,\/]+)/gi, (m, id) => 'own:x' + (ownIds.push(id) - 1)).replace(/\b(?:swap|change|replace|switch|trade)\b[^,;.]*?\s(?:for|to|with|into)\s/gi, ' ').replace(/\binstead of\b[^,;.]*/gi, ' ').replace(/\s[\/+&]\s|(?<=[a-z])(?<!:[^\s,]*)[\/+](?=[a-z])/gi, ' , ');
    let text = dropSmall(plural(norm(raw.replace(/[,;.]/g, ' , ')).replace(/ (sweater|shirt|skirt|coat|jacket|blazer|cardigan|hoodie|hat|cap|bag|belt|jumper|vest|scarf)s /g, ' $1 ').replace(/ scarves /g, ' scarf ').replace(/ dresses /g, ' dress ')));
    text = text.replace(/ (tuxedo|tux|dinner suit|dinner jacket) /g, ' black suit ');   /* r168 */
    /* a name that has "with" in it stays whole. "cap sleeve" is a sleeve, not a cap */
    WITHS.forEach(p => { const o = p.replace(/ wth /g, ' with ').replace(/ nd /g, ' and '); if (text.indexOf(o) >= 0) text = text.split(o).join(p); });
    text = dropSmall(text.replace(/ cap sleeves? /g, ' capsleeve ').replace(/ (and|with|plus|then|over|under|on top) /g, ' , '));
    const exact = {}, roleLow = {}; Object.keys(bk).forEach(r => { if (bk[r] && bk[r].w) { roleLow[r.toLowerCase()] = bk[r].w; if (!exact[bk[r].w.hex]) exact[bk[r].w.hex] = bk[r].w; } });
    /* a colour word. Names of the bank count only in the short form: words such as "soft" and "light" also belong to names of pieces */
    const colourOf = (w, any) => { w = String(w).trim(); if (/^#?[0-9a-f]{6}$/.test(w) && !HUES[w]) { const h = '#' + w.replace('#', ''); return exact[h] || { name: snap(h).name, hex: h }; }
      if (any && roleLow[w]) return roleLow[w]; if (ROLE_WORD[w] && bk[ROLE_WORD[w]]) return bk[ROLE_WORD[w]].w; return HUES[w] ? snap(HUES[w]) : null; };
    const shade = (c, how) => { const l = S.hexLab(c.hex), h = S.labHex(how === 'dark' ? [l[0] * 0.62, l[1] * 0.9, l[2] * 0.9] : how === 'light' ? [l[0] + (96 - l[0]) * 0.5, l[1] * 0.7, l[2] * 0.7] : [l[0], l[1] * 1.35, l[2] * 1.35]); return snap(h); };
    const SHADE = { dark: 'dark', deep: 'dark', light: 'light', pale: 'light', bright: 'bright', vivid: 'bright' };
    /* r170: the blues of denim, and the words for its wash. They count only beside a garment of denim */
    const DENIM_BLUE = { blue: 'denimMid', 'light blue': 'denimLight', 'pale blue': 'denimLight', 'dark blue': 'denim' };
    const WASH = { light: 'denimLight', pale: 'denimLight', faded: 'denimLight', bleached: 'denimLight', washed: 'denimLight', stonewash: 'denimLight', stonewashed: 'denimLight', acid: 'denimLight', dark: 'denim', deep: 'denim', raw: 'denim', rinse: 'denim', rinsed: 'denim', mid: 'denimMid', medium: 'denimMid', wash: '' };
    /* "dark sweater", "pale skirt": a dark or a pale plain colour of the page. "light" is not here: a light jacket can be a thin one */
    const TONE = { dark: 'dark', deep: 'dark', pale: 'light' };
    const isDenim = f => !!f && !!f.kit && f.kit.length > 0 && f.kit.every(id => KBY[id] && (f.cloth || KBY[id].cloth) === 'Denim');
    const before = (base || []).map(p => Object.assign({}, p));
    const got = [], off = {}, offW = {}, unknown = []; let open = null, tuck = null, said = 0, scarfIn = null;
    text.split(',').forEach(part => {
      let toks = part.trim().split(' ').filter(Boolean); if (!toks.length) return; const found = [];
      /* 1. "no bag", "without a coat", "take off the jacket" */
      for (let i = 0; i < toks.length - 1; i++) if (/^(no|without|remove|off|minus|drop)$/.test(toks[i]) && OFF[toks[i + 1]]) { off[OFF[toks[i + 1]]] = 1; offW[OFF[toks[i + 1]]] = toks[i + 1]; toks.splice(i, 2); i--; }
      /* 2. the short form: kit:colour+colour2/flag */
      const short = /[:\/]/.test(part);
      toks = toks.filter(tok => {
        let m = /^([a-z]+):([#a-z0-9]+)(?:\+([#a-z0-9]+))?((?:\/[a-z]+)*)$/.exec(tok), fl = null, hit = false;
        if (m && m[1] === 'own') { const id = ownIds[+m[2].slice(1)], o = own.find(x => String(x.id) === id); if (o) { found.push({ own: o, fixed: true }); fl = m[4]; hit = true; } }
        else if (m && KBY[m[1]]) { found.push({ kit: [m[1]], c: [m[2], m[3]].filter(Boolean).map(x => colourOf(x, true)).filter(Boolean), fixed: true }); fl = m[4]; hit = true; }
        else if ((m = /^([a-z]+)((?:\/[a-z]+)+)$/.exec(tok)) && KBY[m[1]]) { found.push({ kit: [m[1]], c: [], fixed: true }); fl = m[2]; hit = true; }
        else if (short && KBY[tok] && tok.length > 3) { found.push({ kit: [tok], c: [], fixed: true }); hit = true; }
        if (fl && hit) { const fs = fl.split('/'), cw = fs.find(x => CLOTH_WORD[x]), nf = fs.find(x => FLAG_NECK[x]), sf = fs.find(x => FLAG_SLEEVE[x]), lf = found[found.length - 1]; if (cw) lf.cloth = CLOTH_WORD[cw]; if (nf) lf.neck = FLAG_NECK[nf]; if (sf) lf.sleeve = FLAG_SLEEVE[sf]; }
        if (fl) { if (/\/open/.test(fl)) open = true; if (/\/closed/.test(fl)) open = false; if (/\/tucked/.test(fl)) tuck = true; if (/\/loose/.test(fl)) tuck = false; }
        return !hit; });
      /* 3. colours and ways of wearing are lifted out; "at" is the place in the words that stay */
      const rest = [], marks = [], said0 = said, ofScarf = toks.indexOf('scarf') >= 0;
      for (let i = 0; i < toks.length; i++) { const w = toks[i], w2 = toks[i + 1], w3 = toks[i + 2];
        if (/^(open|unbuttoned|undone|unzipped)$/.test(w)) { open = true; said++; continue; } if (/^(closed|buttoned|zipped|fastened)$/.test(w)) { open = false; said++; continue; }
        if (ofScarf && /^(tucked|inside)$/.test(w)) { scarfIn = true; said++; continue; } if (ofScarf && /^(hanging|outside|loose)$/.test(w)) { scarfIn = false; said++; continue; }
        if (w === 'tucked') { tuck = true; said++; continue; } if (/^(untucked|loose)$/.test(w)) { tuck = false; said++; continue; }
        if (w2 && HUES[w + ' ' + w2]) { marks.push({ at: rest.length, c: snap(HUES[w + ' ' + w2]), w: w + ' ' + w2 }); i++; continue; }
        if (SHADE[w] && w2) { const c = w3 && HUES[w2 + ' ' + w3] ? snap(HUES[w2 + ' ' + w3]) : colourOf(w2); if (c) { marks.push({ at: rest.length, c: shade(c, SHADE[w]), w: SHADE[w] + ' ' + (w3 && HUES[w2 + ' ' + w3] ? w2 + ' ' + w3 : w2) }); i += w3 && HUES[w2 + ' ' + w3] ? 2 : 1; continue; } }
        const c = colourOf(w); if (c) { marks.push({ at: rest.length, c, w }); continue; }
        rest.push(w); }
      /* 4. names of pieces: the longest first */
      let str = ' ' + rest.join(' ') + ' ', guard = 0;
      for (const ph of PHRASES) { let i, from = 0; while ((i = str.indexOf(ph.p, from)) >= 0 && guard++ < 12) { const n = ph.p.trim().split(' ').length;
        if (ph.kit.length === 1 && KBY[ph.kit[0]].kind !== 'dress' && str.indexOf(' dress ', i + ph.p.length - 1) === i + ph.p.length - 1) { from = i + 1; continue; } found.push({ kit: ph.kit, at: str.slice(0, i + 1).split(' ').length - 2, c: [], word: ph.p.trim() }); str = str.slice(0, i) + ' ' + Array(n).fill('~').join(' ') + ' ' + str.slice(i + ph.p.length); } }
      /* "with a white brim", "with a navy ribbon": the second colour of the hat that was named just before */
      if (!found.length && marks.length === 1 && got.length) { const h = got[got.length - 1], ws = str.trim().split(' ').filter(w => w && w !== '~');
        if (h.kit && h.kit.length === 1 && KBY[h.kit[0]] && KBY[h.kit[0]].kind === 'hat' && ws.length === 1 && /^(brim|peak|bill|ribbon|band|trim)$/.test(ws[0])) { if (h.kit[0] === 'cap') h.kit = ['twocap']; if (KBY[h.kit[0]].pattern) { h.c2 = marks[0].c; return; } } }
      /* r169: words for the neck and the sleeves. "v neck" alone is the V-neck sweater; beside another top or a dress it says what the neck of that one is */
      const mods = [];
      for (let i = found.length - 1; i >= 0; i--) { const f = found[i]; if (f.fixed || !f.word || !NECK_MOD[f.word] || f.kit.length !== 1) continue;
        if (found.some(g => g !== f && !g.fixed && g.kit && g.kit.length === 1 && KBY[g.kit[0]] && (KBY[g.kit[0]].kind === 'top' || KBY[g.kit[0]].kind === 'dress') && !NECK_MOD[g.word])) { mods.push({ at: f.at, neck: NECK_MOD[f.word], word: f.word }); found.splice(i, 1); } }
      for (const md of MODS) { let i; while ((i = str.indexOf(md.p)) >= 0 && guard++ < 30) { const n = md.p.trim().split(' ').length; mods.push({ at: str.slice(0, i + 1).split(' ').length - 2, neck: md.neck, sleeve: md.sleeve, word: md.p.trim() }); str = str.slice(0, i) + ' ' + Array(n).fill('~').join(' ') + ' ' + str.slice(i + md.p.length); } }
      /* 5. each colour goes to the piece it stands before; after the last piece, to that piece. r168: a cloth word goes the same way */
      const plain = found.filter(f => !f.fixed).sort((x, y) => x.at - y.at);
      mods.forEach(m => { const prev = !found.length && got.length && !got[got.length - 1].fixed && !got[got.length - 1].own ? got[got.length - 1] : null;   /* "a dress with long sleeves": the piece named just before */
        const o = m.neck ? { neck: m.neck } : { sleeve: m.sleeve }, ok = f => f && f.kit && f.kit.length === 1 && shapeFit(KBY[f.kit[0]], o) > 0;
        const t = [plain.find(f => f.at >= m.at), plain[plain.length - 1], prev].find(ok) || plain.find(ok);
        if (t) Object.assign(t, o); else unknown.push(m.word === 'capsleeve' ? 'cap sleeve' : m.word); });
      str.trim().split(' ').forEach((w, i) => { if (!w || w === '~' || SMALL.test(w)) return;
        if (CLOTH_WORD[w]) { const t = plain.find(f => f.at >= i) || plain[plain.length - 1], hows = t ? t.kit.map(id => KBY[id] ? clothFit(KBY[id], CLOTH_WORD[w]) : 0) : [0]; if (hows.every(h => h > 0)) { if (hows.some(h => h === 2)) t.cloth = CLOTH_WORD[w]; return; } }
        if (WASH[w] != null) { const t = plain.find(f => f.at >= i) || plain[plain.length - 1]; if (isDenim(t)) { if (WASH[w]) t.wash = WASH[w]; return; } }
        if (TONE[w]) { const t = plain.find(f => f.at >= i) || plain[plain.length - 1]; if (t && t.kit && t.kit.length && !t.tone) { t.tone = TONE[w]; return; } }
        unknown.push(w); });
      marks.forEach(m => { const t = plain.find(f => f.at >= m.at) || plain[plain.length - 1], dn = t && isDenim(t) && DENIM_BLUE[m.w] && bk[DENIM_BLUE[m.w]] ? bk[DENIM_BLUE[m.w]].w : null; if (t) t.c.push(dn || m.c); else unknown.push(m.c.name.toLowerCase()); });
      plain.forEach(f => { if (f.wash && !f.c.length && bk[f.wash]) f.c.push(bk[f.wash].w);
        if (f.tone && !f.c.length) { const k = KBY[f.kit[0]], r = f.tone === 'dark' ? 'charcoal' : k && (k.kind === 'top' || k.kind === 'dress') ? 'cream' : 'stone'; if (bk[r]) f.c.push(bk[r].w); } });
      /* words that say only how a piece is worn ("jacket closed") speak of the piece that is worn */
      const how = said > said0; found.forEach(f => { f.how = how; got.push(f); });
    });
    if (!got.length && !Object.keys(off).length && open == null && tuck == null) return null;
    /* from what was read to pieces */
    const items = [], seen = {};
    got.forEach(f => {
      if (f.own) { const p = Object.assign({}, f.own, { own: true }), sl = slotKind(p); if (!seen[sl]) { seen[sl] = 1; items.push(p); } return; }
      /* a general word ("shoes", "jacket") speaks of the piece worn now, if one is worn: it keeps its shape and takes the colour */
      const modOK = p => (!f.neck || p.neck === f.neck) && (!f.sleeve || p.sleeve === f.sleeve);   /* r169: a piece of the person's own is not changed: it is used only when it is as the words say */
      const was0 = f.word && GENERIC[f.word] && f.kit.length === 1 ? (before.find(GENERIC[f.word]) || (!f.c.length && f.how ? before.find(p => slotKind(p) === slotKind(KBY[f.kit[0]])) : null)) : null, ownNo = !!was0 && !!was0.own && ((!!f.c[0] && !sameCol(S.hexLab(was0.colours[0].hex), S.hexLab(f.c[0].hex))) || (!!f.cloth && String(was0.cloth || '').toLowerCase().indexOf(String(f.cloth).toLowerCase()) < 0)), was = was0 && !ownNo && (modOK(was0) || (!was0.own && was0.kit && KBY[was0.kit] && shapeFit(KBY[was0.kit], f) > 0)) ? was0 : null;
      if (was) { const sl = slotKind(was); if (seen[sl]) return; seen[sl] = 1; let np = (!was.own && was.kit && KBY[was.kit] && f.c[0] ? kitPiece(KBY[was.kit], f.c[0], was.pattern ? (f.c[1] || was.colours[1]) : null, { open: was.open, tuck: was.tuck }) : null) || was;
        if (np !== was && !was.own && was.cloth !== KBY[was.kit].cloth) np = clothed(np, was.cloth); if (f.cloth && !was.own) np = clothed(np, f.cloth);
        if (np !== was && !was.own) np = shaped(np, { neck: was.neck, sleeve: was.sleeve }); if ((f.neck || f.sleeve) && !was.own) np = shaped(np, f); items.push(np); return; }
      f.kit.forEach(id => { const k = KBY[id]; if (!k) return; const sl = slotKind(k); if (seen[sl]) return;
        /* words, not the short form: the person's own piece of this shape is used when the words name no colour, or name its colour */
        if (useOwn && !f.fixed) { const want = f.c[0] ? S.hexLab(f.c[0].hex) : null, okc = o => !want || sameCol(S.hexLab(o.colours[0].hex), want), near = l => want ? l.sort((x, y) => S.dE(S.hexLab(x.colours[0].hex), want) - S.dE(S.hexLab(y.colours[0].hex), want))[0] : l[0];
          /* r163: a general word ("skirt", "jeans", "sweater") is also the person's piece of that sort when its shape is another one: with no colour named, or with a colour that is near (a camel coat is not the person's beige trench coat) */
          const okcl = o => !f.cloth || String(o.cloth || '').toLowerCase().indexOf(f.cloth.toLowerCase()) >= 0;
          const cand = own.filter(o => S.yours(o) && okc(o) && okcl(o) && modOK(o)), mine = near(cand.filter(o => o.kit === id)) || near(cand.filter(o => o.kit !== id && (o.cut || '') === (k.cut || '') && fits(o, k) && (k.kind !== 'top' && k.kind !== 'dress' || (o.neck || '') === (k.neck || '') && (o.sleeve || '') === (k.sleeve || '')))) || (f.word && GENERIC[f.word] && f.kit.length === 1 ? near(own.filter(o => S.yours(o) && slotKind(o) === sl && GENERIC[f.word](o) && okcl(o) && modOK(o) && (!want || (!o.pattern && S.dE(S.hexLab(o.colours[0].hex), want) < 14)))) : null);
          if (mine) { seen[sl] = 1; items.push(Object.assign({}, mine, { own: true })); return; } }
        const role = (DEFROLE[id] || '').split('+'), c1 = f.c[0] || (role[0] && bk[role[0]] && bk[role[0]].w) || (k.kind === 'shoes' || S.isAcc(k) ? bk.black.w : k.kind === 'top' || k.kind === 'dress' ? bk.white.w : bk.dark.w);
        const c2 = k.pattern ? (f.c2 || f.c[1] || (!f.c[0] && role[1] && bk[role[1]] && bk[role[1]].w) || (S.hexLab(c1.hex)[0] > 60 ? bk.charcoal.w : bk.white.w)) : null;
        const p = kitPiece(k, c1, c2); if (!p) return; seen[sl] = 1; items.push(shaped(f.cloth ? clothed(p, f.cloth) : p, f)); });
    });
    const first = items[0] || null;   /* r136: the piece that the words named first */
    /* what the line does not speak of stays as it is worn now */
    const had = sl => before.find(p => slotKind(p) === sl);
    /* r171: the figure always wears shoes; a piece that is not worn cannot be taken off; a line that names a whole outfit is that outfit */
    const cant = off.shoes && !seen.shoes ? ['shoes'] : []; if (off.shoes) delete off.shoes;
    const absent = Object.keys(off).filter(sl => !had(sl)).map(sl => offW[sl] || sl);
    const whole = !!seen.shoes && (!!seen.dress || (!!seen.top && !!seen.bottom));
    if (whole) ['layer', 'bag', 'belt', 'tights', 'hat', 'scarf'].forEach(sl => { if (!seen[sl]) off[sl] = 1; });
    if (seen.dress) ['top', 'bottom'].forEach(sl => { const i = items.findIndex(p => slotKind(p) === sl); if (i >= 0) items.splice(i, 1); delete seen[sl]; });
    ['layer', 'top', 'dress', 'bottom', 'shoes', 'bag', 'belt', 'tights', 'hat', 'scarf'].forEach(sl => { if (seen[sl] || off[sl]) return; const p = had(sl); if (!p) return; if (sl === 'dress' && (seen.top || seen.bottom)) return; if ((sl === 'top' || sl === 'bottom') && seen.dress) return; seen[sl] = 1; items.push(p); });
    /* what the line leaves out is filled with a plain T-shirt, jeans and flat shoes: the person's own, when the closet has them */
    const ownOf = id => { if (!useOwn) return null; const k = KBY[id], o = own.find(x => S.yours(x) && (x.kit ? x.kit === id : fits(x, k))); return o ? Object.assign({}, o, { own: true }) : null; };
    if (!seen.dress && !ctx.bare) { if (!seen.top) { seen.top = 1; items.push(ownOf('tee') || kitPiece('tee', bk.white.w)); } if (!seen.bottom) { seen.bottom = 1; items.push(ownOf('jeans') || kitPiece('jeans', (bk.denimMid || bk.dark).w)); } }
    if (!seen.shoes && !ctx.bare /* r137 */) items.push(ownOf('flats') || ownOf('loafers') || kitPiece('flats', bk.black.w));
    /* r166: a belt is worn where it can be seen. The words do not say how the top is worn: a belt that the line names tucks the top in; a new top that is put on while a belt is worn is tucked in too */
    const beltSaid = got.some(f => f.own ? f.own.kind === 'belt' : (f.kit || []).some(id => KBY[id] && KBY[id].kind === 'belt')), beltOn = items.some(p => p.kind === 'belt'), tuckOf = p => tuck != null ? tuck : beltOn && (beltSaid || !before.some(q => q === p || (q.kind === 'top' && q.kit && q.kit === p.kit))) ? true : null;   /* the same top in another colour is not a new top */
    for (let i = 0; i < items.length; i++) { const p = items[i]; if (p.kind === 'layer' && open != null) items[i] = Object.assign({}, p, { open }); if (p.kind === 'top' && tuckOf(p) != null) items[i] = Object.assign({}, p, { tuck: tuckOf(p) }); if (p.kind === 'scarf' && scarfIn != null && !p.own) items[i] = Object.assign({}, p, scarfIn ? { hem: 'tuck', kit: p.kit === 'scarf' ? 'tuckscarf' : p.kit } : { hem: 'hang', kit: p.kit === 'tuckscarf' ? 'scarf' : p.kit }); }
    const sorted = sortItems(items), main = sorted.filter(p => !S.isAcc(p) && p.kind !== 'shoes').map(p => p.name), low = n => /^(T-shirt|V-neck)/.test(n) ? n : n.charAt(0).toLowerCase() + n.slice(1), nm = main.length > 1 ? main[0] + (main.length > 2 ? ', ' + main.slice(1, -1).map(low).join(', ') : '') + ' and ' + low(main[main.length - 1]) : (main[0] || 'Outfit'), top = sorted.find(p => p.kind === 'top');
    const look = { id: 't:' + Math.random().toString(36).slice(2, 8), style: 'claude', styleName: 'Typed', name: nameFit(nm, sorted), items: sorted, typed: true, tuck: !!(top && top.tuck) };
    look.mine = sorted.filter(p => p.own).length; look.why = whyOf(look, ctx);
    return { look, found: got.length, unknown, first, absent, cant, whole };
  }
  /* an outfit as one line, in the short form */
  const hx = c => c.hex.replace('#', '');
  const lineOf = items => sortItems(items).map(p => (p.own || !p.kit ? 'own:' + p.id : p.kit + ':' + hx(p.colours[0]) + (p.colours[1] ? '+' + hx(p.colours[1]) : '')) + (p.kind === 'layer' && p.open === false ? '/closed' : p.kind === 'layer' && !p.own && p.kit && KBY[p.kit] && KBY[p.kit].open === false ? '/open' : '') + (p.kind === 'top' && p.tuck ? '/tucked' : '') + (!p.own && p.kit && KBY[p.kit] && p.cloth && p.cloth !== KBY[p.kit].cloth && CLOTH_FLAG[p.cloth] ? '/' + CLOTH_FLAG[p.cloth] : '') + (!p.own && p.kit && KBY[p.kit] && p.neck !== KBY[p.kit].neck && NECK_FLAG[p.neck] ? '/' + NECK_FLAG[p.neck] : '') + (!p.own && p.kit && KBY[p.kit] && p.sleeve !== KBY[p.kit].sleeve && SLEEVE_FLAG[p.sleeve] ? '/' + SLEEVE_FLAG[p.sleeve] : '')).join(' ');
  /* the kit list as Claude reads it: one line per kit */
  const kitLines = () => Object.keys(KIND_WORD).filter(kind => !window.SK.man || !/^(dress|skirt|tights)$/.test(kind)).map(kind => KIND_WORD[kind] + ': ' + KITS.filter(k => k.kind === kind && (!window.SK.man || manOk(k))).map(k => k.id + ' = ' + k.name + (k.pattern ? ' (two colours)' : '')).join('; ')).join('\n');

  /* what the picture needs to draw a set of pieces: the garments and their colours */
  const gp = p => ({ kind: p.kind, cut: p.cut || '', cloth: p.cloth || '', hem: p.hem, neck: p.neck, sleeve: p.sleeve, colours: p.colours, pattern: p.colours.length > 1 ? (p.pattern || 'stripe') : '', open: p.open, tuck: !!p.tuck, vol: p.vol || '' });
  /* metal on leather: yellow metal with brown and beige, white metal with black and grey */
  const metalFor = hex => { const lab = S.hexLab(hex), h = hueOf(lab); return chr(lab) > 12 && h > 25 && h < 105 ? '#c9a96b' : '#cfcbc3'; };
  function sceneOf(items) {
    const up = items.find(x => x.kind === 'top' || x.kind === 'dress'), lo = items.find(x => x.kind === 'skirt' || x.kind === 'trousers'), ou = items.find(x => x.kind === 'layer'), sh = items.find(x => x.kind === 'shoes');
    const bag = items.find(x => x.kind === 'bag'), belt = items.find(x => x.kind === 'belt'), tights = items.find(x => x.kind === 'tights'), hat = items.find(x => x.kind === 'hat'), scarf = items.find(x => x.kind === 'scarf');
    const c2 = p => p.colours[1] ? p.colours[1].hex : null, o = { upper: up ? gp(up) : null, lower: lo && !(up && up.kind === 'dress') ? gp(lo) : null, outer: ou ? gp(ou) : null, shoes: sh ? gp(sh) : null, bag: bag ? gp(bag) : null, belt: belt ? gp(belt) : null, tights: tights ? gp(tights) : null, hat: hat ? gp(hat) : null, scarf: scarf ? gp(scarf) : null }, col = {};
    if (hat) { col.hat = hat.colours[0].hex; col.hat2 = c2(hat); }
    if (scarf) { col.scarf = scarf.colours[0].hex; col.scarf2 = c2(scarf); }
    if (bag) col.bag = bag.colours[0].hex; if (belt) col.belt = belt.colours[0].hex; if (tights) col.tights = tights.colours[0].hex; if (bag || belt) col.metal = metalFor((belt || bag).colours[0].hex);
    if (up) { col.upA = col.upB = up.colours[0].hex; col.up2 = c2(up); } if (o.lower) { col.low = lo.colours[0].hex; col.low2 = c2(lo); } if (ou) { col.out = ou.colours[0].hex; col.out2 = c2(ou); } if (sh) col.shoe = sh.colours[0].hex;
    return { o, col };
  }
  window.SK = { man: false, figure, forMan, manOk, onFigure, KITS, KBY, KIND_WORD, STYLES, SBY, bank, kitPiece, compose, looksFor, fromSpec, readLine, lineOf, kitLines, sortItems, faceItem, fits, whyOf, gp, sceneOf };
  /* the example closet with photos (data.js): each garment is a shape of this library, in the colour that the page read from its photo */
  (S.EX || []).forEach(e => { if (e.kits && !e.pieces.length) e.pieces = e.kits.map(k => kitPiece(k.kit, { name: k.col[0], hex: k.col[1] }, k.col2 ? { name: k.col2[0], hex: k.col2[1] } : null, Object.assign({ id: k.id, name: k.name, status: 'view', sample: true, worn: k.worn || '' }, k.over || {}))).filter(Boolean); });
})();

