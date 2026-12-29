// Het zoekscherm: resultaten, kaart, Recent, Favorieten en In de buurt.

const MAX_RECENT = 10;
const AANTAL_IN_DE_BUURT = 25;
const LIJST_TITELS = { recent: 'Recent', favorieten: 'Favorieten', buurt: 'In de buurt' };

let recent = leesGegevens('recent', []);     // sleutels, nieuwste eerst
let favorieten = leesGegevens('fav', []);
let gekozenLijst = 'recent';
let gekozenPunt = '';                        // sleutel van het punt waarop is getikt
let zichtbarePunten = [];                    // knoppen verwijzen met hun index naar deze lijst
let locatieFout = '';

/* ---------- Scherm opbouwen ---------- */

function tekenZoekscherm() {
  const zoektekst = element('zoekveld').value.trim();
  const { treffers, isGeopend } = bepaalTreffers(zoektekst);
  const lijst = bepaalLijst(zoektekst, treffers, isGeopend);
  const zichtbareTreffers = treffers.slice(0, MAX_ZOEKRESULTATEN);
  zichtbarePunten = [...zichtbareTreffers, ...lijst];

  element('zoekveld-legen').hidden = !element('zoekveld').value;
  element('aantal').textContent = aantalTekst(zoektekst, treffers.length);
  tekenLijstkeuze(zoektekst, lijst);

  const kaartjes = zichtbarePunten.map((punt, index) => {
    if (index >= zichtbareTreffers.length) return compactKaartjeHtml(punt, index);
    return isGeopend && index === 0 ? geopendKaartjeHtml(punt, index) : kaartjeHtml(punt, index);
  });
  element('geopend-vak').hidden = !isGeopend;
  element('geopend').innerHTML = isGeopend ? kaartjes.shift() : '';
  element('lijst').innerHTML = kaartjes.join('');

  toonOpKaart(isGeopend ? zichtbarePunten[0] : null);
  pasKaartAanScherm();
}

// Een punt gaat open als erop is getikt, als het de enige treffer is, of als het nummer precies klopt.
function bepaalTreffers(zoektekst) {
  const aangetikt = gekozenPunt && vindPunt(gekozenPunt);
  if (aangetikt) return { treffers: [aangetikt], isGeopend: true };
  if (!zoektekst) return { treffers: [], isGeopend: false };

  const treffers = zoekPunten(zoektekst);
  const gezochtNummer = normaliseer(zoektekst);
  const nummerKlopt = treffers[0]?.zoekNummer === gezochtNummer;
  const nummerIsUniek = treffers[1]?.zoekNummer !== gezochtNummer;
  return { treffers, isGeopend: treffers.length === 1 || (nummerKlopt && nummerIsUniek) };
}

// Bepaalt welke punten onder de treffers staan: Recent, Favorieten of In de buurt.
function bepaalLijst(zoektekst, treffers, isGeopend) {
  const bestaande = sleutels => sleutels.map(vindPunt).filter(Boolean);

  if (!zoektekst && gekozenLijst === 'buurt') return mijnLocatie ? dichtstbijzijnde(AANTAL_IN_DE_BUURT) : [];
  if (!zoektekst && gekozenLijst === 'favorieten') return bestaande(favorieten);

  const toonRecent = !zoektekst || (isGeopend && treffers.length === 1);
  if (!toonRecent) return [];
  return bestaande(recent.filter(sleutel => sleutel !== treffers[0]?.sleutel)).slice(0, MAX_RECENT);
}

function aantalTekst(zoektekst, aantal) {
  if (!punten.length) return 'Lijst laden…';
  if (!zoektekst) return telPunten();
  if (!aantal) return 'Niets gevonden voor “' + zoektekst + '”';
  if (aantal > MAX_ZOEKRESULTATEN) return getalMetPunten(aantal) + ' gevonden, de eerste 50 staan hieronder';
  return getalMetPunten(aantal) + ' gevonden';
}

