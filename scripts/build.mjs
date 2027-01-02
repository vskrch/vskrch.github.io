#!/usr/bin/env node
// Builds the Potato Projects landing site into dist/. Node 24 or newer, built-ins only.
//   node scripts/build.mjs [--offline]
// Env: GITHUB_TOKEN (optional, raises the API rate limit), GITHUB_API_URL (default https://api.github.com),
//      SOURCE_DATE_EPOCH (pins the build date).
import { readFile, writeFile, mkdir, cp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { finishWearabouts } from './wearabouts.mjs';

export const OWNER = 'vskrch';
export const SITE_URL = `https://${OWNER}.github.io/`;
const SELF_REPO = `${OWNER}.github.io`;
const COVER_W = 1280; // every cover/screenshot is 16:10, see README
const COVER_H = 800;
const PALETTE = ['#d7ad62', '#3ccf9e', '#e0896a', '#7aa2f7', '#b794f6', '#e5a8b8'];
const HEX = /^#[0-9a-f]{6}$/i;

// ---------- small helpers ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'p';

export function humanize(name) {
  return name.split(/[-_.\s]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

function hash(str) { // FNV-1a
  let h = 0x811c9dc5;
  for (const c of str) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h;
}

function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => '#' + rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');

// ---------- generated cover ----------

/** Deterministic 16:10 SVG cover seeded from the repo name, tinted with the accent. */
export function coverSvg(name, accent) {
  const h = hash(name);
  const r = rng(h);
  const kind = h % 3;
  const base = '#0d1117';
  const lift = mix(base, accent, 0.22);
  const cx = Math.round(COVER_W * (0.55 + r() * 0.4));
  const cy = Math.round(COVER_H * (0.2 + r() * 0.6));
  let art = '';
  if (kind === 0) { // rings
    for (let i = 1; i <= 9; i++) {
      art += `<circle cx="${cx}" cy="${cy}" r="${70 + i * 85}" fill="none" stroke="${accent}" stroke-opacity="${(0.34 - i * 0.03).toFixed(2)}" stroke-width="2"/>`;
    }
  } else if (kind === 1) { // diagonal stripes
    const angle = -20 - Math.round(r() * 25);
    art += `<g transform="rotate(${angle} ${COVER_W / 2} ${COVER_H / 2})" stroke="${accent}" stroke-opacity="0.16" stroke-width="3">`;
    for (let x = -600; x < COVER_W + 600; x += 38) art += `<line x1="${x}" y1="-600" x2="${x}" y2="${COVER_H + 600}"/>`;
    art += '</g>';
  } else { // halftone dots
    for (let y = 20; y < COVER_H; y += 40) {
      for (let x = 20; x < COVER_W; x += 40) {
        const d = Math.hypot(x - cx, y - cy) / 700;
        const rad = Math.max(0, 9 - d * 9);
        if (rad > 0.6) art += `<circle cx="${x}" cy="${y}" r="${rad.toFixed(1)}" fill="${accent}" fill-opacity="0.45"/>`;
      }
    }
  }
  const initial = esc([...name][0].toUpperCase());
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${COVER_W} ${COVER_H}" width="${COVER_W}" height="${COVER_H}">`
    + `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${lift}"/><stop offset="1" stop-color="${base}"/></linearGradient>`
    + `<radialGradient id="v" cx="0.5" cy="0.5" r="0.75"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.45"/></radialGradient></defs>`
    + `<rect width="${COVER_W}" height="${COVER_H}" fill="url(#g)"/>${art}<rect width="${COVER_W}" height="${COVER_H}" fill="url(#v)"/>`
    + `<text x="90" y="${COVER_H - 90}" font-family="ui-serif,Georgia,serif" font-size="360" font-weight="700" fill="${accent}" fill-opacity="0.92">${initial}</text></svg>`;
}

// ---------- discovery ----------

/** Lists the owner's public repos from the GitHub API (paginated). Rejects on any failure. */
export async function fetchRepos({ apiUrl = 'https://api.github.com', token, timeoutMs = 8000, fetchImpl = fetch } = {}) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'potato-projects-build' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const all = [];
  for (let page = 1; page <= 20; page++) {
    const res = await fetchImpl(`${apiUrl}/users/${OWNER}/repos?per_page=100&page=${page}`, { headers, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) throw new Error(`GitHub API responded ${res.status}`);
    const batch = await res.json();
    if (!Array.isArray(batch)) throw new Error('GitHub API returned an unexpected payload');
    all.push(...batch);
    if (batch.length < 100) break;
  }
  return all;
}

export function selectRepos(raw) {
  return raw.filter((r) => !r.private && !r.fork && !r.archived && r.has_pages === true && r.name !== SELF_REPO);
}

/** Merges discovered repos (or null when offline) with the curated overrides into card data. */
export function buildProjects({ repos, overrides, warn = () => {} }) {
  const byName = repos === null
    ? Object.fromEntries(Object.keys(overrides).map((n) => [n, { name: n }]))
    : Object.fromEntries(repos.map((r) => [r.name, r]));
  if (repos !== null) {
    for (const n of Object.keys(overrides)) if (!byName[n] && !overrides[n].local && !overrides[n].code) warn(`override "${n}" has no matching public Pages repo, skipped`);
  }
  for (const [n, o] of Object.entries(overrides)) if (o.local && !byName[n]) byName[n] = { name: n, here: true }; // lives in public/<name>/, until a repo of its own has Pages
  const projects = [];
  for (const [name, r] of Object.entries(byName)) {
    const o = overrides[name] ?? {};
    if (o.hidden || o.code) continue;
    const accent = HEX.test(o.accent ?? '') ? o.accent : PALETTE[hash(name) % PALETTE.length];
    const cover = o.cover ? { src: o.cover, alt: o.coverAlt ?? `${o.title ?? humanize(name)} preview` } : null;
    projects.push({
      repo: name,
      title: o.title ?? humanize(name),
      tagline: o.tagline ?? '',
      description: o.description ?? r.description ?? '',
      category: o.category ?? 'Other',
      accent,
      cover,
      shots: o.screenshots ?? [],
      order: o.order ?? 1000,
      featured: o.featured === true,
      tags: o.tags ?? r.topics ?? [],
      url: `${SITE_URL}${encodeURIComponent(name)}/`,
      source: `https://github.com/${OWNER}/${r.here ? `${SELF_REPO}/tree/main/public/` : ''}${encodeURIComponent(name)}`,
    });
  }
  // "a.b" and "a-b" slug alike; colliding projects all get a short hash so ids, classes and files stay unique.
  const seen = new Map();
  for (const p of projects) seen.set(slug(p.repo), (seen.get(slug(p.repo)) ?? 0) + 1);
  for (const p of projects) p.slug = seen.get(slug(p.repo)) > 1 ? `${slug(p.repo)}-${hash(p.repo).toString(36).slice(0, 4)}` : slug(p.repo);
  return projects.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
}

/** Curated repos with nothing to open in a browser (code: true). They are listed below the gallery, and only when curated. */
export const codeProjects = (overrides) => Object.entries(overrides).filter(([, o]) => o.code && !o.hidden)
  .map(([name, o]) => ({ title: o.title ?? humanize(name), description: o.description ?? '', category: o.category ?? 'Code', order: o.order ?? 1000, url: `https://github.com/${OWNER}/${encodeURIComponent(name)}` }))
  .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));

// ---------- templates ----------

const mark = `<svg class="mark" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true" focusable="false"><defs><linearGradient id="pg" x1="0.15" y1="0" x2="0.85" y2="1"><stop offset="0" stop-color="#efcf8e"/><stop offset="1" stop-color="#c0903f"/></linearGradient></defs><path d="M7.4 8.2C9.8 4.3 15.6 2.8 20.8 4.7c5.6 2 9 6.5 8.4 12-.6 5.7-4.7 10.7-10.7 11.6-4.4.7-8.2-.4-11.3-3C3.2 21.6 2 17.6 3.1 13.5c.6-2 2.1-3.7 4.3-5.3z" fill="url(#pg)"/><path d="M9 9.2c1.7-2.1 4.4-3.3 7.2-3.3" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="1.6" stroke-linecap="round"/><g fill="#7a5513" fill-opacity=".5"><ellipse cx="11.5" cy="12.5" rx="1.4" ry="1"/><ellipse cx="21" cy="14.5" rx="1.3" ry=".95"/><ellipse cx="14" cy="21" rx="1.2" ry=".85"/><ellipse cx="23" cy="21.5" rx="1" ry=".75"/></g></svg>`;
const arrow = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="M5 3h8v8M13 3 3 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const CSP = "default-src 'none'; img-src 'self'; style-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'";
const OG_IMG = `${SITE_URL}og.png`;
const DESC = 'Small, finished things for the browser. Free apps and games that run in your browser and install like native apps.';

const formatDate = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function shell({ title, description, body, date, robots, canonical }) {
  const iso = date.slice(0, 10);
  const shown = formatDate(new Date(iso));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="color-scheme" content="dark light">
<meta name="theme-color" content="#0d1117" media="(prefers-color-scheme: dark)">
<meta name="theme-color" content="#faf6ee" media="(prefers-color-scheme: light)">${robots ? `\n<meta name="robots" content="${robots}">` : ''}
<link rel="canonical" href="${canonical}">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Potato Projects">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${OG_IMG}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${OG_IMG}">
<link rel="stylesheet" href="/assets/style.css">
<script src="/assets/app.js" defer></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap bar">
    <a class="brand" href="/" aria-label="Potato Projects, home">${mark}<span>Potato Projects</span></a>
    <nav aria-label="Elsewhere"><a class="navlink" href="https://github.com/${OWNER}">GitHub</a></nav>
  </div>
</header>
${body}
<footer class="site-footer">
  <div class="wrap foot">
    <p>Built <time datetime="${iso}">${shown}</time></p>
    <p class="foot-links"><a href="https://github.com/${OWNER}">github.com/${OWNER}</a><a href="https://github.com/${OWNER}/${SELF_REPO}">Source of this site</a></p>
  </div>
</footer>
</body>
</html>
`;
}

function cardHtml(p, index, generatedCovers) {
  const cls = `p-${p.slug ?? slug(p.repo)}`;
  const cover = p.cover ?? { src: generatedCovers.get(p.repo), alt: `Generated cover for ${p.title}` };
  const all = p.cover ? [cover, ...p.shots] : [];
  const thumbs = all.length > 1
    ? `\n    <div class="shots" data-shots hidden>${all.map((s, n) => `<button type="button" class="shot" data-src="/${esc(s.src)}" data-alt="${esc(s.alt)}" aria-pressed="${n === 0}" aria-label="Show screenshot ${n + 1} of ${all.length} for ${esc(p.title)}"><img src="/${esc(s.src)}" alt="" width="${COVER_W}" height="${COVER_H}"></button>`).join('')}</div>`
    : '';
  return `<li class="cell${p.featured ? ' featured' : ''}" data-card data-category="${esc(p.category)}">
  <article class="card ${cls}" aria-labelledby="t-${cls}">
    <div class="media">
      <img data-cover src="/${esc(cover.src)}" alt="${esc(cover.alt)}" width="${COVER_W}" height="${COVER_H}"${index === 0 ? ' fetchpriority="high"' : ' loading="lazy" decoding="async"'}>
      <a class="media-link" href="${p.url}" tabindex="-1" aria-hidden="true"></a>
    </div>${thumbs}
    <div class="body">
      <p class="cat"><span class="dot" aria-hidden="true"></span>${esc(p.category)}</p>
      <h3 id="t-${cls}">${esc(p.title)}</h3>${p.tagline ? `\n      <p class="tagline">${esc(p.tagline)}</p>` : ''}${p.description ? `\n      <p class="desc">${esc(p.description)}</p>` : ''}${p.tags.length ? `\n      <ul class="tags" aria-label="Topics">${p.tags.slice(0, 6).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      <div class="actions">
        <a class="btn primary" href="${p.url}" aria-label="Open ${esc(p.title)}">Open ${arrow}</a>
        <a class="btn ghost" href="${p.source}" aria-label="${esc(p.title)} source on GitHub">Source</a>
      </div>
    </div>
  </article>
</li>`;
}

export function renderIndex(projects, { date, generatedCovers = new Map(), code = [] } = {}) {
  const cats = [...new Set(projects.map((p) => p.category))];
  const filters = cats.length >= 2
    ? `<nav class="filters" data-filters aria-label="Filter projects by category" hidden>
        <button type="button" class="chip" data-cat="" aria-pressed="true">All</button>${cats.map((c) => `<button type="button" class="chip" data-cat="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('')}
      </nav>`
    : '';
  const n = projects.length;
  const body = `<main id="main">
  <section class="hero" aria-labelledby="hero-h">
    <div class="wrap">
      <h1 id="hero-h">Small, finished things <span class="shine">for the browser.</span></h1>
      <p class="lede">Free apps and games that run in your browser and install like native apps.</p>
    </div>
  </section>
  <section class="gallery" aria-labelledby="projects-h">
    <div class="wrap">
      <div class="section-head">
        <h2 id="projects-h">Projects <span class="count" data-status aria-live="polite">${n} ${n === 1 ? 'project' : 'projects'}</span></h2>
        ${filters}
      </div>
${n === 0
    ? '      <p class="empty">Nothing here yet. New projects appear after the next build.</p>'
    : `      <ul class="grid" role="list">
${projects.map((p, i) => cardHtml(p, i, generatedCovers)).join('\n')}
      </ul>`}
    </div>
  </section>${code.length ? `
  <section class="code" aria-labelledby="code-h">
    <div class="wrap">
      <h2 id="code-h">Code and tools</h2>
      <ul class="code-list" role="list">${code.map((c) => `
        <li><a href="${c.url}"><strong>${esc(c.title)}</strong> ${arrow}</a><span class="code-cat">${esc(c.category)}</span><p>${esc(c.description)}</p></li>`).join('')}
      </ul>
    </div>
  </section>` : ''}
</main>`;
  return shell({ title: 'Potato Projects', description: DESC, body, date, canonical: SITE_URL });
}

export function render404({ date }) {
  const body = `<main id="main">
  <section class="hero notfound" aria-labelledby="nf-h">
    <div class="wrap">
      <p class="eyebrow">404</p>
      <h1 id="nf-h">This page <span class="shine">isn't here.</span></h1>
      <p class="lede">The link may be old or mistyped. The projects are all on the front page.</p>
      <p><a class="btn primary" href="/">Back to Potato Projects</a></p>
    </div>
  </section>
</main>`;
  return shell({ title: 'Page not found - Potato Projects', description: DESC, body, date, robots: 'noindex', canonical: SITE_URL });
}

// ---------- build ----------

export async function main({ argv = process.argv.slice(2), env = process.env, root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), outDir, log = console.log, warn = console.warn } = {}) {
  const dist = outDir ?? path.join(root, 'dist');
  const overrides = JSON.parse(await readFile(path.join(root, 'projects.json'), 'utf8'));

  let repos = null;
  if (argv.includes('--offline')) {
    warn('[build] --offline: using projects.json only');
  } else {
    try {
      const raw = await fetchRepos({ apiUrl: env.GITHUB_API_URL || 'https://api.github.com', token: env.GITHUB_TOKEN });
      repos = selectRepos(raw);
      if (repos.length === 0 && Object.keys(overrides).length > 0) {
        warn('[build] warning: discovery found 0 Pages repos but projects.json has entries; using projects.json only');
        repos = null;
      }
      if (repos) log(`[build] discovered ${repos.length} Pages repo(s) of ${raw.length}: ${repos.map((r) => r.name).join(', ') || '(none)'}`);
    } catch (e) {
      warn(`[build] warning: GitHub discovery failed (${e.message}); using projects.json only`);
    }
  }

  const projects = buildProjects({ repos, overrides, warn: (m) => warn(`[build] warning: ${m}`) });
  log(`[build] ${projects.length} project(s): ${projects.map((p) => p.repo).join(', ')}`);

  const epoch = env.SOURCE_DATE_EPOCH ? Number(env.SOURCE_DATE_EPOCH) * 1000 : Date.now();
  const date = new Date(epoch).toISOString();

  await rm(dist, { recursive: true, force: true });
  await mkdir(path.join(dist, 'assets', 'covers'), { recursive: true });
  await cp(path.join(root, 'public'), dist, { recursive: true });
  if (existsSync(path.join(dist, 'wearabouts', 'sw.js'))) await finishWearabouts(path.join(dist, 'wearabouts'));
  if (existsSync(path.join(root, 'assets'))) await cp(path.join(root, 'assets'), path.join(dist, 'assets'), { recursive: true });
  await cp(path.join(root, 'src', 'app.js'), path.join(dist, 'assets', 'app.js'));

  const generatedCovers = new Map();
  for (const p of projects) {
    if (p.cover && !existsSync(path.join(root, p.cover.src))) { warn(`[build] warning: cover ${p.cover.src} not found, using a generated cover`); p.cover = null; }
    p.shots = p.shots.filter((s) => existsSync(path.join(root, s.src)) || (warn(`[build] warning: screenshot ${s.src} not found, skipped`), false));
    if (!p.cover) {
      const rel = `assets/covers/${p.slug}.svg`;
      await writeFile(path.join(dist, rel), coverSvg(p.repo, p.accent));
      generatedCovers.set(p.repo, rel);
    }
  }

  const accentCss = projects.map((p) => `.p-${p.slug}{--accent:${p.accent}}`).join('\n');
  await writeFile(path.join(dist, 'assets', 'style.css'), `${await readFile(path.join(root, 'src', 'style.css'), 'utf8')}\n/* generated per-project accents */\n${accentCss}\n`);
  await writeFile(path.join(dist, 'index.html'), renderIndex(projects, { date, generatedCovers, code: codeProjects(overrides) }));
  await writeFile(path.join(dist, '404.html'), render404({ date }));
  log(`[build] wrote ${path.relative(process.cwd(), dist) || '.'}`);
  return projects;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
