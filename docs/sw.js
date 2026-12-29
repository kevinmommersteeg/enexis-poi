// Bewaart de app op de telefoon, zodat zoeken ook zonder internet werkt.

// Verhoog dit nummer bij elke wijziging. Anders blijven telefoons de oude versie tonen.
const VERSIE = 'enexis-poi-1.9';

// Komt er een bestand bij, zet het dan ook in deze lijst.
const BESTANDEN = [
  './',
  'index.html',
  'stijl.css',
  'data.js',
  'hulp.js',
  'coordinaten.js',
  'gegevens.js',
  'navigatie.js',
  'zoeken.js',
  'route-berekenen.js',
  'route.js',
  'instellingen.js',
  'app.js',
  'manifest.webmanifest',
  'icoon-180.png',
  'icoon-192.png',
  'icoon-512.png',
];

self.addEventListener('install', gebeurtenis => {
  gebeurtenis.waitUntil(bewaarBestanden());
});

self.addEventListener('activate', gebeurtenis => {
  gebeurtenis.waitUntil(ruimOudeVersiesOp());
});

self.addEventListener('fetch', gebeurtenis => {
  const verzoek = gebeurtenis.request;
  const isVanDezeSite = new URL(verzoek.url).origin === location.origin;
  if (verzoek.method === 'GET' && isVanDezeSite) gebeurtenis.respondWith(bewaardOfOphalen(verzoek));
});

async function bewaarBestanden() {
  const opslag = await caches.open(VERSIE);
  // "reload" slaat de tijdelijke opslag van de browser over, zodat we zeker de nieuwste bestanden krijgen.
  await opslag.addAll(BESTANDEN.map(bestand => new Request(bestand, { cache: 'reload' })));
  await self.skipWaiting();
}

async function ruimOudeVersiesOp() {
  const namen = await caches.keys();
  const oudeVersies = namen.filter(naam => naam.startsWith('enexis-poi-') && naam !== VERSIE);
  await Promise.all(oudeVersies.map(naam => caches.delete(naam)));
  await self.clients.claim();
}

async function bewaardOfOphalen(verzoek) {
  const opslag = await caches.open(VERSIE);
  const bewaard = await opslag.match(verzoek, { ignoreSearch: true });
  return bewaard || fetch(verzoek);
}
