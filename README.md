# TVB Volleyball – Herren

Inoffizielle Übersicht der Herren 1 des TV Barntrup (Bezirksklasse 30 Männer).

- `index.html` – die App (Spieltag, Spielplan, Tabelle, Kader, Verein)
- `scripts/update.mjs` – holt Ergebnisse und Verlegungen über die offizielle SAMS-API des WVV und trägt sie ein
- `.github/workflows/update.yml` – läuft automatisch stündlich (unter „Actions“ auch manuell startbar)

Der SAMS-Schlüssel liegt als Repository-Secret `SAMS_API_KEY` (Settings → Secrets and variables → Actions) und steht nirgends im Code.

Neue Saison: Liga-ID in `scripts/update.mjs` und Ticker-Link in `index.html` anpassen.
