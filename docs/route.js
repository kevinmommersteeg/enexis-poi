// Het scherm Route Generator: stops kiezen, start en einde kiezen, en de route tonen.

// Google Maps neemt maximaal 10 bestemmingen per route aan. Een eindadres telt daarbij mee.
const MAX_BESTEMMINGEN = 10;
const MAX_SUGGESTIES = 8;

// Bijzondere waarden voor start en einde. Elke andere waarde is de sleutel van een gekozen stop.
const MIJN_LOCATIE = 'loc';
const EINDE_VRIJ = 'geen';
const EINDE_ADRES = 'adres';
const EINDE_TERUG = 'terug';

let route = leesBewaardeRoute();
let isAanHetRekenen = false;
let routeMelding = '';
let suggesties = [];
let adresSuggesties = [];

function legeRoute() {
  return {
    stops: [],         // sleutels van de gekozen punten
    start: '',         // leeg betekent: de eerste stop
    eind: EINDE_VRIJ,
    eindadres: null,   // { naam, breedtegraad, lengtegraad }
    uitkomst: null,    // { stappen, isOverDeWeg, keuze, volgende }
  };
}

function leesBewaardeRoute() {
  const bewaard = leesGegevens('route', {});
  const nieuw = legeRoute();
  // Alleen bekende velden overnemen. Een route uit versie 1.8 moet opnieuw worden berekend.
  for (const veld of Object.keys(nieuw)) {
    if (bewaard[veld]) nieuw[veld] = bewaard[veld];
  }
  if (nieuw.eind === EINDE_ADRES && !nieuw.eindadres && bewaard.adres) {
    const { n, la, lo } = bewaard.adres;
    nieuw.eindadres = { naam: n, breedtegraad: la, lengtegraad: lo };
  }
  return nieuw;
}

// Elke wijziging in de keuze maakt een eerder berekende route ongeldig.
function wijzigRoute(wijziging) {
  Object.assign(route, wijziging, { uitkomst: null });
  bewaarGegevens('route', route);
}

/* ---------- Stops kiezen ---------- */

function staatInRoute(punt) {
  return route.stops.includes(punt.sleutel);
}

function maxStops() {
  const eindeTeltMee = route.eind === EINDE_ADRES || route.eind === EINDE_TERUG;
  return eindeTeltMee ? MAX_BESTEMMINGEN - 1 : MAX_BESTEMMINGEN;
}

function teVeelStopsTekst() {
  const reden = maxStops() < MAX_BESTEMMINGEN ? ', omdat je eindpunt ook meetelt.' : ' per route.';
  return 'Maximaal ' + maxStops() + ' stops' + reden;
}

// Voegt een punt toe, of haalt het weer weg. Geeft een foutmelding terug als het niet kan.
function wisselStop(punt) {
  if (staatInRoute(punt)) {
    verwijderStop(punt.sleutel);
    return '';
  }
  if (!heeftLocatie(punt)) {
    return soortNaam(punt) + ' ' + titelVan(punt) + ' heeft geen coördinaten. Vul die eerst in via Locatie aanpassen.';
  }
  if (route.stops.length >= maxStops()) return teVeelStopsTekst();

  wijzigRoute({ stops: [...route.stops, punt.sleutel] });
  tekenRouteteller();
  return '';
}

function verwijderStop(sleutel) {
  wijzigRoute({
    stops: route.stops.filter(stop => stop !== sleutel),
    start: route.start === sleutel ? '' : route.start,
    eind: route.eind === sleutel ? EINDE_VRIJ : route.eind,
  });
  tekenRouteteller();
}

function tekenRouteteller() {
  const aantal = route.stops.length;
  element('routeteller').textContent = aantal || '';
  element('routeteller').hidden = !aantal;
}

/* ---------- Invoerveld met suggesties ---------- */

function vindPuntenPerNummer(nummers) {
  const perNummer = new Map(nummers.map(nummer => [normaliseer(nummer), []]));
  perNummer.delete('');
  for (const punt of punten) perNummer.get(punt.zoekNummer)?.push(punt);
  return nummer => perNummer.get(normaliseer(nummer)) || [];
}

