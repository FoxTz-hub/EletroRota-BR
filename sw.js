/* EletroRota BR — Service Worker (PWA & Cache Offline - RNF-02) */
const CACHE_NAME = 'eletrorota-br-v3';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon.svg',
  './css/styles.css',
  './data/vehicles.js',
  './data/stations.json',
  './js/config.js',
  './js/storage.js',
  './js/stations.js',
  './js/filters.js',
  './js/map.js',
  './js/routing.js',
  './js/ui.js',
  './js/app.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => null)
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Estratégia Network-First para arquivos locais (evita servir JS/CSS desatualizado) com fallback offline
  if (url.origin === location.origin) {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp && resp.status === 200) {
            const clone = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, clone));
          }
          return resp;
        })
        .catch(() => caches.match(req))
    );
  }
});
