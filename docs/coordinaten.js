// Herkent coördinaten in GPS-notatie en in het Nederlandse RD-stelsel (Rijksdriehoek),
// en rekent alles om naar GPS: [breedtegraad, lengtegraad].

// Reeksen voor de omrekening van RD naar GPS, met Amersfoort als middelpunt.
// Elke regel is [macht van x, macht van y, factor].
const RD_BREEDTEGRAAD = [
  [0, 1, 3235.65389],
  [2, 0, -32.58297],
  [0, 2, -0.2475],
  [2, 1, -0.84978],
  [0, 3, -0.0655],
  [2, 2, -0.01709],
  [1, 0, -0.00738],
  [4, 0, 0.0053],
  [2, 3, -0.00039],
  [4, 1, 0.00033],
  [1, 1, -0.00012],
];
const RD_LENGTEGRAAD = [
  [1, 0, 5260.52916],
  [1, 1, 105.94684],
  [1, 2, 2.45656],
  [3, 0, -0.81885],
  [1, 3, 0.05594],
  [3, 1, -0.05607],
  [0, 1, 0.01199],
  [3, 2, -0.00256],
  [1, 4, 0.00128],
  [0, 2, 0.00022],
  [2, 0, -0.00022],
  [5, 0, 0.00026],
];

function rdNaarGps(rdX, rdY) {
  const x = (rdX - 155000) / 100000;
  const y = (rdY - 463000) / 100000;
  const telOp = reeks => reeks.reduce((som, [machtX, machtY, factor]) => som + factor * x ** machtX * y ** machtY, 0);

  return [
    52.1551744 + telOp(RD_BREEDTEGRAAD) / 3600,
    5.38720621 + telOp(RD_LENGTEGRAAD) / 3600,
  ];
}

// Leest een getal in Nederlandse of Engelse notatie: "1.234,5" en "1,234.5" zijn allebei 1234.5.
function leesGetal(waarde) {
  if (typeof waarde === 'number') return waarde;

  let tekst = String(waarde ?? '').trim().replace(/[\s']/g, '');
  if (!tekst) return NaN;

  const laatsteKomma = tekst.lastIndexOf(',');
  const laatstePunt = tekst.lastIndexOf('.');

  if (laatsteKomma >= 0 && laatstePunt >= 0) {
    // Het teken dat het laatst voorkomt, is het decimaalteken.
    tekst = laatsteKomma > laatstePunt
      ? tekst.replace(/\./g, '').replace(',', '.')
      : tekst.replace(/,/g, '');
  } else if (laatsteKomma >= 0) {
    const meerdereKommas = tekst.split(',').length > 2;
    tekst = meerdereKommas ? tekst.replace(/,/g, '') : tekst.replace(',', '.');
  } else if (tekst.split('.').length > 2) {
    tekst = tekst.replace(/\./g, '');
  }

  return /^-?\d+(\.\d+)?$/.test(tekst) ? Number(tekst) : NaN;
}

function isGpsInNederland(breedtegraad, lengtegraad) {
  return breedtegraad > 50 && breedtegraad < 54.5 && lengtegraad > 3 && lengtegraad < 7.6;
}

function isRdInNederland(x, y) {
  return x >= 0 && x < 300000 && y >= 300000 && y <= 640000;
}

// Zoekt uit wat twee getallen voorstellen. De volgorde maakt niet uit.
function herkenPaar(a, b) {
  if (isGpsInNederland(a, b)) return [a, b];
  if (isGpsInNederland(b, a)) return [b, a];
  if (isRdInNederland(a, b)) return rdNaarGps(a, b);
  if (isRdInNederland(b, a)) return rdNaarGps(b, a);
  return null;
}

// Leest coördinaten uit twee losse waarden, of uit één tekst zoals "52.08940, 5.11007".
// Geeft null als het geen plek in Nederland is.
function leesCoordinaten(eerste, tweede) {
  const staatInEenVeld = tweede === undefined || tweede === null || tweede === '';
  if (staatInEenVeld) return leesCoordinatenUitTekst(String(eerste ?? ''));

  // Bij RD-coördinaten staan er soms punten of spaties tussen de duizendtallen.
  const zonderTekens = waarde => leesGetal(String(waarde).replace(/[.,\s]/g, ''));
  return herkenPaar(leesGetal(eerste), leesGetal(tweede))
    || herkenPaar(zonderTekens(eerste), zonderTekens(tweede));
}

function leesCoordinatenUitTekst(tekst) {
  // Woorden als POINT, SRID en lat mogen erin staan. Blijven er andere letters over, dan is het een adres.
  const zonderVakwoorden = tekst.replace(/point|srid|epsg|lat|lon|lng|rd|[xyzne]/gi, '');
  if (/[a-z]/i.test(zonderVakwoorden)) return null;

  const cijfers = tekst.replace(/srid=\d+;?/i, '');
  const kommaIsDecimaalteken = /\d,\d/.test(cijfers) && /[;\s]/.test(cijfers.trim()) && !/\d\.\d/.test(cijfers);
  const getallen = cijfers.match(kommaIsDecimaalteken ? /\d+(?:,\d+)?/g : /\d+(?:\.\d+)?/g);

  if (!getallen || getallen.length < 2 || getallen.length > 3) return null;
  return herkenPaar(leesGetal(getallen[0]), leesGetal(getallen[1]));
}
