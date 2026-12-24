#!/usr/bin/env node
// Wearabouts on your own computer, with the AI of your ChatGPT Plus or Pro plan. Node 22 or newer, no packages.
//   node local/wearabouts.mjs [port]      then open http://127.0.0.1:1455/
// It uses OpenAI's official "Sign in with ChatGPT" for open-source apps that run locally:
// https://developers.openai.com/siwc/token-sharing-open-source
// The tokens stay in ~/.wearabouts/chatgpt.json on this computer. The page never sees them, and nothing here is reachable from another computer.
import http from 'node:http';
import https from 'node:https';
import { lookup } from 'node:dns';
import { BlockList, isIPv6 } from 'node:net';
import { createHash, createPublicKey, randomBytes, randomUUID, verify } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scaleCss } from '../scripts/wearabouts.mjs';
import { readShop } from '../server/src/reader.mjs';
import { mcp, Say } from '../server/src/mcp.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/wearabouts');
const SCOPES = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct', PLAN = 'chatgpt.tokens.use.direct';
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', txt: 'text/plain; charset=utf-8', webmanifest: 'application/manifest+json' };
const b64url = (b) => Buffer.from(b).toString('base64url');
class Fault extends Error { constructor(status, code, message) { super(message); this.status = status; this.code = code; } }

/** Checks the signature and the claims of an ID token. Returns the claims. */
export async function readIdToken(token, { keys, issuer, audience, nonce, now = Date.now() }) {
  const [h, p, s] = String(token).split('.'), head = JSON.parse(Buffer.from(h, 'base64url')), c = JSON.parse(Buffer.from(p, 'base64url'));
  const jwk = keys.find((k) => k.kid === head.kid), data = Buffer.from(`${h}.${p}`), sig = Buffer.from(s ?? '', 'base64url'); if (!jwk) throw new Error('unknown key');
  const key = createPublicKey({ key: jwk, format: 'jwk' }), good = head.alg === 'RS256' && jwk.kty === 'RSA' ? verify('sha256', data, key, sig) : head.alg === 'ES256' && jwk.kty === 'EC' ? verify('sha256', data, { key, dsaEncoding: 'ieee-p1363' }, sig) : false;
  if (!good) throw new Error('bad signature');
  if (c.iss !== issuer || ![].concat(c.aud).includes(audience) || c.nonce !== nonce || !(c.exp * 1000 > now - 60000) || !c.sub) throw new Error('bad claims');
  return c;
}

/** The text of a streamed answer. Only response.completed counts as an answer. */
export async function readStream(body, full) {
  const dec = new TextDecoder(); let buf = '', text = '';
  for await (const chunk of body) {
    buf += dec.decode(chunk, { stream: true }).replace(/\r\n/g, '\n'); let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const data = buf.slice(0, i).split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('\n'); buf = buf.slice(i + 2);
      if (!data || data === '[DONE]') continue; const e = JSON.parse(data);
      if (e.type === 'response.output_text.delta') text += e.delta;
      else if (e.type === 'response.completed') return full ? e.response : text;
      else if (e.type === 'response.failed' || e.type === 'response.incomplete' || e.type === 'error') { const x = e.response?.error ?? e.error ?? e; throw fault(200, x.code, x.message); }
    }
  }
  throw new Fault(502, 'failed', 'ChatGPT stopped before the end of its answer. Try again.');
}
function fault(status, code, message) {
  if (/usage_limit|usage_unavailable/.test(code ?? '') || status === 429) return new Fault(429, 'rate_limited', 'The limit of your ChatGPT plan for this app is reached. See https://chatgpt.com/settings/usage');
  if (code === 'subscription_sharing_user_not_eligible') return new Fault(403, 'not_eligible', 'Your ChatGPT account cannot share its plan with apps. It needs ChatGPT Plus or Pro, and a workspace that allows it.');
  if (status === 401) return new Fault(401, 'not_granted', 'ChatGPT asks you to sign in again.');
  return Object.assign(new Fault(502, 'failed', String(message || 'ChatGPT could not answer.').slice(0, 300)), { form: status === 400 });
}

