# Unterwegs

Reisebegleiter fürs Handy: Wo bin ich, in welche Richtung, was kostet es. Erste Stadt: Bangkok.

Statische Web-App ohne Server, ohne Anmeldung, ohne Build. Läuft nach dem ersten Öffnen offline. Der Standort bleibt auf dem Handy.

| Datei | Zweck |
| --- | --- |
| `index.html`, `app.css`, `app.js` | Oberfläche |
| `route.js` | Routen, Preise, Entfernungen. Kennt keine Stadt |
| `staedte/bangkok.json` | Alle Daten zu Bangkok samt Quellen |
| `sw.js` | Offline-Speicher |

## Entwickeln

```sh
python3 -m http.server 8000   # http://localhost:8000
npm test
```

Standort und Offline-Speicher brauchen auf dem Handy eine HTTPS-Adresse.

## Neue Stadt

1. `staedte/<id>.json` nach dem Muster von Bangkok anlegen.
2. In `staedte/liste.json` und in `FILES` in `sw.js` eintragen. Ab zwei Städten erscheint die Auswahl unter „Mehr“.

Tarifarten: `fest`, `stationen`, `zonen` (Kern, Verlängerung, Deckel), `abschnitte`, `paar`, `spanne`, `offen`. `ca: true` heißt: nicht beim Betreiber belegt. Unbekannte Preise bleiben `offen` und erscheinen als „Preis vor Ort“.

## Grenzen

- Fahr-, Geh- und Wartezeiten sind Schätzungen. Entfernungen sind Luftlinie.
- Prüfstand und Quellen der Bootsfahrpläne (28.12.2026) stehen in der Datendatei und in der App unter „Fahrpläne“.
- Gelbe Linie nur mit vier Stationen, Pink und Rote Linien fehlen.
- Der Flussverlauf ist aus den Anlegern angenähert.

## Offline-Speicher

Die App-Dateien liegen in IndexedDB, nicht im Cache-Speicher. Der Service Worker des Fahrtenbuchs löscht auf derselben Adresse alle fremden Caches.

## Lizenz der Lagedaten

Koordinaten in `staedte/bangkok.json`: © OpenStreetMap-Mitwirkende, aufbereitet von der Travel Behavior Research Group, Chulalongkorn University ([TravBhv](https://github.com/pongsun-b/TravBhv)), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Die daraus abgeleiteten Punktdaten stehen unter derselben Lizenz.
