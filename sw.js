/* Bloom service worker. Every cache name starts with "bloom-shell-"; other apps on this origin are never touched. */
const SHELL = 'bloom-shell-v24';
/* recordings for Listen: filled as they are heard (or by Settings), never precached, and kept when the shell changes */
const AUDIO = 'bloom-audio-v1';
const FILES = ['./', 'index.html', 'css/app.css', 'css/globe.css', 'js/kb.js', 'js/db.js', 'js/sound.js', 'js/vendor/qrcode.js', 'js/sync.js', 'js/calc.js', 'js/insights.js', 'js/ui.js', 'js/speech-text.js', 'js/viz.js',
  'js/rate.js', 'js/reads.js', 'js/listen.js', 'js/explore.js', 'js/globe-data.js', 'js/globe.js', 'js/app.js', 'js/sync-ui.js', 'icons/favicon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/stipple.png', 'icons/mug-dither.png', 'icons/mug-dither-dark.png',
  'fonts/doto.woff2', 'fonts/space-grotesk.woff2', 'fonts/space-mono-400.woff2', 'fonts/space-mono-700.woff2',
  'manifest.webmanifest', 'icons/icon-maskable-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('bloom-shell-') && k !== SHELL).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function swr(cacheName, req, fallback) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(req, { ignoreSearch: !!fallback });
  /* revalidate with the server (never a stale HTTP cache copy), and never store a fragment: a link address can carry the sync key */
  const key = req.url.split('#')[0];
  const net = fetch(key, { cache: 'no-cache' }).then(res => { if (res && res.ok) cache.put(key, res.clone()); return res; });
  if (hit) { net.catch(() => {}); return hit; }
  try { return await net; } catch (err) { return fallback ? cache.match(fallback) : Response.error(); }
}

/* the list of recordings is network first; a recording is named by its text, so it is cache first once heard */
async function audioFile(url, list) {
  const cache = await caches.open(AUDIO), key = url.split('#')[0].split('?')[0];
  if (!list) { const hit = await cache.match(key); if (hit) return hit; }
  try {
    const res = await fetch(key, { cache: 'no-cache' }); /* by address, without the media element's Range header, so a whole file is stored */
    if (res.status === 200) await cache.put(key, res.clone()).catch(() => {});
    return res;
  } catch (err) { return (list && await cache.match(key)) || Response.error(); }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith(new URL('audio/', self.registration.scope).pathname)) return e.respondWith(audioFile(req.url, url.pathname.endsWith('.json')));
  if (url.pathname.endsWith('manifest.webmanifest')) {
    return e.respondWith(fetch(req).catch(() => caches.open(SHELL).then(c => c.match(req, { ignoreSearch: true })).then(r => r || Response.error())));
  }
  e.respondWith(swr(SHELL, req, req.mode === 'navigate' ? 'index.html' : null));
});
