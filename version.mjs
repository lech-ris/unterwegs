// Schreibt version.json: Prüfsumme je Datei aus FILES in sw.js und den Zeitpunkt der letzten Änderung.
// Daran erkennt die App ein Update und lädt nur die geänderten Dateien. Läuft bei jedem "npm test" mit.
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
const u = f => new URL(f, import.meta.url);
const liste = JSON.parse(readFileSync(u('sw.js'), 'utf8').match(/const FILES = (\[.*?\]);/s)[1].replaceAll("'", '"'));
const dateien = Object.fromEntries(liste.map(f => [f, createHash('sha256').update(readFileSync(f.endsWith('/') ? u(f + 'index.html') : u(f))).digest('hex').slice(0, 16)]));
const alt = existsSync(u('version.json')) ? JSON.parse(readFileSync(u('version.json'))) : {};
if (JSON.stringify(alt.dateien) !== JSON.stringify(dateien)) {
  writeFileSync(u('version.json'), JSON.stringify({ am: new Date().toISOString().slice(0, 16) + 'Z', dateien }, null, 1) + '\n');
  console.log('version.json erneuert, bitte mit einchecken');
}
