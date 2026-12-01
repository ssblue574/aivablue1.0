// Vite replaces this value when emitting /sw.js.
const BUILD_ID = '__AIVA_BUILD_ID__';
const CACHE_NAME = `aiva-images-v5-${BUILD_ID}`;
const oldCache = /^(?:hardwaremind-(?:runtime-)?v3-|aiva-images-v[45]-)/;

self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter(key => key !== CACHE_NAME && oldCache.test(key)).map(key => caches.delete(key)));
        await self.clients.claim();
    })());
});

self.addEventListener('fetch', event => {
    const { request } = event;
    const url = new URL(request.url);
    if (request.method !== 'GET' || request.destination !== 'image' || url.origin !== self.location.origin
        || !url.pathname.startsWith('/images/')) return;
    event.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok && response.headers.get('content-type')?.startsWith('image/')) {
            await cache.put(request, response.clone()).catch(() => {});
        }
        return response;
    })());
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