function tekenLijstkeuze(zoektekst, lijst) {
  const getoondeLijst = zoektekst ? 'recent' : gekozenLijst;
  element('lijstkop').hidden = !lijst.length;
  element('lijsttitel').textContent = LIJST_TITELS[getoondeLijst];
  element('geschiedenis-wissen').hidden = getoondeLijst !== 'recent';

  element('lijstkeuze').hidden = Boolean(zoektekst) || !punten.length;
  for (const knop of element('lijstkeuze').children) {
    knop.setAttribute('aria-pressed', knop.dataset.lijst === gekozenLijst);
  }

  const uitleg = zoektekst || !punten.length ? '' : uitlegBijLijst(lijst);
  element('lijst-uitleg').textContent = uitleg;
  element('lijst-uitleg').hidden = !uitleg;
}

function uitlegBijLijst(lijst) {
  if (gekozenLijst === 'buurt') {
    if (locatieFout) return locatieFout;
    if (!mijnLocatie) return 'Locatie bepalen…';
    return 'De 25 dichtstbijzijnde stations en verdeelkasten, afstand hemelsbreed.';
  }
  if (lijst.length) return '';
  if (gekozenLijst === 'favorieten') return 'Nog geen favorieten. Open een station of verdeelkast en tik op Favoriet.';
  return 'Nog niets gezocht. Je laatste 10 stations en verdeelkasten komen hier te staan.';
}

/* ---------- Kaartjes ---------- */

const NAVIGATIE_ICOON = `
  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M18 2 2 9l7 2 2 7z" fill="currentColor"/>
  </svg>`;

function tekstknopHtml(actie, index, tekst, extra = '') {
  return `<button class="tekstknop" type="button" data-actie="${actie}" data-index="${index}" ${extra}>${tekst}</button>`;
}

function favorietknopHtml(punt, index) {
  const isFavoriet = favorieten.includes(punt.sleutel);
  return tekstknopHtml('favoriet', index, isFavoriet ? 'Favoriet ✓' : 'Favoriet',
    `aria-pressed="${isFavoriet}" aria-label="${isFavoriet ? 'Favoriet verwijderen' : 'Favoriet'}"`);
}

function routeknopHtml(punt, index) {
  const zitInRoute = staatInRoute(punt);
  return tekstknopHtml('route', index, zitInRoute ? 'Route ✓' : '+ Route',
    `aria-pressed="${zitInRoute}" aria-label="${zitInRoute ? 'Uit route halen' : 'Toevoegen aan route'}"`);
}

function aanpasknopHtml(index) {
  return tekstknopHtml('aanpassen', index, 'Locatie<span class="niet-op-klein-scherm"> aanpassen</span>', 'aria-label="Locatie aanpassen"');
}

function nummerregelHtml(punt) {
  return `<span class="nummerregel"><b>${veilig(titelVan(punt))}</b>${labelHtml(punt)}</span>`;
}

function rechterkantHtml(punt, index, knopInhoud) {
  const afstand = punt.afstand != null ? `<strong class="afstand">${afstandTekst(punt.afstand)}</strong>` : '';
  return `
    <div class="rechterkant">
      ${afstand}
      <a class="knop" data-actie="navigeer" data-index="${index}" href="${veilig(navigatieLink(punt))}"
        target="_blank" rel="noopener" aria-label="Navigeer naar ${veilig(titelVan(punt))}">${knopInhoud}</a>
    </div>`;
}

function volledigKaartjeHtml(punt, index, klasse, knoppen) {
  const knoptekst = navigatieApp === 'tesla' ? 'Stuur naar Tesla' : 'Navigeer';
  return `
    <li class="${klasse}">
      <div>
        ${nummerregelHtml(punt)}
        <span class="bijschrift">${veilig(omschrijvingVan(punt))}</span>
      </div>
      ${rechterkantHtml(punt, index, NAVIGATIE_ICOON + knoptekst)}
      <div class="acties">${knoppen.join('')}</div>
    </li>`;
}

