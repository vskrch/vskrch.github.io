// Run with: node --test tests/*.test.mjs
// Seams: the exported functions of scripts/build.mjs (discovery, merge, cover, render) and main().
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readFile, access, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  humanize, selectRepos, buildProjects, codeProjects, coverSvg, fetchRepos, renderIndex, main,
} from '../scripts/build.mjs';
import { scaleCss } from '../scripts/wearabouts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const repo = (name, extra = {}) => ({
  name, private: false, fork: false, archived: false, has_pages: true,
  description: null, topics: [], ...extra,
});

test('humanize turns a repo name into a title', () => {
  assert.equal(humanize('my-cool_app'), 'My Cool App');
  assert.equal(humanize('Piano'), 'Piano');
  assert.equal(humanize('qr.tool'), 'Qr Tool');
});

test('selectRepos keeps only public, non-fork, non-archived Pages repos, minus the root site', () => {
  const kept = selectRepos([
    repo('a'), repo('forked', { fork: true }), repo('old', { archived: true }),
    repo('secret', { private: true }), repo('nopages', { has_pages: false }),
    repo('vskrch.github.io'),
  ]);
  assert.deepEqual(kept.map((r) => r.name), ['a']);
});

test('a repo without an override still gets a full card', () => {
  const [p] = buildProjects({
    repos: [repo('new-thing', { description: 'Does a thing.', topics: ['x', 'y'] })],
    overrides: {},
  });
  assert.equal(p.title, 'New Thing');
  assert.equal(p.description, 'Does a thing.');
  assert.deepEqual(p.tags, ['x', 'y']);
  assert.equal(p.url, 'https://vskrch.github.io/new-thing/');
  assert.equal(p.source, 'https://github.com/vskrch/new-thing');
  assert.equal(p.cover, null); // generated cover is used
  assert.match(p.accent, /^#[0-9a-f]{6}$/i);
});

test('overrides win, hidden repos drop, order then title sorts', () => {
  const ps = buildProjects({
    repos: [repo('b', { description: 'api' }), repo('a'), repo('c'), repo('z')],
    overrides: {
      b: { title: 'Bee', category: 'Games', order: 1, featured: true },
      c: { hidden: true },
      a: { order: 2 },
    },
  });
  assert.deepEqual(ps.map((p) => p.title), ['Bee', 'A', 'Z']);
  assert.equal(ps[0].description, 'api');
  assert.equal(ps[0].category, 'Games');
  assert.equal(ps[0].featured, true);
});

test('offline (repos = null) builds from overrides alone and skips hidden', () => {
  const ps = buildProjects({
    repos: null,
    overrides: { Piano: { title: 'Piano61', category: 'Music' }, Gone: { hidden: true } },
  });
  assert.deepEqual(ps.map((p) => p.repo), ['Piano']);
  assert.equal(ps[0].url, 'https://vskrch.github.io/Piano/');
});

test('a local project shows without a repo and links to its folder in this one', () => {
  const warnings = [];
  const ps = buildProjects({ repos: [repo('a')], overrides: { app: { local: true, order: 1 } }, warn: (m) => warnings.push(m) });
  assert.deepEqual(ps.map((p) => p.repo), ['app', 'a']);
  assert.equal(ps[0].url, 'https://vskrch.github.io/app/');
  assert.equal(ps[0].source, 'https://github.com/vskrch/vskrch.github.io/tree/main/public/app');
  assert.deepEqual(warnings, []);
});

test('a local project that gets its own Pages repo moves to it', () => {
  const [p] = buildProjects({ repos: [repo('app')], overrides: { app: { local: true, title: 'App' } } });
  assert.equal(p.title, 'App');
  assert.equal(p.url, 'https://vskrch.github.io/app/');
  assert.equal(p.source, 'https://github.com/vskrch/app');
});

test('a code project is listed below the gallery, never as a card', () => {
  const overrides = { tool: { code: true, title: 'Tool <1>', description: 'd' }, gone: { code: true, hidden: true }, app: { local: true } };
  const warnings = [];
  const cards = buildProjects({ repos: [repo('a'), repo('tool')], overrides, warn: (m) => warnings.push(m) });
  assert.deepEqual(cards.map((p) => p.repo), ['a', 'app']);
  const code = codeProjects(overrides);
  assert.deepEqual(code.map((c) => c.url), ['https://github.com/vskrch/tool']);
  const html = renderIndex(cards, { date: '2026-01-01', code });
  assert.ok(html.includes('Tool &lt;1&gt;'));
  assert.ok(!renderIndex(cards, { date: '2026-01-01' }).includes('code-h'));
  assert.deepEqual(warnings, []);
});

test('coverSvg is deterministic per name and differs between names', () => {
  assert.equal(coverSvg('alpha', '#d7ad62'), coverSvg('alpha', '#d7ad62'));
  assert.notEqual(coverSvg('alpha', '#d7ad62'), coverSvg('beta', '#d7ad62'));
  assert.match(coverSvg('alpha', '#d7ad62'), /^<svg /);
});

test('renderIndex shows filter chips only with 2+ categories and escapes untrusted text', () => {
  const mk = (category, desc = 'd') => ({
    repo: 'r' + category, title: 'T' + category, tagline: '', description: desc, category,
    accent: '#d7ad62', cover: null, shots: [], order: 1, featured: false, tags: [],
    url: 'https://vskrch.github.io/r/', source: 'https://github.com/vskrch/r',
  });
  const one = renderIndex([mk('Music')], { date: '2026-01-01' });
  assert.ok(!one.includes('data-filters'));
  const two = renderIndex([mk('Music'), mk('Games', '<script>alert(1)</script>')], { date: '2026-01-01' });
  assert.ok(two.includes('data-filters'));
  assert.ok(!two.includes('<script>alert'));
  assert.ok(two.includes('&lt;script&gt;'));
  assert.ok(!/ style=/.test(two), 'no inline styles (CSP)');
  assert.ok(!/<script(?![^>]*\bsrc=)/.test(two), 'no inline scripts (CSP)');
});

function serve(handler) {
  return new Promise((resolve) => {
    const server = http.createServer(handler).listen(0, '127.0.0.1', () =>
      resolve({ url: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }));
  });
}

test('fetchRepos paginates and sends the token', async () => {
  const seen = [];
  const s = await serve((req, res) => {
    seen.push({ url: req.url, auth: req.headers.authorization });
    const page = Number(new URL(req.url, 'http://x').searchParams.get('page') ?? 1);
    const n = page === 1 ? 100 : 1;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(Array.from({ length: n }, (_, i) => repo(`r${page}-${i}`))));
  });
  try {
    const all = await fetchRepos({ apiUrl: s.url, token: 'tkn' });
    assert.equal(all.length, 101);
    assert.equal(seen.length, 2);
    assert.match(seen[0].url, /^\/users\/vskrch\/repos\?per_page=100/);
    assert.equal(seen[0].auth, 'Bearer tkn');
  } finally { s.close(); }
});

