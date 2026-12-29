// Kleine hulpfuncties die op alle schermen worden gebruikt.

function element(id) {
  return document.getElementById(id);
}

// Maakt tekst veilig om in HTML te plaatsen.
function veilig(tekst) {
  return String(tekst ?? '').replace(/[&<>"']/g, teken => '&#' + teken.charCodeAt(0) + ';');
}

// Houdt alleen letters en cijfers over: "Oss-Zuid 067.512" wordt "osszuid067512".
// Zo maakt het bij het zoeken niet uit of iemand punten, spaties of accenten typt.
function normaliseer(tekst) {
  let kleineLetters = String(tekst ?? '').toLowerCase();
  const heeftAccenten = /[^\x00-\x7f]/.test(kleineLetters);
  if (heeftAccenten) kleineLetters = kleineLetters.normalize('NFD');
  return kleineLetters.replace(/[^a-z0-9]+/g, '');
}

function getalMetPunten(getal) {
  return getal.toLocaleString('nl-NL');
}

// Toont een melding boven in het scherm. Zonder tekst verdwijnt de melding.
function toonMelding(tekst, isFout = false) {
  const melding = element('melding');
  melding.textContent = tekst || '';
  melding.hidden = !tekst;
  melding.className = isFout ? 'fout' : '';
}

/* ---------- Bewaren op de telefoon ---------- */

// In sommige privévensters mag een site niets bewaren. De app werkt dan gewoon door,
// maar onthoudt niets. Daarom vangen deze functies fouten af.

function leesInstelling(naam, standaard) {
  try {
    return localStorage.getItem(naam) || standaard;
  } catch {
    return standaard;
  }
}

function bewaarInstelling(naam, waarde) {
  try {
    localStorage.setItem(naam, waarde);
  } catch {}
}

function wisInstelling(naam) {
  try {
    localStorage.removeItem(naam);
  } catch {}
}

function leesGegevens(naam, standaard) {
  try {
    return JSON.parse(localStorage.getItem(naam)) || standaard;
  } catch {
    return standaard;
  }
}

function bewaarGegevens(naam, waarde) {
  bewaarInstelling(naam, JSON.stringify(waarde));
}

/* ---------- Ophalen van internet ---------- */

async function haalJson(adres, maximaleWachttijd) {
  const afbreken = new AbortController();
  const wekker = setTimeout(() => afbreken.abort(), maximaleWachttijd);
  try {
    const antwoord = await fetch(adres, { signal: afbreken.signal });
    if (!antwoord.ok) throw new Error('Status ' + antwoord.status);
    return await antwoord.json();
  } finally {
    clearTimeout(wekker);
  }
}
