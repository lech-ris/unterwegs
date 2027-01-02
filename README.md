# Unterwegs

Reisebegleiter fürs Handy: Wo bin ich, in welche Richtung, was kostet es. Erste Stadt: Bangkok.

Statische Web-App ohne Server, ohne Anmeldung, ohne Build. Läuft nach dem ersten Öffnen offline. Der Standort bleibt auf dem Handy.

| Datei | Zweck |
| --- | --- |
| `index.html`, `app.css`, `app.js` | Oberfläche |
| `route.js` | Routen, Preise, Entfernungen. Kennt keine Stadt |
| `staedte/bangkok.json` | Alle Daten zu Bangkok samt Quellen |
| `staedte/bangkok-karte.json` | Hauptstraßen, Wasserflächen, Kanäle und Verlauf der Kanalboote für die Karte |
| `marken.js` | Eigene Orte: Speicher, Sicherungsdatei, Import aus Google Takeout |
| `hilfe.js`, `sprache.js` | Hilfe: Notruf, Regeln, Zeigebilder, Sätze, Zahlen, Anleitung. Kennt kein Land |
| `notizen.js` | Eigene Notizen und Erfahrungen, nur auf dem Gerät (localStorage `unterwegs:notizen`), Teil der Sicherungsdatei |
| `laender/thailand.json` | Alle Landesinhalte samt Quellen und Stand |
| `bilder.json` | Zeigebilder (Noto Emoji) |
| `belege.js` | Fotos zu Ausgaben (IndexedDB), nur auf dem Handy |
| `kassensicherung.js` | Kasse in der Sicherungsdatei: prüfen und zusammenführen |
| `kasse.js` | Ausgaben aus der Reisekasse für die Karte, nur lesend |
| `kassenbuch.js` | Gruppenkasse: Oberfläche, Speicher auf dem Handy, Abgleich |
| `gruppe.js` | Anteile, Salden, Ausgleichszahlungen, Gruppencode. Ohne Oberfläche und Netz |
| `wolke.js`, `firebase-config.js` | Firebase über REST, Zugang zum Projekt |
| `firestore.rules` | Zugriffsregeln, von Hand in der Firebase-Konsole veröffentlichen |
| `sw.js` | Offline-Speicher und Update |
| `version.json` | Prüfsummen und Stand, von `version.mjs` erzeugt. **Vor jedem Commit `npm test` ausführen und die Datei mit einchecken, sonst kommt das Update auf keinem Handy an.** |

## Entwickeln

```sh
python3 -m http.server 8000   # http://localhost:8000
npm test
```

Standort und Offline-Speicher brauchen auf dem Handy eine HTTPS-Adresse.

## Eigene Orte

Orte, Notizen und Fotos liegen nur auf dem Gerät (IndexedDB `unterwegs-orte`). Es gibt keinen Server und keinen Abgleich. Sicherungen und Google-Exporte enthalten private Daten und gehören nicht in dieses Repo.

Fotos werden auf 1600 px verkleinert, Aufnahmedaten samt GPS fallen dabei weg. Der Import liest das ZIP von Google Takeout, GeoJSON (markierte Orte) und CSV (eigene Listen, meist ohne Koordinaten).

## Ausgaben auf der Karte

Die Karte liest `reisekasse:items` aus dem localStorage der Reisekasse. Das geht nur unter derselben Adresse und im selben Browser. Geschrieben wird dort nichts: Korrigierte Orte liegen getrennt unter `unterwegs:geldorte`. Ohne Ausgaben ist die Ebene unsichtbar. Echte Ausgaben gehören nicht in dieses Repo.

## Gruppenkasse

Sichtbar, sobald in `firebase-config.js` ein Projekt steht. Anmeldung anonym, Datenbank Firestore. Der Gruppencode (60 Bit) ist die Dokument-ID: Wer ihn kennt, kann beitreten, auflisten kann niemand. Wer beitritt, kann sich als vorhandene Person ausgeben, das ist für neue Handys gewollt.

