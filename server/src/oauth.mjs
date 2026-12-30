// Sign-in for AI apps (ChatGPT, Claude, Muse and others): OAuth 2.1 on the site's own origin, so that no key is copied by hand.
// An app registers itself, sends the person to the page to allow it, and gets tokens for /mcp alone. Only hashes of secrets are kept.
// The steps that must happen once (approval, code, refresh) are transactions in pg.mjs. env.OAUTH: the store can do them.
const HOUR = 3600, SCOPES = ['closet', 'offline_access'], METHODS = ['none', 'client_secret_post', 'client_secret_basic'], GRANTS = ['authorization_code', 'refresh_token'];
const KNOWN = { 'chatgpt.com': 'ChatGPT', 'claude.ai': 'Claude', 'claude.com': 'Claude', 'muse.ai': 'Muse', 'www.muse.ai': 'Muse', 'meta.ai': 'Muse', 'www.meta.ai': 'Muse' };
const LOOP = ['127.0.0.1', '[::1]', 'localhost'];
const ID = /^[\w-]{1,100}$/;
// the name of a service only when its own address takes the person back
const service = (uri) => { const u = new URL(uri); return { host: u.host, known: (u.protocol === 'https:' && Object.hasOwn(KNOWN, u.host) && KNOWN[u.host]) || '' }; };

export const clock = (env) => env.NOW?.() ?? Date.now(); // NOW is for the tests
const b64url = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
const digest = async (s) => crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
export const hash = async (s) => [...new Uint8Array(await digest(s))].map((x) => x.toString(16).padStart(2, '0')).join('');
const url = (s) => { try { return new URL(s); } catch { return null; } };
const loopback = (u) => u?.protocol === 'http:' && LOOP.includes(u.hostname);
const goodRedirect = (s) => { if (typeof s !== 'string' || s.length > 2000 || /[#\s\u0000-\u001f]/.test(s)) return false; const u = url(s); return !!u && !u.username && !u.password && (u.protocol === 'https:' || loopback(u)); };
// exact, only an app on this computer may come back on another port
const sameRedirect = (registered, asked) => { if (registered === asked) return true; const a = url(registered), b = url(asked); if (!loopback(a) || !loopback(b) || !goodRedirect(asked)) return false; a.port = b.port = ''; return a.href === b.href; };

class Refusal extends Error { constructor(status, error, message, head) { super(message); this.status = status; this.error = error; this.head = head; } }
const bad = (message, error = 'invalid_request') => new Refusal(400, error, message);

export const isOAuth = (path) => path.startsWith('/oauth/') || path.startsWith('/.well-known/oauth-');
/** The paths that an app of any website may ask, without cookies. */
export const isOpen = (path) => path.startsWith('/.well-known/oauth-') || ['/oauth/token', '/oauth/register', '/oauth/revoke'].includes(path);
/** The 401 of /mcp tells an app where to sign in. sent: a credential came, and it is not good. */
export const challenge = (origin, sent) => `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp", scope="closet"${sent ? ', error="invalid_token"' : ''}`;

function metadata(path, o) {
  if (/^\/\.well-known\/oauth-protected-resource(\/mcp)?$/.test(path)) return { resource: `${o}/mcp`, authorization_servers: [o], scopes_supported: SCOPES, bearer_methods_supported: ['header'], resource_name: 'Wearabouts' };
  if (!/^\/\.well-known\/oauth-authorization-server(\/mcp)?$/.test(path)) return null;
  // the dot in the path of authorize: a service worker of the app does not answer it with the app's page
  return { issuer: o, authorization_endpoint: `${o}/oauth/v1.0/authorize`, token_endpoint: `${o}/oauth/token`, registration_endpoint: `${o}/oauth/register`, revocation_endpoint: `${o}/oauth/revoke`, response_types_supported: ['code'], response_types: ['code'], grant_types_supported: GRANTS, grant_types: GRANTS, code_challenge_methods_supported: ['S256'], code_challenge_methods: ['S256'], token_endpoint_auth_methods_supported: METHODS, token_endpoint_auth_methods: METHODS, revocation_endpoint_auth_methods_supported: METHODS, authorization_response_iss_parameter_supported: true, scopes_supported: SCOPES };
}

async function read(req, max = 10000) {
  const parts = []; let n = 0; for await (const c of req.body ?? []) { n += c.length; if (n > max) throw new Refusal(413, 'invalid_request', 'This is too large.'); parts.push(c); }
  return new Blob(parts).text();
}

async function register(req, env, ledger) {
  if (!await ledger.slow('oauth:register', 60)) throw new Refusal(429, 'temporarily_unavailable', 'Too many requests. Wait a minute.');
  let b = null; const text = await read(req); try { b = JSON.parse(text); } catch { /* below */ }
  if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('The request could not be read.', 'invalid_client_metadata');
  const uris = b.redirect_uris; if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every(goodRedirect)) throw bad('Give 1 to 10 redirect addresses: https, or http on this computer.', 'invalid_redirect_uri');
  if (uris.join('').length > 4000) throw bad('The redirect addresses are too long.', 'invalid_redirect_uri');
  const method = b.token_endpoint_auth_method ?? 'none'; if (!METHODS.includes(method)) throw bad('This way to authenticate is not supported.', 'invalid_client_metadata');
  const name = String(typeof b.client_name === 'string' ? b.client_name : '').replace(/[<>\p{Cc}\p{Cf}\p{Cs}]/gu, ' ').replace(/\s+/g, ' ').trim();
  const t = clock(env), id = random(), secret = method === 'none' ? null : random(), client = [...name].slice(0, 60).join('').trim() || 'An app';
  await ledger.addClient({ id, secret: secret && await hash(secret), method, name: client, uris }, t);
  return [201, { client_id: id, client_id_issued_at: Math.floor(t / 1000), ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}), client_name: client, redirect_uris: uris, token_endpoint_auth_method: method, grant_types: GRANTS, response_types: ['code'], scope: SCOPES.join(' ') }];
}

