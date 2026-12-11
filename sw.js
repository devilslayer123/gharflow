const CACHE_NAME = 'gharflow-v3';
const ASSETS = [
  './',
  './manifest.webmanifest',
  './assets/icon.svg',
  './css/styles.css',
  './lib/echarts.min.js',
  './lib/dexie.min.js',
  './lib/lucide.min.js',
  './lib/jspdf.umd.min.js',
  './lib/jspdf.plugin.autotable.min.js',
  './src/db.js',
  './src/analytics.js',
  './src/backup.js',
  './src/charts.js',
  './src/app.js'
];

// Safari strictly rejects any Service Worker response with response.redirected === true.
// Re-wrapping strips the redirected flag safely.
async function stripRedirect(res) {
  if (!res || !res.redirected) return res;
  const body = await res.clone().blob();
  const headers = new Headers(res.headers);
  return new Response(body, {
    status: res.status,
    statusText: res.statusText,
    headers
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        ASSETS.map(async (url) => {
          try {
            const req = new Request(url, { cache: 'reload' });
            const res = await fetch(req);
            if (res && res.status === 200) {
              const clean = await stripRedirect(res);
              await cache.put(url, clean);
            }
          } catch (_) {}
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  // Navigation requests (Safari / iOS PWA): network-first, always non-redirected, fallback to cached './'
  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const netRes = await fetch(event.request);
        const clean = await stripRedirect(netRes);
        if (clean && clean.status === 200) {
          const cache = await caches.open(CACHE_NAME);
          cache.put('./', clean.clone());
        }
        return clean;
      } catch (_) {
        const cached = await caches.match('./');
        return cached ? await stripRedirect(cached) : Response.error();
      }
    })());
    return;
  }

  // Static assets: cache-first with background refresh, never returning redirected responses
  event.respondWith((async () => {
    const cached = await caches.match(event.request);
    const networkPromise = fetch(event.request)
      .then(async (res) => {
        if (res && res.status === 200) {
          const clean = await stripRedirect(res);
          const cache = await caches.open(CACHE_NAME);
          cache.put(event.request, clean.clone());
          return clean;
        }
        return res;
      })
      .catch(() => cached);

    if (cached) return await stripRedirect(cached);
    return await networkPromise;
  })());
});
