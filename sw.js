// Nätet först, sparad kopia när bilen saknar täckning.
const LAGER = 'bilpanel-1', FILER = ['./', 'index.html', 'app.js', 'protokoll.js', 'funktioner.js', 'ikon.svg', 'manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(LAGER).then(c => c.addAll(FILER)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); e.waitUntil(caches.open(LAGER).then(c => c.put(e.request, k))); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
