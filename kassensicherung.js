// Kasse in der Sicherungsdatei: packen, prüfen und mit dem Stand auf dem Handy zusammenführen. Ohne Oberfläche und ohne Speicher.
import { codeAus, cent, istFix } from './gruppe.js';

const zahl = x => typeof x === 'number' && Number.isFinite(x), text = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
const kennung = x => typeof x === 'string' && /^[a-z0-9]{6,40}$/.test(x), fotoId = x => typeof x === 'string' && /^[\w-]{1,60}$/.test(x) && x !== '__proto__', tag = x => typeof x === 'string' && /^\d{4}-\d\d-\d\d$/.test(x);
const punkt = o => o && zahl(o.lat) && zahl(o.lon) && Math.abs(o.lat) <= 90 && Math.abs(o.lon) <= 180 ? { lat: o.lat, lon: o.lon } : null;
const objekt = o => o && typeof o === 'object' && !Array.isArray(o) ? o : {};

/* Ohne Anmeldedaten: Auf einem neuen Handy meldet sich die Kasse mit dem Gruppencode neu an */
export const packe = (gruppen, geldorte) => ({ v: 1, gruppen: gruppen.map(g => ({ id: g.id, name: g.name, gruender: !!g.gruender, uid: g.uid, ich: g.ich, personen: g.personen, eintraege: Object.values(g.eintraege), anteile: Object.values(g.anteile || {}), geloescht: g.geloescht || [] })), geldorte });

/* Dateien können beschädigt sein oder von anderen kommen: nur bekannte Felder in erwarteter Form */
function eintrag(e) {
  e = objekt(e); const p = punkt(e);
  if (!kennung(e.id) || !['ausgabe', 'zahlung', 'wechsel'].includes(e.typ) || !Number.isSafeInteger(e.betrag) || !e.betrag || Math.abs(e.betrag) >= 1e11 || !/^[A-Z]{3}$/.test(e.waehrung) || !(zahl(e.kurs) && e.kurs > 0) || !tag(e.tag)) return null;
  if (!kennung(e.zahler) || !kennung(e.autor) || !Array.isArray(e.fuer) || !e.fuer.length || e.fuer.length > 100 || !e.fuer.every(kennung) || !Number.isSafeInteger(cent(e))) return null;
  if (e.typ === 'wechsel' && !(Number.isSafeInteger(e.eur) && e.eur > 0)) return null;
  const fotos = Array.isArray(e.fotos) ? e.fotos.filter(fotoId).slice(0, 50) : [];
  return { id: e.id, typ: e.typ, betrag: e.betrag, waehrung: e.waehrung, kurs: e.kurs, kat: text(e.kat, 40), notiz: text(e.notiz, 200), zahler: e.zahler, fuer: [...e.fuer], tag: e.tag, zeit: /^\d\d:\d\d$/.test(e.zeit) ? e.zeit : '', lat: p?.lat ?? null, lon: p?.lon ?? null,
    ortTeilen: !!e.ortTeilen && !!p, privat: !!e.privat || e.typ === 'wechsel', autor: e.autor, weg: !!e.weg, offen: 0, ...(e.typ === 'wechsel' ? { eur: e.eur } : {}), ...(fotoId(e.quelle) ? { quelle: e.quelle } : {}), ...(zahl(e.genau) && p ? { genau: e.genau } : {}), ...(fotos.length ? { fotos } : {}), ...(e.typ === 'ausgabe' && typeof e.karte === 'boolean' ? { karte: e.karte, ...(e.karte && Number.isSafeInteger(e.abbuchung) && e.abbuchung === cent(e) ? { abbuchung: e.abbuchung } : {}) } : {}) };
}
const anteil = a => {
  a = objekt(a); const t = Object.entries(objekt(a.teile)).filter(([p]) => kennung(p)).map(([p, x]) => [p, istFix(x) ? { fix: x.fix } : Number.isInteger(x) ? x : 0]);
  return kennung(a.id) && kennung(a.autor) && (a.ab === '' || tag(a.ab)) && !Number.isNaN(Date.parse(a.geaendert)) ? { id: a.id, teile: Object.fromEntries(t), ab: a.ab, autor: a.autor, geaendert: a.geaendert } : null;
};
const jeId = l => Object.fromEntries(l.filter(Boolean).map(x => [x.id, x]));
export function pruefe(roh) {
  roh = objekt(roh);
  const gruppen = (Array.isArray(roh.gruppen) ? roh.gruppen : []).map(objekt).filter(g => typeof g.id === 'string' && codeAus(g.id) === g.id && kennung(g.ich)).map(g => ({
    id: g.id, name: text(g.name, 60) || 'Gruppe', gruender: g.gruender === true, uid: text(g.uid, 200), ich: g.ich,
    personen: Object.fromEntries(Object.entries(objekt(g.personen)).filter(([p, x]) => kennung(p) && text(x?.name, 40).trim()).map(([p, x]) => [p, { name: text(x.name, 40), ...(x.weg ? { weg: true } : {}) }])),
    eintraege: jeId((Array.isArray(g.eintraege) ? g.eintraege : []).map(eintrag)), anteile: jeId((Array.isArray(g.anteile) ? g.anteile : []).map(anteil)), geloescht: (Array.isArray(g.geloescht) ? g.geloescht : []).filter(kennung) })).filter(g => g.personen[g.ich]);
  return { gruppen, geldorte: Object.fromEntries(Object.entries(objekt(roh.geldorte)).filter(([id, p]) => fotoId(id) && punkt(p)).map(([id, p]) => [id, punkt(p)])) };
}