test('fetchRepos rejects on HTTP errors and on timeouts', async () => {
  const bad = await serve((_q, res) => { res.statusCode = 403; res.end('{}'); });
  const slow = await serve(() => {});
  try {
    await assert.rejects(fetchRepos({ apiUrl: bad.url }), /403/);
    await assert.rejects(fetchRepos({ apiUrl: slow.url, timeoutMs: 100 }));
  } finally { bad.close(); slow.close(); }
});

test('main builds offline, and survives an unreachable API', async () => {
  for (const [argv, env] of [[['--offline'], {}], [[], { GITHUB_API_URL: 'http://127.0.0.1:1' }]]) {
    const outDir = await mkdtemp(path.join(tmpdir(), 'pp-'));
    const warnings = [];
    await main({ argv, env, root: ROOT, outDir, log() {}, warn: (m) => warnings.push(m) });
    const html = await readFile(path.join(outDir, 'index.html'), 'utf8');
    assert.ok(html.includes('https://vskrch.github.io/Piano/'));
    assert.ok(html.includes('https://vskrch.github.io/Quintara/'));
    assert.ok(warnings.length > 0);
    for (const f of ['404.html', 'assets/style.css', 'assets/app.js', 'robots.txt', 'favicon.svg']) {
      await access(path.join(outDir, f));
    }
  }
});

