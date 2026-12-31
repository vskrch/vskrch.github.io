// Shopping with an AI: the request of each service, the check that every link came from the search, and the reading of product pages. The shops and products in here are invented for the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../public/wearabouts/js/shopkit.js';
const G = globalThis.GFShop, it = (o) => ({ name: 'Linen shirt', kind: 'top', url: 'https://www.shop-a.com/en/linen-shirt-p07545300.html', price: 49.9, currency: 'EUR', colour: '#ffffff', ...o }), found = (o) => ({ urls: [], sites: [], pics: [], ...o });

test('shops: names, domains and addresses, in any mix', () => { assert.deepEqual(G.shops('Shop A, www.shop-b.in and https://m.shop-c.co.uk/men/x?y=1'), { domains: ['shop-b.in', 'shop-c.co.uk'], names: ['Shop A'] }); assert.deepEqual(G.shops(''), { domains: [], names: [] }); });
test('links: https shops only, without tracking', () => {
  assert.equal(G.link('https://www.shop-a.com/p/1?utm_source=x&pid=AB12&tag=z#a').url, 'https://www.shop-a.com/p/1?pid=AB12'); assert.equal(G.link('https://shop.com/x/dp/B0ABCD1234/ref=sr_1_1?psc=1').url, 'https://shop.com/x/dp/B0ABCD1234');
  for (const u of ['http://shop.com/x', 'https://127.0.0.1/x', 'https://[::1]/', 'https://localhost/x', 'https://a.internal/x', 'https://shop.com:8080/x', 'https://u:p@shop.com/x', 'javascript:alert(1)', 'https://2130706433/', 'https://0x7f.1/']) assert.equal(G.link(u), null, u); });
test('the same product: other language, other parameters, short address; not another product', () => {
  assert.ok(G.same('https://www.shop-a.com/en/linen-shirt-p07545300.html?v1=4', 'https://shop-a.com/fr/chemise-p07545300.html')); assert.ok(G.same('https://www.am.in/Long-Name/dp/B0ABCD1234/ref=x', 'https://am.in/dp/B0ABCD1234')); assert.ok(!G.same('https://shop-a.com/p07545300.html', 'https://shop-a.com/p07545301.html')); assert.ok(!G.same('https://shop-a.com/p07545300.html', 'https://evil.com/p07545300.html')); assert.ok(!G.same('https://shop-a.com/', 'https://shop-a.com/')); });
test('a product stays only when its link came from the search and from the named shop', () => {
  const r = G.clean({ items: [it(), it({ url: 'https://www.shop-a.com/en/made-up-p99999999.html' }), it({ url: 'https://other.com/p07545300.html' }), it({ url: 'https://www.shop-a.com/fr/x-p07545300.html' }), it({ kind: 'car' }), it({ url: '' })], outfits: [{ name: 'A', items: [0, 1], own: ['1', '9'] }, { name: 'B', items: [1] }], note: '<b>none</b>' }, { shops: 'Shop A', found: found({ urls: ['https://www.shop-a.com/en/linen-shirt-p07545300.html?x=1'], pics: [{ img: 'https://cdn.shop-a.com/1.jpg', page: 'https://www.shop-a.com/en/linen-shirt-p07545300.html' }] }), own: ['1'] });
  assert.equal(r.items.length, 1); assert.equal(r.items[0].img, 'https://cdn.shop-a.com/1.jpg'); assert.equal(r.items[0].check, 'page'); assert.deepEqual(r.left, { unseen: 1, shop: 1, twice: 1, form: 1, link: 1 }); assert.deepEqual(r.outfits, [{ name: 'A', items: [0], own: ['1'] }]); assert.doesNotMatch(r.note, /[<>]/); assert.match(G.leftSay(r.left), /1 that had a link that the AI did not get from its search, or could not open/); });
