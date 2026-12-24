// Finishes the Wearabouts app in dist/: scales its style sheet, and gives its service worker the list of files with their hashes.
import { readFile, writeFile, readdir, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

// sizes that follow --k already, comments, strings, url(), at-rule conditions and @font-face / @property blocks stay as they are; every other Npx follows --k
const PX = /calc\(var\(--k[^)]*\) \* [^)]*\)|\/\*[\s\S]*?\*\/|url\(\s*(?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|[^)"']*)\s*\)|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|@(?:media|supports|container)[^{]*|@(?:font-face|property)[^{]*\{[^}]*\}|(^|[^\w#.-])(-?)(\d*\.?\d+)px\b/g;
export const scaleCss = (css) => css.replace(PX, (m, pre, sign, n) => (n == null || +n === 0 ? m : `${pre}calc(var(--k, 1) * ${sign}${n}px)`));

const SKIP = new Set(['sw.js', 'NOTICE.txt', 'LICENSE.txt']);
export async function listFiles(dir, base = '') {
  const out = [];
  for (const e of await readdir(path.join(dir, base), { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...await listFiles(dir, rel));
    else if (!SKIP.has(rel) && !e.name.startsWith('.')) out.push(rel);
  }
  return out.sort();
}

export async function finishWearabouts(dir) {
  await rm(path.join(dir, 'README.md'), { force: true }); // for readers of the repository
  const css = path.join(dir, 'css', 'style.css');
  await writeFile(css, scaleCss(await readFile(css, 'utf8')));
  const files = {};
  for (const f of await listFiles(dir)) files[f] = createHash('sha256').update(await readFile(path.join(dir, f))).digest('hex').slice(0, 16);
  const sw = path.join(dir, 'sw.js');
  const source = await readFile(sw, 'utf8');
  const version = createHash('sha256').update(JSON.stringify(files) + source).digest('hex').slice(0, 12);
  const stamped = source.replace("const VERSION = 'dev';", `const VERSION = '${version}';`).replace('const FILES = {};', `const FILES = ${JSON.stringify(files)};`);
  if (!stamped.includes(version) || !stamped.includes('"index.html"')) throw new Error('wearabouts: sw.js has no VERSION or FILES line to fill in');
  await writeFile(sw, stamped);
  return { version, files };
}