test('colliding slugs (a.b vs a-b) get distinct ids, classes and cover files', () => {
  const ps = buildProjects({ repos: [repo('a.b'), repo('a-b'), repo('solo')], overrides: {} });
  const slugs = Object.fromEntries(ps.map((p) => [p.repo, p.slug]));
  assert.notEqual(slugs['a.b'], slugs['a-b']);
  assert.match(slugs['a.b'], /^a-b-[0-9a-z]+$/);
  assert.equal(slugs.solo, 'solo'); // no hash when there is no collision
  const html = renderIndex(ps, { date: '2026-01-01' });
  const ids = [...html.matchAll(/ id="(t-[^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});

test('an empty gallery renders a message instead of an empty grid', () => {
  const html = renderIndex([], { date: '2026-01-01' });
  assert.ok(html.includes('Nothing here yet'));
  assert.ok(!html.includes('class="grid"'));
});

test('card covers keep their alt text, the first loads eagerly, and no manifest is linked', () => {
  const mk = (repo) => ({
    repo, title: repo, tagline: '', description: '', category: 'X', accent: '#d7ad62',
    cover: { src: 'assets/c.webp', alt: `Alt for ${repo}` }, shots: [], order: 1, featured: false, tags: [],
    url: 'https://vskrch.github.io/r/', source: 'https://github.com/vskrch/r',
  });
  const html = renderIndex([mk('one'), mk('two')], { date: '2026-01-01' });
  assert.match(html, /<img data-cover [^>]*alt="Alt for one"[^>]*fetchpriority="high"/);
  assert.match(html, /<img data-cover [^>]*alt="Alt for two"[^>]*loading="lazy"/);
  assert.ok(!/<a class="media-link"[^>]*>\s*<img/.test(html), 'image is not inside the hidden link');
  assert.ok(!html.includes('manifest'));
});

test('main falls back to projects.json when discovery finds no Pages repos', async () => {
  const s = await serve((_q, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify([repo('nopages', { has_pages: false })])); });
  try {
    const outDir = await mkdtemp(path.join(tmpdir(), 'pp-'));
    const warnings = [];
    const projects = await main({ argv: [], env: { GITHUB_API_URL: s.url }, root: ROOT, outDir, log() {}, warn: (m) => warnings.push(m) });
    assert.deepEqual(projects.map((p) => p.repo), ['Piano', 'bandshell', 'Quintara', 'wearabouts', 'gustling', 'kilovolt']);
    assert.ok(warnings.some((w) => /0 Pages repos/.test(w)));
  } finally { s.close(); }
});

test('wearabouts: the build scales the styles and stamps every file into the offline list', async () => {
  const out = await mkdtemp(path.join(tmpdir(), 'gf-'));
  try {
    await main({ argv: ['--offline'], env: {}, root: ROOT, outDir: out, log() {}, warn() {} });
    const dir = path.join(out, 'wearabouts');
    const sw = await readFile(path.join(dir, 'sw.js'), 'utf8');
    const files = JSON.parse(sw.match(/const FILES = (\{.*\});/)[1]);
    assert.match(sw, /const VERSION = '[0-9a-f]{12}';/);
    const html = await readFile(path.join(dir, 'index.html'), 'utf8');
    const used = [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+|[\w-]+\.(?:webmanifest|png|svg))"/g)].map((m) => m[1]);
    assert.ok(used.length >= 15);
    for (const f of [...used, 'index.html']) {
      assert.ok(files[f], `${f} is in the offline list`);
      assert.equal(createHash('sha256').update(await readFile(path.join(dir, f))).digest('hex').slice(0, 16), files[f], f);
    }
    assert.ok(!files['sw.js']);
    assert.doesNotMatch(html, /<script>/, 'no inline code');
  } finally { await rm(out, { recursive: true, force: true }); }
});

test('wearabouts: scaleCss changes sizes and leaves conditions, strings, urls and zero alone', () => {
  assert.equal(scaleCss('a{width:10px;margin:0px -4px}'), 'a{width:calc(var(--k, 1) * 10px);margin:0px calc(var(--k, 1) * -4px)}');
  for (const same of ['@media (max-width: 700px) {}', 'a{content:"5px"}', 'a{background:url(x5px.png)}', '/* 5px */', '@font-face{size-adjust:5px}', 'a{top:calc(var(--k, 1) * 6px)}']) assert.equal(scaleCss(same), same);
});

test("wearabouts: every garment that a men's outfit names is in the library", async () => {
  const kits = await readFile(path.join(ROOT, 'public', 'wearabouts', 'js', 'kits.js'), 'utf8');
  const ids = new Set([...kits.matchAll(/^ {4}K\('([a-z]+)'/gm)].map((m) => m[1]));
  const men = kits.slice(kits.indexOf('const MEN = {'), kits.indexOf('const MANKIT = {'));
  const used = [...men.matchAll(/\b[ltbsgeck]: '([a-z]+):/g)].map((m) => m[1]);
  assert.ok(used.length > 150);
  assert.deepEqual(used.filter((k) => !ids.has(k)), []);
});
