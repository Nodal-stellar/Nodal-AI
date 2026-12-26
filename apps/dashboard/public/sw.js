/* Nodal dashboard service worker: app shell cache, offline approvals view, Web Push. */
const SHELL = 'nodal-shell-v1';
const DATA = 'nodal-data-v1';
const SHELL_URLS = ['/', '/favicon.svg', '/manifest.webmanifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_URLS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== SHELL && k !== DATA).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Approvals list: network first, fall back to the last copy so it can be
  // viewed offline. Only this one read-only path is kept; it is cleared on logout.
  if (url.pathname === '/approvals') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(DATA).then((c) => c.put(url.pathname, copy));
          }
          return res;
        })
        .catch(() => caches.open(DATA).then((c) => c.match(url.pathname)).then((r) => r || Response.error()))
    );
    return;
  }

  // Same-origin app files: cache first, then network.
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(req, copy));
        }
        return res;
      }).catch(() => caches.match('/')))
    );
  }
});

// The push has no payload by design (nothing about the payment goes through the push service).
self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('Approval waiting', {
      body: 'A payment is waiting for your decision.',
      tag: 'nodal-approval',
      renotify: true,
      icon: '/favicon.svg',
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((wins) => {
      const open = wins[0];
      return open ? open.focus() : self.clients.openWindow('/');
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'clear-data') event.waitUntil(caches.delete(DATA));
});
