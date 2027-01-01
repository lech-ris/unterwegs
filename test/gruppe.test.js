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

const regel = (id, teile, ab = '', geaendert = '2026-01-01T00:00:00Z') => ({ id, teile, ab, geaendert });
test('Feste Anteile: cent-genau, 0 % zahlt nichts, Verhältnis bei Teilgruppen', () => {
  const r = [regel('r', { a: 5000, b: 2500, c: 2500, d: 0 })], t = (fuer, b) => Object.fromEntries(R.anteile(e('x', 'a', fuer, b, { tag: '2026-01-05' }), r));
  assert.deepEqual(t(['a', 'b', 'c', 'd'], 10000), { a: 5000, b: 2500, c: 2500, d: 0 });
  assert.deepEqual(t(['a', 'b'], 300), { a: 200, b: 100 });
  assert.deepEqual(t(['d'], 500), { d: 500 });
  assert.deepEqual(t(['b', 'neu'], 500), { b: 500, neu: 0 });
  for (const b of [1, 7, 1001, -1001, 99999]) { const a = t(['a', 'b', 'c', 'd'], b); assert.equal(Object.values(a).reduce((x, y) => x + y), b); assert.equal(a.d, 0); assert.ok(Math.abs(a.a - b / 2) < 1); }
});
test('Aufteilung: die letzte gilt, „ab“ lässt Früheres unverändert, leer heißt gleich', () => {
  const l = [e('1', 'a', ['a', 'b'], 1000, { tag: '2026-01-01' }), e('2', 'a', ['a', 'b'], 1000, { tag: '2026-01-05' })], b = r => R.salden(l, [], r).get('b');
  assert.equal(b([]), -1000);
  const r1 = regel('r1', { a: 10000, b: 0 }, '2026-01-05', '2026-01-05T10:00:00Z'); assert.equal(b([r1]), -500);
  const r2 = regel('r2', { a: 0, b: 10000 }, '', '2026-01-05T10:00:00.5Z'); assert.equal(b([r2, r1]), -2000);
  assert.equal(b([r2, r1, regel('r3', {}, '', '2026-01-06T00:00:00Z')]), -1000);
  assert.notEqual(R.pruefzahl(l, [r1]), R.pruefzahl(l)); assert.equal(R.pruefzahl(l, [r1, r2]), R.pruefzahl(l, [r2, r1]));
});
test('Zufällige Anteile: Summe bleibt null, Kosten bleiben gleich', () => {
  let z = 11; const w = n => (z = z * 48271 % 2147483647) % n, P = ['a', 'b', 'c', 'd', 'e'];
  for (let k = 0; k < 300; k++) {
    const r = [regel('r', Object.fromEntries(P.map(p => [p, w(4) ? w(10001) : 0])))], l = Array.from({ length: 20 }, (_, i) => e('e' + k + i, P[w(5)], P.filter(() => w(2)).concat(P[w(5)]), w(1e6) - 1e4, { tag: '2026-01-01', waehrung: 'THB', kurs: 38.1234 }));
    assert.ok(R.ausgeglichen(R.salden(l, P, r))); assert.equal([...R.kosten(l, r).values()].reduce((a, b) => a + b, 0), l.reduce((a, x) => a + R.cent(x), 0));
  }
});