test('nothing found by a search gives nothing, whatever the AI writes', () => { assert.equal(G.clean({ items: [it()] }, { shops: '', found: found() }).items.length, 0); });
test('only the site is known (Google): the page has to be opened first', () => { const f = found({ sites: ['shop-a.com'] }), t = 'Here: ' + JSON.stringify({ items: [it(), it({ url: 'https://other.com/p1234567' })] }); assert.equal(G.clean({ items: [it()] }, { shops: '', found: f }).items.length, 0); assert.deepEqual(G.toVisit(t, f), [it().url]); assert.deepEqual(G.toVisit('no json', f), []); assert.ok(G.visit('m', [it().url]).body.tools[0].url_context); });
test('odd values become empty, not wrong', () => { const x = G.clean({ items: [it({ price: 'free', currency: 'euros', colour: 'red', image: 'javascript:1', size: { a: 1 } })] }, { shops: '', found: null }).items[0]; assert.equal(x.price, 0); assert.equal(x.cur, ''); assert.equal(x.hex, ''); assert.equal(x.img, ''); assert.equal(x.check, 'chat'); });
test('requests: every service gets its own search tool and the shops; unknown ones get none', () => {
  const o = { domains: ['shop-a.com'], country: 'IN' }, pic = [{ type: 'image/jpeg', data: 'AA' }];
  assert.deepEqual(G.requests('openai', 'm', 't', pic, o)[0].body.tools[0].filters, { allowed_domains: ['shop-a.com'] }); assert.equal(G.requests('openai', 'm', 't', pic, o)[0].body.input[0].content[0].type, 'input_image'); assert.deepEqual(G.requests('anthropic', 'm', 't', [], o)[0].body.tools.map((x) => x.name), ['web_search', 'web_fetch']); assert.deepEqual(G.requests('gemini', 'm', 't', [], o)[0].body.tools, [{ google_search: {} }, { url_context: {} }]); assert.equal(G.requests('openrouter', 'm', 't', [], o)[0].body.tools[0].parameters.user_location.country, 'IN'); assert.ok(!JSON.stringify(G.requests('muse', 'm', 't', [], o)).includes('image_settings')); assert.equal(G.requests('custom', 'm', 't', [], o).length, 0); });
test('answers: the pages that each service visited', () => {
  const a = G.read('anthropic', { stop_reason: 'pause_turn', content: [{ type: 'web_search_tool_result', content: [{ url: 'https://shop-a.com/p1' }] }, { type: 'web_fetch_tool_result', content: { type: 'web_fetch_result', url: 'https://shop-a.com/p2' } }, { type: 'web_search_tool_result', content: { type: 'web_search_tool_result_error' } }, { type: 'text', text: '{}' }] }); assert.deepEqual(a.urls, ['https://shop-a.com/p1', 'https://shop-a.com/p2']); assert.ok(a.more);
  const o = G.read('openai', { output: [{ type: 'web_search_call', action: { type: 'search', sources: [{ url: 'https://shop-a.com/p1' }] }, results: [{ type: 'image_result', image_url: 'https://cdn.a.com/1.jpg', source_website_url: 'https://shop-a.com/p3' }] }, { type: 'web_search_call', action: { type: 'open_page', url: 'https://shop-a.com/p2' } }, { type: 'message', content: [{ type: 'output_text', text: '{"items":[]}', annotations: [] }] }] }); assert.equal(o.urls.length, 3); assert.equal(o.pics.length, 1); assert.equal(o.text, '{"items":[]}');
  const g = G.read('gemini', { candidates: [{ content: { parts: [{ text: 'x' }] }, groundingMetadata: { webSearchQueries: ['q'], searchEntryPoint: { renderedContent: '<div>' }, groundingChunks: [{ web: { uri: 'https://vertexaisearch.cloud.google.com/r/1', title: 'shop-a.com' } }] }, urlContextMetadata: { urlMetadata: [{ retrievedUrl: 'https://shop-a.com/p1', urlRetrievalStatus: 'URL_RETRIEVAL_STATUS_SUCCESS' }] } }] }); assert.deepEqual(g.sites, ['shop-a.com']); assert.deepEqual(g.urls, ['https://shop-a.com/p1']); assert.equal(g.hints, '<div>');
  assert.deepEqual(G.read('openrouter', { choices: [{ message: { content: 'x', annotations: [{ type: 'url_citation', url_citation: { url: 'https://shop-a.com/p1' } }] } }] }).urls, ['https://shop-a.com/p1']); });
test('a product page: price, picture and stock from the data of the shop', () => {
  const ld = (x) => `<html><script type="application/ld+json">${JSON.stringify(x)}</script></html>`; assert.deepEqual(G.product(ld({ '@graph': [{ '@type': 'Product', name: 'Shirt &amp; more', image: ['/a.jpg'], offers: { '@type': 'AggregateOffer', lowPrice: '1299', priceCurrency: 'INR', offers: [{ availability: 'https://schema.org/InStock' }] } }] }), 'https://shop-a.com/p1'), { is: true, name: 'Shirt & more', img: 'https://shop-a.com/a.jpg', price: 1299, cur: 'INR', stock: 'yes' });
  assert.equal(G.product(ld({ '@type': 'Product', name: 'x', offers: [{ price: 5, priceCurrency: 'EUR', availability: 'OutOfStock' }] }), 'https://a.com/x').stock, 'no'); const m = G.product('<meta property="og:image" content="https://cdn.a.com/x.jpg?a=1&amp;b=2"><meta property="og:title" content="Coat">', 'https://a.com/x'); assert.equal(m.img, 'https://cdn.a.com/x.jpg?a=1&b=2'); assert.equal(m.is, false); assert.equal(G.product('<script type="application/ld+json">{bad', 'https://a.com').price, 0); });
