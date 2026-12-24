// Offline support for Go Figure. Scope: /go-figure/ only.
// The saved copy is shown at once and refreshed in the background, so a new version appears at the next open.
const PREFIX = 'go-figure-';
const CACHE = `${PREFIX}v1`; // raise only when a file in SHELL is renamed or removed
const SHELL = ['./', 'ai.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-512-maskable.png', 'apple-touch-icon.png'];
const url = (p) => new URL(p, self.registration.scope).href;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(SHELL.map((p) => new Request(url(p), { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // caches are shared by every app on this origin: delete only our own
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  const key = req.mode === 'navigate' ? url('./') : req.url.split(/[?#]/)[0];
  if (!SHELL.some((p) => url(p) === key)) return;
  const fresh = fetch(key, { cache: 'no-cache' }).then(async (res) => {
    if (!res.ok) return res;
    const cache = await caches.open(CACHE), old = await cache.match(key), tag = (r) => r && (r.headers.get('etag') || r.headers.get('last-modified'));
    const changed = old && tag(old) !== tag(res);
    await cache.put(key, res.clone());
    // the page on the screen is the old one: it offers a reload
    if (changed && /\/$|\.js$/.test(key)) (await self.clients.matchAll()).forEach((c) => c.postMessage('new-version'));
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  e.respondWith(caches.open(CACHE).then((c) => c.match(key)).then((hit) => hit || fresh));
});
