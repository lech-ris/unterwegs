// Ausgaben aus der Reisekasse (gleiche Adresse, gleicher Browser). Hier wird nur gelesen: Die Reisekasse bleibt der einzige Ort zum Eintragen.
const zahl = x => typeof x === 'number' && Number.isFinite(x);
const punkt = p => p && zahl(p.lat) && zahl(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 ? { lat: p.lat, lon: p.lon } : null;

/* text: Inhalt von reisekasse:items. orte: hier korrigierte Orte je Ausgabe. Geldwechsel und Gelöschtes zählen nicht. */
export function ausgaben(text, orte = {}) {
  let l; try { l = JSON.parse(text); } catch { return []; }
  if (!Array.isArray(l)) return [];
  return l.filter(r => r && typeof r.id === 'string' && !r.gone && !r.x && zahl(r.amt) && /^\d{4}-\d\d-\d\d$/.test(r.d)).map(r => {
    const neu = Object.hasOwn(orte, r.id) ? punkt(orte[r.id]) : null, p = neu || punkt(r.pos);
    return { id: r.id, tag: r.d, zeit: String(r.t || ''), betrag: r.amt, waehrung: String(r.cur || ''), kurs: r.rate > 0 ? r.rate : null, art: String(r.cat || 'Sonstiges'), notiz: String(r.note || ''),
      lat: p?.lat ?? null, lon: p?.lon ?? null, korrigiert: !!neu, genau: !neu && p && zahl(r.pos.acc) ? r.pos.acc : null, fotos: Array.isArray(r.pics) ? r.pics.filter(x => typeof x === 'string').map(x => 'rk-' + x) : [] };
  }).sort((a, b) => (b.tag + b.zeit).localeCompare(a.tag + a.zeit));
}
/* Kennungen der Belegfotos einer Ausgabe der Reisekasse */
export function belegIds(text, id) {
  let l; try { l = JSON.parse(text); } catch { return []; }
  const p = Array.isArray(l) && l.find(r => r?.id === id)?.pics; return Array.isArray(p) ? p.filter(x => typeof x === 'string') : [];
}
/* Geldwechsel aus der Reisekasse, Beträge in Hundertsteln */
export function geldwechsel(text) {
  let l; try { l = JSON.parse(text); } catch { return []; }
  return (Array.isArray(l) ? l : []).filter(r => r && r.x && !r.gone && typeof r.id === 'string' && r.amt > 0 && r.eurIn > 0 && zahl(r.amt) && zahl(r.eurIn) && /^\d{4}-\d\d-\d\d$/.test(r.d))
    .map(r => ({ id: r.id, tag: r.d, zeit: String(r.t || ''), betrag: Math.round(r.amt * 100), eur: Math.round(r.eurIn * 100), waehrung: String(r.cur || 'THB'), kurs: r.amt / r.eurIn }));
}
export const inEuro = (a, kurs) => a.euro != null ? a.euro : a.waehrung === 'EUR' ? a.betrag : a.kurs || kurs ? a.betrag / (a.kurs || kurs) : null;
/* Ohne Kurs lässt sich nicht umrechnen: diese Ausgaben fehlen in der Summe und werden gezählt */
export function summe(l, kurs) {
  let euro = 0, ohneKurs = 0;
  for (const a of l) { const e = inEuro(a, kurs); if (e == null) ohneKurs++; else euro += e; }
  return { euro, ohneKurs };
}
export const waehle = (l, { tag = '', art = '' } = {}) => l.filter(a => (!tag || a.tag === tag) && (!art || a.art === art));
/* l: [{ a, x, y }] in Bildpunkten. Was näher als abstand liegt, wird eine Summe. */
export function gruppen(l, abstand = 46) {
  const g = [];
  for (const { a, x, y } of l) {
    const da = g.find(k => Math.abs(k.x - x) < abstand && Math.abs(k.y - y) < abstand * .7);
    if (da) { const n = da.l.push(a); da.x += (x - da.x) / n; da.y += (y - da.y) / n; } else g.push({ x, y, l: [a] });
  }
  return g;
}
