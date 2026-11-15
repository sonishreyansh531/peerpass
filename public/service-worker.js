// ============================================================
// PEERPASS SERVICE WORKER - Offline Support, Caching & Native Push
// ============================================================

const CACHE_NAME = 'peerpass-v8-seo';
const CONFIG_CACHE = 'peerpass-sw-meta';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/styles.css',
  '/auth.css',
  '/app.js',
  '/error-guard.js',
  '/auth.js',
  '/theme.js',
  '/marketplace.js',
  '/listing-create.js',
  '/chat.js',
  '/hub.js',
  '/booking-system.js',
  '/supabase.js',
  '/supabase-config.js',
  '/sitemap.xml',
  '/robots.txt',
  '/categories/calculators.html',
  '/categories/cycles.html',
  '/categories/drafters.html',
  '/categories/lab-coats.html',
  '/categories/textbooks.html',
  '/categories/hostel.html',
  '/assets/peerpass-logo-dark.jpg',
  '/assets/peerpass-logo.jpg',
  '/assets/peerpass-icon.jpg',
  '/assets/icons/icon-72.png',
  '/assets/icons/icon-96.png',
  '/assets/icons/icon-144.png',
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

// ============================================================
// PERSISTENT SW USER CONFIG (STORED ACROSS BROWSER RESTARTS)
// ============================================================
async function getStoredSwConfig() {
  try {
    const cache = await caches.open(CONFIG_CACHE);
    const resp = await cache.match('/__sw_user_config.json');
    if (resp) return await resp.json();
  } catch (e) {}
  return null;
}

async function saveStoredSwConfig(cfg) {
  try {
    const cache = await caches.open(CONFIG_CACHE);
    await cache.put('/__sw_user_config.json', new Response(JSON.stringify(cfg), {
      headers: { 'Content-Type': 'application/json' }
    }));
  } catch (e) {}
}

// ============================================================
// WHATSAPP-STYLE BACKGROUND NOTIFICATION DISPATCHER
// ============================================================
async function checkSupabaseNotificationsInBackground() {
  const config = await getStoredSwConfig();
  if (!config || !config.userId || !config.supabaseUrl || !config.supabaseKey) return;
  const { userId, supabaseUrl, supabaseKey, lastSeenTime } = config;

  try {
    const notifUrl = `${supabaseUrl}/rest/v1/notifications?user_id=eq.${userId}&is_read=eq.false&order=created_at.desc&limit=5`;
    const res = await fetch(notifUrl, {
      headers: {
        'apikey': supabaseKey,
        'Authorization': `Bearer ${supabaseKey}`
      }
    });

    if (!res.ok) return;
    const notifs = await res.json();
    if (!Array.isArray(notifs) || notifs.length === 0) return;

    const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const hasVisibleClient = windowClients.some(client => client.visibilityState === 'visible');

    let newestTime = lastSeenTime || 0;
    for (const n of notifs) {
      const nTime = new Date(n.created_at || 0).getTime();
      if (nTime > (lastSeenTime || 0)) {
        if (nTime > newestTime) newestTime = nTime;

        // If user already has the tab open and visible, the web app displays the message in-page
        if (hasVisibleClient) continue;

        const isMsg = n.type === 'chat_message' || (n.title && n.title.includes('Message'));
        const title = n.title || '💬 New PeerPass Message';
        const body = n.body || 'A campus peer sent you a message.';

        await self.registration.showNotification(title, {
          body: body,
          icon: '/assets/icons/icon-192.png',
          badge: '/assets/icons/icon-72.png',
          vibrate: [], // Zero vibration per user requirement
          tag: 'peerpass_alert_' + (n.id || nTime),
          renotify: false,
          requireInteraction: false,
          silent: false,
          data: {
            url: isMsg ? '/?chat=latest' : '/?tab=hub',
            notif_id: n.id
          },
          actions: [
            { action: 'open', title: 'Open' },
            { action: 'dismiss', title: 'Dismiss' }
          ]
        });
      }
    }

    config.lastSeenTime = newestTime;
    await saveStoredSwConfig(config);
  } catch (err) {
    // Network offline or suspended
  }
}

