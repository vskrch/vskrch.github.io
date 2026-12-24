// The local version and its ChatGPT sign-in, against an invented OpenAI that signs its tokens for real.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { start, readStream } from '../local/wearabouts.mjs';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 }), other = generateKeyPairSync('rsa', { modulusLength: 2048 });
const j = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
let ai, url, app, dir, seen = [], mode = {}, n = 0, auth = {};
const jwt = (c, key = privateKey) => { const t = `${j({ alg: 'RS256', kid: 'k1' })}.${j(c)}`; return `${t}.${sign('sha256', Buffer.from(t), key).toString('base64url')}`; };
before(async () => {
  ai = http.createServer(async (req, res) => {
    let t = ''; for await (const c of req) t += c; const u = new URL(req.url, url), out = (s, d) => res.writeHead(s, { 'content-type': 'application/json' }).end(JSON.stringify(d));
    if (u.pathname === '/.well-known/jwks.json') return out(200, { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] });
    if (u.pathname === '/.well-known/openid-configuration') return out(200, { revocation_endpoint: `${url}/revoke` });
    const f = Object.fromEntries(new URLSearchParams(t)); seen.push({ p: u.pathname, f, h: req.headers, t });
    if (u.pathname === '/revoke') return out(200, {});
    if (u.pathname.endsWith('/oauth/token')) {
      if (f.grant_type === 'refresh_token') { await new Promise((r) => setTimeout(r, 50)); return mode.dead ? out(400, { error: 'invalid_grant' }) : out(200, { access_token: `a${++n}`, refresh_token: `r${n}`, expires_in: 3600 }); }
      if (createHash('sha256').update(f.code_verifier).digest('base64url') !== auth.code_challenge) return out(400, { error: 'invalid_grant' });
      return out(200, { access_token: `a${++n}`, refresh_token: `r${n}`, token_type: 'Bearer', expires_in: mode.short ? 10 : 3600, scope: mode.noplan ? 'openid email' : auth.scope, id_token: jwt({ iss: url, aud: f.client_id, sub: 'u1', email: 'me@example.com', nonce: mode.nonce ?? auth.nonce, exp: Date.now() / 1000 + 600 }, mode.forged ? other.privateKey : privateKey) });
    }
    if (u.pathname === '/v1/models') return out(200, { models: [{ slug: 'hidden', visibility: 'hide' }, { slug: 'gpt-x', display_name: 'X', visibility: 'list' }] });
    if (mode.limit) return out(429, { error: { code: 'subscription_sharing_usage_limit_exceeded' } });
    res.writeHead(200, { 'content-type': 'text/event-stream' }); res.write('event: a\ndata: {"type":"response.output_text.delta","delta":"rea'); res.write('dy"}\n\n'); res.end('data: {"type":"response.completed","response":{}}\n\n');
  }); await new Promise((r) => ai.listen(0, '127.0.0.1', r)); url = `http://127.0.0.1:${ai.address().port}`; dir = await mkdtemp(path.join(tmpdir(), 'wb-'));
  app = await start({ port: 0, dir, auth: url, api: `${url}/v1`, log() {} });
});
after(async () => { app.server.close(); app.server.closeAllConnections(); ai.close(); ai.closeAllConnections(); await rm(dir, { recursive: true }); });
const get = async (p, o) => { const r = await fetch(app.base + p, { redirect: 'manual', ...o }); return { s: r.status, l: r.headers.get('location'), d: await r.json().catch(() => null) }; };
const ask = (b = { text: 'hi' }) => get('/chatgpt/ask', { method: 'POST', body: JSON.stringify(b) });
async function login(m = {}) { mode = m; const r = await get('/chatgpt/login'); auth = Object.fromEntries(new URL(r.l).searchParams); return get(`/auth/callback?code=c&state=${auth.state}&client_id=oaiapp_1`); }

