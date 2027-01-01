// Every request of the Wearabouts server, for both places where it runs: the Cloudflare Worker (index.mjs) and Node (node.mjs).
// env holds the settings, and the two stores: LEDGER (the people and the money) and CLOSET (the profile and the pictures of one person).
import { mcp } from './mcp.mjs';
import { readShop } from './reader.mjs';
import { access, apps, challenge, clock, consent, isOAuth, isOpen, oauth } from './oauth.mjs';
import { address, byIp, guestCode, guestId, HOURS, LASTS, letter, limits } from './signup.mjs';
import '../../public/wearabouts/js/tryprompt.js'; // the same rules as in the page: globalThis.GFTry

const MICRO = 1e6; // money is counted in whole millionths of a dollar
const MAX_OUT = 8192, MAX_TEXT = 60000, MAX_PICS = 6, MAX_BODY = 14e6, PIC_TOKENS = 3000;
class Fault extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const month = () => new Date().toISOString().slice(0, 7);
const usd = (s, name) => { const n = Number(s); if (s === '' || s == null || !Number.isFinite(n) || n < 0) throw new Fault(503, 'not_set_up', `The server is not set up yet: ${name} is missing.`); return n; };

// ---------- the AI services ----------

const HOST = { openai: 'https://api.openai.com/v1', anthropic: 'https://api.anthropic.com/v1', gemini: 'https://generativelanguage.googleapis.com/v1beta', muse: 'https://api.meta.ai/v1', nim: 'https://integrate.api.nvidia.com/v1' };
async function ask(env, provider, key, path, body) {
  if (!HOST[provider] || !key) throw new Fault(503, 'not_set_up', 'The server is not set up yet: the AI service or its key is missing.');
  const auth = provider === 'anthropic' ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : provider === 'gemini' ? { 'x-goog-api-key': key } : { authorization: `Bearer ${key}` };
  let r; try { r = await fetch((env.TEST_HOST || HOST[provider]) + path, // only the tests set TEST_HOST
    { method: 'POST', headers: { 'content-type': 'application/json', ...auth }, body: JSON.stringify(body), signal: env.UNTIL ?? AbortSignal.timeout(280000) }); } catch { throw Object.assign(new Fault(504, 'failed', 'The AI did not answer in time.'), { unsure: true }); }
  const d = await r.json().catch(() => null); if (r.ok && d) return d;
  const e = (Array.isArray(d) ? d[0] : d)?.error; console.error(provider, r.status, provider === 'nim' ? '' : e?.message ?? ''); // NVIDIA's message can repeat the question
  // the reason of a refused picture helps the person; a refused key concerns only the owner
  if (r.status === 400) throw Object.assign(new Fault(422, 'refused', String(e?.message ?? 'The AI refused this request.').slice(0, 300)), { from: 400 });
  throw Object.assign(r.status === 429 ? new Fault(503, 'rate_limited', 'The AI is busy. Try again in a minute.') : new Fault(502, 'failed', 'The AI service refused the request of this server.'), { from: r.status }); // from: find() tries its next model for some
}
async function complete(env, text, pics) {
  const p = env.AI_PROVIDER, m = env.AI_MODEL; let r, out, tin, tout;
  if (p === 'anthropic') {
    r = await ask(env, p, env.AI_KEY, '/messages', { model: m, max_tokens: MAX_OUT, messages: [{ role: 'user', content: [...pics.map((x) => ({ type: 'image', source: { type: 'base64', media_type: x.type, data: x.data } })), { type: 'text', text }] }] });
    out = (r.content ?? []).filter((x) => x.type === 'text').map((x) => x.text).join(''); tin = r.usage?.input_tokens; tout = r.usage?.output_tokens;
  } else if (p === 'gemini') {
    r = await ask(env, p, env.AI_KEY, `/models/${encodeURIComponent(m)}:generateContent`, { contents: [{ role: 'user', parts: [...pics.map((x) => ({ inlineData: { mimeType: x.type, data: x.data } })), { text }] }], generationConfig: { maxOutputTokens: MAX_OUT } });
    out = (r.candidates?.[0]?.content?.parts ?? []).filter((x) => x.text && !x.thought).map((x) => x.text).join(''); tin = r.usageMetadata?.promptTokenCount; tout = r.usageMetadata && (r.usageMetadata.candidatesTokenCount ?? 0) + (r.usageMetadata.thoughtsTokenCount ?? 0);
  } else {
    r = await ask(env, p, env.AI_KEY, '/chat/completions', { model: m, max_completion_tokens: MAX_OUT, messages: [{ role: 'user', content: [...pics.map((x) => ({ type: 'image_url', image_url: { url: `data:${x.type};base64,${x.data}` } })), { type: 'text', text }] }] });
    out = r.choices?.[0]?.message?.content ?? ''; tin = r.usage?.prompt_tokens; tout = r.usage?.completion_tokens;
  }
  return { out: String(out).trim(), cost: Number.isFinite(tin) && Number.isFinite(tout) ? tin * usd(env.PRICE_IN, 'PRICE_IN') + tout * usd(env.PRICE_OUT, 'PRICE_OUT') : null };
}
// dollars for a million tokens = millionths of a dollar for one token. A token of text is at least one byte. A picture is an estimate, and the real use is counted afterwards
const most = (env, text, pics) => new TextEncoder().encode(text).length * usd(env.PRICE_IN, 'PRICE_IN') + pics * PIC_TOKENS * usd(env.PRICE_IN, 'PRICE_IN') + MAX_OUT * usd(env.PRICE_OUT, 'PRICE_OUT');

async function paid(env, ledger, me, micro, work) {
  const max = Math.ceil(micro), r = await ledger.reserve(me.id, max, Math.round(usd(env.MONTH_LIMIT, 'MONTH_LIMIT') * MICRO), clock(env));
  if (r.no === 'fast') throw new Fault(429, 'rate_limited', 'Too many requests. Wait a minute.');
  if (r.no === 'gone') throw new Fault(401, 'not_granted', 'This access code is no longer valid.');
  if (r.no) throw new Fault(402, 'limit', r.no === 'mine' ? 'Your AI limit for this month is used up. The page still works without the AI.' : 'The AI limit of this server is used up for this month. The page still works without the AI.');
  const bill = { micro: 0 };
  try { const out = await work(bill); await ledger.settle(me.id, r.month, Math.ceil(bill.micro) - max); return out; }
  catch (e) { await ledger.settle(me.id, r.month, e.unsure ? 0 : Math.ceil(bill.micro) - max); throw e; }
}

