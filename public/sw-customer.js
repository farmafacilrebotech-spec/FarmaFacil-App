/* FarmaFácil customer PWA — recursos estáticos seguros.
 * Scope: '/' (cubre /cuenta y /e/{publicId}).
 * No intercepta navegación de documentos: HTML siempre de red.
 * No cachea chunks /_next/static (evita PWA con JS obsoleto tras deploy).
 * No cachea HTML ni respuestas autenticadas.
 */
const CACHE = 'ff-customer-static-v4';
const PRECACHE = [
  '/manifest.webmanifest',
  '/icons/pwa-192.png',
  '/icons/pwa-512.png',
  '/icons/pwa-maskable-192.png',
  '/icons/pwa-maskable-512.png',
  '/icons/apple-touch-180.png',
  '/images/logos/farmafacil-mark.png',
  '/images/logos/farmafacil-favicon-32.png',
  '/favicon.png',
  '/favicon.ico',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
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
            .filter((k) => k.startsWith('ff-customer-') && k !== CACHE)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
      .then(() =>
        self.clients.matchAll({ type: 'window' }).then((clients) => {
          for (const client of clients) {
            client.postMessage({ type: 'FF_SW_ACTIVATED', cache: CACHE });
          }
        })
      )
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  if (data.type === 'FF_SKIP_WAITING') {
    self.skipWaiting();
  }
});

function isStaticAsset(url) {
  if (url.origin !== self.location.origin) return false;
  const path = url.pathname;
  if (
    path.startsWith('/icons/') ||
    path.startsWith('/images/logos/') ||
    path === '/manifest.webmanifest' ||
    path === '/favicon.png' ||
    path === '/favicon.ico'
  ) {
    return true;
  }
  // No cachear /_next/static: cada deploy cambia hashes; cache-first dejaba
  // la PWA instalada con código viejo (p. ej. hilos de consulta que no abrían).
  return false;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (req.mode === 'navigate' || req.destination === 'document') {
    return;
  }

  if (!isStaticAsset(url)) return;

  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      try {
        const res = await fetch(req);
        if (res.ok) {
          cache.put(req, res.clone());
        }
        return res;
      } catch (err) {
        const cached = await cache.match(req);
        if (cached) return cached;
        throw err;
      }
    })
  );
});