const redirect = (to, params) => { const u = new URL(to); for (const [k, v] of Object.entries(params)) if (v != null) u.searchParams.set(k, v); return u.href; };

/** The person's browser arrives here from the app. Only a known app with its own address is ever sent back. */
async function authorize(at, env, ledger, head) {
  const q = at.searchParams, only = (k) => (q.getAll(k).length === 1 ? q.get(k) : null);
  const client = ID.test(only('client_id') ?? '') ? await ledger.client(only('client_id')) : null, uri = only('redirect_uri');
  if (!client || uri == null || !client.uris.some((r) => sameRedirect(r, uri))) return new Response('This sign-in link is not valid. Go back to the app and connect again.\n', { status: 400, headers: { ...head, 'content-type': 'text/plain; charset=utf-8' } });
  if (!await ledger.slow(`oauth:authorize:${client.id}`, 30) || !await ledger.slow('oauth:authorize', 600)) return new Response('Too many sign-ins at the moment. Wait a minute, then connect again from the app.\n', { status: 429, headers: { ...head, 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60' } });
  const go = (location) => new Response(null, { status: 302, headers: { ...head, location } });
  const state = q.get('state'), method = q.get('code_challenge_method'), pkce = q.get('code_challenge') ?? '', resource = `${at.origin}/mcp`;
  const back = (error, error_description) => go(redirect(uri, { error, error_description, state, iss: at.origin }));
  if ([...new Set(q.keys())].some((k) => k !== 'resource' && q.getAll(k).length > 1) || /[\u0000]/.test(state ?? '') || (state?.length ?? 0) > 4000) return back('invalid_request', 'A parameter is not usable.');
  if (q.get('response_type') !== 'code') return back(q.has('response_type') ? 'unsupported_response_type' : 'invalid_request', 'Only the code flow is supported.');
  if (method !== 'S256' || !/^[\w-]{43}$/.test(pkce)) return back('invalid_request', 'PKCE with S256 is needed.');
  if (q.getAll('resource').some((r) => r !== resource)) return back('invalid_target', 'This server gives access to its own /mcp only.');
  const id = random(), t = clock(env); await ledger.addRequest({ id: await hash(id), client: client.id, uri, state, challenge: pkce, resource, expires: t + 600000 }, t);
  return go(`${at.origin}/?connect=${id}`);
}

/** The client of a token or revoke request, authenticated as it registered. */
async function authenticate(req, form, ledger) {
  const basic = /^Basic +(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  const no = () => new Refusal(401, 'invalid_client', 'The app is not known, or its secret is wrong.', basic ? { 'www-authenticate': 'Basic realm="Wearabouts"' } : undefined);
  let id = form.get('client_id'), secret = form.get('client_secret');
  if (basic) { try { const s = atob(basic), i = s.indexOf(':'), part = (x) => decodeURIComponent(x.replace(/\+/g, ' ')); if (i < 0) throw no(); const user = part(s.slice(0, i)); if (id != null && id !== user) throw no(); id = user; secret = part(s.slice(i + 1)); } catch { throw no(); } }
  const client = ID.test(id ?? '') ? await ledger.client(id) : null; if (!client) throw no();
  if (client.method !== 'none' && ((client.method === 'client_secret_basic') !== !!basic || !secret || await hash(secret) !== client.secret)) throw no();
  return client;
}

async function form(req) {
  if (!/^application\/x-www-form-urlencoded\b/i.test(req.headers.get('content-type') ?? '')) throw bad('Send a form (application/x-www-form-urlencoded).');
  const f = new URLSearchParams(await read(req)); if ([...new Set(f.keys())].some((k) => k !== 'resource' && f.getAll(k).length > 1)) throw bad('A parameter comes twice.');
  return f;
}

async function token(req, env, ledger, origin) {
  const f = await form(req), kind = f.get('grant_type'), client = await authenticate(req, f, ledger);
  if (!kind) throw bad('grant_type is missing.'); if (!GRANTS.includes(kind)) throw bad('This grant type is not supported.', 'unsupported_grant_type');
  const resources = f.getAll('resource'); if (resources.some((r) => r !== `${origin}/mcp`)) throw bad('This server gives access to its own /mcp only.', 'invalid_target');
  const access = random(), refresh = random(), pair = { access: await hash(access), refresh: await hash(refresh) }, t = clock(env); let ok;
  if (kind === 'authorization_code') {
    const code = f.get('code'), verifier = f.get('code_verifier'), uri = f.get('redirect_uri'); if (!code || !verifier || !uri) throw bad('code, code_verifier and redirect_uri are needed.');
    if (!/^[\w.~-]{43,128}$/.test(verifier)) throw bad('The code is not valid.', 'invalid_grant');
    ok = await ledger.exchange({ code: await hash(code), client: client.id, uri, challenge: b64url(await digest(verifier)), resource: `${origin}/mcp` }, t, pair);
  } else {
    const old = f.get('refresh_token'); if (!old) throw bad('refresh_token is missing.');
    ok = await ledger.refresh({ hash: await hash(old), client: client.id, resource: `${origin}/mcp` }, t, pair);
  }
  if (!ok) throw bad(kind === 'refresh_token' ? 'The refresh token is not valid.' : 'The code is not valid.', 'invalid_grant');
  return [200, { access_token: access, token_type: 'Bearer', expires_in: HOUR, refresh_token: refresh, scope: SCOPES.join(' ') }];
}

async function revoke(req, ledger) {
  const f = await form(req), client = await authenticate(req, f, ledger), t = f.get('token');
  if (t) await ledger.revoke(await hash(t), client.id);
  return [200, {}];
}

/** The /.well-known/oauth-* and /oauth/* paths. head: the headers of every answer. */
export async function oauth(req, env, ledger, head) {
  const at = new URL(req.url), path = at.pathname, say = (status, d, extra) => Response.json(d, { status, headers: { ...head, ...extra } });
  const none = () => say(404, { error: { code: 'bad', message: 'Not found.' } });
  if (env.OAUTH !== true) return none();
  try {
    if (path.startsWith('/.well-known/')) { const d = metadata(path, at.origin); if (!d) return none(); return req.method === 'GET' ? say(200, d) : new Response(null, { status: 405, headers: { ...head, allow: 'GET' } }); }
    const method = { '/oauth/v1.0/authorize': 'GET', '/oauth/token': 'POST', '/oauth/register': 'POST', '/oauth/revoke': 'POST' }[path]; if (!method) return none();
    if (req.method !== method) return new Response(null, { status: 405, headers: { ...head, allow: method } });
    if (method === 'GET') return await authorize(at, env, ledger, { ...head, 'referrer-policy': 'no-referrer' });
    const [status, d] = await (path === '/oauth/register' ? register(req, env, ledger) : path === '/oauth/token' ? token(req, env, ledger, at.origin) : revoke(req, ledger));
    return say(status, d);
  } catch (e) {
    if (e instanceof Refusal) return say(e.status, { error: e.error, error_description: e.message }, e.head);
    console.error(e?.stack ?? String(e)); return say(500, { error: 'server_error', error_description: 'The server made a mistake.' });
  }
}

/** The question on the page, “may this app see your closet?”, for the signed-in person. Nothing: it has expired or was answered. */
export async function consent(env, ledger, me, id, allow) {
  if (!ID.test(id)) return null;
  const t = clock(env), key = await hash(id);
  if (allow === undefined) {
    const r = await ledger.request(key, t); if (!r) return null;
    return { client: r.name, ...service(r.uri) };
  }
  const code = allow ? random() : null, r = await ledger.decide(key, t, me, code && await hash(code)); if (!r) return null;
  return { redirect: redirect(r.uri, { ...(code ? { code } : { error: 'access_denied' }), state: r.state, iss: r.iss }) };
}

/** A person's connected apps, with the name of the service when the address says it. */
export async function apps(env, ledger, me) {
  return (await ledger.apps(me, clock(env))).map(({ uri, ...a }) => ({ ...a, ...service(uri) }));
}

/** The person of an access token for this server, { fast } over the limit of a minute, or nothing. */
export const access = async (env, ledger, origin, token) => ledger.access(await hash(token), `${origin}/mcp`, clock(env));
