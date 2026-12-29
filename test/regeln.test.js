// Prüft firestore.rules gegen den Firebase-Emulator. Ohne EMULATOR=1 übersprungen, Anleitung im README.
import test from 'node:test';
import assert from 'node:assert/strict';
import { wolke } from '../wolke.js';
import { neuerCode } from '../gruppe.js';
import echt from '../firebase-config.js';

// ECHT=1 prüft stattdessen das Projekt aus firebase-config.js und räumt danach auf.
const skip = !process.env.EMULATOR && !process.env.ECHT, K = process.env.ECHT ? { ...echt, daten: 'https://firestore.googleapis.com/v1' } : { apiKey: 'x', projectId: 'demo-kasse', auth: 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1', token: 'http://127.0.0.1:9099/securetoken.googleapis.com/v1', daten: 'http://127.0.0.1:8085/v1' };
const handy = () => { const s = {}; return wolke(K, { lies: (k, d) => s[k] ?? d, merke: (k, v) => { s[k] = v; } }); };
const nein = p => assert.rejects(p, f => f.status === 403);
const E = { typ: 'ausgabe', notiz: 'Curry', kat: 'Essen', betrag: 12000, waehrung: 'THB', kurs: 38, zahler: 'persona', fuer: ['persona', 'personb'], tag: '2026-01-01', zeit: '12:00', lat: null, lon: null, autor: 'persona', weg: false };

test('Zugriffsregeln', { skip }, async t => {
  const g = neuerCode(), a = handy(), b = handy(), f = handy(), [ua, ub, uf] = await Promise.all([a.uid(), b.uid(), f.uid()]), P = `gruppen/${g}`;
  const ein = (w, id, o = {}) => w.schreib([{ pfad: `${P}/eintraege/${id}`, felder: { ...E, ...o }, zeit: 'geaendert' }]);
  const tritt = (w, u, person) => w.schreib([{ pfad: `${P}/geraete/${u}`, felder: { person }, zeit: 'gesehen' }]);
  await t.test('Gruppe anlegen und beitreten', async () => {
    await nein(tritt(a, ua, 'persona'));
    await nein(a.schreib([{ pfad: P, felder: { name: 'X', gruender: ub }, zeit: 'angelegt' }]));
    await nein(a.schreib([{ pfad: 'gruppen/kurz', felder: { name: 'X', gruender: ua }, zeit: 'angelegt' }]));
    await a.schreib([{ pfad: P, felder: { name: 'Test', gruender: ua }, zeit: 'angelegt' }]);
    await tritt(a, ua, 'persona'); await a.schreib([{ pfad: `${P}/personen/persona`, felder: { name: 'A', weg: false }, zeit: 'geaendert' }]);
    assert.equal((await b.hol(P)).name, 'Test'); await tritt(b, ub, 'personb');
    await nein(b.schreib([{ pfad: P, felder: { name: 'Gekapert', gruender: ub }, zeit: 'angelegt' }]));
  });
  await t.test('Fremde lesen und schreiben nichts, Gruppen sind nicht auflistbar', async () => {
    await ein(a, 'eintrag1');
    await nein(f.liste(P, 'eintraege')); await nein(f.liste(P, 'personen')); await nein(f.hol(`${P}/eintraege/eintrag1`)); await nein(ein(f, 'eintrag2'));
    await nein(f.liste('gruppen/' + neuerCode(), 'eintraege')); await nein(f.schreib([{ pfad: `${P}/geraete/${ua}`, felder: { person: 'personf' }, zeit: 'gesehen' }]));
    const r = await fetch(`${K.daten}/projects/${K.projectId}/databases/(default)/documents/gruppen`); assert.equal(r.status, 403);
  });
  await t.test('Nur eigene Einträge ändern', async () => {
    assert.equal((await b.liste(P, 'eintraege'))[0].betrag, 12000);
    await nein(ein(b, 'eintrag1', { betrag: 1 })); await nein(ein(b, 'eintrag1', { autor: 'personb' })); await nein(ein(b, 'eintrag3', { autor: 'persona' }));
    await ein(a, 'eintrag1', { betrag: 5000 }); await ein(b, 'eintrag4', { autor: 'personb', kurs: 38.25, lat: 13.7, lon: 100.5 });
    await nein(b.schreib([{ pfad: `${P}/eintraege/eintrag1`, weg: true }]));
  });
  await t.test('Ungültiges wird abgelehnt', async () => {
    for (const o of [{ betrag: 0 }, { betrag: 1.5 }, { kurs: 0 }, { fuer: [] }, { waehrung: 'baht' }, { notiz: 'x'.repeat(201) }, { tag: 'heute' }, { typ: 'x' }, { extra: 1 }]) await nein(ein(a, 'eintrag5', o));
  });
  await t.test('Nur Neueres laden', async () => {
    const l = await a.liste(P, 'eintraege'), max = l.map(x => x.geaendert).sort().at(-1);
    assert.equal((await a.liste(P, 'eintraege', max)).length, 0); await ein(a, 'eintrag6'); assert.deepEqual((await a.liste(P, 'eintraege', max)).map(x => x.id), ['eintrag6']);
  });
  await t.test('Anteile: jeder in der Gruppe legt fest, niemand ändert nachträglich', async () => {
    const an = (w, id, o = {}) => w.schreib([{ pfad: `${P}/anteile/${id}`, felder: { teile: { persona: 7500, personb: 2500 }, ab: '', autor: 'persona', ...o }, zeit: 'geaendert' }]);
    await an(a, 'anteil5', { teile: { persona: 10000, personb: { fix: 50000 } } }); assert.deepEqual((await b.liste(P, 'anteile'))[0].teile.personb, { fix: 50000 }); await an(a, 'anteil1'); await an(b, 'anteil2', { autor: 'personb', ab: '2026-01-01', teile: {} });
    assert.deepEqual((await b.liste(P, 'anteile')).find(x => x.id === 'anteil1').teile, { persona: 7500, personb: 2500 });
    await nein(an(a, 'anteil1', { ab: '2026-01-02' })); await nein(an(b, 'anteil3')); await nein(an(f, 'anteil3')); await nein(f.liste(P, 'anteile')); await nein(b.schreib([{ pfad: `${P}/anteile/anteil1`, weg: true }]));
    for (const o of [{ teile: 'x' }, { ab: 'heute' }, { extra: 1 }]) await nein(an(a, 'anteil4', o));
    await a.schreib(['anteil1', 'anteil2', 'anteil5'].map(x => ({ pfad: `${P}/anteile/${x}`, weg: true })));
  });
  await t.test('Verlassen, und nur der Gründer löscht die Gruppe', async () => {
    await b.schreib([{ pfad: `${P}/geraete/${ub}`, weg: true }]); await nein(b.liste(P, 'eintraege')); await nein(b.schreib([{ pfad: P, weg: true }]));
    await a.schreib([...['eintrag1', 'eintrag4', 'eintrag6'].map(x => ({ pfad: `${P}/eintraege/${x}`, weg: true })), { pfad: `${P}/personen/persona`, weg: true }, { pfad: `${P}/geraete/${ua}`, weg: true }, { pfad: P, weg: true }]);
    assert.equal(await a.hol(P), null);
  });
});
