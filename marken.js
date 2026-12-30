// Eigene Orte: Speicher in IndexedDB, Sicherungsdatei, Import aus Google Takeout. Ohne Oberfläche, die steht in app.js.
export const ARTEN = {
  essen: { name: 'Restaurant', bild: '🍜', farbe: '#d1336b' },
  cafe: { name: 'Café, Bar', bild: '☕', farbe: '#8a5a2b' },
  shop: { name: 'Shop', bild: '🛍️', farbe: '#7a3fd0' },
  sehen: { name: 'Sehenswert', bild: '🏛️', farbe: '#d86a00' },
  hotel: { name: 'Hotel', bild: '🏨', farbe: '#1f62c9' },
  sonst: { name: 'Sonstiges', bild: '📍', farbe: '#0b7a6b' },
};

/* Unterkunft: so eingeordnet oder selbst angelegt und so benannt. Aus Google geholte Orte (Kennung g…) zählen nur mit Einordnung. */
export const istHotel = o => o.art === 'hotel' || o.art === 'sonst' && !o.id.startsWith('g') && /hotel|hostel|guest ?house|unterkunft/i.test(o.name);
/* Genau eins ist aktuell: das gewählte, sonst das zuletzt angelegte. 'keins' heißt, das Hotel ist nur als Standort gespeichert. */
export function aktuellesHotel(l, gewaehlt) {
  const h = l.filter(istHotel); if (gewaehlt === 'keins') return null;
  return h.find(o => o.id === gewaehlt) || h.reduce((a, b) => !a || b.am > a.am ? b : a, null);
}

/* Speicher */
let offen;
const db = () => offen ||= new Promise((ok, no) => {
  const r = indexedDB.open('unterwegs-orte', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('orte', { keyPath: 'id' }); r.result.createObjectStore('fotos', { keyPath: 'id' }); };
  r.onsuccess = () => { r.result.onclose = () => { offen = null; }; ok(r.result); }; r.onerror = () => { offen = null; no(r.error); };
});
const lauf = async (stores, art, f) => {
  const t = (await db()).transaction(stores, art);
  return new Promise((ok, no) => { const r = f(t); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); });
};
export const alle = () => lauf('orte', 'readonly', t => t.objectStore('orte').getAll());
export const sichere = (...l) => lauf('orte', 'readwrite', t => { for (const o of l) t.objectStore('orte').put(o); });
export const foto = id => lauf('fotos', 'readonly', t => t.objectStore('fotos').get(id)).then(x => x?.blob);
/* Ort und Fotos immer zusammen schreiben, damit nie eines ohne das andere bleibt */
export const sichereMitFotos = (l, fotos) => lauf(['orte', 'fotos'], 'readwrite', t => { for (const o of l) t.objectStore('orte').put(o); for (const f of fotos) t.objectStore('fotos').put(f); });
export const entferne = l => lauf(['orte', 'fotos'], 'readwrite', t => { for (const o of l) { t.objectStore('orte').delete(o.id); for (const f of o.fotos) t.objectStore('fotos').delete(f); } });
export const ohneFoto = (o, id) => lauf(['orte', 'fotos'], 'readwrite', t => { t.objectStore('orte').put(o); t.objectStore('fotos').delete(id); });
export const neueId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/* Koordinaten aus Text oder Google-Link. Kurzlinks (maps.app.goo.gl) enthalten keine. */
export function punktAus(t) {
  let s = String(t || ''); try { s = decodeURIComponent(s); } catch { /* bleibt wie es ist */ }
  const z = '(-?\\d{1,3}\\.\\d+)', m = s.match(new RegExp(`!3d${z}!4d${z}`)) || s.match(new RegExp(`${z}\\s*,\\s*\\+?${z}`));
  if (!m) return null;
  const lat = +m[1], lon = +m[2];
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && (lat || lon) ? { lat: +lat.toFixed(6), lon: +lon.toFixed(6) } : null;
}

