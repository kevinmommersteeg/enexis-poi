// De lijst met stations en verdeelkasten: laden, bewaren en doorzoeken.
//
// In data.js en in de opslag staat elk punt als korte rij, om ruimte te besparen:
//   [nummer, naam, adres, breedtegraad, lengtegraad, 1 bij een verdeelkast, vaste sleutel]
// In de rest van de app is het een object met leesbare namen, zie maakPunt().

const MAX_ZOEKRESULTATEN = 50;

let basisRijen = [];    // de meegeleverde of zelf ingeladen lijst
let lijstVersie = '';   // begint met "lokaal-" als de gebruiker zelf een lijst heeft ingeladen
let eigenRijen = {};    // punten die de gebruiker heeft toegevoegd of aangepast
let punten = [];        // alles samen, klaar om in te zoeken

/* ---------- Rijen en punten ---------- */

function isVerdeelkastRij(rij) {
  return rij[5] === 1;
}

// Elk punt heeft een unieke sleutel. Stationsnummers zijn uniek, maar nummers van verdeelkasten
// niet: honderden kasten heten gewoon "1". Daarom telt bij een kast ook de locatie mee.
// Past iemand de locatie aan, dan blijft de oude sleutel in de rij staan.
function maakSleutel(rij) {
  const [nummer, , adres, breedtegraad, lengtegraad, , vasteSleutel] = rij;
  if (vasteSleutel) return vasteSleutel;
  if (!isVerdeelkastRij(rij)) return normaliseer(nummer);

  const plek = breedtegraad != null ? breedtegraad + '|' + lengtegraad : normaliseer(adres);
  return 'vk|' + normaliseer(nummer) + '|' + plek;
}

function maakPunt(rij) {
  const [nummer, naam, adres, breedtegraad, lengtegraad] = rij;
  return {
    nummer,
    naam,
    adres,
    breedtegraad,
    lengtegraad,
    isVerdeelkast: isVerdeelkastRij(rij),
    sleutel: maakSleutel(rij),
    zoekNummer: normaliseer(nummer),
    zoekTekst: normaliseer(naam + ' ' + adres),
    afstand: null, // in kilometers, zodra de locatie van de gebruiker bekend is
  };
}

function heeftLocatie(punt) {
  return punt.breedtegraad != null;
}

function vindPunt(sleutel) {
  return punten.find(punt => punt.sleutel === sleutel);
}

function soortNaam(punt) {
  return punt.isVerdeelkast ? 'Verdeelkast' : 'Station';
}

function titelVan(punt) {
  return punt.nummer || 'Zonder nummer';
}

function omschrijvingVan(punt) {
  const naamEnAdres = [punt.naam, punt.adres].filter(Boolean).join(', ');
  if (naamEnAdres) return naamEnAdres;
  return heeftLocatie(punt) ? punt.breedtegraad.toFixed(5) + ', ' + punt.lengtegraad.toFixed(5) : '';
}

function labelHtml(punt) {
  return `<span class="label${punt.isVerdeelkast ? ' verdeelkast' : ''}">${soortNaam(punt)}</span>`;
}

/* ---------- Opslag in de browser ---------- */

// De lijst is te groot voor localStorage, daarom staat die in IndexedDB.
function metOpslag(modus, actie) {
  return new Promise((gelukt, mislukt) => {
    const openen = indexedDB.open('stations', 1);
    openen.onupgradeneeded = () => openen.result.createObjectStore('kv');
    openen.onerror = () => mislukt(openen.error);
    openen.onsuccess = () => {
      const database = openen.result;
      const transactie = database.transaction('kv', modus);
      const verzoek = actie(transactie.objectStore('kv'));
      transactie.onerror = () => mislukt(transactie.error);
      transactie.oncomplete = () => {
        gelukt(verzoek.result);
        database.close();
      };
    };
  });
}

function bewaarLijst() {
  // De meegeleverde lijst zit al in data.js en hoeft dus niet nog eens te worden bewaard.
  const isMeegeleverd = lijstVersie === SEED.gen;
  const inhoud = { base: isMeegeleverd ? [] : basisRijen, gen: lijstVersie, extra: eigenRijen };
  return metOpslag('readwrite', opslag => opslag.put(inhoud, 'data')).catch(() => {});
}

async function laadLijst() {
  const verdeelkasten = SEED.kasten.map(([nummer, adres, breedtegraad, lengtegraad]) =>
    [nummer, '', adres, breedtegraad, lengtegraad, 1]);

  try {
    const bewaard = await metOpslag('readonly', opslag => opslag.get('data'));
    if (bewaard) {
      eigenRijen = bewaard.extra || {};
      if (bewaard.gen.startsWith('lokaal-')) {
        basisRijen = bewaard.base;
        lijstVersie = bewaard.gen;
        // Lijsten van vóór versie 1.7 hebben nog geen verdeelkasten.
        if (!basisRijen.some(isVerdeelkastRij)) basisRijen = basisRijen.concat(verdeelkasten);
      }
    }
  } catch {
    // Geen opslag beschikbaar. Dan gebruiken we de meegeleverde lijst.
  }

  if (!lijstVersie) {
    basisRijen = SEED.rows.concat(verdeelkasten);
    lijstVersie = SEED.gen;
  }
  stelLijstSamen();
}

// Voegt de basislijst en de eigen invoer samen. Eigen invoer gaat voor.
function stelLijstSamen() {
  const eigenPunten = Object.values(eigenRijen).map(maakPunt);
  const eigenSleutels = new Set(eigenPunten.map(punt => punt.sleutel));
  const basisPunten = basisRijen.map(maakPunt).filter(punt => !eigenSleutels.has(punt.sleutel));

  punten = eigenPunten.concat(basisPunten);
  berekenAfstanden();
}