// Haalt losse nummers uit de invoer. Ze staan op aparte regels of met een komma ertussen.
// Spaties mogen ook, maar alleen als elk stukje een bestaand nummer is. Anders is het een adres.
function leesNummers(invoer) {
  let nummers = invoer.split(/[\n,;\t]+/).map(nummer => nummer.trim()).filter(Boolean);
  let vind = vindPuntenPerNummer(nummers);

  if (nummers.length === 1 && !vind(nummers[0]).length) {
    const woorden = invoer.split(/\s+/).filter(Boolean);
    const vindWoord = vindPuntenPerNummer(woorden);
    if (woorden.length > 1 && woorden.every(woord => vindWoord(woord).length)) {
      nummers = woorden;
      vind = vindWoord;
    }
  }

  return {
    aantal: nummers.length,
    gevonden: nummers.filter(nummer => vind(nummer).length === 1).map(nummer => vind(nummer)[0]),
    dubbel: nummers.filter(nummer => vind(nummer).length > 1),
    onbekend: nummers.filter(nummer => vind(nummer).length === 0),
  };
}

function voegNummersToe() {
  const { gevonden, dubbel, onbekend } = leesNummers(element('route-invoer').value);
  const meldingen = [];
  let aantalToegevoegd = 0;

  for (const punt of gevonden) {
    if (staatInRoute(punt)) continue;
    const fout = wisselStop(punt);
    if (!fout) aantalToegevoegd++;
    else if (!meldingen.includes(fout)) meldingen.push(fout);
  }
  if (dubbel.length) meldingen.push('Komt vaker voor, zoek op adres: ' + [...new Set(dubbel)].join(', ') + '.');
  if (onbekend.length) meldingen.push('Niet gevonden: ' + onbekend.join(', ') + '.');

  routeMelding = [aantalToegevoegd + ' toegevoegd.', ...meldingen].join(' ');
  // Wat niet is gelukt blijft staan, zodat het te verbeteren is.
  element('route-invoer').value = [...new Set([...dubbel, ...onbekend])].join(', ');
  tekenRoutescherm();
}

function tekenSuggesties() {
  const invoer = element('route-invoer').value.trim();
  suggesties = [];
  element('route-suggesties').innerHTML = invoer ? suggestiesHtml(invoer) : '';
}

function suggestiesHtml(invoer) {
  const { aantal } = leesNummers(invoer);
  if (aantal > 1) {
    return `<li><button type="button" class="hoofdknop" data-alle-nummers>${aantal} nummers toevoegen</button></li>`;
  }

  suggesties = zoekPunten(invoer).slice(0, MAX_SUGGESTIES);
  if (!suggesties.length) return '<li class="bijschrift">Niets gevonden.</li>';

  return suggesties.map((punt, index) => `
    <li>
      <button type="button" class="suggestie" data-suggestie="${index}" aria-pressed="${staatInRoute(punt)}">
        ${nummerregelHtml(punt)}
        <span class="bijschrift">${veilig(omschrijvingVan(punt))}</span>
        <i aria-hidden="true">${staatInRoute(punt) ? '✓' : '+'}</i>
      </button>
    </li>`).join('');
}

element('route-invoer').addEventListener('input', () => {
  routeMelding = '';
  element('route-melding').hidden = true;
  tekenSuggesties();
});

element('route-invoer').addEventListener('keydown', toets => {
  if (toets.key !== 'Enter' || toets.shiftKey) return;
  toets.preventDefault();

  const { aantal, gevonden } = leesNummers(element('route-invoer').value);
  if (aantal > 1 || gevonden.length) return voegNummersToe();

  if (suggesties.length === 1) {
    routeMelding = staatInRoute(suggesties[0]) ? '' : wisselStop(suggesties[0]);
    element('route-invoer').value = '';
    tekenRoutescherm();
  } else {
    element('route-invoer').blur();
  }
});

element('route-suggesties').addEventListener('click', klik => {
  if (klik.target.closest('[data-alle-nummers]')) return voegNummersToe();
  const knop = klik.target.closest('[data-suggestie]');
  if (!knop) return;
  routeMelding = wisselStop(suggesties[knop.dataset.suggestie]);
  tekenRoutescherm();
});

element('route-stops').addEventListener('click', klik => {
  const knop = klik.target.closest('[data-verwijder]');
  if (!knop) return;
  verwijderStop(knop.dataset.verwijder);
  routeMelding = '';
  tekenRoutescherm();
});

element('route-legen').addEventListener('click', () => {
  wijzigRoute({ ...legeRoute(), eindadres: route.eindadres });
  routeMelding = '';
  tekenRoutescherm();
});