// ---------- requests ----------

const B64 = /^[A-Za-z0-9+/]+=*$/;
const unescape = (s) => { try { return decodeURIComponent(s); } catch { return ''; } }; // a broken %-escape matches nothing
const pic64 = (s, name) => { if (typeof s !== 'string' || s.length > 4e6 || !B64.test(s)) throw new Fault(400, 'bad', `${name} is not a usable picture.`); return s; };
async function take(req, max) {
  if (Number(req.headers.get('content-length')) > max) throw new Fault(413, 'bad', 'This is too large.');
  const parts = []; let n = 0; for await (const c of req.body ?? []) { n += c.length; if (n > max) throw new Fault(413, 'bad', 'This is too large.'); parts.push(c); }
  return new Blob(parts);
}
async function body(req, max = MAX_BODY) {
  const sent = await take(req, max);
  try { const d = JSON.parse(await sent.text()); if (d && typeof d === 'object') return d; } catch { /* below */ } throw new Fault(400, 'bad', 'The request could not be read.');
}
const newCode = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replace(/\+/g, '-').replace(/\//g, '_');
const show = (p) => ({ id: p.id, name: p.name, limit: p.monthly / MICRO, spent: p.micro / MICRO, ...(p.until ? { until: p.until } : {}), ...(p.own ? { own: true } : {}) }); // until: a guest's end. own: it moves with each use

// ---------- sign-up by email ----------

// env.GUESTS: the store can have them (Node, not the Worker). The token is the key of the hashes, so it must be a good one
const signs = (env) => env.GUESTS === true && typeof env.MAIL === 'function' && env.ADMIN_TOKEN?.length >= 24;

async function signup(req, env, ledger) {
  if (req.method === 'GET') return signs(env) ? { on: true, hours: HOURS } : { on: false };
  if (req.method !== 'POST' || !signs(env)) throw new Fault(404, 'bad', 'Not found.');
  const email = address((await body(req, 20000)).email); if (!email) throw new Fault(400, 'bad', 'Give one email address, such as name@example.com.');
  const t = clock(env), code = guestCode(), id = guestId(), dollars = Number(env.SIGNUP_LIMIT);
  const guest = { id, code: await sha(code), monthly: dollars >= 0 && Number.isFinite(dollars) ? Math.round(dollars * MICRO) : 0, until: t + LASTS };
  if (!await ledger.join(guest, await limits(req, env.ADMIN_TOKEN, email), t)) throw new Fault(429, 'rate_limited', 'Too many codes were asked for. Try again tomorrow.');
  await ledger.sweep(t).catch((e) => console.error('sweep', e?.code ?? '')); // the daily sweep does it too
  try { await env.MAIL({ to: email, ...letter(new URL(req.url).origin, code) }); }
  catch (e) {
    console.error('mail not sent', e?.code ?? '', e?.responseCode ?? ''); // nothing else: the error of a mail service holds the address
    await ledger.remove(id); await env.CLOSET.getByName(id).drop();
    throw new Fault(502, 'failed', 'The email could not be sent. Try again later.');
  }
  return { ok: true, hours: HOURS };
}

// ---------- an own copy, made without a code or an email ----------

// it ends IDLE after its last use. It holds at most PICS characters of pictures
const IDLE = 30 * 864e5, PICS = 8e6;
const perDay = (s, or) => { const n = Number(s); return s === '' || s == null || !Number.isFinite(n) || n < 0 ? or : Math.floor(n); }; // START_LIMIT, START_PER_IP
export const maxDb = (env) => { const n = Number(env.MAX_DB_MB); return (n > 0 ? n : 400) * 1e6; }; // bytes

async function start(req, env, ledger) {
  const most = perDay(env.START_LIMIT, 200), on = env.GUESTS === true && env.ADMIN_TOKEN?.length >= 24 && most > 0;
  if (req.method === 'GET') return on ? { on: true, days: IDLE / 864e5 } : { on: false };
  if (req.method !== 'POST' || !on) throw new Fault(404, 'bad', 'Not found.');
  await take(req, 1000); // what is sent is not read
  if (await ledger.size() > maxDb(env)) throw new Fault(503, 'full', 'Wearabouts cannot take new connections at the moment. Your closet on this device is not affected.');
  const t = clock(env), code = newCode(), who = { id: guestId(), code: await sha(code), monthly: 0, until: t + IDLE, idle: IDLE };
  if (!await ledger.join(who, [[await byIp(req, env.ADMIN_TOKEN, 'start'), perDay(env.START_PER_IP, 5)], ['start:all', most]], t)) throw new Fault(429, 'rate_limited', 'Too many new connections. Try again tomorrow.');
  await ledger.sweep(t).catch((e) => console.error('sweep', e?.code ?? ''));
  return { code };
}

// one page or picture of a shop: public addresses only (env.SHOP_GET), under its own name
async function shopPage(req, env, most) {
  const b = await body(req, 3000); try { return await readShop(b.url, b.image === true, env.SHOP_GET, most); } catch (e) { throw e.status ? new Fault(e.status, e.code, e.message) : e; }
}
// the same for a visitor of the app with no account, so that the products an AI chat found show their pictures. SHOP_VISITS: for all visitors in 24 hours, 0 turns it off
async function visitor(req, env, ledger) {
  const s = String(env.SHOP_VISITS ?? '').trim(), n = Number(s), all = s === '' || !(n >= 0) ? 5000 : Math.floor(n);
  if (!all) throw new Fault(401, 'not_granted', 'This access code is not valid.');
  const no = await ledger.visit(await byIp(req, env.ADMIN_TOKEN, 'visit'), { minute: 40, ip: 400, all }, clock(env));
  if (no === 'minute') throw new Fault(429, 'rate_limited', 'Too many requests. Wait a minute.'); if (no) throw new Fault(429, 'limit', 'Enough shop pages were read for today. Try again tomorrow.');
  return shopPage(req, env, 2e6); // a smaller picture than for a person with an account
}

/* The website shops by itself, with no account: a model at NVIDIA (the owner's NIM_API_KEY) writes searches, Shopify's product search and, with SERPER_KEY, Google's shopping results run them, and the model chooses.
   It is a test: for the owner (FIND_CODE, which their browser sends), and with FIND_OPEN=1 for everybody who joins as a beta tester. Few searches are allowed: FIND_PER_IP and FIND_LIMIT in 24 hours, and KEPT of them are left for the owner. The questions are made here from the boxes, so that nobody can ask the model anything else. NVIDIA may keep what it gets: no notes, measurements, photo or colouring of the person go there */
const MODELS = 'nvidia/nemotron-3-ultra-550b-a55b,nvidia/nemotron-3.5-super-vl-120b-a12b,qwen/qwen4-35b-a3b,nvidia/nemotron-3.5-lightning-30b-a3b,z-ai/glm-5.3-flash,moonshotai/kimi-k3.1-pro', CATALOG = 'https://catalog.shopify.com/api/ucp/mcp', AGENT = 'https://shopify.dev/ucp/agent-profiles/examples/2026-08-25/valid-with-capabilities.json';
const MONEY = { CA: 'CAD', US: 'USD', GB: 'GBP', AU: 'AUD', IN: 'INR', ...Object.fromEntries('AT BE CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK'.split(' ').map((c) => [c, 'EUR'])) };

// The ladder of models, best first. A model that failed or was overtaken goes to the end for BENCH: kept in this instance only, apart for each store
const BENCH = 6e5, benched = new WeakMap();
function ladder(env, models, t) {
  if (!benched.has(env.LEDGER)) benched.set(env.LEDGER, new Map());
  const out = benched.get(env.LEDGER), late = (m) => out.get(m) > t;
  return { models: [...models.filter((m) => !late(m)), ...models.filter(late)], down: (m) => out.set(m, t + BENCH), up: (m) => out.delete(m) };
}

// one model, one question -> its JSON, when that is what good() takes
async function one(env, model, text, signal, good) {
  const r = await ask(Object.assign(Object.create(env), { UNTIL: signal }), 'nim', env.NIM_API_KEY, '/chat/completions', { model, messages: [{ role: 'user', content: text }], max_tokens: 8000, temperature: 0.3, chat_template_kwargs: { enable_thinking: false } } /* with thinking the choice took 45 s, without it 4 s */);
  const out = String(r.choices?.[0]?.message?.content ?? '').replace(/^[\s\S]*<\/think>/, ''); let d; try { d = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1)); } catch { /* below */ }
  if (!good(d)) throw Object.assign(new Fault(502, 'failed', 'The AI could not do this search.'), { from: 200 });
  return d;
}

