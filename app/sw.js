// Service Worker for 100% Offline Play — 60 SECONDS TO BETRAYAL
// v4: Safe against Cloudflare /index.html -> / redirects (fixes Chrome Android ERR_FAILED)
const CACHE_NAME = '60s-betrayal-pwa-v9';

const APP_ASSETS = [
  './',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './js/config.js',
  './js/storage.js',
  './js/audio.js',
  './js/textures.js',
  './js/levels.js',
  './js/dialogue.js',
  './js/engine.js',
  './js/renderer.js',
  './js/main.js',
];

// Strip the redirected flag so Chrome never rejects a cached navigation response with ERR_FAILED
async function toCleanResponse(resp) {
  if (!resp || !resp.redirected) return resp;
  const body = await resp.blob();
  return new Response(body, {
    status: resp.status,
    statusText: resp.statusText,
    headers: resp.headers,
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        await Promise.all(
          APP_ASSETS.map(async (url) => {
            try {
              const resp = await fetch(url, { cache: 'reload' });
              if (resp && resp.ok) {
                const clean = await toCleanResponse(resp);
                await cache.put(url, clean);
              }
            } catch {
              // Skip transient failure without breaking SW install
            }
          })
        );
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((oldKey) => caches.delete(oldKey)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.origin !== self.location.origin) return;

  // Navigation requests (opening / or /index.html or installed PWA icon):
  // Network-first with clean non-redirected fallback to cached './'
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then(async (resp) => {
          const clean = await toCleanResponse(resp);
          if (clean && clean.ok) {
            const copy = clean.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./', copy));
          }
          return clean;
        })
        .catch(async () => {
          const cached = await caches.match('./');
          return cached ? toCleanResponse(cached) : Response.error();
        })
    );
    return;
  }

  // Static assets: network-first with cache fallback so updates stay 100% in sync (still 100% offline-ready!)
  event.respondWith(
    fetch(event.request)
      .then(async (resp) => {
        if (resp && resp.ok && resp.type === 'basic') {
          const clean = await toCleanResponse(resp);
          const copy = clean.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          return clean;
        }
        return resp;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        return cached ? toCleanResponse(cached) : caches.match('./');
      })
  );
});
