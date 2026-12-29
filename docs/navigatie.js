// Alles rond locatie en onderweg: afstanden, links naar navigatie-apps en delen.

const NAVIGATIE_APPS = {
  google: 'Google Maps',
  apple: 'Apple Kaarten',
  waze: 'Waze',
  tesla: 'Tesla',
};

let navigatieApp = leesInstelling('nav', 'google');
let mijnLocatie = null; // { breedtegraad, lengtegraad, tijdstip }

/* ---------- Locatie en afstand ---------- */

function vraagLocatie() {
  return new Promise((gelukt, mislukt) => {
    if (!navigator.geolocation) return mislukt({ code: 2 });

    navigator.geolocation.getCurrentPosition(
      positie => gelukt({
        breedtegraad: positie.coords.latitude,
        lengtegraad: positie.coords.longitude,
        tijdstip: Date.now(),
      }),
      mislukt,
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
    );
  });
}

// Afstand in kilometers, in een rechte lijn. Binnen Nederland is de aarde hiervoor plat genoeg.
function hemelsbredeAfstand(van, naar) {
  const naarRadialen = Math.PI / 180;
  const gemiddeldeBreedte = (van.breedtegraad + naar.breedtegraad) / 2 * naarRadialen;
  const x = (naar.lengtegraad - van.lengtegraad) * naarRadialen * Math.cos(gemiddeldeBreedte);
  const y = (naar.breedtegraad - van.breedtegraad) * naarRadialen;
  return 6371 * Math.hypot(x, y);
}

function berekenAfstanden() {
  for (const punt of punten) {
    punt.afstand = mijnLocatie && heeftLocatie(punt) ? hemelsbredeAfstand(mijnLocatie, punt) : null;
  }
}

// Zoekt in steeds grotere cirkels, zodat niet elke keer de hele lijst gesorteerd hoeft te worden.
function dichtstbijzijnde(aantal) {
  let gevonden = [];
  for (const straal of [3, 15, 60, Infinity]) {
    gevonden = punten.filter(punt => punt.afstand != null && punt.afstand < straal);
    if (gevonden.length >= aantal) break;
  }
  return gevonden.sort((a, b) => a.afstand - b.afstand).slice(0, aantal);
}

function afstandTekst(kilometers) {
  if (kilometers < 1) return Math.max(10, Math.round(kilometers * 100) * 10) + ' m';
  return kilometers.toLocaleString('nl-NL', { maximumFractionDigits: kilometers < 10 ? 1 : 0 }) + ' km';
}

/* ---------- Links naar navigatie-apps ---------- */

function coordinatenTekst(punt) {
  return punt.breedtegraad.toFixed(6) + ',' + punt.lengtegraad.toFixed(6);
}

// Een zelf toegevoegd punt heeft soms alleen een adres. Dan zoekt de navigatie-app het op.
function bestemmingVoorLink(punt) {
  return encodeURIComponent(heeftLocatie(punt) ? coordinatenTekst(punt) : punt.adres);
}

function googleRouteLink(punt) {
  return 'https://www.google.com/maps/dir/?api=1&destination=' + bestemmingVoorLink(punt)
    + '&travelmode=driving&dir_action=navigate';
}

function navigatieLink(punt) {
  const bestemming = bestemmingVoorLink(punt);
  switch (navigatieApp) {
    case 'apple':
      return 'https://maps.apple.com/?daddr=' + bestemming + '&dirflg=d';
    case 'waze':
      return 'https://waze.com/ul?' + (heeftLocatie(punt) ? 'll=' : 'q=') + bestemming + '&navigate=yes';
    case 'tesla':
      // Reservelink: vanuit Google Maps kan de plek alsnog met de Tesla-app worden gedeeld.
      return 'https://www.google.com/maps/search/?api=1&query=' + bestemming;
    default:
      return googleRouteLink(punt);
  }
}

// Eén link voor een route met meerdere stops. Werkt alleen met Google Maps en Apple Kaarten.
function routeLink(stops) {
  const coordinaten = stops.map(coordinatenTekst);
  const einde = coordinaten.pop();

  if (navigatieApp === 'apple') {
    return 'https://maps.apple.com/directions?mode=driving&destination=' + einde
      + coordinaten.map(tussenstop => '&waypoint=' + tussenstop).join('');
  }
  return 'https://www.google.com/maps/dir/?api=1&travelmode=driving&dir_action=navigate'
    + '&destination=' + encodeURIComponent(einde)
    + (coordinaten.length ? '&waypoints=' + encodeURIComponent(coordinaten.join('|')) : '');
}

/* ---------- Tesla ---------- */

// Tesla neemt een adres goed over, maar losse coördinaten meestal niet.
function adresVoorTesla(punt) {
  // Bij een zelf aangepaste locatie klopt het adres misschien niet meer.
  if (heeftLocatie(punt) && isEigenInvoer(punt)) return '';

  const adres = punt.adres.replace(/ 0(?=,|$)/, '').trim(); // huisnummer 0 bestaat niet
  const heeftStraatEnPlaats = /[a-z]{2}.*,.*[a-z]{2}/i.test(adres);
  if (heeftStraatEnPlaats) return adres + ', Nederland';
  return heeftLocatie(punt) ? '' : adres;
}

// Opent het deelmenu met het adres. Lukt dat niet, dan opent de gewone link naar Google Maps.
function stuurNaarTesla(punt, klik) {
  const adres = adresVoorTesla(punt);
  if (adres && navigator.share) {
    klik.preventDefault();
    deelAdresMetTesla(adres);
  } else if (adres) {
    toonMelding('Deel de plek vanuit Google Maps met de Tesla-app.');
  } else {
    toonMelding('Tik in Google Maps op Delen en kies Tesla. Je auto krijgt dan deze plek in plaats van een adres.');
  }
}

async function deelAdresMetTesla(adres) {
  const isApple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
  const inhoud = isApple
    ? { url: 'https://maps.apple.com/?daddr=' + encodeURIComponent(adres) }
    : { text: adres };

  try {
    await navigator.share(inhoud);
    toonMelding('Gedeeld: ' + adres + '. Controleer de bestemming in je Tesla.');
  } catch (fout) {
    if (fout.name === 'AbortError') return; // deelmenu gesloten zonder te delen
    if (await kopieer(adres)) toonMelding('Delen lukt hier niet. Het adres is gekopieerd: ' + adres);
    else toonMelding('Delen lukt niet in deze browser. Adres: ' + adres, true);
  }
}

/* ---------- Delen ---------- */

async function kopieer(tekst) {
  try {
    await navigator.clipboard.writeText(tekst);
    return true;
  } catch {
    return false;
  }
}

async function deelPunt(punt) {
  const titel = soortNaam(punt) + ' ' + (punt.nummer || 'zonder nummer');
  const bericht = [titel, omschrijvingVan(punt), googleRouteLink(punt)].join('\n');

  if (navigator.share) {
    try {
      await navigator.share({ title: titel, text: bericht });
      return;
    } catch (fout) {
      if (fout.name === 'AbortError') return;
    }
  }
  if (await kopieer(bericht)) toonMelding('Gekopieerd. Plak het in een bericht.');
  else toonMelding('Delen lukt niet in deze browser.', true);
}