/* one question on the ladder -> { model, d }. The first model starts; after step ms without an answer the next one starts beside it, and after a fault at once. The first good answer wins and ends the others.
   When all have failed, those with a fault that may pass are asked one more time, after again ms. All of it ends after most ms, or with until. A refused key ends it at once */
function nim(env, text, good, { list, until, step, most, again }) {
  return new Promise((ok, no) => {
    const running = new Map(); let queue = [...list.models], passing = [], second = false, over = false, timer = null, limit = null, count = 0, last = null;
    const slow = () => Object.assign(new Fault(504, 'failed', 'The AI did not answer in time.'), { unsure: true });
    const drop = (model, why, at) => { list.down(model); console.log('find', 'step', model, why, Date.now() - at); };
    const end = () => { over = true; clearTimeout(timer); clearTimeout(limit); until.removeEventListener('abort', stop); for (const r of running.values()) r.abort.abort(); running.clear(); };
    const stop = () => { const fault = running.size || !last ? slow() : last; for (const [model, r] of running) drop(model, 'timeout', r.at); end(); no(fault); }; // still waiting for one: too slow
    const next = () => {
      clearTimeout(timer); const model = queue.shift();
      if (!model) {
        if (running.size) return;
        if (second || !passing.length) { end(); return no(last ?? slow()); }
        second = true; queue = passing; passing = []; timer = setTimeout(next, again); return;
      }
      const me = { abort: new AbortController(), at: Date.now(), n: count++ }; running.set(model, me); timer = setTimeout(next, step);
      one(env, model, text, me.abort.signal, good).then((d) => {
        if (over) return; running.delete(model); for (const [m, r] of running) if (r.n < me.n) drop(m, 'overtaken', r.at); list.up(model); end(); ok({ model, d });
      }, (e) => {
        if (over) return; running.delete(model); const why = e.from >= 300 ? e.from : e.unsure ? 'network' : 'unreadable'; drop(model, why, me.at); last = Object.assign(e, { model });
        if (why === 401 || why === 403) { end(); return no(e); }
        if (why === 'network' || why === 'unreadable' || why === 429 || why >= 500) passing.push(model);
        next();
      });
    };
    if (until.aborted) return no(slow());
    until.addEventListener('abort', stop); limit = setTimeout(stop, most); next();
  });
}

// without an answer of any model the products are still shown: the first 2 of each search in turn, 9 at most -> the choice as a model gives it
function firstOf(found) {
  const by = new Map(), items = []; found.forEach((x, i) => by.set(x.search, [...(by.get(x.search) ?? []), i + 1]));
  for (const place of [0, 1]) for (const ns of by.values()) if (ns[place] && items.length < 9) items.push({ n: ns[place] });
  return { items, note: 'The AI did not answer, so these are the first results of the shops, not chosen for you.' };
}

/* Google's shopping results through Serper. Only search words and the country go there. Each search costs the owner credits, so never more than GOOGLE_MOST in one request and none twice.
   An answer that says the key or the credit is no good stops it for COLD, in this instance */