// Background sync events (Chromium)
self.addEventListener('sync', (event) => {
  if (event.tag === 'peerpass-sync' || event.tag === 'peerpass-unread-check') {
    event.waitUntil(checkSupabaseNotificationsInBackground());
  }
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'peerpass-unread-check') {
    event.waitUntil(checkSupabaseNotificationsInBackground());
  }
});

// Periodic background poller while Service Worker process is active
let bgInterval = null;
function ensureBackgroundPoller() {
  if (bgInterval) clearInterval(bgInterval);
  bgInterval = setInterval(() => {
    checkSupabaseNotificationsInBackground().catch(() => {});
  }, 25000);
}
ensureBackgroundPoller();

// ============================================================
// WEB PUSH LISTENER (TAB CLOSED / OS LOCKSCREEN PUSH)
// ============================================================
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = {
      title: '💬 PeerPass Message',
      body: event.data ? event.data.text() : 'You received a new campus message.'
    };
  }

  const senderName = data.sender_name || 'Campus Peer';
  const cleanBody = (data.body || data.content || 'New message on PeerPass').replace(/\[BUY_REQUEST\]/g, '🛍️ Purchase: ');
  const convId = data.conversation_id || '';

  const options = {
    body: cleanBody,
    icon: '/assets/icons/icon-192.png',
    badge: '/assets/icons/icon-72.png',
    vibrate: [], // Zero vibration per user requirement
    tag: `peerpass_chat_${convId || 'general'}`,
    renotify: false,
    requireInteraction: false,
    silent: false,
    data: {
      url: convId ? `/?chat=${convId}` : '/',
      conversation_id: convId
    },
    actions: [
      { action: 'reply', title: 'Reply' },
      { action: 'dismiss', title: 'Dismiss' }
    ]
  };

  event.waitUntil(
    self.registration.showNotification(`💬 ${senderName}`, options)
  );
});

// ============================================================
// CLIENT MESSAGE RECEIVER (SYNC CREDENTIALS & SHOW ALERTS)
// ============================================================
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data) return;

  if (data.type === 'PEERPASS_USER_SYNC') {
    getStoredSwConfig().then(existing => {
      const updated = {
        ...(existing || {}),
        userId: data.userId,
        supabaseUrl: data.supabaseUrl,
        supabaseKey: data.supabaseKey,
        lastSeenTime: existing?.lastSeenTime || Date.now()
      };
      saveStoredSwConfig(updated);
      ensureBackgroundPoller();
    });
  } else if (data.type === 'PEERPASS_SHOW_NOTIFICATION') {
    const title = data.title || '💬 PeerPass Message';
    const options = {
      body: data.body || '',
      icon: '/assets/icons/icon-192.png',
      badge: '/assets/icons/icon-72.png',
      vibrate: [], // Zero vibration per user requirement
      tag: data.tag || `peerpass_chat_${Date.now()}`,
      renotify: false,
      requireInteraction: false,
      silent: false,
      data: {
        url: data.url || (data.conversation_id ? `/?chat=${data.conversation_id}` : '/'),
        conversation_id: data.conversation_id
      },
      actions: [
        { action: 'reply', title: 'Reply' },
        { action: 'dismiss', title: 'Dismiss' }
      ]
    };
    self.registration.showNotification(title, options);
  }
});

// ============================================================
// NOTIFICATION CLICK: FOCUS WINDOW OR OPEN DEEP-LINKED CHAT
// ============================================================
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;

  const data = event.notification.data || {};
  const convId = data.conversation_id;
  const targetUrl = data.url || (convId ? `/?chat=${convId}` : '/');

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && client.url.includes(self.location.origin) && 'focus' in client) {
          if (convId) {
            client.postMessage({
              type: 'PEERPASS_OPEN_CHAT',
              conversationId: convId
            });
          }
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