/* ---------- Start en einde ---------- */

function gekozenStart() {
  const bestaat = route.start === MIJN_LOCATIE || route.stops.includes(route.start);
  return bestaat ? route.start : route.stops[0];
}

element('route-start').addEventListener('change', () => {
  const start = element('route-start').value;
  wijzigRoute({ start, eind: route.eind === start ? EINDE_VRIJ : route.eind });
  tekenRoutescherm();
});

element('route-einde').addEventListener('change', () => {
  wijzigRoute({ eind: element('route-einde').value });
  tekenRoutescherm();
  if (route.eind === EINDE_ADRES && !route.eindadres) element('eindadres').focus();
});

// Zoekt adressen op bij PDOK, de adressendienst van de overheid.
async function zoekAdressen(zoektekst) {
  const adres = 'https://api.pdok.nl/bzk/locatieserver/search/v3_1/free?rows=5&fl=weergavenaam,centroide_ll'
    + '&fq=' + encodeURIComponent('type:(adres OR woonplaats OR weg OR postcode)')
    + '&q=' + encodeURIComponent(zoektekst);
  const antwoord = await haalJson(adres, 6000);

  const gevonden = [];
  for (const { weergavenaam, centroide_ll } of antwoord.response.docs) {
    const coordinaten = /POINT\(([\d.]+) ([\d.]+)\)/.exec(centroide_ll);
    if (!coordinaten) continue;
    gevonden.push({
      naam: weergavenaam,
      breedtegraad: Number(Number(coordinaten[2]).toFixed(6)),
      lengtegraad: Number(Number(coordinaten[1]).toFixed(6)),
    });
  }
  return gevonden;
}

// Zonder internet: het gemiddelde van alle punten in die plaats uit onze eigen lijst.
function zoekPlaatsInLijst(zoektekst) {
  const bijnamen = { denbosch: 'shertogenbosch', denhaag: 'sgravenhage' };
  const ingevoerd = normaliseer(zoektekst);
  const gezocht = bijnamen[ingevoerd] || ingevoerd;
  if (gezocht.length < 2) return [];

  let naam = '';
  const inPlaats = punten.filter(punt => {
    const plaats = heeftLocatie(punt) && /\d{4} ?[A-Z]{2} (.+)$/.exec(punt.adres)?.[1];
    if (!plaats || normaliseer(plaats) !== gezocht) return false;
    naam = plaats;
    return true;
  });
  if (!inPlaats.length) return [];

  const gemiddelde = veld => Number((inPlaats.reduce((som, punt) => som + punt[veld], 0) / inPlaats.length).toFixed(5));
  return [{ naam, breedtegraad: gemiddelde('breedtegraad'), lengtegraad: gemiddelde('lengtegraad') }];
}

let wachtOpAdres = 0;
let laatsteZoekopdracht = 0;

async function werkAdresSuggestiesBij() {
  const zoektekst = element('eindadres').value.trim();
  const dezeZoekopdracht = ++laatsteZoekopdracht;
  if (zoektekst.length < 3) {
    element('eindadres-suggesties').innerHTML = '';
    return;
  }

  const gevonden = await zoekAdressen(zoektekst).catch(() => zoekPlaatsInLijst(zoektekst));
  // Intussen is er misschien verder getypt. Dan is dit antwoord verouderd.
  if (dezeZoekopdracht !== laatsteZoekopdracht) return;

  adresSuggesties = gevonden;
  const nietGevonden = navigator.onLine
    ? 'Geen adres gevonden.'
    : 'Zonder internet kun je alleen een plaatsnaam gebruiken.';
  element('eindadres-suggesties').innerHTML = gevonden.length
    ? gevonden.map((adres, index) =>
        `<li><button type="button" class="suggestie" data-adres="${index}">${veilig(adres.naam)}</button></li>`).join('')
    : `<li class="bijschrift">${nietGevonden}</li>`;
}

element('eindadres').addEventListener('input', () => {
  wijzigRoute({ eindadres: null });
  element('route-uitkomst').hidden = true;
  clearTimeout(wachtOpAdres);
  wachtOpAdres = setTimeout(werkAdresSuggestiesBij, 450); // wacht tot het typen stopt
});