const SERPER = 'https://google.serper.dev/shopping', COLD = 6e5, cold = new WeakMap(), GOOGLE_MOST = 14, KEPT = 10;
const serperUp = (env, t) => !!env.SERPER_KEY && !(cold.get(env.LEDGER) > t);
async function google(env, q, country, until, t) {
  const r = await fetch(env.TEST_SERPER || SERPER, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', 'x-api-key': env.SERPER_KEY }, signal: AbortSignal.any([until, AbortSignal.timeout(10000)]), body: JSON.stringify({ q, ...(country ? { gl: country.toLowerCase() } : {}), hl: 'en', num: 10 }) }); // only the tests set TEST_SERPER
  if ([400, 401, 402, 403, 429].includes(r.status)) { if (serperUp(env, t)) console.log('find', 'serper', r.status); cold.set(env.LEDGER, t + COLD); }
  if (!r.ok) throw new Error('search');
  return globalThis.GFShop.serper(await r.json(), country);
}
/* the Google searches of a plan -> [{ search, q }]. No shop named: one for each search. Named: the shop's name after the words, each shop with another piece first, GOOGLE_MOST at most */
function googleAsks(searches, w) {
  const G = globalThis.GFShop, shops = new Map(), out = new Map();
  for (const name of w.names.concat(w.domains.map(G.shopKey))) if (G.shopKey(name) && !shops.has(G.shopKey(name))) shops.set(G.shopKey(name), name);
  const names = [...shops.values()], add = (search, q) => { if (out.size < GOOGLE_MOST && !out.has(q.toLowerCase())) out.set(q.toLowerCase(), { search, q }); };
  if (!names.length) searches.forEach((x, i) => add(i, x.q));
  const bare = (q) => w.names.concat(w.domains, names).reduce((a, n) => a.replace(new RegExp(`(^|\\s)${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|\\s)`, 'gi'), ' '), q).replace(/\s+/g, ' ').trim(); // the plan may name shops already
  for (let r = 0; r < searches.length && names.length; r++) names.forEach((name, j) => { const i = (r + j) % searches.length; add(i, `${bare(searches[i].q)} ${name}`.trim()); });
  return [...out.values()];
}

// one search of the catalogue: only the search words, the country, its money, a price limit and shop domains go there
async function look(env, x, country, domains, until) {
  const cur = MONEY[country], G = globalThis.GFShop;
  const catalog = { query: x.q, view: 'compact', ...(country ? { context: { address_country: country, ...(cur ? { currency: cur } : {}) } } : {}), filters: { available: true, condition: ['new'], ...(country ? { ships_to: { country } } : {}), ...(x.max && cur ? { price: { max: Math.round(x.max * 10 ** G.digits(cur)) } } : {}), ...(domains.length ? { shops: domains } : {}) }, pagination: { limit: 8 } };
  const r = await fetch(env.TEST_CATALOG || CATALOG, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, signal: AbortSignal.any([until, AbortSignal.timeout(10000)]), body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'search_catalog', arguments: { meta: { 'ucp-agent': { profile: AGENT } }, catalog } } }) });
  const d = await r.json(); if (!r.ok || !d?.result || d.result.isError) throw new Error('search');
  return G.catalog(d).slice(0, 8).map((p) => ({ ...p, kind: x.kind }));
}

