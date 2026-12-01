// Holt Spielplan und Ergebnisse der Bezirksklasse 30 Männer über die offizielle
// SAMS-REST-API des WVV und trägt sie in die Spieldaten in index.html ein.
//
// Aufruf: SAMS_API_KEY=... node scripts/update.mjs   (holt live von SAMS)
//         node scripts/update.mjs datei.json         (testet mit gespeicherter API-Antwort)
//
// Der Schlüssel kommt NUR aus der Umgebungsvariable SAMS_API_KEY
// (GitHub: Settings → Secrets and variables → Actions). Niemals in den Code schreiben.
import { readFile, writeFile } from 'node:fs/promises';

const API = 'https://wvv.sams-server.de/api/v2';
const LEAGUE = '879137bf-a7e1-45a8-ae6a-f812b1b43482'; // Bezirksklasse 30 Männer, Saison 2026/27
const LEAGUE_NAME = 'Bezirksklasse 30 Männer';           // Fallback-Suche, falls die UUID nicht passt
const PAGE = new URL('../index.html', import.meta.url);

const sleep = ms => new Promise(r => setTimeout(r, ms));
const berlin = ms => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { iso: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`, de: `${p.day}.${p.month}.${p.year}` };
};

// --- SAMS abfragen (max. 5 Anfragen/Sekunde, Tageslimit pro Schlüssel → sparsam) ---
async function sams(path) {
  const key = process.env.SAMS_API_KEY;
  if (!key) throw new Error('SAMS_API_KEY fehlt (GitHub-Secret anlegen).');
  await sleep(300);
  const r = await fetch(API + path, { headers: { 'X-Api-Key': key, accept: '*/*' } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`SAMS antwortet ${r.status} auf ${path.split('?')[0]}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}
async function all(path) {
  const out = [];
  for (let page = 0; page < 20; page++) {
    const res = await sams(`${path}${path.includes('?') ? '&' : '?'}size=100&page=${page}`);
    if (!res) return null;
    out.push(...(res.content || []));
    if (res.last !== false) break;
  }
  return out;
}
async function findLeague() {
  if (await sams(`/leagues/${LEAGUE}`)) return LEAGUE;
  console.warn(`Liga-UUID ${LEAGUE} unbekannt – suche nach „${LEAGUE_NAME}“ …`);
  const leagues = await all('/leagues') || [];
  const hit = leagues.find(l => l.name === LEAGUE_NAME);
  if (!hit) throw new Error(`Liga „${LEAGUE_NAME}“ nicht gefunden – neue Saison? UUID in scripts/update.mjs anpassen.`);
  console.warn(`Gefunden: ${hit.uuid} – bitte als LEAGUE eintragen.`);
  return hit.uuid;
}

const src = process.argv[2]
  ? JSON.parse(await readFile(process.argv[2], 'utf8'))
  : await all(`/league-matches?for-league=${await findLeague()}`);
const apiMatches = Array.isArray(src) ? src : src.content;
if (!apiMatches?.length) { console.log('Keine Spiele von SAMS erhalten. Nichts geändert.'); process.exit(0); }

// --- index.html einlesen ---
const html = await readFile(PAGE, 'utf8');
const re = /(<script id="data" type="application\/json">)([\s\S]*?)(<\/script>)/;
const m = html.match(re);
if (!m) throw new Error('Datenblock in index.html nicht gefunden');
const data = JSON.parse(m[2]);
const matches = data.herren.matches;

const pair = s => (s || '').split(':').map(Number);
const valid = a => a.length === 2 && a.every(Number.isFinite);
// SAMS liefert Datum (ggf. mit Uhrzeit) und Uhrzeit getrennt
function when(t) {
  if (!t.date) return null;
  const day = String(t.date).slice(0, 10);
  if (/^\d{2}:\d{2}/.test(t.time || '')) return `${day}T${t.time.slice(0, 5)}`;
  return String(t.date).length > 10 ? berlin(t.date).iso : null;
}

const changes = [];
for (const t of apiMatches) {
  const g = matches.find(x => x.no === t.matchNumber)
    || matches.find(x => x.home === t.team1Description && x.away === t.team2Description);
  if (!g) { console.warn(`Kein Spiel gefunden: #${t.matchNumber} ${t.team1Description} – ${t.team2Description}`); continue; }
  const label = `${g.home} – ${g.away}`;

  // Spielverlegung (nur solange noch kein Ergebnis da ist)
  const w = when(t);
  if (w && w !== g.date && !g.sets) { changes.push(`${label}: verlegt ${g.date} → ${w}`); g.date = w; }

  // Ergebnis
  const r = t.results;
  const sets = pair(r?.setPoints);
  if (!r?.winner || !valid(sets)) continue;
  const detail = (r.sets || []).slice().sort((a, b) => a.number - b.number).map(s => pair(s.ballPoints)).filter(valid);
  const balls = valid(pair(r.ballPoints)) ? pair(r.ballPoints)
    : detail.reduce((a, d) => [a[0] + d[0], a[1] + d[1]], [0, 0]);
  if (JSON.stringify([g.sets, g.balls, g.detail]) !== JSON.stringify([sets, balls, detail])) {
    Object.assign(g, { sets, balls, detail });
    changes.push(`${label} ${sets[0]}:${sets[1]}`);
  }
}

if (!changes.length) { console.log('Keine neuen Ergebnisse.'); process.exit(0); }

const json = JSON.stringify(data).replace(/</g, '\\u003c');
let out = html.replace(re, `$1${json}$3`);
out = out.replace(/const STAND = '[^']*';/, `const STAND = '${berlin(Date.now()).de}';`);
await writeFile(PAGE, out);
console.log('Aktualisiert:\n- ' + changes.join('\n- '));