element('eindadres-suggesties').addEventListener('click', klik => {
  const knop = klik.target.closest('[data-adres]');
  if (!knop) return;
  wijzigRoute({ eindadres: adresSuggesties[knop.dataset.adres] });
  element('eindadres-suggesties').innerHTML = '';
  routeMelding = '';
  tekenRoutescherm();
});

/* ---------- Route maken ---------- */

function controleerKeuze(aantalStops) {
  if (aantalStops < 2) return 'Kies minstens 2 stations of kasten.';
  if (aantalStops > maxStops()) return teVeelStopsTekst() + ' Haal er ' + (aantalStops - maxStops()) + ' weg.';
  if (route.eind === EINDE_ADRES && !route.eindadres) return 'Zoek eerst je eindadres op en tik het aan in de lijst.';
  return '';
}

// Alles wat de route bepaalt, als één tekst. Verandert die, dan klopt een oude uitkomst niet meer.
function huidigeKeuze() {
  const stops = route.stops.map(sleutel => {
    const punt = vindPunt(sleutel);
    return [sleutel, punt?.breedtegraad, punt?.lengtegraad];
  });
  return JSON.stringify([stops, route.start, route.eind, route.eind === EINDE_ADRES ? route.eindadres : null]);
}

async function maakRoute() {
  if (isAanHetRekenen) return;
  const stops = route.stops.map(vindPunt).filter(Boolean);

  routeMelding = controleerKeuze(stops.length);
  if (routeMelding) return tekenRoutescherm();

  isAanHetRekenen = true;
  tekenRoutescherm();
  try {
    const keuze = huidigeKeuze();
    const uitkomst = await berekenRoute(stops);
    if (keuze !== huidigeKeuze()) {
      routeMelding = 'De keuze is gewijzigd. Tik opnieuw op Maak route.';
    } else {
      route.uitkomst = { ...uitkomst, keuze };
      bewaarGegevens('route', route);
    }
  } catch (fout) {
    routeMelding = fout.voorGebruiker || 'De route maken lukt niet. Probeer het opnieuw.';
  }
  isAanHetRekenen = false;
  tekenRoutescherm();
  if (route.uitkomst) element('route-uitkomst').scrollIntoView({ block: 'start' });
}

async function berekenRoute(stops) {
  const plekken = stops.map(({ sleutel, breedtegraad, lengtegraad }) => ({ soort: 'stop', sleutel, breedtegraad, lengtegraad }));
  const voegToe = plek => plekken.push(plek) - 1; // geeft de positie van de nieuwe plek

  const startSleutel = gekozenStart();
  const start = startSleutel === MIJN_LOCATIE
    ? voegToe({ soort: 'mijn-locatie', ...await locatieAlsStart() })
    : plekken.findIndex(plek => plek.sleutel === startSleutel);

  let einde = null;
  if (route.eind === EINDE_TERUG) einde = start;
  else if (route.eind === EINDE_ADRES) einde = voegToe({ soort: 'eindadres', ...route.eindadres });
  else if (route.eind !== EINDE_VRIJ) einde = plekken.findIndex(plek => plek.sleutel === route.eind);
  if (einde === -1 || (einde === start && route.eind !== EINDE_TERUG)) einde = null;

  const { tijden, afstanden, isOverDeWeg } = await haalRijtijden(plekken);
  await new Promise(verder => setTimeout(verder, 20)); // geef de browser tijd om de knop bij te werken

  const tussenstops = stops.map((_, positie) => positie).filter(positie => positie !== start && positie !== einde);
  const volgorde = [start, ...besteVolgorde(tijden, start, tussenstops, einde)];
  if (einde !== null) volgorde.push(einde);

  const stappen = volgorde.map((positie, index) => {
    const isTerug = index > 0 && positie === start;
    const vorige = volgorde[index - 1];
    return {
      ...plekken[positie],
      soort: isTerug ? 'terug' : plekken[positie].soort,
      meters: index ? Math.round(afstanden[vorige][positie]) : 0,
      seconden: index ? Math.round(tijden[vorige][positie]) : 0,
    };
  });
  return { stappen, isOverDeWeg };
}

async function locatieAlsStart() {
  try {
    const { breedtegraad, lengtegraad } = await vraagLocatie();
    return { breedtegraad, lengtegraad };
  } catch {
    throw { voorGebruiker: 'Je locatie is niet gevonden. Sta toegang toe, of kies een station of kast als start.' };
  }
}

element('route-maken').addEventListener('click', maakRoute);