const text = (s, n) => typeof s === 'string' ? s.trim().slice(0, n) : '';
const link = s => /^https?:\/\//i.test(s || '') ? s.slice(0, 1000) : '';
/* Dateien kommen auch von anderen: nur bekannte Felder in erwarteter Form übernehmen */
export function pruefe(o) {
  const lat = typeof o.lat === 'number' ? o.lat : NaN, lon = typeof o.lon === 'number' ? o.lon : NaN;
  const da = Math.abs(lat) <= 90 && Math.abs(lon) <= 180, kennung = x => typeof x === 'string' && /^[\w-]{1,60}$/.test(x);
  return {
    id: kennung(o.id) ? o.id : neueId(), name: text(o.name, 200) || 'Ohne Namen', art: Object.hasOwn(ARTEN, o.art) ? o.art : 'sonst',
    notiz: text(o.notiz, 5000), liste: text(o.liste, 80) || 'Ohne Liste', url: link(o.url), lat: da ? lat : null, lon: da ? lon : null,
    fotos: Array.isArray(o.fotos) ? o.fotos.filter(kennung).slice(0, 50) : [], bild: /^data:image\/(jpeg|png|webp);base64,[\w+/=]+$/.test(o.bild || '') && o.bild.length < 60000 ? o.bild : '',
    am: Number.isFinite(o.am) ? o.am : Date.now(), geaendert: Number.isFinite(o.geaendert) ? o.geaendert : 0,
  };
}

/* Google Takeout */
const kurz = s => { let a = 5381, b = 52711; for (const c of s) { a = (a * 33 ^ c.codePointAt(0)) >>> 0; b = (b * 31 + c.codePointAt(0)) >>> 0; } return 'g' + a.toString(36) + b.toString(36); };
const landName = c => { try { return new Intl.DisplayNames(['de'], { type: 'region' }).of(c.toUpperCase()); } catch { return ''; } };
/* listeFuer(punkt): Name der App-Stadt, wenn der Ort dort liegt, sonst leer */
export function ausGoogle(j, listeFuer = () => '') {
  const l = [];
  for (const f of j.features || []) {
    const p = f.properties || {}, q = [p.location ?? p.Location ?? {}].flat()[0] || {};
    if (Object.keys(p).some(k => /^(five_star_rating|review_text)/.test(k))) continue; // Rezensionen liegen im selben Ordner
    const url = link(p.google_maps_url || p['Google Maps URL']), [lon, lat] = f.geometry?.coordinates || [];
    const geo = q['Geo Coordinates'], ort = Number.isFinite(lat) && Number.isFinite(lon) && (lat || lon) ? { lat, lon } : geo && +geo.Latitude ? { lat: +geo.Latitude, lon: +geo.Longitude } : punktAus(url);
    const name = q.name || q['Business Name'] || p.Title || p.title || q.address || q.Address || (ort ? 'Markierter Ort' : '');
    if (!name) continue;
    const am = Date.parse(p.date || p.Published || '') || Date.now();
    l.push(pruefe({ id: kurz(url || name + (ort ? ort.lat + ',' + ort.lon : '')), name, notiz: [p.Comment || p.comment, q.address || q.Address].filter(x => x && x !== name).join('\n'), liste: ort && listeFuer(ort) || landName(q.country_code || q['Country Code'] || '') || 'Ohne Land', url, ...ort, am, geaendert: am }));
  }
  return l;
}
export function csv(t) {
  const z = [[]]; let f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c !== '"') f += c; else if (t[i + 1] === '"') { f += c; i++; } else q = false; }
    else if (c === '"') q = true;
    else if (c === ',' || c === '\n') { z.at(-1).push(f); f = ''; if (c === '\n') z.push([]); }
    else if (c !== '\r') f += c;
  }
  z.at(-1).push(f); return z;
}
/* Eigene Google-Listen: eine CSV je Liste, meist ohne Koordinaten. Spaltennamen hängen von der Kontosprache ab. */
export function ausCsv(t, liste) {
  const l = [];
  for (const r of csv(t.replace(/^\uFEFF/, ''))) {
    const i = r.findIndex(x => /^https?:\/\/(www\.)?(google\.[a-z.]+\/maps|maps\.google\.|maps\.app\.goo\.gl|goo\.gl\/maps)/i.test(x)); if (i < 1) continue;
    const p = punktAus(r[i]);
    l.push(pruefe({ id: kurz(liste + r[i] + r[0]), name: r[0] || 'Markierter Ort', notiz: [i > 1 ? r[1] : '', r.at(-1) !== r[i] ? r.at(-1) : ''].filter(Boolean).join('\n'), liste, url: r[i], ...p, geaendert: Date.now() }));
  }
  return l;
}

