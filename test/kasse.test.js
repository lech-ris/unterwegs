import test from 'node:test';
import assert from 'node:assert/strict';
import { ausgaben, geldwechsel, summe, waehle, gruppen } from '../kasse.js';

const r = (id, o = {}) => ({ id, d: '2026-01-02', t: '12:00', amt: 100, cur: 'THB', rate: 40, cat: 'Essen', note: '', pos: { lat: 13.7, lon: 100.5, acc: 9 }, ...o });
const aus = (l, o) => ausgaben(JSON.stringify(l), o);

test('Geldwechsel, Gelöschtes und Kaputtes zählen nicht', () => {
  assert.deepEqual(aus([r('a'), r('b', { x: 1 }), r('c', { gone: true }), r('d', { amt: null }), r('e', { d: '' }), null]).map(a => a.id), ['a']);
  for (const t of [null, '', '{', '{}', '5']) assert.deepEqual(ausgaben(t), []);
});
test('Neueste zuerst', () => assert.deepEqual(aus([r('a'), r('b', { t: '13:00' }), r('c', { d: '2026-01-01', t: '23:00' })]).map(a => a.id), ['b', 'a', 'c']));
test('Korrigierter Ort gewinnt, ungültiger nicht', () => {
  const [a] = aus([r('a')], { a: { lat: 1, lon: 2 } }); assert.deepEqual([a.lat, a.lon, a.korrigiert, a.genau], [1, 2, true, null]);
  const [b] = aus([r('a')], { a: { lat: 999, lon: 2 } }); assert.deepEqual([b.lat, b.korrigiert, b.genau], [13.7, false, 9]);
  assert.equal(aus([r('a', { pos: null })])[0].lat, null);
});
test('Summe rechnet mit dem Kurs der Ausgabe, Korrekturen ziehen ab', () => {
  assert.deepEqual(summe(aus([r('a'), r('b', { amt: -20 }), r('c', { amt: 3, cur: 'EUR', rate: null })])), { euro: 5, ohneKurs: 0 });
  const o = aus([r('a', { rate: null })]);
  assert.deepEqual(summe(o), { euro: 0, ohneKurs: 1 }); assert.deepEqual(summe(o, 50), { euro: 2, ohneKurs: 0 });
});
test('Filter nach Tag und Art', () => {
  const l = aus([r('a'), r('b', { cat: 'Transport' }), r('c', { d: '2026-01-01' })]);
  assert.deepEqual(waehle(l, { tag: '2026-01-02', art: 'Essen' }).map(a => a.id), ['a']); assert.equal(waehle(l).length, 3);
});
test('Nahe Ausgaben werden eine Gruppe, keine geht verloren', () => {
  const g = gruppen([{ a: 1, x: 0, y: 0 }, { a: 2, x: 10, y: 5 }, { a: 3, x: 200, y: 0 }]);
  assert.deepEqual(g.map(k => k.l), [[1, 2], [3]]);
});

test('Geldwechsel der Reisekasse: nur gültige, in Hundertsteln', () => {
  const l = [{ id: 'a', x: 1, d: '2026-01-01', t: '10:00', cur: 'THB', amt: 3750, eurIn: 100 }, { id: 'b', x: 1, gone: true, d: '2026-01-01', amt: 1, eurIn: 1 }, { id: 'c', d: '2026-01-01', amt: 1, cur: 'THB' }, { id: 'd', x: 1, d: '2026-01-01', amt: 1, eurIn: 0 }];
  assert.deepEqual(geldwechsel(JSON.stringify(l)), [{ id: 'a', tag: '2026-01-01', zeit: '10:00', betrag: 375000, eur: 10000, waehrung: 'THB', kurs: 37.5 }]);
  assert.deepEqual(geldwechsel('kaputt'), []); assert.deepEqual(geldwechsel(null), []);
});