/* ---------- Scherm opbouwen ---------- */

function tekenRoutescherm() {
  tekenRouteteller();
  element('route-melding').textContent = routeMelding;
  element('route-melding').hidden = !routeMelding;
  tekenSuggesties();
  tekenStops();
  tekenStartEnEinde();

  element('route-maken').disabled = isAanHetRekenen || !punten.length;
  element('route-maken').textContent = isAanHetRekenen ? 'Route berekenen…' : 'Maak route';

  if (route.uitkomst && punten.length && route.uitkomst.keuze !== huidigeKeuze()) wijzigRoute({});
  element('route-uitkomst').hidden = !route.uitkomst;
  if (route.uitkomst) tekenUitkomst(route.uitkomst);
}

function tekenStops() {
  element('route-keuze').hidden = !route.stops.length;
  element('route-aantal').textContent = route.stops.length + ' van ' + maxStops() + ' stops';
  element('route-stops').innerHTML = route.stops.map(sleutel => {
    const punt = vindPunt(sleutel);
    const naam = punt ? soortNaam(punt) + ' ' + titelVan(punt) : 'stop';
    return `
      <li>
        <span class="nummerregel">
          <b>${veilig(punt ? titelVan(punt) : 'Onbekend')}</b>${punt ? labelHtml(punt) : ''}
          <span class="bijschrift">${veilig(punt ? punt.adres || punt.naam : 'Staat niet meer in de lijst')}</span>
        </span>
        <button type="button" data-verwijder="${veilig(sleutel)}" aria-label="Verwijder ${veilig(naam)}">×</button>
      </li>`;
  }).join('');
}

function tekenStartEnEinde() {
  const start = gekozenStart();
  const optie = (waarde, tekst, gekozen) =>
    `<option value="${veilig(waarde)}"${waarde === gekozen ? ' selected' : ''}>${veilig(tekst)}</option>`;
  const stopOptie = (punt, gekozen) => {
    const naam = soortNaam(punt) + ' ' + titelVan(punt);
    return optie(punt.sleutel, punt.adres ? naam + ', ' + punt.adres : naam, gekozen);
  };
  const stops = route.stops.map(vindPunt).filter(Boolean);

  element('route-start').innerHTML = [
    optie(MIJN_LOCATIE, 'Mijn huidige locatie', start),
    ...stops.map(punt => stopOptie(punt, start)),
  ].join('');

  element('route-einde').innerHTML = [
    optie(EINDE_VRIJ, 'Maakt niet uit, kortste route', route.eind),
    optie(EINDE_ADRES, 'Adres of plaats, bijvoorbeeld thuis', route.eind),
    optie(EINDE_TERUG, 'Terug naar het startpunt', route.eind),
    ...stops.filter(punt => punt.sleutel !== start).map(punt => stopOptie(punt, route.eind)),
  ].join('');

  element('eindadres-vak').hidden = route.eind !== EINDE_ADRES;
  if (route.eindadres) element('eindadres').value = route.eindadres.naam;
}

function ritAfstandTekst(meters) {
  return (meters / 1000).toLocaleString('nl-NL', { maximumFractionDigits: meters < 10000 ? 1 : 0 }) + ' km';
}

function ritTijdTekst(seconden) {
  const minuten = Math.round(seconden / 60);
  if (minuten < 60) return minuten + ' min';
  return Math.floor(minuten / 60) + ' u ' + String(minuten % 60).padStart(2, '0') + ' min';
}

function totaalTekst({ stappen, isOverDeWeg }) {
  const meters = stappen.reduce((som, stap) => som + stap.meters, 0);
  const seconden = stappen.reduce((som, stap) => som + stap.seconden, 0);
  return isOverDeWeg
    ? ritAfstandTekst(meters) + ', ' + ritTijdTekst(seconden) + ' rijden zonder verkeer en werktijd.'
    : 'Ongeveer ' + ritAfstandTekst(meters) + '. Geschat op hemelsbrede afstand, omdat de rijtijden niet op te halen waren.';
}

// Waze en Tesla nemen maar één bestemming tegelijk aan. De andere apps krijgen de hele route.
function appNeemtEenStopTegelijk() {
  return navigatieApp === 'waze' || navigatieApp === 'tesla';
}