/* ZIP direkt lesen, damit man den Google-Export am Handy nicht entpacken muss */
export async function zip(datei, passt) {
  const teil = async (a, b) => new DataView(await datei.slice(a, b).arrayBuffer()), ab = Math.max(0, datei.size - 65557), e = await teil(ab, datei.size);
  let i = e.byteLength - 22; while (i >= 0 && e.getUint32(i, true) !== 0x06054b50) i--;
  if (i < 0) throw new Error('ZIP nicht lesbar');
  const n = e.getUint16(i + 10, true), start = e.getUint32(i + 16, true), v = await teil(start, start + e.getUint32(i + 12, true)), l = [];
  for (let k = 0, p = 0; k < n && p + 46 <= v.byteLength; k++) {
    const nl = v.getUint16(p + 28, true), name = new TextDecoder().decode(new Uint8Array(v.buffer, p + 46, nl)), art = v.getUint16(p + 10, true), gr = v.getUint32(p + 20, true), kopf = v.getUint32(p + 42, true);
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    if (!passt(name) || gr > 1e8) continue;
    const h = await teil(kopf, kopf + 30), a = kopf + 30 + h.getUint16(26, true) + h.getUint16(28, true), roh = datei.slice(a, a + gr);
    l.push({ name: name.split('/').pop(), text: await new Response(art === 8 ? roh.stream().pipeThrough(new DecompressionStream('deflate-raw')) : roh).text() });
  }
  return l;
}

/* Sicherung */
const b64 = blob => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(r.error); r.readAsDataURL(blob); });
/* kasse: { daten, fotos: { Kennung: Lesefunktion } }, nur bei „Alles sichern“ */
export async function sicherung(l, notizen, kasse) {
  // In Stücken bauen: viele Fotos als ein einziger Text sprengen am Handy den Speicher
  const teile = ['{"app":"unterwegs-orte","v":1,"am":' + Date.now() + (notizen ? ',"notizen":' + JSON.stringify(notizen) : '') + ',"orte":', JSON.stringify(l), ',"fotos":{']; let erst = true;
  for (const o of l) for (const f of o.fotos) { const b = await foto(f); if (b) { teile.push((erst ? '' : ',') + JSON.stringify(f) + ':', new Blob([JSON.stringify(await b64(b))])); erst = false; } }
  teile.push('}');
  if (kasse) {
    teile.push(',"kasse":' + JSON.stringify(kasse.daten) + ',"belege":{'); erst = true;
    for (const [id, lies] of Object.entries(kasse.fotos)) { const b = await lies(); if (b) { teile.push((erst ? '' : ',') + JSON.stringify(id) + ':', new Blob([JSON.stringify(await b64(b))])); erst = false; } }
    teile.push('}');
  }
  return new Blob([...teile, '}'], { type: 'application/json' });
}
const ausB64 = s => { const m = /^data:(image\/(?:jpeg|png|webp));base64,([\w+/=]+)$/.exec(s); if (!m) return null; try { return new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: m[1] }); } catch { return null; } };

export async function liesDatei(datei, listeFuer) {
  const kopf = new Uint8Array(await datei.slice(0, 2).arrayBuffer()), istZip = kopf[0] === 0x50 && kopf[1] === 0x4b;
  const dateien = istZip ? await zip(datei, n => /\.(json|csv)$/i.test(n)) : [{ name: datei.name, text: await datei.text() }];
  const orte = [], fotos = [], notizen = [], belege = new Map(); let eigene = false, kasse = null;
  for (const { name, text: t } of dateien) {
    let j; try { j = JSON.parse(t); } catch { j = null; }
    if (j?.app === 'unterwegs-orte' && Array.isArray(j.orte)) {
      if (j.kasse) { kasse = j.kasse; for (const [id, x] of Object.entries(j.belege || {})) { const b = typeof x === 'string' && ausB64(x); if (b) belege.set(id, b); } } // geprüft in kassensicherung.js
      eigene = true; if (Array.isArray(j.notizen)) notizen.push(...j.notizen); // geprüft in notizen.js
      for (const roh of j.orte) { const o = pruefe(roh || {}); o.fotos = o.fotos.filter(id => { const blob = Object.hasOwn(j.fotos || {}, id) && ausB64(j.fotos[id]); if (blob) fotos.push({ id, blob }); return blob; }); orte.push(o); }
    } else if (Array.isArray(j?.features)) orte.push(...ausGoogle(j, listeFuer));
    else if (!j && /\.csv$/i.test(name)) orte.push(...ausCsv(t, name.replace(/\.csv$/i, '')));
  }
  return { orte: [...new Map(orte.map(o => [o.id, o])).values()], fotos, notizen, eigene, kasse, belege };
}
/* Eigene Sicherung: neuerer Stand gewinnt. Google: Vorhandenes bleibt, damit Bearbeitetes nicht überschrieben wird. */
export const zuUebernehmen = (neu, da, eigene) => { const m = new Map(da.map(o => [o.id, o])); return neu.filter(o => !m.has(o.id) || eigene && o.geaendert > m.get(o.id).geaendert); };
