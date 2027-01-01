import test from 'node:test';
import assert from 'node:assert/strict';
import { packe, pruefe, fuehreZusammen, sendeFehlendes } from '../kassensicherung.js';
import { sicherung, liesDatei } from '../marken.js';
const e = (id, o = {}) => ({ id, typ: 'ausgabe', betrag: 1000, waehrung: 'THB', kurs: 38, kat: 'Essen', notiz: '', zahler: 'persona', fuer: ['persona', 'personb'], tag: '2026-01-01', zeit: '10:00', lat: null, lon: null, ortTeilen: false, privat: false, autor: 'persona', weg: false, offen: 0, ...o });
const g = (l, o = {}) => ({ id: 'ABCDEFGHJKLM', name: 'T', gruender: true, uid: 'u1', ich: 'persona', personen: { persona: { name: 'A' }, personb: { name: 'B' } }, eintraege: Object.fromEntries(l.map(x => [x.id, x])), ...o });
const rund = x => pruefe(JSON.parse(JSON.stringify(packe([x], {})))).gruppen[0];

test('Leeres Handy: alles kommt zurück, gesendet wird erst nach dem Abgleich', () => {
  const r = fuehreZusammen(rund(g([e('eintrag1', { offen: 5 }), e('eintrag2', { privat: true, fotos: ['f1'], lat: 13.7, lon: 100.5 }), e('eintrag3', { autor: 'personb' })])), null, 'u2');
  assert.equal(r.dazu, 3); assert.equal(r.g.gruender, false); assert.equal(r.g.uid, undefined); assert.ok(Object.values(r.g.eintraege).every(x => !x.offen));
  assert.deepEqual(Object.values(r.g.eintraege).filter(x => x.nachsenden).map(x => x.id), ['eintrag1']); assert.deepEqual(r.g.eintraege.eintrag2.fotos, ['f1']);
  r.g.eintraege.eintrag1 = e('eintrag1', { betrag: 9 }); sendeFehlendes(r.g); assert.equal(r.g.eintraege.eintrag1.offen, 0); // Server kannte ihn schon
});
test('Vorhandenes gewinnt, Fehlendes wird ergänzt, Gelöschtes bleibt weg, zweimal ändert nichts', () => {
  const alt = rund(g([e('eintrag1', { betrag: 1, fotos: ['f1'], lat: 1, lon: 2 }), e('eintrag2'), e('eintrag3', { privat: true }), e('eintrag4')]));
  const da = g([e('eintrag1', { betrag: 2000, offen: 7 }), e('eintrag2', { weg: true })], { geloescht: ['eintrag3'] }), r = fuehreZusammen(alt, da);
  assert.equal(r.g.eintraege.eintrag1.betrag, 2000); assert.equal(r.g.eintraege.eintrag1.offen, 7); assert.deepEqual(r.g.eintraege.eintrag1.fotos, ['f1']); assert.equal(r.g.eintraege.eintrag2.weg, true);
  assert.equal(r.g.eintraege.eintrag3, undefined); assert.equal(r.dazu, 1); assert.equal(r.ergaenzt, 1); assert.equal(da.eintraege.eintrag1.fotos, undefined);
  const z = fuehreZusammen(alt, r.g); assert.equal(z.dazu + z.ergaenzt, 0);
  assert.equal(fuehreZusammen(rund(g([e('eintrag5', { privat: true })], { ich: 'personb' })), da).fremd, 1);
});
test('Beschädigtes und Fremdes aus der Datei wird verworfen', () => {
  assert.deepEqual(pruefe(null), { gruppen: [], geldorte: {} }); assert.deepEqual(pruefe({ gruppen: [null, { id: '<b>' }, { ...g([]), personen: {} }] }).gruppen, []);
  const x = rund(g([e('eintrag1', { betrag: 1.5 }), e('eintrag2', { kurs: 0 }), e('"><img>'), e('eintrag3', { fuer: ['<b>'] }), e('eintrag4', { fotos: ['../x', 'gut'], zeit: '<i>', extra: 1 })]));
  assert.deepEqual(Object.keys(x.eintraege), ['eintrag4']); assert.deepEqual(x.eintraege.eintrag4.fotos, ['gut']); assert.equal(x.eintraege.eintrag4.zeit, ''); assert.equal(x.eintraege.eintrag4.extra, undefined);
});
test('Datei: keine Anmeldedaten, und „Verschicken“ ohne Kasse', async () => {
  const b = await sicherung([], [], { daten: packe([g([e('eintrag1')], { refresh: 'geheim', geraete: [1] })], {}), fotos: {} }), t = await b.text();
  assert.ok(!/geheim|geraete/.test(t)); const r = await liesDatei(new File([b], 's.json')); assert.equal(pruefe(r.kasse).gruppen.length, 1);
  assert.ok(!/kasse|belege/.test(await (await sicherung([])).text())); assert.equal((await liesDatei(new File([await sicherung([])], 's.json'))).kasse, null);
});
test('Zahlart bleibt in der Sicherung, eine unpassende Abbuchung nicht', () => {
  const x = rund(g([e('eintrag1', { karte: true, abbuchung: 26 }), e('eintrag2', { karte: true, abbuchung: 99 }), e('eintrag3', { karte: 'ja' }), e('eintrag4', { karte: false })])).eintraege;
  assert.deepEqual(['eintrag1', 'eintrag2', 'eintrag3', 'eintrag4'].map(i => [x[i].karte, x[i].abbuchung]), [[true, 26], [true, undefined], [undefined, undefined], [false, undefined]]);
  const alt = rund(g([e('eintrag1', { karte: true, abbuchung: 26 }), e('eintrag2', { karte: true })])), r = fuehreZusammen(alt, g([e('eintrag1'), e('eintrag2', { karte: false })]));
  assert.equal(r.g.eintraege.eintrag1.abbuchung, 26); assert.equal(r.g.eintraege.eintrag2.karte, false); assert.equal(r.ergaenzt, 1);
});
