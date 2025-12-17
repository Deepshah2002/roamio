const CACHE_NAME = 'gemini-trip-planner-v1';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icons/icon-192.svg',
  '/icons/icon-512.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS_TO_CACHE))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // Only handle GET requests
  if (request.method !== 'GET') return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          // Try caching new requests for future offline use
          if (!response || response.status !== 200 || response.type !== 'basic') return response;
          const respClone = response.clone();
          // Only attempt to cache http(s) requests. Some browser extensions
          // inject chrome-extension:// or other schemes which the Cache API
          // does not accept. Guard and fail silently on such cases.
          try {
            const url = new URL(request.url);
            if (url.protocol && (url.protocol === 'http:' || url.protocol === 'https:')) {
              caches.open(CACHE_NAME).then((cache) => {
                try { cache.put(request, respClone); } catch (e) { /* ignore */ }
              });
            }
          } catch (e) {
            // If URL parsing fails or caching throws, don't break the fetch.
          }
          return response;
        })
        .catch(() => caches.match('/index.html'));
    })
  );
});
