// Het scherm Instellingen: navigatie-app kiezen, een lijst inladen en zelf punten invoeren.

/* ---------- Navigatie-app ---------- */

function toonTeslaUitleg() {
  element('tesla-uitleg').hidden = navigatieApp !== 'tesla';
}

element('navigatie-app').value = navigatieApp;
toonTeslaUitleg();

element('navigatie-app').addEventListener('change', () => {
  navigatieApp = element('navigatie-app').value;
  bewaarInstelling('nav', navigatieApp);
  toonTeslaUitleg();
  toonMelding('Navigatie-app opgeslagen.');
});

/* ---------- Bestand lezen ---------- */

// De kolommen die we zoeken, met een patroon om ze aan hun naam te herkennen.
const KOLOMMEN = [
  { id: 'nummer', titel: 'Stationsnummer', patroon: /station.*(nr|num|code|id)|^(nr|nummer|station|stationsnummer|code|id|objectnummer|behuizingsnummer)$/i },
  { id: 'naam', titel: 'Naam', patroon: /naam|name|omschrijving/i },
  { id: 'straat', titel: 'Adres of straat', patroon: /adres|straat|address/i },
  { id: 'huisnummer', titel: 'Huisnummer', patroon: /huis.*(nr|num)|^hnr$/i },
  { id: 'plaats', titel: 'Plaats', patroon: /plaats|gemeente|city/i },
  { id: 'x', titel: 'X, lengtegraad of coördinaten in één kolom', patroon: /^(x|rd.?x|x.?(co|rd).*|lon.*|lng|lengte(graad)?|co[oö]rdina.*|wkt|geom.*|.*gps.*)$/i },
  { id: 'y', titel: 'Y of breedtegraad', patroon: /^(y|rd.?y|y.?(co|rd).*|lat.*|breedte(graad)?)$/i },
];

let ingelezenRijen = null; // de eerste rij bevat de kolomnamen
let teBewarenRijen = [];

// Oude exports gebruiken geen UTF-8. Zonder deze controle worden letters als ë onleesbaar.
async function leesTekst(bestand) {
  const inhoud = await bestand.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(inhoud);
  } catch {
    return new TextDecoder('windows-1252').decode(inhoud);
  }
}

async function leesBestand(bestand) {
  if (/\.kml$/i.test(bestand.name)) return leesKml(await leesTekst(bestand));
  if (/\.(csv|txt|tsv)$/i.test(bestand.name)) return { rijen: leesCsv(await leesTekst(bestand)), zijnVerdeelkasten: false };
  throw new Error('Onbekend bestandstype');
}

function leesCsv(tekst) {
  const invoer = tekst.replace(/^\uFEFF/, '');
  const eersteRegel = invoer.split(/\r?\n/)[0];
  const aantalKeer = teken => eersteRegel.split(teken).length;
  const scheidingsteken = ['\t', ';', ',', '|'].reduce((beste, teken) => aantalKeer(teken) > aantalKeer(beste) ? teken : beste);

  const rijen = [];
  let rij = [];
  let cel = '';
  let tussenAanhalingstekens = false;

  for (let i = 0; i < invoer.length; i++) {
    const teken = invoer[i];
    if (tussenAanhalingstekens) {
      if (teken !== '"') cel += teken;
      else if (invoer[i + 1] === '"') { cel += '"'; i++; } // "" betekent een gewoon aanhalingsteken
      else tussenAanhalingstekens = false;
    } else if (teken === '"' && !cel) {
      tussenAanhalingstekens = true;
    } else if (teken === scheidingsteken) {
      rij.push(cel);
      cel = '';
    } else if (teken === '\n') {
      rijen.push([...rij, cel.replace(/\r$/, '')]);
      rij = [];
      cel = '';
    } else {
      cel += teken;
    }
  }
  if (cel || rij.length) rijen.push([...rij, cel]);
  return rijen;
}