// Vervangt alle stations, of alle verdeelkasten. De andere soort blijft staan.
async function vervangLijst(nieuweRijen, zijnVerdeelkasten) {
  const andereSoort = basisRijen.filter(rij => isVerdeelkastRij(rij) !== zijnVerdeelkasten);
  basisRijen = andereSoort.concat(nieuweRijen);
  lijstVersie = 'lokaal-' + Date.now().toString(36);
  await bewaarLijst();
  stelLijstSamen();
}

/* ---------- Eigen invoer ---------- */

// Naam waaronder eigen invoer wordt bewaard. Andere tekens dan letters en cijfers worden een code.
function opslagNaam(nummer, isVerdeelkast, sleutel) {
  const tekens = [...(isVerdeelkast ? sleutel : nummer)];
  return 's' + tekens.map(teken => /[a-zA-Z0-9]/.test(teken) ? teken : '_' + teken.codePointAt(0).toString(16)).join('');
}

function opslagNaamVan(punt) {
  return opslagNaam(punt.nummer, punt.isVerdeelkast, punt.sleutel);
}

function isEigenInvoer(punt) {
  return Boolean(eigenRijen[opslagNaamVan(punt)]);
}

function bewaarEigenRij(rij) {
  eigenRijen[opslagNaam(rij[0], isVerdeelkastRij(rij), maakSleutel(rij))] = rij;
  bewaarLijst();
  stelLijstSamen();
}

function verwijderEigenInvoer(punt) {
  delete eigenRijen[opslagNaamVan(punt)];
  bewaarLijst();
  stelLijstSamen();
}

/* ---------- Zoeken ---------- */

const opAlfabet = new Intl.Collator('nl', { numeric: true });

function vergelijkOpNummer(a, b) {
  return a.isVerdeelkast - b.isVerdeelkast
    || opAlfabet.compare(a.nummer, b.nummer)
    || opAlfabet.compare(a.adres, b.adres);
}

function vergelijkOpAfstand(a, b) {
  return (a.afstand ?? Infinity) - (b.afstand ?? Infinity) || 0;
}

// Wie "verdeelkast tilburg" of "station oss" typt, zoekt alleen binnen die soort.
function splitsZoektekst(zoektekst) {
  const woorden = zoektekst.split(/\s+/).filter(Boolean);
  const soort = woorden.length > 1
    ? woorden.find(woord => /^(verdeelkast(en)?|stations?)$/i.test(woord))
    : undefined;

  return {
    woorden: woorden.filter(woord => woord !== soort),
    alleenSoort: soort ? (/^v/i.test(soort) ? 'verdeelkast' : 'station') : null,
  };
}

// Geeft alle treffers. De beste staan vooraan: eerst het exacte nummer, dan nummers die zo
// beginnen, dan nummers waar het in voorkomt, en als laatste treffers op naam of adres.
function zoekPunten(zoektekst) {
  const { woorden, alleenSoort } = splitsZoektekst(zoektekst);
  const gezochtNummer = normaliseer(woorden.join(''));
  if (!gezochtNummer) return [];

  const zoekwoorden = woorden.map(normaliseer).filter(Boolean);
  const exact = [], begin = [], midden = [], opTekst = [];

  for (const punt of punten) {
    if (alleenSoort && punt.isVerdeelkast !== (alleenSoort === 'verdeelkast')) continue;

    if (punt.zoekNummer === gezochtNummer) exact.push(punt);
    else if (punt.zoekNummer.startsWith(gezochtNummer)) begin.push(punt);
    else if (punt.zoekNummer.includes(gezochtNummer)) midden.push(punt);
    else if (zoekwoorden.every(woord => punt.zoekTekst.includes(woord) || punt.zoekNummer.includes(woord))) opTekst.push(punt);
  }

  const vergelijk = mijnLocatie ? vergelijkOpAfstand : vergelijkOpNummer;
  const treffers = [];
  for (const groep of [exact, begin, midden, opTekst]) {
    const nogZichtbaar = treffers.length < MAX_ZOEKRESULTATEN;
    const gesorteerd = nogZichtbaar ? besteVooraan(groep, vergelijk, MAX_ZOEKRESULTATEN) : groep;
    for (const punt of gesorteerd) treffers.push(punt);
  }
  return treffers;
}

// Zet de beste treffers vooraan en laat de rest ongesorteerd. Bij tienduizenden treffers
// scheelt dat veel tijd, en er staan er toch maar 50 op het scherm.
function besteVooraan(groep, vergelijk, aantal) {
  if (groep.length < 400) return groep.sort(vergelijk);

  const beste = [];
  for (const punt of groep) {
    const isVol = beste.length === aantal;
    if (isVol && vergelijk(punt, beste[aantal - 1]) >= 0) continue;

    let plek = beste.length;
    while (plek > 0 && vergelijk(punt, beste[plek - 1]) < 0) plek--;
    beste.splice(plek, 0, punt);
    if (beste.length > aantal) beste.pop();
  }

  const alGekozen = new Set(beste);
  return beste.concat(groep.filter(punt => !alGekozen.has(punt)));
}

function telPunten() {
  const kasten = punten.filter(punt => punt.isVerdeelkast).length;
  const stations = punten.length - kasten;
  const delen = [];
  if (stations || !kasten) delen.push(getalMetPunten(stations) + (stations === 1 ? ' station' : ' stations'));
  if (kasten) delen.push(getalMetPunten(kasten) + (kasten === 1 ? ' verdeelkast' : ' verdeelkasten'));
  return delen.join(' en ');
}
