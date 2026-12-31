// Die App-Dateien liegen in IndexedDB statt im Cache-Speicher: Das Fahrtenbuch auf
// derselben Adresse löscht bei jedem Update alle fremden Caches.
// Neue Stadt oder neues Land: Datendatei hier ergänzen, sonst fehlt sie offline.
const FILES = ['./', 'app.css', 'app.js', 'route.js', 'umstieg.js', 'marken.js', 'kasse.js', 'kassenbuch.js', 'belege.js', 'kassensicherung.js', 'gruppe.js', 'wolke.js', 'firebase-config.js', 'hilfe.js', 'notizen.js', 'sprache.js', 'bilder.json', 'laender/thailand.json', 'lizenzen/noto-emoji.txt', 'manifest.webmanifest', 'kasse/', 'kasse/manifest.webmanifest', 'kasse/icon-96.png', 'kasse/icon-192.png', 'kasse/icon-512.png', 'icon-192.png', 'icon-512.png', 'staedte/liste.json', 'staedte/bangkok.json', 'staedte/bangkok-karte.json'];
const abs = f => new URL(f, self.registration.scope).href;
const db = () => new Promise((ok, no) => {
  const r = indexedDB.open('unterwegs-shell', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('f');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
const tun = (d, art, f) => new Promise((ok, no) => { const t = d.transaction('f', art), r = f(t.objectStore('f')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); });
const summe = async b => [...new Uint8Array(await crypto.subtle.digest('SHA-256', b))].slice(0, 8).map(x => x.toString(16).padStart(2, '0')).join('');
const VERSION = abs('version.json'), VORRAT = 'vorrat:';
// version.json nennt je Datei die Prüfsumme (erzeugt von version.mjs). Geladen wird nur, was sich geändert hat.
// Fertige Dateien warten im Vorrat, auch über Abbrüche hinweg. Getauscht wird erst, wenn alles da ist:
// So passen Programm und Daten immer zusammen.
async function hole(f, wie) {
  for (let n = 0; ; n++) try {
    const r = await fetch(abs(f) + '?v=' + wie, { cache: 'no-store', signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(f + ' ' + r.status);
    return { type: r.headers.get('content-type') || '', buf: await r.arrayBuffer() };
  } catch (e) { if (n > 1) throw e; await new Promise(ok => setTimeout(ok, 1500 * (n + 1))); }
}
async function aktualisiere() {
  const v = await hole('version.json', Date.now()), { dateien } = JSON.parse(new TextDecoder().decode(v.buf)), d = await db();
  try {
    const neu = [];
    const l = await Promise.allSettled(FILES.map(async f => {
      const k = abs(f), soll = dateien[f], da = await tun(d, 'readonly', s => s.get(k));
      if (da && await summe(da.buf) === soll) return;
      const vor = await tun(d, 'readonly', s => s.get(VORRAT + k));
      if (!vor || await summe(vor.buf) !== soll) {
        const x = await hole(f, soll);
        if (await summe(x.buf) !== soll) throw new Error(f + ' passt nicht zur Version');
        await tun(d, 'readwrite', s => s.put(x, VORRAT + k));
      }
      neu.push(k);
    }));
    const fehler = l.find(x => x.status === 'rejected'); if (fehler) throw fehler.reason;
    await tun(d, 'readwrite', s => {
      for (const k of neu) { const r = s.get(VORRAT + k); r.onsuccess = () => { s.put(r.result, k); s.delete(VORRAT + k); }; }
      s.put(v, VERSION);
    });
  } finally { d.close(); }
}
let lauf = null;
const ladeAlles = () => lauf ??= aktualisiere().finally(() => { lauf = null; });
const stand = async () => { const r = await hol(VERSION).catch(() => null); return r ? (await r.json()).am : null; };
async function hol(k) {
  const d = await db();
  const v = await new Promise((ok, no) => { const r = d.transaction('f').objectStore('f').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  d.close();
  return v && new Response(v.buf, { headers: { 'content-type': v.type } });
}
// Beim ersten Mal wartet die Installation auf alle Dateien, später übernimmt der neue Dienst sofort und lädt danach
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(hol(abs('app.js')).then(r => { if (!r) return ladeAlles(); ladeAlles().catch(() => {}); })); });
// Die App fragt nach einem Update und vergleicht den gespeicherten Stand mit ihrem eigenen
self.addEventListener('message', e => { if (e.data === 'suche') e.waitUntil(ladeAlles().then(() => true, () => false).then(async ok => e.source.postMessage({ ok, am: await stand() }))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url), nav = e.request.mode === 'navigate', ziel = u.origin + u.pathname, k = nav && ziel !== abs('kasse/') ? abs('./') : ziel;
  if (nav && ![abs('./'), abs('index.html'), abs('kasse/')].includes(ziel)) return;
  if (k !== VERSION && !FILES.some(f => abs(f) === k)) return;
  e.respondWith(hol(k).catch(() => null).then(r => r || fetch(e.request)));
  // Sofort aus dem Speicher; aufgefrischt wird im Hintergrund, die App bietet das Update dann an
  if (nav) e.waitUntil(new Promise(ok => setTimeout(ok, 1500)).then(ladeAlles).catch(() => {}));
});
