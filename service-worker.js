// ============================================================
// PEERPASS SERVICE WORKER - Offline Support & Caching
// ============================================================

const CACHE_NAME = 'peerpass-v3';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/auth.css',
  '/app.js',
  '/auth.js',
  '/theme.js',
  '/marketplace.js',
  '/listing-create.js',
  '/chat.js',
  '/hub.js',
  '/booking-system.js',
  '/supabase.js',
  '/supabase-config.js',
  '/assets/peerpass-logo-dark.jpg',
  '/assets/peerpass-logo.jpg',
  '/assets/peerpass-icon.jpg',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png'
];

// -- INSTALL: Pre-cache core shell --
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS);
    }).then(() => self.skipWaiting())
  );
});

// -- ACTIVATE: Clean old caches --
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// -- FETCH: Network-first for API/navigation, cache-first for static assets --
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Skip non-GET requests
  if (event.request.method !== 'GET') return;

  // Skip Supabase API calls, auth, and realtime - always go to network
  if (url.hostname.includes('supabase.co') || 
      url.hostname.includes('supabase.in') ||
      url.pathname.startsWith('/auth/') ||
      url.pathname.startsWith('/rest/') ||
      url.pathname.startsWith('/realtime/')) {
    return;
  }

  // Skip external CDN/fonts on first load (let browser handle)
  if (url.origin !== self.location.origin && 
      !url.hostname.includes('fonts.googleapis.com') &&
      !url.hostname.includes('fonts.gstatic.com')) {
    return;
  }

  // Google Fonts: cache-first (they rarely change)
  if (url.hostname.includes('fonts.googleapis.com') || 
      url.hostname.includes('fonts.gstatic.com')) {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        if (cached) return cached;
        return fetch(event.request).then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return response;
        }).catch(() => new Response('', { status: 408 }));
      })
    );
    return;
  }

  // Same-origin: Stale-while-revalidate for static assets
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cached) => {
      const fetchPromise = fetch(event.request).then((response) => {
        if (response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      }).catch(() => {
        // Network failed, return cached or offline fallback
        if (cached) return cached;
        // For navigation requests, return cached index.html (SPA)
        if (event.request.mode === 'navigate') {
          return caches.match('/index.html');
        }
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      });

      // Return cached immediately, update in background
      return cached || fetchPromise;
    })
  );
});

// -- NOTIFICATION CLICK: Focus open client or open peerpass.shop --
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow('/');
      }
    })
  );
});