/* Was auf dem Handy steht, gewinnt immer. Aus der Sicherung kommt nur, was fehlt. Gelöschtes bleibt gelöscht.
   nachsenden: erst nach einem vollen Abgleich senden, und nur, was der Server nicht kennt. Sonst würde ein alter Stand einen neueren überschreiben. */
export function fuehreZusammen(neu, da, uid) {
  const g = da ? structuredClone(da) : { id: neu.id, name: neu.name, gruender: neu.gruender && !!uid && neu.uid === uid, ich: neu.ich, personen: {}, eintraege: {}, geloescht: neu.geloescht };
  let dazu = 0, ergaenzt = 0, fremd = 0; const weg = new Set(g.geloescht || []);
  for (const [p, x] of Object.entries(neu.personen)) if (!g.personen[p]) g.personen[p] = { ...x, nachsenden: true };
  for (const e of Object.values(neu.eintraege)) {
    const x = g.eintraege[e.id];
    if (!x) {
      if (weg.has(e.id)) continue;
      if (e.privat && neu.ich !== g.ich) { if (!e.weg) fremd++; continue; }
      g.eintraege[e.id] = { ...e, ...(!e.privat && e.autor === g.ich ? { nachsenden: true } : {}) }; if (!e.weg) dazu++;
    } else if (!x.weg) {
      const mehr = {}; if (!x.fotos?.length && e.fotos) mehr.fotos = e.fotos; if (x.lat == null && e.lat != null) Object.assign(mehr, { lat: e.lat, lon: e.lon }, e.genau != null ? { genau: e.genau } : {}); if (!x.quelle && e.quelle) mehr.quelle = e.quelle; if (x.karte == null && e.karte) Object.assign(mehr, { karte: true }, e.abbuchung === cent(x) ? { abbuchung: e.abbuchung } : {});
      if (Object.keys(mehr).length) { Object.assign(x, mehr); ergaenzt++; }
    }
  }
  for (const a of Object.values(neu.anteile)) if (!g.anteile?.[a.id]) (g.anteile ||= {})[a.id] = a;
  g.seit = {};
  return { g, neu: !da, dazu, ergaenzt, fremd };
}
/* Nach dem vollen Abgleich: Vom Server Bekanntes ist da schon ersetzt. Was noch die Marke trägt, fehlt dort. */
export function sendeFehlendes(g) {
  let n = 0; for (const x of [...Object.values(g.eintraege), ...Object.values(g.personen)]) if (x.nachsenden) { delete x.nachsenden; x.offen = (x.offen || 0) + 1; n++; }
  return n;
}