- Einträge liegen zuerst auf dem Handy (`unterwegs:gruppe:<Code>`) und gelten erst nach Bestätigung des Servers als gesendet. Private Einträge werden nie gesendet.
- Beträge sind ganze Hundertstel, der Kurs steht im Eintrag. Salden werden nie gespeichert, sondern überall aus den Einträgen gerechnet.
- Anteile liegen als unveränderliche Dokumente in `anteile`: Teile in Hundertstel Prozent oder `{ fix: Cent }` (fester Gesamtbetrag, den Rest tragen die anderen), `ab` leer (gilt für alles) oder ein Tag. Es gilt die jüngste passende Festlegung, ohne Festlegung wird gleichmäßig geteilt.
- Kartenzahlung: `karte` und `abbuchung` (Cent) liegen nur auf dem Handy und werden nie gesendet, die Regeln lassen sie nicht zu. Die Abbuchung wird als Kurs (Betrag durch Abbuchung) übertragen, damit alle Handys denselben Eurobetrag rechnen.
- Geldwechsel ist ein privater Eintrag vom Typ `wechsel`. Er zählt nie als Ausgabe und setzt nur den Kurs für neue Ausgaben.
- Jeder ändert nur eigene Einträge. Gelöschtes wird markiert. Der Gründer kann die ganze Gruppe löschen.
- `kasse/` ist ein zweites Symbol für den Startbildschirm, das über `?kasse` direkt zum Betrag springt. Gleiche Adresse, gleicher Browser, gleiche Daten. Auf dem iPhone hätte es eigene Daten, dort wird es nicht angeboten.
- Abgleich alle 20 Sekunden, solange die Kasse offen ist, geladen wird nur Neues.

Regeln testen (Java 21, `firebase-tools` 15): `npx firebase-tools@15 emulators:start --project demo-kasse`, dann `EMULATOR=1 npm test`. `ECHT=1 npm test` prüft das echte Projekt, etwa nach geänderten Regeln.

## Neue Stadt

1. `staedte/<id>.json` nach dem Muster von Bangkok anlegen.
2. In `staedte/liste.json` und in `FILES` in `sw.js` eintragen. Ab zwei Städten erscheint die Auswahl unter „Hilfe“, „Einstellungen“.

Tarifarten: `fest`, `stationen`, `zonen` (Kern, Verlängerung, Deckel), `abschnitte`, `paar`, `spanne`, `offen`. `ca: true` heißt: nicht beim Betreiber belegt. Unbekannte Preise bleiben `offen` und erscheinen als „Preis vor Ort“.

## Neues Land

1. `laender/<id>.json` nach dem Muster von Thailand anlegen und in der Stadtdatei als `landDatei` eintragen. Fehlende Bilder in `bilder.json` ergänzen.
2. Datei in `FILES` in `sw.js` eintragen.
3. `sprache.js` bildet Zahlwörter nach thailändischer Regel. Andere Sprachen brauchen dort eine eigene Regel.

Nummern und Regeln nur aus amtlichen oder sonst seriösen Quellen, jede mit Quelle und Stand (`npm test` prüft, dass eine Quelle da ist). Satzarten: `aussage`, `frage`, `kurz` (ohne Höflichkeitswort). `{ich}` wird je Sprecher ersetzt.

Die thailändischen Texte hat noch kein Muttersprachler geprüft. Danach `sprache.geprueft` auf `true` setzen. Vorlesen nutzt die Stimme des Handys, es gibt keine Audiodateien.

## Grenzen

- Fahr-, Geh- und Wartezeiten sind Schätzungen. Entfernungen sind Luftlinie.
- Prüfstand und Quellen der Bootsfahrpläne (28.12.2026) stehen in der Datendatei und in der App unter „Fahrpläne“.
- Gelbe Linie nur mit vier Stationen, die Pinke und die Hellrote Linie fehlen.

## Offline-Speicher

