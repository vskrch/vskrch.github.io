#!/usr/bin/env node
// Builds Wearabouts for Vercel into dist-vercel/: the app at the root, on the same origin as its server (api/index.mjs).
//   node scripts/vercel.mjs        SITE_URL: the address of the site, when it is not the production address of the Vercel project
import { copyFile, cp, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { finishWearabouts } from './wearabouts.mjs';

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Not found - Wearabouts</title>
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;background:#6b8096;color:#fff;font:17px/1.5 system-ui,sans-serif}h1{margin:0;font-size:32px;line-height:1.2}p{margin:0}a{display:inline-block;margin-top:12px;padding:10px 18px;border-radius:10px;background:#fff;color:#111;font-weight:600;text-decoration:none}a:focus-visible{outline:2px solid #fff;outline-offset:3px}</style>
</head>
<body>
<main>
<h1>There is no such page</h1>
<p>The address may have a mistake in it.</p>
<p><a href="/">Open Wearabouts</a></p>
</main>
</body>
</html>
`;

function siteUrl(env) {
  const host = env.VERCEL_PROJECT_PRODUCTION_URL;
  return new URL(env.SITE_URL || (host ? `https://${host}` : 'http://localhost:3000')).href.replace(/\/+$/, '');
}

// a change that finds nothing to change stops the build: the page has moved on, and this script must follow
async function edit(file, changes) {
  let text = await readFile(file, 'utf8');
  for (const [find, put] of changes) {
    if (!find.test(text)) throw new Error(`vercel: ${path.basename(file)} has nothing that matches ${find}`);
    text = text.replace(find, put);
  }
  await writeFile(file, text);
}

export async function main({ root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), outDir, env = process.env } = {}) {
  const out = outDir ?? path.join(root, 'dist-vercel'), site = siteUrl(env);
  await rm(out, { recursive: true, force: true });
  await cp(path.join(root, 'public', 'wearabouts'), out, { recursive: true });
  const to = (value) => (m, before, after) => `${before}${value}${after}`;
  await edit(path.join(out, 'index.html'), [
    [/(<link rel="canonical" href=")[^"]*(")/, to(`${site}/`)],
    [/(<meta property="og:url" content=")[^"]*(")/, to(`${site}/`)],
    [/(<meta property="og:image" content=")[^"]*(")/, to(`${site}/og.jpg`)],
    [/<meta charset="utf-8">/, (m) => `${m}\n<meta name="wearabouts-server" content="same-origin">`], // this origin is also the server
  ]);
  await edit(path.join(out, 'privacy.html'), [[/GitHub Pages, which hosts it/, 'Vercel, which hosts it']]);
  const { version, files } = await finishWearabouts(out); // after the changes, so that the hashes are of the files as served
  // for links and for robots, not part of the app: the service worker does not keep these
  await copyFile(path.join(root, 'assets', 'projects', 'wearabouts', 'og.jpg'), path.join(out, 'og.jpg'));
  await writeFile(path.join(out, 'robots.txt'), 'User-agent: *\nDisallow: /v1/\nDisallow: /admin/\nDisallow: /mcp\nDisallow: /oauth/\n');
  await writeFile(path.join(out, '404.html'), PAGE);
  return { site, version, files };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((x) => console.log(`[vercel] ${Object.keys(x.files).length} files, version ${x.version}, for ${x.site}`)).catch((e) => { console.error(e.message); process.exit(1); });
}