/* a shop is on the public internet. The address is checked at the moment of the connection, so that no name can lead to this computer or its network */
const HOME = new BlockList(); for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) HOME.addSubnet(a, n, 'ipv4'); for (const [a, n] of [['::', 127], ['64:ff9b::', 96], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]]) HOME.addSubnet(a, n, 'ipv6');
export const isHome = (ip) => { const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip); return m ? HOME.check(m[1], 'ipv4') : HOME.check(ip, isIPv6(ip) ? 'ipv6' : 'ipv4') || /^::ffff:/i.test(ip); };
const safeLookup = (host, o, cb) => lookup(host, { ...o, all: true }, (e, list) => { if (e) return cb(e); const ok = list.filter((x) => !isHome(x.address)); if (!ok.length || ok.length < list.length) return cb(new Error('not a public address')); if (o.all) cb(null, ok); else cb(null, ok[0].address, ok[0].family); });
export const shopGet = (url, { headers, signal }) => new Promise((ok, no) => { https.get(url, { headers: { ...headers, 'accept-encoding': 'identity' }, signal, lookup: safeLookup }, (r) => ok({ status: r.statusCode, ok: r.statusCode >= 200 && r.statusCode < 300, headers: { get: (k) => r.headers[k] ?? null }, body: Object.assign(r, { cancel: async () => { r.destroy(); } }) })).on('error', no); });