Die App-Dateien liegen in IndexedDB, nicht im Cache-Speicher. Der Service Worker des Fahrtenbuchs löscht auf derselben Adresse alle fremden Caches.

## Lizenz der Lagedaten

Koordinaten in `staedte/bangkok.json`: © OpenStreetMap-Mitwirkende, aufbereitet von der Travel Behavior Research Group, Chulalongkorn University ([TravBhv](https://github.com/pongsun-b/TravBhv)), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Die daraus abgeleiteten Punktdaten stehen unter derselben Lizenz.

Straßen, Wasserflächen und Flussverlauf in `staedte/bangkok-karte.json` und `staedte/bangkok.json`: © OpenStreetMap-Mitwirkende, über [Overture Maps](https://docs.overturemaps.org/attribution/) (Ausgabe 2026-12-16.0), ebenfalls ODbL 1.0. Koordinaten der Ziele: überwiegend OpenStreetMap, einzelne von Hand gesetzt.

## Lizenz der Zeigebilder

`bilder.json`: Noto Emoji, © Google Inc., Apache-Lizenz 2.0, Text in `lizenzen/noto-emoji.txt`. Kommerzielle Nutzung ist erlaubt, der Lizenztext muss dabeibleiben.

Anleger und Halte der Expressboote je Flagge: [Transit Bangkok, Chao Phraya](https://transit.source.in.th/boat/chao-phraya/) (Sekundärquelle, Stand 24.12.2026). Wer laut GPS auf dem Fluss ist (`aufWasser` in `route.js`), startet an Bord: vorgeschlagen werden Anleger zum Aussteigen, an denen gerade Boote halten.

Stationsnummern der Bahnen (30.12.2026 verglichen, alle gleich): MRT Blau und Lila mit der [Betreiberseite BEM](https://metro.bemplc.co.th/Fare-Calculation?lang=en), BTS, Gold, Gelb, Rot und Airport Rail Link mit der Wikipedia-Liste „List of rapid transit stations in Bangkok“ (Sekundärquelle).

Thailändische Stationsnamen: dieselbe [Wikipedia-Liste](https://en.wikipedia.org/wiki/List_of_rapid_transit_stations_in_Bangkok), 124 von 133 Halten zusätzlich mit OpenStreetMap verglichen. Wo ein Ticket durchgilt (MRT Blau und Lila gemeinsam, Gelb und Gold getrennt): [thaiest.com, Blaue Linie](https://thaiest.com/thailand/bangkok/mrt-blue-line) und [Gold Line](https://thaiest.com/thailand/bangkok/gold-line-train), Reiseseite, nicht vom Betreiber bestätigt.

Umsteigen: `umstieg.js` baut die Hinweise zwischen zwei Fahrten. Ausgänge, Gleise und Ebenen stehen mit Quelle in der Stadtdatei unter `umstieg`. Nichts eintragen, was nicht belegt ist, dann sagt die App „den Schildern folgen“. Nichts davon ist vor Ort geprüft.

Stationen: `umstieg.bahnhoefe` (über oder unter der Straße, Etage von Kasse und Bahnsteig, Bahnsteigart), `umstieg.gleisreihen` (Gleis je Richtung, `hin` ist Richtung 1 der Linie) und `umstieg.zahlen`. Gleisnummern stammen aus OpenStreetMap-Bahnsteigen (`railway=platform`, `ref`, über Overture 2026-12-16.0, ODbL). Die Richtung ist aus der Lage abgeleitet: Gleis 1 (Silom 3) liegt an allen 55 eingetragenen Halten links in Fahrtrichtung `hin`, wie an den belegten Halten Bang Wa und Siam. `muster: true` heißt: nur aus dem Muster der Blauen Linie abgeleitet (Gleis 1 Richtung Lak Song, vor Ort bestätigt in Sam Yan am 02.01.2027), die App schreibt dann „wohl Gleis“. Nicht eingetragen, weil die Lage widerspricht oder unklar ist: Chatuchak Park, Sala Daeng.
