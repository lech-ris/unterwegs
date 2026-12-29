import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { punktAus, ausGoogle, ausCsv, csv, pruefe, zip, liesDatei, zuUebernehmen, istHotel, aktuellesHotel } from '../marken.js';

const ort = (name, lon, lat, land, mehr = {}) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { date: '2026-01-02T03:04:05Z', google_maps_url: 'http://maps.google.com/?cid=' + name.length + lon, location: { name, address: 'Weg 1', country_code: land }, ...mehr } });
const google = { type: 'FeatureCollection', features: [ort('Nudelladen', 100.51, 13.74, 'TH'), ort('Chiang Mai Café', 98.99, 18.79, 'TH'), ort('Bäckerei', 8.68, 50.11, 'DE'), ort('Unklar', 0, 0, 'DE'), ort('Bewertet', 8, 50, 'DE', { five_star_rating_published: 5 })] };
const inBangkok = p => Math.abs(p.lat - 13.75) < .5 ? 'Bangkok' : '';

test('Koordinaten aus Text und Links', () => {
  assert.deepEqual(punktAus('13.7466, 100.5147'), { lat: 13.7466, lon: 100.5147 });
  assert.deepEqual(punktAus('https://www.google.com/maps/place/X/@13.70,100.50,17z/data=!3d13.7411!4d100.5222'), { lat: 13.7411, lon: 100.5222 });
  assert.deepEqual(punktAus('https://maps.google.com/?q=-33.8568%2C151.2153'), { lat: -33.8568, lon: 151.2153 });
  assert.equal(punktAus('https://maps.app.goo.gl/abc'), null);
  assert.equal(punktAus('99.5, 200.1'), null);
});
test('Google: Stadt oder Land als Liste, Länge und Breite nicht vertauscht, keine Rezensionen', () => {
  const l = ausGoogle(google, inBangkok);
  assert.deepEqual(l.map(o => [o.name, o.liste]), [['Nudelladen', 'Bangkok'], ['Chiang Mai Café', 'Thailand'], ['Bäckerei', 'Deutschland'], ['Unklar', 'Deutschland']]);
  assert.equal(l[0].lat, 13.74); assert.equal(l[0].lon, 100.51); assert.equal(l[3].lat, null);
  assert.equal(new Set(l.map(o => o.id)).size, 4);
  assert.deepEqual(ausGoogle(google, inBangkok).map(o => o.id), l.map(o => o.id));
});
test('Google, ältere Schreibweise', () => {
  const [o] = ausGoogle({ features: [{ geometry: { coordinates: [0, 0] }, properties: { Title: 'Alt', 'Google Maps URL': 'https://maps.google.com/?cid=1', Location: { 'Geo Coordinates': { Latitude: '13.7', Longitude: '100.5' }, 'Country Code': 'TH' } } }] });
  assert.deepEqual([o.name, o.lat, o.lon, o.liste], ['Alt', 13.7, 100.5, 'Thailand']);
});
test('Google-Listen als CSV', () => {
  assert.deepEqual(csv('a,"b, ""c""\nd"\r\ne,f'), [['a', 'b, "c"\nd'], ['e', 'f']]);
  const l = ausCsv('Titel,Notiz,URL,Tags,Kommentar\n,,,,\n"Bar, oben",Dachterrasse,https://www.google.com/maps/place/Bar/data=!4m2!3m1!1s0x1:0x2,,teuer\nPunkt,,"https://www.google.com/maps/search/13.75,100.50",,\nBild,,https://example.org/x,,\n', 'Asien');
  assert.deepEqual(l.map(o => [o.name, o.notiz, o.liste, o.lat]), [['Bar, oben', 'Dachterrasse\nteuer', 'Asien', null], ['Punkt', '', 'Asien', 13.75]]);
});
test('Fremde Dateien werden bereinigt', () => {
  const o = pruefe({ id: '"><img>', name: 5, art: 'constructor', url: 'javascript:alert(1)', lat: '13', lon: 100, fotos: ['ok1', '<b>'], bild: 'data:image/svg+xml;base64,AA' });
  assert.match(o.id, /^\w+$/); assert.equal(o.name, 'Ohne Namen'); assert.equal(o.art, 'sonst'); assert.equal(o.url, ''); assert.equal(o.lat, null); assert.deepEqual(o.fotos, ['ok1']); assert.equal(o.bild, '');
});
test('Übernehmen: Google überschreibt nichts, eigene Sicherung nur mit neuerem Stand', () => {
  const da = [{ id: 'a', geaendert: 5 }], neu = [{ id: 'a', geaendert: 9 }, { id: 'b', geaendert: 1 }];
  assert.deepEqual(zuUebernehmen(neu, da, false).map(o => o.id), ['b']);
  assert.deepEqual(zuUebernehmen(neu, da, true).map(o => o.id), ['a', 'b']);
  assert.deepEqual(zuUebernehmen([{ id: 'a', geaendert: 2 }], da, true), []);
});
function baueZip(l) { // komprimiert und unkomprimiert gemischt
  const teile = [], verz = []; let ab = 0;
  l.forEach(([name, t], i) => {
    const n = Buffer.from(name), roh = Buffer.from(t), d = i % 2 ? roh : zlib.deflateRawSync(roh), k = Buffer.alloc(30), v = Buffer.alloc(46);
    k.writeUInt32LE(0x04034b50); k.writeUInt16LE(i % 2 ? 0 : 8, 8); k.writeUInt16LE(n.length, 26);
    v.writeUInt32LE(0x02014b50); v.writeUInt16LE(i % 2 ? 0 : 8, 10); v.writeUInt32LE(d.length, 20); v.writeUInt32LE(roh.length, 24); v.writeUInt16LE(n.length, 28); v.writeUInt32LE(ab, 42);
    teile.push(k, n, d); verz.push(v, n); ab += 30 + n.length + d.length;
  });
  const v = Buffer.concat(verz), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(l.length, 8); e.writeUInt16LE(l.length, 10); e.writeUInt32LE(v.length, 12); e.writeUInt32LE(ab, 16);
  return new File([Buffer.concat([...teile, v, e])], 'takeout.zip');
}
test('Takeout-ZIP direkt lesen', async () => {
  const f = baueZip([['Takeout/Maps (meine Orte)/Gespeicherte Orte.json', JSON.stringify(google)], ['Takeout/Gespeichert/Asien.csv', 'Title,Note,URL\nBar,,https://www.google.com/maps/place/Bar\n'], ['Takeout/bild.jpg', 'x']]);
  assert.equal((await zip(f, () => true)).length, 3);
  const r = await liesDatei(f, inBangkok);
  assert.equal(r.eigene, false); assert.deepEqual(r.orte.map(o => o.liste), ['Bangkok', 'Thailand', 'Deutschland', 'Deutschland', 'Asien']);
});

test('Genau ein Hotel ist aktuell: das gewählte, sonst das zuletzt angelegte', () => {
  const o = (id, name, am, art = 'sonst') => pruefe({ id, name, am, art }), l = [o('m2', 'Hotel Neu', 20), o('m1', 'Hotel Alt', 10), o('gx1', 'Hotelbar', 99), o('m3', 'Nudeln am Hotel', 98, 'essen'), o('m4', 'Zuhause auf Zeit', 5, 'hotel')];
  assert.deepEqual(l.filter(istHotel).map(x => x.id), ['m2', 'm1', 'm4']);
  assert.equal(aktuellesHotel(l, null).id, 'm2'); assert.equal(aktuellesHotel(l, 'm1').id, 'm1'); assert.equal(aktuellesHotel(l, 'weg').id, 'm2');
  assert.equal(aktuellesHotel(l, 'keins'), null); assert.equal(aktuellesHotel([], null), null);
});
