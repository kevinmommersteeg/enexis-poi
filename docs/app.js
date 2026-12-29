// Start de app en wisselt tussen de schermen Zoeken, Route en Instellingen.

const INSTELLINGEN_ICOON = `
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
    <path d="M4 7h9M19 7h1M4 17h1M11 17h9"/>
    <circle cx="16" cy="7" r="2.6"/>
    <circle cx="8" cy="17" r="2.6"/>
  </svg>`;

/* ---------- Schermen ---------- */

// Route en Instellingen staan met een # in het adres. Zo werkt de terugknop van de telefoon.
const SCHERM_BIJ_ADRES = { '#route': 'route', '#beheer': 'instellingen' };
const ADRES_BIJ_SCHERM = { route: '#route', instellingen: '#beheer' };

let huidigScherm = 'zoeken';

function schermUitAdres() {
  return SCHERM_BIJ_ADRES[location.hash] || 'zoeken';
}

function toonScherm(scherm) {
  werkAdresBij(scherm);
  huidigScherm = scherm;

  element('zoekvak').hidden = scherm !== 'zoeken';
  element('scherm-zoeken').hidden = scherm !== 'zoeken';
  element('scherm-route').hidden = scherm !== 'route';
  element('scherm-instellingen').hidden = scherm !== 'instellingen';
  tekenKnoppenBovenin();
  toonMelding('');

  if (scherm !== 'instellingen') vulPuntFormulier(null);
  if (scherm === 'route') tekenRoutescherm();
  if (scherm === 'zoeken') tekenZoekscherm();
  scrollTo(0, 0);
}

function werkAdresBij(scherm) {
  const vorigScherm = schermUitAdres();
  if (scherm === vorigScherm) return;

  if (scherm === 'zoeken') {
    const viaDeApp = history.state?.viaDeApp;
    if (viaDeApp) history.back();
    else history.replaceState(null, '', location.pathname + location.search);
  } else if (vorigScherm === 'zoeken') {
    history.pushState({ viaDeApp: true }, '', ADRES_BIJ_SCHERM[scherm]);
  } else {
    history.replaceState({ viaDeApp: true }, '', ADRES_BIJ_SCHERM[scherm]);
  }
}

function tekenKnoppenBovenin() {
  const knop = element('instellingen-knop');
  const isZoeken = huidigScherm === 'zoeken';
  knop.innerHTML = isZoeken ? INSTELLINGEN_ICOON + '<span>Instellingen</span>' : 'Terug';
  knop.className = isZoeken ? 'met-icoon' : '';
  knop.setAttribute('aria-label', isZoeken ? 'Instellingen' : 'Terug');
  element('route-knop').hidden = !isZoeken;
}

element('route-knop').addEventListener('click', () => toonScherm('route'));
element('instellingen-knop').addEventListener('click', () => {
  toonScherm(huidigScherm === 'zoeken' ? 'instellingen' : 'zoeken');
});

addEventListener('popstate', () => {
  if (schermUitAdres() !== huidigScherm) toonScherm(schermUitAdres());
});

/* ---------- Tip voor iPhone ---------- */

// iPhones bieden niet zelf aan om de app op het beginscherm te zetten. Daarom leggen we dat uit.
function toonIphoneTip() {
  const isIphone = /iPhone|iPad/.test(navigator.userAgent);
  const staatOpBeginscherm = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const isWeggeklikt = leesInstelling('tipweg', '');
  element('iphone-tip').hidden = !isIphone || staatOpBeginscherm || Boolean(isWeggeklikt);
}

element('iphone-tip-sluiten').addEventListener('click', () => {
  element('iphone-tip').hidden = true;
  bewaarInstelling('tipweg', '1');
});

/* ---------- Starten ---------- */

async function start() {
  tekenKnoppenBovenin();
  tekenRouteteller();
  toonIphoneTip();

  await laadLijst();
  tekenZoekscherm();
  if (schermUitAdres() === 'route') toonScherm('route');
}

// De service worker bewaart de app op de telefoon, zodat zoeken ook zonder internet werkt.
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

start();