export async function start({ port = 1455, dir = path.join(homedir(), '.wearabouts'), auth = 'https://auth.openai.com', api = 'https://api.openai.com/v1', log = console.log } = {}) {
  const file = path.join(dir, 'chatgpt.json'), resource = 'https://api.openai.com/v1'; let rec = {}, refreshing = null; const pending = new Map();
  try { rec = JSON.parse(await readFile(file, 'utf8')); } catch { /* the first start */ }
  async function save(x) { rec = x; await mkdir(dir, { recursive: true, mode: 0o700 }); await writeFile(`${file}.new`, JSON.stringify(rec, null, 2), { mode: 0o600 }); await rename(`${file}.new`, file); }
  const discover = async () => (await fetch(`${auth}/.well-known/openid-configuration`)).json().catch(() => ({}));
  const form = (url, o) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o), signal: AbortSignal.timeout(30000) });
  const signedIn = () => !!(rec.refresh_token && rec.client_id);
  const shares = () => signedIn() && (rec.scopes ?? []).includes(PLAN);
  const keep = (t) => ({ access_token: t.access_token, refresh_token: t.refresh_token ?? rec.refresh_token, expires_at: Date.now() + (t.expires_in ?? 3600) * 1000, scopes: t.scope ? t.scope.split(' ') : rec.scopes });

  async function token() {
    if (!signedIn()) throw new Fault(401, 'not_granted', 'Sign in with ChatGPT first.');
    if (!shares()) throw new Fault(403, 'not_eligible', 'You are signed in, but the use of your ChatGPT plan is not allowed yet. Press “Continue with ChatGPT” again and allow it.');
    if (rec.expires_at - Date.now() > 300000) return rec.access_token;
    refreshing ??= (async () => { // one refresh at a time: the refresh token changes with every use
      const r = await form(`${auth}/api/accounts/oauth/token`, { grant_type: 'refresh_token', client_id: rec.client_id, refresh_token: rec.refresh_token, resource }), t = await r.json().catch(() => ({}));
      if (r.ok && t.access_token) return save({ ...rec, ...keep(t) });
      if (/invalid_grant|invalid_refresh_token|token_expired|refresh_token_/.test(t.error?.code ?? t.error ?? '')) { await save({ host: rec.host, client_id: rec.client_id }); throw new Fault(401, 'not_granted', 'ChatGPT asks you to sign in again.'); }
      throw new Fault(502, 'failed', 'ChatGPT did not answer. Try again.');
    })().finally(() => { refreshing = null; });
    await refreshing; return rec.access_token;
  }
  const call = async (p, body) => { const r = await fetch(api + p, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${await token()}`, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(180000) }); if (r.ok) return r; const e = (await r.json().catch(() => ({}))).error ?? {}; throw fault(r.status, e.code, e.message); };
  const models = async () => ((await (await call('/models')).json()).models ?? []).filter((m) => m.visibility === 'list').map((m) => ({ id: m.slug, name: m.display_name ?? m.slug }));

  const routes = {
    'GET /chatgpt/status': async () => ({ signedIn: signedIn(), plan: shares(), email: rec.email ?? '' }),
    'GET /chatgpt/models': async () => ({ models: await models() }),
    'POST /chatgpt/ask': async (b) => {
      const pics = Array.isArray(b.images) ? b.images : []; if (typeof b.text !== 'string' || !b.text.trim() || b.text.length > 200000 || pics.length > 6) throw new Fault(400, 'failed', 'The question is empty or too long.');
      const model = String(b.model || '') || (await models())[0]?.id; if (!model) throw new Fault(403, 'not_eligible', 'Your ChatGPT plan offers no model to this app.');
      const r = await call('/responses', { model, store: false, stream: true, input: [{ role: 'user', content: [...pics.map((x) => ({ type: 'input_image', image_url: `data:${x.type};base64,${x.data}` })), { type: 'input_text', text: b.text }] }] });
      return { text: (await readStream(r.body)).trim() };
    },
    // the AI searches shops with the web search of OpenAI
    'POST /chatgpt/search': async (b) => {
      const G = globalThis.GFShop, pics = Array.isArray(b.images) ? b.images : []; if (typeof b.text !== 'string' || !b.text.trim() || b.text.length > 200000 || pics.length > 1) throw new Fault(400, 'failed', 'The question is empty or too long.');
      const model = String(b.model || '') || (await models())[0]?.id; if (!model) throw new Fault(403, 'not_eligible', 'Your ChatGPT plan offers no model to this app.'); const tries = G.requests('chatgpt', model, b.text, pics, { domains: (Array.isArray(b.domains) ? b.domains : []).filter(G.okHost), country: /^[A-Z]{2}$/.test(b.country ?? '') ? b.country : '' });
      for (let i = 0; ; i++) { try { return G.read('chatgpt', await readStream((await call('/responses', { ...tries[i].body, stream: true })).body, true)); } catch (e) { if (!(e.form && i + 1 < tries.length)) throw e; } }
    },
    'POST /shop/read': async (b) => { try { return await readShop(b.url, b.image === true, shopGet); } catch (e) { throw e.status ? new Fault(e.status, e.code, e.message) : e; } },
    'POST /chatgpt/logout': async () => { let ok = !signedIn(); if (!ok) { try { const { revocation_endpoint: u } = await discover(); ok = !!u && (await form(u, { token: rec.refresh_token, token_type_hint: 'refresh_token', client_id: rec.client_id })).ok; } catch { /* said below */ } } await save({ host: rec.host, client_id: rec.client_id }); return { ok, note: ok ? '' : 'Signed out here. ChatGPT did not confirm it: you can also disconnect Wearabouts in the ChatGPT settings.' }; },
  };

  /* ---- agents on this computer: an MCP server whose work the open page does. The page opens it with a key when the person turns it on, and closes it with the page ---- */
  let agent = null; const calls = new Map();
  function agentStream(url, req, res) {
    const key = url.searchParams.get('key') ?? ''; if (!/^[\w-]{24,64}$/.test(key)) throw new Fault(400, 'failed', 'The key is missing.'); agent?.res.end(); const me = { key, res }; agent = me;
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }).write(': on\n\n'); const beat = setInterval(() => res.write(': on\n\n'), 20000); req.on('close', () => { clearInterval(beat); if (agent === me) { agent = null; for (const c of calls.values()) c.no(new Say('Wearabouts was closed. Ask the person to open it again.')); } });
  }
  const exec = (name, args) => new Promise((ok, no) => { if (!agent) return no(new Say(`Wearabouts is not open. Ask the person to open ${base}/ and to allow agents there.`)); const id = randomUUID(), t = setTimeout(() => { calls.get(id)?.no(new Say('Wearabouts did not answer in time.')); }, 60000), end = (f) => (x) => { clearTimeout(t); calls.delete(id); f(x); }; calls.set(id, { ok: end(ok), no: end(no) }); agent.res.write(`data: ${JSON.stringify({ id, name, args })}\n\n`); });
  routes['POST /agent/done'] = async (b) => { const c = calls.get(b.id); if (c) { if (b.say) c.no(new Say(String(b.say).slice(0, 500))); else c.ok(b.result && typeof b.result === 'object' ? b.result : {}); } return { ok: !!c }; };
  async function agentCall(url, req, res, json) {
    if (req.headers.origin && req.headers.origin !== base) return json(403, { error: { code: 'failed', message: 'A website may not use this.' } }); // a browser always names the page that asks
    const key = url.pathname.slice(5) || (req.headers.authorization ?? '').replace(/^Bearer /i, ''); if (!agent) return json(503, { jsonrpc: '2.0', id: null, error: { code: -32000, message: `Open Wearabouts at ${base}/ and allow agents there.` } }); if (key !== agent.key) return json(401, { jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Wrong key. Copy the address from Wearabouts again.' } });
    if (req.method !== 'POST') return res.writeHead(405, { allow: 'POST' }).end(); let t = ''; for await (const c of req) { t += c; if (t.length > 2e5) return json(413, null); } let m = null; try { m = JSON.parse(t); } catch { /* the answer says so */ }
    const [status, out] = await mcp({ headers: { get: (k) => req.headers[k] ?? null } }, m, { exec }); return out ? json(status, out) : res.writeHead(status).end();
  }

  let base = '';
  async function login(res) {
    if (!rec.host) await save({ ...rec, host: `urn:uuid:${randomUUID()}` });
    const state = b64url(randomBytes(24)), nonce = b64url(randomBytes(24)), verifier = b64url(randomBytes(48)); for (const [k, v] of pending) if (Date.now() - v.at > 600000) pending.delete(k); pending.set(state, { nonce, verifier, at: Date.now() });
    const q = new URLSearchParams({ client_id: rec.client_id ?? 'dynamic_agent_client', ...(rec.client_id ? {} : { agent_name_hint: 'Wearabouts' }), ext_agent_host_id: rec.host, response_type: 'code', redirect_uri: `${base}/auth/callback`, scope: SCOPES, resource, state, nonce, code_challenge_method: 'S256', code_challenge: createHash('sha256').update(verifier).digest('base64url') });
    res.writeHead(302, { location: `${auth}/api/accounts/authorize?${q}`, 'cache-control': 'no-store' }).end();
  }
  async function callback(url, res) {
    const q = url.searchParams, p = pending.get(q.get('state') ?? ''), back = (why) => res.writeHead(302, { location: `/?chatgpt=${why}`, 'cache-control': 'no-store' }).end(); pending.delete(q.get('state') ?? '');
    if (!p || Date.now() - p.at > 600000) return back('expired'); if (q.get('error') || !q.get('code')) return back(q.get('error') === 'access_denied' ? 'no' : 'failed');
    try {
      const client = q.get('client_id') || rec.client_id; if (!client || client === 'dynamic_agent_client') return back('failed');
      const r = await form(`${auth}/api/accounts/oauth/token`, { grant_type: 'authorization_code', client_id: client, code: q.get('code'), code_verifier: p.verifier, redirect_uri: `${base}/auth/callback`, resource }), t = await r.json(); if (!r.ok) throw new Error(t.error?.code ?? t.error ?? r.status);
      const { keys } = await (await fetch(`${auth}/.well-known/jwks.json`)).json(), c = await readIdToken(t.id_token, { keys, issuer: auth, audience: client, nonce: p.nonce });
      await save({ host: rec.host, client_id: client, sub: c.sub, email: c.email ?? '', ...keep({ scope: q.get('scope') ?? '', ...t }) }); return back(shares() ? 'yes' : 'noplan');
    } catch (e) { log(`Sign-in failed: ${e.message}`); return back('failed'); }
  }

  const server = http.createServer(async (req, res) => {
    const json = (s, d) => res.writeHead(s, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(JSON.stringify(d));
    try {
      const url = new URL(req.url, base); if (req.headers.host !== new URL(base).host) return json(403, { error: { code: 'failed', message: 'Open Wearabouts at ' + base } }); // another website cannot reach it under a name of its own
      if (url.pathname === '/auth/callback') return await callback(url, res);
      const own = ['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site']) && (!req.headers.origin || req.headers.origin === base);
      if (url.pathname === '/mcp' || url.pathname.startsWith('/mcp/')) return await agentCall(url, req, res, json);
      if (url.pathname.startsWith('/chatgpt/') || url.pathname.startsWith('/shop/') || url.pathname.startsWith('/agent/')) {
        if (!own) return json(403, { error: { code: 'failed', message: 'Only Wearabouts itself may ask this.' } }); if (url.pathname === '/chatgpt/login' && req.method === 'GET') return await login(res); if (url.pathname === '/agent/stream' && req.method === 'GET') return agentStream(url, req, res);
        const fn = routes[`${req.method} ${url.pathname}`]; if (!fn) return json(404, { error: { code: 'failed', message: 'Not found.' } }); let t = ''; if (req.method === 'POST') { let n = 0; const parts = []; for await (const c of req) { n += c.length; if (n > 30e6) return json(413, { error: { code: 'failed', message: 'This is too large.' } }); parts.push(c); } t = Buffer.concat(parts).toString(); }
        return json(200, await fn(t ? JSON.parse(t) : {}));
      }
      const rel = path.normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, '') || 'index.html', f = path.join(APP, rel); if (!f.startsWith(APP + path.sep) || rel === 'sw.js' || rel === 'README.md') return res.writeHead(404).end();
      let b; try { b = await readFile(f); } catch { return res.writeHead(404).end(); } if (rel === path.join('css', 'style.css')) b = scaleCss(b.toString());
      res.writeHead(200, { 'content-type': TYPES[path.extname(f).slice(1)] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'x-frame-options': 'DENY', 'cross-origin-resource-policy': 'same-origin' }).end(b);
    } catch (e) { if (e instanceof Fault) return json(e.status, { error: { code: e.code, message: e.message } }); log(e.message); if (!res.headersSent) json(502, { error: { code: 'failed', message: 'ChatGPT could not be reached. Check the connection.' } }); }
  });
  await new Promise((ok, no) => server.once('error', no).listen(port, '127.0.0.1', ok)); base = `http://127.0.0.1:${server.address().port}`;
  log(`Wearabouts is ready: ${base}/\nStop it with Ctrl+C.`); return { server, base };
}

/* for an app that starts a command instead of calling an address: each line from it goes to the MCP address, each answer back as a line */
async function agentPipe(address) {
  let buf = ''; const out = (x) => process.stdout.write(JSON.stringify(x) + '\n'); if (!/^http:\/\/127\.0\.0\.1:\d+\/mcp\/[\w-]+$/.test(address ?? '')) { console.error('Give the address that Wearabouts shows under “AI agents”.'); process.exit(1); }
  for await (const chunk of process.stdin) { buf += chunk; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l) continue; let m; try { m = JSON.parse(l); } catch { continue; }
    try { const v = m.params?._meta?.['io.modelcontextprotocol/protocolVersion'], r = await fetch(address, { method: 'POST', headers: { 'content-type': 'application/json', ...(v ? { 'mcp-protocol-version': v, 'mcp-method': m.method, ...(m.params?.name ? { 'mcp-name': m.params.name } : {}) } : {}) }, body: l }), d = r.status === 202 ? null : await r.json(); if (d && m.id !== undefined) out({ ...d, id: m.id }); } catch { if (m.id !== undefined) out({ jsonrpc: '2.0', id: m.id, error: { code: -32000, message: 'Wearabouts is not running on this computer.' } }); } } }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.argv[2] === '--agent' ? agentPipe(process.argv[3]) : start({ port: Number(process.argv[2]) || 1455 }).catch((e) => { console.error(e.code === 'EADDRINUSE' ? 'Port 1455 is in use. Try: node local/wearabouts.mjs 1456' : e.message); process.exit(1); });
