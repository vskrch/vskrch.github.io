// Starts the Worker with "wrangler dev" and an invented AI service. Used by the tests and by hand.
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ADMIN = 'test-admin-token-0123456789';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PIXEL = '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
const free = () => new Promise((ok) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)); }); });
// answer(call) -> [status, body] or nothing for the usual answer
export async function boot({ port, vars = {}, answer } = {}) {
  const seen = [];
  const ai = http.createServer(async (req, res) => {
    let t = ''; for await (const c of req) t += c; const body = JSON.parse(t), call = { url: req.url, key: req.headers.authorization, body }; seen.push(call);
    const check = t.includes('number of real people'), [status, out] = answer?.(call) ?? [200, req.url.endsWith('/images/edits') ? { data: [{ b64_json: PIXEL }] } : { choices: [{ message: { content: check ? '{"people":1,"adult":"yes","clothed":true}' : 'ready' } }], usage: { prompt_tokens: 1000, completion_tokens: 100 } }];
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(out));
  });
  await new Promise((ok) => ai.listen(0, '127.0.0.1', ok));
  const dir = await mkdtemp(path.join(tmpdir(), 'gf-server-')), at = port ?? await free(), url = `http://127.0.0.1:${at}`;
  const set = { ORIGIN: 'https://vskrch.github.io http://localhost:8099', AI_PROVIDER: 'openai', AI_MODEL: 'm', PRICE_IN: '2', PRICE_OUT: '10', IMAGE_PROVIDER: 'openai', IMAGE_PRICE: '0.2', SEARCH_PRICE: '0.15', MONTH_LIMIT: '5', ADMIN_TOKEN: ADMIN, AI_KEY: 'sk-secret', TEST_HOST: `http://127.0.0.1:${ai.address().port}`, ...vars };
  const w = spawn(process.execPath, [path.join(ROOT, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--ip', '127.0.0.1', '--port', String(at), '--inspector-port', String(await free()), '--persist-to', dir, '--log-level', 'error', ...Object.entries(set).flatMap(([k, v]) => ['--var', `${k}:${v}`])], { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, detached: true });
  let log = ''; w.stdout.on('data', (d) => { log += d; }); w.stderr.on('data', (d) => { log += d; });
  const stop = async () => { try { process.kill(-w.pid, 'SIGTERM'); } catch { /* it has ended */ } ai.close(); ai.closeAllConnections(); await new Promise((r) => setTimeout(r, 500)); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); };
  for (let i = 0; ; i++) { try { if ((await fetch(url)).ok) break; } catch { /* not yet */ } if (i > 200 || w.exitCode != null) { await stop(); throw new Error('wrangler dev did not start:\n' + log); } await new Promise((r) => setTimeout(r, 200)); }
  const call = async (p, { code, method, body, origin } = {}) => { const r = await fetch(url + p, { method: method ?? (body ? 'POST' : 'GET'), headers: { ...(code ? { authorization: `Bearer ${code}` } : {}), ...(origin ? { origin } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }); return { status: r.status, head: r.headers, d: await r.json().catch(() => null) }; };
  const person = async (name, monthly) => (await call('/admin/people', { code: ADMIN, body: { name, monthly } })).d;
  return { stop, url, call, person, seen, PIXEL, log: () => log };
}
