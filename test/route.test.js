import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { netz, ort, routen, uhr, ueberFluss, hatOrt } from '../route.js';

const st = JSON.parse(fs.readFileSync(new URL('../staedte/bangkok.json', import.meta.url)));
const n = netz(st), tags = { tag: 'weekday', min: 660 };
const r = (a, b, w = tags) => routen(n, ort(st, a), ort(st, b), w);

test('Datendatei ist in sich stimmig', () => {
  for (const l of Object.values(st.linien)) { assert.ok(st.tarife[l.tarif], l.name); for (const h of l.halte || []) assert.ok(st.halte[h[0]], h[0]); for (const q of l.quellen || []) assert.ok(st.quellen[q]); }
  for (const f of st.fahrten) { assert.ok(st.linien[f.linie]); assert.equal(f.min.length, f.halte.length - 1); f.halte.forEach(h => assert.ok(st.halte[h], h)); }
  for (const z of st.ziele) z.zugang.forEach(([h]) => assert.ok(st.halte[h], h));
  for (const [a, b] of st.wege) assert.ok(st.halte[a] && st.halte[b], a + b);
  for (const k of st.schnellziele) assert.ok(ort(st, k), k);
});
test('BTS: Kern, Verlängerung und Deckel', () => {
  assert.equal(r('r_siam', 'r_saladaeng')[0].preis.von, 25);
  assert.equal(r('r_siam', 'r_khukhot')[0].preis.von, 65);
  assert.equal(r('r_onnut', 'r_bearing')[0].preis.von, 27);
});
test('Umsteigen innerhalb der BTS kostet eine Fahrt', () => {
  const x = r('r_asok_bts', 'r_saladaeng').find(x => x.linien.join() === 'bts_sukhumvit,bts_silom');
  assert.equal(x.preis.von, 40); // 6 Stationen
});
test('MRT Blau: Si Lom bis Wat Pho', () => {
  const x = r('r_silom_mrt', 'ziel:watpho')[0], s = x.schritte[0];
  assert.deepEqual([s.richtung, s.stationen, s.nach.name, x.preis.von], ['Lak Song', 5, 'Sanam Chai', 27]);
});
test('Unbekannter Preis wird nicht erfunden', () => {
  const x = r('b_thatien', 'b_watarun').find(x => x.linien[0] === 'cross');
  assert.equal(x.preis.offen, true);
});
test('Orange Flagge fährt am Wochenende nicht', () => {
  for (const x of r('b_nonthaburi', 'b_sathorn', { tag: 'sat', min: 420 })) assert.ok(!x.linien.includes('orange'));
});
test('Nachts kommt ein Hinweis statt einer falschen Zusage', () => assert.ok(r('r_siam', 'ziel:chinatown', { tag: 'weekday', min: 150 }).every(x => x.egal)));
test('Kein Fußweg quer über den Fluss', () => {
  const p = { lat: 13.7437, lon: 100.4885 }; // Wat Arun, Westufer
  assert.ok(ueberFluss(st.fluss, p, st.halte.b_thatien));
  assert.ok(!ueberFluss(st.fluss, p, st.halte.b_watarun));
  const ost = ['r_sanamchai', 'r_saphantaksin', 'r_hualam_mrt', 'r_siam', 'r_bangpho_mrt'], west = ['r_itsaraphap', 'r_krungthon', 'r_charoennakhon', 'r_bangkhunnon', 'r_bango', 'r_bangyikhan'];
  for (const o of ost) for (const w of west) assert.ok(ueberFluss(st.fluss, st.halte[o], st.halte[w]), o + ' ' + w);
});
test('Alle Ziele sind von Siam und vom Standort erreichbar', () => {
  for (const z of st.ziele) for (const a of ['r_siam', { lat: 13.7285, lon: 100.5365 }]) assert.ok(r(a, 'ziel:' + z.id).length, z.id);
});
test('Neujahr zählt als Feiertag in Bangkok-Zeit', () => assert.deepEqual(uhr(st, new Date('2026-12-31T18:30:00Z')), { min: 90, tag: 'holiday' }));
test('Alle Dateien der App stehen im Offline-Speicher', () => {
  const sw = fs.readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const s of JSON.parse(fs.readFileSync(new URL('../staedte/liste.json', import.meta.url)))) { assert.ok(sw.includes(s.datei)); if (st.karte) assert.ok(sw.includes(st.karte)); }
});
test('Beide Flughäfen sind erreichbar und liegen richtig', () => {
  assert.ok(r('r_siam', 'ziel:dmk')[0].linien.includes('rot_bahn'));
  assert.ok(r('r_siam', 'ziel:airport')[0].linien.includes('arl'));
  for (const z of st.ziele) assert.ok(hatOrt(z), z.id);
});
