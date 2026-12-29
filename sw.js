// Die App-Dateien liegen in IndexedDB statt im Cache-Speicher: Das Fahrtenbuch auf
// derselben Adresse löscht bei jedem Update alle fremden Caches.
// Neue Stadt oder neues Land: Datendatei hier ergänzen, sonst fehlt sie offline.
const FILES = ['./', 'app.css', 'app.js', 'route.js', 'marken.js', 'kasse.js', 'kassenbuch.js', 'gruppe.js', 'wolke.js', 'firebase-config.js', 'hilfe.js', 'notizen.js', 'sprache.js', 'bilder.json', 'laender/thailand.json', 'lizenzen/noto-emoji.txt', 'manifest.webmanifest', 'kasse/', 'kasse/manifest.webmanifest', 'kasse/icon-96.png', 'kasse/icon-192.png', 'kasse/icon-512.png', 'icon-192.png', 'icon-512.png', 'staedte/liste.json', 'staedte/bangkok.json', 'staedte/bangkok-karte.json'];
const abs = f => new URL(f, self.registration.scope).href;
const db = () => new Promise((ok, no) => {
  const r = indexedDB.open('unterwegs-shell', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('f');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
// Alles oder nichts: So passen Programm und Daten immer zusammen.
async function ladeAlles() {
  const l = await Promise.all(FILES.map(async f => {
    const r = await fetch(abs(f), { cache: 'no-cache' });
    if (!r.ok) throw new Error(f + ' ' + r.status);
    return [abs(f), { type: r.headers.get('content-type') || '', am: r.headers.get('last-modified') || '', buf: await r.arrayBuffer() }];
  }));
  const d = await db();
  const alt = await new Promise(ok => { const s = d.transaction('f').objectStore('f'), a = new Map(), r = s.openCursor(); r.onsuccess = () => { const c = r.result; if (c) { a.set(c.key, c.value.buf); c.continue(); } else ok(a); }; r.onerror = () => ok(a); });
  const neu = alt.size > 0 && l.some(([k, v]) => !alt.has(k) || !gleich(alt.get(k), v.buf));
  await new Promise((ok, no) => { const t = d.transaction('f', 'readwrite'); for (const [k, v] of l) t.objectStore('f').put(v, k); t.oncomplete = ok; t.onerror = () => no(t.error); });
  d.close();
  if (neu) await melde('neu');
  return neu;
}
const gleich = (a, b) => { if (a.byteLength !== b.byteLength) return false; const x = new Uint8Array(a), y = new Uint8Array(b); return x.every((v, i) => v === y[i]); };
const melde = async t => { for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) c.postMessage(t); };
self.addEventListener('message', e => { if (e.data === 'suche') e.waitUntil(ladeAlles().then(n => n || e.source.postMessage('gleich')).catch(() => e.source.postMessage('fehler'))); });
async function hol(k) {
  const d = await db();
  const v = await new Promise((ok, no) => { const r = d.transaction('f').objectStore('f').get(k); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  d.close();
  return v && new Response(v.buf, { headers: { 'content-type': v.type, ...v.am && { 'last-modified': v.am } } });
}
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(ladeAlles()); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url), nav = e.request.mode === 'navigate', ziel = u.origin + u.pathname, k = nav && ziel !== abs('kasse/') ? abs('./') : ziel;
  if (nav && ![abs('./'), abs('index.html'), abs('kasse/')].includes(ziel)) return;
  if (!FILES.some(f => abs(f) === k)) return;
  e.respondWith(hol(k).catch(() => null).then(r => r || fetch(e.request)));
  // Sofort aus dem Speicher; nach dem Start im Hintergrund auffrischen, gilt ab dem nächsten Öffnen
  if (nav) e.waitUntil(new Promise(ok => setTimeout(ok, 4000)).then(ladeAlles).catch(() => {}));
});
