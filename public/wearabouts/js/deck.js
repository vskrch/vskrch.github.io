/* PART 6 of 9: deck. "Shop for me": the kinds of one garment to try on the figure, and the message for a Claude chat. */
/* deck.js — "What should I buy?" as kinds of one thing, shown on the figure one at a time (lab/flow/SPEC.md 8; lab/scenario/s01.md). window.SD
   The page makes the deck by its own rules, with no request:
   - a colour next to the face is never one that is "not good" for this skin (S.readCloth)
   - a kind that the closet has already is left out
   - each kind is counted: how many outfits it makes with the clothes of the closet
   - each card has few new things, so that a Yes or a No can be read
   SD.readBuy(text) tells a buying sentence and its sort. SD.build(sort, ctx) makes the cards. SD.start / SD.react / SD.answer / SD.more run a round.
   Nothing here draws and nothing here sends. */
(function () {
  'use strict';
  const S = window.SL, SK = window.SK;
  const cap1 = t => t ? t.charAt(0).toUpperCase() + t.slice(1) : t, low1 = t => /^[A-Z][a-z]/.test(t || '') ? t.charAt(0).toLowerCase() + t.slice(1) : t || '';
  const slotOf = p => p.kind === 'skirt' || p.kind === 'trousers' ? 'bottom' : p.kind, yours = ctx => ((ctx && ctx.pieces) || []).filter(p => p.status !== 'consider');
  const joinList = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1];

  /* ================= 1. the sentence ================= */
  const BUY = /\b(shop(ping)?|buy(ing)?|purchase|looking for|look for|searching for|should i get|(need|want) (a |an |some )?new)\b/i;
  /* each sort: its words, the place on the body, whether it is next to the face, and its kinds in the order of the cards: [shape, the thing that is new with it]
     V = { key, word (for the wall), many ("high necks": after "No ... from now on"), ask (the answer to "What was wrong?") } */
  const V = (key, word, many, ask) => ({ key, word, many, ask });
  const SORTS = [
    { id: 'sweater', re: /\b(sweaters?|jumpers?|pullovers?|knitwear|knits?|cardigans?)\b/i, one: 'sweater', many: 'sweaters', slot: 'top', near: true, base: 'crewknit', named: [[/\bcardigans?\b/i, 'cardigan']],
      kinds: [['crewknit', V('neck:round', 'ROUND NECK', 'round necks', 'The neck')], ['vknit', V('neck:v', 'V-NECK', 'V-necks', 'The neck')], ['highneck', V('neck:high', 'HIGH NECK', 'high necks', 'The neck')], ['cardigan', V('form:cardigan', 'CARDIGAN', 'cardigans', 'It is a cardigan')],
        ['shortknit', V('hem:short', 'SHORT', 'short sweaters', 'The length')], ['longknit', V('hem:long', 'LONG', 'long sweaters', 'The length')], ['sweatshirt', V('form:sweatshirt', 'SWEATSHIRT', 'sweatshirts', 'It is a sweatshirt')], ['knitvest', V('form:sleeveless', 'NO SLEEVES', 'sleeveless sweaters', 'No sleeves')]],
      why: { vknit: 'A V-neck leaves room under the face', highneck: 'Warm at the neck when the wind blows', cardigan: 'Worn open over a top', shortknit: 'Ends at the waist. Good with a skirt', longknit: 'Covers the hips. Good with narrow trousers', sweatshirt: 'Thick cotton. Easy to wash', knitvest: 'No sleeves. Goes over a shirt' } },
    { id: 'coat', re: /\b(coats?|trench(es)?|raincoats?|parkas?|puffers?|puffer jackets?|down jackets?)\b/i, one: 'coat', many: 'coats', slot: 'layer', near: true, base: 'longcoat', named: [[/\braincoats?\b/i, 'raincoat'], [/\btrench(es)?\b/i, 'trench'], [/\b(puffers?|puffer jackets?|down jackets?|parkas?)\b/i, 'puffer']],
      kinds: [['longcoat', V('form:long coat', 'LONG', 'long coats', 'The length')], ['trench', V('form:trench', 'TRENCH', 'trench coats', 'The shape')], ['shortcoat', V('form:short coat', 'SHORT', 'short coats', 'The length')], ['puffer', V('form:puffer', 'PUFFER', 'puffer jackets', 'The padding')], ['beltcoat', V('form:belt', 'BELT', 'coats with a belt', 'The belt')],
        ['raincoat', V('form:raincoat', 'RAIN', 'raincoats', 'The cloth')], ['checkcoat', V('pattern:check', 'CHECKS', 'checks', 'The pattern')], ['herringcoat', V('pattern:herringbone', 'HERRINGBONE', 'herringbone', 'The pattern')], ['leathercoat', V('cloth:leather', 'LEATHER', 'leather coats', 'The leather')]],
      why: { trench: 'Light, and it stops rain and wind', shortcoat: 'Ends at the hip. Easy to move in', puffer: 'Light and very warm', beltcoat: 'The belt closes it at the waist', raincoat: 'Made for rain', longcoat: 'Covers the legs to the knee' } },
    { id: 'jacket', re: /\b(jackets?|blazers?|bombers?)\b/i, one: 'jacket', many: 'jackets', slot: 'layer', near: false, base: 'blazer', named: [[/\bbombers?\b/i, 'bomber'], [/\bdenim jackets?\b/i, 'denimjacket'], [/\bleather jackets?\b/i, 'leatherjacket']],
      kinds: [['blazer', V('form:blazer', 'BLAZER', 'blazers', 'The shape')], ['denimjacket', V('cloth:denim', 'DENIM', 'denim jackets', 'The denim')], ['leatherjacket', V('cloth:leather', 'LEATHER', 'leather jackets', 'The leather')], ['bomber', V('form:bomber', 'BOMBER', 'bomber jackets', 'The shape')],
        ['shirtjacket', V('form:shirt jacket', 'SHIRT JACKET', 'shirt jackets', 'The shape')], ['tweedjacket', V('cloth:tweed', 'TWEED', 'tweed jackets', 'The tweed')], ['linenblazer', V('cloth:linen', 'LINEN', 'linen blazers', 'The linen')], ['suedejacket', V('cloth:suede', 'SUEDE', 'suede jackets', 'The suede')]],
      why: { denimjacket: 'Stops wind. Easy to wash', leatherjacket: 'Stops wind. Lasts many years', bomber: 'Short and light', linenblazer: 'Cool on warm days', tweedjacket: 'Warm and hard-wearing', blazer: 'Formal enough for an office' } },
    { id: 'dress', re: /\b(dress(es)?|gowns?)\b/i, one: 'dress', many: 'dresses', slot: 'dress', near: true, base: 'shirtdress',
      kinds: [['shirtdress', V('form:shirt dress', 'SHIRT DRESS', 'shirt dresses', 'The shape')], ['wrapdress', V('neck:v', 'V-NECK', 'V-necks', 'The neck')], ['knitdress', V('cloth:knit', 'KNIT', 'sweater dresses', 'The knit')], ['straightdress', V('form:straight', 'STRAIGHT', 'straight dresses', 'The shape')],
        ['slipdress', V('form:straps', 'STRAPS', 'dresses with straps', 'The straps')], ['fulldress', V('form:full skirt', 'FULL SKIRT', 'full skirts', 'The skirt')], ['longdress', V('hem:long', 'LONG', 'long dresses', 'The length')], ['teedress', V('form:t-shirt dress', 'T-SHIRT DRESS', 'T-shirt dresses', 'The shape')]],
      why: { shirtdress: 'Buttons and a collar. Easy to layer', wrapdress: 'Long sleeves and a V-neck', knitdress: 'Warm. One piece and you are dressed', slipdress: 'Light. Goes under a jacket', longdress: 'Covers the legs' } },
    { id: 'trousers', re: /\b(trousers|pants|jeans|slacks|chinos)\b/i, one: 'pair of trousers', many: 'trousers', slot: 'bottom', near: false, base: 'jeans',
      kinds: [['jeans', V('form:straight jeans', 'STRAIGHT', 'straight jeans', 'The shape')], ['wide', V('form:wide', 'WIDE', 'wide trousers', 'The width')], ['formal', V('form:formal', 'FORMAL', 'formal trousers', 'Too formal')], ['cropjeans', V('hem:ankle', 'ANKLE', 'trousers above the ankle', 'The length')],
        ['linentr', V('cloth:linen', 'LINEN', 'linen trousers', 'The linen')], ['cord', V('cloth:corduroy', 'CORDUROY', 'corduroy trousers', 'The corduroy')], ['flarejeans', V('form:flare', 'FLARE', 'flared jeans', 'The shape')], ['narrow', V('form:narrow', 'NARROW', 'narrow trousers', 'The width')]],
      why: { jeans: 'Straight leg. Goes with most tops', wide: 'Wide leg. Room to move', formal: 'Formal enough for an office', linentr: 'Cool on warm days', cord: 'Warm in cold months', cropjeans: 'Ends above the ankle. Shows the shoe' } },
    { id: 'skirt', re: /\b(skirts?)\b/i, one: 'skirt', many: 'skirts', slot: 'bottom', near: false, base: 'aline',
      kinds: [['aline', V('form:a-line', 'A-LINE', 'skirts that are wider at the bottom', 'The shape')], ['pleated', V('form:pleats', 'PLEATS', 'pleated skirts', 'The pleats')], ['pencil', V('form:straight', 'STRAIGHT', 'straight skirts', 'The shape')], ['silkskirt', V('cloth:silk', 'SILK', 'silk skirts', 'The silk')],
        ['denimskirt', V('cloth:denim', 'DENIM', 'denim skirts', 'The denim')], ['longskirt', V('hem:long', 'LONG', 'long skirts', 'The length')], ['shortskirt', V('hem:short', 'SHORT', 'short skirts', 'The length')], ['fullskirt', V('form:full', 'FULL', 'full skirts', 'The width')]], why: {} },
    { id: 'shoes', re: /\b(shoes|boots|sneakers|trainers|loafers|flats|heels|pumps)\b/i, one: 'pair of shoes', many: 'shoes', slot: 'shoes', near: false, base: 'loafers', named: [[/\b(tall|knee|high) boots\b/i, 'tallboots'], [/\bboots\b/i, 'ankleboots'], [/\b(sneakers|trainers|sports shoes)\b/i, 'whiteshoes'], [/\bflats\b/i, 'flats'], [/\b(heels|pumps)\b/i, 'blockheels']],
      kinds: [['loafers', V('form:loafers', 'LOAFERS', 'loafers', 'The shape')], ['whiteshoes', V('form:sports shoes', 'SPORTS SHOES', 'sports shoes', 'Too sporty')], ['ankleboots', V('form:ankle boots', 'ANKLE BOOTS', 'ankle boots', 'They are boots')], ['flats', V('form:flats', 'FLAT', 'flat shoes', 'The shape')],
        ['chunkyloafers', V('form:thick sole', 'THICK SOLE', 'thick soles', 'The sole')], ['tallboots', V('form:tall boots', 'TALL BOOTS', 'tall boots', 'The height')], ['blockheels', V('form:heel', 'HEEL', 'heels', 'The heel')], ['chunkyboots', V('form:heavy boots', 'HEAVY BOOTS', 'heavy boots', 'Too heavy')]],
      why: { loafers: 'Flat. Neat enough for an office', whiteshoes: 'Good for long walks', ankleboots: 'Dry feet in rain', tallboots: 'Warm legs in winter', blockheels: 'A low wide heel. Steady to walk in' } },
    { id: 'bag', re: /\b(bags?|handbags?|totes?|purses?|backpacks?|rucksacks?)\b/i, one: 'bag', many: 'bags', slot: 'bag', near: false, base: 'crossbag', alias: [[/\b(rucksacks?|back packs?|day ?packs?)\b/g, 'backpack'], [/\b(larger|bigger|big|totes?)\b/g, 'large'], [/\b(cross[- ]?body|shoulder bags?|longer strap)\b/g, 'long strap'], [/\b(handbags?|purses?)\b/g, 'hand bag']], named: [[/\b(backpacks?|rucksacks?)\b/i, 'backpack'], [/\btotes?\b/i, 'tote'], [/\b(handbags?|purses?)\b/i, 'handbag']],
      kinds: [['crossbag', V('form:long strap', 'LONG STRAP', 'bags with a long strap', 'The strap')], ['tote', V('form:large', 'LARGE', 'large bags', 'The size')], ['handbag', V('form:hand bag', 'HAND BAG', 'hand bags', 'The shape')], ['backpack', V('form:backpack', 'BACKPACK', 'backpacks', 'It is a backpack')]],
      why: { crossbag: 'Hands free', tote: 'Holds a computer', handbag: 'Small. Carried in the hand', backpack: 'On the back. Both hands free' } },
    /* a scarf lies under the chin: its colour is the nearest cloth to the face */
    { id: 'scarf', re: /\b(scarf|scarfs|scarves)\b/i, one: 'scarf', many: 'scarves', slot: 'scarf', near: true, base: 'scarf', alias: [[/\b(thinner|thin|finer|fine|cashmere)\b(?! wool)/g, 'thin wool'], [/\b(thicker|thick|chunky|warmer|knitted)\b(?! knit)/g, 'thick knit'], [/\b(plaid|tartan)\b/g, 'checks']],
      kinds: [['scarf', V('form:thick knit', 'THICK KNIT', 'thick scarves', 'Too thick')], ['finescarf', V('form:thin wool', 'THIN WOOL', 'thin scarves', 'Too thin')], ['checkscarf', V('pattern:check', 'CHECKS', 'checks', 'The pattern')]],
      why: { scarf: 'Thick knit. Warm at the neck', finescarf: 'Thin wool. Soft on the skin', checkscarf: 'Checks go with a plain coat' } },
    { id: 'hat', re: /\b(hats?|beanies?|caps?(?![ -]sleeve))\b/i, one: 'hat', many: 'hats', slot: 'hat', near: false, base: 'cap', alias: [[/\b(beanies?|(wool|woolly|woollen|winter|warm|warmer) hats?)\b/g, 'knitted hat'], [/\b(straw|sun) ?hats?\b|\bstraw\b|\bwide brim\b/g, 'sun hat'], [/\b(bobble|pompom|pom pom)\b/g, 'pom-pom'], [/\bbaseball caps?\b/g, 'cap']], named: [[/\b(beanies?|(knitted|knit|wool|woolly|winter|warm) hats?)\b/i, 'beanie'], [/\b(sun|straw|summer) hats?\b/i, 'sunhat'], [/\bcaps?\b/i, 'cap']],
      kinds: [['cap', V('form:cap', 'CAP', 'caps', 'It is a cap')], ['beanie', V('form:knitted hat', 'KNITTED', 'knitted hats', 'It is knitted')], ['sunhat', V('form:sun hat', 'SUN HAT', 'sun hats', 'The wide brim')], ['pombeanie', V('form:pom-pom', 'POM-POM', 'pom-poms', 'The pom-pom')], ['twocap', V('form:two colours', 'TWO COLOURS', 'caps in two colours', 'The second colour')]],
      why: { cap: 'Shade for your eyes', beanie: 'Covers your ears in the cold', sunhat: 'Shade for your face and neck', pombeanie: 'Warm, with a pom-pom on top', twocap: 'The brim is a second colour' } },
    { id: 'top', re: /\b(tops?|shirts?|t-?shirts?|tees?|blouses?)\b/i, one: 'top', many: 'tops', slot: 'top', near: true, base: 'shirt', named: [[/\b(t-?shirts?|tees?)\b/i, 'tee'], [/\bpolo shirts?\b/i, 'polo']],
      kinds: [['shirt', V('form:shirt', 'SHIRT', 'shirts', 'The collar')], ['tee', V('form:t-shirt', 'T-SHIRT', 'T-shirts', 'It is a T-shirt')], ['breton', V('pattern:stripe', 'STRIPES', 'stripes', 'The stripes')], ['silkshirt', V('cloth:silk', 'SILK', 'silk shirts', 'The silk')],
        ['longtee', V('form:long sleeves', 'LONG SLEEVES', 'long-sleeved tops', 'The sleeves')], ['linenshirt', V('cloth:linen', 'LINEN', 'linen shirts', 'The linen')], ['polo', V('form:polo', 'POLO', 'polo shirts', 'The shape')], ['denimshirt', V('cloth:denim', 'DENIM', 'denim shirts', 'The denim')]],
      why: { shirt: 'A collar. Works under a sweater', tee: 'Thick cotton. Easy to wash', breton: 'Stripes go with plain trousers', silkshirt: 'Light and smooth under a jacket', linenshirt: 'Cool on warm days' } }
  ];
  SORTS.forEach(s => { s.w = s.kinds; s.wb = s.base; const m = s.kinds.filter(k => SK.manOk(SK.KBY[k[0]])); s.mk = m.length > 1 ? m : s.kinds; s.mb = s.mk.some(k => k[0] === s.base) ? s.base : s.mk[0][0]; });
  SK.onFigure.push(man => SORTS.forEach(s => { s.kinds = man ? s.mk : s.w; s.base = man ? s.mb : s.wb; }));
  /* with the name of a thing these words also ask what to buy: "sweaters that look good on me", "recommend a coat", "new shoes". Not when the sentence asks what to wear. */
  const BEST = /\b(looks?|suits?) (best|good|better|great|right) on me\b|\bsuits? me\b|\brecommend\b|\bsuggest\b|\bwhich\b.*\bshould i (get|choose|pick)\b|\b(a|an|some|any) new\b|^new\b|\bfind (me )?(a|an|some|the best|good|nice|cheap)\b|\bhelp me (find|choose|pick)\b|\bshow me (some|a few|more|new|good|the best)\b|\bideas?\b|\boptions\b|\b(under|below|less than|up to|max|maximum) ?[$£€]? ?\d|\b(cheap|cheaper|budget|affordable)\b|\bwhere (can|do|should) i (get|find)\b/i;
  /* "I need a warm scarf", "I want shoes for a wedding": the thing is named in the three words after the verb, the sentence names one sort of thing, it is not a question ("do I need a jacket") and not about this hour ("for tonight") */
  const NEED = /\bi(?: need| want| would like|[’']?d like|[’']?m after| am after)((?: [^ ]+){1,3})/i, NOWW = /\b(today|tonight|right now|this (morning|afternoon|evening))\b/i, ASKS = /^(do|does|will|would|should|shall|can|could|is|are|am)\b/i;
  function readBuy(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim(); if (!t) return null; /* the thing that the sentence names first */ const sort = SORTS.map(s => ({ s, at: t.search(s.re) })).filter(x => x.at >= 0).sort((a, b) => a.at - b.at).map(x => x.s)[0] || null;
    const nd = sort && !ASKS.test(t) && !NOWW.test(t) && SORTS.filter(s => s.re.test(t)).length === 1 ? NEED.exec(t) : null, need = !!nd && sort.re.test(nd[1]) && !/^ to (wear|look|go|be|feel)\b/i.test(nd[1]);
    if (!BUY.test(t) && !(sort && (BEST.test(t) || need) && !/\b(wear|wearing|worn)\b/i.test(t))) return null; return { text: t.slice(0, 160), sort, kind: kindIn(t, sort) };
  }
  /* the kind of the sort that the sentence names, or '': "a cardigan" is a sweater, and the first card is a cardigan */
  /* names of colours that Claude or a shop may write for a colour of the list */
  const CALIAS = { 'forest green': 'dark green', green: 'dark green', 'bottle green': 'dark green', gray: 'grey', 'charcoal grey': 'charcoal', 'charcoal gray': 'charcoal', cream: 'ivory', 'off white': 'ivory', ecru: 'ivory', 'navy blue': 'navy', 'dark blue': 'navy', maroon: 'burgundy', wine: 'burgundy', oxblood: 'burgundy', brown: 'dark brown', chocolate: 'dark brown', beige: 'stone', sand: 'stone', khaki: 'stone', cognac: 'tan', blue: 'light blue', 'pale blue': 'light blue', 'sky blue': 'light blue', denim: 'denim blue', terracotta: 'rust' };
  function kindIn(text, sort) { const n = sort && (sort.named || []).find(x => x[0].test(String(text || ''))); return n && SK.KBY[n[1]] && sort.kinds.some(k => k[0] === n[1]) ? n[1] : ''; }

  /* ================= 2. colours ================= */
  /* plain names, as a shop writes them. Where the page has a colour for this skin (SK.bank), that one is used, so that the cards agree with the rest of the page. */
  const COLS = [['navy', 'navy', '#1b2741'], ['black', 'black', '#1c1c1c'], ['charcoal', 'charcoal', '#3a3b3f'], ['grey', 'grey', '#7b7c80'], ['ivory', 'cream', '#efe9dc'], ['white', 'white', '#ffffff'], ['camel', 'camel', '#b88f5f'], ['dark camel', '', '#a0744a'], ['dark green', '', '#234a36'],
    ['olive', 'olive', '#5a6038'], ['burgundy', 'burgundy', '#5e1f2a'], ['dark brown', 'chocolate', '#3d2b22'], ['rust', '', '#9a4a2a'], ['light blue', '', '#9fb6d6'], ['red', '', '#a3262c'], ['stone', 'stone', '#cbb99a'], ['tan', 'tan', '#a0744a'], ['denim blue', 'denimMid', '#4a6892']];
  const FAR = { top: ['navy', 'black', 'charcoal', 'grey', 'ivory', 'white', 'camel', 'dark camel', 'dark green', 'olive', 'burgundy', 'dark brown', 'rust', 'light blue', 'red'], dress: ['navy', 'black', 'dark green', 'burgundy', 'charcoal', 'ivory', 'rust', 'olive', 'dark brown', 'light blue', 'red', 'camel'],
    layer: ['navy', 'camel', 'black', 'charcoal', 'olive', 'grey', 'dark brown', 'stone', 'burgundy', 'dark green', 'ivory'], bottom: ['denim blue', 'navy', 'black', 'charcoal', 'stone', 'camel', 'grey', 'olive', 'ivory', 'dark brown'], shoes: ['black', 'white', 'dark brown', 'tan', 'navy', 'burgundy'], bag: ['black', 'tan', 'dark brown', 'navy', 'burgundy', 'olive'],
    scarf: ['burgundy', 'camel', 'grey', 'navy', 'ivory', 'dark green', 'rust', 'red', 'light blue', 'charcoal', 'black', 'olive', 'dark brown'], hat: ['navy', 'black', 'grey', 'charcoal', 'burgundy', 'olive', 'camel', 'ivory', 'dark green', 'red'] };
  /* a cloth that has its own colours: denim is blue, black or ecru; leather is black or brown */
  const DENIM = ['denim blue', 'black', 'ivory'], LEATHER = ['black', 'dark brown', 'burgundy'], SHOE = ['black', 'dark brown', 'tan', 'burgundy'];
  const KITCOL = { denimjacket: DENIM, jeans: DENIM.concat('navy'), cropjeans: DENIM, flarejeans: DENIM, denimskirt: DENIM, denimlong: DENIM, denimshirt: ['denim blue', 'black'], leatherjacket: LEATHER, leathercoat: LEATHER, leathertr: LEATHER, leatherskirt: LEATHER, suedejacket: ['tan', 'dark brown', 'olive'],
    whiteshoes: ['white', 'black'], loafers: SHOE, chunkyloafers: SHOE, ankleboots: SHOE, tallboots: ['black', 'dark brown'], chunkyboots: ['black', 'dark brown'], flats: SHOE.concat('navy'), blockheels: SHOE.concat('navy'), raincoat: ['navy', 'olive', 'black', 'stone', 'camel'], trench: ['camel', 'stone', 'navy', 'black', 'olive'], beltcoat: ['camel', 'stone', 'navy', 'black'],
    sunhat: ['stone', 'ivory', 'camel'], backpack: ['black', 'navy', 'olive', 'grey', 'burgundy'] };
  function colours(sort, ctx, names) {
    const bk = ctx && ctx.skin ? SK.bank(ctx.skin, ctx.tone) : null, taste = ctx && ctx.taste ? [].concat(ctx.taste.words || [], ctx.taste.note || '', ctx.taste.colours || []).join(' ').toLowerCase() : '';
    const own = yours(ctx), ownLab = own.filter(p => slotOf(p) === sort.slot).map(p => S.hexLab(p.colours[0].hex)), anyLab = own.map(p => S.hexLab(p.colours[0].hex));
    return (names || FAR[sort.slot] || FAR.top).map(n => { const c = COLS.find(x => x[0] === n), hex = (bk && c[1] && bk[c[1]] && bk[c[1]].w ? bk[c[1]].w.hex : c[2]).toLowerCase(), lab = S.hexLab(hex), rd = sort.near && ctx && ctx.skin ? S.readCloth(ctx.skin, hex, ctx.tone) : null;
      return { n, hex, v: rd ? rd.v : '', s: rd ? rd.s : 0, liked: new RegExp('\\b' + n.replace('dark ', '(dark )?') + '\\b').test(taste), owned: ownLab.some(l => S.dE(l, lab) < 12), known: anyLab.some(l => S.dE(l, lab) < 12) }; })
      .filter(c => c.v !== 'no');
  }

  /* ================= 3. how many outfits a thing makes with the closet ================= */
  const dark = hex => S.hexLab(hex)[0] < 28, fam = hex => { const l = S.hexLab(hex), c = Math.hypot(l[1], l[2]); return c < 7 ? (l[0] < 28 ? 'black' : 'grey') : S.famOf ? S.famOf(hex) : 'colour'; };
  /* two pieces that are worn together. Not counted: two dark colours that are close but not the same (navy next to black); the same plain colour in a sweater and the jacket over it */
  function goes(a, b) {
    const ha = a.colours[0].hex, hb = b.colours[0].hex, d = S.dE(S.hexLab(ha), S.hexLab(hb));
    if (dark(ha) && dark(hb) && d > 6 && d < 34 && fam(ha) !== fam(hb)) return false;
    if (((slotOf(a) === 'top' && slotOf(b) === 'layer') || (slotOf(a) === 'layer' && slotOf(b) === 'top')) && d < 8 && !a.pattern && !b.pattern) return false;
    return true;
  }
  /* every outfit that the thing makes with the clothes of the closet. The person's own shoes go with each one: they do not make more outfits. */
  function outfits(p, ctx) {
    const own = yours(ctx), by = s => own.filter(q => slotOf(q) === s), sl = slotOf(p), tops = by('top'), bots = by('bottom'), lays = by('layer'), dres = by('dress'), shoes = by('shoes'), out = []; if (!own.length) return null;
    const add = function () { out.push([].slice.call(arguments)); };
    if (sl === 'top') bots.filter(b => goes(p, b)).forEach(b => { add(p, b); lays.filter(l => goes(l, p) && goes(l, b)).forEach(l => add(l, p, b)); });
    else if (sl === 'bottom') tops.filter(t => goes(p, t)).forEach(t => { add(t, p); lays.filter(l => goes(l, t) && goes(l, p)).forEach(l => add(l, t, p)); });
    else if (sl === 'layer') { (p.cut === 'knit' ? tops.filter(t => t.cut !== 'knit') : tops).forEach(t => { if (goes(p, t)) bots.filter(b => goes(t, b) && goes(p, b)).forEach(b => add(p, t, b)); }); dres.filter(d => goes(p, d)).forEach(d => add(p, d)); }
    else if (sl === 'dress') { add(p); lays.filter(l => goes(l, p)).forEach(l => add(l, p)); }
    /* a scarf and a knitted hat are worn with a coat or a jacket: one outfit for each coat or jacket of the closet that they go with. A scarf in the colour of the coat is not counted */
    else if (withCoat(p)) overFor(p, lays).forEach(l => { const t = tops.find(x => goes(l, x)), b = t && bots.find(x => goes(t, x) && goes(l, x)); if (t && b) add(l, t, b, p); });
    else { tops.forEach(t => bots.filter(b => goes(t, b)).forEach(b => add(t, b, p))); dres.forEach(d => add(d, p)); }
    return out.map(a => { const sh = sl === 'shoes' ? null : shoes.find(q => a.every(x => goes(x, q))) || shoes[0] || null; return SK.sortItems((sh ? a.concat(sh) : a).map(q => q === p ? Object.assign({}, p, { status: 'consider' }) : Object.assign({}, q, { own: true }))); });
  }
  const withCoat = p => p.kind === 'scarf' || (p.kind === 'hat' && (p.cut === 'beanie' || p.cut === 'pom')), apart = (a, b) => S.dE(S.hexLab(a.colours[0].hex), S.hexLab(b.colours[0].hex)),
    overFor = (p, lays) => lays.filter(l => goes(p, l) && (p.kind !== 'scarf' || apart(p, l) > 18));
  const count = (p, ctx) => { const o = outfits(p, ctx); return o ? o.length : null; };
  /* what the figure wears with the card: the same pieces on every card, the person's own where the closet has them */
  function wornWith(p, ctx, sort) {
    const own = yours(ctx), bk = SK.bank(ctx && ctx.skin, ctx && ctx.tone), sl = slotOf(p), pick = (slot, kit, col) => { /* the person's own shoes go with every card, as in the outfits that are counted */ const mine = own.filter(q => slotOf(q) === slot && goes(p, q) && !(slot === 'top' && sl === 'layer' && p.cut === 'knit' && q.cut === 'knit'))[0] || (slot === 'shoes' ? own.filter(q => slotOf(q) === 'shoes')[0] : null); return mine ? Object.assign({}, mine, { own: true }) : SK.kitPiece(kit, bk[col] || bk.black); };
    const out = [p]; if (sl === 'dress') { out.push(pick('shoes', 'loafers', 'black')); return SK.sortItems(out); }
    if (withCoat(p)) { const hexOf = c => { const e = bk[c] || bk.black; return (e.w || e).hex; }, col = ['camel', 'navy', 'charcoal'].find(c => S.dE(S.hexLab(p.colours[0].hex), S.hexLab(hexOf(c))) > 22) || 'charcoal';
      const lays = overFor(p, own.filter(q => slotOf(q) === 'layer')), coat = lays.find(q => q.hem !== 'waist' && q.hem !== 'hip' && q.cut !== 'knit') || lays.find(q => q.cut !== 'knit');
      out.push(coat ? Object.assign({}, coat, { own: true }) : SK.kitPiece('longcoat', bk[col] || bk.black), pick('top', 'crewknit', 'cream'), pick('bottom', 'jeans', 'denimMid'), pick('shoes', 'ankleboots', 'black')); return SK.sortItems(out); }
    if (sl !== 'top') out.push(sl === 'layer' && p.cut === 'knit' ? pick('top', 'tee', 'white') : pick('top', sl === 'layer' ? 'crewknit' : 'tee', sl === 'layer' ? 'cream' : 'white'));
    if (sl !== 'bottom') out.push(pick('bottom', 'jeans', 'denimMid'));
    if (sl !== 'shoes') out.push(pick('shoes', 'loafers', 'black'));
    return SK.sortItems(out);
  }

  /* ================= 4. the deck ================= */
  const VERDICT = { yes: 'Good near your face', care: 'OK near your face' };
  const piece = (kit, c) => { const k = SK.KBY[kit]; if (!k) return null; const two = k.pattern === 'stripe' || k.pattern === 'check' || k.pattern === 'trim'; return SK.kitPiece(kit, { name: cap1(c.n), hex: c.hex }, two ? { name: dark(c.hex) ? 'Ivory' : 'Navy', hex: dark(c.hex) ? '#efe9dc' : '#1b2741' } : null); };
  /* the sentence of a card that has no other reason: the thing itself */
  const plainSay = nm => { const n = low1(nm); return (/s$/.test(n) && !/dress$/.test(n) ? cap1(n) : (/^[aeiou]/i.test(n) ? 'An ' : 'A ') + n) + '.'; };
  /* The colour of the person's skin became known during a round: the card gets its mark near the face. Nothing else on the card changes. Worked out by the page. */
  function mark(card, sort, ctx) { if (!card || !card.hex || !sort || !sort.near || !ctx || !ctx.skin) return card; const rd = S.readCloth(ctx.skin, card.hex, ctx.tone); if (!rd) return card;
    card.verdict = rd.v === 'no' ? 'Not good near your face' : VERDICT[rd.v] || ''; if (card.say === plainSay(card.name) && rd.v !== 'care') card.say = cap1(card.colour) + (rd.v === 'yes' ? ' is good near your face.' : ' is not good near your face.'); return card; }
  /* the whole round. A card that was not shown yet and whose colour is not good near the face leaves the round, as it does when the skin colour is known from the start. Returns how many left. */
  function markAll(st, sort, ctx) { if (!st || !st.deck || !sort || !sort.near || !ctx || !ctx.skin) return 0; const cards = st.deck.cards; cards.concat(st.kept || []).forEach(c => mark(c, sort, ctx));
    const keep = cards.filter((c, i) => i <= st.i || c.verdict !== 'Not good near your face'), gone = cards.length - keep.length; if (gone) st.deck = Object.assign({}, st.deck, { cards: keep }); return gone; }
  /* one card: a shape in a colour. seen: what the cards before it showed, so that the card knows what is new on it. why: a reason from Claude, or '' for the page's own reason. */
  function cardFor(sort, ctx, k, c, seen, base, why) {
    const p = piece(k[0], c); if (!p) return null; const news = []; if (!seen.owns(k[0]) && !seen.v[k[1].key] && k !== base) news.push(k[1]); if (!c.owned && !seen.c[c.n] && seen.n) news.push(V('colour:' + c.n, c.n.toUpperCase(), c.n, 'The colour'));
    seen.v[k[1].key] = 1; seen.c[c.n] = 1; seen.n++; const n = count(p, ctx), nm = cap1(c.n) + ' ' + low1(SK.KBY[k[0]].name.replace(/^Sweater with a high neck$/, 'high-neck sweater'));
    const say = why || (c.liked && !news.length ? cap1(c.n) + ': a colour you like' : news[0] && /^colour:/.test(news[0].key) ? (c.v === 'yes' ? cap1(c.n) + ' is good near your face' : cap1(c.n) + ': a colour your closet does not have') : (sort.why[k[0]] || (c.liked ? cap1(c.n) + ': a colour you like' : c.v === 'yes' ? cap1(c.n) + ' is good near your face' : plainSay(nm))));
    return { id: k[0] + ':' + c.hex.slice(1), kit: k[0], colour: c.n, hex: c.hex, name: nm, short: cap1(low1(SK.KBY[k[0]].name)), piece: p, news, values: [k[1].key, 'colour:' + c.n], word: (news[0] || (c.liked ? V('', c.n.toUpperCase()) : k[1])).word, say: say.replace(/[.\s]*$/, '.'), verdict: VERDICT[c.v] || '', count: n, items: wornWith(Object.assign({}, p, { status: 'consider' }), ctx, sort) };
  }
  function build(sort, ctx, named) {
    ctx = ctx || {}; const all = colours(sort, ctx), same = (p, kit) => p.kit ? p.kit === kit : SK.fits(p, SK.KBY[kit]), own = yours(ctx).filter(p => slotOf(p) === sort.slot || (sort.id === 'sweater' && p.kit === 'cardigan')), wish = (ctx.pieces || []).filter(p => p.status === 'consider' && p.kit), has = (kit, c) => own.some(p => same(p, kit) && S.dE(S.hexLab(p.colours[0].hex), S.hexLab(c.hex)) < 12) || wish.some(p => p.kit === kit && S.dE(S.hexLab(p.colours[0].hex), S.hexLab(c.hex)) < 12), ownsKind = kit => own.some(p => same(p, kit));
    if (!all.length) return { ok: false, sort, cards: [], left: 0 };
    /* two rows of colours. L: the colours she likes (next to the face: the good ones first). N: colours she did not name; next to the face the best one that is not black, white or grey comes first, then the highest scores. Far from the face the plain order of FAR stays. */
    const neutral = c => { const l = S.hexLab(c.hex); return Math.hypot(l[1], l[2]) < 9; }, good = c => (c.v === 'yes' ? 1 : 0), byScore = (a, b) => good(b) - good(a) || b.s - a.s;
    let L = sort.near ? all.filter(c => c.liked).sort(byScore) : [], N = all.filter(c => L.indexOf(c) < 0); if (sort.near) { N.sort(byScore); const ch = N.find(c => !neutral(c) && c.v === 'yes'); if (ch) N = [ch].concat(N.filter(c => c !== ch)); }
    if (!L.length) { L = N.slice(0, 3); N = N.slice(3).concat(L); }
    const kinds = sort.kinds.filter(k => SK.KBY[k[0]]), base = kinds.find(k => k[0] === named) || kinds.find(k => ownsKind(k[0])) || kinds.find(k => k[0] === sort.base) || kinds[0], others = kinds.filter(k => k !== base), li = i => [L, i % L.length], ni = i => [N.length ? N : L, i % (N.length || L.length)];
    /* the plan of the cards: a known shape in a liked colour; then one new thing at a time: a shape, a colour, a shape … */
    const plan = [[base, li(0)], [others[0], li(1)], [base, ni(0)], [others[1], ni(1)], [others[2], li(2)], [others[3], li(0)], [base, ni(2)], [others[4], ni(3)], [others[5], ni(4)], [others[6], li(1)]].filter(x => x[0]);
    /* a sort with few shapes (scarves, hats, bags): the same shapes again in more colours, until there are eight cards */
    for (let j = 0; plan.length < 8 && others.length && j < 6; j++) plan.push([j % 3 === 2 ? base : others[j % others.length], ni(3 + j)]);
    const cards = [], seen = { v: {}, c: {}, n: 0, owns: ownsKind }, used = {}; let left = 0;
    plan.forEach(([k, at]) => { if (cards.length >= 8) return; let c = null;
      /* the colours that this cloth allows, or else the row of the plan, then every other colour */
      const row = KITCOL[k[0]] ? colours(sort, ctx, KITCOL[k[0]]) : at[0].slice(at[1]).concat(at[0].slice(0, at[1]), all.filter(x => at[0].indexOf(x) < 0));
      for (const x of row) { if (has(k[0], x)) { left++; continue; } if (used[k[0] + x.n]) continue; c = x; break; } if (!c) return;
      const card = cardFor(sort, ctx, k, c, seen, base, ''); if (card) { used[k[0] + c.n] = 1; cards.push(card); } });
    return { ok: cards.length > 0, sort, cards, left, example: !yours(ctx).length };
  }

  /* ================= 5. a round: Yes, No, what was wrong ================= */
  const ROUND = 5;
  function start(deck, learned) { return { deck, i: -1, seen: 0, round: ROUND, kept: [], no: [], off: Object.assign({}, learned || {}), streak: 0, asked: false, last: null, done: false }; }
  const cardOk = (st, c) => !c.values.some(v => st.off[v]);
  function next(st) { for (let i = st.i + 1; i < st.deck.cards.length; i++) if (cardOk(st, st.deck.cards[i])) { if (st.seen >= st.round) break; st.i = i; st.seen++; return st.deck.cards[i]; } st.done = true; return null; }
  const card = st => st.i >= 0 && !st.done ? st.deck.cards[st.i] : null;
  /* how: 'yes' | 'no'. Returns { card } (the next one), { ask, options } (what was wrong?), { stop: 'three' } or { end: true }; and say: what the page learned, with undo: the state before */
  function react(st, how) {
    const c = card(st); if (!c) return { end: true }; const before = snap(st);
    if (how === 'yes') { st.kept.push(c); st.streak = 0; st.last = { undo: before, say: 'Kept: ' + low1(c.name) + '.' }; return step(st); }
    st.no.push(c); st.streak++;
    if (st.streak >= 3) { st.done = true; st.last = { undo: before, say: 'You said No 3 times. These choices are wrong for you.' }; return { stop: 'three', say: st.last.say }; }
    /* r154: what is new on this card, without the things of a card that the person said Yes to in this round */
    const nw = c.news.filter(v => !st.kept.some(k => (k.values || []).indexOf(v.key) >= 0));
    if (nw.length === 1) return learn(st, nw[0], before);
    if (nw.length > 1 && !st.asked) { st.asked = true; st.pending = before; return { ask: true, options: nw.slice(0, 3) }; }
    st.last = { undo: before, say: '' }; return step(st);
  }
  /* the answer to "What was wrong?": one of the options, or null for "Nothing, next one" */
  function answer(st, v) { const before = st.pending || snap(st); st.pending = null; if (v) return learn(st, v, before); st.last = { undo: before, say: '' }; return step(st); }
  function learn(st, v, before) { st.off[v.key] = v.many; st.last = { undo: before, say: 'No ' + v.many + ' from now on.', value: v }; return step(st); }
  /* "Only that one": the No stays, the rule goes */
  function onlyThat(st) { if (st.last && st.last.value) { delete st.off[st.last.value.key]; st.last = { undo: st.last.undo, say: '' }; } return { card: card(st) }; }
  function step(st) { const c = next(st); return c ? { card: c, say: st.last && st.last.say } : { end: true, say: st.last && st.last.say }; }
  function more(st, n) { st.done = false; st.round = st.seen + (n || 3); st.streak = 0; return step(st); }
  const snap = st => ({ i: st.i, seen: st.seen, round: st.round, kept: st.kept.slice(), no: st.no.slice(), off: Object.assign({}, st.off), streak: st.streak, asked: st.asked, done: st.done });
  function undo(st) { /* r142: while "What was wrong?" is asked, Undo takes back the No that led to the question */ const u = st.pending || (st.last && st.last.undo); if (!u) return { card: card(st) }; if (u.cards) { st.deck = Object.assign({}, st.deck, { cards: u.cards }); } Object.assign(st, u, { last: null, pending: null }); delete st.cards; return { card: card(st) }; }
  const rest = st => st.deck.cards.slice(st.i + 1).filter(c => cardOk(st, c)).length;
  /* what the page learned, in plain lines */
  function learned(st) {
    const out = [], k = st.kept.length, cols = st.kept.map(c => c.colour).filter((x, i, a) => a.indexOf(x) === i), offs = Object.keys(st.off).map(x => st.off[x]);
    out.push(k ? 'You kept ' + k + ' of ' + (st.kept.length + st.no.length) + '.' : 'You kept none.');
    if (cols.length) out.push('Colours you kept: ' + joinList(cols) + '.'); if (offs.length) out.push('You said No to ' + joinList(offs) + '.');
    return out;
  }

  /* ================= 6. the message for a Claude chat that can search shops ================= */
  /* The page cannot open the web. A Claude chat can. The person reads this whole message before it leaves the page.
     kept: the cards that were kept, at most 5, one letter each. o: { title, id (of the artifact), uid, m: { height, chest, waist, hips, shoulders } in cm, max (the highest price) or null, cur, offs: ["high necks"], own: [names], today } */
  const LETTERS = 'ABCDE', LIMIT = 1900;
  function message(sort, kept, o) {
    o = o || {}; const m = o.m, cur = o.cur || 'USD', kinds = (kept || []).slice(0, 5), sized = sort.slot !== 'bag' && sort.slot !== 'scarf' && sort.slot !== 'hat';
    const head = 'Please find real ' + sort.many + ' for me in shops, for my artifact "' + (o.title || 'Wearabouts') + '"' + (o.id ? ' (id ' + o.id + ')' : '') + '.' + (sized ? (SK.man ? ' Look in the men’s range.' : ' Look in the women’s range.') : '');
    const me = !sized ? '' : sort.slot === 'shoes' ? 'Ask me my shoe size before you search.' : m ? 'Me: ' + m.height + ' cm tall. Chest ' + m.chest + ' cm, waist ' + m.waist + ', hips ' + m.hips + ', shoulders ' + m.shoulders + '. Sizes differ by shop: read the size chart of each shop and choose by my ' + (sort.slot === 'bottom' ? 'waist and hips' : 'chest') + '.' : 'Ask me my size before you search.';
    const budget = o.max ? 'Budget: at most ' + o.max + ' ' + cur + ' each.' : 'Budget: not decided. Show one cheaper and one better product for each letter.';
    const never = o.offs && o.offs.length ? 'Never: ' + o.offs.slice(0, 8).join(', ') + '.' : '', own = o.own && o.own.length ? 'I own: ' + o.own.slice(0, 4).map(low1).join(', ') + '. Do not send things like those.' : '';
    const rules = 'At most 3 for each letter. Open every product page; send none that you could not open. Send only products that are in stock' + (sized ? ' in my size' : '') + '. Use the https link of the shop, with no paid or tracking parts. If you find nothing for a letter, say so in "note". Do not comment on my body.';
    const back = 'Then send ONE JSON object. ' + (o.uid ? 'If you have a tool that writes to an artifact database, find that artifact among my artifacts by its title and write the object as one document to data/users/' + o.uid + '/styler-inbox of it. If not, reply' : 'Reply') + ' with it in one code block and I will paste it into the page.';
    const form = '{"styler":1,"products":[{"type":"A","name":"","shop":"","url":"https://","price":0,"currency":"' + cur + '","seen":"' + (o.today || 'YYYY-MM-DD') + '","opened":true,"size":"","size_note":"","colour":"#rrggbb","colour2":"","cloth":"","returns":"","differs":"","paid":false}],"note":""}';
    const notes = (sized ? 'size: the size to try first. size_note: one sentence from the size chart of the shop.' : 'size: "one size", or the size that the shop names. size_note: the measurements that the shop gives, or "".') + ' colour: the main colour in the product photo, or "" if you saw no photo. colour2: a stripe colour, or "". cloth: fibres with percent. returns: free, paid or none. differs: how the product differs from my letter, or "". paid: true if the shop paid to be in your results.';
    const make = (n, withNotes, withOwn) => [head, [me, budget, never, withOwn ? own : ''].filter(Boolean).join('\n'), kinds.slice(0, n).map((c, i) => LETTERS[i] + '. ' + c.name + ', colour ' + c.hex + '.').join('\n') + (n < kinds.length ? '\nThis message can hold ' + n + (n === 1 ? ' kind' : ' kinds') + '. I send the other kinds in a second message.' : ''), rules, back, form, withNotes ? notes : ''].filter(Boolean).join('\n\n');
    let n = kinds.length, text = make(n, true, true); if (text.length > LIMIT) text = make(n, false, true); if (text.length > LIMIT) text = make(n, false, false); while (text.length > LIMIT && n > 1) text = make(--n, false, false);
    return { text, n, kinds: kinds.slice(0, n), link: 'https://claude.ai/new?q=' + encodeURIComponent(text.slice(0, LIMIT)), fits: text.length <= LIMIT };
  }

  /* ================= 7. what the chat sends back. It is text from outside the page: every field is checked before it is shown ================= */
  const TRACK = /^(utm_.*|ref|aff|affiliate|tag|clickid|gclid|fbclid|irclickid|cjevent|awc)$/i, txt = (x, n) => String(x == null ? '' : x).replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n);
  /* a link to a product page of a shop: https, a host name and a path. Parts that pay or track are taken away. */
  function cleanUrl(u) {
    if (typeof u !== 'string' || u.length > 2100 || /[\s"'<>`@\\]/.test(u)) return null; const m = /^https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)(\/[^?#]*)?(\?[^#]*)?(#.*)?$/i.exec(u); if (!m) return null;
    const host = m[1].toLowerCase(), path = m[2] || '/', q = (m[3] || '').slice(1).split('&').filter(x => x && !TRACK.test(x.split('=')[0])).join('&'), out = 'https://' + host + path + (q ? '?' + q : '');
    /* Google's product link (the website's search) is long */ return (u.length <= 700 && out.length <= 600 || host === 'www.google.com' && path === '/search' && /[?&]ibp=oshop(&|$)/.test(out) && out.length <= 2000) && path.length > 1 ? { url: out, host: host.replace(/^www\./, '') } : null;
  }
  const nextDay = d => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };
  const plain = hex => { const l = S.hexLab(hex); let best = COLS[0], bd = 1e9; COLS.forEach(c => { const d = S.dE(l, S.hexLab(c[2])); if (d < bd) { bd = d; best = c; } }); return best[0]; };
  const SIGN = { USD: '$', GBP: '£', EUR: '€', CAD: 'CA$', AUD: 'A$', JPY: '¥' }, money = (v, cur) => { const n = Math.round(v * 100) / 100, t = n % 1 ? n.toFixed(2) : String(n); return SIGN[cur] ? SIGN[cur] + t : t + ' ' + cur; };
  const WHY = { form: 'that the page could not read', kind: 'with a letter that the message did not have', link: 'where the link is not a product page of a shop', opened: 'where Claude did not open the product page', price: 'with no price', name: 'with no name', twice: 'sent two times', many: 'more than 3 for one kind' };
  /* d: the object from the inbox or from a paste. kept: the cards of the message, in the order of their letters. o: { today, cur, max }
     Returns { ok, products, left: [{ why, n }], leftSay, note, total }. The verdict near the face, the count with the closet and "you own one like it" are worked out here, by the page. */
  function readProducts(d, sort, kept, ctx, o) {
    o = o || {}; ctx = ctx || {}; if (!d || typeof d !== 'object' || +d.styler !== 1 || !Array.isArray(d.products)) return { ok: false };
    const today = o.today || '', out = [], why = {}, seenUrl = {}, per = {}, drop = w => { why[w] = (why[w] || 0) + 1; }, hexOk = h => typeof h === 'string' && /^#[0-9a-f]{6}$/i.test(h), own = yours(ctx).filter(p => slotOf(p) === sort.slot);
    d.products.slice(0, 40).forEach(x => {
      if (!x || typeof x !== 'object') return drop('form');
      const i = LETTERS.indexOf(String(x.type || '').trim().toUpperCase().charAt(0)), card = i >= 0 && String(x.type || '').trim() ? kept[i] : null; if (!card) return drop('kind');
      const u = cleanUrl(x.url); if (!u || u.host === 'google.com') return drop('link'); if (x.opened !== true) return drop('opened');
      const price = +(x.price != null ? x.price : x.usd); if (!(price >= 1 && price <= 50000)) return drop('price'); const name = txt(x.name, 80); if (!name) return drop('name');
      if (seenUrl[u.url]) return drop('twice'); if ((per[i] || 0) >= 3 || out.length >= 12) return drop('many'); seenUrl[u.url] = 1; per[i] = (per[i] || 0) + 1;
      const hex = hexOk(x.colour) ? x.colour.toLowerCase() : card.hex, cur = /^[A-Z]{3}$/.test(String(x.currency || '')) ? x.currency : x.usd != null ? 'USD' : o.cur || 'USD', seen = /^\d{4}-\d\d-\d\d$/.test(x.seen || '') && (!today || x.seen <= nextDay(today)) ? x.seen : today;
      const cn = S.dE(S.hexLab(hex), S.hexLab(card.hex)) < 12 ? card.colour : plain(hex), p = piece(card.kit, { n: cn, hex }), rd = sort.near && ctx.skin ? S.readCloth(ctx.skin, hex, ctx.tone) : null, pr = Math.round(price * 100) / 100;
      out.push({ id: card.kit + ':' + hex.slice(1) + ':' + out.length, type: LETTERS[i], at: i, kit: card.kit, kind: card.name, name, shop: txt(x.shop, 80) || u.host, url: u.url, host: u.host, price: pr, cur, cost: money(pr, cur), seen, size: txt(x.size, 12), sizeNote: txt(x.size_note, 170), cloth: txt(x.cloth, 60), returns: /^(free|paid|none)$/.test(x.returns) ? x.returns : '', differs: txt(x.differs, 140), paid: x.paid === true,
        colour: cn, hex, hexGiven: hexOk(x.colour), piece: p, v: rd ? rd.v : '', verdict: rd ? (rd.v === 'no' ? 'Not good near your face' : VERDICT[rd.v] || '') : '', count: count(p, ctx), items: wornWith(Object.assign({}, p, { status: 'consider' }), ctx, sort),
        over: o.max && cur === (o.cur || 'USD') && pr > o.max ? Math.round((pr - o.max) * 100) / 100 : 0, ownLike: (own.find(q => (q.kit ? q.kit === card.kit : SK.fits(q, SK.KBY[card.kit])) && S.dE(S.hexLab(q.colours[0].hex), S.hexLab(hex)) < 12) || {}).name || '' });
    });
    out.sort((a, b) => a.at - b.at || a.price - b.price);
    const left = Object.keys(why).map(k => ({ k, why: WHY[k], n: why[k] }));
    return { ok: true, products: out, left, leftSay: left.length ? 'Left out: ' + joinList(left.map(l => l.n + ' ' + l.why)) + '.' : '', note: txt(d.note, 240), total: d.products.length };
  }
  /* a card that was kept, made again from its shape and colour: after the page was closed and opened */
  function cardOf(sort, kit, colour, hex, ctx) { const k = sort.kinds.find(x => x[0] === kit); if (!k || !SK.KBY[kit] || !/^#[0-9a-f]{6}$/i.test(hex || '')) return null; const c = { n: txt(colour, 24).toLowerCase() || plain(hex), hex: hex.toLowerCase() }, p = piece(kit, c);
    return { id: kit + ':' + c.hex.slice(1), kit, colour: c.n, hex: c.hex, name: cap1(c.n) + ' ' + low1(SK.KBY[kit].name.replace(/^Sweater with a high neck$/, 'high-neck sweater')), short: cap1(low1(SK.KBY[kit].name)), piece: p, news: [], values: [k[1].key, 'colour:' + c.n], word: k[1].word, say: '', verdict: '', count: count(p, ctx), items: wornWith(Object.assign({}, p, { status: 'consider' }), ctx, sort) }; }

  /* ================= 8. Claude chooses the kinds ================= */
  /* The page gives Claude the sentence, what it knows about the person, and the shapes and colours that it can draw. Claude chooses 8 and gives a reason for each.
     The page checks every kind: a shape of the list, a colour of the list (so never one that is not good near this face), nothing that the closet has, no pair two times. No photo and no measurement is sent. */
  const ownOf = (sort, ctx) => yours(ctx).filter(p => slotOf(p) === sort.slot || (sort.id === 'sweater' && p.kit === 'cardigan'));
  function askText(want, sort, ctx) {
    ctx = ctx || {}; const cols = colours(sort, ctx), shapes = sort.kinds.filter(k => SK.KBY[k[0]]), mine = ownOf(sort, ctx).filter(p => shapes.some(k => p.kit ? p.kit === k[0] : SK.fits(p, SK.KBY[k[0]]))), rest = yours(ctx).filter(p => mine.indexOf(p) < 0), t = ctx.taste || {}, offs = Object.keys(ctx.learn || {}).map(k => ctx.learn[k]), nm = p => low1(p.name) + ' (' + plain(p.colours[0].hex) + ')';
    const likes = (t.words || []).map(x => txt(x, 80)).filter(Boolean), note = txt(t.note, 160).replace(/[.\s]+$/, '');
    return ['A person asks a page about clothes: "' + txt(want, 160) + '"',
      'Choose 8 kinds of ' + sort.one + ' for this person. The page draws each kind on a figure, one at a time, and the person answers Yes or No.',
      ['What the page knows about the person:', ctx.skin ? '- Skin: ' + (S.skinWords ? (w => w.tone + ', ' + (S.LEAN && S.LEAN[w.lean] || w.lean))(S.skinWords(ctx.skin)) : 'known') + '.' : '- Skin colour: not known.', likes.length ? '- Likes: ' + likes.join('; ') + '.' : note ? '' : '- Taste: not known.', note ? '- A note about the style of the person: ' + note + '.' : '', offs.length ? '- Said No before to: ' + offs.join(', ') + '. Do not choose these.' : '',
        mine.length ? '- Owns of this sort: ' + mine.slice(0, 8).map(nm).join(', ') + '. Do not choose a shape and colour that the person owns.' : '- Owns nothing of this sort.', rest.length ? '- Other clothes: ' + rest.slice(0, 16).map(nm).join(', ') + '.' : ''].filter(Boolean).join('\n'),
      'Shapes that the page can draw (id = name):\n' + shapes.map(k => k[0] + ' = ' + low1(SK.KBY[k[0]].name) + (KITCOL[k[0]] ? ' (only in ' + KITCOL[k[0]].join(', ') + ')' : '')).join('\n') + (shapes.some(k => KITCOL[k[0]]) ? '\nA shape with "only in" takes one of the colours named there, and no other colour.' : ''),
      'Colours that the page can draw' + (sort.near && ctx.skin ? ', and how each one looks next to this face' : '') + ':\n' + cols.map(c => c.n + (c.v ? ' = ' + (c.v === 'yes' ? 'good' : 'ok') : '')).join(', '),
      ['Rules:', '- Kind 1 is the safest choice: a shape that the person owns or knows, in a colour that the person likes. When the page knows nothing about the person: the most common shape, in a colour that most people wear.', '- Each kind differs from every kind before it in its shape or in its colour. Write "shape" and "colour" exactly as in the lists.', '- Use at least ' + Math.min(4, shapes.length) + ' shapes and at least ' + Math.min(4, cols.length) + ' colours. Do not use one pair of shape and colour two times.', sort.near && ctx.skin ? '- Next to the face, choose "good" colours more often than "ok" colours.' : '', '- "why": the reason for this person, in at most 8 plain words. When nothing is known about the person, give one fact about the piece. No figure of speech. Never judge the body.'].filter(Boolean).join('\n'),
      'Reply with JSON only:\n{"say":"one plain sentence of at most 16 words: what you looked at","kinds":[{"shape":"id","colour":"name","why":""}]}'].join('\n\n');
  }
  function readKinds(raw, sort, ctx) {
    ctx = ctx || {}; let d = raw; if (typeof d === 'string') { const i = d.indexOf('{'), j = d.lastIndexOf('}'); try { d = JSON.parse(d.slice(i, j + 1)); } catch (e) { d = null; } } if (!d || typeof d !== 'object' || !Array.isArray(d.kinds)) return { ok: false };
    const all = colours(sort, ctx), mine = ownOf(sort, ctx), same = (p, kit) => p.kit ? p.kit === kit : SK.fits(p, SK.KBY[kit]), owns = kit => mine.some(p => same(p, kit)), has = (kit, c) => mine.some(p => same(p, kit) && S.dE(S.hexLab(p.colours[0].hex), S.hexLab(c.hex)) < 12), off = ctx.learn || {};
    const cards = [], seen = { v: {}, c: {}, n: 0, owns }, used = {}; let base = null, left = 0;
    d.kinds.slice(0, 16).forEach(x => { if (cards.length >= 8 || !x || typeof x !== 'object') return; const lw = v => String(v || '').toLowerCase().replace(/[^a-z0-9]/g, ''), sh = lw(x.shape || x.kind), k = sort.kinds.find(q => SK.KBY[q[0]] && sh && (q[0] === sh || lw(q[1].word) === sh || lw(SK.KBY[q[0]].name) === sh || lw(SK.KBY[q[0]].name).indexOf(sh) === 0 && sh.length > 4)), cn = String(x.colour || x.color || '').trim().toLowerCase().replace(/[-_]/g, ' ').replace(/\s+/g, ' '), row = k && KITCOL[k[0]] ? colours(sort, ctx, KITCOL[k[0]]) : all, c = row.find(q => q.n === cn) || row.find(q => q.n === CALIAS[cn]);
      if (!k || !c || used[k[0] + c.n] || has(k[0], c) || off[k[1].key] || off['colour:' + c.n]) { left++; return; } if (!base) base = k;
      const why = txt(x.why, 70).replace(/[.\s]+$/, ''), card = cardFor(sort, ctx, k, c, seen, base, why && why.split(' ').length <= 12 ? cap1(why) : ''); if (card) { used[k[0] + c.n] = 1; cards.push(card); } });
    return { ok: cards.length >= 3, sort, cards, left, say: txt(d.say, 140), example: !yours(ctx).length };
  }
  /* what went to Claude, in words, for the line under the answer */
  function sentWords(ctx) { ctx = ctx || {}; const t = ctx.taste || {}; return ['this sentence'].concat(ctx.skin ? ['your skin colour in words', 'which colours are good near your face'] : [], (t.words && t.words.length) || t.note ? ['your taste words'] : [], Object.keys(ctx.learn || {}).length ? ['what you said No to'] : [], yours(ctx).length ? ['your list of clothes'] : []); }
  /* Returns a deck: { ok, cards, by: 'claude' | 'page', code (why Claude's deck is not there), say, sent }. hooks: { signal, tier, first(deck of the page) } */
  async function ask(sample, want, sort, ctx, hooks) {
    hooks = hooks || {}; const mine = build(sort, ctx, kindIn(want, sort)); mine.by = 'page'; mine.sent = []; if (typeof hooks.first === 'function') { try { hooks.first(mine); } catch (e) {} }
    if (typeof sample !== 'function') return mine; if (typeof navigator !== 'undefined' && navigator.onLine === false) { mine.code = 'offline'; return mine; }
    const text = askText(want, sort, ctx), opts = { modelTier: hooks.tier || 'default' }; if (hooks.signal) opts.signal = hooks.signal; let raw = null, err = null;
    const call = async () => { raw = null; err = null; try { if (typeof sample.json === 'function') raw = await sample.json(text, opts); else { const r = await sample(text, opts); raw = r && r.text; } } catch (e) { err = e || {}; if (err.code === 'invalid_json' && err.text) raw = err.text; } };
    await call(); let got = raw != null ? readKinds(raw, sort, ctx) : null;
    /* an answer that the page cannot use: one more try, and not the stored copy of the first answer */
    if (raw != null && !got.ok && !(hooks.signal && hooks.signal.aborted)) { opts.cache = false; await call(); got = raw != null ? readKinds(raw, sort, ctx) : null; }
    if (got && got.ok) { got.by = 'claude'; got.sent = sentWords(ctx); return got; }
    const c = raw == null ? (err && err.code) || 'failed' : 'unreadable'; mine.code = c; if (!/^(not_granted|sampling_disabled|not_declared|capability_disabled|capability_removed)$/.test(c)) { mine.sent = sentWords(ctx); mine.sentMaybe = raw == null; } return mine;
  }

  /* ================= 9. a change of the card on the figure, with no request ================= */
  const kname = kit => low1(SK.KBY[kit].name.replace(/^Sweater with a high neck$/, 'high-neck sweater')), art = n => /s$/.test(n) && !/dress$/.test(n) ? n : (/^[aeiou]/i.test(n) ? 'an ' : 'a ') + n;
  const rowFor = (sort, ctx, kit) => KITCOL[kit] ? colours(sort, ctx, KITCOL[kit]) : colours(sort, ctx);
  /* a card of this shape in this colour. null: the page cannot draw it, or the closet has it */
  function made(sort, ctx, kit, c) {
    const k = sort.kinds.find(x => x[0] === kit && SK.KBY[x[0]]); if (!k || !c) return null;
    if (ownOf(sort, ctx).some(p => (p.kit ? p.kit === kit : SK.fits(p, SK.KBY[kit])) && S.dE(S.hexLab(p.colours[0].hex), S.hexLab(c.hex)) < 12)) return null;
    const card = cardFor(sort, ctx, k, c, { v: {}, c: {}, n: 0, owns: () => true }, k, ''); if (card) card.news = []; return card;
  }
  /* two kinds close to the card: this shape in another colour, and this colour in another shape. For a press on the label of the new piece. */
  function close(c, sort, ctx, st) {
    ctx = ctx || {}; const off = Object.assign({}, ctx.learn, st && st.off), shown = {}; if (st) st.deck.cards.slice(0, st.i + 1).forEach(x => { shown[x.kit + ':' + x.colour] = 1; }); shown[c.kit + ':' + c.colour] = 1;
    const best = (a, b) => (b.v === 'yes') - (a.v === 'yes') || (b.liked ? 1 : 0) - (a.liked ? 1 : 0) || b.s - a.s, out = [];
    const c1 = rowFor(sort, ctx, c.kit).filter(x => x.n !== c.colour && !off['colour:' + x.n] && !shown[c.kit + ':' + x.n]).sort(best).map(x => made(sort, ctx, c.kit, x)).find(Boolean); if (c1) out.push({ label: 'In ' + c1.colour, card: c1 });
    const c2 = sort.kinds.filter(k => SK.KBY[k[0]] && k[0] !== c.kit && !off[k[1].key] && !shown[k[0] + ':' + c.colour]).map(k => made(sort, ctx, k[0], rowFor(sort, ctx, k[0]).find(x => x.n === c.colour))).find(Boolean); if (c2) out.push({ label: cap1(kname(c2.kit)), card: c2 });
    return out;
  }
  /* typed words that change the card: a colour ("in grey"), "darker", "lighter", a shape ("v-neck", "longer"), or what must go ("no stripes").
     Returns { card, say } (the new drawing), { off: value, say } (a rule: this is not shown again), { say } (the page cannot, and says why), or null (the page does not know these words). */
  const ALIAS = [[/\bgray\b/g, 'grey'], [/\b(cream|ecru|off[- ]?white)\b/g, 'ivory'], [/\bbeige\b/g, 'stone'], [/\b(maroon|wine)\b/g, 'burgundy'], [/\bkhaki\b/g, 'olive'], [/\b(short|long|dark|light|narrow)er\b/g, '$1'], [/\bwider\b/g, 'wide'], [/\bstriped\b/g, 'stripes'], [/\bchecked\b/g, 'checks'], [/\b(polo|roll|turtle)[- ]?neck\b/g, 'high neck'], [/\bcrew[- ]?neck\b/g, 'round neck'], [/\bv neck\b/g, 'v-neck'], [/\bsleeveless\b/g, 'no sleeves']];
  const hasWord = (t, w) => new RegExp('(^|[^a-z])' + w.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') + '([^a-z]|$)').test(t);
  function typed(text, c, sort, ctx, st) {
    ctx = ctx || {}; let t = ' ' + String(text || '').toLowerCase().replace(/[“”"’']/g, '').replace(/\s+/g, ' ').trim() + ' '; if (t.length < 4 || t.length > 80 || !c) return null; ALIAS.concat(sort.alias || []).forEach(a => { t = t.replace(a[0], a[1]); });
    const kinds = sort.kinds.filter(k => SK.KBY[k[0]]), words = k => [k[1].word.toLowerCase(), k[1].many.toLowerCase(), kname(k[0]).toLowerCase()].filter(x => x !== sort.one), kHit = kinds.filter(k => words(k).some(w => hasWord(t, w))).sort((a, b) => b[1].word.length - a[1].word.length)[0] || null;
    const names = COLS.map(x => x[0]).sort((a, b) => b.length - a.length); let cn = names.find(n => hasWord(t, n)) || ''; if (!cn) { if (hasWord(t, 'brown')) cn = 'dark brown'; else if (hasWord(t, 'green')) cn = 'dark green'; else if (hasWord(t, 'blue')) cn = sort.slot === 'bottom' ? 'denim blue' : 'navy'; }
    const not = /\b(no|not|without|never|less)\b/.test(t), dk = hasWord(t, 'dark') && !cn, lt = hasWord(t, 'light') && !cn;
    /* "no stripes", "not a cardigan", "no grey": a rule */
    if (not && (kHit || cn)) { const v = kHit ? kHit[1] : V('colour:' + cn, cn.toUpperCase(), cn, 'The colour'); return { off: v, say: 'No ' + v.many + ' from now on.' }; }
    if (!kHit && !cn && !dk && !lt) return null;
    /* only words about this thing: its shape, its colour, and small words. "A black tie dinner" and "navy blazer, jeans" are not changes of a sweater. */
    let rest = t; const cut = w => { rest = rest.replace(new RegExp('(^|[^a-z])' + w.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&') + '(?=[^a-z]|$)', 'g'), '$1 '); };
    (kHit ? words(kHit) : []).sort((a, b) => b.length - a.length).forEach(cut); if (cn) cut(cn); ['dark', 'light', 'brown', 'green', 'blue'].forEach(cut); rest = rest.replace(new RegExp(sort.re.source, 'gi'), ' ');
    rest = rest.replace(/\b(in|a|an|the|with|without|please|make|it|its|more|much|bit|little|one|ones|this|that|something|colour|color|neck|necks|sleeves|no|not|never|less|try|show|me|can|you|i|want|would|like|prefer|but|and|too|so|is|as|of|to|for|have|any|some|do|does|maybe|how|about|what|same|shape)\b/g, ' ');
    if (/[a-z]/.test(rest)) return null;
    const kit = kHit ? kHit[0] : c.kit, row = rowFor(sort, ctx, kit); let col = null;
    if (cn) { col = row.find(x => x.n === cn); if (!col) { const any = COLS.find(x => x[0] === cn), rd = sort.near && ctx.skin && any ? S.readCloth(ctx.skin, any[2], ctx.tone) : null; return { say: rd && rd.v === 'no' && (!KITCOL[kit] || KITCOL[kit].indexOf(cn) >= 0) ? cap1(cn) + ' is not good near your face. The page does not show it.' : 'The page cannot draw ' + art(kname(kit)) + ' in ' + cn + '.' }; } }
    else if (dk || lt) { const l0 = S.hexLab(c.hex), far = x => { const l = S.hexLab(x.hex); return Math.hypot(l[1] - l0[1], l[2] - l0[2]) + Math.abs(l[0] - l0[0]) * 0.3; };
      col = row.filter(x => { const l = S.hexLab(x.hex)[0]; return x.n !== c.colour && (dk ? l < l0[0] - 6 : l > l0[0] + 6); }).sort((a, b) => far(a) - far(b))[0] || null; if (!col) return { say: 'The page has no ' + (dk ? 'darker' : 'lighter') + ' colour for this ' + sort.one + '.' }; }
    else col = row.find(x => x.n === c.colour) || row[0] || null;
    if (kit === c.kit && col && col.n === c.colour) return { say: 'The figure wears this now.' };
    const card = made(sort, ctx, kit, col); if (!card) return { say: col ? 'You own ' + art(col.n + ' ' + kname(kit)) + '.' : 'The page cannot draw this.' };
    const off = Object.assign({}, ctx.learn, st && st.off), hit = card.values.find(v => off[v]); if (hit) return { say: 'You said No to ' + off[hit] + '.' };
    return { card, say: (dk ? 'Darker: ' : lt ? 'Lighter: ' : 'Changed: ') + low1(card.name) + '.' };
  }
  /* a rule that was typed ("no stripes"). When the card on the figure breaks it, that card is a No and the next one comes. */
  function rule(st, v) { const c = card(st), before = snap(st); st.off[v.key] = v.many; st.last = { undo: before, say: 'No ' + v.many + ' from now on.', value: v }; if (c && !cardOk(st, c)) { st.no.push(c); return step(st); } return { card: c, say: st.last.say }; }
  /* the changed card takes the place of the card on the figure. It is not a Yes and not a No. Undo brings the first card back. */
  function swap(st, nc) { const c = card(st); if (!c || !nc) return { card: c }; const before = snap(st); before.cards = st.deck.cards; st.deck = Object.assign({}, st.deck, { cards: st.deck.cards.slice() }); st.deck.cards[st.i] = nc; st.last = { undo: before, say: '' }; return { card: nc }; }

  window.SD = { mark, markAll, close, typed, swap, rule, SORTS, readBuy, kindIn, colours, goes, count, outfits, message, cleanUrl, readProducts, cardOf, money, LETTERS, LIMIT, askText, readKinds, sentWords, ask, build, start, next, card, react, answer, onlyThat, more, undo, rest, learned, ROUND };
})();

