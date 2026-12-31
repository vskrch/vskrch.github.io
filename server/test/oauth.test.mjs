// Signing in from AI apps (OAuth 2.1), the outfit card and try_outfit. Run in server/: npm test.
// Everything goes through createServer(...).fetch at one public origin, with a real Postgres (TEST_DATABASE_URL or a temporary one).
// Time is moved with env.NOW, a function that gives milliseconds and is used for every expiry of OAuth. No real AI service is asked.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
import { ADMIN, free, settings } from './boot.mjs';

const O = 'https://wear.example', CB = 'https://app.example/callback', PAGES = 'https://vskrch.github.io';
const ROOT = new URL('../../', import.meta.url);
const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;
const PRM = `${O}/.well-known/oauth-protected-resource/mcp`;

// ---------- the database ----------

const outside = process.env.TEST_DATABASE_URL;
let base = outside, embedded, dir; const made = [];
before(async () => {
  if (outside) return;
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  dir = await mkdtemp(path.join(tmpdir(), 'gf-oauth-pg-')); const port = await free(); let log = '';
  embedded = new EmbeddedPostgres({ databaseDir: path.join(dir, 'data'), user: 'postgres', password: 'pw', port, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-c', 'max_connections=300'], onLog: (m) => { log += m; }, onError: (m) => { log += m; } });
  try { await embedded.initialise(); await embedded.start(); } catch (e) { throw new Error(`Postgres did not start: ${e?.message ?? e}\n${log}`); }
  base = `postgres://postgres:pw@127.0.0.1:${port}/postgres`;
});
after(async () => {
  try {
    if (outside) for (const name of made) await sql(base, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    else await embedded?.stop();
  } finally { if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5 }); }
});
async function sql(url, text, values) { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(text, values)).rows; } finally { await c.end(); } }
async function database() {
  const name = `gf_o_${randomBytes(6).toString('hex')}`; await sql(base, `CREATE DATABASE ${name}`); made.push(name);
  const u = new URL(base); u.pathname = `/${name}`; return u.href;
}

// ---------- servers and requests ----------

function talk(app) {
  const call = async (at, { method, bearer, json, form, raw, headers = {} } = {}) => {
    const body = json ? JSON.stringify(json) : form ? new URLSearchParams(Object.entries(form).filter(([, v]) => v !== undefined)).toString() : raw;
    const r = await app.fetch(new Request(at.startsWith('http') ? at : O + at, { method: method ?? (body !== undefined ? 'POST' : 'GET'), body, redirect: 'manual',
      headers: { ...(json ? { 'content-type': 'application/json' } : {}), ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...(bearer ? { authorization: `Bearer ${bearer}` } : {}), ...headers } }));
    const text = await r.text(); let d = null; try { d = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, head: r.headers, text, d };
  };
  return { call, app };
}
// servers on one database with one clock, as several Vercel instances
async function cluster({ n = 1, url, env = {} } = {}) {
  const { createServer } = await import('../src/node.mjs');
  const clock = { add: 0 }, at = url ?? await database(), apps = [];
  for (let i = 0; i < n; i++) apps.push(await createServer({ env: { ...settings('http://127.0.0.1:1'), NOW: () => Date.now() + clock.add, ...env }, connectionString: at, max: 5 }));
  return { all: apps.map(talk), apps, url: at, clock, move: (ms) => { clock.add += ms; }, stop: () => Promise.all(apps.map((a) => a.close())) };
}
async function world(run, o) { const c = await cluster(o); try { await run(c.all[0], c); } finally { await c.stop(); } }