// Het grote blauwe kaartje boven de Google-kaart.
function geopendKaartjeHtml(punt, index) {
  return volledigKaartjeHtml(punt, index, 'geopend', [
    favorietknopHtml(punt, index),
    tekstknopHtml('deel', index, 'Delen'),
    routeknopHtml(punt, index),
    aanpasknopHtml(index),
  ]);
}

// Een gewoon zoekresultaat.
function kaartjeHtml(punt, index) {
  return volledigKaartjeHtml(punt, index, '', [
    tekstknopHtml('open', index, 'Toon op kaart'),
    routeknopHtml(punt, index),
    aanpasknopHtml(index),
  ]);
}

// Een regel in Recent, Favorieten of In de buurt. Tik op de tekst om het punt te openen.
function compactKaartjeHtml(punt, index) {
  return `
    <li>
      <button class="openknop" type="button" data-actie="open" data-index="${index}"
        aria-label="Open ${veilig(soortNaam(punt) + ' ' + titelVan(punt))}">
        ${nummerregelHtml(punt)}
        <span class="bijschrift">${veilig(omschrijvingVan(punt))}</span>
      </button>
      ${rechterkantHtml(punt, index, 'Navigeer')}
    </li>`;
}

/* ---------- Google-kaart van het geopende punt ---------- */

let puntOpKaart = null;
let wachtOpKaart = 0;
let wachtOpRecent = 0;

function toonOpKaart(punt) {
  const kenmerk = punt && [punt.sleutel, punt.breedtegraad, punt.lengtegraad, punt.adres].join('|');
  if (kenmerk === puntOpKaart) return;
  puntOpKaart = kenmerk;

  clearTimeout(wachtOpKaart);
  clearTimeout(wachtOpRecent);
  element('kaart').querySelector('iframe')?.remove();
  element('kaart-tekst').textContent = '';
  if (!punt) return;

  // Even wachten, zodat er niet bij elke getypte letter een kaart wordt geladen.
  wachtOpKaart = setTimeout(() => laadKaart(punt), 350);
  // Blijft het punt even open staan, dan telt het als gezocht.
  wachtOpRecent = setTimeout(() => onthoudInRecent(punt), 1200);
}

function laadKaart(punt) {
  if (!navigator.onLine) {
    element('kaart-tekst').textContent = 'Geen kaart zonder internet. Zoeken en navigeren blijft werken.';
    return;
  }
  element('kaart-tekst').textContent = 'Kaart laden…';

  const kaart = document.createElement('iframe');
  kaart.title = 'Google-kaart met ' + soortNaam(punt).toLowerCase() + ' ' + titelVan(punt);
  kaart.src = 'https://maps.google.com/maps?q=' + bestemmingVoorLink(punt) + '&z=17&hl=nl&output=embed';
  element('kaart').append(kaart);
}

// Meet waar de kaart begint. De stylesheet rekent daarmee uit hoe hoog de kaart kan zijn,
// zodat hij op elk scherm precies onder de knoppen past.
function pasKaartAanScherm() {
  if (element('geopend-vak').hidden) return;
  const bovenkant = Math.ceil(element('kaart').getBoundingClientRect().top + scrollY) + 'px';
  const stijl = document.documentElement.style;
  if (stijl.getPropertyValue('--bovenkant-kaart') !== bovenkant) stijl.setProperty('--bovenkant-kaart', bovenkant);
}

/* ---------- Acties ---------- */

function onthoudInRecent(punt) {
  const zonderDitPunt = recent.filter(sleutel => sleutel !== punt.sleutel);
  // Eén extra onthouden: het geopende punt zelf staat niet in de lijst eronder.
  recent = [punt.sleutel, ...zonderDitPunt].slice(0, MAX_RECENT + 1);
  bewaarGegevens('recent', recent.slice(0, MAX_RECENT));
}