test('Fester Betrag: genau dieser insgesamt, der Rest nach Prozent', () => {
  const r = [regel('r', { a: 6000, b: 4000, c: { fix: 5000 } })], l = [e('1', 'a', ['a', 'b', 'c'], 10001, { tag: '2026-01-01' }), e('2', 'b', ['a', 'b', 'c'], 5000, { tag: '2026-01-02' }), e('3', 'a', ['a'], 700, { tag: '2026-01-02' })];
  const k = R.kosten(l, r); assert.equal(k.get('c'), 5000); assert.equal(k.get('a') + k.get('b'), 10701); assert.ok(Math.abs(k.get('b') - 4000.4) <= 1); // Restcents wechseln je Ausgabe
  // Reicht es noch nicht, trägt c bis dahin alles
  assert.deepEqual(Object.fromEntries(R.kosten([l[1]], [regel('r', { a: 10000, b: 0, c: { fix: 9000 } })])), { a: 0, b: 0, c: 5000 });
  // Nur für c: trägt c auch über den Betrag hinaus. Rückgeld für alle ändert am festen Betrag nichts.
  assert.equal(R.kosten([...l, e('4', 'a', ['c'], 6000, { tag: '2026-01-03' })], r).get('c'), 6000);
  assert.equal(R.kosten([...l, e('5', 'a', ['a', 'b', 'c'], -1000, { tag: '2026-01-03' })], r).get('c'), 5000);
  assert.notEqual(R.pruefzahl(l, r), R.pruefzahl(l, [regel('r', { a: 6000, b: 4000, c: { fix: 5001 } })]));
});
test('Zufällige feste Beträge: geht auf, ist unabhängig von der Reihenfolge, trifft den Betrag', () => {
  let z = 5; const w = n => (z = z * 48271 % 2147483647) % n, P = ['a', 'b', 'c', 'd', 'e'];
  for (let k = 0; k < 400; k++) {
    const t = Object.fromEntries(P.map(p => [p, w(5)])); const teile = Object.fromEntries(P.map((p, i) => [p, i && t[p] < 2 ? { fix: w(400000) } : w(10001)])); teile.a ||= 1;
    const l = Array.from({ length: 1 + w(40) }, (_, i) => e('e' + k + 'x' + i, P[w(5)], w(2) ? P : P.filter(() => w(2)).concat(P[w(5)]), w(20) ? w(1e5) + 1 : -w(5000) - 1, { tag: '2026-01-01' })), r = [regel('r', teile)];
    const v = R.verteile(l, r); for (const x of l) { assert.equal([...v.get(x.id).values()].reduce((a, b) => a + b, 0), x.betrag); if (x.betrag > 0) assert.ok([...v.get(x.id).values()].every(c => c >= 0)); }
    assert.ok(R.ausgeglichen(R.salden(l, P, r))); assert.deepEqual([...R.salden(l, P, r)].sort(), [...R.salden([...l].reverse(), P, r)].sort());
    // Alle an allem beteiligt und genug Ausgaben: jeder feste Betrag stimmt auf den Cent
    const voll = l.map(x => ({ ...x, fuer: P, betrag: Math.abs(x.betrag) })), summe = voll.reduce((a, x) => a + x.betrag, 0), fix = P.filter(p => R.istFix(teile[p])), F = fix.reduce((a, p) => a + teile[p].fix, 0), K = R.kosten(voll, r);
    if (F <= summe) for (const p of fix) assert.equal(K.get(p), teile[p].fix); else assert.equal(fix.reduce((a, p) => a + K.get(p), 0), summe);
  }
});
test('Kartenzahlung: Abbuchung kommt über den Kurs auf den Cent genau an', () => {
  for (let i = 1; i < 20000; i++) { const b = (i * 7919) % 9000000 + 1, a = (i * 104729) % 300000 + 1; assert.equal(R.cent({ waehrung: 'THB', betrag: b, kurs: JSON.parse(JSON.stringify(R.kursAus(b, a))) }), a); }
  assert.equal(R.cent({ waehrung: 'THB', betrag: -37500, kurs: R.kursAus(-37500, -1000) }), -1000);
});
test('Bar und Karte getrennt, vorläufig nur ohne Abbuchung', () => {
  const k = (id, o) => ({ id, typ: 'ausgabe', waehrung: 'THB', kurs: 40, betrag: 4000, zahler: 'a', fuer: ['a'], ...o });
  const l = [k('1'), k('2', { karte: true }), k('3', { karte: true, abbuchung: 100 }), k('4', { karte: true, zahler: 'b' }), k('5', { karte: true, weg: true }), k('6', { typ: 'wechsel' }), k('7', { waehrung: 'EUR', karte: true })];
  assert.deepEqual(R.zahlarten(l, 'a'), { bar: 100, karte: 4200, vorlaeufig: 100 }); assert.deepEqual(l.filter(R.vorlaeufig).map(e => e.id), ['2', '4']);
});