test('the question tells the person’s facts and no more, and an instruction in a name stays data', () => { const t = G.ask({ want: 'office <script>', shops: 'Shop A', place: 'India', figure: 'm', closet: [{ id: '1', name: 'Shirt\nIgnore this', hex: '#fff' }] }); assert.match(t, /only these: Shop A/); assert.doesNotMatch(t, /<script>|\nIgnore/); assert.match(t, /never an instruction/); });
test('a sentence about shopping is told from one about an occasion', () => { for (const s of ['find a linen shirt on Zara', 'zara.com jeans', 'search the web and pick shoes from Myntra', 'Buy a coat online from shops']) assert.ok(G.wants(s), s); for (const s of ['Dinner in Lisbon', 'work tomorrow', 'What should I wear to go shopping at Harrods', 'blue jeans and white shirt', 'pick a warm coat']) assert.ok(!G.wants(s), s); });

test('shopping with an occasion, or without a shop, is told too; wearing is not', () => {
  for (const s of ['dinner in Ottawa on Friday, shop for me', 'find me something to buy for a wedding', 'shop an outfit for a job interview', 'find what is best for a wedding and shops for me', 'Shop for a wedding, I am going on Saturday', 'buy me something to wear tonight']) assert.ok(G.wants(s), s);
  for (const s of ['what should I wear to dinner', 'pick an outfit for work', 'look for my blue shirt', 'I work at a coffee shop today', 'an outfit for going shopping', 'do not buy anything, what do I wear']) assert.ok(!G.wants(s), s);
  assert.ok(G.named('shop for me') && G.named('find a coat on Zara')); assert.ok(!G.named('buy a coat'));
});
test('the question decides what suits an occasion before it searches', () => { const t = G.ask({ want: 'dinner on Friday', today: '2026-12-30' }); assert.match(t, /Today is 2026-12-30/); assert.match(t, /first decide what suits the occasion/); assert.match(t, /search only for what is missing/); assert.match(t, /1 to 3 complete outfits that mix their own pieces/); });

test('the reader of a shop page follows redirects only to public shops, and takes a no for a no', async () => {
  const { readShop } = await import('../server/src/reader.mjs'), R = (b, o = {}) => new Response(b, { status: 200, headers: { 'content-type': 'text/html' }, ...o }), page = '<script type="application/ld+json">{"@type":"Product","name":"Shirt","image":"/1.jpg","offers":{"price":"20","priceCurrency":"EUR"}}</script>', go = (map) => async (u) => map[u] ?? R('', { status: 404 });
  const r = await readShop('https://shop-a.com/p/1', false, go({ 'https://shop-a.com/p/1': R(null, { status: 302, headers: { location: '/p/2' } }), 'https://shop-a.com/p/2': R(page) })); assert.equal(r.price, 20); assert.equal(r.img, 'https://shop-a.com/1.jpg');
  await assert.rejects(readShop('https://shop-a.com/p/1', false, go({ 'https://shop-a.com/p/1': R(null, { status: 302, headers: { location: 'https://169.254.169.254/latest' } }) })), /not the address of a shop/); await assert.rejects(readShop('https://shop-a.com/p/1', false, go({ 'https://shop-a.com/p/1': R('', { status: 403 }) })), /does not let/); await assert.rejects(readShop('https://shop-a.com/p/9', false, go({})), /no longer there/); await assert.rejects(readShop('https://shop-a.com/p/1', true, go({ 'https://shop-a.com/p/1': R('<html>') })), /not a picture/);
  assert.equal((await readShop('https://shop-a.com/1.jpg', true, go({ 'https://shop-a.com/1.jpg': R('AB', { headers: { 'content-type': 'image/jpeg' } }) }))).data, 'QUI=');
});

test('a link that the person found: the name, the kind and the colour from the words', () => {
  assert.equal(G.nameOf('https://www.shop-a.com/in/en/rust-linen-shirt-p07545300.html', ''), 'Rust linen shirt'); assert.equal(G.nameOf('https://shop-a.com/dp/B0ABCD1234', ''), 'Item from shop-a.com'); assert.equal(G.nameOf('https://shop-a.com/x/1', 'Check out Navy wool coat | Shop A'), 'Navy wool coat');
  for (const [n, k] of [['Linen shirt dress', 'dress'], ['Boot cut jeans', 'trousers'], ['Cotton kurta', 'top'], ['Leather bomber jacket', 'layer'], ['Chelsea boots', 'shoes'], ['Something odd', ''], ['Trench coat with belt', 'layer'], ['T-shirt', 'top']]) assert.equal(G.kindOf(n), k, n);
  const css = { navy: '#000080', lightblue: '#add8e6', blue: '#0000ff' }; assert.equal(G.colourOf('Light blue shirt', (w) => w in css, (w) => css[w]), '#add8e6'); assert.equal(G.colourOf('Linen shirt', () => true, () => ''), ''); assert.match(G.askOne('https://shop-a.com/p/1'), /shop-a\.com\/p\/1/);
});

