// Holt die Ergebnisse der Bezirksklasse 30 Männer aus dem WVV-Live-Ticker (SAMS)
// und trägt sie in die Spieldaten in index.html ein.
// Aufruf: node scripts/update.mjs            (holt live vom Ticker)
//         node scripts/update.mjs datei.json (testet mit einer gespeicherten Ticker-Antwort)
import { readFile, writeFile } from 'node:fs/promises';

const LEAGUE = '879137bf-a7e1-45a8-ae6a-f812b1b43482'; // Bezirksklasse 30 Männer, Saison 2026/27
const TICKER = 'https://backend.sams-ticker.de/live/indoor/tickers/wvv';
const PAGE = new URL('../index.html', import.meta.url);

const berlin = ms => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { iso: `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`, de: `${p.day}.${p.month}.${p.year}` };
};

const src = process.argv[2]
  ? JSON.parse(await readFile(process.argv[2], 'utf8'))
  : await fetch(TICKER, { headers: { 'user-agent': 'tvb-volleyball-app (github.com/Tox-maker/tvb-volleyball)' } })
      .then(r => { if (!r.ok) throw new Error(`Ticker antwortet ${r.status}`); return r.json(); });

if (!src.matchSeries?.[LEAGUE]) {
  console.log('Liga nicht (mehr) im Ticker – neue Saison? Nichts geändert.');
  process.exit(0);
}

const html = await readFile(PAGE, 'utf8');
const re = /(<script id="data" type="application\/json">)([\s\S]*?)(<\/script>)/;
const m = html.match(re);
if (!m) throw new Error('Datenblock in index.html nicht gefunden');
const data = JSON.parse(m[2]);
const matches = data.herren.matches;

const changes = [];
for (const day of src.matchDays) {
  for (const t of day.matches.filter(x => x.matchSeries === LEAGUE)) {
    const cands = matches.filter(x => x.home === t.teamDescription1 && x.away === t.teamDescription2);
    if (!cands.length) { console.warn(`Kein Spiel gefunden: ${t.teamDescription1} – ${t.teamDescription2}`); continue; }
    const g = cands.sort((a, b) => Math.abs(new Date(a.date) - t.date) - Math.abs(new Date(b.date) - t.date))[0];
    const label = `${g.home} – ${g.away}`;

    // Spielverlegung
    const when = berlin(t.date).iso;
    if (when !== g.date && !g.sets) { changes.push(`${label}: verlegt ${g.date} → ${when}`); g.date = when; }

    // Ergebnis (nur abgeschlossene Spiele)
    const s = src.matchStates?.[t.id];
    if (!s?.finished) continue;
    const detail = s.matchSets.filter(x => !x.isGoldenSet).map(x => [x.setScore.team1, x.setScore.team2]);
    const sets = [s.setPoints.team1, s.setPoints.team2];
    const balls = detail.reduce((a, d) => [a[0] + d[0], a[1] + d[1]], [0, 0]);
    if (JSON.stringify([g.sets, g.balls, g.detail]) !== JSON.stringify([sets, balls, detail])) {
      Object.assign(g, { sets, balls, detail });
      changes.push(`${label} ${sets[0]}:${sets[1]}`);
    }
  }
}

if (!changes.length) { console.log('Keine neuen Ergebnisse.'); process.exit(0); }

const json = JSON.stringify(data).replace(/</g, '\\u003c');
let out = html.replace(re, `$1${json}$3`);
out = out.replace(/const STAND = '[^']*';/, `const STAND = '${berlin(Date.now()).de}';`);
await writeFile(PAGE, out);
console.log('Aktualisiert:\n- ' + changes.join('\n- '));