let names = 0;
async function person(s, name = `p${++names}`) { const r = await s.call('/admin/people', { bearer: ADMIN, json: { name, monthly: 1 } }); assert.equal(r.status, 200, r.text); return r.d; }
async function register(s, meta = {}) {
  const r = await s.call('/oauth/register', { json: { client_name: 'Test app', redirect_uris: [CB], token_endpoint_auth_method: 'none', ...meta } });
  assert.equal(r.status, 201, r.text); return r.d;
}
function pkce() { const verifier = randomBytes(32).toString('base64url'); return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') }; }
// the address that an app opens. A value of undefined leaves the parameter out
function authorizeUrl(client, over = {}) {
  const u = new URL(`${O}/oauth/v1.0/authorize`);
  const all = { response_type: 'code', client_id: client.client_id, redirect_uri: client.redirect_uris?.[0], code_challenge_method: 'S256', state: 'st-1 &=?', scope: 'closet offline_access', resource: `${O}/mcp`, ...over };
  for (const [k, v] of Object.entries(all)) if (v !== undefined) u.searchParams.set(k, v);
  return u.href;
}
async function start(s, client, over = {}) {
  const p = pkce(), redirect = 'redirect_uri' in over ? over.redirect_uri : client.redirect_uris[0];
  const r = await s.call(authorizeUrl(client, { code_challenge: p.challenge, ...over }));
  assert.equal(r.status, 302, r.text); const to = new URL(r.head.get('location'));
  assert.equal(to.origin, O); assert.equal(to.pathname, '/'); const id = to.searchParams.get('connect'); assert.ok(id?.length >= 16, `no random request id in ${to}`);
  return { id, redirect, verifier: p.verifier, challenge: p.challenge, resource: 'resource' in over ? over.resource : `${O}/mcp`, state: 'state' in over ? over.state : 'st-1 &=?' };
}
const decide = (s, who, id, allow = true) => s.call(`/v1/oauth/request/${id}`, { bearer: who?.code, json: { allow } });
async function approve(s, who, req) {
  const r = await decide(s, who, req.id); assert.equal(r.status, 200, r.text); const to = new URL(r.d.redirect);
  assert.equal(to.searchParams.get('state'), req.state ?? null); assert.equal(to.searchParams.get('iss'), O); assert.equal(to.searchParams.get('error'), null);
  const code = to.searchParams.get('code'); assert.ok(code?.length >= 20, `no code in ${to}`); return code;
}
// the token endpoint, signed in as the client was registered
function token(s, client, form, path = '/oauth/token') {
  const m = client.token_endpoint_auth_method;
  if (m === 'client_secret_basic') return s.call(path, { form, headers: { authorization: `Basic ${Buffer.from(`${encodeURIComponent(client.client_id)}:${encodeURIComponent(client.client_secret)}`).toString('base64')}` } });
  return s.call(path, { form: { client_id: client.client_id, ...(m === 'client_secret_post' ? { client_secret: client.client_secret } : {}), ...form } });
}
const exchange = (s, client, req, code, over = {}) => token(s, client, { grant_type: 'authorization_code', code, redirect_uri: req.redirect, code_verifier: req.verifier, resource: req.resource, ...over });
const refresh = (s, client, refresh_token, over = {}) => token(s, client, { grant_type: 'refresh_token', refresh_token, ...over });
const revoke = (s, client, t) => token(s, client, { token: t }, '/oauth/revoke');
async function codeFor(s, who, client, over) { const req = await start(s, client, over); return { req, code: await approve(s, who, req) }; }
function pair(r) {
  assert.equal(r.status, 200, r.text); assert.match(r.d.token_type, /^bearer$/i); assert.strictEqual(r.d.expires_in, 3600); assert.match(r.head.get('cache-control'), /no-store/);
  assert.ok(r.d.access_token?.length >= 32 && r.d.refresh_token?.length >= 32 && r.d.access_token !== r.d.refresh_token, r.text); return r.d;
}
// the whole way for one app of one person
async function connect(s, who, meta, over) { const client = await register(s, meta), { req, code } = await codeFor(s, who, client, over); return { client, req, code, ...pair(await exchange(s, client, req, code)) }; }
function refused(r, error, status = 400) {
  assert.equal(r.status, status, r.text); assert.ok([error].flat().includes(r.d?.error), `error ${[error].flat().join('/')} expected, got ${r.text}`);
  assert.match(r.head.get('cache-control'), /no-store/); assert.ok(!r.d.access_token && !r.d.refresh_token);
}
const mcp = (s, bearer, method = 'tools/list', params = {}, o = {}) => s.call('/mcp', { bearer, json: { jsonrpc: '2.0', id: 1, method, params }, ...o });
const status = async (s, bearer) => (await mcp(s, bearer)).status;
const tool = async (s, bearer, name, args = {}) => { const r = await mcp(s, bearer, 'tools/call', { name, arguments: args }); assert.equal(r.status, 200, r.text); return r.d.result; };
function challenge(r, sent) {
  assert.equal(r.status, 401, r.text); const h = r.head.get('www-authenticate') ?? '';
  assert.match(h, /^Bearer /); assert.ok(h.includes(`resource_metadata="${PRM}"`), h); assert.ok(h.includes('scope="closet"'), h);
  assert.equal(h.includes('error="invalid_token"'), sent, h);
}
const PIECES = [
  { id: 'top1', kind: 'top', name: 'Navy sweater', hem: 'hip', sleeve: 'long', colours: [{ n: 'x', hex: '#1f2a44' }], status: 'view' },
  { id: 'jeans1', kind: 'trousers', name: 'Blue jeans', hem: 'full', colours: [{ n: 'x', hex: '#2b3a55' }], status: 'view' },
  { id: 'jeans2', kind: 'trousers', name: 'Black jeans', hem: 'ankle', colours: [{ n: 'x', hex: '#111111' }], status: 'view' },
  { id: 'jeansW', kind: 'trousers', name: 'Washing jeans', hem: 'full', colours: [{ n: 'x', hex: '#222222' }], status: 'view', wash: true },
  { id: 'jeansS', kind: 'trousers', name: 'Stored jeans', hem: 'full', colours: [{ n: 'x', hex: '#333333' }], status: 'storage' },
  { id: 'jeansC', kind: 'trousers', name: 'Wished jeans', hem: 'full', colours: [{ n: 'x', hex: '#444444' }], status: 'consider' },
  { id: 'topC', kind: 'top', name: 'Wished shirt', hem: 'hip', sleeve: 'short', colours: [{ n: 'x', hex: '#555555' }], status: 'consider' },
  ...Array.from({ length: 14 }, (_, i) => ({ id: `t${i}`, kind: 'top', name: `Shirt ${i}`, hem: 'hip', sleeve: 'short', colours: [{ n: 'x', hex: '#777777' }], status: 'view' })),
];
async function closet(s, who, pieces = PIECES) { const r = await s.call('/v1/closet', { method: 'PUT', bearer: who.code, json: { rev: 0, profile: { v: 3, units: 'cm', me: { sex: 'm', pieces } }, pics: [] } }); assert.equal(r.status, 200, r.text); }
const tally = (list) => list.reduce((t, r) => ({ ...t, [r.status]: (t[r.status] ?? 0) + 1 }), {});

describe('OAuth: AI apps connect by signing in', { concurrency: true }, () => {
  test('the discovery documents name this origin and only what the server can do', () => world(async (s) => {
    for (const p of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp']) {
      const r = await s.call(p); assert.equal(r.status, 200, p);
      assert.deepEqual(r.d, { resource: `${O}/mcp`, authorization_servers: [O], scopes_supported: ['closet', 'offline_access'], bearer_methods_supported: ['header'], resource_name: 'Wearabouts' }, p);
    }
    for (const p of ['/.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server/mcp']) {
      const r = await s.call(p); assert.equal(r.status, 200, p); const d = r.d;
      assert.equal(d.issuer, O); assert.equal(d.authorization_endpoint, `${O}/oauth/v1.0/authorize`); assert.equal(d.token_endpoint, `${O}/oauth/token`);
      assert.equal(d.registration_endpoint, `${O}/oauth/register`); assert.equal(d.revocation_endpoint, `${O}/oauth/revoke`);
      assert.deepEqual(d.response_types_supported ?? d.response_types, ['code']); assert.deepEqual(d.grant_types_supported ?? d.grant_types, ['authorization_code', 'refresh_token']);
      assert.deepEqual(d.code_challenge_methods_supported, ['S256']); assert.deepEqual(d.token_endpoint_auth_methods_supported, ['none', 'client_secret_post', 'client_secret_basic']);
      assert.strictEqual(d.authorization_response_iss_parameter_supported, true); assert.deepEqual(d.scopes_supported, ['closet', 'offline_access']);
      assert.ok(!d.client_id_metadata_document_supported);
    }
  }));

  test('/mcp without a good credential says where to sign in', () => world(async (s) => {
    const who = await person(s);
    challenge(await mcp(s, undefined), false);
    for (const bad of ['nonsense', who.code, ADMIN]) challenge(await mcp(s, bad), true);
    const get = await s.call('/mcp'); assert.equal(get.status, 405);
    assert.equal((await s.call('/mcp/nonsense', { json: { jsonrpc: '2.0', id: 1, method: 'tools/list' } })).status, 401);
  }));

  test('register, authorize, approve, token, use, refresh, revoke', () => world(async (s) => {
    const who = await person(s); await closet(s, who);
    const reg = await s.call('/oauth/register', { json: { client_name: 'My AI', redirect_uris: [CB], token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'] } });
    assert.equal(reg.status, 201, reg.text); const client = reg.d;
    assert.ok(client.client_id.length >= 16); assert.equal(client.client_secret, undefined); assert.deepEqual(client.redirect_uris, [CB]); assert.equal(client.client_name, 'My AI'); assert.equal(client.token_endpoint_auth_method, 'none');
    assert.notEqual((await register(s)).client_id, client.client_id);
    const req = await start(s, client);
    const info = await s.call(`/v1/oauth/request/${req.id}`, { bearer: who.code }); assert.equal(info.status, 200, info.text); assert.deepEqual(info.d, { client: 'My AI', host: 'app.example', known: '' });
    const done = await decide(s, who, req.id); assert.equal(done.status, 200, done.text); const to = new URL(done.d.redirect);
    assert.equal(to.origin + to.pathname, CB); assert.equal(to.searchParams.get('state'), 'st-1 &=?'); assert.equal(to.searchParams.get('iss'), O);
    assert.equal((await s.call(`/v1/oauth/request/${req.id}`, { bearer: who.code })).status, 404, 'a used request is gone');
    const again = await decide(s, who, req.id); assert.equal(again.status, 404, again.text); assert.equal(again.d?.redirect, undefined);
    const first = pair(await exchange(s, client, req, to.searchParams.get('code')));
    const list = await mcp(s, first.access_token); assert.equal(list.status, 200, list.text); const have = list.d.result.tools.map((t) => t.name);
    for (const n of ['get_closet', 'get_forecast', 'save_outfit', 'add_clothes', 'pick_for_me', 'try_outfit', 'get_requests', 'close_request']) assert.ok(have.includes(n), n);
    assert.equal(have.length, 8);
    assert.equal((await tool(s, first.access_token, 'get_closet')).structuredContent.items[0].name, 'Navy sweater');
    const second = pair(await refresh(s, client, first.refresh_token));
    assert.notEqual(second.access_token, first.access_token); assert.notEqual(second.refresh_token, first.refresh_token);
    assert.equal(await status(s, second.access_token), 200);
    const off = await revoke(s, client, second.refresh_token); assert.equal(off.status, 200, off.text);
    challenge(await mcp(s, second.access_token), true); assert.equal(await status(s, first.access_token), 401);
    refused(await refresh(s, client, second.refresh_token), 'invalid_grant');
    assert.equal((await revoke(s, client, second.refresh_token)).status, 200); assert.equal((await revoke(s, client, 'never-was')).status, 200);
  }));

  test('revoking the access token ends the grant too, and no app can end the grant of another', () => world(async (s) => {
    const who = await person(s), a = await connect(s, who), other = await register(s);
    assert.equal((await revoke(s, other, a.access_token)).status < 500, true); assert.equal((await revoke(s, other, a.refresh_token)).status < 500, true);
    assert.equal(await status(s, a.access_token), 200, 'the grant of another app stays');
    assert.equal((await revoke(s, a.client, a.access_token)).status, 200);
    assert.equal(await status(s, a.access_token), 401); refused(await refresh(s, a.client, a.refresh_token), 'invalid_grant');
  }));

  test('a loopback app may use another port, a query in its address stays, resource and state may be left out', () => world(async (s) => {
    const who = await person(s);
    for (const [registered, used] of [['http://127.0.0.1:1111/cb', 'http://127.0.0.1:2222/cb'], ['http://[::1]:1111/cb', 'http://[::1]:2222/cb'], ['http://localhost/cb', 'http://localhost:4567/cb']]) {
      const client = await register(s, { redirect_uris: [registered] }), req = await start(s, client, { redirect_uri: used });
      const done = await decide(s, who, req.id); assert.ok(done.d.redirect.startsWith(`${used}?`), done.text);
      pair(await exchange(s, client, req, new URL(done.d.redirect).searchParams.get('code')));
    }
    const client = await register(s, { redirect_uris: ['https://app.example/cb?keep=1'] }), req = await start(s, client, { state: undefined, resource: undefined, scope: 'closet offline_access something-else' });
    const done = await decide(s, who, req.id), to = new URL(done.d.redirect);
    assert.equal(to.searchParams.get('keep'), '1'); assert.equal(to.searchParams.has('state'), false);
    const t = pair(await exchange(s, client, req, to.searchParams.get('code'))); assert.equal(await status(s, t.access_token), 200);
  }));

  test('a wrong client or redirect address gets a plain 400 and never a redirect', () => world(async (s) => {
    const client = await register(s), loop = await register(s, { redirect_uris: ['http://127.0.0.1:1111/cb'] }), p = pkce();
    const cases = [
      [client, { client_id: 'nobody' }], [client, { client_id: undefined }], [client, { redirect_uri: undefined }],
      ...[`${CB}/`, `${CB}2`, `${CB}?x=1`, `${CB}#f`, 'https://app.example/Callback', 'http://app.example/callback', 'https://app.example:444/callback', 'https://app.example.evil.example/callback', 'https://evil.example/callback', 'javascript:alert(1)'].map((redirect_uri) => [client, { redirect_uri }]),
      ...['http://127.0.0.1:1111/other', 'http://localhost:1111/cb', 'https://127.0.0.1:1111/cb', 'http://127.0.0.1.evil.example:1111/cb'].map((redirect_uri) => [loop, { redirect_uri }]),
    ];
    for (const [c, over] of cases) for (const extra of [{}, { response_type: 'token' }]) { // also when something else is wrong too
      const r = await s.call(authorizeUrl(c, { code_challenge: p.challenge, ...over, ...extra })), what = JSON.stringify({ ...over, ...extra });
      assert.equal(r.status, 400, what); assert.equal(r.head.get('location'), null, what); assert.match(r.head.get('content-type'), /^text\/plain/, what);
    }
  }));

  test('other mistakes go back to the app with error, state and iss; PKCE with S256 is required', () => world(async (s) => {
    const client = await register(s), p = pkce();
    const cases = [
      [{ response_type: 'token' }, ['unsupported_response_type']], [{ response_type: undefined }, ['invalid_request', 'unsupported_response_type']],
      [{ code_challenge: undefined }, ['invalid_request']], [{ code_challenge: '' }, ['invalid_request']],
      [{ code_challenge_method: 'plain' }, ['invalid_request']], [{ code_challenge_method: undefined }, ['invalid_request']],
      [{ resource: 'https://evil.example/mcp' }, ['invalid_target']], [{ resource: O }, ['invalid_target']], [{ resource: `${O}/mcp/x` }, ['invalid_target']],
    ];
    for (const [over, errors] of cases) {
      const r = await s.call(authorizeUrl(client, { code_challenge: p.challenge, ...over })), what = JSON.stringify(over);
      assert.ok([302, 303].includes(r.status), `${what}: ${r.status}`); const to = new URL(r.head.get('location'));
      assert.equal(to.origin + to.pathname, CB, what); assert.ok(errors.includes(to.searchParams.get('error')), `${what}: ${to}`);
      assert.equal(to.searchParams.get('state'), 'st-1 &=?'); assert.equal(to.searchParams.get('iss'), O);
      assert.equal(to.searchParams.has('code'), false); assert.equal(to.searchParams.has('connect'), false);
    }
  }));

  test('a code is bound to its client, redirect address, PKCE verifier and resource', () => world(async (s) => {
    const who = await person(s), client = await register(s, { redirect_uris: [CB, 'https://app.example/two'] }), other = await register(s);
    const bad = async (over, errors = 'invalid_grant', as = client) => { const { req, code } = await codeFor(s, who, client); refused(await exchange(s, as, req, code, typeof over === 'function' ? over(req) : over), errors); };
    await bad({ code_verifier: undefined }, ['invalid_grant', 'invalid_request']);
    await bad({ code_verifier: '' }, ['invalid_grant', 'invalid_request']);
    await bad({ code_verifier: pkce().verifier });
    await bad((req) => ({ code_verifier: req.challenge })); // the "plain" method
    await bad({ redirect_uri: 'https://app.example/two' });
    await bad({ redirect_uri: undefined }, ['invalid_grant', 'invalid_request']);
    await bad({ resource: 'https://evil.example/mcp' }, ['invalid_target', 'invalid_grant']);
    await bad({}, 'invalid_grant', other);
    await bad({ code: 'never-was' });
    await bad({ code: undefined }, ['invalid_request', 'invalid_grant']);
    await bad({ grant_type: 'password' }, 'unsupported_grant_type');
    await bad({ grant_type: 'client_credentials' }, 'unsupported_grant_type');
    const { req, code } = await codeFor(s, who, client);
    const unknown = await exchange(s, { client_id: 'nobody' }, req, code); assert.ok([400, 401].includes(unknown.status)); assert.equal(unknown.d.error, 'invalid_client');
  }));

  test('a refresh token is bound to its client and to the resource', () => world(async (s) => {
    const who = await person(s), a = await connect(s, who), other = await register(s);
    refused(await refresh(s, other, a.refresh_token), 'invalid_grant');
    refused(await refresh(s, a.client, a.refresh_token, { resource: 'https://evil.example/mcp' }), ['invalid_target', 'invalid_grant']);
    refused(await refresh(s, a.client, undefined), ['invalid_request', 'invalid_grant']);
    refused(await refresh(s, a.client, 'never-was'), 'invalid_grant');
    refused(await refresh(s, a.client, a.access_token), 'invalid_grant');
  }));

  test('the request waits 10 minutes, the code 60 seconds', () => world(async (s, c) => {
    const who = await person(s), client = await register(s);
    const late = await start(s, client), soon = await start(s, client);
    c.move(9 * MIN);
    assert.equal((await s.call(`/v1/oauth/request/${soon.id}`, { bearer: who.code })).status, 200); const code = await approve(s, who, soon);
    c.move(50e3); pair(await exchange(s, client, soon, code));
    c.move(2 * MIN);
    assert.equal((await s.call(`/v1/oauth/request/${late.id}`, { bearer: who.code })).status, 404);
    const no = await decide(s, who, late.id); assert.equal(no.status, 404, no.text); assert.equal(no.d?.redirect, undefined);
    const old = await codeFor(s, who, client); c.move(70e3); refused(await exchange(s, client, old.req, old.code), 'invalid_grant');
  }));

  test('an access token works 1 hour, a refresh token 60 days from its last use', () => world(async (s, c) => {
    const who = await person(s), a = await connect(s, who);
    c.move(59 * MIN); assert.equal(await status(s, a.access_token), 200);
    c.move(2 * MIN); challenge(await mcp(s, a.access_token), true);
    c.move(59 * DAY); const b = pair(await refresh(s, a.client, a.refresh_token)); assert.equal(await status(s, b.access_token), 200);
    c.move(59 * DAY); const d = pair(await refresh(s, a.client, b.refresh_token)); // 118 days after signing in
    c.move(61 * DAY); refused(await refresh(s, a.client, d.refresh_token), 'invalid_grant'); assert.equal(await status(s, d.access_token), 401);
  }));

  test('the person says no; an answer that is not true gives no code', () => world(async (s) => {
    const who = await person(s), client = await register(s), req = await start(s, client);
    const r = await decide(s, who, req.id, false); assert.equal(r.status, 200, r.text); const to = new URL(r.d.redirect);
    assert.equal(to.origin + to.pathname, CB); assert.equal(to.searchParams.get('error'), 'access_denied'); assert.equal(to.searchParams.get('state'), 'st-1 &=?'); assert.equal(to.searchParams.get('iss'), O); assert.equal(to.searchParams.has('code'), false);
    assert.equal((await s.call(`/v1/oauth/request/${req.id}`, { bearer: who.code })).status, 404);
    assert.equal((await decide(s, who, req.id, true)).status, 404, 'no cannot be turned into yes');
    for (const json of [{}, { allow: 'true' }, { allow: 'false' }, { allow: 1 }, { allow: null }]) {
      const q = await start(s, client), x = await s.call(`/v1/oauth/request/${q.id}`, { bearer: who.code, json });
      assert.ok(x.status < 500, x.text); assert.ok(!x.d?.redirect || !new URL(x.d.redirect).searchParams.has('code'), `${JSON.stringify(json)} gave ${x.text}`);
    }
    for (const id of ['never-was', '%zz']) { assert.equal((await s.call(`/v1/oauth/request/${id}`, { bearer: who.code })).status, 404); assert.equal((await decide(s, who, id)).status, 404); }
  }));

  test('only the person with their access code can see or answer a request', () => world(async (s) => {
    const who = await person(s), key = (await s.call('/v1/connector', { bearer: who.code, json: {} })).d.key, a = await connect(s, who), req = await start(s, a.client);
    for (const bearer of [undefined, 'wrong', ADMIN, key, a.access_token, a.refresh_token]) {
      const get = await s.call(`/v1/oauth/request/${req.id}`, { bearer }); assert.equal(get.status, 401, get.text); assert.equal(get.d?.client, undefined);
      const post = await s.call(`/v1/oauth/request/${req.id}`, { bearer, json: { allow: true } }); assert.equal(post.status, 401, post.text); assert.equal(post.d?.redirect, undefined);
    }
    await approve(s, who, req); // none of the above used it up
  }));

  test('a token or a connector key opens neither /v1/* nor /admin/*, and each token only its own door', () => world(async (s) => {
    const who = await person(s), key = (await s.call('/v1/connector', { bearer: who.code, json: {} })).d.key, a = await connect(s, who);
    for (const bearer of [a.access_token, a.refresh_token, key]) {
      for (const [p, o] of [['/v1/me', {}], ['/v1/closet', {}], ['/v1/connector', {}], ['/v1/inbox', {}], ['/v1/ai', { json: { text: 'x' } }], ['/v1/connector', { method: 'DELETE' }], ['/admin/people', {}]]) {
        assert.equal((await s.call(p, { bearer, ...o })).status, 401, `${o.method ?? ''} ${p}`);
      }
    }
    assert.equal(await status(s, a.refresh_token), 401);
    assert.equal((await s.call(`/mcp/${a.access_token}`, { json: { jsonrpc: '2.0', id: 1, method: 'tools/list' } })).status, 401, 'tokens go in the header only');
    assert.equal(await status(s, key), 200, 'the key connector still works'); assert.equal((await s.call(`/mcp/${key}`, { json: { jsonrpc: '2.0', id: 1, method: 'tools/list' } })).status, 200);
  }));

  test('a token reaches only the closet of the person who approved', () => world(async (s) => {
    const ann = await person(s), bob = await person(s); await closet(s, ann, [{ ...PIECES[0], name: 'Ann sweater' }]); await closet(s, bob, [{ ...PIECES[0], name: 'Bob sweater' }]);
    const client = await register(s);
    for (const [who, name] of [[ann, 'Ann sweater'], [bob, 'Bob sweater']]) {
      const { req, code } = await codeFor(s, who, client), t = pair(await exchange(s, client, req, code));
      assert.deepEqual((await tool(s, t.access_token, 'get_closet')).structuredContent.items.map((i) => i.name), [name]);
    }
  }));

  test('a code used a second time ends the whole grant', () => world(async (s) => {
    const who = await person(s), a = await connect(s, who);
    refused(await exchange(s, a.client, a.req, a.code), 'invalid_grant');
    assert.equal(await status(s, a.access_token), 401); refused(await refresh(s, a.client, a.refresh_token), 'invalid_grant');
  }));

  test('a repeated refresh within 60 seconds is a network retry and gets a fresh pair', () => world(async (s, c) => {
    const who = await person(s), a = await connect(s, who), b = pair(await refresh(s, a.client, a.refresh_token));
    c.move(50e3); const again = pair(await refresh(s, a.client, a.refresh_token));
    assert.notEqual(again.refresh_token, a.refresh_token); assert.notEqual(again.refresh_token, b.refresh_token); assert.notEqual(again.access_token, b.access_token);
    assert.equal(await status(s, again.access_token), 200); pair(await refresh(s, a.client, again.refresh_token));
  }));

  test('an old refresh token that comes back after 60 seconds ends the whole grant', () => world(async (s, c) => {
    const who = await person(s), a = await connect(s, who), b = pair(await refresh(s, a.client, a.refresh_token));
    c.move(70e3); refused(await refresh(s, a.client, a.refresh_token), 'invalid_grant');
    refused(await refresh(s, a.client, b.refresh_token), 'invalid_grant'); assert.equal(await status(s, b.access_token), 401);
    // and a token from two turns back, however fresh the newest one is
    const d = await connect(s, who), e = pair(await refresh(s, d.client, d.refresh_token)); c.move(70e3);
    const f = pair(await refresh(s, d.client, e.refresh_token)); refused(await refresh(s, d.client, d.refresh_token), 'invalid_grant');
    assert.equal(await status(s, f.access_token), 401); refused(await refresh(s, d.client, f.refresh_token), 'invalid_grant');
  }));

  test('many answers, code exchanges and refreshes at once over two instances', () => world(async (_, c) => {
    const [a, b] = c.all, who = await person(a), client = await register(a);
    for (let round = 0; round < 3; round++) {
      const req = await start(a, client), said = await Promise.all(Array.from({ length: 8 }, (__, i) => decide(i % 2 ? a : b, who, req.id, true)));
      const won = said.filter((r) => r.status === 200); assert.equal(won.length, 1, JSON.stringify(tally(said))); assert.ok(said.every((r) => r.status === 200 || r.status === 404), JSON.stringify(tally(said)));
      const code = new URL(won[0].d.redirect).searchParams.get('code'), got = await Promise.all(Array.from({ length: 8 }, (__, i) => exchange(i % 2 ? a : b, client, req, code)));
      assert.equal(got.filter((r) => r.status === 200).length, 1, JSON.stringify(tally(got))); assert.ok(got.every((r) => r.status === 200 || r.d?.error === 'invalid_grant'), JSON.stringify(tally(got)));
    }
    const t = await connect(a, who), fresh = await Promise.all(Array.from({ length: 6 }, (__, i) => refresh(i % 2 ? a : b, t.client, t.refresh_token)));
    assert.deepEqual(tally(fresh), { 200: 6 });
    const next = []; for (const r of fresh) next.push((await refresh(b, t.client, r.d.refresh_token)).status); assert.ok(next.includes(200), `the grant lives on: ${next}`);
  }, { n: 2 }));

  test('a client with a secret must give it, in the way it registered', () => world(async (s) => {
    const who = await person(s);
    for (const method of ['client_secret_post', 'client_secret_basic']) {
      const client = await register(s, { token_endpoint_auth_method: method }); assert.ok(client.client_secret?.length >= 32, method); assert.equal(client.token_endpoint_auth_method, method); assert.strictEqual(client.client_secret_expires_at, 0);
      const { req, code } = await codeFor(s, who, client), open = { client_id: client.client_id };
      for (const as of [open, { ...client, client_secret: 'wrong' }, { ...client, client_secret: '' }]) {
        const r = await exchange(s, as, req, code); refused(r, 'invalid_client', 401);
        if (as.token_endpoint_auth_method === 'client_secret_basic') assert.match(r.head.get('www-authenticate') ?? '', /^Basic/);
      }
      const t = pair(await exchange(s, client, req, code));
      refused(await refresh(s, open, t.refresh_token), 'invalid_client', 401);
      const off = await revoke(s, { ...client, client_secret: 'wrong' }, t.refresh_token); assert.equal(off.status, 401, off.text); assert.equal(off.d.error, 'invalid_client');
      assert.equal((await revoke(s, open, t.refresh_token)).status, 401); assert.equal(await status(s, t.access_token), 200);
      const u = pair(await refresh(s, client, t.refresh_token)); assert.equal((await revoke(s, client, u.refresh_token)).status, 200); assert.equal(await status(s, u.access_token), 401);
    }
    assert.equal((await register(s, { token_endpoint_auth_method: undefined })).client_secret, undefined, 'a secret only when a secret method is asked');
  }));

  test('registration takes only safe redirect addresses, a short name and a small body', () => world(async (s) => {
    const post = (json) => s.call('/oauth/register', { json });
    const badUris = [undefined, [], 'https://a.example/cb', [42], [null], [''], ['not a url'], ['http://app.example/cb'], ['http://127.0.0.1.evil.example/cb'], ['http://localhost.evil.example/cb'], ['http://192.168.1.5/cb'], ['https://a.example/cb#x'], ['https://a.example/cb#'], ['https://user:pw@a.example/cb'], ['https://user@a.example/cb'], ['javascript:alert(1)'], ['data:text/html,x'], ['ftp://a.example/cb'], [CB, 'http://app.example/cb'], Array.from({ length: 11 }, (_, i) => `https://a.example/${i}`)];
    for (const redirect_uris of badUris) {
      const r = await post({ client_name: 'x', redirect_uris }); assert.equal(r.status, 400, `${JSON.stringify(redirect_uris)}: ${r.text}`);
      assert.ok(['invalid_redirect_uri', 'invalid_client_metadata'].includes(r.d?.error), r.text); assert.equal(r.d.client_id, undefined);
    }
    for (const raw of ['not json', 'null', '"x"', '']) { const r = await s.call('/oauth/register', { raw, headers: { 'content-type': 'application/json' } }); assert.equal(r.status, 400, raw); assert.equal(r.d.error, 'invalid_client_metadata', raw); }
    const big = await post({ client_name: 'x'.repeat(11000), redirect_uris: [CB] }); assert.ok([400, 413].includes(big.status), String(big.status)); assert.equal(big.d?.client_id, undefined);
    await register(s, { redirect_uris: Array.from({ length: 10 }, (_, i) => `https://a.example/${i}`) });
    await register(s, { redirect_uris: ['http://127.0.0.1:1/cb', 'http://[::1]/cb', 'http://localhost:5/cb'] });
    const long = await register(s, { client_name: `A\u0000B\n${'n'.repeat(200)}` }); assert.ok(long.client_name.length <= 60 && long.client_name.length > 40, long.client_name); assert.ok(!/[\u0000-\u001f]/.test(long.client_name));
    const who = await person(s), req = await start(s, long); assert.equal((await s.call(`/v1/oauth/request/${req.id}`, { bearer: who.code })).d.client, long.client_name);
  }));

  test('at most 60 registrations a minute, over all instances', () => world(async (_, c) => {
    const [a, b] = c.all, all = await Promise.all(Array.from({ length: 70 }, (__, i) => (i % 2 ? a : b).call('/oauth/register', { json: { redirect_uris: [CB] } })));
    assert.deepEqual(tally(all), { 201: 60, 429: 10 });
  }, { n: 2 }));

  test('a client without a grant is forgotten after 30 days, one with a grant stays', () => world(async (s, c) => {
    const who = await person(s), used = await connect(s, who), unused = await register(s), p = pkce();
    const opens = async (client) => (await s.call(authorizeUrl(client, { code_challenge: p.challenge }))).status;
    c.move(29 * DAY); await register(s); assert.equal(await opens(unused), 302);
    c.move(2 * DAY); await register(s); assert.equal(await opens(unused), 400); assert.equal(await opens(used.client), 302);
    pair(await refresh(s, used.client, used.refresh_token));
  }));

  test('metadata, token, register and revoke answer any origin; all other routes keep the origin rule', () => world(async (s) => {
    const who = await person(s), origin = 'https://evil.example';
    const open = ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server/mcp', '/oauth/token', '/oauth/register', '/oauth/revoke'];
    for (const p of open) {
      const pre = await s.call(p, { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type' } });
      assert.ok([200, 204].includes(pre.status), `${p}: ${pre.status}`); assert.equal(pre.head.get('access-control-allow-origin'), '*', p); assert.equal(pre.head.get('access-control-allow-credentials'), null);
      const allow = pre.head.get('access-control-allow-headers') ?? ''; if (p.startsWith('/oauth/')) { assert.match(allow, /authorization/i, p); assert.match(allow, /content-type/i, p); }
    }
    const answers = [await s.call(open[1], { headers: { origin } }), await s.call(open[2], { headers: { origin } }), await s.call('/oauth/register', { json: { redirect_uris: [CB] }, headers: { origin } }), await s.call('/oauth/token', { form: { grant_type: 'refresh_token' }, headers: { origin } }), await s.call('/oauth/revoke', { form: { token: 'x' }, headers: { origin } })];
    assert.deepEqual(answers.slice(0, 3).map((r) => r.status), [200, 200, 201]);
    for (const r of answers) { assert.notEqual(r.status, 403, r.text); assert.equal(r.head.get('access-control-allow-origin'), '*'); assert.equal(r.head.get('access-control-allow-credentials'), null); }
    const req = await start(s, await register(s));
    for (const [p, o] of [['/v1/me', { bearer: who.code }], [`/v1/oauth/request/${req.id}`, { bearer: who.code }], [`/v1/oauth/request/${req.id}`, { bearer: who.code, json: { allow: true } }], ['/mcp', { json: { jsonrpc: '2.0', id: 1, method: 'tools/list' } }], ['/admin/people', { bearer: ADMIN }]]) {
      const r = await s.call(p, { ...o, headers: { origin } }); assert.equal(r.status, 403, p); assert.equal(r.head.get('access-control-allow-origin'), null, p);
    }
    for (const fine of [O, PAGES]) assert.equal((await s.call(`/v1/oauth/request/${req.id}`, { bearer: who.code, headers: { origin: fine } })).status, 200, fine);
  }));

  test('the app is named as known only by the exact host of its redirect address', () => world(async (s) => {
    const who = await person(s);
    const hosts = [['chatgpt.com', 'ChatGPT'], ['claude.ai', 'Claude'], ['claude.com', 'Claude'], ['muse.ai', 'Muse'], ['www.muse.ai', 'Muse'], ['meta.ai', 'Muse'], ['www.meta.ai', 'Muse'],
      ['chatgpt.com.evil.example', ''], ['evil-chatgpt.com', ''], ['x.chatgpt.com', ''], ['claude.ai.evil.example', ''], ['notmuse.ai', ''], ['muse.ai.example', ''], ['evil.example', '']];
    for (const [host, known] of hosts) {
      const client = await register(s, { client_name: 'ChatGPT', redirect_uris: [`https://${host}/connector/callback`] }), req = await start(s, client);
      assert.deepEqual((await s.call(`/v1/oauth/request/${req.id}`, { bearer: who.code })).d, { client: 'ChatGPT', host, known }, host);
    }
  }));

  test('the person sees their connected apps and ends one; other people cannot', () => world(async (s) => {
    const ann = await person(s), bob = await person(s), apps = async (who) => (await s.call('/v1/connector', { bearer: who.code })).d.apps;
    assert.deepEqual(await apps(ann), []);
    await register(s); assert.deepEqual(await apps(ann), [], 'registering is not connecting');
    const key = (await s.call('/v1/connector', { bearer: ann.code, json: {} })).d.key;
    const one = await connect(s, ann, { client_name: 'First', redirect_uris: ['https://chatgpt.com/cb'] }), two = await connect(s, ann, { client_name: 'Second', redirect_uris: ['https://muse.ai/cb'] }), his = await connect(s, bob, { client_name: 'His' });
    assert.equal(await status(s, one.access_token), 200); assert.equal(await status(s, two.access_token), 200, 'several apps at the same time');
    const list = await apps(ann); assert.deepEqual(list.map((a) => [a.name, a.host, a.known]).sort(), [['First', 'chatgpt.com', 'ChatGPT'], ['Second', 'muse.ai', 'Muse']]);
    for (const a of list) { assert.ok(a.id && a.made && a.used, JSON.stringify(a)); const t = JSON.stringify(a); for (const secret of [one.access_token, one.refresh_token, two.access_token, two.refresh_token]) assert.ok(!t.includes(secret)); }
    const connector = (await s.call('/v1/connector', { bearer: ann.code })).d.connector; assert.ok(connector?.made, 'the key connector is still told apart');
    const first = list.find((a) => a.name === 'First'), end = (who, id) => s.call(`/v1/connector/apps/${id}`, { method: 'DELETE', bearer: who?.code });
    assert.equal((await end(undefined, first.id)).status, 401); assert.equal((await end({ code: one.access_token }, first.id)).status, 401);
    const theft = await end(bob, first.id); assert.equal(theft.status, 404, theft.text); assert.equal(await status(s, one.access_token), 200);
    assert.equal((await end(ann, 'never-was')).status, 404);
    assert.equal((await end(ann, first.id)).status, 200);
    assert.equal(await status(s, one.access_token), 401); refused(await refresh(s, one.client, one.refresh_token), 'invalid_grant');
    assert.equal(await status(s, two.access_token), 200); assert.equal(await status(s, key), 200); assert.equal(await status(s, his.access_token), 200);
    assert.deepEqual((await apps(ann)).map((a) => a.name), ['Second']); assert.deepEqual((await apps(bob)).map((a) => a.name), ['His']);
    assert.equal((await s.call('/v1/connector', { method: 'DELETE', bearer: ann.code })).status, 200);
    assert.equal(await status(s, key), 401); assert.equal(await status(s, two.access_token), 200, 'ending the key leaves the apps');
  }));

  test('removing a person ends every grant, waiting code and request at once, on every instance', () => world(async (_, c) => {
    const [a, b] = c.all, who = await person(a), stays = await person(a);
    const one = await connect(a, who), two = await connect(a, who), other = await connect(a, stays), waiting = await codeFor(a, who, one.client);
    assert.equal((await b.call(`/admin/people/${who.id}`, { bearer: ADMIN, method: 'DELETE' })).status, 200);
    for (const t of [one, two]) { assert.equal(await status(a, t.access_token), 401); refused(await refresh(a, t.client, t.refresh_token), 'invalid_grant'); }
    refused(await exchange(a, one.client, waiting.req, waiting.code), 'invalid_grant');
    assert.equal(await status(a, other.access_token), 200);
  }, { n: 2 }));

  test('a token and a key of one person share the 60 requests a minute', () => world(async (_, c) => {
    const [a, b] = c.all, who = await person(a), t = await connect(a, who), u = await connect(a, who), key = (await a.call('/v1/connector', { bearer: who.code, json: {} })).d.key;
    const all = await Promise.all(Array.from({ length: 70 }, (__, i) => mcp(i % 2 ? a : b, [key, t.access_token, u.access_token][i % 3])));
    assert.deepEqual(tally(all), { 200: 60, 429: 10 });
  }, { n: 2 }));

  test('client secrets, codes, tokens, request ids and keys are not stored as they are, and not written to the log', async () => {
    const logs = [], real = {}; for (const k of ['log', 'info', 'warn', 'error', 'debug']) { real[k] = console[k]; console[k] = (...x) => { logs.push(x.map(String).join(' ')); real[k](...x); }; }
    try {
      await world(async (s, c) => {
        const who = await person(s, 'Findable Name'), secrets = [who.code];
        for (const method of ['none', 'client_secret_post']) {
          const a = await connect(s, who, { token_endpoint_auth_method: method }), b = pair(await refresh(s, a.client, a.refresh_token)), waiting = await codeFor(s, who, a.client), open = await start(s, a.client);
          if (method !== 'none') secrets.push(a.client.client_secret);
          secrets.push(a.access_token, a.refresh_token, a.code, b.access_token, b.refresh_token, waiting.code, open.id);
        }
        secrets.push((await s.call('/v1/connector', { bearer: who.code, json: {} })).d.key);
        const tables = await sql(c.url, "SELECT table_schema AS s, table_name AS t FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog', 'information_schema') AND table_type = 'BASE TABLE'");
        let everything = ''; for (const { s: schema, t } of tables) everything += JSON.stringify(await sql(c.url, `SELECT x::text FROM "${schema}"."${t}" x`));
        assert.ok(everything.includes('Findable Name'), 'the scan reads the data');
        for (const secret of secrets) for (const form of [secret, Buffer.from(secret).toString('hex'), Buffer.from(secret).toString('base64')]) {
          assert.ok(!everything.includes(form), `stored in clear: ${secret.slice(0, 6)}...`); assert.ok(!logs.join('\n').includes(form), `logged: ${secret.slice(0, 6)}...`);
        }
      });
    } finally { Object.assign(console, real); }
  });

  test('a database of before OAuth gains it, keeps its data, and no writer has to wait', async () => {
    const url = await database(), sha = (t) => createHash('sha256').update(t).digest('hex'), id = '00000000-0000-4000-8000-000000000001', code = 'old-access-code-of-before', key = 'old-connector-key-of-before';
    await sql(url, await readFile(new URL('./schema-b106dc1.sql', import.meta.url), 'utf8'));
    await sql(url, 'INSERT INTO wb_people (id, code, name, monthly, made) VALUES ($1, $2, $3, $4, $5)', [id, sha(code), 'Old friend', 3000000, '2026-12-01T00:00:00.000Z']);
    await sql(url, 'INSERT INTO wb_spent VALUES ($1, $2, 1234, 1)', [id, new Date().toISOString().slice(0, 7)]);
    await sql(url, 'INSERT INTO wb_connectors (person, code, made) VALUES ($1, $2, $3)', [id, sha(key), '2026-12-01T00:00:00.000Z']);
    await sql(url, 'INSERT INTO wb_doc VALUES ($1, 7, $2)', [id, JSON.stringify({ v: 3, units: 'cm', me: { pieces: [PIECES[0]] } })]);
    await sql(url, "INSERT INTO wb_pics VALUES ($1, 'top1', '0123456789abcdef', '{}')", [id]);
    await sql(url, 'INSERT INTO wb_inbox (person, body) VALUES ($1, $2)', [id, '{"wearabouts":1}']);
    // a writer of a running instance holds its locks on all the old tables while the new instances start
    const writer = new pg.Client({ connectionString: url }); await writer.connect();
    const c = await cluster({ n: 4, url });
    try {
      await writer.query('BEGIN'); await writer.query('LOCK TABLE wb_people, wb_spent, wb_connectors, wb_hits, wb_doc, wb_pics, wb_inbox IN ROW EXCLUSIVE MODE');
      let late; const clients = await Promise.race([Promise.all(c.all.map((s) => register(s))), new Promise((_, no) => { late = setTimeout(() => no(new Error('the new tables waited for a writer of the old ones')), 8000); })]).finally(() => clearTimeout(late));
      await writer.query('COMMIT');
      const [a, b] = c.all, who = { code };
      assert.equal(clients.length, 4); assert.equal((await a.call('/v1/me', { bearer: code })).d.spent, 0.001234);
      const d = (await b.call('/v1/closet', { bearer: code })).d; assert.strictEqual(d.rev, 7); assert.deepEqual(d.profile.me.pieces, [PIECES[0]]); assert.deepEqual(d.pics, [{ id: 'top1', sum: '0123456789abcdef' }]);
      assert.equal((await a.call('/v1/inbox', { bearer: code })).d.items.length, 1); assert.equal(await status(b, key), 200);
      const { req, code: c2 } = await codeFor(a, who, clients[0]), t = pair(await exchange(b, clients[0], req, c2));
      assert.equal((await tool(a, t.access_token, 'get_closet')).structuredContent.items[0].name, 'Navy sweater');
    } finally { await writer.end(); await c.stop(); }
  });

  test('vercel.json sends the sign-in paths to the function', async () => {
    const v = JSON.parse(await readFile(new URL('vercel.json', ROOT), 'utf8'));
    const rules = v.rewrites.filter((r) => r.destination.startsWith('/api/index')).map((r) => new RegExp(`^${r.source.replace(/:\w+\((.*)\)/, '(?:$1)')}$`));
    for (const p of ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server/mcp', '/oauth/v1.0/authorize', '/oauth/token', '/oauth/register', '/oauth/revoke', '/v1/oauth/request/abc', '/v1/connector/apps/abc', '/mcp']) assert.ok(rules.some((r) => r.test(p)), p);
    for (const p of ['/', '/sw.js', '/js/app.js']) assert.ok(!rules.some((r) => r.test(p)), `${p} stays a file`);
  });
});

describe('MCP: try_outfit and the outfit card', { concurrency: true }, () => {
  const URI = 'ui://wearabouts/outfit.html';
  const connector = async (s) => { const who = await person(s); await closet(s, who); return { who, key: (await s.call('/v1/connector', { bearer: who.code, json: {} })).d.key }; };

  test('try_outfit shows an idea with other choices and saves nothing', () => world(async (s) => {
    const { who, key } = await connector(s);
    const def = (await mcp(s, key)).d.result.tools.find((t) => t.name === 'try_outfit'); assert.ok(def, 'try_outfit is listed');
    assert.strictEqual(def.annotations.readOnlyHint, true); assert.equal(def._meta.ui.resourceUri, URI); assert.equal(def._meta['openai/outputTemplate'], URI);
    assert.deepEqual([...def.inputSchema.required].sort(), ['item_ids', 'name']);
    const help = (await mcp(s, key, 'initialize', { protocolVersion: '2025-06-18' })).d.result.instructions; assert.match(help, /try_outfit/); assert.match(help, /save_outfit/);
    const r = await tool(s, key, 'try_outfit', { name: 'Dinner', occasion: 'Friday', note: 'Warm and plain', item_ids: ['top1', 'jeans1'] }); assert.equal(r.isError, false, JSON.stringify(r));
    const out = r.structuredContent; assert.equal(out.name, 'Dinner'); assert.equal(out.occasion, 'Friday'); assert.equal(out.note, 'Warm and plain');
    assert.deepEqual(out.items.map((i) => i.id), ['top1', 'jeans1']);
    const [top, jeans] = out.items; assert.deepEqual({ ...top }, { id: 'top1', name: 'Navy sweater', kind: 'top', colour: '#1f2a44', sleeve: 'long', length: 'hip' });
    assert.deepEqual([jeans.name, jeans.kind, jeans.colour, jeans.length], ['Blue jeans', 'trousers', '#2b3a55', 'full']);
    // only clothes that the person owns, clean and at hand
    const eligible = new Map(PIECES.filter((p) => !p.wash && p.status !== 'storage' && p.status !== 'consider').map((p) => [p.id, p]));
    assert.ok(out.choices.trousers.some((x) => x.id === 'jeans2'));
    assert.ok(out.choices.top.length >= 2 && out.choices.top.length <= 12, String(out.choices.top.length));
    for (const [kind, list] of Object.entries(out.choices)) {
      assert.ok(list.length <= 12, kind);
      for (const x of list) { assert.ok(eligible.has(x.id), `${x.id} is not owned, in the wash, stored or unknown`); assert.equal(x.kind, kind); assert.equal(eligible.get(x.id).kind, kind); assert.equal(x.name, eligible.get(x.id).name); assert.equal(x.colour, eligible.get(x.id).colours[0].hex); }
    }
    assert.match(r.content[0].text, /Navy sweater/, 'apps without the card read the text');
    assert.deepEqual((await s.call('/v1/inbox', { bearer: who.code })).d.items, []); assert.strictEqual((await s.call('/v1/closet', { bearer: who.code })).d.rev, 1);
    const bare = (await tool(s, key, 'try_outfit', { name: 'Day', item_ids: ['top1'] })).structuredContent; assert.ok(!bare.occasion && !bare.note);
  }));

  test('try_outfit checks the ids as save_outfit does', () => world(async (s) => {
    const { key } = await connector(s);
    for (const [item_ids, message] of [[['nope'], /not in the closet/], [['top1', 'nope'], /not in the closet/], [[], /1 to 9/], [undefined, /1 to 9/], ['top1', /1 to 9/], [Array.from({ length: 10 }, (_, i) => `t${i}`), /1 to 9/], [['jeans1'], /top, a dress or a jacket/]]) {
      const r = await tool(s, key, 'try_outfit', { name: 'x', item_ids }); assert.equal(r.isError, true, JSON.stringify(item_ids)); assert.match(r.content[0].text, message); assert.equal(r.structuredContent, undefined);
    }
    assert.equal((await tool(s, key, 'try_outfit', { name: 'x', item_ids: Array.from({ length: 9 }, (_, i) => `t${i}`) })).isError, false);
  }));

  test('the card is one resource, announced to apps that can show it', () => world(async (s) => {
    const { key } = await connector(s), card = await readFile(new URL('public/wearabouts/card.html', ROOT), 'utf8');
    for (const [method, params] of [['initialize', { protocolVersion: '2025-06-18' }], ['server/discover', {}]]) {
      const caps = (await mcp(s, key, method, params)).d.result.capabilities;
      assert.ok(caps.tools && caps.resources, `${method}: ${JSON.stringify(caps)}`); assert.ok(caps.extensions?.['io.modelcontextprotocol/ui'], method);
    }
    const list = (await mcp(s, key, 'resources/list')).d.result.resources; assert.equal(list.length, 1); assert.equal(list[0].uri, URI); assert.equal(list[0].mimeType, 'text/html;profile=mcp-app'); assert.ok(list[0].name);
    const read = (await mcp(s, key, 'resources/read', { uri: URI })).d.result.contents; assert.equal(read.length, 1);
    assert.equal(read[0].uri, URI); assert.equal(read[0].mimeType, 'text/html;profile=mcp-app'); assert.equal(read[0].text, card);
    assert.deepEqual(read[0]._meta.ui, { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] } });
    assert.deepEqual((await mcp(s, key, 'resources/templates/list')).d.result.resourceTemplates, []);
    for (const uri of ['ui://wearabouts/other.html', 'file:///etc/passwd', '../card.html', undefined]) {
      const r = await mcp(s, key, 'resources/read', { uri }); assert.ok(r.status < 500); assert.ok(r.d.error, String(uri)); assert.notEqual(r.d.error.code, -32601, String(uri)); assert.equal(r.d.result, undefined);
    }
    const V = '2026-07-28', modern = await mcp(s, key, 'resources/read', { uri: URI, _meta: { 'io.modelcontextprotocol/protocolVersion': V, 'io.modelcontextprotocol/clientCapabilities': {} } }, { headers: { 'mcp-protocol-version': V, 'mcp-method': 'resources/read', 'mcp-name': URI } });
    assert.equal(modern.status, 200, modern.text); assert.equal(modern.d.result.contents[0].text, card);
    challenge(await mcp(s, undefined, 'resources/read', { uri: URI }), false);
  }));

  test('the card is small and asks nothing from outside', async () => {
    const card = await readFile(new URL('public/wearabouts/card.html', ROOT), 'utf8');
    assert.ok(Buffer.byteLength(card) <= 24 * 1024, `${Buffer.byteLength(card)} bytes`); assert.match(card, /<script/i);
    assert.doesNotMatch(card, /(src|href)\s*=\s*["']?\s*(https?:)?\/\//i); assert.doesNotMatch(card, /@import|url\(\s*["']?\s*(https?:)?\/\//i); assert.doesNotMatch(card, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon/);
  });

  test('an agent at the open page does not get try_outfit: the figure is on its screen', async () => {
    const { mcp: handle } = await import('../../public/wearabouts/js/mcp.mjs');
    const [code, out] = await handle(new Request(`${O}/mcp`, { method: 'POST' }), { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { exec: async () => ({}) });
    assert.equal(code, 200); const have = out.result.tools.map((t) => t.name); assert.ok(have.includes('save_outfit') && have.includes('show_outfit')); assert.ok(!have.includes('try_outfit'));
  });
});

describe('the official MCP client', () => {
  test('registers itself, signs in, reads the closet and refreshes on its own', () => world(async (s, c) => {
    const who = await person(s); await closet(s, who);
    const kept = {}, seen = [];
    const provider = {
      get redirectUrl() { return 'http://127.0.0.1:33418/callback'; },
      get clientMetadata() { return { client_name: 'SDK app', redirect_uris: [this.redirectUrl], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none', scope: 'closet offline_access' }; },
      state: () => 'sdk-state', clientInformation: () => kept.client, saveClientInformation: (x) => { kept.client = x; }, tokens: () => kept.tokens, saveTokens: (x) => { kept.tokens = x; },
      redirectToAuthorization: (u) => { kept.go = u; }, saveCodeVerifier: (v) => { kept.verifier = v; }, codeVerifier: () => kept.verifier,
    };
    const via = async (url, init) => { seen.push(`${init?.method ?? 'GET'} ${new URL(url).pathname}`); return s.app.fetch(new Request(url, init)); };
    const transport = () => new StreamableHTTPClientTransport(new URL(`${O}/mcp`), { authProvider: provider, fetch: via });
    const first = transport(), early = new Client({ name: 'sdk-test', version: '1.0.0' });
    await assert.rejects(early.connect(first), UnauthorizedError);
    assert.ok(seen.includes('POST /oauth/register'), seen.join()); assert.equal(kept.go.origin + kept.go.pathname, `${O}/oauth/v1.0/authorize`);
    const page = await s.call(kept.go.href); assert.equal(page.status, 302, page.text);
    const id = new URL(page.head.get('location')).searchParams.get('connect'), done = await decide(s, who, id); assert.equal(done.status, 200, done.text);
    const to = new URL(done.d.redirect); assert.equal(to.searchParams.get('state'), 'sdk-state');
    await first.finishAuth(to.searchParams.get('code'));
    const client = new Client({ name: 'sdk-test', version: '1.0.0' });
    try {
      await client.connect(transport());
      assert.ok((await client.listTools()).tools.some((t) => t.name === 'get_closet'));
      assert.equal((await client.callTool({ name: 'get_closet', arguments: {} })).structuredContent.items[0].name, 'Navy sweater');
      assert.equal((await client.readResource({ uri: (await client.listResources()).resources[0].uri })).contents[0].mimeType, 'text/html;profile=mcp-app');
      const before = kept.tokens.access_token; c.move(61 * MIN);
      assert.equal((await client.callTool({ name: 'get_closet', arguments: {} })).structuredContent.items.length, PIECES.length);
      assert.notEqual(kept.tokens.access_token, before, 'the client refreshed');
    } finally { await client.close(); }
  }));
});
