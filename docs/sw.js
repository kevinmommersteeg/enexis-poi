// Bewaart de app op de telefoon, zodat zoeken ook zonder internet werkt.
// Verhoog VERSIE bij elke wijziging, anders blijven telefoons de oude versie tonen.
const VERSIE = 'enexis-poi-1.4';
const BESTANDEN = ['./', 'index.html', 'data.js', 'manifest.webmanifest', 'icoon-180.png', 'icoon-192.png', 'icoon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSIE)
    .then(c => c.addAll(BESTANDEN.map(b => new Request(b, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(n => n.startsWith('enexis-poi-') && n !== VERSIE).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSIE)
    .then(c => c.match(e.request, { ignoreSearch: true }))
    .then(r => r || fetch(e.request)));
});
