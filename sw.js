// Speak N Spell Service Worker — Clean Offline Caching & Persistent Bounded Media Cache
const STATIC_CACHE = 'speak-n-spell-static-v15';
const MEDIA_CACHE = 'speak-n-spell-media-v1';
const ACTIVE_CACHES = new Set([STATIC_CACHE, MEDIA_CACHE]);
const MAX_MEDIA_ENTRIES = 160;

function isAllowedMediaUrl(url) {
  return url.protocol === 'https:' && url.hostname === 'api.iconify.design';
}

const STATIC_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.json',
  './icon.svg',
  './icon-192.png',
  './icon-512.png',
  './js/app.js',
  './js/mascot.js',
  './js/media.js',
  './js/print.js',
  './js/starter-icons.js',
  './js/speech-engine.js',
  './js/syllables.js',
  './js/vad-worklet.js',
  './js/whisper-fallback.js',
  './js/whisper-worker.js'
];

async function trimMediaCache(cache) {
  try {
    const keys = await cache.keys();
    if (keys.length <= MAX_MEDIA_ENTRIES) return;
    const excess = keys.length - MAX_MEDIA_ENTRIES;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  } catch {
    // Ignore transient Cache Storage eviction errors
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(STATIC_CACHE).then((staticCache) => staticCache.addAll(STATIC_ASSETS))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.map((key) => (!ACTIVE_CACHES.has(key) ? caches.delete(key) : Promise.resolve()))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // 1. HTML Navigation: Network-first with non-blocking cache update & offline fallback
  if (request.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(
              caches.open(STATIC_CACHE).then((cache) => cache.put('./index.html', copy)).catch(() => {})
            );
          }
          return response;
        } catch {
          const cache = await caches.open(STATIC_CACHE);
          return (
            (await cache.match('./index.html')) ||
            (await cache.match('./')) ||
            new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })
          );
        }
      })()
    );
    return;
  }

  // 2. Same-origin app assets: Network-first with non-blocking cache write & search-ignoring fallback
  if (url.origin === self.location.origin) {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(request);
          if (res && res.ok) {
            const copy = res.clone();
            event.waitUntil(
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy)).catch(() => {})
            );
          }
          return res;
        } catch {
          const cache = await caches.open(STATIC_CACHE);
          const cached =
            (await cache.match(request)) ||
            (await cache.match(request, { ignoreSearch: true }));
          return (
            cached ||
            new Response('', { status: 503, headers: { 'Content-Type': 'text/plain' } })
          );
        }
      })()
    );
    return;
  }

  // 3. Line-art SVG illustration assets (Iconify): Cache-first with strict host allowlist
  if (isAllowedMediaUrl(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(MEDIA_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const res = await fetch(request);
          if (res && res.ok) {
            const copy = res.clone();
            event.waitUntil(
              cache.put(request, copy).then(() => trimMediaCache(cache)).catch(() => {})
            );
          }
          return res;
        } catch {
          return new Response('', { status: 408, headers: { 'Content-Type': 'text/plain' } });
        }
      })()
    );
  }
});
