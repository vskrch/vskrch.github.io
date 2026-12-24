/* What is asked of the image AI, and what is refused. No page and no network: js/tryon.js and server/src/index.mjs both use this. globalThis.GFTry */
(function (root) {
  'use strict';
  const NOT = /\b(bikinis?|swim\w*|lingerie|bras?|bralettes?|thongs?|underwear|briefs|boxers?|panties|corsets?|bodysuits?|sheer|see[- ]through|transparent|nude|naked|topless|uniforms?|police|military|costumes?)\b/i;
  const LEN = { cropped: 'cropped', waist: 'waist length', hip: 'hip length', thigh: 'thigh length', knee: 'knee length', calf: 'calf length', ankle: 'ankle length', full: 'full length', floor: 'floor length', short: 'mid-thigh length' };
  const KINDS = ['top', 'skirt', 'trousers', 'dress', 'layer', 'shoes', 'bag', 'hat', 'scarf', 'belt', 'tights'];
  const CHECK = 'Look at this photo and reply with JSON only: {"people": number of real people in it, "adult": "yes" | "no" | "unsure", "clothed": true | false}. adult: "yes" only when the person is clearly 18 or older; use "unsure" when there is any doubt. clothed: true only when the person wears ordinary clothes and the photo is not sexual.';
  const bad = (m) => Object.assign(new Error(m), { code: 'refused' });
  /* only known fields, short and on one line; the ones with a picture first, because the text counts the pictures in this order */
  function clean(list) {
    const out = (Array.isArray(list) ? list : []).slice(0, 10).map((p) => ({ name: String((p && p.name) || '').replace(/[^\p{L}\p{N} '&-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60), kind: KINDS.includes(p && p.kind) ? p.kind : '', hem: String((p && p.hem) || ''), sleeve: ['short', 'elbow', 'long'].includes(p && p.sleeve) ? p.sleeve : '', hex: /^#[0-9a-f]{6}$/i.test((p && p.hex) || '') ? p.hex : '', pic: (p && p.pic) || '' })).filter((p) => p.name && p.kind);
    if (!out.length) throw bad('There are no clothes to show.');
    const no = out.find((p) => NOT.test(p.name)); if (no) throw bad('“' + no.name + '” cannot be tried on a photo. Choose everyday clothes.');
    let n = 0; out.forEach((p) => { if (p.pic && ++n > 6) p.pic = ''; }); return out.sort((a, b) => (b.pic ? 1 : 0) - (a.pic ? 1 : 0));
  }
  function prompt(items) {
    let n = 1; const lines = items.map((p) => '- ' + (p.pic ? 'Picture ' + ++n + ': ' : '') + p.name + ' (' + (p.kind === 'layer' ? 'jacket or coat' : p.kind) + (LEN[p.hem] && /top|skirt|trousers|dress|layer/.test(p.kind) ? ', ' + LEN[p.hem] : '') + (p.sleeve && /top|dress|layer/.test(p.kind) ? ', ' + p.sleeve + ' sleeves' : '') + (p.hex ? ', main colour ' + p.hex : '') + ')');
    return 'Edit picture 1, a photo of one adult who asked to see an outfit on themselves. Change only the clothes. Keep the same face, hair, skin, body shape, height, pose, hands, background, light and camera.\nThe new clothes:\n' + lines.join('\n') + '\nWhere a picture of a garment is given, copy that real garment: its colour, pattern, fabric, neckline and buttons. If a person wears it in that picture, take only the garment and nothing of that person. Show normal, opaque, everyday clothing that fits this body as it is. Do not make the person slimmer, younger or different. Leave out what is outside the frame. Add no text, logo or other person.';
  }
  function judge(r) {
    if (!r || Number(r.people) !== 1) throw bad('The photo must show one person.');
    if (r.adult !== 'yes') throw bad('This works only with a photo that clearly shows an adult.');
    if (r.clothed !== true) throw bad('Use a photo in ordinary clothes.');
  }
  const SIZE = { openai: { tall: '1024x1536', wide: '1536x1024', square: '1024x1024' }, gemini: { tall: '2:3', wide: '3:2', square: '1:1' } };
  /* photo and pics: base64 JPEG. The safety settings of both services are left as they are. */
  const openai = (model, text, photo, pics, shape) => ({ model, prompt: text, images: [photo].concat(pics).map((b) => ({ image_url: 'data:image/jpeg;base64,' + b })), size: SIZE.openai[shape] || SIZE.openai.tall, quality: 'medium', output_format: 'jpeg' });
  const gemini = (text, photo, pics, shape) => ({ contents: [{ role: 'user', parts: [photo].concat(pics).map((b) => ({ inlineData: { mimeType: 'image/jpeg', data: b } })).concat({ text }) }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'], imageConfig: { aspectRatio: SIZE.gemini[shape] || SIZE.gemini.tall } } });
  function answer(provider, r) {
    if (provider === 'openai') { const o = ((r && r.data) || [])[0]; if (o && o.b64_json) return { type: 'image/jpeg', data: o.b64_json }; }
    else { const c = ((r && r.candidates) || [])[0], x = (((c && c.content) || {}).parts || []).find((p) => p.inlineData && !p.thought); if (x) return { type: x.inlineData.mimeType, data: x.inlineData.data }; }
    throw bad('The AI made no picture. It may have refused this photo.');
  }
  root.GFTry = { NOT, CHECK, MODEL: { openai: 'gpt-image-2.6-sunburst', gemini: 'gemini-3.1-flash-image' }, clean, prompt, judge, openai, gemini, answer };
})(globalThis);
