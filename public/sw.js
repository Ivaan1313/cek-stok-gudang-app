const CACHE_VERSION = 'v1';
const CACHE_NAME = `cek-stok-shell-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-192-maskable.png',
  '/icons/icon-512-maskable.png',
  '/icons/apple-touch-icon.png',
];

const API_PATH_PREFIXES = [
  '/api/',
  '/rest/',
  '/auth/',
  '/storage/',
  '/realtime/',
  '/functions/',
];

const STATIC_ASSET_RE =
  /\.(?:js|mjs|css|png|jpg|jpeg|svg|webp|ico|woff|woff2|webmanifest)$/i;

function isApiOrSensitivePath(pathname) {
  if (pathname === '/sw.js') return true;
  return API_PATH_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isCacheableResponse(response) {
  return Boolean(
    response &&
      response.ok &&
      response.status === 200 &&
      response.type === 'basic'
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' }))
          )
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

async function handleNavigate(request) {
  try {
    const networkResponse = await fetch(request);
    const contentType = networkResponse.headers.get('content-type') || '';
    if (
      isCacheableResponse(networkResponse) &&
      contentType.includes('text/html')
    ) {
      const cache = await caches.open(CACHE_NAME);
      cache.put('/index.html', networkResponse.clone()).catch(() => {});
    }
    return networkResponse;
  } catch {
    const cache = await caches.open(CACHE_NAME);
    const cachedIndex =
      (await cache.match('/index.html')) ||
      (await cache.match('/')) ||
      (await caches.match('/index.html'));
    if (cachedIndex) {
      return cachedIndex;
    }
    return new Response(
      'Aplikasi sedang offline dan halaman belum tersimpan di cache.',
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      }
    );
  }
}

async function handleCacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) {
    return cached;
  }
  const networkResponse = await fetch(request);
  if (isCacheableResponse(networkResponse)) {
    cache.put(request, networkResponse.clone()).catch(() => {});
  }
  return networkResponse;
}

async function handleStaleWhileRevalidate(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);

  const networkPromise = fetch(request)
    .then((networkResponse) => {
      if (isCacheableResponse(networkResponse)) {
        cache.put(request, networkResponse.clone()).catch(() => {});
      }
      return networkResponse;
    })
    .catch(() => null);

  if (cached) {
    return cached;
  }

  const networkResponse = await networkPromise;
  if (networkResponse) {
    return networkResponse;
  }

  return new Response('', { status: 504, statusText: 'Offline' });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Hanya tangani GET; jangan pernah cache / antrekan operasi tulis
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Semua request ke origin lain (termasuk Supabase/API eksternal) = network-only
  if (url.origin !== self.location.origin) return;

  // Jangan pernah cache endpoint API/auth atau request ber-Authorization
  if (
    request.headers.has('Authorization') ||
    isApiOrSensitivePath(url.pathname)
  ) {
    return;
  }

  // Navigasi dokumen: network-first, fallback ke index.html cache saat offline
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigate(request));
    return;
  }

  // Aset build ber-hash di /assets/: cache-first
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(handleCacheFirst(request));
    return;
  }

  // Aset statis same-origin (ikon, manifest, CSS/JS statis): stale-while-revalidate
  if (
    url.pathname.startsWith('/icons/') ||
    url.pathname === '/manifest.webmanifest' ||
    STATIC_ASSET_RE.test(url.pathname)
  ) {
    event.respondWith(handleStaleWhileRevalidate(request));
  }
});
