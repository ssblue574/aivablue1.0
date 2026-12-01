// The Vite build replaces this value when emitting /sw.js.
const BUILD_ID = '__AIVA_BUILD_ID__';
const CACHE_NAME = `hardwaremind-v3-${BUILD_ID}`;
const RUNTIME_CACHE = `hardwaremind-runtime-v3-${BUILD_ID}`;

const PRECACHE_ASSETS = ['/manifest.json'];
const VERSIONED_ASSET = /^\/(?:(?:cards|news)\/)?assets\/[^/]+-[\w-]{8}\.[\w.]+$/;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    try {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(PRECACHE_ASSETS);
    } catch (error) {
      console.warn('Failed to precache static assets:', error);
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names
      .filter(name => name !== CACHE_NAME && name !== RUNTIME_CACHE)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function storeResponse(cacheName, request, response) {
  try {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  } catch (error) {
    console.warn('Failed to cache response:', error);
  }
}

async function loadDocument(request) {
  let response;
  try {
    response = await fetch(request, { cache: 'no-store' });
  } catch {
    const cache = await caches.open(RUNTIME_CACHE);
    return (await cache.match(request)) ?? (await cache.match('/')) ?? Response.error();
  }
  if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
    await storeResponse(RUNTIME_CACHE, request, response);
  }
  return response;
}

async function loadStaticAsset(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const response = await fetch(request);
  if (response.status === 200 && !response.headers.get('content-type')?.includes('text/html')) {
    await storeResponse(cacheName, request, response);
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('/index.html')) {
    event.respondWith(loadDocument(request));
  } else if (PRECACHE_ASSETS.includes(url.pathname)) {
    event.respondWith(loadStaticAsset(request, CACHE_NAME));
  } else if (VERSIONED_ASSET.test(url.pathname) && !request.headers.has('range')) {
    event.respondWith(loadStaticAsset(request, RUNTIME_CACHE));
  }
});

// Background sync for offline actions
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-favorites') {
    event.waitUntil(syncFavorites());
  }
  if (event.tag === 'sync-posts') {
    event.waitUntil(syncPosts());
  }
});

// Push notifications (if needed in future)
self.addEventListener('push', (event) => {
  const data = event.data ? event.data.json() : {};
  const title = data.title || 'HardwareMind';
  const options = {
    body: data.body || 'You have a new notification',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

// Notification click handler
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.openWindow(event.notification.data?.url || '/')
  );
});

// Helper functions
async function syncFavorites() {
  // Sync favorites when online
  try {
    const favorites = await getStoredFavorites();
    // Sync to server
    // await syncToServer(favorites);
  } catch (error) {
    console.error('Failed to sync favorites:', error);
  }
}

async function syncPosts() {
  // Sync community posts when online
  try {
    const posts = await getStoredPosts();
    // Sync to server
    // await syncToServer(posts);
  } catch (error) {
    console.error('Failed to sync posts:', error);
  }
}

async function getStoredFavorites() {
  // Get favorites from IndexedDB or localStorage
  return JSON.parse(localStorage.getItem('favorites') || '[]');
}

async function getStoredPosts() {
  // Get posts from IndexedDB or localStorage
  return JSON.parse(localStorage.getItem('communityPosts') || '[]');
}