// In de KML-bestanden van Enexis staan alle gegevens in de naam, gescheiden door " ,":
//   station:     nummer, naam, straat, huisnummer, postcode, plaats
//   verdeelkast: nummer, straat, huisnummer, postcode, plaats
function leesKml(tekst) {
  const geldigeXml = tekst.replace(/&(?!#?\w+;)/g, '&amp;'); // namen als "V&D" zijn anders ongeldig
  const kml = new DOMParser().parseFromString(geldigeXml, 'text/xml');
  const rijen = [['Stationsnummer', 'Naam', 'Straat', 'Huisnummer', 'Plaats', 'X', 'Y']];
  let aantalVerdeelkasten = 0;

  for (const plek of kml.getElementsByTagName('Placemark')) {
    const inhoudVan = tag => plek.getElementsByTagName(tag)[0]?.textContent || '';
    let velden = (' ' + inhoudVan('name')).split(' ,').map(veld => veld.trim().replace(/\s+/g, ' '));

    if (velden.length === 5) {
      aantalVerdeelkasten++;
      velden.splice(1, 0, ''); // een verdeelkast heeft geen naam
    } else if (velden.length > 6) {
      // Er staat een komma in de naam zelf.
      velden = [velden[0], velden.slice(1, -4).join(' '), ...velden.slice(-4)];
    }

    const [nummer, naam = '', straat = '', huisnummer = '', postcode, plaats] = velden;
    const [x, y = ''] = inhoudVan('coordinates').trim().split(',');
    rijen.push([nummer, naam, straat, huisnummer, [postcode, plaats].filter(Boolean).join(' '), x, y]);
  }
  return { rijen, zijnVerdeelkasten: aantalVerdeelkasten > (rijen.length - 1) / 2 };
}

/* ---------- Kolommen controleren ---------- */

function toonKolomkeuze({ rijen, zijnVerdeelkasten }) {
  if (rijen.length < 2) {
    toonMelding('Hier staan geen rijen in. Zorg voor een kopregel met daaronder de stations.', true);
    return;
  }
  ingelezenRijen = rijen;
  element('import-soort').value = zijnVerdeelkasten ? 'verdeelkasten' : 'stations';

  const kolomnamen = rijen[0].map((naam, index) => String(naam).trim() || 'Kolom ' + (index + 1));
  const alGebruikt = new Set();
  element('kolommen').innerHTML = KOLOMMEN.map(({ id, titel, patroon }) => {
    const herkend = kolomnamen.findIndex((naam, index) => !alGebruikt.has(index) && patroon.test(naam));
    if (herkend >= 0) alGebruikt.add(herkend);
    const opties = kolomnamen.map((naam, index) =>
      `<option value="${index}"${index === herkend ? ' selected' : ''}>${veilig(naam)}</option>`);
    return `
      <div>
        <label for="kolom-${id}">${titel}</label>
        <select id="kolom-${id}"><option value="">Niet aanwezig</option>${opties.join('')}</select>
      </div>`;
  }).join('');

  element('kolomkeuze').hidden = false;
  toonMelding('');
  controleerImport();
  element('kolomkeuze').scrollIntoView({ block: 'start' });
}

// Zet de ingelezen rijen om naar punten, en toont wat er straks wordt opgeslagen.
function controleerImport() {
  const zijnVerdeelkasten = element('import-soort').value === 'verdeelkasten';
  const kolom = Object.fromEntries(KOLOMMEN.map(({ id }) => [id, element('kolom-' + id).value]));
  const alGezien = new Set();
  let zonderNummer = 0, zonderPlek = 0, alleenAdres = 0, dubbel = 0;
  teBewarenRijen = [];

  for (const rij of ingelezenRijen.slice(1)) {
    const lees = id => kolom[id] === '' ? '' : String(rij[kolom[id]] ?? '').trim();
    const isLeeg = !rij.some(cel => String(cel).trim());
    const nummer = lees('nummer');

    // Een verdeelkast mag zonder nummer, een station niet.
    if (!nummer && (isLeeg || !zijnVerdeelkasten)) {
      if (!isLeeg) zonderNummer++;
      continue;
    }

    const straat = [lees('straat'), lees('huisnummer')].filter(Boolean).join(' ');
    const adres = [straat, lees('plaats')].filter(Boolean).join(', ');
    const plek = kolom.x === '' ? leesCoordinaten(lees('y')) : leesCoordinaten(lees('x'), lees('y'));
    if (!plek && !adres) {
      zonderPlek++;
      continue;
    }

    if (!plek) alleenAdres++;
    if (alGezien.has(nummer)) dubbel++;
    alGezien.add(nummer);

    const nieuweRij = [nummer, lees('naam'), adres, ...afgerondePlek(plek)];
    if (zijnVerdeelkasten) nieuweRij.push(1);
    teBewarenRijen.push(nieuweRij);
  }

  element('import-samenvatting').textContent = kolom.nummer === ''
    ? 'Kies de kolom met het stationsnummer.'
    : [
        getalMetPunten(teBewarenRijen.length) + (zijnVerdeelkasten ? ' verdeelkasten' : ' stations') + ' klaar om op te slaan.',
        alleenAdres && getalMetPunten(alleenAdres) + ' daarvan alleen op adres.',
        dubbel && getalMetPunten(dubbel) + ' dubbele nummers, die blijven allemaal zichtbaar.',
        zonderPlek && 'Overgeslagen zonder bruikbare locatie: ' + getalMetPunten(zonderPlek) + '.',
        zonderNummer && 'Overgeslagen zonder nummer: ' + getalMetPunten(zonderNummer) + '.',
      ].filter(Boolean).join(' ');

  element('import-voorbeeld').innerHTML = teBewarenRijen.slice(0, 3).map(([nummer, naam, adres, breedtegraad, lengtegraad]) => {
    const coordinaten = breedtegraad != null ? breedtegraad.toFixed(5) + ', ' + lengtegraad.toFixed(5) : '';
    return `<li><strong>${veilig(nummer)}</strong> ${veilig([naam, adres].filter(Boolean).join(', '))} ${coordinaten}</li>`;
  }).join('');
  element('import-opslaan').disabled = !teBewarenRijen.length;
}

// Zes decimalen is ongeveer 10 centimeter nauwkeurig.
function afgerondePlek(plek) {
  return plek ? plek.map(graden => Number(graden.toFixed(6))) : [null, null];
}

function sluitKolomkeuze() {
  element('kolomkeuze').hidden = true;
  ingelezenRijen = null;
}

element('kolommen').addEventListener('change', controleerImport);
element('import-soort').addEventListener('change', controleerImport);
element('import-annuleren').addEventListener('click', sluitKolomkeuze);

element('bestand').addEventListener('change', async () => {
  const bestand = element('bestand').files[0];
  if (!bestand) return;
  toonMelding('Bestand lezen…');
  try {
    toonKolomkeuze(await leesBestand(bestand));
  } catch {
    toonMelding('Dit bestand kon niet worden gelezen. Sla het op als CSV en probeer opnieuw.', true);
  }
  element('bestand').value = ''; // zo kan hetzelfde bestand nog een keer worden gekozen
});

element('plakveld-gebruiken').addEventListener('click', () => {
  toonKolomkeuze({ rijen: leesCsv(element('plakveld').value.trim()), zijnVerdeelkasten: false });
});

element('import-opslaan').addEventListener('click', async () => {
  const zijnVerdeelkasten = element('import-soort').value === 'verdeelkasten';
  const aantal = teBewarenRijen.length;
  element('import-opslaan').disabled = true;
  toonMelding('Opslaan…');

  try {
    await vervangLijst(teBewarenRijen, zijnVerdeelkasten);
    sluitKolomkeuze();
    element('plakveld').value = '';
    leegZoekveld();
    toonScherm('zoeken');
    toonMelding(getalMetPunten(aantal) + (zijnVerdeelkasten ? ' verdeelkasten' : ' stations') + ' opgeslagen.');
  } catch {
    toonMelding('Opslaan is niet gelukt. De vorige lijst staat er nog. Probeer het opnieuw.', true);
    element('import-opslaan').disabled = false;
  }
});

/* ---------- Eén punt toevoegen of aanpassen ---------- */

let puntInBewerking = null;

function vulPuntFormulier(punt) {
  puntInBewerking = punt;
  element('punt-titel').textContent = punt
    ? soortNaam(punt) + ' ' + (punt.nummer || 'zonder nummer') + ' aanpassen'
    : 'Station of verdeelkast toevoegen';

  // Van een bestaand punt liggen de soort en het nummer vast.
  element('punt-soort').value = punt?.isVerdeelkast ? 'verdeelkast' : 'station';
  element('punt-soort').disabled = Boolean(punt);
  element('punt-nummer').value = punt?.nummer || '';
  element('punt-nummer').readOnly = Boolean(punt);
  element('punt-naam').value = punt?.naam || '';

  let locatie = '';
  if (punt) locatie = heeftLocatie(punt) ? punt.breedtegraad + ', ' + punt.lengtegraad : punt.adres;
  element('punt-locatie').value = locatie;
  element('punt-verwijderen').hidden = !(punt && isEigenInvoer(punt));
}

function openAanpassen(punt) {
  toonScherm('instellingen');
  vulPuntFormulier(punt);
  element('punt-formulier').closest('section').scrollIntoView();
}

function bewaarPuntFormulier() {
  const isVerdeelkast = element('punt-soort').value === 'verdeelkast';
  const nummer = element('punt-nummer').value.trim();
  const locatie = element('punt-locatie').value.trim();
  const plek = leesCoordinaten(locatie);

  const lijktOpAdres = /[a-z]{3}/i.test(locatie);
  if (!plek && !lijktOpAdres) {
    toonMelding('Deze coördinaten liggen niet in Nederland of zijn onvolledig. Voorbeeld: 52.08940, 5.11007', true);
    element('melding').scrollIntoView();
    return;
  }

  // Wie een bestaand stationsnummer invult, past dat station aan. Het adres blijft dan staan.
  const bestaand = puntInBewerking
    || (isVerdeelkast ? null : punten.find(punt => !punt.isVerdeelkast && punt.nummer === nummer));
  const adres = plek ? bestaand?.adres || '' : locatie;
  const rij = [nummer, element('punt-naam').value.trim(), adres, ...afgerondePlek(plek)];
  if (isVerdeelkast) rij.push(1);
  if (isVerdeelkast) rij.push(bestaand ? bestaand.sleutel : maakSleutel(rij));

  bewaarEigenRij(rij);
  gekozenPunt = maakSleutel(rij);
  element('zoekveld').value = nummer || adres;
  toonScherm('zoeken');
  toonMelding((isVerdeelkast ? 'Verdeelkast ' : 'Station ') + (nummer || 'zonder nummer') + ' opgeslagen.');
}

element('punt-formulier').addEventListener('submit', verzenden => {
  verzenden.preventDefault();
  bewaarPuntFormulier();
});

element('punt-verwijderen').addEventListener('click', () => {
  verwijderEigenInvoer(puntInBewerking);
  toonScherm('zoeken');
  toonMelding('Eigen invoer verwijderd.');
});