async function find(req, env, ledger, here) {
  const G = globalThis.GFShop, all = perDay(env.FIND_LIMIT, 40), code = String(env.FIND_CODE ?? ''), set = !!(env.NIM_API_KEY && all && env.GUESTS === true && env.ADMIN_TOKEN?.length >= 24), t = clock(env);
  const mine = set && code.length >= 24 && await sha(req.headers.get('x-find-code') ?? '') === await sha(code); // the hashes, so that the time of the answer says nothing of the code
  const open = set && env.FIND_OPEN === '1' && all > KEPT;
  if (req.method === 'GET') { const on = mine || open; return { on, beta: on && !mine, ...(on && env.SERPER_KEY ? { all: true } : {}) }; }
  if (req.method !== 'POST' || !(mine || open)) throw new Fault(404, 'bad', 'Not found.');
  if (!here) throw new Fault(403, 'bad', 'This page may not use this server.');
  const b = await body(req, 40000), s = (v, n) => (typeof v === 'string' ? v.replace(/[<>\u0000-\u001f\u007f-\u009f]/g, ' ').trim().slice(0, n) : ''), list = (v, n, f) => (Array.isArray(v) ? v.slice(0, n).map(f).filter(Boolean) : []);
  if (!mine && b.beta !== true) throw new Fault(404, 'bad', 'Not found.'); // a visitor has joined the test
  const w = G.shops(s(b.shops, 200)), named = w.names.concat(w.domains), land = s(b.country, 3), country = /^[A-Z]{2}$/.test(land) ? land : '';
  const p = { want: s(b.want, 400), shops: s(b.shops, 200), place: s(b.place, 60), budget: s(b.budget, 80), sizes: s(b.sizes, 80), figure: b.figure === 'm' ? 'm' : 'f', styles: s(b.styles, 200), nots: s(b.nots, 300), today: new Date(t).toISOString().slice(0, 10),
    closet: list(b.closet, 80, (x) => x && s(x.name, 50) && { id: s(x.id, 12), name: s(x.name, 50), hex: /^#[0-9a-f]{6}$/i.test(x.hex) ? x.hex : '' }), liked: list(b.liked, 12, (x) => s(x, 60)), refused: list(b.refused, 20, (x) => s(x, 60)) };
  // the owner is not counted for their address, but in the total, of which KEPT are theirs
  const no = await ledger.visit(await byIp(req, env.ADMIN_TOKEN, mine ? 'find-own' : 'find'), { minute: 3, ip: mine ? 1e9 : perDay(env.FIND_PER_IP, 10), all: mine ? all : all - KEPT }, t, 'find:all');
  if (no === 'minute') throw new Fault(429, 'rate_limited', 'Too many searches at once. Wait a minute.'); if (no) throw new Fault(429, 'limit', 'The free searches of today are used up. Try again tomorrow, or use your own ChatGPT or Muse.');
  const asked = String(env.FIND_MODEL || MODELS).split(',').map((m) => m.trim()).filter(Boolean), models = [...new Set(asked.length ? asked : MODELS.split(','))], began = Date.now();
  const ms = env.TEST_MS ?? {}, whole = new AbortController(), cut = setTimeout(() => whole.abort(), Math.min(170000, Number(env.MAX_MS) || 170000)); // only the tests set TEST_MS
  const until = env.UNTIL ? AbortSignal.any([whole.signal, env.UNTIL]) : whole.signal;
  const question = (text, good, step, most) => nim(env, text, good, { list: ladder(env, models, t), until, step, most, again: ms.again ?? 2000 });
  try {
    const wanted = (d) => (Array.isArray(d?.searches) ? d.searches : []).map((x) => ({ q: s(x?.q, 80), kind: G.KINDS.includes(x?.kind) ? x.kind : '', max: typeof x?.max === 'number' && x.max > 0 && x.max < 1e7 ? x.max : 0 })).filter((x) => x.q && x.kind).slice(0, 7);
    const plan = await question(G.planAsk(p), (d) => d?.notWorn === true || wanted(d).length > 0, ms.step1 ?? 10000, ms.most1 ?? 60000);
    /* the words of the planner are checked here: a search for something plainly not worn is dropped, unknown words pass. notWorn refuses only when none is left */
    const searches = wanted(plan.d).filter((x) => !G.notWornProduct(x.q)).map((x) => ({ ...x, q: G.ranged(x.q, p.figure) }));
    if (!searches.length) {
      console.log('find', 'ok', plan.model, 'none', 0, 0, Date.now() - began);
      return { ...chosen({ items: [], outfits: [], note: 'This search is only for clothes, shoes and accessories.' }, []), urls: [], sites: [], hints: '', searched: 0 };
    }
    const googled = serperUp(env, t) ? googleAsks(searches, w) : [];
    const [shopify, others] = await Promise.all([Promise.allSettled(searches.map((x) => look(env, x, country, w.names.length ? [] : w.domains, until))), Promise.allSettled(googled.map((g) => google(env, g.q, country, until, t)))]);
    const found = [], figure = p.figure; let searched = 0;
    const fromNamed = (x, shops) => G.fromShop(G.link(x.url, true).host, shops) || (!!x.google && G.fromSource(x.shop, shops));
    searches.forEach((x, search) => {
      const got = (shopify[search].status === 'fulfilled' ? [shopify[search].value] : []).concat(others.filter((r, i) => r.status === 'fulfilled' && googled[i].search === search).map((r) => r.value.map((p) => ({ ...p, kind: x.kind, google: true }))));
      if (got.length) searched++;
      // Shopify has the price limit in its search, Google has not
      const fit = got.map((l) => l.filter((p) => !(MONEY[country] && p.cur && p.cur !== MONEY[country]) && !(p.google && x.max && p.cur && p.cur === MONEY[country] && p.price > x.max) && (!named.length || fromNamed(p, w))));
      const low = G.floor(fit.flat().map((p) => p.price)), lists = fit.map((l) => l.filter((p) => !p.price || p.price >= low));
      // in turn from each list, so that no shop is left out for its place: 10 at most for one search
      for (let k = 0, n = 0; n < 10 && lists.some((l) => k < l.length); k++) for (const l of lists) { const p = l[k]; if (p && n < 10 && !G.notWornProduct(p.name) && !G.otherRange(p.name, figure) && !found.some((y) => G.same(p.url, y.url) || G.shelfKey(p) === G.shelfKey(y))) { found.push({ ...p, search }); n++; } }
    });
    const missing = named.filter((n) => !found.some((x) => fromNamed(x, G.shops(n))));
    const pick = found.length ? await question(G.pickAsk(p, found), (d) => Array.isArray(d?.items), ms.step2 ?? 15000, ms.most2 ?? 105000).catch(() => null) : null, plain = found.length > 0 && !pick;
    const d = pick ? pick.d : plain ? firstOf(found) : { items: [], note: searched ? 'The search found no products. Try other words.' : 'The product search did not answer. Try again in a moment.' };
    console.log('find', 'ok', plan.model, pick?.model ?? 'none', searches.length, found.length, Date.now() - began);
    return { ...chosen(d, found), urls: found.map((x) => x.url), sites: [], hints: '', searched, ...(missing.length ? { missing } : {}), ...(plain ? { plain: true } : {}) };
  } catch (e) {
    console.log('find', e.code ?? 'failed', e.model ?? '');
    if (e.from === 429) throw new Fault(503, 'limit', 'The free searches of this website are used up for now. Try again later, or use your own ChatGPT or Muse.');
    if (e.unsure) throw new Fault(504, 'failed', 'The AI did not answer in time. Try again, or use your own ChatGPT or Muse.');
    throw new Fault(502, 'failed', 'The AI could not do this search. Try again later, or use your own ChatGPT or Muse.');
  } finally { clearTimeout(cut); }
}

// the model chooses by number only: name, address, shop, prices and picture are the search's, whatever the model wrote. -> { text, pics }
function chosen(d, found) {
  const G = globalThis.GFShop, place = new Map(), taken = new Set(), items = [], pics = [];
  const words = (v, n) => G.txt(typeof v === 'string' ? v.replace(/(https?:\/\/|www\.)\S*/gi, '') : '', n); // no address in free text either
  (Array.isArray(d.items) ? d.items : []).slice(0, 30).forEach((x, i) => {
    const n = Number(x?.n), f = Number.isInteger(n) ? found[n - 1] : null; if (!f || taken.has(n) || items.length >= 9 || G.notWornProduct(f.name)) return; taken.add(n); place.set(i, items.length);
    items.push({ name: f.name, kind: G.KINDS.includes(x.kind) ? x.kind : f.kind, url: f.url, shop: f.shop, price: f.price, currency: f.cur, ...(G.deal(f.price, f.was) ? { was: f.was } : {}), image: f.img, size: f.sizes.includes(x.size) ? x.size : '', colour: words(x.colour, 7), length: words(x.length, 10), sleeve: words(x.sleeve, 10), neck: words(x.neck, 10), cloth: words(x.cloth, 40), why: words(x.why, 160) });
    if (f.img) pics.push({ img: f.img, page: f.url });
  });
  const outfits = (Array.isArray(d.outfits) ? d.outfits : []).slice(0, 3).map((o) => ({ name: words(o?.name, 60), items: (Array.isArray(o?.items) ? o.items : []).map((n) => place.get(Number(n))).filter((n) => n != null), own: (Array.isArray(o?.own) ? o.own : []).slice(0, 8).map((id) => words(String(id), 12)) })).filter((o) => o.items.length);
  return { text: JSON.stringify({ items, outfits, note: words(d.note, 240) }), pics };
}

// the question of the Allow page for someone with no code: it can be read and refused, not allowed
let spare; // the key of the hashed IP when there is no good ADMIN_TOKEN: of this instance only
async function question(req, env, ledger, path) {
  const none = () => new Fault(404, 'bad', 'This request has expired or was already answered. Connect again from the app.');
  if (env.OAUTH !== true || (req.method !== 'GET' && req.method !== 'POST')) throw new Fault(404, 'bad', 'Not found.');
  if (!await ledger.slow(await byIp(req, env.ADMIN_TOKEN?.length >= 24 ? env.ADMIN_TOKEN : (spare ??= newCode()), 'ask'), 60)) throw new Fault(429, 'rate_limited', 'Too many requests. Wait a minute.');
  const id = /^\/v1\/ask\/([\w-]+)$/.exec(path)?.[1]; if (!id) throw none();
  let allow; if (req.method === 'POST') {
    allow = (await body(req, 1000)).allow; if (typeof allow !== 'boolean') throw new Fault(400, 'bad', 'The request could not be read.');
    if (allow) throw new Fault(401, 'not_granted', 'This access code is not valid.');
  }
  const d = await consent(env, ledger, null, id, allow); if (!d) throw none(); return d;
}

async function admin(req, env, ledger, path) {
  const t = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
  if (!env.ADMIN_TOKEN || env.ADMIN_TOKEN.length < 24 || await sha(t) !== await sha(env.ADMIN_TOKEN)) throw new Fault(401, 'not_granted', 'Wrong admin token, or it is shorter than 24 characters.');
  if (path === '/admin/people' && req.method === 'GET') return { month: month(), total: usd(env.MONTH_LIMIT, 'MONTH_LIMIT'), people: (await ledger.list(clock(env))).map((p) => ({ ...show(p), calls: p.calls })) };
  if (path === '/admin/people' && req.method === 'POST') {
    const b = await body(req, 2000), name = String(b.name ?? '').trim().slice(0, 40), monthly = Number(b.monthly); if (!name || !(monthly >= 0)) throw new Fault(400, 'bad', 'Give a name and a monthly limit in dollars.');
    const code = newCode(), id = crypto.randomUUID(); await ledger.add(id, name, await sha(code), Math.round(monthly * MICRO)); return { id, name, code };
  }
  const m = /^\/admin\/people\/([0-9a-f-]{36})$/.exec(path);
  if (m && req.method === 'DELETE') {
    if (!await ledger.remove(m[1])) throw new Fault(404, 'bad', 'There is no such person.');
    const closet = env.CLOSET.getByName(m[1]); await (m[1][14] === '8' ? closet.drop() : closet.empty()); return { ok: true }; // a guest's rows go, all of them
  }
  throw new Fault(404, 'bad', 'Not found.');
}

async function person(req, env, ledger, path) {
  const t = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '', me = t ? await ledger.who(await sha(t), clock(env)) : null;
  if (!me) throw new Fault(401, 'not_granted', 'This access code is not valid.');
  const out = await mine(req, env, ledger, path, me);
  if (me.stale) await ledger.slide(me.id, clock(env)); // only an accepted request is a use
  return out;
}

async function mine(req, env, ledger, path, me) {
  if (path === '/v1/me' && req.method === 'DELETE') {
    if (env.GUESTS !== true) throw new Fault(404, 'bad', 'Not found.');
    if (me.id[14] !== '8') throw new Fault(403, 'bad', 'Only the owner of this server can remove this account.');
    await ledger.remove(me.id); return { ok: true };
  }
  const { until, ...shown } = show(me);
  if (path === '/v1/me') return { ...shown, ...(me.own ? { days: IDLE / 864e5 } : until ? { until } : {}), pictures: !!env.IMAGE_PROVIDER, search: !!env.SEARCH_PRICE, ai: !(me.until && !me.monthly) && ['AI_KEY', 'AI_PROVIDER', 'PRICE_IN', 'PRICE_OUT'].every((k) => !!env[k]) }; // no AI for a guest who may spend nothing
  // a guest without an allowance cannot use the AI of the owner, also when its price is 0
  if (me.until && !me.monthly && ['/v1/ai', '/v1/search', '/v1/tryon'].includes(path)) throw new Fault(402, 'limit', 'The shared AI is not for this code. Connect your own AI.');
  if (path === '/v1/ai' && req.method === 'POST') {
    const b = await body(req), pics = Array.isArray(b.images) ? b.images : [];
    if (typeof b.text !== 'string' || !b.text.trim() || b.text.length > MAX_TEXT || pics.length > MAX_PICS) throw new Fault(400, 'bad', 'The question is empty or too long.');
    pics.forEach((x) => { pic64(x?.data, 'A photo'); if (!/^image\/(jpeg|png|webp|gif)$/.test(x.type)) throw new Fault(400, 'bad', 'A photo has an unknown type.'); });
    return paid(env, ledger, me, most(env, b.text, pics.length), async (bill) => { const max = most(env, b.text, pics.length), r = await complete(env, b.text, pics); bill.micro = r.cost ?? max; if (!r.out) throw new Fault(502, 'failed', 'The answer was empty.'); return { text: r.out }; });
  }
  // the AI searches shops. One search costs a fixed amount (SEARCH_PRICE), because the pages that it will read are not known before
  if (path === '/v1/search' && req.method === 'POST') {
    const G = globalThis.GFShop, p = env.AI_PROVIDER; if (!env.SEARCH_PRICE) throw new Fault(503, 'not_set_up', 'This server does not search shops: its owner has not set SEARCH_PRICE.');
    const b = await body(req), pics = Array.isArray(b.images) ? b.images : []; if (typeof b.text !== 'string' || !b.text.trim() || b.text.length > MAX_TEXT || pics.length > 1) throw new Fault(400, 'bad', 'The question is empty or too long.'); pics.forEach((x) => { pic64(x?.data, 'A photo'); if (!/^image\/(jpeg|png|webp|gif)$/.test(x.type)) throw new Fault(400, 'bad', 'A photo has an unknown type.'); });
    const o = { domains: (Array.isArray(b.domains) ? b.domains : []).filter((x) => G.okHost(x)), country: /^[A-Z]{2}$/.test(b.country ?? '') ? b.country : '' }, tries = G.requests(p, env.AI_MODEL, b.text, pics, o); if (!tries.length) throw new Fault(503, 'not_set_up', 'The AI of this server cannot search the web.'); const price = usd(env.SEARCH_PRICE, 'SEARCH_PRICE') * MICRO;
    return paid(env, ledger, me, price, async (bill) => {
      const all = { text: '', urls: [], sites: [], pics: [], hints: '', searched: 0 }; let again = null;
      for (let i = 0, n = 0; i < tries.length && n < 7; n++) {
        const q = structuredClone(tries[i].body); if (again) q.messages = [...q.messages, { role: 'assistant', content: again }]; let r; try { r = G.read(p, await ask(env, p, env.AI_KEY, tries[i].path, q)); } catch (e) { if (e.status === 422 && !again && i + 1 < tries.length) { i++; continue; } throw e; }
        bill.micro = price; all.text = r.text || all.text; all.hints = r.hints; all.searched += r.searched; for (const k of ['urls', 'sites', 'pics']) all[k].push(...r[k]); if (r.refused) throw new Fault(422, 'refused', 'The AI did not answer this request.'); if (!r.more) { const v = p === 'gemini' ? G.toVisit(all.text, all) : []; if (v.length) { const x = G.visit(env.AI_MODEL, v); all.urls.push(...G.read(p, await ask(env, p, env.AI_KEY, x.path, x.body).catch(() => null)).urls); } return all; } again = [...(again ?? []), ...r.more];
      }
      return all;
    });
  }
  // one product page or picture of a shop, for the check of a price and for the picture on the figure
  if (path === '/v1/shop' && req.method === 'POST') { if (!await ledger.slow(`shop:${me.id}`, me.own ? 40 : 60)) throw new Fault(429, 'rate_limited', 'Too many requests. Wait a minute.'); return shopPage(req, env); }
  if (path === '/v1/tryon' && req.method === 'POST') {
    const T = globalThis.GFTry, p = env.IMAGE_PROVIDER; if (!p) throw new Fault(503, 'not_set_up', 'This server makes no pictures.');
    if (!T.MODEL[p]) throw new Fault(503, 'not_set_up', 'The server is not set up yet: IMAGE_PROVIDER must be openai or gemini.');
    const b = await body(req), photo = pic64(b.photo, 'The photo'); let items; try { items = T.clean(b.items); } catch (e) { throw new Fault(422, 'refused', e.message); }
    const pics = items.filter((x) => x.pic).map((x) => pic64(x.pic, 'A picture of the clothes')), price = usd(env.IMAGE_PRICE, 'IMAGE_PRICE') * MICRO, look = most(env, T.CHECK, 1), key = env.IMAGE_KEY || (p === env.AI_PROVIDER ? env.AI_KEY : '');
    return paid(env, ledger, me, price + look, async (bill) => {
      const c = await complete(env, T.CHECK, [{ type: 'image/jpeg', data: photo }]); bill.micro = c.cost ?? look;
      try { T.judge(JSON.parse(c.out.slice(c.out.indexOf('{'), c.out.lastIndexOf('}') + 1))); } catch (e) { throw new Fault(422, 'refused', e.code === 'refused' ? e.message : 'The photo could not be checked. Try another one.'); }
      const text = T.prompt(items), r = p === 'openai' ? await ask(env, p, key, '/images/edits', T.openai(T.MODEL.openai, text, photo, pics, b.shape)) : await ask(env, p, key, `/models/${T.MODEL.gemini}:generateContent`, T.gemini(text, photo, pics, b.shape));
      bill.micro += price; try { return T.answer(p, r); } catch (e) { throw new Fault(422, 'refused', e.message); }
    });
  }
  // an AI app asks to see the closet, and the person answers on the page
  const asks = env.OAUTH === true && /^\/v1\/oauth\/request\/([\w-]+)$/.exec(path);
  if (asks && (req.method === 'GET' || req.method === 'POST')) {
    const allow = req.method === 'POST' ? (await body(req, 1000)).allow : undefined; if (req.method === 'POST' && typeof allow !== 'boolean') throw new Fault(400, 'bad', 'The request could not be read.');
    const d = await consent(env, ledger, me.id, asks[1], allow); if (!d) throw new Fault(404, 'bad', 'This request has expired or was already answered. Connect again from the app.'); return d;
  }
  const gone = env.OAUTH === true && /^\/v1\/connector\/apps\/([0-9a-f-]{36})$/.exec(path);
  if (gone && req.method === 'DELETE') { if (!await ledger.endApp(me.id, gone[1])) throw new Fault(404, 'bad', 'There is no such app.'); return { ok: true }; }
  const closet = env.CLOSET.getByName(me.id);
  if (path === '/v1/connector') {
    if (req.method === 'GET') return { connector: await ledger.connector(me.id), ...(env.OAUTH === true ? { apps: await apps(env, ledger, me.id) } : {}) };
    if (req.method === 'POST') { const key = newCode(); await ledger.setConnector(me.id, await sha(key)); return { key, url: `${new URL(req.url).origin}/mcp` }; }
    if (req.method === 'DELETE') { await ledger.setConnector(me.id, null); return { ok: true }; }
  }
  if (path === '/v1/inbox') {
    if (req.method === 'GET') return { items: (await closet.inbox()).map((x) => ({ n: x.n, body: JSON.parse(x.body) })) };
    if (req.method === 'POST') { const b = await body(req, 1000); if (!Number.isInteger(b.taken)) throw new Fault(400, 'bad', 'The request could not be read.'); await answered(closet, b.taken); await closet.taken(b.taken); return { ok: true }; }
  }
  if (path === '/v1/closet') {
    if (req.method === 'GET') { const d = await closet.read(); return { ...d, profile: d.profile && JSON.parse(d.profile) }; }
    if (req.method === 'DELETE') { await closet.empty(); return { ok: true }; }
    if (req.method === 'PUT') {
      const b = await body(req, 1.6e6); if (!Number.isInteger(b.rev) || !b.profile?.me || !Array.isArray(b.pics)) throw new Fault(400, 'bad', 'The profile could not be read.');
      /* a page from before the waiting requests does not know them and leaves the list out: it stays. A newer page always sends a list, and “delete everything” sends no pieces */
      if (Array.isArray(b.profile.me.pieces) && b.profile.me.asks === undefined) { const d = await closet.read(), had = globalThis.GFShop.cleanAsks(d.profile && JSON.parse(d.profile).me?.asks, clock(env)); if (d.rev === b.rev && had.length) b.profile.me.asks = had; }
      const s = JSON.stringify(b.profile); if (s.length > 1.5e6) throw new Fault(413, 'bad', 'The profile is too large.');
      const rev = await closet.write(b.rev, s, b.pics.map(String)); if (rev === false) throw new Fault(413, 'bad', 'The server has no room at the moment. Your closet stays on this device.'); if (rev == null) throw new Fault(409, 'conflict', 'Another device was quicker.'); return { rev };
    }
  }
  const m = /^\/v1\/pics\/([\w.:-]{1,12})$/.exec(unescape(path));
  if (m && req.method === 'GET') { const s = await closet.pic(m[1]); if (!s) throw new Fault(404, 'bad', 'There is no such picture.'); return { pic: JSON.parse(s) }; }
  if (m && req.method === 'PUT') {
    const b = await body(req, 6e5), v = b.pic; if (!/^[0-9a-f]{16}$/.test(b.sum) || !/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/]+=*$/.test(v?.url) || !(v.w > 0) || !(v.h > 0)) throw new Fault(400, 'bad', 'The picture could not be read.');
    if (!await closet.setPic(m[1], b.sum, JSON.stringify({ url: v.url, w: +v.w, h: +v.h, card: !!v.card }), me.own ? { most: PICS, db: maxDb(env) } : null)) throw new Fault(413, 'bad', me.own ? 'The server copy has no room for this picture.' : 'The server keeps 400 pictures for one person.'); return { ok: true };
  }
  throw new Fault(404, 'bad', 'Not found.');
}

/* the app takes the inbox up to n: requests that are answered there leave the profile here too. The app may be closed before its next sync, and the AI would do them again */
async function answered(closet, n) {
  const ids = (await closet.inbox()).filter((x) => x.n <= n).map((x) => { try { const b = JSON.parse(x.body); return b.picks?.ask || b.closed?.id; } catch { return ''; } }).filter(Boolean); if (!ids.length) return;
  for (let i = 0; i < 4; i++) {
    const d = await closet.read(), p = d.profile && JSON.parse(d.profile), asks = p?.me?.asks; if (!Array.isArray(asks) || !asks.some((a) => ids.includes(a?.id))) return;
    p.me.asks = asks.filter((a) => !ids.includes(a?.id)); if (await closet.write(d.rev, JSON.stringify(p), d.pics.map((x) => x.id)) != null) return; // null: another device was quicker
  }
}

export async function handle(req, env) {
  // the pages in env.ORIGIN may ask, and so may a page of this server itself
  // env.MAX_MS: the host stops a request after some time, so all AI calls of one request end before that, and the money is still counted right
  const origin = req.headers.get('origin'), ok = origin && (origin === new URL(req.url).origin || String(env.ORIGIN).split(/[\s,]+/).includes(origin));
  const head = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'origin', ...(ok ? { 'access-control-allow-origin': origin } : {}) };
  const say = (d, status = 200) => Response.json(d, { status, headers: head });
  const at = new URL(req.url).pathname;
  // an AI app in any browser may ask how to sign in and get its tokens: no cookies are used there
  if (env.OAUTH === true && isOpen(at)) {
    const open = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...open, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'authorization, content-type, mcp-protocol-version', 'access-control-max-age': '86400' } });
    return oauth(req, env, env.LEDGER.getByName('all'), open);
  }
  if (origin && !ok) return say({ error: { code: 'bad', message: 'This page may not use this server.' } }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...head, 'access-control-allow-methods': 'GET, POST, PUT, DELETE', 'access-control-allow-headers': 'authorization, content-type, mcp-protocol-version, mcp-method, mcp-name', 'access-control-max-age': '86400' } });
  try {
    const path = new URL(req.url).pathname, ledger = env.LEDGER.getByName('all');
    if (path === '/health') { try { await ledger.who('', clock(env)); return say({ ok: true }); } catch (e) { console.error(e?.stack ?? String(e)); return say({ ok: false }, 503); } }
    if (isOAuth(path)) return await oauth(req, env, ledger, head);
    if (path.startsWith('/admin/')) return say(await admin(req, env, ledger, path));
    if (path === '/mcp' || path.startsWith('/mcp/')) { // /mcp with "Authorization: Bearer <key>", or /mcp/<key> for apps that take only an address
      if (req.method !== 'POST') return new Response(null, { status: 405, headers: { ...head, allow: 'POST' } });
      const sent = req.headers.get('authorization')?.replace(/^Bearer /i, ''), key = sent || unescape(path.slice(5)), origin = new URL(req.url).origin;
      let who = key ? await ledger.chat(await sha(key), clock(env)) : null; if (!who && sent && env.OAUTH === true) who = await access(env, ledger, origin, sent);
      if (!who) return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: env.OAUTH === true ? 'Sign in again, or make a connector key in Wearabouts: menu, Backup and sync.' : 'Wrong or missing connector key. Make one in Wearabouts: menu, Backup and sync.' } }, { status: 401, headers: { ...head, 'www-authenticate': env.OAUTH === true ? challenge(origin, !!sent) : 'Bearer' } });
      if (who.fast) throw new Fault(429, 'rate_limited', 'Too many requests. Wait a minute.');
      const msg = await body(req, 2e5), [status, out] = await mcp(req, msg, { closet: env.CLOSET.getByName(who.id), card: env.CARD });
      if (msg?.method === 'tools/call' && out?.result) console.log('tool', msg.params.name, out.result.isError ? 'refused' : 'ok'); // the name of a known tool only: nothing of the person or the closet
      return out ? say(out, status) : new Response(null, { status, headers: head });
    }
    if (path === '/v1/signup') return say(await signup(req, env, ledger));
    if (path === '/v1/start') return say(await start(req, env, ledger));
    // only from a page of this server itself: a browser always says so in a POST
    if (path === '/v1/shop' && req.method === 'POST' && !req.headers.get('authorization') && env.GUESTS === true && env.ADMIN_TOKEN?.length >= 24 && origin === new URL(req.url).origin) return say(await visitor(req, env, ledger));
    if (path === '/v1/find') return say(await find(req, env, ledger, origin === new URL(req.url).origin));
    if (path === '/v1/ask' || path.startsWith('/v1/ask/')) return say(await question(req, env, ledger, path));
    // removes ended guests. Anyone may ask (the daily cron of vercel.json does): it says nothing and can be repeated
    if (path === '/v1/sweep' && env.GUESTS === true && req.method === 'GET') { await ledger.sweep(clock(env)); return say({ ok: true }); }
    if (path.startsWith('/v1/')) return say(await person(req, env.MAX_MS ? Object.assign(Object.create(env), { UNTIL: AbortSignal.timeout(env.MAX_MS) }) : env, ledger, path));
    return say({ ok: true, name: 'Wearabouts server' });
  } catch (e) {
    if (e instanceof Fault) return say({ error: { code: e.code, message: e.message } }, e.status);
    console.error(e?.stack ?? String(e)); return say({ error: { code: 'failed', message: 'The server made a mistake.' } }, 500);
  }
}
