const CACHE_PREFIX = 'naughty-family-';
const CACHE_NAME = 'naughty-family-v1';

// Core shell & static assets precached on install
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/assets/aistudio/1_ac33bc51.png',
  '/assets/aistudio/2_d20e4f98.png',
  '/assets/aistudio/3_2c52cdc7.png',
  '/assets/aistudio/4_cd1ac03c.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Cache each URL individually so one transient failure never breaks SW install
      await Promise.allSettled(
        PRECACHE_URLS.map(async (url) => {
          const res = await fetch(new Request(url, { cache: 'reload' }));
          if (res.ok) {
            await cache.put(url, res);
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    ).then(() => self.clients.claim())
  );
});

// Allows the client to warm the cache with hashed Vite JS/CSS assets on first load
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CACHE_URLS' && Array.isArray(data.urls)) {
    event.waitUntil(
      caches.open(CACHE_NAME).then(async (cache) => {
        await Promise.allSettled(
          data.urls.map(async (rawUrl) => {
            try {
              const url = new URL(rawUrl, self.location.origin);
              if (url.origin !== self.location.origin) return;
              if (url.pathname === '/sw.js' || url.pathname.startsWith('/api/')) return;
              const existing = await cache.match(url.href);
              if (existing) return;
              const res = await fetch(url.href);
              if (res && res.ok && res.type === 'basic') {
                await cache.put(url.href, res);
              }
            } catch {
              // Ignore individual warm-cache errors
            }
          })
        );
      })
    );
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never intercept non-GET requests (POST/PUT/DELETE/etc.)
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only handle same-origin requests; never touch external APIs or browser storage
  if (url.origin !== self.location.origin) return;

  // Never intercept API routes or the Service Worker script itself
  if (url.pathname.startsWith('/api/') || url.pathname === '/sw.js') return;

  // 1) Navigation / HTML: Network-First so new Vercel deploys appear immediately,
  //    falling back to cached index.html when offline.
  if (request.mode === 'navigate' || request.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put('/index.html', copy);
            });
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          return (
            (await cache.match('/index.html')) ||
            (await cache.match('/')) ||
            new Response('Offline', { status: 503, statusText: 'Offline' })
          );
        })
    );
    return;
  }

  // 2) Manifest: Network-First with cache fallback so icon/name updates apply cleanly
  if (url.pathname === '/manifest.json') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // 3) Hashed Vite JS/CSS bundles & static assets: Cache-First with runtime caching
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) {
        return cached;
      }
      return fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => {
          // Graceful miss when completely offline and uncached
          return Response.error();
        });
    })
  );
});
