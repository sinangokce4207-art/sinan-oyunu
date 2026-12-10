const CACHE_NAME = 'sinan-stage5a-v1';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './vendor/three/three.module.js',
  './vendor/three/three.core.js',
  './src/config.js',
  './src/main.js',
  './src/audio/soundEngine.js',
  './src/game/bossData.js',
  './src/game/bossLogic.js',
  './src/game/combatLogic.js',
  './src/game/enemyLogic.js',
  './src/game/enemyTypes.js',
  './src/game/interactionLogic.js',
  './src/game/levelData.js',
  './src/game/worldLogic.js',
  './src/input/inputManager.js',
  './src/render/bossVisual.js',
  './src/render/cameraController.js',
  './src/render/characterVisual.js',
  './src/render/checkpointVisual.js',
  './src/render/dummyVisual.js',
  './src/render/enemyVisual.js',
  './src/render/levelVisual.js',
  './src/render/sceneRenderer.js',
  './src/render/vfxManager.js',
  './src/ui/hud.js',
  './src/ui/mapOverlay.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          PRECACHE_ASSETS.map((asset) =>
            fetch(new Request(asset, { cache: 'reload' })).then((response) => {
              if (!response || !response.ok) {
                throw new Error(`Önbellekleme başarısız: ${asset}`);
              }
              return cache.put(asset, response);
            })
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

function isStaticAsset(pathname) {
  return pathname.includes('/vendor/') || pathname.includes('/icons/');
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/sw.js')) return;

  // Ağır/statik dosyalar (Three.js, ikonlar) önbellek öncelikli;
  // uygulama kodu ve HTML çevrimiçiyken GitHub Pages 10 dk HTTP önbelleğine takılmadan ETag ile yenilenir.
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.match(request, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
    return;
  }

  event.respondWith(
    fetch(request.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const copy = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return networkResponse;
      })
      .catch(() =>
        caches.match(request, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return Response.error();
        })
      )
  );
});
