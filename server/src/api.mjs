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

const HOST = { openai: 'https://api.openai.com/v1', anthropic: 'https://api.anthropic.com/v1', gemini: 'https://generativelanguage.googleapis.com/v1beta', muse: 'https://api.meta.ai/v1' };
async function ask(env, provider, key, path, body) {
  if (!HOST[provider] || !key) throw new Fault(503, 'not_set_up', 'The server is not set up yet: the AI service or its key is missing.');
  const auth = provider === 'anthropic' ? { 'x-api-key': key, 'anthropic-version': '2023-06-01' } : provider === 'gemini' ? { 'x-goog-api-key': key } : { authorization: `Bearer ${key}` };
  let r; try { r = await fetch((env.TEST_HOST || HOST[provider]) + path, // only the tests set TEST_HOST
    { method: 'POST', headers: { 'content-type': 'application/json', ...auth }, body: JSON.stringify(body), signal: env.UNTIL ?? AbortSignal.timeout(280000) }); } catch { throw Object.assign(new Fault(504, 'failed', 'The AI did not answer in time.'), { unsure: true }); }
  const d = await r.json().catch(() => null); if (r.ok && d) return d;
  const e = (Array.isArray(d) ? d[0] : d)?.error; console.error(provider, r.status, e?.message ?? '');
  // the reason of a refused picture helps the person; a refused key concerns only the owner
  if (r.status === 400) throw new Fault(422, 'refused', String(e?.message ?? 'The AI refused this request.').slice(0, 300));
  throw r.status === 429 ? new Fault(503, 'rate_limited', 'The AI is busy. Try again in a minute.') : new Fault(502, 'failed', 'The AI service refused the request of this server.');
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
