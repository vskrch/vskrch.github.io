// Offline support for Go Figure. Scope: /go-figure/ only.
// Each version of the app is one cache that is filled completely or not at all, so files of two versions never mix.
// scripts/go-figure.mjs writes the version and the file list (path -> first 16 hex digits of the SHA-256) into the two lines below.
const VERSION = 'dev';
const FILES = {};
const PREFIX = 'go-figure-';
const CACHE = PREFIX + VERSION;
const url = (p) => new URL(p, self.registration.scope).href;

async function take(cache, p) {
  const res = await fetch(url(p === 'index.html' ? './' : p), { cache: 'reload' });
  if (!res.ok) throw new Error(`${p}: ${res.status}`);
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', await res.clone().arrayBuffer()));
  // a server in the middle of a release can still give an old file: then this version is not installed, and the browser tries again later
  if ([...sum.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('') !== FILES[p]) throw new Error(`${p}: not the file of this version`);
  await cache.put(url(p), res);
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    try { await Promise.all(Object.keys(FILES).map((p) => take(cache, p))); } catch (err) { await caches.delete(CACHE); throw err; }
    // the first release kept everything in one cache and never waited: take over from it at once
    if (await caches.has(`${PREFIX}v1`)) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  // caches are shared by every app on this origin: delete only our own
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// the page asks for this when the person presses Reload
self.addEventListener('message', (e) => { if (e.data === 'use-new-version') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  const key = req.mode === 'navigate' ? 'index.html' : req.url.split(/[?#]/)[0].slice(self.registration.scope.length) || 'index.html';
  if (!Object.hasOwn(FILES, key)) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(url(key))).then((hit) => hit || fetch(req)));
});
