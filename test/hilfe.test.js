import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { satz, zahl } from '../sprache.js';
const lies = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url)));
const L = lies('laender/thailand.json'), B = lies('bilder.json').bilder, sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const saetze = [...L.phrasen.flatMap(g => g.saetze), ...L.bilder.flatMap(g => g.karten)];

test('Höflichkeitsform richtet sich nach Sprecher und Satzart', () => {
  const s = { th: '{ich}หลงทาง', laut: '{ich} lǒng taang', art: 'aussage' };
  assert.equal(satz(L, s, 'm').th, 'ผมหลงทางครับ'); assert.equal(satz(L, s, 'w').th, 'ฉันหลงทางค่ะ');
  assert.equal(satz(L, { ...s, art: 'frage' }, 'w').laut, 'tschǎn lǒng taang ká');
  assert.equal(satz(L, { th: 'ช่วยด้วย', laut: 'x', art: 'kurz' }, 'w').th, 'ช่วยด้วย');
});
test('Zahlwörter', () => {
  const z = n => zahl(L.zahlen, n)?.th;
  for (const [n, t] of [[0, 'ศูนย์'], [1, 'หนึ่ง'], [10, 'สิบ'], [11, 'สิบเอ็ด'], [20, 'ยี่สิบ'], [21, 'ยี่สิบเอ็ด'], [35, 'สามสิบห้า'], [100, 'หนึ่งร้อย'], [250, 'สองร้อยห้าสิบ'], [1999, 'หนึ่งพันเก้าร้อยเก้าสิบเก้า'], [20000, 'สองหมื่น'], [1000000, 'หนึ่งล้าน']]) assert.equal(z(n), t);
  assert.equal(zahl(L.zahlen, 250).zeichen, '๒๕๐'); assert.equal(z(10000000), undefined); assert.equal(z(1.5), undefined);
});
test('Sätze und Bilder sind vollständig', () => {
  for (const s of saetze) {
    assert.ok(/[\u0E00-\u0E7F]/.test(s.th) && s.laut && s.de, s.de); assert.ok(!/[\u0E00-\u0E7F<>]/.test(s.laut), s.laut);
    assert.ok(['aussage', 'frage', 'kurz'].includes(s.art)); assert.equal(s.th.includes('{ich}'), s.laut.includes('{ich}'));
    if (s.bild) assert.ok(B[s.bild], s.bild); if (s.antwort && !['zahl', 'uhr'].includes(s.antwort)) assert.ok(L.antworten[s.antwort]);
  }
});
test('Jede Nummer und jede Regel hat eine Quelle', () => {
  for (const x of [...L.notruf, ...L.nummern, ...L.botschaften, ...L.karten, ...L.regeln.flatMap(g => g.punkte)]) { assert.ok(x.quellen.length); for (const q of x.quellen) assert.ok(L.quellen[q]?.url.startsWith('https://'), q); }
  for (const b of [...L.botschaften, ...L.karten]) for (const [, tel, text] of b.nummern) assert.equal(tel, text.replace(/ /g, ''));
});
test('Neue Dateien sind offline gespeichert', () => { for (const f of ['hilfe.js', 'sprache.js', 'bilder.json', lies('staedte/bangkok.json').landDatei]) assert.ok(sw.includes(`'${f}'`), f); });