function tekenUitkomst(uitkomst) {
  const { stappen, isOverDeWeg } = uitkomst;
  const bestemmingen = stappen.filter(stap => stap.soort !== 'mijn-locatie');
  const volgende = bestemmingen[uitkomst.volgende] ? uitkomst.volgende : 0;

  element('route-totaal').textContent = totaalTekst(uitkomst);
  element('route-openen').innerHTML = appNeemtEenStopTegelijk()
    ? stopOpenenHtml(bestemmingen[volgende], volgende)
    : `<a class="knop hoofdknop" target="_blank" rel="noopener" href="${veilig(routeLink(bestemmingen))}">Open in ${NAVIGATIE_APPS[navigatieApp]}</a>`;

  element('route-volgorde').innerHTML = stappen.map((stap, index) => {
    const positie = bestemmingen.indexOf(stap);
    const inhoud = stapHtml(stap, positie, index === 0, isOverDeWeg);
    const isTeKiezen = appNeemtEenStopTegelijk() && positie >= 0;
    return isTeKiezen
      ? `<li><button type="button" class="stap" data-stop="${positie}" aria-pressed="${positie === volgende}">${inhoud}</button></li>`
      : `<li><div class="stap">${inhoud}</div></li>`;
  }).join('');
}

function stopOpenenHtml(stap, positie) {
  const app = NAVIGATIE_APPS[navigatieApp];
  return `
    <a class="knop hoofdknop" target="_blank" rel="noopener" data-open-stop="${positie}"
      href="${veilig(navigatieLink(bestemmingVan(stap)))}">Stop ${positie + 1} openen in ${app}</a>
    <p class="bijschrift">${app} neemt één stop tegelijk aan. Daarna staat de volgende klaar. Tik op een stop om die te kiezen.</p>`;
}

function stapHtml(stap, positie, isStart, isOverDeWeg) {
  const { titel, omschrijving, label } = beschrijfStap(stap);
  const rit = [ritAfstandTekst(stap.meters)];
  if (isOverDeWeg) rit.push(ritTijdTekst(stap.seconden));

  return `
    <span class="stap-nummer">${positie >= 0 ? positie + 1 : '•'}</span>
    <span>
      <span class="nummerregel"><b>${veilig(titel)}</b>${label}</span>
      <span class="bijschrift">${veilig(omschrijving)}</span>
    </span>
    <span class="stap-afstand">${isStart ? 'Start' : rit.join('<br>')}</span>`;
}

function beschrijfStap(stap) {
  if (stap.soort === 'mijn-locatie') return { titel: 'Mijn locatie', omschrijving: 'Startpunt', label: '' };
  if (stap.soort === 'eindadres') return { titel: 'Eindadres', omschrijving: stap.naam, label: '' };

  const punt = stap.sleutel && vindPunt(stap.sleutel);
  if (stap.soort === 'terug') {
    const omschrijving = punt ? titelVan(punt) : 'Je locatie bij het maken van de route';
    return { titel: 'Terug naar start', omschrijving, label: '' };
  }
  return { titel: titelVan(punt), omschrijving: punt.adres || punt.naam, label: labelHtml(punt) };
}

// Een eindadres of eigen locatie staat niet in de lijst. Die maken we hier tot een punt,
// zodat de navigatielinks ermee overweg kunnen.
function bestemmingVan(stap) {
  if (stap.sleutel) return vindPunt(stap.sleutel);
  return maakPunt(['', '', stap.naam || '', stap.breedtegraad, stap.lengtegraad]);
}

function kiesVolgendeStop(positie) {
  route.uitkomst.volgende = positie;
  bewaarGegevens('route', route);
  tekenRoutescherm();
}

element('route-uitkomst').addEventListener('click', klik => {
  const stop = klik.target.closest('[data-stop]');
  if (stop) return kiesVolgendeStop(Number(stop.dataset.stop));

  const openknop = klik.target.closest('[data-open-stop]');
  if (!openknop) return;
  const uitkomst = route.uitkomst;
  const bestemmingen = uitkomst.stappen.filter(stap => stap.soort !== 'mijn-locatie');
  const positie = Number(openknop.dataset.openStop);
  if (navigatieApp === 'tesla') stuurNaarTesla(bestemmingVan(bestemmingen[positie]), klik);

  // Zet de volgende stop pas klaar nadat de link is geopend.
  setTimeout(() => {
    if (route.uitkomst === uitkomst && bestemmingen[positie + 1]) kiesVolgendeStop(positie + 1);
  }, 600);
});
