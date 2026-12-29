// Zoekt de volgorde van stops met de minste rijtijd.
// Dit bestand rekent alleen. Het scherm staat in route.js.

// Haalt de rijtijden tussen alle punten op bij OSRM. Lukt dat niet, dan schatten we ze.
// tijden[van][naar] is in seconden, afstanden[van][naar] in meters.
async function haalRijtijden(plekken) {
  const schatting = schatRijtijden(plekken);
  const coordinaten = plekken.map(plek => plek.lengtegraad.toFixed(5) + ',' + plek.breedtegraad.toFixed(5)).join(';');

  try {
    const antwoord = await haalJson(
      'https://router.project-osrm.org/table/v1/driving/' + coordinaten + '?annotations=duration,distance',
      12000,
    );
    if (antwoord.code !== 'Ok') throw new Error(antwoord.code);

    // Voor een punt zonder weg in de buurt geeft OSRM niets terug. Dan geldt de schatting.
    const vulAan = (tabel, reserve) => tabel.map((rij, van) => rij.map((waarde, naar) => waarde ?? reserve[van][naar]));
    return {
      isOverDeWeg: true,
      tijden: vulAan(antwoord.durations, schatting.tijden),
      afstanden: vulAan(antwoord.distances, schatting.afstanden),
    };
  } catch {
    return schatting;
  }
}

// Vuistregel: over de weg is het 35% verder dan hemelsbreed, met gemiddeld 13 m/s (47 km/u).
function schatRijtijden(plekken) {
  const afstanden = plekken.map(van => plekken.map(naar => hemelsbredeAfstand(van, naar) * 1000 * 1.35));
  const tijden = afstanden.map(rij => rij.map(meters => meters / 13));
  return { isOverDeWeg: false, tijden, afstanden };
}

// Geeft de tussenstops in de beste volgorde. Start, einde en stops zijn posities in de tabel
// met rijtijden. Is het einde null, dan mag de route overal eindigen.
//
// Alle volgordes proberen kan niet: bij 10 stops zijn dat er al miljoenen. Daarom maken we
// een redelijke route en verbeteren die stap voor stap. Daarna doen we hetzelfde vanaf willekeurige
// beginroutes, want soms loopt het verbeteren vast terwijl er elders een kortere route is.
function besteVolgorde(tijden, start, tussenstops, einde, maximaleRekentijd = 600) {
  if (tussenstops.length < 2) return [...tussenstops];

  const rijtijd = volgorde => {
    let totaal = 0;
    let vorige = start;
    for (const stop of volgorde) {
      totaal += tijden[vorige][stop];
      vorige = stop;
    }
    return einde === null ? totaal : totaal + tijden[vorige][einde];
  };

  let beste = verbeter(steedsDeDichtstbijzijnde(tijden, start, tussenstops), rijtijd);
  if (tussenstops.length < 4) return beste;

  const stopOm = performance.now() + maximaleRekentijd;
  const willekeurig = maakToevalsgetallen(7);
  for (let poging = 0; poging < 400 && performance.now() < stopOm; poging++) {
    const kandidaat = verbeter(schud(tussenstops, willekeurig), rijtijd);
    if (isKorter(rijtijd(kandidaat), rijtijd(beste))) beste = kandidaat;
  }
  return beste;
}

// Kleine afrondingsverschillen tellen niet als verbetering, anders blijft het zoeken doorgaan.
function isKorter(nieuw, oud) {
  return nieuw < oud - 0.000001;
}

// Eerste opzet: rij telkens naar de stop die het snelst te bereiken is.
function steedsDeDichtstbijzijnde(tijden, start, stops) {
  const nogTeGaan = new Set(stops);
  const volgorde = [];
  let huidige = start;

  while (nogTeGaan.size) {
    let dichtstbij = null;
    for (const stop of nogTeGaan) {
      if (dichtstbij === null || tijden[huidige][stop] < tijden[huidige][dichtstbij]) dichtstbij = stop;
    }
    volgorde.push(dichtstbij);
    nogTeGaan.delete(dichtstbij);
    huidige = dichtstbij;
  }
  return volgorde;
}

// Past de route aan zolang die korter wordt.
function verbeter(volgorde, rijtijd) {
  let beste = volgorde;
  let besteTijd = rijtijd(beste);
  let isVerbeterd = true;

  while (isVerbeterd) {
    isVerbeterd = false;
    for (const variant of [...omgekeerdeStukken(beste), ...verplaatsteStukken(beste)]) {
      const tijd = rijtijd(variant);
      if (isKorter(tijd, besteTijd)) {
        beste = variant;
        besteTijd = tijd;
        isVerbeterd = true;
      }
    }
  }
  return beste;
}

// Alle routes waarbij één stuk in omgekeerde richting wordt gereden. Haalt kruisingen eruit.
function omgekeerdeStukken(volgorde) {
  const varianten = [];
  for (let begin = 0; begin < volgorde.length - 1; begin++) {
    for (let eind = begin + 2; eind <= volgorde.length; eind++) {
      varianten.push([
        ...volgorde.slice(0, begin),
        ...volgorde.slice(begin, eind).reverse(),
        ...volgorde.slice(eind),
      ]);
    }
  }
  return varianten;
}

// Alle routes waarbij 1, 2 of 3 stops achter elkaar naar een andere plek schuiven.
function verplaatsteStukken(volgorde) {
  const varianten = [];
  for (let lengte = 1; lengte <= 3 && lengte < volgorde.length; lengte++) {
    for (let begin = 0; begin + lengte <= volgorde.length; begin++) {
      const stuk = volgorde.slice(begin, begin + lengte);
      const rest = [...volgorde.slice(0, begin), ...volgorde.slice(begin + lengte)];
      for (let plek = 0; plek <= rest.length; plek++) {
        varianten.push([...rest.slice(0, plek), ...stuk, ...rest.slice(plek)]);
        varianten.push([...rest.slice(0, plek), ...[...stuk].reverse(), ...rest.slice(plek)]);
      }
    }
  }
  return varianten;
}

// Zet de stops in een willekeurige volgorde.
function schud(stops, willekeurig) {
  const geschud = [...stops];
  for (let laatste = geschud.length - 1; laatste > 0; laatste--) {
    const ander = willekeurig(laatste + 1);
    [geschud[laatste], geschud[ander]] = [geschud[ander], geschud[laatste]];
  }
  return geschud;
}

// Toevalsgetallen met een vast begin. Zo geeft dezelfde keuze altijd dezelfde route.
function maakToevalsgetallen(begin) {
  let getal = begin;
  return maximum => {
    getal = getal * 48271 % 2147483647;
    return getal % maximum;
  };
}
