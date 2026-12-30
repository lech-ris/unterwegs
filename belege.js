// Fotos zu Ausgaben: liegen nur auf diesem Handy, getrennt von den Fotos der eigenen Orte. Ohne Oberfläche.
let offen;
const db = () => offen ||= new Promise((ok, no) => {
  const r = indexedDB.open('unterwegs-belege', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => { r.result.onclose = () => { offen = null; }; ok(r.result); }; r.onerror = () => { offen = null; no(r.error); };
});
const lauf = async (art, f) => { const t = (await db()).transaction('f', art); return new Promise((ok, no) => { const r = f(t.objectStore('f')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); };
export const neueId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const sichere = (id, blob) => lauf('readwrite', s => s.put(blob, id));
export const ids = () => lauf('readonly', s => s.getAllKeys());
/* Ein Foto nach Kennung. Mit rk- davor stammt es aus der Reisekasse. */
export const bild = async id => await hole(id).catch(() => null) || (id.startsWith('rk-') ? (await ausReisekasse([id.slice(3)]))[0] : null) || null;
/* Alle oder keines */
export const sichereAlle = l => lauf('readwrite', s => { for (const [id, blob] of l) s.put(blob, id); });
export const hole = id => lauf('readonly', s => s.get(id));
/* Fotos ohne Ausgabe entfernen. Einen Tag Schonfrist, falls die App zweimal offen ist. */
export async function raeumeAuf(benutzt) {
  const alt = (await ids()).filter(id => !benutzt.has(id) && Date.now() - parseInt(id.slice(0, 8), 36) > 864e5);
  if (alt.length) await lauf('readwrite', s => { for (const id of alt) s.delete(id); });
  return alt.length;
}
/* Belege der Reisekasse, nur lesend. Gibt es deren Speicher nicht, darf er hier nicht entstehen: Sonst fehlt der Reisekasse später ihr Fach. */
export const ausReisekasse = ids => new Promise(ok => {
  const r = indexedDB.open('reisekasse-fotos'); r.onupgradeneeded = () => r.transaction.abort(); r.onerror = () => ok([]);
  r.onsuccess = () => {
    const d = r.result; if (!d.objectStoreNames.contains('p')) { d.close(); return ok([]); }
    const t = d.transaction('p', 'readonly'), l = ids.map(id => t.objectStore('p').get(id)); d.onversionchange = () => d.close();
    t.oncomplete = () => { d.close(); ok(l.map(x => x.result).filter(b => b instanceof Blob)); }; t.onerror = t.onabort = () => { d.close(); ok([]); };
  };
});