test('nothing works before the sign-in', async () => { assert.equal((await ask()).s, 401); assert.deepEqual((await get('/chatgpt/status')).d, { signedIn: false, plan: false, email: '' }); });
test('a forged token, a wrong nonce and an unknown state sign nobody in', async () => {
  assert.equal((await login({ forged: true })).l, '/?chatgpt=failed'); assert.equal((await login({ nonce: 'x' })).l, '/?chatgpt=failed');
  assert.equal((await get('/auth/callback?code=c&state=zzz&client_id=q')).l, '/?chatgpt=expired'); assert.equal((await get('/chatgpt/status')).d.signedIn, false);
});
test('the sign-in asks as OpenAI documents it, and an answer comes from the plan', async () => {
  assert.equal((await login()).l, '/?chatgpt=yes');
  assert.equal(auth.client_id, 'dynamic_agent_client'); assert.equal(auth.agent_name_hint, 'Wearabouts'); assert.match(auth.ext_agent_host_id, /^urn:uuid:/); assert.equal(auth.redirect_uri, `${app.base}/auth/callback`); assert.equal(auth.resource, 'https://api.openai.com/v1');
  const r = await ask({ text: 'hi', images: [{ type: 'image/jpeg', data: 'AAAA' }] }); assert.deepEqual(r.d, { text: 'ready' });
  const b = JSON.parse(seen.at(-1).t); assert.equal(b.model, 'gpt-x'); assert.equal(b.store, false); assert.equal(b.stream, true); assert.equal(b.input[0].content[0].image_url, 'data:image/jpeg;base64,AAAA');
  assert.equal((await stat(path.join(dir, 'chatgpt.json'))).mode & 0o777, 0o600); assert.ok(!JSON.stringify((await get('/chatgpt/status')).d).includes('a1'));
});
test('the next sign-in uses the issued client', async () => { await login({ short: true }); assert.equal(auth.client_id, 'oaiapp_1'); assert.ok(!auth.agent_name_hint); });
test('five questions at once refresh the token one time', async () => { seen = []; const all = await Promise.all([1, 2, 3, 4, 5].map(() => ask({ text: 'x', model: 'gpt-x' }))); assert.ok(all.every((r) => r.s === 200)); assert.equal(seen.filter((x) => x.f.grant_type === 'refresh_token').length, 1); });
test('limit, missing permission and an ended session are said plainly', async () => {
  await login({ limit: true }); let r = await ask(); assert.equal(r.d.error.code, 'rate_limited'); assert.match(r.d.error.message, /settings\/usage/);
  assert.equal((await login({ noplan: true })).l, '/?chatgpt=noplan'); r = await ask(); assert.equal(r.d.error.code, 'not_eligible');
  await login({ short: true }); mode.dead = true; r = await ask(); assert.equal(r.d.error.code, 'not_granted'); assert.equal((await get('/chatgpt/status')).d.signedIn, false);
});
test('other websites, other names and paths outside the app get nothing', async () => {
  assert.equal((await get('/chatgpt/ask', { method: 'POST', body: '{"text":"x"}', headers: { origin: 'https://evil.example' } })).s, 403);
  assert.equal((await get('/chatgpt/status', { headers: { 'sec-fetch-site': 'cross-site' } })).s, 403);
  const raw = (h, p) => new Promise((ok) => http.get({ host: '127.0.0.1', port: app.server.address().port, path: p, headers: { host: h } }, (r) => { r.resume(); ok(r.statusCode); }));
  assert.equal(await raw('evil.example', '/chatgpt/status'), 403); const h = new URL(app.base).host;
  for (const p of ['/../../package.json', '/%2e%2e/%2e%2e/README.md', '/..%2f..%2fREADME.md', '/sw.js']) assert.equal(await raw(h, p), 404, p); assert.equal(await raw(h, '/'), 200);
});
test('sign out ends the session at OpenAI too', async () => { await login(); seen = []; assert.equal((await get('/chatgpt/logout', { method: 'POST', body: '{}' })).d.ok, true); assert.equal(seen.at(-1).p, '/revoke'); assert.ok(!(await readFile(path.join(dir, 'chatgpt.json'), 'utf8')).includes('refresh_token')); });
test('a stream that stops early is not an answer', async () => { await assert.rejects(readStream([Buffer.from('data: {"type":"response.output_text.delta","delta":"half"}\n\n')]), /before the end/); });
test('shop pages: only public addresses, no shop named here', async () => {
  const { isHome, shopGet } = await import('../local/wearabouts.mjs'); for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '169.254.169.254', '172.20.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '0.0.0.0']) assert.ok(isHome(ip), ip); for (const ip of ['1.1.1.1', '172.32.0.1', '2606:4700::1111']) assert.ok(!isHome(ip), ip);
  await assert.rejects(shopGet('https://localhost/', { headers: {}, signal: AbortSignal.timeout(3000) }), /public address/);
  const r = await get('/shop/read', { method: 'POST', body: JSON.stringify({ url: 'https://192.168.1.1/x' }) }); assert.equal(r.s, 422);
});
test('agents on this computer: only with the key, only while the page is open, never for a website', async () => {
  const key = 'k'.repeat(32), rpc = (m, o = {}) => get(`/mcp/${o.key ?? key}`, { method: 'POST', headers: { 'content-type': 'application/json', ...o.headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...m }) }), call = (name, args) => rpc({ method: 'tools/call', params: { name, arguments: args } });
  assert.equal((await rpc({ method: 'tools/list' })).s, 503); const stop = new AbortController(), r = await fetch(`${app.base}/agent/stream?key=${key}`, { signal: stop.signal }), read = r.body.getReader(), dec = new TextDecoder(); await read.read();
  assert.equal((await rpc({ method: 'tools/list' }, { key: 'x'.repeat(32) })).s, 401); assert.equal((await rpc({ method: 'tools/list' }, { headers: { origin: 'https://evil.example' } })).s, 403); assert.equal((await get(`/agent/stream?key=${key}`, { headers: { 'sec-fetch-site': 'cross-site' } })).s, 403);
  const names = (await rpc({ method: 'tools/list' })).d.result.tools.map((x) => x.name); assert.ok(names.includes('plan_days') && names.includes('get_closet'));
  const wait = call('show_outfit', { item_ids: ['1'] }); let t = ''; while (!t.includes('data:')) t += dec.decode((await read.read()).value); const c = JSON.parse(t.split('data: ')[1]); assert.equal(c.name, 'show_outfit'); await get('/agent/done', { method: 'POST', body: JSON.stringify({ id: c.id, result: { shown: ['Shirt'] } }) }); assert.deepEqual((await wait).d.result.structuredContent, { shown: ['Shirt'] });
  const w2 = call('show_outfit', { item_ids: ['1'] }); await read.read(); stop.abort(); const e = (await w2).d.result; assert.equal(e.isError, true); assert.match(e.content[0].text, /closed/);
});
