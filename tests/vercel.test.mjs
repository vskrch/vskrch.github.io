// The build for Vercel, and what the web host needs around the server. No packages: nothing here loads the database driver.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { access, cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../scripts/vercel.mjs';
import { main as pages } from '../scripts/build.mjs';
import { asked, inPieces } from '../server/src/web.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = await mkdtemp(path.join(tmpdir(), 'wb-vercel-'));
after(() => rm(TMP, { recursive: true, force: true }));
const OUT = path.join(TMP, 'out');
const built = await main({ outDir: OUT, env: { VERCEL_PROJECT_PRODUCTION_URL: 'w.example.vercel.app' } });
const read = (f, dir = OUT) => readFile(path.join(dir, f), 'utf8');

test('the page names this deployment, and says that it is also the server', async () => {
  const html = await read('index.html');
  assert.match(html, /<link rel="canonical" href="https:\/\/w\.example\.vercel\.app\/">/);
  assert.match(html, /property="og:url" content="https:\/\/w\.example\.vercel\.app\/"/);
  assert.match(html, /property="og:image" content="https:\/\/w\.example\.vercel\.app\/og\.jpg"/);
  assert.match(html, /<meta name="wearabouts-server" content="same-origin">/);
  assert.match(await read('privacy.html'), /Vercel, which hosts it/);
  assert.doesNotMatch(await read('privacy.html'), /GitHub Pages/);
});

test('SITE_URL goes before the address of the project, and without either it is this computer', async () => {
  const dir = path.join(TMP, 'other');
  assert.equal((await main({ outDir: dir, env: { SITE_URL: 'https://mine.example/', VERCEL_PROJECT_PRODUCTION_URL: 'x.vercel.app' } })).site, 'https://mine.example');
  assert.equal((await main({ outDir: dir, env: {} })).site, 'http://localhost:3000');
});

test('the hashes of the service worker are of the files as they are served', async () => {
  const sw = await read('sw.js'), files = JSON.parse(/const FILES = (\{.*\});/.exec(sw)[1]);
  assert.deepEqual(files, built.files);
  for (const [f, sum] of Object.entries(files)) assert.equal(createHash('sha256').update(await readFile(path.join(OUT, f))).digest('hex').slice(0, 16), sum, f);
  for (const f of ['og.jpg', 'robots.txt', '404.html']) { await access(path.join(OUT, f)); assert.ok(!(f in files), f); }
  assert.doesNotMatch(await read('404.html'), /<script/);
});

test('a change that finds nothing stops the build', async () => {
  const root = path.join(TMP, 'root');
  await mkdir(path.join(root, 'public'), { recursive: true });
  await cp(path.join(ROOT, 'public', 'wearabouts'), path.join(root, 'public', 'wearabouts'), { recursive: true });
  const file = path.join(root, 'public', 'wearabouts', 'privacy.html');
  await writeFile(file, (await readFile(file, 'utf8')).replace('GitHub Pages', 'Another host'));
  await assert.rejects(main({ root, outDir: path.join(TMP, 'none'), env: {} }), /privacy\.html has nothing that matches/);
});

test('the build for GitHub Pages has no marker and keeps its own address', async () => {
  const dir = path.join(TMP, 'pages');
  await pages({ argv: ['--offline'], env: {}, outDir: dir, log: () => {}, warn: () => {} });
  const html = await read('wearabouts/index.html', dir);
  assert.doesNotMatch(html, /name="wearabouts-server"/);
  assert.match(html, /<link rel="canonical" href="https:\/\/vskrch\.github\.io\/wearabouts\/">/);
  assert.match(await read('wearabouts/privacy.html', dir), /GitHub Pages, which hosts it/);
});

test('a large answer goes out in pieces, with the same status, headers and bytes', async () => {
  const data = 'a'.repeat(5e6), r = await inPieces(new Response(data, { status: 201, headers: { 'x-a': 'b', 'content-length': String(data.length) } }));
  assert.equal(r.status, 201); assert.equal(r.headers.get('x-a'), 'b'); assert.equal(r.headers.get('content-length'), null);
  let n = 0, pieces = 0; for await (const c of r.body) { assert.ok(c.length <= 65536); n += c.length; pieces++; }
  assert.equal(n, data.length); assert.ok(pieces > 1);
  const small = await inPieces(Response.json({ ok: true }, { status: 418 })); assert.equal(small.status, 418); assert.deepEqual(await small.json(), { ok: true });
  const empty = new Response(null, { status: 204 }); assert.equal(await inPieces(empty), empty);
});

test('the server sees the path that was asked, also after a rewrite', async () => {
  const head = { 'x-forwarded-host': 'w.example', 'x-forwarded-proto': 'https' };
  assert.equal(asked(new Request('http://127.0.0.1:3000/api/index?__path=v1%2Fpics%2F2026.01', { headers: head })).url, 'https://w.example/v1/pics/2026.01');
  assert.equal(asked(new Request('https://w.example/v1/me?__path=admin%2Fpeople', { headers: head })).url, 'https://w.example/v1/me?__path=admin%2Fpeople');
  const post = asked(new Request('http://in/api/index?__path=mcp', { method: 'POST', headers: head, body: '{"a":1}' }));
  assert.equal(post.url, 'https://w.example/mcp'); assert.equal(post.method, 'POST'); assert.equal(post.headers.get('x-forwarded-host'), 'w.example'); assert.deepEqual(await post.json(), { a: 1 });
});

test('vercel.json sends every server path to the function', async () => {
  const c = JSON.parse(await read('vercel.json', ROOT)), m = /^\/:p\((.*)\)$/.exec(c.rewrites[0].source), server = new RegExp(`^/(?:${m[1]})$`);
  for (const p of ['/v1/me', '/v1/pics/a', '/admin/people', '/mcp', '/mcp/key', '/health', '/oauth/token', '/oauth/v1.0/authorize', '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-authorization-server/mcp']) assert.match(p, server);
  for (const p of ['/', '/sw.js', '/js/mcp.mjs', '/privacy.html', '/card.html', '/xwell-known/oauth-protected-resource']) assert.doesNotMatch(p, server);
  assert.equal(c.functions['api/index.mjs'].includeFiles, 'public/wearabouts/card.html');
  assert.match(await read('robots.txt'), /Disallow: \/oauth\//);
  assert.equal(c.functions['api/index.mjs'].maxDuration, 300);
});

test('the query of a sign-in stays whole through the rewrite, also with a parameter named __path of the app', () => {
  const q = 'client_id=a&redirect_uri=https%3A%2F%2Fapp.example%2Fcb%3Fx%3D1&state=s+1';
  for (const query of [`__path=oauth%2Fv1.0%2Fauthorize&${q}&__path=zzz`, `__path=zzz&${q}&__path=oauth%2Fv1.0%2Fauthorize`]) {
    const u = new URL(asked(new Request(`https://w.example/api/index?${query}`)).url);
    assert.equal(u.pathname, '/oauth/v1.0/authorize'); assert.equal(u.searchParams.get('redirect_uri'), 'https://app.example/cb?x=1'); assert.equal(u.searchParams.get('state'), 's 1'); assert.equal(u.searchParams.get('__path'), null);
  }
});

test('vercel.json removes ended guests once a day, on a path that goes to the function', async () => {
  const c = JSON.parse(await read('vercel.json', ROOT));
  assert.deepEqual(c.crons, [{ path: '/v1/sweep', schedule: '0 3 * * *' }]);
});
