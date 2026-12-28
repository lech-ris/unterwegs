import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../gruppe.js';

const e = (id, zahler, fuer, betrag, o = {}) => ({ id, typ: 'ausgabe', zahler, fuer, betrag, waehrung: 'EUR', kurs: 1, ...o });
test('Code: 12 Zeichen, aus Text, Link und Schreibweise lesbar', () => {
  const c = R.neuerCode(); assert.equal(R.codeAus(c), c); assert.equal(R.codeAus(R.codeText(c).toLowerCase()), c);
  assert.equal(R.codeAus('https://x.de/#gruppe=ABCD-EFGH-JKLM'), 'ABCDEFGHJKLM');
  for (const f of ['', 'ABC', 'ABCD-EFGH-JKL0', 'ABCDEFGHJKLMN']) assert.equal(R.codeAus(f), '');
});
test('Beträge', () => {
  for (const [t, n] of [['120', 12000], ['1.250', 125000], ['1.250,5', 125050], ['1,250.50', 125050], ['0,05', 5], [',5', 50], ['-20', -2000], ['12,34', 1234]]) assert.equal(R.betragAus(t), n, t);
  for (const t of ['', '-', 'abc', ',']) assert.ok(Number.isNaN(R.betragAus(t)), t);
});
test('Anteile gehen immer auf den Cent auf, auch bei Korrekturen', () => {
  for (const b of [1000, 1001, 1, -1000, -7]) for (const n of [1, 2, 3, 7]) {
    const a = [...R.anteile(e('x' + b, 'a', 'abcdefg'.slice(0, n).split(''), b)).values()];
    assert.equal(a.reduce((x, y) => x + y, 0), b); assert.ok(Math.max(...a) - Math.min(...a) <= 1);
  }
});
test('Salden: Baht mit Kurs, Rückzahlung, Gelöschtes und Privates', () => {
  const l = [e('1', 'a', ['a', 'b', 'c', 'd'], 40000, { waehrung: 'THB', kurs: 40 }), e('2', 'b', ['a', 'b'], 500), e('3', 'c', ['a'], 250, { typ: 'zahlung' }), e('4', 'a', ['b'], 9999, { weg: true }), e('5', 'a', ['b'], 9999, { privat: true })];
  assert.deepEqual(Object.fromEntries(R.salden(l, ['a', 'b', 'c', 'd'])), { a: 250, b: 0, c: 0, d: -250 });
});
test('Zufällige Gruppen: Summe null, Zahlungen gleichen alles aus', () => {
  let z = 7; const w = n => (z = z * 48271 % 2147483647) % n;
  for (let k = 0; k < 300; k++) {
    const P = Array.from({ length: 2 + w(11) }, (_, i) => 'p' + i), l = Array.from({ length: w(40) }, (_, i) => e('e' + k + i, P[w(P.length)], P.filter(() => w(2)).concat(P[w(P.length)]), w(100000) - 5000, w(2) ? { waehrung: 'THB', kurs: 35 + w(500) / 100 } : {}));
    const s = R.salden(l, P); assert.ok(R.ausgeglichen(s));
    const t = R.zahlungen(s); assert.ok(t.length < P.length); for (const x of t) { assert.ok(x.cent > 0); s.set(x.von, s.get(x.von) + x.cent); s.set(x.an, s.get(x.an) - x.cent); }
    assert.ok([...s.values()].every(c => c === 0));
  }
});
test('Prüfzahl hängt nicht von der Reihenfolge ab', () => {
  const l = [e('1', 'a', ['a', 'b'], 100), e('2', 'b', ['a'], 200)];
  assert.equal(R.pruefzahl(l), R.pruefzahl([{ ...l[1] }, { ...l[0], fuer: ['b', 'a'] }])); assert.notEqual(R.pruefzahl(l), R.pruefzahl([l[0]]));
});
test('CSV entschärft Formeln', () => assert.match(R.csv([e('1', 'a', ['a'], 1234, { notiz: '=1+1', kat: 'Essen', tag: '2026-01-01', zeit: '10:00', autor: 'a' })], x => x), /"'=1\+1";"Essen";"12,34"/));