function wisselFavoriet(punt) {
  favorieten = favorieten.includes(punt.sleutel)
    ? favorieten.filter(sleutel => sleutel !== punt.sleutel)
    : [punt.sleutel, ...favorieten];
  bewaarGegevens('fav', favorieten);
  tekenZoekscherm();
}

function openPunt(punt) {
  gekozenPunt = punt.sleutel;
  element('zoekveld').value = punt.nummer || punt.adres;
  element('zoekveld').blur(); // sluit het toetsenbord
  toonMelding('');
  tekenZoekscherm();
  scrollTo(0, 0);
}

function leegZoekveld() {
  gekozenPunt = '';
  element('zoekveld').value = '';
}

function wisselInRoute(punt) {
  const fout = wisselStop(punt);
  tekenZoekscherm();
  if (fout) toonMelding(fout, true);
}

async function werkLocatieBij() {
  locatieFout = '';
  try {
    mijnLocatie = await vraagLocatie();
    berekenAfstanden();
  } catch (fout) {
    const geenToestemming = fout.code === 1;
    locatieFout = geenToestemming
      ? 'Geen toegang tot je locatie. Sta dit toe in de instellingen van je browser en tik opnieuw op In de buurt.'
      : 'Je locatie is niet gevonden. Probeer het buiten of bij een raam opnieuw.';
  }
  tekenZoekscherm();
}

function klikOpKaartje(klik) {
  const knop = klik.target.closest('[data-actie]');
  if (!knop) return;
  const punt = zichtbarePunten[knop.dataset.index];

  switch (knop.dataset.actie) {
    case 'open': return openPunt(punt);
    case 'favoriet': return wisselFavoriet(punt);
    case 'deel': return deelPunt(punt);
    case 'route': return wisselInRoute(punt);
    case 'aanpassen': return openAanpassen(punt);
    case 'navigeer':
      onthoudInRecent(punt);
      if (navigatieApp === 'tesla') stuurNaarTesla(punt, klik);
  }
}

element('geopend').addEventListener('click', klikOpKaartje);
element('lijst').addEventListener('click', klikOpKaartje);

element('zoekveld').addEventListener('input', () => {
  gekozenPunt = '';
  toonMelding('');
  tekenZoekscherm();
});

element('zoekveld').addEventListener('keydown', toets => {
  if (toets.key === 'Enter') element('zoekveld').blur();
});

element('zoekveld-legen').addEventListener('click', () => {
  leegZoekveld();
  toonMelding('');
  tekenZoekscherm();
  element('zoekveld').focus();
});

element('lijstkeuze').addEventListener('click', klik => {
  const knop = klik.target.closest('[data-lijst]');
  if (!knop) return;
  gekozenLijst = knop.dataset.lijst;
  toonMelding('');

  // De locatie wordt pas gevraagd na een tik op In de buurt.
  const locatieIsOud = !mijnLocatie || Date.now() - mijnLocatie.tijdstip > 30000;
  if (gekozenLijst === 'buurt' && locatieIsOud) werkLocatieBij();
  tekenZoekscherm();
});

element('geschiedenis-wissen').addEventListener('click', () => {
  clearTimeout(wachtOpRecent);
  recent = [];
  wisInstelling('recent');
  tekenZoekscherm();
  toonMelding('Geschiedenis gewist.');
});

// Is er weer internet, laad dan de kaart alsnog.
addEventListener('online', () => {
  puntOpKaart = null;
  tekenZoekscherm();
});

addEventListener('resize', pasKaartAanScherm);
document.fonts?.ready.then(pasKaartAanScherm);
if (window.ResizeObserver) {
  const waarnemer = new ResizeObserver(pasKaartAanScherm);
  waarnemer.observe(document.querySelector('header'));
  waarnemer.observe(element('geopend'));
}