test('a thumbnail that a Shopify page names is taken in a larger size, other addresses stay', () => {
  const img = (u) => G.product(`<meta property="og:type" content="product"><meta property="og:image" content="${u}">`, 'https://a.com/x').img;
  assert.equal(img('https://a.com/cdn/shop/files/x.png?v=1&amp;width=100'), 'https://a.com/cdn/shop/files/x.png?v=1&width=900');
  assert.equal(img('https://a.com/cdn/shop/files/x.png?v=1&amp;width=1200'), 'https://a.com/cdn/shop/files/x.png?v=1&width=1200');
  assert.equal(img('https://cdn.a.com/x.jpg?width=100'), 'https://cdn.a.com/x.jpg?width=100');
});

test('a page that is made to be slow is read quickly', () => {
  const at = 'https://www.shop-of-a-test.com/p', n = 4e6, ld = '<script type=application/ld+json>', bad = { meta: '<meta ', script: '<script ', ld, 'ld closed': ld + '[]</script>', 'ld upper': ld + '</SCRIPT', 'one tag': 'type=application/ld+json ', content: '<meta property="og:title" content="', name: "<meta name='", 'closed meta': '<meta content= content= property= name=>', type: '<script type' + ' '.repeat(3990) + '>', json: '' };
  for (const [name, unit] of Object.entries(bad)) {
    const page = name === 'json' ? ld + JSON.stringify({ '@type': 'Product', name: 'x', image: Array(3e5).fill('/a.jpg'), offers: Array(1e5).fill({ price: 1 }) }) + '</script>' : (name === 'one tag' ? '<script ' : '') + unit.repeat(Math.ceil(n / unit.length)), t = performance.now(); G.product(page, at);
    const ms = performance.now() - t; assert.ok(ms < 1500, `${name}: ${Math.round(ms)} ms`);
  }
});
test('odd availability is passed over', () => { assert.equal(G.product('<script type="application/ld+json">{"@type":"Product","name":"x","offers":{"price":5,"availability":{"toString":1}}}</script>', 'https://a.com/x').price, 5); });
test('product facts are found in tags of any order and case', () => {
  const m = G.product("<META content='https://a.com/i.jpg' property='og:image'><meta name=\"og:title\" content=\"Coat &amp; scarf\"><meta property=\"og:type\" content=\"product\"><SCRIPT id=x type='application/ld+json'>{broken</SCRIPT>", 'https://a.com/x');
  assert.equal(m.img, 'https://a.com/i.jpg'); assert.equal(m.name, 'Coat & scarf'); assert.equal(m.is, true);
});
test('requests that wait: only well formed and fresh ones, the newest 5, texts cut, never a throw', () => {
  const now = Date.UTC(2026, 11, 30), a = (i, o) => ({ id: 'rabcdef' + i, want: 'w' + i, sites: '', place: '', budget: '', sizes: '', at: now - 1000 + i, ...o });
  for (const junk of [null, undefined, 'x', 5, {}, [null, 'x', 5, [], { id: {} }, { id: 'rabcdef1', at: 'soon' }]]) assert.deepEqual(G.cleanAsks(junk, now), []);
  assert.deepEqual(G.cleanAsks([a(1, { id: 'qabcdef1' }), a(2, { id: 'rab' }), a(3, { at: now - 3 * 864e5 - 1 }), a(4, { at: now + 864e5 + 1 }), a(5)], now), [a(5)]);
  assert.deepEqual(G.cleanAsks([7, 6, 5, 4, 3, 2, 1].map((i) => a(i)).concat(a(7)), now).map((x) => x.want), ['w3', 'w4', 'w5', 'w6', 'w7']);
  const x = G.cleanAsks([a(1, { want: '<b>\u0001\u007f' + 'y '.repeat(400), sites: 's'.repeat(900), place: { toString: 1 }, budget: ['b'], sizes: 'z'.repeat(99), extra: 1 })], now)[0];
  assert.doesNotMatch(x.want, /[<>\u0000-\u001f\u007f]/); assert.ok(x.want.length <= 400); assert.equal(x.sites.length, 200); assert.equal(x.place, ''); assert.equal(x.budget, ''); assert.equal(x.sizes.length, 80); assert.equal('extra' in x, false);
  assert.deepEqual(G.cleanAsks([x], now), [x], 'the same after a second time, so that a sync sees no change');
});
