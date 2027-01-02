import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { netz, ort, routen, uhr, ueberFluss, hatOrt, nahe, aufWasser, abfahrten, bootsweg, verlauf, fahrtGrad, etappen, nummer, ticketBis } from '../route.js';
import { umstieg, gleisText, zugang, lage } from '../umstieg.js';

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
test('Kanalboote folgen dem Wasser und berühren jeden Anleger', async () => {
  const k = JSON.parse(fs.readFileSync(new URL('../' + st.karte, import.meta.url)));
  for (const [linie, d] of Object.entries(k.boote)) {
    const p = []; for (let i = 0, a = 0, b = 0; i < d.length; i += 2) p.push([(b += d[i + 1]) * 1.0804, (a += d[i]) * 1.1132]); // Meter
    for (const id of new Set(st.fahrten.filter(f => f.linie === linie).flatMap(f => f.halte))) {
      const h = st.halte[id], q = [h.lon * 1.0804e5, h.lat * 1.1132e5];
      const m = Math.min(...p.slice(1).map((e, i) => { const s = p[i], v = [e[0] - s[0], e[1] - s[1]], u = Math.max(0, Math.min(1, ((q[0] - s[0]) * v[0] + (q[1] - s[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1))); return Math.hypot(s[0] + u * v[0] - q[0], s[1] + u * v[1] - q[1]); }));
      assert.ok(m < 30, `${linie} ${id}: ${Math.round(m)} m`);
    }
  }
});
const mittag = { tag: 'weekday', min: 705 }, karte = JSON.parse(fs.readFileSync(new URL('../' + st.karte, import.meta.url)));
const nass = { ...st, wasser: karte.wasser.map(d => { const l = []; for (let i = 0, a = 0, b = 0; i < d.length; i += 2) l.push([(a += d[i]) / 1e5, (b += d[i + 1]) / 1e5]); return l; }) };
test('Von jedem Anleger am Fluss kommt mittags ein Boot als Vorschlag', () => {
  const gelb = st.fahrten.find(f => f.id === 'boat_yellow').halte;
  assert.ok(gelb.includes('b_krungthonbr'));
  for (const id of gelb.slice(0, 20)) { const h = st.halte[id], l = r({ lat: h.lat, lon: h.lon }, 'b_rajsingkorn', mittag); assert.equal(l[0].schritte.find(s => s.art === 'fahrt')?.verkehr, 'boot', id); }
});
test('Halte eines Boots liegen in Flussreihenfolge', () => {
  for (const id of ['boat_orange', 'boat_yellow', 'boat_gy']) { const h = st.fahrten.find(f => f.id === id).halte.map(x => st.halte[x]); for (let i = 1; i < h.length; i++) if (h[i].lat > 13.76) assert.ok(h[i].lat < h[i - 1].lat, h[i].name); }
});
test('Auf dem Fluss: kein falsches Ufer, Aussteigen am passenden Anleger', () => {
  const p = { lat: st.fluss.find(f => f[0] < 13.778)[0], lon: st.fluss.find(f => f[0] < 13.778)[1] };
  assert.equal(aufWasser(nass, p), true);
  assert.ok(nahe(nass, { ...p, wasser: true }, 6).every(x => !x.drueben));
  const s = r({ ...p, wasser: true, kurs: 200 }, 'ziel:palace', mittag)[0].schritte;
  assert.equal(s[0].art, 'bord'); assert.equal(s[0].nach.name, 'Tha Chang');
});
test('An Land und am Anleger gilt man nicht als auf dem Fluss', () => {
  for (const id of ['b_thachang', 'b_krungthonbr', 'r_siam', 'r_saphantaksin']) assert.equal(aufWasser(nass, st.halte[id]), false, id);
  assert.equal(aufWasser({ ...st }, { lat: 13.77, lon: 100.498 }), false);
});
test('Tafel am Anleger unterscheidet jetzt, später und aus', () => {
  const l = abfahrten(n, 'b_krungthonbr', mittag), x = (li, r) => l.find(a => a.linie === li && a.r === r);
  assert.equal(x('yellow', 1).stand, 'jetzt'); assert.equal(x('orange', 1).stand, 'spaeter'); assert.ok(x('orange', 1).ab > 960);
  assert.equal(abfahrten(n, 'b_krungthonbr', { tag: 'sat', min: 705 }).find(a => a.linie === 'orange').stand, 'aus');
});
test('Grün-gelbe Flagge: Preisgrenze liegt in Nonthaburi', () => assert.equal(st.fahrten.find(f => f.id === 'boat_gy').halte[st.tarife.gruengelb.grenze], 'b_nonthaburi'));
test('Bootslinie auf dem Fluss reicht von Pak Kret bis Asiatique und bleibt im Wasser', () => {
  const l = bootsweg(st); assert.ok(l.length > 50);
  assert.ok(Math.abs(l[0][0] - st.halte.b_pakkret.lat) < .003); assert.ok(l.at(-1)[0] <= st.halte.b_asiatique.lat + .003);
  const trocken = { ...nass, halte: {} }; for (const [lat, lon] of l.slice(1, -1)) if (lat > 13.69) assert.ok(aufWasser(trocken, { lat, lon }), `${lat},${lon}`);
});
test('Alternativen: verschieden, mit Vorteil, Boot und Bahn dabei', () => {
  const l = r({ lat: st.halte.b_krungthonbr.lat, lon: st.halte.b_krungthonbr.lon }, 'ziel:chinatown', mittag);
  assert.ok(l.length >= 2 && l.length <= 5); assert.equal(new Set(l.map(x => x.id)).size, l.length);
  const hat = v => l.some(x => x.schritte.some(s => s.verkehr === v)); assert.ok(hat('boot') && hat('bahn'));
  assert.equal(l.find(x => x.vorteil.includes('am schnellsten')).min, Math.min(...l.map(x => x.min)));
  assert.equal(l.find(x => x.vorteil.includes('am günstigsten')).preis.bis, Math.min(...l.map(x => x.preis.bis)));
});
test('Verlauf einer Route: lückenlos, Boot bleibt im Fluss, Bahn folgt den Stationen', () => {
  const l = r({ lat: st.halte.b_krungthonbr.lat, lon: st.halte.b_krungthonbr.lon }, 'ziel:chinatown', mittag);
  for (const x of l) { const v = verlauf(st, x); for (let i = 1; i < v.length; i++) assert.deepEqual(v[i].l[0], v[i - 1].l.at(-1)); }
  const boot = verlauf(st, l.find(x => x.linien[0] === 'yellow')).find(s => s.art === 'fahrt'); assert.ok(boot.l.length > 10);
  const trocken = { ...nass, halte: {} }; for (const [lat, lon] of boot.l.slice(2, -2)) assert.ok(aufWasser(trocken, { lat, lon }));
});
test('Himmelsrichtung gilt ab dem Halt, nicht zur Endstation', () => {
  const him = g => ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'][Math.round(g / 45) % 8], y = st.fahrten.find(f => f.id === 'boat_yellow').halte;
  const ab = (id, r) => him(fahrtGrad(st, y, y.indexOf(id), r));
  assert.ok(['S', 'SW'].includes(ab('b_krungthonbr', 1))); assert.ok(['N', 'NO'].includes(ab('b_krungthonbr', -1)));
  assert.ok(['O', 'SO'].includes(ab('b_rajinee', 1))); // Flussbogen: hier geht es nach Osten
  for (const s of n.dienst) for (const r of [1, -1]) s.halte.forEach((h, i) => { if (s.halte[i + r] && hatOrt(st.halte[h]) && s.halte.some((x, j) => (j - i) * r > 0 && hatOrt(st.halte[x]))) assert.ok(Number.isFinite(fahrtGrad(st, s.halte, i, r)), s.id + h); });
});
test('"über Tao Poon" steht nur, wenn der Zug dort noch durchkommt', () => {
  const l = (a, b) => r({ ...st.halte[a], id: undefined }, b, mittag).flatMap(x => x.schritte).filter(s => s.linie === 'mrt_blau').map(s => [s.von.name, s.richtung]);
  for (const [von, t] of l('b_krungthonbr', 'ziel:chinatown')) assert.equal(t.includes('über'), von !== 'Sirindhorn', von + ' ' + t);
});
test('Etappen für Google: Umstiege in Reihenfolge, höchstens 9, bei einer Fahrt höchstens 3', () => {
  for (const a of ['b_krungthonbr', 'r_siam', 'b_wanglang']) for (const z of st.ziele) for (const x of r({ lat: st.halte[a].lat, lon: st.halte[a].lon }, 'ziel:' + z.id, mittag)) {
    const p = etappen(st, x), f = x.schritte.filter(s => s.art === 'fahrt'); assert.ok(p.length <= 9); if (f.length < 2) assert.ok(p.length <= 3);
    assert.ok(p.flat().every(Number.isFinite));
  }
  const g = r({ lat: st.halte.b_krungthonbr.lat, lon: st.halte.b_krungthonbr.lon }, 'ziel:chinatown', mittag).find(x => x.linien[0] === 'yellow'), p = etappen(st, g);
  assert.equal(p.length, 2); assert.ok(p[0][0] > p[1][0]); // Bogen am Fluss, dann Ausstieg; der Einstieg ist der eigene Standort
  assert.deepEqual(p[1], [+st.halte.b_ratchawong.lat.toFixed(5), +st.halte.b_ratchawong.lon.toFixed(5)]);
});
test('Stationsnummern: jede Bahnstation hat eine, an Umsteigestationen passend zur Linie', () => {
  for (const [id, l] of Object.entries(st.linien)) if (l.art === 'bahn') for (const [h] of l.halte) assert.match(nummer(st, st.halte[h], id), /^([A-Z]{1,2}\d+|CEN)$/, id + ' ' + h);
  const b = st.halte.r_bangwa; assert.equal(nummer(st, b, 'bts_silom'), 'S12'); assert.equal(nummer(st, b, 'mrt_blau'), 'BL34'); assert.equal(nummer(st, b), 'S12/BL34');
  assert.equal(nummer(st, st.halte.r_huamak, 'arl'), 'A4'); assert.equal(nummer(st, st.halte.r_huamak, 'mrt_gelb'), 'YL11'); assert.equal(nummer(st, st.halte.b_watarun), ''); assert.equal(nummer(st, st.halte.b_thewet, 'yellow'), 'N15');
});
test('Vorzeigen: Ticket gilt über den Umstieg hinaus, bei anderem Betreiber oder Fußweg nicht', () => {
  for (const h of Object.values(st.halte)) assert.match(h.thai, /[ก-๙]/, h.name);
  const f = (linie, nach) => ({ art: 'fahrt', verkehr: st.linien[linie].art, linie, nach }), fuss = { art: 'fuss' };
  const z = l => ticketBis(st, l, 0).nach;
  assert.equal(z([f('mrt_blau', 'Tha Phra'), f('mrt_blau', 'Ziel')]), 'Ziel'); assert.equal(z([f('mrt_lila', 'Tao Poon'), f('mrt_blau', 'Tha Phra'), f('mrt_blau', 'Ziel')]), 'Ziel');
  assert.equal(z([f('bts_sukhumvit', 'Siam'), f('bts_silom', 'Ziel')]), 'Ziel'); assert.equal(z([f('bts_silom', 'Krung Thon Buri'), f('gold', 'Ziel')]), 'Krung Thon Buri');
  assert.equal(z([f('mrt_blau', 'Lat Phrao'), f('mrt_gelb', 'Ziel')]), 'Lat Phrao'); assert.equal(z([f('mrt_blau', 'Sukhumvit'), fuss, f('mrt_blau', 'Ziel')]), 'Sukhumvit');
  assert.equal(z([f('yellow', 'Pier'), f('orange', 'Ziel')]), 'Pier');
});
test('Umsteigen: Ebene, Ausgang und Ticket stimmen, ohne Beleg nur Schilder', () => {
  const U = (a, z) => r(a, z, mittag).flatMap(x => x.schritte.map((_, i) => umstieg(st, x.schritte, i))).filter(Boolean), z = (u, t) => u.zeilen.find(x => x[0] === t)[1];
  const tp = U('r_bangyikhan', 'ziel:chinatown').find(u => u.ort === 'Tha Phra'); assert.equal(z(tp, 'Weg'), 'Eine Ebene runter, Gleis 2'); assert.ok(tp.gilt); assert.match(z(tp, 'Aussteigen'), /Charan 13 BL02/); assert.match(tp.pruef, /Itsaraphap BL32/);
  const si = U('r_ratchathewi', 'r_ratchadamri').find(u => u.ort === 'Siam'); assert.equal(z(si, 'Weg'), 'Gleicher Bahnsteig, gegenüber, Gleis 3');
  const gold = U('r_siam', 'r_charoennakhon').find(u => u.ort === 'Krung Thon Buri'); assert.match(z(gold, 'Weg'), /Schildern/); assert.match(z(gold, 'Ticket'), /Neues Ticket.*G2/);
  assert.match(z(U('r_siam', 'b_ratchawong').find(u => u.ort === 'Saphan Taksin'), 'Weg'), /^Ausgang 2 /);
  const bw = U('r_siam', 'r_laksong').find(u => u.ort === 'Bang Wa'); assert.match(z(bw, 'Weg'), /3 oder 4/); assert.match(z(bw, 'Schild'), /^Gleis 1, .*Lak Song/);
  const ab = (a, b) => { const s = r(a, b, mittag)[0].schritte.find(x => x.art === 'fahrt'); return [s.richtung, gleisText(st, s)]; };
  assert.deepEqual(ab('r_watmangkon', 'r_sukhumvit_mrt'), ['Tha Phra (über Tao Poon)', 'Gleis 2']); assert.deepEqual(ab('r_watmangkon', 'r_sanamchai'), ['Lak Song', 'wohl Gleis 1']); assert.equal(ab('r_bangwa', 'r_siam')[1], 'Gleis 4');
  assert.deepEqual(ab('r_samyan', 'r_watmangkon'), ['Lak Song', 'Gleis 1']); assert.deepEqual(ab('r_samyan', 'r_sukhumvit_mrt'), ['Tha Phra (über Tao Poon)', 'wohl Gleis 2']); assert.equal(ab('r_chatuchak', 'r_hualam_mrt')[1], '');
  const weg = (a, b) => { const s = r(a, b, mittag)[0].schritte.find(x => x.art === 'fahrt'); return [Object.fromEntries(zugang(st, s)), Object.fromEntries(zugang(st, s, true)), lage(st, s)]; };
  const [asok, drin, oben] = weg('r_asok_bts', 'r_siam'); assert.equal(asok.Etagen, 'Kasse 1. Etage, Bahnsteig 2. Etage'); assert.match(asok.Bahnsteig, /Gleis 2/); assert.match(asok.Zahlen, /Automat/); assert.deepEqual(Object.keys(drin), ['Bahnsteig']); assert.match(oben, /Über der Straße/);
  const [hl, , unten] = weg('r_hualam_mrt', 'r_sukhumvit_mrt'); assert.equal(hl.Etagen, 'Kasse 1. UG, Bahnsteig 2. UG'); assert.match(hl.Bahnsteig, /^Einer für beide.*„Tha Phra/); assert.match(unten, /Unter der Erde/);
  const [wm] = weg('r_watmangkon', 'r_sanamchai'); assert.equal(wm.Etagen, undefined); assert.match(wm.Bahnsteig, /^Eigene Etage.*„Lak Song“/);
  const sm = weg('r_siam', 'r_asok_bts')[0]; assert.match(sm.Etagen, /Bahnsteig 2\. Etage/); assert.match(sm.Bahnsteig, /^2\. Etage, Gleis 1/);
  for (const b of [...st.umstieg.bahnhoefe, ...st.umstieg.gleisreihen]) { assert.ok(st.umstieg.quellen[b.quelle]); for (const h of b.stationen) for (const l of b.linien || [b.linie]) assert.ok(st.halte[h] && (b.linien?.length > 1 || st.linien[l].halte.some(x => x[0] === h)), h + l); }
  for (const u of [...st.umstieg.ausgaenge, ...st.umstieg.gleise]) { assert.ok(st.umstieg.quellen[u.quelle], u.station); assert.ok(st.halte[u.station]); if (u.ziel) assert.ok(st.wege.some(w => w.includes(u.station) && w.includes(u.ziel)), u.ziel); }
});
