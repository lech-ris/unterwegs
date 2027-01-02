import * as M from './marken.js';
import * as G from './kasse.js';
import { kassenbuch } from './kassenbuch.js';
import firebase from './firebase-config.js';
import { meter, peilung, hatOrt, nahe, aufWasser, abfahrten, bootsweg, verlauf, etappen, nummer, ticketBis, uhr, netz, ort, routen } from './route.js';
import { umstieg, gleisText, zugang, lage } from './umstieg.js';
import { hilfe } from './hilfe.js';
import * as Z from './notizen.js';
import { bild as belegBild } from './belege.js';

const $ = i => document.getElementById(i), K = 'unterwegs:';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const lies = (k, d) => { try { return JSON.parse(localStorage.getItem(K + k)) ?? d; } catch { return d; } };
const merke = (k, v) => { try { localStorage.setItem(K + k, JSON.stringify(v)); } catch { toast('Speichern nicht möglich'); } };
let tT; const toast = t => { $('toast').textContent = t; $('toast').classList.remove('hide'); clearTimeout(tT); tT = setTimeout(() => $('toast').classList.add('hide'), Math.max(2600, t.length * 75)); };

let stadt, H, B, N, staedte = [], pos = null, gpsFehler = '', norden = null;
let ziel = null, start = null, wann = null, liste = [], wahl = 0, gewaehlt = null, schritt = 0, suchFuer = 'ziel', ansicht = 'vStart';
const personen = () => lies('personen', 4);
const sk = k => stadt.id + ':' + k; // je Stadt eigene Merkliste

/* Zahlen */
const m = x => x < 950 ? Math.max(10, Math.round(x / 10) * 10) + ' m' : (x / 1000).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' km';
const minuten = x => 'ca. ' + (x < 10 ? Math.max(1, Math.round(x)) : Math.ceil(x / 5) * 5) + ' Min.';
const hhmm = x => String(Math.floor(x / 60) % 24).padStart(2, '0') + ':' + String(Math.round(x) % 60).padStart(2, '0');
function geld(p, n = 1) {
  if (!p || p.drin) return '';
  const w = stadt.waehrung.zeichen, z = x => (x * n).toLocaleString('de-DE');
  if (p.offen && !p.bis) return 'Preis vor Ort';
  if (!p.bis) return p.bord ? '+ 0 ' + w : 'kostenlos';
  return (p.bord ? '+ ' : '') + (p.offen ? 'ab ' : p.ca ? 'ca. ' : '') + (p.von === p.bis ? z(p.bis) : z(p.von) + ' bis ' + z(p.bis)) + ' ' + w;
}
const euro = b => { const k = lies('kurs:' + stadt.waehrung.code, null); return k && b ? ' · ' + (b / k.rate).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €' : ''; };
const farben = h => [...new Set(Object.values(stadt.linien).filter(l => l.art === 'bahn' && l.halte.some(x => x[0] === h.id)).map(l => l.farbe))];
const nr = (h, linie) => { const t = nummer(stadt, h, linie); return t ? ` <span class="nr">${esc(t)}</span>` : ''; };
const haltName = h => (h.art === 'boot' ? 'Anleger ' : h.art === 'bahn' ? 'Station ' : '') + h.name;
const himmel = g => ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'][Math.round(g / 45) % 8];
const nachH = g => g == null ? '' : 'nach ' + himmel(g), gross = t => t && t[0].toUpperCase() + t.slice(1);
/* Pfeil: mit Kompass in echter Richtung, sonst mit Norden oben und Himmelsrichtung als Text */
const pfeil = g => `<button class="pfeil" data-kompass aria-label="Richtung ${himmel(g)}"><svg viewBox="0 0 24 24" style="transform:rotate(${norden == null ? g : g - norden}deg)"><path d="M12 2l7 19-7-4-7 4z"/></svg><small>${norden == null ? himmel(g) : ''}</small></button>`;

/* Ansichten */
function zeige(v) {
  ansicht = v;
  for (const e of document.querySelectorAll('main')) e.classList.toggle('hide', e.id !== v);
  for (const b of $('fuss').children) b.classList.toggle('an', b.dataset.v === (H && (H.titel(v) || Notiz.titel(v) || v === 'vMehr' || v === 'vPlan') ? 'vHilfe' : B?.titel(v) ? 'vKasse' : v === 'vRoute' ? 'vStart' : v));
  $('zurueck').classList.toggle('hide', v === 'vStart');
  $('titel').textContent = v === 'vRoute' ? ziel.name : v === 'vMehr' ? 'Einstellungen' : v === 'vPlan' ? 'Fahrpläne' : v === 'vMarke' ? 'Mein Ort' : v === 'vOrte' ? 'Meine Orte' : v === 'vSuche' ? (suchFuer === 'start' ? 'Start wählen' : suchFuer === 'hotel' ? 'Halt beim Hotel' : 'Wohin?') : H?.titel(v) || Notiz.titel(v) || B?.titel(v) || stadt.name;
  scrollTo(0, 0);
  if (v === 'vStart') zeichneStart(); if (v === 'vKarte') zeichneKarte(); if (v !== 'vKarte') { setzen = null; if (!karteOffen || punkt) blattZu(); } if (v === 'vOrte') zeichneOrte(); if (v === 'vMarke') zeichneMarke(); if (v === 'vPlan') zeichnePlan(); if (v === 'vMehr') zeichneMehr(); H?.zeichne(v); Notiz.zeichne(v); B?.zeichne(v);
}
const geh = (v, neu = true) => { if (neu && v !== ansicht) history.pushState({ v }, ''); zeige(v); };
addEventListener('popstate', e => zeige(e.state?.v === 'vTafel' && !H?.gibt('vTafel') ? 'vHilfe' : !Notiz.gibt(e.state?.v) ? 'vNotizen' : e.state?.v === 'vMarke' && !marke() ? 'vOrte' : e.state?.v === 'vRoute' && !ziel ? 'vStart' : e.state?.v || 'vStart'));
$('zurueck').onclick = () => history.state?.v ? history.back() : zeige('vStart');
// „Start“ führt von anderen Reitern zurück zur offenen Route, von der Route zur Startseite
$('fuss').onclick = e => { const v = e.target.dataset.v; if (!v) return; if (v === 'vStart' && offen && ansicht !== 'vRoute' && ansicht !== 'vStart') zurRoute(); else geh(v); };

/* Hell und dunkel: folgt dem Handy, bis man selbst wählt */
const system = matchMedia('(prefers-color-scheme: light)');
function farbe() {
  const w = lies('farbe', 'auto'), hell = w === 'hell' || w !== 'dunkel' && system.matches;
  document.documentElement.dataset.farbe = hell ? 'hell' : 'dunkel';
  document.querySelector('meta[name=theme-color]').content = hell ? '#f4f5f6' : '#141517';
  $('farbe').setAttribute('aria-label', hell ? 'Dunkel anzeigen' : 'Hell anzeigen');
  $('farbe').innerHTML = hell ? '<svg viewBox="0 0 24 24"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/></svg>' : '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5"/></svg>';
}
$('farbe').onclick = () => { merke('farbe', document.documentElement.dataset.farbe === 'hell' ? 'dunkel' : 'hell'); farbe(); if (ansicht === 'vMehr') zeichneMehr(); };
system.addEventListener('change', farbe); farbe();

/* Vollbild: Browser erlauben es nur nach einem Tipp. Ist es gemerkt, reicht nach dem Start der erste Tipp irgendwo. */
const W = document.documentElement;
if (document.fullscreenEnabled) {
  $('voll').classList.remove('hide');
  const an = () => W.requestFullscreen({ navigationUI: 'hide' });
  $('voll').onclick = async () => {
    if (document.fullscreenElement) { merke('voll', false); return document.exitFullscreen(); }
    try { await an(); merke('voll', true); } catch { toast('Vollbild lässt dieser Browser hier nicht zu'); }
  };
  document.addEventListener('click', e => { if (lies('voll', false) && !document.fullscreenElement && !e.target.closest('#voll,a')) an().catch(() => {}); }, { once: true });
  document.addEventListener('fullscreenchange', () => { $('voll').setAttribute('aria-label', document.fullscreenElement ? 'Vollbild beenden' : 'Vollbild'); if (ansicht === 'vKarte') zeichneKarte(); });
}

/* Standort: läuft, solange die App sichtbar ist. Bleibt im Arbeitsspeicher. */
let wache = null, letzteRechnung = null;
function gpsAn() {
  if (wache != null) return;
  if (!navigator.geolocation || !isSecureContext) { gpsFehler = 'Dieser Browser gibt keinen Standort frei.'; return zeichneHier(); }
  wache = navigator.geolocation.watchPosition(p => {
    gpsFehler = ''; pos = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: p.timestamp, kurs: p.coords.speed > 1.5 && Number.isFinite(p.coords.heading) ? p.coords.heading : null };
    if (stadt) pos.wasser = aufWasser(stadt, pos);
    neuePosition();
  }, f => {
    if (f.code === 1) { gpsAus(); gpsFehler = 'Standort ist nicht freigegeben. Bitte in den Browser-Einstellungen für diese Seite erlauben, dann hier tippen.'; }
    else gpsFehler = 'Noch kein GPS-Empfang. Im Freien geht es schneller.';
    zeichneHier();
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
function gpsAus() { if (wache != null) navigator.geolocation.clearWatch(wache); wache = null; }
document.addEventListener('visibilitychange', () => { if (document.hidden) gpsAus(); else if (stadt) { gpsAn(); zeichneHier(); } });
setInterval(() => { if (stadt && !document.hidden) zeichneHier(); }, 15000);
function neuePosition() {
  B?.standort();
  if (ansicht === 'vStart') zeichneStart();
  if (ansicht === 'vRoute') {
    // Vor dem ersten Schritt neu rechnen, sobald man sich deutlich bewegt hat. Danach bleibt die Route stehen.
    if (!start && !schritt && (!letzteRechnung || meter(letzteRechnung, pos) > 150)) rechne(); else zeichneRoute();
  }
  if (ansicht === 'vKarte') ichAufKarte();
  if (ansicht === 'vHilfe') H?.standort();
}
const weitWeg = () => pos && meter(pos, { lat: stadt.mitte[0], lon: stadt.mitte[1] }) > 60000;

let kompassAn = false;
async function kompass(tipp) {
  if (kompassAn) return;
  const D = window.DeviceOrientationEvent; if (!D) return;
  if (D.requestPermission) { if (!tipp) return; try { if (await D.requestPermission() !== 'granted') return toast('Kompass nicht freigegeben'); } catch { return; } }
  kompassAn = true; let zuletzt = 0;
  const h = e => {
    const w = e.webkitCompassHeading ?? (e.absolute && e.alpha != null ? 360 - e.alpha : null);
    if (w == null) return;
    norden = (w + (screen.orientation?.angle || 0)) % 360;
    if (Date.now() - zuletzt > 250) { zuletzt = Date.now(); if (ansicht === 'vStart') zeichneHier(); if (ansicht === 'vRoute') zeichneRoute(); }
  };
  addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', h);
}
document.addEventListener('click', e => { if (e.target.closest('[data-kompass]')) { e.stopPropagation(); kompass(true); } }, true);

/* Start */
function zeichneStart() {
  const w = $('weiter'); w.classList.toggle('hide', !offen);
  if (offen) w.innerHTML = `<button class="haupt" data-weiter><small>Route fortsetzen</small>${esc(ziel.name)}</button><button data-verwerfen aria-label="Route verwerfen">×</button>`;
  zeichneHier(); zeichneZiele(); zeichneNahe(); }
/* Tafel am Anleger: was jetzt fährt, zuerst. Der Rest in einer Zeile. */
function bootsTafel(id) {
  const l = abfahrten(N, id, uhr(stadt)), name = x => stadt.linien[x.linie].name, da = l.filter(x => x.stand === 'jetzt' || x.stand === 'unklar'), spaet = {};
  for (const x of l.filter(x => x.stand === 'spaeter').sort((a, b) => a.ab - b.ab)) spaet[name(x) + (da.some(y => y.linie === x.linie) ? ' ' + (nachH(x.grad) || 'Richtung ' + stadt.halte[x.bis].name) : '')] ??= x.ab;
  return (da.map(x => { const t = stadt.linien[x.linie], z = stadt.halte[x.bis]; return `<div class="neben abfahrt"><span><i class="punkt" style="background:${t.farbe}"></i>${esc(t.name)}${x.grad == null ? '' : `<br><b>${gross(nachH(x.grad))}</b>`}<br><span class="mut">Richtung ${esc(z.name)}</span></span><span class="mut r">${tarifText(stadt.tarife[t.tarif])}<br>${x.stand === 'unklar' ? 'Zeiten unklar' : `alle ca. ${x.takt} Min.`}</span></div>`; }).join('') || '<p class="mut">Gerade fährt hier laut Plan kein Boot.</p>')
    + (Object.keys(spaet).length ? `<p class="mut">Später: ${Object.entries(spaet).slice(0, 3).map(([n, ab]) => `${esc(n)} ab ca. ${hhmm(ab)}`).join(', ')}</p>` : '');
}
let booteAuf = false; // startet zugeklappt, bleibt offen, bis man zutippt oder die App neu öffnet
function zeichneHier() {
  if (!stadt || ansicht !== 'vStart') return;
  const box = $('hier');
  if (!pos) { box.innerHTML = gpsFehler ? `<div class="warn">${esc(gpsFehler)}</div><div class="zeile"><button data-gps>Erneut versuchen</button></div>` : '<div class="mut">Standort wird bestimmt …</div><strong>Moment</strong>'; return; }
  if (weitWeg()) { box.innerHTML = `<div class="mut">Du bist gerade nicht in ${esc(stadt.name)}.</div><strong>Routen kannst du trotzdem planen</strong>`; return; }
  const L = nahe(stadt, pos, 12, 8000).filter(x => !x.drueben), n = pos.wasser ? L.find(x => x.h.art === 'boot') : L[0], steg = L.find(x => x.h.art === 'boot' && x.m <= (pos.wasser ? 3000 : 250)), alt = (Date.now() - pos.t) / 1000;
  const stand = alt < 20 ? 'gerade eben' : alt < 90 ? 'vor 1 Min.' : `vor ${Math.round(alt / 60)} Min.`;
  // Am Anleger klappt ein Tipp auf den Standort die Boote auf, zugeklappt verrät das nur der kleine Pfeil
  const wo = `<span class="mut">Du bist hier (± ${m(pos.acc)}, ${stand})</span>${n ? `<strong>${esc(n.h.name)}${nr(n.h)}</strong><span class="mut">${pos.wasser ? 'Du bist auf dem Fluss. Nächster Anleger' : n.h.art === 'boot' ? 'Bootsanleger' : 'Bahnstation'}, ${m(n.m)}${steg ? '' : ' Luftlinie'}${steg ? ' <span class="auf">Boote <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span>' : ''}</span>` : '<strong>Kein Halt in der Nähe</strong>'}`;
  box.innerHTML = `<div class="neben">${steg ? `<button class="wo" data-boote aria-expanded="${booteAuf}">${wo}</button>` : `<div class="wo">${wo}</div>`}${n ? pfeil(peilung(pos, n.h)) : ''}</div>${pos.acc > 200 ? '<div class="warn">Standort ist noch ungenau.</div>' : ''}${steg && booteAuf ? `<div class="boote">${steg.id === n.id ? '' : `<b>Boote ab ${esc(steg.h.name)}, ${m(steg.m)}</b>`}${bootsTafel(steg.id)}</div>` : ''}`;
}
$('hier').onclick = e => { if (e.target.closest('[data-boote]')) { booteAuf = !booteAuf; return zeichneHier(); } if (e.target.closest('[data-gps]')) { gpsAus(); gpsFehler = ''; gpsAn(); zeichneHier(); } };
function zeichneZiele() {
  const eigene = lies(sk('oft'), {}), oft = Object.entries(eigene).filter(([k, v]) => v > 1 && ort(stadt, k)).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  const l = [...new Set([...oft, ...stadt.schnellziele])].slice(0, 8); // mit Hotel 3 x 3
  const knapp = n => n.split(' / ')[0].replace(/( BKK| Road| House|-Markt)$/, '');
  $('ziele').innerHTML = `${lies(sk('hotel'), null) ? '<button data-hotel>Hotel</button>' : '<button data-hotel aria-label="Hotel festlegen">+ Hotel</button>'}` + l.map(k => `<button data-ziel="${esc(k)}" ${knapp(ort(stadt, k).name).length > 11 ? 'class="eng" ' : ''}aria-label="${esc(ort(stadt, k).name)}">${esc(knapp(ort(stadt, k).name))}</button>`).join('');
  const f = hotelFrage(); if (f) $('ziele').innerHTML += `<div class="karte frage"><b>Ist „${esc(f.name)}“ jetzt dein Hotel?</b><div class="zeile"><button data-hja="${f.id}">Ja</button><button data-hnein>Nein</button></div></div>`;
}
function zeichneNahe() {
  const l = pos && !weitWeg() ? nahe(stadt, pos, 6, 5000) : [];
  $('nahe').innerHTML = l.map(x => `<button class="liste" data-halt="${x.id}"><span><b>${farben({ id: x.id }).map(f => `<i class="punkt" style="background:${f}"></i>`).join('')}${esc(x.h.name)}${nr(x.h)}</b><span class="mut">${x.h.art === 'boot' ? 'Boot' : 'Bahn'}${x.drueben ? ', anderes Flussufer' : ''}</span></span><span class="mut r">${m(x.m)}<br>${nachH(peilung(pos, x.h))}</span></button>`).join('') || '<p class="mut">Erscheint, sobald dein Standort da ist.</p>';
}
$('nahe').onclick = e => { const b = e.target.closest('[data-halt]'); if (b) { geh('vKarte'); haltKarte(b.dataset.halt, true); } };
$('wohin').onclick = () => sucheAuf('ziel');
$('ziele').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.ziel) return los(b.dataset.ziel);
  if (b.dataset.hja) { setzeHotel(marken.find(o => o.id === b.dataset.hja)); return zeichneZiele(); }
  if ('hnein' in b.dataset) { if (lies(sk('hotelOrt'), null)) merke(sk('hotelNein'), neuestesHotel().id); else hotelAusStandort(lies(sk('hotel'), {}).halt ? 1500 : 200); return zeichneZiele(); }
  const h = lies(sk('hotel'), null); if (h) los(h); else hotelWahl();
};
/* Hotels unter „Orte“: nur eins ist aktuell, frühere bleiben grau stehen */
const hotels = () => marken.filter(o => hatOrt(o) && inStadt(o) && M.istHotel(o));
const jetztHotel = () => M.aktuellesHotel(hotels(), lies(sk('hotelOrt'), null));
const frueher = o => !!o.id && M.istHotel(o) && hatOrt(o) && inStadt(o) && jetztHotel()?.id !== o.id;
const artVon = o => M.ARTEN[M.istHotel(o) ? 'hotel' : o.art];
const hotelPunkt = () => { const h = lies(sk('hotel'), null); return h?.halt ? ort(stadt, h.halt) : h; };
function setzeHotel(o) { merke(sk('hotelOrt'), o.id); merke(sk('hotelNein'), neuestesHotel().id); merke(sk('hotel'), { name: 'Hotel', lat: o.lat, lon: o.lon }); toast('„' + o.name + '“ ist jetzt dein Hotel'); }
const neuestesHotel = () => M.aktuellesHotel(hotels(), null);
/* Standort als Hotel gespeichert: Liegt er bei einem Ort, ist dieser aktuell, sonst keiner */
function hotelAusStandort(umkreis = 200) {
  const h = hotelPunkt(), n = hatOrt(h) && hotels().map(o => ({ o, m: meter(o, h) })).sort((a, b) => a.m - b.m)[0];
  merke(sk('hotelOrt'), n && n.m < umkreis ? n.o.id : 'keins'); merke(sk('hotelNein'), neuestesHotel()?.id ?? null);
}
/* Kam unter „Orte“ ein neueres Hotel dazu oder zeigt der Schnellknopf „Hotel“ woandershin, einmal nachfragen */
function hotelFrage() {
  const n = neuestesHotel(), wahl = lies(sk('hotelOrt'), null), h = hotelPunkt(); if (!n || n.id === lies(sk('hotelNein'), null)) return null;
  if (wahl) return n.id !== jetztHotel()?.id ? n : null;
  return hatOrt(h) && meter(n, h) > (lies(sk('hotel'), {}).halt ? 1500 : 200) ? n : null;
}
/* Der Eintrag unter „Orte“, der zum gespeicherten Hotel gehört. null: nur Standort oder Station ohne eigenen Ort */
function hotelEintrag() {
  const h = lies(sk('hotel'), null), p = hotelPunkt(), o = jetztHotel(); if (!h || !o || !hatOrt(p)) return null;
  return h.halt ? (lies(sk('hotelOrt'), null) === o.id && meter(o, p) < 1500 ? o : null) : lies(sk('hotelOrt'), null) === o.id || meter(o, p) < 200 ? o : null;
}
const neuerHotelOrt = async (name, p, am = Date.now()) => { const o = M.pruefe({ name, art: 'hotel', liste: stadt.name, lat: p?.lat, lon: p?.lon, am }); marken.push(o); await sichereMarke(o); return o; };
let hotelName = false; // nach dem Anlegen gleich den Namen eingeben
/* Bisheriges Hotel ohne eigenen Ort wird vor dem Wechsel zu einem, damit es grau stehen bleibt */
async function behalteAltes(p, umkreis) {
  const h = lies(sk('hotel'), null); if (!h || hotelEintrag()) return;
  if (h.halt) { if (h.name) await neuerHotelOrt(h.name, null, Date.now() - 1); } else if (!p || meter(h, p) > umkreis) await neuerHotelOrt('Früheres Hotel', h, Date.now() - 1);
}
async function neuesHotel(p, umkreis) {
  const da = hotels().map(o => ({ o, m: meter(o, p) })).sort((a, b) => a.m - b.m)[0];
  await behalteAltes(p, umkreis);
  if (da?.m < umkreis) setzeHotel(da.o); else { setzeHotel(await neuerHotelOrt('Mein Hotel', p)); toast('Hotel angelegt. Gib ihm jetzt einen Namen.'); }
  hotelName = true;
}
let benennt = false; // Verlassen des Felds und Tipp auf „Speichern“ kommen direkt nacheinander
async function benenneHotel() { if (benennt) return; benennt = true; try { await nimmHotelName(); } finally { benennt = false; } }
async function nimmHotelName() {
  const n = $('hName')?.value.trim(), h = lies(sk('hotel'), null), o = hotelEintrag(); if (!n || !h) return;
  if (o) { if (o.name === n) return; benenne(o, n); await sichereMarke(o); } else if (h.halt) { merke(sk('hotel'), { ...h, name: n }); merke(sk('hotelOrt'), 'keins'); } else setzeHotel(await neuerHotelOrt(n, h));
  toast('Gespeichert: ' + n);
}
function hotelKasten() {
  const h = lies(sk('hotel'), null), o = hotelEintrag(), rest = hotels().filter(x => x !== o).sort((a, b) => b.am - a.am).slice(0, 6);
  return `<div id="hotelBox"><h2>Hotel</h2>${h ? `<label for="hName" class="mut">Name deines aktuellen Hotels</label><div class="zeile"><input id="hName" maxlength="200" autocomplete="off" enterkeyhint="done" placeholder="Name eingeben" value="${esc(o ? o.name : h.halt && h.name || '')}"><button data-h="name">Speichern</button></div><p class="mut">${h.halt ? `Lage: Station ${esc(ort(stadt, h.halt)?.name)}. Ohne genaue Lage steht es nicht auf der Karte.` : 'Nur auf diesem Handy gespeichert.'}</p><h3>Hotel gewechselt?</h3>` : '<p class="mut">Wo wohnst du? Bleibt nur auf diesem Handy.</p>'}
  <div class="zeile"><button data-h="hier">Ich bin im ${h ? 'neuen ' : ''}Hotel</button><button data-h="karte">Auf der Karte setzen</button></div><div class="zeile"><button data-h="halt">Nächste Station wählen</button>${h ? '<button data-h="weg">Hotel entfernen</button>' : ''}</div>
  ${rest.length ? `<p class="mut">${h ? 'Andere Hotels. ' : ''}Antippen macht es zu deinem aktuellen Hotel:</p>${rest.map(x => `<button class="liste" data-hja="${x.id}"><b>${esc(x.name)}</b></button>`).join('')}` : ''}</div>`;
}
function hotelWahl() {
  geh('vMehr'); $('hotelBox').scrollIntoView({ block: 'center' });
}

/* Suche */
const glatt = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function neuerStart(k) { start = k === 'hier' ? null : ortVon(k); if (offen) offen.start = start ? k : null; schritt = 0; rechne(); }
function sucheAuf(f) { suchFuer = f; $('q').value = ''; geh('vSuche'); zeichneTreffer(); $('q').focus(); }
function zeichneTreffer() {
  const q = glatt($('q').value);
  const alle = [...marken.filter(inStadt).map(o => ({ k: 'marke:' + o.id, n: o.name, i: M.ARTEN[o.art].name + ', ' + o.liste, a: o.notiz })), ...stadt.ziele.map(z => ({ k: 'ziel:' + z.id, n: z.name, i: z.info, a: z.alias })), ...Object.entries(stadt.halte).map(([k, h]) => ({ k, n: h.name, i: (h.art === 'boot' ? 'Bootsanleger ' : 'Bahnstation ') + h.code, a: h.code + ' ' + (h.thai || '') }))];
  const wert = x => { const n = glatt(x.n); return n.startsWith(q) ? 0 : n.includes(q) ? 1 : glatt(x.a + x.i).includes(q) ? 2 : 9; };
  const zuletzt = lies(sk('zuletzt'), []);
  const l = q ? alle.map(x => ({ ...x, w: wert(x) })).filter(x => x.w < 9).sort((a, b) => a.w - b.w).slice(0, 12) : [...new Set([...zuletzt, ...stadt.ziele.map(z => 'ziel:' + z.id)])].map(k => alle.find(x => x.k === k)).filter(Boolean);
  const vor = suchFuer === 'start' ? '<button class="liste" data-k="hier"><b>Mein Standort</b></button>' : '';
  $('treffer').innerHTML = '<div style="height:8px"></div>' + vor + (l.map(x => `<button class="liste" data-k="${esc(x.k)}"><span><b>${esc(x.n)}</b><span class="mut">${esc(x.i)}</span></span></button>`).join('') || '<p class="mut">Kein Treffer. Hotels und Adressen kennt die App nicht. Suche die nächste Station, oder merke dir den Ort auf der Karte.</p>');
}
$('q').oninput = zeichneTreffer;
$('q').onkeydown = e => { if (e.key === 'Enter' && $('q').value.trim()) $('treffer').querySelector('[data-k]')?.click(); };
$('treffer').onclick = e => {
  const k = e.target.closest('[data-k]')?.dataset.k; if (!k) return;
  if (suchFuer === 'hotel') {
    const o = marken.find(o => 'marke:' + o.id === k); hotelName = true;
    return behalteAltes(o, 100).then(async () => { if (o) { if (!M.istHotel(o)) { o.art = 'hotel'; await sichereMarke(o); } setzeHotel(o); } else { merke(sk('hotel'), { halt: k }); merke(sk('hotelOrt'), 'keins'); toast('Hotel gespeichert'); } history.back(); });
  }
  if (suchFuer === 'start') { neuerStart(k); history.replaceState({ v: 'vRoute' }, ''); return zeige('vRoute'); }
  los(k);
};

/* Route */
/* Offene Route: bleibt beim Reiterwechsel und nach einem Neustart erhalten, bis sie fertig oder verworfen ist, höchstens 12 Stunden */
let offen = null;
function merkeRoute() { if (offen) merke('route', { ...offen, stadt: stadt.id, wann, gewaehlt: liste[wahl]?.linien.join() ?? gewaehlt, schritt, basis, am: Date.now() }); }
function routeZu() { offen = null; merke('route', null); }
function holeRoute() {
  const g = lies('route', null); if (!g || g.stadt !== stadt.id || Date.now() - g.am > 432e5) return;
  const z = zielVon(g.ziel), s = g.start ? ortVon(g.start) : null; if (!z || g.start && !s) return;
  // Mit demselben Ausgangspunkt und derselben Uhrzeit rechnen, damit die Schritte dieselben sind
  ziel = z; start = s; wann = g.wann; gewaehlt = g.gewaehlt; offen = { ziel: g.ziel, start: g.start };
  rechne(g.basis); if (g.schritt && liste[wahl]?.linien.join() === g.gewaehlt) schritt = Math.min(g.schritt, liste[wahl].schritte.length);
}
$('weiter').onclick = e => { if (e.target.closest('[data-weiter]')) zurRoute(); else if (e.target.closest('[data-verwerfen]')) { routeZu(); routeWeg(); zeichneStart(); } };
// Noch nicht losgegangen: mit aktueller Zeit und Position rechnen, die gewählte Variante bleibt
function zurRoute() { if (!schritt && (start || pos)) rechne(); else zeichneRoute(); geh('vRoute'); }
const zielVon = k => k?.halt ? { ...ort(stadt, k.halt), name: 'Hotel' } : k?.punkt ? { name: 'Punkt auf der Karte', ...k.punkt } : ortVon(k);
const ortVon = k => { const o = typeof k === 'string' && k.startsWith('marke:') && marken.find(o => 'marke:' + o.id === k); return o ? { name: o.name, lat: o.lat, lon: o.lon } : ort(stadt, k); };
function los(k) {
  const o = zielVon(k); if (!o) return;
  routeWeg(); umAuf.clear(); ziel = o; schritt = 0; wahl = 0; wann = null; start = null; letzteRechnung = null; gewaehlt = null; offen = { ziel: k, start: null };
  if (o.key && !k.halt) {
    const z = lies(sk('oft'), {}); z[o.key] = (z[o.key] || 0) + 1; merke(sk('oft'), z);
    merke(sk('zuletzt'), [o.key, ...lies(sk('zuletzt'), []).filter(x => x !== o.key)].slice(0, 5));
  }
  rechne(); geh('vRoute');
}
const abfahrt = () => wann || uhr(stadt);
let basis = null; // womit zuletzt gerechnet wurde
function rechne(alt) {
  const zeit = alt?.zeit || abfahrt(), von = start || alt?.von || (pos && !weitWeg() ? { name: 'Dein Standort', lat: pos.lat, lon: pos.lon, wasser: pos.wasser, kurs: pos.kurs, punkt: true } : null);
  letzteRechnung = start ? null : alt?.von || (pos ? { ...pos } : null); basis = { von: start ? null : von, zeit };
  liste = von ? routen(N, von, ziel, zeit) : [];
  // Selbst gewählte Route behalten, auch wenn beim Gehen neu gerechnet wird
  wahl = Math.max(0, liste.findIndex(r => r.linien.join() === gewaehlt));
  zeichneRoute(); $('varianten').scrollLeft = 0;
}
const googleOrt = o => hatOrt(o) && !o.key?.startsWith('ziel:') ? o.lat + ',' + o.lon : o.name + ', ' + stadt.name;
/* Ab dem eigenen Standort bleibt der Start leer, dann nimmt Google die Position des Handys und die App gibt sie nicht weiter */
function ganzeStrecke() {
  const r = liste[wahl], ab = start ? 0 : schritt; if (!r || !r.schritte.slice(ab).some(s => s.art !== 'fuss')) return '';
  const p = etappen(stadt, r, ab), ziel = r.schritte.at(-1).nach;
  return 'https://www.google.com/maps/dir/?api=1&travelmode=walking' + (start ? '&origin=' + encodeURIComponent(googleOrt(start)) : '') + '&destination=' + encodeURIComponent(googleOrt(ziel)) + (p.length ? '&waypoints=' + encodeURIComponent(p.map(x => x.join(',')).join('|')) : '');
}
/* Umsteigen: offen, sobald es ansteht, sonst eine Zeile. Ein Tipp öffnet oder schließt, bis der nächste Schritt dran ist */
const umAuf = new Map();
function umKarte(u, i) {
  const k = [wahl, schritt, i].join(), auf = umAuf.get(k) ?? (schritt >= u.von && schritt <= i);
  return `<button class="umKopf" data-um="${k}" aria-expanded="${auf}"><span>⇄</span><span><b>${u.fuss ? 'Umsteigen' : 'Umsteigen in ' + esc(u.ort)}</b>${auf ? '' : `<small>${esc(u.kurz)}</small>`}</span><i>${auf ? '▴' : '▾'}</i></button>${auf ? `<dl class="um">${u.zeilen.slice(schritt > u.von ? 1 : 0).map(([t, x]) => `<dt>${t}</dt><dd>${t === 'Schild' || t === 'Boot' ? `<i class="punkt" style="background:${u.farbe}"></i>` : ''}${esc(x)}</dd>`).join('')}</dl>` : ''}`;
}
function zeichneRoute() {
  const w = abfahrt(), r = liste[wahl], box = $('route');
  $('zeit').value = hhmm(w.min); $('tag').value = w.tag;
  $('startZu').classList.toggle('hide', !start);
  $('startWahl').textContent = 'Start: ' + (start ? start.name : pos && !weitWeg() ? 'Mein Standort' : 'bitte wählen');
  merkeRoute(); $('aufKarte').disabled = !r; zeichneVarianten();
  $('teilen').disabled = !r;
  for (const k of ['maps', 'ganz', 'ganzText']) $(k).classList.toggle('hide', !r);
  if (!r) {
    box.innerHTML = `<div class="karte"><strong>${start || (pos && !weitWeg()) ? 'Keine Verbindung gefunden' : 'Von wo startest du?'}</strong><p class="mut">${start || (pos && !weitWeg()) ? 'Im gespeicherten Netz gibt es dafür keinen Weg.' : weitWeg() ? `Du bist nicht in ${esc(stadt.name)}. Wähle einen Start zum Planen.` : 'Dein Standort ist noch nicht da. Du kannst auch eine Station wählen.'}</p><div class="zeile"><button data-start>Start wählen</button></div></div>`; return;
  }
  // Eine Zeile genügt: Dauer und Preis stehen schon in der Auswahl darüber, außer es gibt nur einen Weg
  const n = personen(), p = r.preis, allein = liste.length < 2 || schritt;
  let h = `<p class="summe">${allein ? `<b>${minuten(r.min)}</b>${p.bord && !p.bis ? '' : ', '}` : ''}<b>${p.bord && !p.bis ? '' : geld(p)}</b>${p.bis ? ' pro Person' + euro(p.bis) : ''}${p.bis && n > 1 ? `, <span>${n} Personen <b>${geld(p, n)}</b></span>` : ''}${p.offen && p.bis ? ', plus Preis vor Ort' : ''}</p>`;
  if (r.egal) h = '<p class="warn">Um diese Zeit fährt laut Plan nichts Passendes. So geht es zu normalen Zeiten:</p>' + h;
  r.schritte.forEach((s, i) => {
    const an = i === schritt, z = s.nach, live = an && !start && pos && hatOrt(z) ? meter(pos, z) : null;
    const zahlRund = `<span class="n" style="${s.art === 'fahrt' ? 'background:' + s.farbe : ''}">${i + 1}</span>`;
    const um = umstieg(stadt, r.schritte, i), umDanach = s.art === 'fuss' && umstieg(stadt, r.schritte, i + 1);
    if (um && !um.fuss && i >= schritt) h += `<div class="karte umBox">${umKarte(um, i)}</div>`;
    // Erledigt: eine graue Zeile. Am letzten erledigten Schritt sitzt der Weg zurück, falls man zu früh getippt hat
    if (i < schritt) {
      const name = s.art === 'fuss' ? `Zu Fuß: ${esc(z.id ? haltName(z) : z.name)}` : s.art === 'bord' ? `An Bord bis ${esc(z.name)}` : `${esc(s.name)} bis ${esc(z.name)}`;
      h += `<div class="karte schritt fertig">${zahlRund}<span class="einzeilig">${name}${z.id ? nr(z, s.linie || r.schritte[i + 1]?.linie) : ''}</span>${i === schritt - 1 ? '<button data-schritt="-1" aria-label="Schritt zurück">↩ Zurück</button>' : ''}</div>`; return;
    }
    let kopf, unten, extra = '';
    if (s.art === 'bord') { kopf = `<strong>An Bord bleiben bis ${esc(z.name)}${nr(z)}</strong>`; unten = `${live != null ? m(live) + ' Luftlinie, ' : ''}${minuten(s.min)}`; extra = '<p class="mut">Frag, ob dein Boot dort hält. Der Preis für dieses Boot ist nicht eingerechnet.</p>'; }
    else if (s.art === 'fuss') { kopf = `<strong>Zu Fuß: ${esc(z.id ? haltName(z) : z.name)}${z.id ? nr(z, r.schritte[i + 1]?.linie) : ''}</strong>`; unten = `${live != null ? m(live) + ' Luftlinie, ' : s.grad == null ? '' : nachH(s.grad) + ', '}${minuten(s.min)}`; const l = an && lage(stadt, r.schritte[i + 1]); if (l) extra = `<p class="lage">${l}</p>`; }
    else {
      const zahl = s.stationen ? ` (${s.stationen === 1 ? '1 Station' : s.stationen + ' Stationen'})` : '';
      kopf = `<span class="mut">${esc(s.name)}${an && s.erkennen ? ' · ' + esc(s.erkennen) : ''}</span><strong>${s.grad == null ? '' : gross(nachH(s.grad)) + ', '}Richtung ${esc(s.richtung)}</strong>${an ? `<p>Einsteigen: ${esc(s.von.name)}${nr(s.von, s.linie)}${gleisText(stadt, s) ? `, <b>${gleisText(stadt, s)}</b>` : ''}<br>Aussteigen: <b>${esc(s.nach.name)}</b>${nr(s.nach, s.linie)}${zahl}</p>` : `<p>Von ${esc(s.von.name)}${nr(s.von, s.linie)} bis <b>${esc(s.nach.name)}</b>${nr(s.nach, s.linie)}${zahl}</p>`}`;
      unten = `${minuten(s.min)} Fahrt, ${s.preis?.drin ? 'im Preis enthalten' : geld(s.preis)}`; const t = ticketBis(stadt, r.schritte, i); if (t !== s && !s.preis?.drin) unten += `. Ein Ticket bis ${esc(t.nach.name)}`;
      if (s.verkehr === 'boot' && s.letzte && !r.egal) unten += `. Letzte Abfahrt hier laut Plan ca. ${hhmm(s.letzte)}`;
      // Beim ersten Einsteigen den Weg zum Bahnsteig zeigen, beim Umsteigen steht er schon in der Karte „Umsteigen“
      const zu = an && !um ? zugang(stadt, s) : []; if (zu.length) extra += `<dl class="um">${zu.map(([t, x]) => `<dt>${t}</dt><dd>${esc(x)}</dd>`).join('')}</dl>`;
      if (live != null) extra += `<p class="live">Noch ${m(live)} Luftlinie bis zum Ausstieg${live < 700 ? ', gleich aussteigen' : ''}</p>`;
      if (s.unsicher) extra += '<p class="warn">Fahrzeiten nicht bestätigt. Am Anleger fragen.</p>';
    }
    if (umDanach) extra += umKarte(umDanach, i + 1);
    if (an && um?.fuss && um.pruef) extra += `<p class="mut">${esc(um.pruef)}</p>`;
    // Der Weiter-Knopf sitzt im aktuellen Schritt neben der Zeitangabe und braucht keine eigene Zeile
    const knopf = an ? `<button data-schritt="1">${i === r.schritte.length - 1 ? 'Angekommen' : 'Weiter'}</button>` : '';
    const zeiger = s.art !== 'fahrt' && live != null && live > 40 ? pfeil(peilung(pos, z)) : '';
    h += `<div class="karte schritt" ${an ? `style="border:2px solid ${s.farbe || '#8a929a'}"` : ''}>${zahlRund}<div><div class="neben"><div>${kopf}</div>${zeiger}${s.art !== 'fuss' && z.thai ? `<button class="vorzeigen" data-vorzeigen="${i}" aria-label="Ziel zum Vorzeigen"><span>🎫</span>Zeigen</button>` : ''}</div>${extra}<div class="neben unten"><span class="mut">${unten}</span>${knopf ? `<span class="tun">${knopf}</span>` : ''}</div></div></div>`;
  });
  if (schritt >= r.schritte.length) h += '<div class="karte"><div class="neben"><strong>Angekommen</strong><span class="tun"><button data-ende>Fertig</button></span></div></div>';
  const bahnSpaet = r.schritte.some(s => s.verkehr === 'bahn') && (w.min >= 1380 || w.min < 360);
  h += `<p class="mut">${bahnSpaet ? 'Letzte oder erste Bahn an der Station prüfen. ' : ''}Zeiten geschätzt, kein Live-Fahrplan. Preise Stand ${new Date(stadt.stand).toLocaleDateString('de-DE')}.${w.tag === 'holiday' ? ' Heute ist Feiertag, Boote können anders fahren.' : ''}</p>`;
  if (box.dataset.h !== h) { box.innerHTML = h; box.dataset.h = h; }
  const f = r.schritte.slice(schritt).find(s => s.art === 'fuss'), z = f && googleOrt(f.nach), ganz = ganzeStrecke();
  for (const k of ['ganz', 'ganzText']) $(k).classList.toggle('hide', !ganz); if (ganz) $('ganz').href = ganz;
  $('maps').classList.toggle('hide', !f);
  if (f) $('maps').href = 'https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=' + encodeURIComponent(z);
}
let warAn = false; // Route war vor der Ankunft auf der Karte
$('route').onclick = e => {
  if (e.target.closest('[data-start]')) return sucheAuf('start');
  if (e.target.closest('[data-ende]')) { routeZu(); schritt = 0; return zeige('vStart'); }
  const um = e.target.closest('[data-um]'); if (um) { umAuf.set(um.dataset.um, um.getAttribute('aria-expanded') !== 'true'); return zeichneRoute(); }
  const v = e.target.closest('[data-vorzeigen]'); if (v) return vorzeigen(+v.dataset.vorzeigen);
  const s = e.target.closest('[data-schritt]'); if (!s) return;
  const n = liste[wahl].schritte.length, da = schritt >= n; schritt = Math.max(0, schritt + +s.dataset.schritt);
  if (schritt >= n) { warAn = routeAn; routeWeg(); } else if (da && warAn) { routeAn = true; ebenen(); }
  zeichneRoute();
};
/* Für Schalter und Schaffner: nur das Ziel, bis zu dem das Ticket gilt, immer schwarz auf weiß */
function vorzeigen(i) {
  const l = liste[wahl].schritte, s = l[i].art === 'fahrt' ? ticketBis(stadt, l, i) : l[i], h = s.nach, n = nummer(stadt, h, s.linie), boot = h.art === 'boot';
  $('zeigText').innerHTML = `<p lang="th">${boot ? 'ไปท่าเรือ' : 'ไปสถานี'}</p><p class="zTh${h.thai.length > 14 ? ' lang' : ''}" lang="th">${esc(h.thai)}</p>${n ? `<p class="zNr" style="background:${s.farbe || '#333'}">${esc(n)}</p>` : ''}<p class="zEn" lang="en">${esc(h.name)}</p><p lang="en">${boot ? 'Pier' : 'Station'}</p>`;
  $('zeig').showModal();
}
$('zeigZu').onclick = () => $('zeig').close();
/* Alle Wege nebeneinander, der gewählte ist umrandet */
const routenWahl = () => liste.map((r, i) => {
  // Kurz: jede Linie einmal, Namen und Himmelsrichtung stehen bei den Schritten
  const kurz = s => s.verkehr === 'boot' ? 'Boot' : /^Airport/.test(s.name) ? 'ARL' : /^Rot/.test(s.name) ? 'Rot' : s.name.split(' ')[0];
  const f = r.schritte.filter(s => s.art === 'fahrt').filter((s, k, l) => !k || l[k - 1].linie !== s.linie);
  const womit = f.map(s => `<span><i class="punkt" style="background:${s.farbe}"></i>${esc(kurz(s))}</span>`).join('') || `<span>${r.schritte[0].art === 'bord' ? 'Boot bis ' + esc(r.schritte[0].nach.name) : 'Nur zu Fuß'}</span>`;
  return `<button class="weg" data-i="${i}" aria-pressed="${i === wahl}"><span class="kopf"><b>${minuten(r.min)}</b><b>${geld(r.preis)}</b></span><span class="womit">${womit}</span><span class="mut">${r.umstiege ? r.umstiege + (r.umstiege > 1 ? ' Umstiege' : ' Umstieg') : 'kein Umstieg'}, ${Math.round(r.fuss)} Min. Fuß</span><span class="vorteil">${esc(r.vorteil[0] || '')}</span></button>`;
}).join('');
function zeichneVarianten() {
  // Unterwegs passen die alten Alternativen nicht mehr, dann ab dem aktuellen Ort neu suchen
  const h = schritt >= (liste[wahl]?.schritte.length ?? 1) ? '' : schritt && !start && pos ? '<button data-neuab>Andere Wege ab hier suchen</button>' : liste.length > 1 ? routenWahl() : '', v = $('varianten');
  if (v.dataset.h !== h) { const x = v.scrollLeft; v.innerHTML = h; v.dataset.h = h; v.scrollLeft = x; }
}
function waehle(i) {
  if (i !== wahl) schritt = 0;
  wahl = i; gewaehlt = liste[i].linien.join(); zeichneRoute();
  if (ansicht === 'vKarte') zeigeRoute();
}
$('varianten').onclick = e => { const b = e.target.closest('button'); if (!b) return; if ('neuab' in b.dataset) { schritt = 0; gewaehlt = null; wann = null; rechne(); } else waehle(+b.dataset.i); };
/* Route auf der Karte: ganz ins Bild holen, darunter dieselbe Auswahl */
const wasserwege = () => Object.fromEntries(Object.entries(grund?.boote || {}).map(([k, d]) => { const l = []; for (let i = 0, a = 0, b = 0; i < d.length; i += 2) l.push([(a += d[i]) / 1e5, (b += d[i + 1]) / 1e5]); return [k, l]; }));
function zeigeRoute() {
  const x = $('kHalt').querySelector('.wege')?.scrollLeft || 0; routeAn = true; punkt = null; ebenen();
  blatt(`<b>${esc(ziel.name)}</b>${schritt ? '<p class="mut">Du bist schon unterwegs. Andere Wege findest du bei den Schritten.</p>' : `<div class="wege">${routenWahl()}</div>`}<div class="zeile"><button data-detail>Schritte</button>${ganzeStrecke() ? `<a class="haupt zweit" href="${esc(ganzeStrecke())}" target="_blank" rel="noopener">Google</a>` : ''}<button data-wegweg>Ausblenden</button></div>`, 'route');
  const w = $('kHalt').querySelector('.wege'); if (w) w.scrollLeft = x;
  const p = verlauf(stadt, liste[wahl], wasserwege()).flatMap(s => s.l).map(([lat, lon]) => xy({ lat, lon })); if (!p.length) return male();
  const [x0, x1, y0, y1] = [Math.min(...p.map(q => q[0])), Math.max(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[1]))];
  const box = $('kBox').getBoundingClientRect(), oben = 70, unten = Math.max(160, $('kHalt').getBoundingClientRect().top - box.top - 20); // freier Streifen zwischen Knöpfen und Blatt
  sicht.mpp = Math.min(120, Math.max(1.5, (x1 - x0) / (sicht.w - 130), (y1 - y0) / (unten - oben)));
  sicht.x = (x0 + x1) / 2 + 20 * sicht.mpp; sicht.y = (y0 + y1) / 2 + (sicht.h / 2 - (oben + unten) / 2) * sicht.mpp; male();
}
$('aufKarte').onclick = async () => { geh('vKarte'); await ladeGrund(); if (ansicht === 'vKarte') zeigeRoute(); };
function routeWeg() { routeAn = false; if (karteOffen === 'route') blattZu(); ebenen(); if (ansicht === 'vKarte') male(); }
$('kRoute').onclick = () => zeigeRoute();
$('kRouteZu').onclick = routeWeg;
$('startWahl').onclick = () => sucheAuf('start');
$('startZu').onclick = () => neuerStart('hier');
// Die alte Route bleibt, bis ein neues Ziel gewählt ist. Erst los() setzt Start, Zeit und Schritte zurück
$('neueRoute').onclick = () => sucheAuf('ziel');
const zeitNeu = () => { const [a, b] = $('zeit').value.split(':').map(Number); if (Number.isFinite(a)) { wann = { min: a * 60 + b, tag: $('tag').value }; schritt = 0; rechne(); } };
$('zeit').onchange = zeitNeu; $('tag').onchange = zeitNeu;
$('jetzt').onclick = () => { wann = null; schritt = 0; rechne(); };
async function teile(text, url) {
  try { if (navigator.share) await navigator.share({ text, url }); else { await navigator.clipboard.writeText(text + (url ? '\n' + url : '')); toast('Kopiert'); } } catch (e) { if (e.name !== 'AbortError') toast('Teilen nicht möglich'); }
}
const adresse = q => location.origin + location.pathname + q;
$('teilen').onclick = () => {
  const r = liste[wahl]; // Koordinaten von Standort oder Hotel gehen nie in den geteilten Text
  const t = r.schritte.map((s, i) => `${i + 1}. ` + (s.art === 'bord' ? `Mit dem Boot bis ${s.nach.name}` : s.art === 'fuss' ? `Zu Fuß: ${s.nach.name}` : `${s.name}, ${s.grad == null ? '' : nachH(s.grad) + ', '}Richtung ${s.richtung}: ${s.von.name} ${nummer(stadt, s.von, s.linie)} bis ${s.nach.name} ${nummer(stadt, s.nach, s.linie)}`.replace(/ +/g, ' ').trim())).join('\n');
  teile(`${ziel.name}: ${geld(r.preis)} pro Person, ${minuten(r.min)}\n${t}`, ziel.key ? adresse(`?stadt=${stadt.id}&nach=${encodeURIComponent(ziel.key)}`) : undefined);
};

/* Karte: Mercator-ähnlich um die Stadtmitte, Einheiten in Metern */
let sicht = null;
const xy = p => { const c = Math.cos(stadt.mitte[0] * Math.PI / 180); return [(p.lon - stadt.mitte[1]) * 111320 * c, (stadt.mitte[0] - p.lat) * 111320]; };
/* Kartenhöhe aus dem wirklich freien Platz: Die Filterreihe darunter bleibt sichtbar, auch mit großer Schrift, Meldung oder Update-Knopf */
function passeAn() {
  if (ansicht !== 'vKarte') return;
  const f = $('kFilter').offsetHeight, frei = $('fuss').getBoundingClientRect().top - $('kBox').getBoundingClientRect().top - scrollY - (f && f + 10) - 10;
  $('kBox').style.height = Math.max(220, frei) + 'px';
}
$('kOsm').onclick = () => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' }); // volle Quellenangabe steht unter der Karte
addEventListener('resize', passeAn); { const w = new ResizeObserver(passeAn); for (const i of ['neu', 'meldung', 'fuss', 'kFilter']) w.observe($(i)); }
function messe() { const b = $('kBox').getBoundingClientRect(); sicht.w = b.width; sicht.h = b.height; $('karte').setAttribute('viewBox', `0 0 ${b.width} ${b.height}`); }
new ResizeObserver(() => { if (sicht && ansicht === 'vKarte' && $('kBox').offsetWidth) { messe(); male(); } }).observe($('kBox')); // Filterreihe an oder aus, Handy gedreht
function zeichneKarte() {
  ladeKasse(); if (!sicht) { const [x, y] = pos && !weitWeg() ? xy(pos) : [0, 0]; sicht = { x, y, mpp: pos && !weitWeg() ? 8 : 22 }; }
  passeAn(); messe();
  $('kQuelle').innerHTML = `Lagedaten: <a href="${stadt.geodaten.url}" target="_blank" rel="noopener">${esc(stadt.geodaten.text)}</a>, ${esc(stadt.geodaten.lizenz)}.`;
  ebenen(); if (setzen) hinweis('<b>Tippe auf die richtige Stelle</b><div class="zeile"><button data-abbruch>Abbrechen</button></div>'); else if (karteOffen?.startsWith('marke:')) haltKarte(karteOffen); male(); ladeGrund();
}
/* Straßen und Wasser liegen fest in Metern und werden nur verschoben, das hält die Karte flüssig */
let grund = null, kanal = [];
const farbSpeicher = new Map(), bahnFarben = id => farbSpeicher.get(id) || farbSpeicher.set(id, farben({ id })).get(id);
let grundLauf, version = null, routeAn = false;
/* Die Wasserflächen braucht auch der Standort, deshalb lädt die Datei nach dem Start im Hintergrund */
const grundDaten = () => grundLauf ??= fetch(stadt.karte).then(r => r.json()).then(g => {
  stadt.wasser = g.wasser.map(d => { const l = []; for (let i = 0, a = 0, b = 0; i < d.length; i += 2) l.push([(a += d[i]) / 1e5, (b += d[i + 1]) / 1e5]); return l; });
  if (pos) { pos.wasser = aufWasser(stadt, pos); if (pos.wasser) neuePosition(); }
  return g;
}).catch(e => { grundLauf = null; throw e; });
async function ladeGrund() {
  if (grund || !stadt.karte) return;
  try { grund = await grundDaten(); } catch { return toast('Straßen konnten nicht geladen werden'); }
  const weg = d => { let a = 0, b = 0, s = ''; for (let i = 0; i < d.length; i += 2) { a += d[i]; b += d[i + 1]; const [x, y] = xy({ lat: a / 1e5, lon: b / 1e5 }); s += (i ? 'L' : 'M') + Math.round(x) + ' ' + Math.round(y); } return s; };
  const je = ['', '', '']; for (const [art, , l] of grund.strassen) je[art] += l.map(weg).join('');
  $('kGrund').innerHTML = `<path class="wasser" d="${grund.wasser.map(w => weg(w) + 'Z').join('')}"/><path class="kanal" d="${(grund.kanaele || []).map(k => k[1].map(weg).join('')).join('')}"/>` + [2, 1, 0].map(i => `<path class="rand r${i}" d="${je[i]}"/>`).join('') + [2, 1, 0].map(i => `<path class="s${i}" d="${je[i]}"/>`).join('')
    + Object.entries(grund.boote || {}).map(([l, d]) => `<path class="saum" d="${weg(d)}"/><path class="boot" style="--f:${stadt.linien[l].farbe}" d="${weg(d)}"/>`).join('') + ((d => d && `<path class="saum" d="${d}"/><path class="boot fluss" d="${d}"/>`)(bootsweg(stadt).map((p, i) => (i ? 'L' : 'M') + xy({ lat: p[0], lon: p[1] }).map(Math.round).join(' ')).join('')));
  // Kanäle mit Bootslinie zuerst beschriften
  kanal = (grund.kanaele || []).map(k => [3, ...k]).sort((a, b) => (b[4] || 0) - (a[4] || 0));
  male();
}
const EBENEN = { kSehen: 'sehen', kMeine: 'meine', kGeld: 'geld' };
const ebenen = () => { for (const [i, k] of Object.entries(EBENEN)) { const an = lies(k, true); $(i).setAttribute('aria-pressed', an); $(i).classList.toggle('an', an); } $('kGeld').textContent = fotosAn() ? 'Ausgaben/Fotos' : 'Ausgaben'; $('kGeld').classList.toggle('hide', !kasse.length); $('kFilter').classList.toggle('hide', !geldAn()); $('kWeg').classList.toggle('hide', !routeAn); passeAn(); };
for (const [i, k] of Object.entries(EBENEN)) $(i).onclick = () => {
  if (k !== 'geld') merke(k, !lies(k, true));
  else { // drei Stufen: Ausgaben, Ausgaben mit Fotos, aus
    const an = lies('geld', true), f = an && !lies('geldFotos', false); merke('geld', !an || f); merke('geldFotos', f); if (karteOffen?.startsWith('geld')) blattZu();
    if (f && !kasse.some(a => hatOrt(a) && a.fotos?.length)) toast('Noch keine Zahlung mit Ort und Foto auf diesem Handy');
  }
  ebenen(); male();
};
function male() {
  const P = p => { const [x, y] = xy(p); return [(x - sicht.x) / sicht.mpp + sicht.w / 2, (y - sicht.y) / sicht.mpp + sicht.h / 2]; };
  const F = l => l.map(q => q.map(v => v.toFixed(1)).join(',')).join(' '), drin = ([x, y]) => x > -40 && y > -20 && x < sicht.w + 40 && y < sicht.h + 20;
  $('kGrund').setAttribute('transform', `translate(${sicht.w / 2 - sicht.x / sicht.mpp} ${sicht.h / 2 - sicht.y / sicht.mpp}) scale(${1 / sicht.mpp})`);
  $('kGrund').setAttribute('class', sicht.mpp > 45 ? 'fern' : sicht.mpp < 9 ? 'nah' : '');
  const sehen = lies('sehen', true);
  let o = '';
  for (const l of Object.values(stadt.linien)) if (l.art === 'bahn') o += `<polyline points="${F(l.halte.map(h => stadt.halte[h[0]]).filter(hatOrt).map(P))}" fill="none" stroke="${l.farbe}" stroke-width="4" stroke-linejoin="round"/>`;
  // Gewählte Route kräftig über einem blassen Netz
  const weg = routeAn && liste[wahl] ? verlauf(stadt, liste[wahl], wasserwege()) : [];
  if (weg.length) {
    o = `<g opacity=".3">${o}</g>`;
    for (const s of weg) { const p = F(s.l.map(([lat, lon]) => P({ lat, lon }))); o += `<polyline points="${p}" class="wegRand"/><polyline points="${p}" class="weg${s.art === 'fuss' ? ' geh' : ''}" ${s.farbe ? `style="stroke:${s.farbe}"` : ''}/>`; }
  }
  const text = [], belegt = [];
  geldGruppen = geldAn() ? G.gruppen(G.waehle(kasse, geldFilter).filter(hatOrt).map(a => { const [x, y] = P(a); return { a, x, y: y - 25 }; }).filter(q => drin([q.x, q.y]))) : [];
  for (const g of geldGruppen) { const s = G.summe(g.l, kursHier()); g.t = s.ohneKurs === g.l.length ? 'ohne Kurs' : euroKurz(s.euro); g.w = g.t.length * 7.5 + 18; belegt.push([g.x - g.w / 2 - 2, g.y - 16, g.x + g.w / 2 + 2, g.y + 16]); }
  // Fotos: über, neben oder unter dem Betrag. Ist kein Platz, zeigt der Betrag eine Kamera, näher heran erscheint das Foto.
  if (fotosAn()) {
    for (const g of geldGruppen) if (g.fotos = g.l.reduce((n, a) => n + (a.fotos?.length || 0), 0)) {
      const id = g.l.find(a => a.fotos?.length).fotos[0], u = miniBild(id); if (u === null) g.fotos = 0; if (!u) continue;
      g.bild = [[g.x - 26, g.y - 70], [g.x + g.w / 2 + 4, g.y - 26], [g.x - g.w / 2 - 56, g.y - 26], [g.x - 26, g.y + 26]].find(([x, y]) => !belegt.some(c => x < c[2] && x + 52 > c[0] && y < c[3] && y + 52 > c[1]));
      if (g.bild) { g.u = u; belegt.push([g.bild[0], g.bild[1], g.bild[0] + 52, g.bild[1] + 52]); }
    }
    for (const g of geldGruppen) if (g.fotos && !g.bild) { g.t += ' 📷'; g.w += 22; }
  }
  const frei = (...n) => !n.some(b => belegt.some(c => b[0] < c[2] && b[2] > c[0] && b[1] < c[3] && b[3] > c[1])) && belegt.push(...n);
  // Name neben das Zeichen: rechts, sonst links, darunter oder darüber, je nachdem wo Platz ist
  const wort = (x, y, t, art = '', ab = 10) => {
    const b = t.length * 7 + 3;
    for (const [k, dx, dy, an] of [[[x + ab - 1, y - 9, x + ab - 1 + b, y + 9], ab, 4, 'start'], [[x - ab + 1 - b, y - 9, x - ab + 1, y + 9], -ab, 4, 'end'], [[x - b / 2, y + 8, x + b / 2, y + 24], 0, 20, 'middle'], [[x - b / 2, y - 24, x + b / 2, y - 8], 0, -12, 'middle']])
      if (k[0] > 0 && k[2] < sicht.w && frei(k)) { text.push(`<text x="${x + dx}" y="${y + dy}" text-anchor="${an}" class="${art}">${esc(t)}</text>`); return true; }
    return false;
  };
  const kurzName = h => h.name.replace(/ \(.*\)$/, ''), mitNummer = h => [kurzName(h), nummer(stadt, h)].filter(Boolean).join(' ');
  const orte = stadt.ziele.filter(hatOrt).filter(z => z.art === 'flughafen' || sehen).map(z => ({ z, p: P(z) })).filter(x => drin(x.p));
  const reihen = Object.entries(stadt.halte).filter(([, h]) => hatOrt(h)).map(([id, h]) => ({ id, h, p: P(h) })).filter(x => drin(x.p));
  for (const { p: [x, y] } of [...reihen, ...orte]) if (sicht.mpp < 14) belegt.push([x - 7, y - 7, x + 7, y + 7]);
  // je weiter weg, desto kleiner die Zeichen: die Linien sollen immer erkennbar bleiben
  const m = sicht.mpp, r = m > 45 ? 1.8 : m > 25 ? 2.6 : m > 13 ? 3.6 : 5.5, rand = m > 25 ? 1.4 : m > 13 ? 2 : 3;
  for (const { h, p: [x, y] } of reihen.filter(x => x.h.art === 'boot')) o += `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" rx="1" style="fill:var(--anleger);stroke:var(--kbg)" stroke-width="${m > 13 ? 1 : 2}"/>`;
  for (const { id, p: [x, y] } of reihen.filter(x => x.h.art !== 'boot')) { const f = bahnFarben(id), um = f.length > 1; o += `<circle cx="${x}" cy="${y}" r="${um ? r + 1 : r}" style="fill:var(--innen);stroke:${um ? 'var(--halt)' : f[0] || 'var(--halt)'}" stroke-width="${rand}"/>`; }
  // Eigener Standort und Zielnadel liegen obenauf, dort keine Namen hinsetzen
  if (pos) { const [x, y] = P(pos); belegt.push([x - 11, y - 11, x + 11, y + 11]); }
  if (weg.length) { const [lat, lon] = weg.at(-1).l.at(-1), [x, y] = P({ lat, lon }); belegt.push([x - 14, y - 36, x + 14, y]); }
  // Zuerst die Halte der gewählten Route, dann die Anleger: am Wasser zählt der Name am Steg
  const amWeg = new Set(weg.length ? liste[wahl].schritte.flatMap(s => s.art === 'fahrt' ? [s.von.id, s.nach.id] : s.art === 'bord' ? [s.nach.id] : []) : []);
  for (const { id, h, p: [x, y] } of reihen) if (amWeg.has(id)) wort(x, y, mitNummer(h), 'ort');
  // Hotel nur als Standort gespeichert: ohne eigenen Ort wäre das aktuelle Hotel sonst unsichtbar
  const nurPunkt = lies(sk('hotelOrt'), null) === 'keins' && hatOrt(lies(sk('hotel'), null)) ? [{ id: '', name: 'Mein Hotel', art: 'hotel', lat: lies(sk('hotel'), null).lat, lon: lies(sk('hotel'), null).lon }] : [];
  const meine = lies('meine', true) ? [...marken.filter(o => hatOrt(o)).sort((a, b) => frueher(b) - frueher(a)), ...nurPunkt].map(o => ({ o, p: P(o) })).filter(x => drin(x.p)) : [];
  // Eigene Orte: erst alle Nadeln freihalten, dann ihre Namen, aktuelle vor früheren
  if (m <= 25) for (const { p: [x, y] } of meine) belegt.push([x - 13, y - 31, x + 13, y + 2]);
  if (m < 18) for (const { o: k, p: [x, y] } of [...meine].reverse()) wort(x, y - 17, k.name, frueher(k) ? 'grau' : 'ort', 14);
  if (m < 40) for (const { id, h, p: [x, y] } of reihen) if (h.art === 'boot' && !amWeg.has(id)) (m < 26 && wort(x, y, mitNummer(h), 'steg')) || nummer(stadt, h) && wort(x, y, nummer(stadt, h), 'steg');
  for (const { z, p: [x, y] } of orte) {
    if (z.art === 'flughafen') o += `<circle cx="${x}" cy="${y}" r="14" fill="#2563eb" stroke="#fff" stroke-width="2"/><path transform="translate(${x - 9} ${y - 9}) scale(.75)" fill="#fff" d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/>`;
    else o += `<path transform="translate(${x} ${y}) scale(${m > 45 ? .5 : m > 25 ? .7 : m > 13 ? .85 : 1})" d="M0 -9l2.6 5.7 6.2.7-4.6 4.2 1.3 6.1-5.5-3.1-5.5 3.1 1.3-6.1-4.6-4.2 6.2-.7z" fill="#ff4f00" style="stroke:var(--kbg)" stroke-width="1.5"/>`;
    if (z.art === 'flughafen') { belegt.push([x - 15, y - 15, x + 15, y + 15]); wort(x + 6, y, z.name, 'ort'); } else if (sicht.mpp < 18) wort(x, y, z.name, 'ort');
  }
  for (const { o: k, p: [x, y] } of meine) {
    const a = artVon(k), alt = frueher(k), f = alt ? '#8b9198' : a.farbe;
    if (m > 25) { o += `<circle cx="${x}" cy="${y}" r="${alt ? 3.5 : 4.5}" fill="${f}" stroke="#fff" stroke-width="1.5"/>`; continue; }
    o += `<g${alt ? ' class="alt"' : ''}><path d="M${x} ${y}l-6-8a12 12 0 1 1 12 0z" fill="${f}" stroke="#fff" stroke-width="1.5"/><circle cx="${x}" cy="${y - 18}" r="9" fill="#fff"/><text class="bild" x="${x}" y="${y - 14}" text-anchor="middle">${a.bild}</text></g>`;
  }
  if (m < 32) for (const { id, h, p: [x, y] } of reihen) if (h.art !== 'boot' && !amWeg.has(id) && bahnFarben(id).length > 1) wort(x, y, mitNummer(h)) || wort(x, y, kurzName(h));
  if (m < 26) for (const { id, h, p: [x, y] } of reihen) if (h.art !== 'boot' && !amWeg.has(id) && bahnFarben(id).length < 2) m < 14 && (wort(x, y, mitNummer(h)) || wort(x, y, kurzName(h))) || nummer(stadt, h) && wort(x, y, nummer(stadt, h));
  // Kanal- und Straßennamen zuletzt: Halte und Ziele haben Vorrang, jeder Name höchstens alle 260 px
  if (grund) for (const [art, name, , l, befahren] of [...kanal, ...grund.strassen]) {
    if (!name || sicht.mpp > [40, 32, 13, befahren ? 40 : 20][art]) continue;
    const da = [], kurz = name.replace(/ Road$/, ' Rd').replace(/Expressway$/, 'Expy');
    for (let i = 0; i < l.length; i += 3) {
      const [x, y] = P({ lat: l[i] / 1e5, lon: l[i + 1] / 1e5 }), w = l[i + 2], b = kurz.length * 3.2, c = Math.cos(w * Math.PI / 180), s = Math.sin(w * Math.PI / 180);
      if (x < 10 || y < 10 || x > sicht.w - 10 || y > sicht.h - 10 || da.some(d => Math.hypot(d[0] - x, d[1] - y) < 260)) continue;
      // schräge Schrift als Kette kleiner Kästen prüfen; Kanalnamen stehen neben der Linie, notfalls auf der anderen Seite
      const n = Math.ceil(b / 6), kette = ab => Array.from({ length: 2 * n + 1 }, (_, j) => { const t = (j - n) * b / n, u = x + t * c + ab * s, v = y + t * s - ab * c; return [u - 6, v - 6, u + 6, v + 6]; });
      const ab = (art !== 3 ? [0] : [14, -14]).find(ab => frei(...kette(ab)));
      if (ab != null) { da.push([x, y]); text.push(`<text class="str${art === 3 ? ' was' : ''}" text-anchor="middle" transform="translate(${x} ${y}) rotate(${w})" dy="${4 - ab}">${esc(kurz)}</text>`); }
    }
  }
  o += text.join('');
  if (weg.length) { const [x, y] = P({ lat: weg.at(-1).l.at(-1)[0], lon: weg.at(-1).l.at(-1)[1] }); o += `<path d="M${x} ${y}l-7-10a14 14 0 1 1 14 0z" style="fill:var(--acc)" stroke="#fff" stroke-width="2"/><circle cx="${x}" cy="${y - 21}" r="5" fill="#fff"/>`; }
  if (punkt) { const [x, y] = P(punkt); o += `<path d="M${x} ${y}l-7-10a14 14 0 1 1 14 0z" style="fill:var(--acc)" stroke="#fff" stroke-width="2"/><circle cx="${x}" cy="${y - 21}" r="5" fill="#fff"/>`; }
  if (pos) { const [x, y] = P(pos); o += `<circle cx="${x}" cy="${y}" r="${Math.min(400, Math.max(12, pos.acc / sicht.mpp))}" fill="#3b82f633"/><circle cx="${x}" cy="${y}" r="8" fill="#3b82f6" stroke="#fff" stroke-width="3"/>`; }
  // zuletzt und über der Stelle, damit der eigene Standort den Betrag nicht verdeckt
  for (const g of geldGruppen) o += `<g class="geld"><rect x="${g.x - g.w / 2}" y="${g.y - 14}" width="${g.w}" height="28" rx="14"/><path d="M${g.x - 6} ${g.y + 13}l6 11 6 -11z"/><text x="${g.x}" y="${g.y + 5}">${g.t}</text>${g.bild ? `<rect class="rahmen" x="${g.bild[0]}" y="${g.bild[1]}" width="52" height="52" rx="6"/><image href="${g.u}" x="${g.bild[0] + 3}" y="${g.bild[1] + 3}" width="46" height="46"/>${g.fotos > 1 ? `<circle cx="${g.bild[0] + 48}" cy="${g.bild[1] + 4}" r="10"/><text class="zahl" x="${g.bild[0] + 48}" y="${g.bild[1] + 8}">${g.fotos > 99 ? '99' : g.fotos}</text>` : ''}` : ''}</g>`;
  $('kOben').innerHTML = o;
}
const ichAufKarte = () => sicht && male();
function zoom(f, cx = sicht.w / 2, cy = sicht.h / 2) {
  const n = Math.min(120, Math.max(1.5, sicht.mpp / f)), d = sicht.mpp - n;
  sicht.x += (cx - sicht.w / 2) * d; sicht.y += (cy - sicht.h / 2) * d; sicht.mpp = n; male();
}
const finger = new Map(); let gezogen = 0;
$('karte').onpointerdown = e => { $('karte').setPointerCapture(e.pointerId); finger.set(e.pointerId, [e.offsetX, e.offsetY]); if (finger.size === 1) gezogen = 0; };
$('karte').onpointermove = e => {
  const a = finger.get(e.pointerId); if (!a) return;
  const n = [e.offsetX, e.offsetY], g = [...finger].find(([i]) => i !== e.pointerId)?.[1];
  gezogen += Math.hypot(n[0] - a[0], n[1] - a[1]);
  if (g) { gezogen = 99; const v = Math.hypot(a[0] - g[0], a[1] - g[1]), w = Math.hypot(n[0] - g[0], n[1] - g[1]); if (v > 10 && w > 10) zoom(w / v, (n[0] + g[0]) / 2, (n[1] + g[1]) / 2); }
  else if (gezogen > 6) { sicht.x -= (n[0] - a[0]) * sicht.mpp; sicht.y -= (n[1] - a[1]) * sicht.mpp; male(); }
  finger.set(e.pointerId, n);
};
$('karte').onpointerup = $('karte').onpointercancel = e => {
  finger.delete(e.pointerId);
  if (e.type === 'pointerup' && gezogen <= 6) { // nächster Halt oder Ort im Umkreis von 28 px, sonst der angetippte Punkt
    const c = Math.cos(stadt.mitte[0] * Math.PI / 180), hier = { lat: +(stadt.mitte[0] - (sicht.y + (e.offsetY - sicht.h / 2) * sicht.mpp) / 111320).toFixed(6), lon: +(stadt.mitte[1] + (sicht.x + (e.offsetX - sicht.w / 2) * sicht.mpp) / 111320 / c).toFixed(6) };
    if (setzen) return setzePunkt(hier);
    const g = geldGruppen.findLast(g => Math.abs(g.x - e.offsetX) < Math.max(24, g.w / 2 + 4) && Math.abs(g.y - e.offsetY) < 22) || geldGruppen.findLast(g => g.bild && e.offsetX >= g.bild[0] && e.offsetX <= g.bild[0] + 52 && e.offsetY >= g.bild[1] && e.offsetY <= g.bild[1] + 52);
    if (g) { punkt = null; if (g.l.length === 1) geldEine(g.l[0].id); else geldListe(g.l.map(a => a.id), 'an dieser Stelle'); return male(); }
    let best = null; for (const [id, h] of [...Object.entries(stadt.halte), ...stadt.ziele.filter(z => z.art === 'flughafen' || lies('sehen', true)).map(z => ['ziel:' + z.id, z]), ...(lies('meine', true) ? marken.map(o => ['marke:' + o.id, o]) : [])]) if (hatOrt(h)) { const [x, y] = xy(h), d = Math.hypot((x - sicht.x) / sicht.mpp + sicht.w / 2 - e.offsetX, (y - sicht.y) / sicht.mpp + sicht.h / 2 - (id.startsWith('marke:') && sicht.mpp <= 25 ? 16 : 0) - e.offsetY); if (d < (id.startsWith('marke:') ? 20 : 28) && (!best || d < best.d)) best = { id, d }; }
    // Wie in anderen Karten: Ist etwas offen, schließt ein Tipp daneben. Erst der nächste wählt eine neue Stelle.
    if (best) { punkt = null; haltKarte(best.id); male(); } else if (karteOffen) blattZu(); else { punkt = hier; punktKarte(); male(); }
  }
};
$('karte').onwheel = e => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.offsetX, e.offsetY); };
$('kKnopf').onclick = e => { const z = e.target.dataset.z; if (z == null) return; if (+z) return zoom(+z); if (!pos || weitWeg()) return toast('Kein Standort in ' + stadt.name); [sicht.x, sicht.y] = xy(pos); sicht.mpp = 6; male(); };
/* Auswahl liegt als Blatt unten in der Karte, damit sie ohne Scrollen zu sehen ist */
function blatt(h, id, p) {
  karteOffen = id; $('kHalt').innerHTML = `<div class="karte"><button class="zu" data-zu aria-label="Schließen">×</button>${h}</div>`;
  const oben = $('kHalt').getBoundingClientRect().top - $('kBox').getBoundingClientRect().top; // verdeckte Stelle ins Bild schieben
  if (hatOrt(p) && sicht) { const y = (xy(p)[1] - sicht.y) / sicht.mpp + sicht.h / 2; if (y > oben - 12) { sicht.y += (y - oben + 40) * sicht.mpp; male(); } }
}
const hinweis = h => { karteOffen = punkt = null; $('kHalt').innerHTML = `<div class="karte">${h}</div>`; };
function blattZu() { karteOffen = punkt = null; $('kHalt').innerHTML = ''; if (ansicht === 'vKarte') male(); }
const punktKarte = () => blatt('<b>Diese Stelle</b><div class="zeile"><button data-neu>Ort merken</button><button data-punkt>Hierhin</button></div>', 'punkt', punkt);
function haltKarte(id, hin) {
  if (id.startsWith('marke:')) {
    const o = marken.find(o => 'marke:' + o.id === id); if (!o) return;
    if (hin) { [sicht.x, sicht.y] = xy(o); sicht.mpp = 5; male(); }
    blatt(`<div class="neben"><div><b>${esc(o.name)}</b><div class="mut">${artVon(o).bild} ${M.istHotel(o) && inStadt(o) ? (frueher(o) ? 'Früheres Hotel' : 'Aktuelles Hotel') : artVon(o).name}, ${esc(o.liste)}</div></div>${o.bild ? `<img class="mini" src="${o.bild}" alt="">` : ''}</div>${o.notiz ? `<p class="notiz">${esc(o.notiz)}</p>` : ''}<div class="zeile"><button data-offen="${o.id}">Öffnen</button>${inStadt(o) ? `<button data-hin="${id}">Hierhin</button>` : ''}${frueher(o) ? `<button data-hotelneu="${o.id}">Ist mein Hotel</button>` : ''}</div>`, id, o); return;
  }
  if (id.startsWith('ziel:')) {
    const z = stadt.ziele.find(z => 'ziel:' + z.id === id);
    blatt(`<b>${esc(z.name)}</b><div class="mut">${esc(z.info)}</div><div class="zeile"><button data-hin="${id}">Hierhin</button></div>`, id, z); return;
  }
  const h = stadt.halte[id];
  if (hin && hatOrt(h)) { [sicht.x, sicht.y] = xy(h); sicht.mpp = 5; male(); }
  const L = Object.values(stadt.linien).filter(l => l.art === 'bahn' && l.halte.some(x => x[0] === id)).concat([...new Set(stadt.fahrten.filter(f => f.halte.includes(id)).map(f => f.linie))].map(l => stadt.linien[l]));
  const Z = stadt.ziele.filter(z => z.zugang.some(a => a[0] === id));
  blatt(`<b>${esc(h.name)}</b> <span class="mut">${esc(h.code)} ${esc(h.thai || '')}</span>${h.art === 'boot' ? bootsTafel(id) : `<div>${L.map(l => `<i class="punkt" style="background:${l.farbe}"></i>${esc(l.name)}`).join('<br>')}</div>`}${Z.length ? `<p class="mut">In der Nähe: ${Z.map(z => esc(z.name)).join(', ')}</p>` : ''}<div class="zeile"><button data-hin="${id}">Hierhin</button></div>`, id, h);
}
$('kHalt').onclick = e => {
  const d = e.target.closest('button')?.dataset; if (!d) return;
  if (d.hin) los(d.hin);
  if (d.offen) oeffne(d.offen);
  if (d.hotelneu) { const o = marken.find(o => o.id === d.hotelneu); setzeHotel(o); haltKarte('marke:' + o.id); male(); }
  if ('neu' in d) neueMarke(punkt);
  if ('punkt' in d) los({ punkt });
  if (d.i) waehle(+d.i);
  if ('detail' in d) geh('vRoute');
  if ('wegweg' in d) routeWeg();
  if ('zu' in d) blattZu();
  if ('abbruch' in d) { if (setzen?.startsWith('geld:')) { const id = setzen.slice(5); setzen = null; geldEine(id); } else history.back(); }
  if (d.geldfoto) zeigeFoto(geldBilder[+d.geldfoto], null);
  if (d.geld) geldEine(d.geld);
  if (d.geldOrt) { setzen = 'geld:' + d.geldOrt; hinweis('<b>Tippe auf die Stelle, an der du bezahlt hast</b><div class="zeile"><button data-abbruch>Abbrechen</button></div>'); male(); }
  if (d.geldAlt) { const o = lies('geldorte', {}); delete o[d.geldAlt]; merke('geldorte', o); ladeKasse(); geldEine(d.geldAlt); male(); }
};

/* Ausgaben aus der Reisekasse. Korrigierte Orte liegen getrennt unter geldorte, damit nie zwei Apps denselben Eintrag schreiben. */
const KASSE = 'reisekasse:items', geldAn = () => kasse.length > 0 && lies('geld', true), fotosAn = () => geldAn() && lies('geldFotos', false);
/* Kleine Bilder für die Karte: einmal je Sitzung und nacheinander erzeugt, damit das Handy flüssig bleibt */
const mini = new Map(); let miniLauf = Promise.resolve();
function miniBild(id) {
  if (!mini.has(id)) { mini.set(id, ''); miniLauf = miniLauf.then(async () => { const b = await belegBild(id), x = b && await createImageBitmap(b); if (!x) return mini.set(id, null), ansicht === 'vKarte' && male(); mini.set(id, await kleiner(x, 112, .75, true)); x.close(); if (ansicht === 'vKarte' && fotosAn()) male(); }).catch(() => {}); }
  return mini.get(id);
}
let geldBilder = [];
async function geldFotos(a) {
  const l = (await Promise.all(a.fotos.map(id => belegBild(id).catch(() => null)))).filter(Boolean), box = $('gFotos'); if (!box || box.dataset.id !== a.id) return;
  geldBilder.forEach(u => URL.revokeObjectURL(u)); geldBilder = l.map(b => URL.createObjectURL(b));
  box.innerHTML = geldBilder.map((u, i) => `<button data-geldfoto="${i}" aria-label="Foto ${i + 1} groß"><img src="${u}" alt=""></button>`).join(''); box.classList.toggle('hide', !l.length);
}
const kursHier = () => stadt.waehrung.code === 'THB' ? lies('kurs:THB', null)?.rate : null; // die Reisekasse kennt nur Baht und Euro
const euroGenau = x => x.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const euroKurz = x => Math.abs(x) < 10 ? x.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' €' : Math.round(x).toLocaleString('de-DE') + ' €';
const original = a => a.betrag.toLocaleString('de-DE', { maximumFractionDigits: 2 }) + ' ' + ({ EUR: '€', THB: '฿' }[a.waehrung] || a.waehrung);
const tagName = (t, lang) => { const d = new Date(), k = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; if (t === k(d)) return 'Heute'; d.setDate(d.getDate() - 1); return t === k(d) ? 'Gestern' : new Date(t + 'T12:00').toLocaleDateString('de-DE', lang ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'numeric' }); };
const lieseReisekasse = () => { try { return localStorage.getItem(KASSE); } catch { return null; } }; // privater Modus
function ladeKasse() {
  const t = lieseReisekasse();
  const orte = lies('geldorte', {}), weg = B?.uebernommen();
  kasse = [...G.ausgaben(t, orte).filter(a => !weg?.has(a.id)), ...(B?.ausgaben() || []).map(a => orte[a.id] ? { ...a, ...orte[a.id], korrigiert: true } : a)].sort((a, b) => (b.tag + b.zeit).localeCompare(a.tag + a.zeit));
  const wahl = (id, k, alle, l) => { if (!l.some(x => x[0] === geldFilter[k])) geldFilter[k] = ''; $(id).innerHTML = [['', alle], ...l].map(([w, n]) => `<option value="${esc(w)}" ${w === geldFilter[k] ? 'selected' : ''}>${esc(n)}</option>`).join(''); };
  wahl('gTag', 'tag', 'Ganze Reise', [...new Set(kasse.map(a => a.tag))].map(x => [x, tagName(x)]));
  wahl('gArt', 'art', 'Alle Arten', [...new Set(kasse.map(a => a.art))].sort((a, b) => a.localeCompare(b, 'de')).map(x => [x, x]));
  $('gSumme').textContent = euroKurz(G.summe(G.waehle(kasse, geldFilter), kursHier()).euro); ebenen();
}
for (const [i, k] of [['gTag', 'tag'], ['gArt', 'art']]) $(i).onchange = e => { geldFilter[k] = e.target.value; ladeKasse(); if (karteOffen?.startsWith('geld')) blattZu(); else male(); };
const geldZeile = a => { const e = G.inEuro(a, kursHier()); return `<button class="liste" data-geld="${esc(a.id)}"><span><b>${esc(a.notiz || a.art)}</b><span class="mut">${tagName(a.tag)} ${esc(a.zeit)}${a.notiz ? ', ' + esc(a.art) : ''}</span></span><span class="r">${original(a)}${a.waehrung !== 'EUR' && e != null ? `<br><span class="mut">${euroGenau(e)}</span>` : ''}</span></button>`; };
function geldListe(ids, wo) {
  const l = kasse.filter(a => ids.includes(a.id)); if (!l.length) return blattZu();
  const s = G.summe(l, kursHier()), o = l.filter(hatOrt), mitte = o.length && wo ? { lat: o.reduce((x, a) => x + a.lat, 0) / o.length, lon: o.reduce((x, a) => x + a.lon, 0) / o.length } : null;
  blatt(`<b>${euroGenau(s.euro)}${wo ? ' ' + wo : ''}</b><div class="mut" style="margin-bottom:8px">${l.length} Ausgaben${s.ohneKurs ? `, davon ${s.ohneKurs} ohne Kurs und nicht in der Summe` : ''}</div>${l.map(geldZeile).join('')}`, 'geld', mitte);
}
function geldEine(id) {
  const a = kasse.find(a => a.id === id); if (!a) return blattZu();
  const e = G.inEuro(a, kursHier()), da = hatOrt(a);
  blatt(`<b>${original(a)}${a.waehrung !== 'EUR' && e != null ? ' · ' + euroGenau(e) : ''}</b><div>${esc(a.notiz || a.art)}</div><div class="mut">${tagName(a.tag, true)}, ${esc(a.zeit)}${a.notiz ? ', ' + esc(a.art) : ''}${a.teil ? '<br>' + esc(a.teil) : ''}<br>${!da ? 'Kein Ort gespeichert.' : a.korrigiert ? 'Ort von dir gesetzt.' : (a.sicht && !a.genau ? 'Ort gespeichert' : 'Ort beim Eintragen') + (a.genau ? `, auf ${m(a.genau)} genau` : '') + '.' + (a.sicht || '')}</div>${a.fotos?.length ? `<div id="gFotos" class="fotos" data-id="${esc(a.id)}"></div>` : ''}<div class="zeile"><button data-geld-ort="${esc(id)}">${da ? 'Ort korrigieren' : 'Ort setzen'}</button>${a.korrigiert ? `<button data-geld-alt="${esc(id)}">Zurücksetzen</button>` : ''}</div>`, 'geld', a);
  if (a.fotos?.length) geldFotos(a);
}
/* Aus der Kasse: eine Ausgabe auf der Karte zeigen, dort lässt sich ihr Ort setzen */
function geldZeigen(id) {
  merke('geld', true); geldFilter = { tag: '', art: '' }; ladeKasse(); if (!kasse.some(a => a.id === id)) return;
  geh('vKarte'); ladeKasse(); punkt = null; geldEine(id); male();
}
$('gSumme').onclick = () => {
  const l = G.waehle(kasse, geldFilter), ohne = l.filter(a => !hatOrt(a)), fern = l.filter(a => hatOrt(a) && !inStadt(a)), s = G.summe(l, kursHier());
  punkt = null; blatt(`<b>${euroGenau(s.euro)}</b><div class="mut">${l.length} ${l.length === 1 ? 'Ausgabe' : 'Ausgaben'}${geldFilter.tag ? ', ' + tagName(geldFilter.tag) : ''}${geldFilter.art ? ', ' + esc(geldFilter.art) : ''}${l.some(a => a.meins != null) ? `<br>Davon dein Anteil: ${euroGenau(l.reduce((x, a) => x + (a.meins ?? G.inEuro(a, kursHier()) ?? 0), 0))}` : ''}${s.ohneKurs ? `<br>${s.ohneKurs} ohne Kurs, nicht in der Summe` : ''}</div>${ohne.length ? `<h2>Ohne Ort, nicht auf der Karte</h2>${ohne.map(geldZeile).join('')}` : ''}${fern.length ? `<h2>Weit weg von ${esc(stadt.name)}</h2>${fern.map(geldZeile).join('')}` : ''}<p class="mut">${B ? 'Gezeigt werden alle Zahlungen der Gruppe mit vollem Betrag und deine privaten. ' : ''}${lieseReisekasse() ? 'Private Ausgaben änderst du in der <a href="../fahrtenbuch/ausgaben/" target="_blank" rel="noopener">Reisekasse</a>. ' : ''}Gespeichert ist der Ort, an dem eingetragen wurde.</p>`, 'geld', null); male();
};
/* Neue Ausgaben zeigen, sobald man aus der Reisekasse zurückkommt */
const kasseNeu = () => { if (stadt && ansicht === 'vKarte' && !setzen) { ladeKasse(); male(); } };
addEventListener('storage', e => { if (e.key === KASSE) kasseNeu(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) kasseNeu(); });

/* Meine Orte: jede Eingabe wird sofort gespeichert, damit nichts verloren geht, wenn das Handy für die Kamera die App beendet */
let marken = [], offenId = null, setzen = null, punkt = null, karteOffen = null, filter = { liste: '', art: '', q: '' }, vorschau = null;
let kasse = [], geldGruppen = [], geldFilter = { tag: '', art: '' };
const marke = () => marken.find(o => o.id === offenId);
const inStadt = o => hatOrt(o) && meter(o, { lat: stadt.mitte[0], lon: stadt.mitte[1] }) < 60000;
const listen = () => [...new Set(marken.map(o => o.liste))].sort((a, b) => a.localeCompare(b, 'de'));
const fehler = e => toast(e?.name === 'QuotaExceededError' ? 'Speicher voll. Bitte sichern und Fotos löschen.' : 'Speichern nicht möglich');
// Wer nur am Wort „Hotel“ im Namen erkannt wurde, bleibt auch mit neuem Namen ein Hotel
const benenne = (o, n) => { if (M.istHotel(o)) o.art = 'hotel'; o.name = n; };
async function sichereMarke(o) {
  const h = lies(sk('hotel'), null); if (h && !h.halt && hatOrt(o) && lies(sk('hotelOrt'), null) === o.id) merke(sk('hotel'), { ...h, lat: o.lat, lon: o.lon }); // Lage des aktuellen Hotels geändert
  o.geaendert = Date.now(); try { await M.sichere(o); } catch (e) { fehler(e); } }
function oeffne(id) { offenId = id; geh('vMarke'); scrollTo(0, 0); }
async function neueMarke(p) {
  const o = M.pruefe({ name: 'Ort vom ' + new Date().toLocaleString('de-DE', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }), liste: p && !inStadt(p) ? 'Ohne Liste' : stadt.name, lat: p?.lat, lon: p?.lon });
  marken.push(o); await sichereMarke(o); navigator.storage?.persist?.().catch(() => {});
  oeffne(o.id); $('mName').select();
}
function hierMerken() {
  if (!pos) return toast('Noch kein Standort');
  if (pos.acc > 100) toast(`Standort nur auf ${m(pos.acc)} genau, bitte prüfen`);
  neueMarke({ lat: +pos.lat.toFixed(6), lon: +pos.lon.toFixed(6) });
}
$('kHier').onclick = hierMerken;
async function setzePunkt(p) {
  if (setzen.startsWith('geld:')) { const id = setzen.slice(5); setzen = null; if (!B?.setzeOrt(id, p)) merke('geldorte', { ...lies('geldorte', {}), [id]: p }); ladeKasse(); geldEine(id); return male(); }
  if (setzen === 'hotel') { setzen = null; await neuesHotel(p, 30); return history.back(); }
  const o = marken.find(o => o.id === setzen); setzen = null; if (o) { Object.assign(o, p); await sichereMarke(o); toast('Position gesetzt'); } history.back(); }
const sicher = (b, t) => { if (b.dataset.sicher) return true; b.dataset.sicher = 1; b.textContent = t; b.classList.add('warn'); return false; }; // zweiter Tipp bestätigt

function zeichneOrte() {
  const L = listen(), stand = lies('sicherung', 0), offenN = marken.filter(o => o.geaendert > stand).length;
  if (filter.liste && !L.includes(filter.liste)) filter.liste = '';
  $('vOrte').innerHTML = `<div class="zeile"><button data-o="hier" class="haupt">Hier merken</button><button data-o="karte">Auf der Karte wählen</button></div>
  ${marken.length ? `<div class="zeile"><select id="oListe" aria-label="Liste"><option value="">Alle Listen (${marken.length})</option>${L.map(l => `<option value="${esc(l)}" ${l === filter.liste ? 'selected' : ''}>${esc(l)} (${marken.filter(o => o.liste === l).length})</option>`).join('')}</select><input id="oSuche" type="search" placeholder="Suchen" aria-label="Orte durchsuchen" value="${esc(filter.q)}"></div>
  <div class="chips">${Object.entries(M.ARTEN).filter(([k]) => marken.some(o => o.art === k)).map(([k, a]) => `<button data-art="${k}" aria-pressed="${filter.art === k}">${a.bild} ${a.name}</button>`).join('')}</div>` : '<div class="karte"><b>Noch keine Orte</b><p class="mut">Merke dir Restaurants, Shops und alles andere mit Notiz und Fotos. Oder hol unten deine markierten Orte aus Google.</p></div>'}
  <div id="oTreffer"></div>
  ${filter.liste ? `<details><summary>Liste „${esc(filter.liste)}“ bearbeiten</summary><label for="oName">Neuer Name</label><input id="oName" value="${esc(filter.liste)}" maxlength="80"><div class="zeile"><button data-o="umbenennen">Umbenennen</button><button data-o="listeweg">Liste löschen</button></div></details>` : ''}
  ${marken.length || B && !B.leer() ? `<h2>Sichern und weitergeben</h2>${B && !B.leer() ? B.sicherText() : ''}${!marken.length ? '' : offenN ? `<p class="warn">${stand ? offenN + (offenN === 1 ? ' Ort ist' : ' Orte sind') + ' neu oder geändert seit der letzten Sicherung.' : 'Noch nie gesichert.'} Löschst du die Browserdaten, sind die Orte weg.</p>` : `<p class="mut">Zuletzt gesichert: ${new Date(stand).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short' })}</p>`}
  <div class="zeile"><button data-o="sichern">Alles sichern</button>${marken.length ? `<button data-o="schicken">${filter.liste ? 'Liste' : 'Alle'} verschicken</button>` : ''}</div><p class="mut">„Alles sichern“ ist nur für dich: Orte, Notizen${B ? ' und die Kasse mit Fotos und Gruppencode' : ''}. „Verschicken“ enthält nur Orte mit Lage, Notiz und Fotos.</p>` : ''}
  <h2>Einlesen</h2><label class="datei">Datei wählen<input type="file" id="oDatei"></label><div id="oVorschau"></div>
  <details><summary>Orte aus Google holen</summary><ol class="mut" style="padding-left:20px"><li><a href="https://takeout.google.com/" target="_blank" rel="noopener">Google Takeout</a> öffnen und „Auswahl aufheben“ tippen.</li><li>„Maps (meine Orte)“ ankreuzen. Für eigene Google-Listen zusätzlich „Gespeichert“.</li><li>Export erstellen und die ZIP-Datei herunterladen.</li><li>Hier „Datei wählen“ und die ZIP-Datei nehmen. Entpacken ist nicht nötig.</li></ol><p class="mut">Es ist eine einmalige Kopie, kein Abgleich. Die Datei bleibt auf deinem Handy. Orte aus eigenen Google-Listen haben meist keine Koordinaten und müssen von Hand gesetzt werden.</p></details>`;
  zeichneVorschau(); zeichneOrtListe();
  if ($('oListe')) $('oListe').onchange = e => { filter.liste = e.target.value; zeichneOrte(); };
  if ($('oSuche')) $('oSuche').oninput = e => { filter.q = e.target.value; zeichneOrtListe(); };
  $('oDatei').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; e.target.value = '';
    $('oVorschau').innerHTML = '<p class="mut">Wird gelesen …</p>';
    try { const r = await M.liesDatei(f, p => inStadt(p) ? stadt.name : ''); vorschau = { ...r, neu: M.zuUebernehmen(r.orte, marken, r.eigene), notizenNeu: Z.zuUebernehmen(r.notizen, Notiz.alle()), kasseNeu: r.kasse && B ? await B.vorschau(r.kasse, r.belege) : null }; } catch { vorschau = { orte: [], neu: [], notizenNeu: [] }; }
    zeichneVorschau();
  };
}
let mehr = 30;
function zeichneOrtListe() {
  const q = glatt(filter.q), l = marken.filter(o => (!filter.liste || o.liste === filter.liste) && (!filter.art || o.art === filter.art) && (!q || glatt(o.name + o.notiz).includes(q)));
  const weit = o => pos && hatOrt(o) ? meter(pos, o) : null;
  l.sort((a, b) => pos ? (weit(a) ?? 1e9) - (weit(b) ?? 1e9) : b.am - a.am);
  $('oTreffer').innerHTML = l.slice(0, mehr).map(o => `<button class="liste" data-offen="${o.id}">${o.bild ? `<img class="mini" src="${o.bild}" alt="">` : `<span class="mini" style="background:${artVon(o).farbe}22">${artVon(o).bild}</span>`}<span style="flex:1"><b>${esc(o.name)}</b><span class="mut">${frueher(o) ? 'Früheres Hotel. ' : ''}${esc(o.notiz.split('\n')[0].slice(0, 70) || (frueher(o) ? '' : artVon(o).name))}</span></span><span class="mut r">${hatOrt(o) ? pos ? m(weit(o)) : '' : 'ohne Lage'}</span></button>`).join('') + (l.length > mehr ? `<button data-o="mehr" style="width:100%">Weitere ${l.length - mehr} zeigen</button>` : '') || (marken.length ? '<p class="mut">Kein Treffer.</p>' : '');
}
function zeichneVorschau() {
  const v = vorschau; if (!v) return $('oVorschau').innerHTML = '';
  const je = {}; for (const o of v.neu) (je[o.liste] ||= []).push(o);
  const ohne = v.neu.filter(o => !hatOrt(o)).length, K = v.kasseNeu && !v.kasseNeu.leer ? v.kasseNeu : null, zahl = (n, a, b) => n && `${n} ${n === 1 ? a : b}`;
  const kasseText = K && (K.l.map(x => `${esc(x.name)}: ${[x.neu ? 'ganze Gruppe mit ' + (zahl(x.dazu, 'Eintrag', 'Einträgen') || 'allen Personen') : zahl(x.dazu, 'fehlender Eintrag', 'fehlende Einträge'), zahl(x.ergaenzt, 'Eintrag ergänzt', 'Einträge ergänzt'), zahl(x.bilder, 'Foto', 'Fotos')].filter(Boolean).join(', ')}${x.fremd ? `. ${x.fremd} private Einträge gehören einer anderen Person und bleiben weg` : ''}`).join('<br>') || 'Orte der Zahlungen');
  $('oVorschau').innerHTML = `<div class="karte">${v.neu.length || v.notizenNeu.length || K ? `<b>${[v.neu.length && v.neu.length + ' neue Orte', v.notizenNeu.length && v.notizenNeu.length + ' neue Notizen', K && 'Kasse'].filter(Boolean).join(', ')} gefunden</b><p class="mut">Was willst du übernehmen?${ohne ? ` ${ohne} haben keine Koordinaten.` : ''}</p>${Object.entries(je).sort((a, b) => b[1].length - a[1].length).map(([l, x]) => `<label class="wahl"><input type="checkbox" value="${esc(l)}" checked> ${esc(l)} (${x.length})</label>`).join('')}${v.notizenNeu.length ? `<label class="wahl"><input type="checkbox" id="oNotizen" checked> Notizen und Erfahrungen (${v.notizenNeu.length})</label>` : ''}${K ? `<label class="wahl"><input type="checkbox" id="oKasse" checked> <span>Kasse<span class="mut" style="display:block">${kasseText}</span></span></label><p class="mut">Was auf dem Handy steht, bleibt. Ergänzt wird nur, was fehlt.</p>` : ''}<div class="zeile"><button data-o="verwerfen">Abbrechen</button><button data-o="uebernehmen" class="haupt">Übernehmen</button></div>` : `<b>${v.orte.length || v.notizen?.length || v.kasse ? 'Alles schon da' : 'Keine Orte gefunden'}</b><p class="mut">${v.orte.length || v.notizen?.length || v.kasse ? 'Alles aus dieser Datei hast du bereits.' : 'Erwartet wird eine Sicherung aus dieser App oder der Export von Google Takeout.'}</p>`}</div>`;
}
const herunter = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
/* Orte, Notizen und Kasse in eine Datei. „Verschicken“ nimmt nur Orte mit, alles andere ist privat. */
async function alleSichern(b) {
  b.disabled = true;
  try { const t = Date.now(), tag = new Date().toISOString().slice(0, 10); const k = B?.packe(); herunter(await M.sicherung(marken, Notiz.alle(), k), `unterwegs-sicherung-${tag}.json`); merke('sicherung', t); k?.fertig(); zeige(ansicht); toast('Sicherung liegt in den Downloads'); } catch { toast('Sicherung nicht möglich'); b.disabled = false; }
}
const Notiz = Z.notizen({ $, esc, lies, merke, geh, teile, sicher, glatt, sichern: alleSichern, neueId: M.neueId });
$('vOrte').onclick = async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.offen) return oeffne(b.dataset.offen);
  if (b.dataset.art) { filter.art = filter.art === b.dataset.art ? '' : b.dataset.art; for (const c of b.parentElement.children) c.setAttribute('aria-pressed', c.dataset.art === filter.art); return zeichneOrtListe(); }
  const was = b.dataset.o, tag = new Date().toISOString().slice(0, 10);
  if (was === 'hier') hierMerken();
  if (was === 'karte') { geh('vKarte'); hinweis('<b>Tippe auf eine Stelle der Karte</b><div class="mut">Dann „Ort merken“.</div>'); }
  if (was === 'mehr') { mehr += 200; zeichneOrtListe(); }
  if (was === 'verwerfen') { vorschau = null; zeichneVorschau(); }
  if (was === 'uebernehmen') {
    const an = new Set([...$('oVorschau').querySelectorAll('input:checked:not(#oNotizen,#oKasse)')].map(x => x.value)), l = vorschau.neu.filter(o => an.has(o.liste)), z = $('oNotizen')?.checked ? vorschau.notizenNeu : [], k = $('oKasse')?.checked ? vorschau.kasseNeu : null; if (!l.length && !z.length && !k) return toast('Nichts gewählt');
    const f = new Set(l.flatMap(o => o.fotos));
    b.disabled = true;
    try { if (k) await B.uebernimm(k); await M.sichereMitFotos(l, vorschau.fotos.filter(x => f.has(x.id))); marken = await M.alle(); if (z.length) Notiz.uebernimm(z); vorschau = null; navigator.storage?.persist?.().catch(() => {}); zeichneOrte(); scrollTo(0, 0); toast([l.length + z.length && l.length + z.length + ' Einträge', k && 'Kasse'].filter(Boolean).join(' und ') + ' übernommen'); } catch (e) { b.disabled = false; fehler(e); }
  }
  if (was === 'umbenennen') { const n = $('oName').value.trim(); if (!n || n === filter.liste) return; const l = marken.filter(o => o.liste === filter.liste); for (const o of l) { o.liste = n; o.geaendert = Date.now(); } try { await M.sichere(...l); filter.liste = n; zeichneOrte(); } catch (e) { fehler(e); } }
  if (was === 'listeweg') { const l = marken.filter(o => o.liste === filter.liste); if (!sicher(b, `Wirklich ${l.length} Orte löschen?`)) return; try { await M.entferne(l); marken = marken.filter(o => !l.includes(o)); filter.liste = ''; zeichneOrte(); } catch (e) { fehler(e); } }
  if (was === 'sichern') alleSichern(b);
  if (was === 'schicken') {
    b.disabled = true;
    try {
      // Browser geben .json nicht zum Teilen frei, .txt schon. Der Inhalt ist derselbe.
      const l = marken.filter(o => !filter.liste || o.liste === filter.liste), blob = await M.sicherung(l), name = `unterwegs-orte-${glatt(filter.liste) || 'alle'}-${tag}`, f = new File([blob], name + '.txt', { type: 'text/plain' });
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], text: `Meine Orte für „Unterwegs“. In der App unter Orte bei „Einlesen“ öffnen: ${adresse('')}` }); else { herunter(blob, name + '.json'); toast('Datei liegt in den Downloads'); }
    } catch (e) { if (e.name !== 'AbortError') toast(e.name === 'NotAllowedError' ? 'Bitte noch einmal tippen' : 'Verschicken nicht möglich'); }
    b.disabled = false;
  }
};

let bilder = []; // Objekt-Adressen der gerade gezeigten Fotos
function zeichneMarke() {
  const o = marke(); if (!o) return;
  const nav = o.url || (hatOrt(o) ? 'https://www.google.com/maps/search/?api=1&query=' + o.lat + ',' + o.lon : '');
  // Eine Seite ohne Scrollen: Fertig bleibt oben stehen, Name und Notiz liegen über der Tastatur
  $('vMarke').innerHTML = `<div id="mKopf" class="zeile"><button data-m="fertig" class="haupt">Fertig</button><button data-m="weg">Löschen</button></div>
  <input id="mName" aria-label="Name" value="${esc(o.name)}" maxlength="200" enterkeyhint="done">
  <textarea id="mNotiz" aria-label="Notiz" maxlength="5000" placeholder="Notiz: Was war gut, was kostet es, wann ist offen?">${esc(o.notiz)}</textarea>
  <div class="arten">${Object.entries(M.ARTEN).map(([k, a]) => `<button data-art="${k}" aria-pressed="${o.art === k}"><span>${a.bild}</span>${a.name}</button>`).join('')}</div>
  <div id="mFotos" class="fotos"></div>
  <div class="mListe"><label for="mListe">Liste</label><input id="mListe" list="mListen" value="${esc(o.liste)}" maxlength="80" autocomplete="off" placeholder="Land oder Stadt"><datalist id="mListen">${listen().map(l => `<option value="${esc(l)}">`).join('')}</datalist></div>
  <div class="zeile">${inStadt(o) ? '<button data-m="hin">Hierhin</button><button data-m="karte">Karte</button>' + (frueher(o) ? '<button data-m="hotel">Mein Hotel</button>' : '') : hatOrt(o) ? '' : '<button data-m="setzen">Lage auf Karte setzen</button><button data-m="gps">Bin gerade hier</button>'}${nav ? `<a class="haupt zweit" href="${esc(nav)}" target="_blank" rel="noopener">Google</a>` : ''}</div>
  <details><summary>${hatOrt(o) ? 'Lage ändern' : 'Lage als Koordinaten eingeben'}</summary>${hatOrt(o) ? '<div class="zeile"><button data-m="setzen">Auf der Karte setzen</button><button data-m="gps">Mein Standort</button></div>' : ''}<label for="mPunkt">Koordinaten einfügen (in Google Maps lange auf den Ort tippen und die Zahlen kopieren)</label><input id="mPunkt" autocomplete="off" placeholder="13.7466, 100.5147" value="${hatOrt(o) ? o.lat + ', ' + o.lon : ''}"></details>
  <p class="mut">Speichert automatisch, nur auf diesem Handy.</p>`;
  zeichneFotos();
  $('mName').onchange = e => { benenne(o, e.target.value.trim() || 'Ohne Namen'); sichereMarke(o); for (const b of document.querySelectorAll('#vMarke [data-art]')) b.setAttribute('aria-pressed', b.dataset.art === o.art); };
  $('mNotiz').oninput = e => { o.notiz = e.target.value; clearTimeout(tN); tN = setTimeout(() => { tN = 0; sichereMarke(o); }, 400); };
  $('mListe').onchange = e => { o.liste = e.target.value.trim() || 'Ohne Liste'; sichereMarke(o); };
  $('mListe').onfocus = e => e.target.select();
  $('mPunkt').onchange = async e => { const p = M.punktAus(e.target.value); if (!p) return toast('Keine Koordinaten erkannt'); Object.assign(o, p); await sichereMarke(o); toast('Position gesetzt'); zeichneMarke(); };
}
let tN = 0;
async function zeichneFotos() {
  const o = marke(), box = $('mFotos'); if (!o || !box) return;
  const l = await Promise.all(o.fotos.map(id => M.foto(id).catch(() => null)));
  if (marke() !== o || $('mFotos') !== box) return;
  bilder.forEach(URL.revokeObjectURL); bilder = l.map(b => b ? URL.createObjectURL(b) : '');
  box.innerHTML = `<label class="datei"><span>📷</span>Aufnehmen<input type="file" id="mKamera" accept="image/*" capture="environment"></label><label class="datei"><span>🖼️</span>Galerie<input type="file" id="mDatei" accept="image/*" multiple></label>` + bilder.map((u, i) => u ? `<button data-foto="${i}" aria-label="Foto ${i + 1} groß"><img src="${u}" alt=""></button>` : '').join('');
  box.classList.toggle('leer', !bilder.some(Boolean));
  for (const i of ['mKamera', 'mDatei']) $(i).onchange = e => { const l = [...e.target.files]; e.target.value = ''; neueFotos(o, l); };
}
/* Nie still bleiben: Abbruch melden, und beendet Android die App während der Aufnahme, nach dem Neustart wieder an dieselbe Stelle */
const fotoFeld = e => e.target.matches?.('input[type=file][accept^=image]');
document.addEventListener('click', e => { if (fotoFeld(e)) merke('fotoOffen', { am: Date.now(), ort: ansicht === 'vMarke' ? offenId : null }); });
document.addEventListener('change', e => { if (fotoFeld(e)) merke('fotoOffen', null); }, true);
document.addEventListener('cancel', e => { if (fotoFeld(e)) { merke('fotoOffen', null); toast('Kein Foto übernommen. Klappt es mit der Kamera nicht, nimm es mit der Kamera-App auf und wähle es aus der Galerie.'); } }, true);
function fotoVerloren() {
  const f = lies('fotoOffen', null); if (!f) return; merke('fotoOffen', null);
  if (Date.now() - f.am > 9e5) return;
  if (f.ort && marken.some(o => o.id === f.ort)) oeffne(f.ort); else if (!f.ort && B) geh('vKasse'); else return;
  toast('Android hat die App während der Aufnahme beendet, das Foto fehlt. Nimm es mit der Kamera-App auf und wähle es aus der Galerie.');
}
/* Sehr große Aufnahmen scheitern manchmal beim direkten Weg, dann über ein Bildelement */
async function leseBild(d) {
  if (!d.size) throw new Error('leer');
  try { return await createImageBitmap(d, { imageOrientation: 'from-image' }); } catch { /* zweiter Weg */ }
  const u = URL.createObjectURL(d), i = new Image();
  try {
    i.src = u; await i.decode(); const f = Math.min(1, 1600 / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(i.naturalWidth * f); c.height = Math.round(i.naturalHeight * f); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); return await createImageBitmap(c);
  } finally { URL.revokeObjectURL(u); }
}
/* Verkleinern spart Platz und entfernt nebenbei die Aufnahmedaten samt GPS aus dem Bild */
async function kleiner(bild, max, q, quadrat) {
  const f = quadrat ? Math.max(max / bild.width, max / bild.height) : Math.min(1, max / Math.max(bild.width, bild.height)), w = Math.round(bild.width * f), h = Math.round(bild.height * f), c = document.createElement('canvas');
  c.width = quadrat ? max : w; c.height = quadrat ? max : h; c.getContext('2d').drawImage(bild, (c.width - w) / 2, (c.height - h) / 2, w, h);
  return quadrat ? c.toDataURL('image/jpeg', q) : new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('leer')), 'image/jpeg', q));
}
async function neueFotos(o, dateien) {
  if (!dateien.length) return toast('Es kam kein Foto an. Bitte noch einmal oder aus der Galerie wählen.');
  toast('Foto wird gespeichert …');
  let schlecht = 0, gut = 0;
  for (const d of dateien) {
    let b; try { b = await leseBild(d); } catch { schlecht++; continue; }
    try {
      const f = { id: M.neueId(), blob: await kleiner(b, 1600, .82) }, n = { ...o, fotos: [...o.fotos, f.id], bild: o.bild || await kleiner(b, 112, .75, true), geaendert: Date.now() };
      await M.sichereMitFotos([n], [f]); o.fotos = n.fotos; o.bild = n.bild; o.geaendert = n.geaendert; gut++;
    } catch (e) { fehler(e); break; } finally { b.close(); }
  }
  if (schlecht) toast(`${schlecht} ${schlecht === 1 ? 'Datei ließ' : 'Dateien ließen'} sich nicht als Foto lesen. Bitte noch einmal aufnehmen.`); else if (gut === dateien.length) toast(gut === 1 ? 'Foto gespeichert' : gut + ' Fotos gespeichert');
  zeichneFotos();
}
$('vMarke').onclick = async e => {
  const b = e.target.closest('button'), o = marke(); if (!b || !o) return;
  if (b.dataset.foto) { const i = +b.dataset.foto; $('gross').dataset.i = i; return zeigeFoto(bilder[i], loescheFoto); }
  if (b.dataset.art) { o.art = b.dataset.art; for (const c of b.parentElement.children) c.setAttribute('aria-pressed', c === b); await sichereMarke(o); return zeichneMarke(); }
  const was = b.dataset.m;
  if (was === 'hin') los('marke:' + o.id);
  if (was === 'hotel') { setzeHotel(o); zeichneMarke(); }
  if (was === 'karte') { merke('meine', true); geh('vKarte'); haltKarte('marke:' + o.id, true); }
  if (was === 'setzen') { geh('vKarte'); setzen = o.id; zeichneKarte(); }
  if (was === 'gps') { if (!pos) return toast('Noch kein Standort'); o.lat = +pos.lat.toFixed(6); o.lon = +pos.lon.toFixed(6); await sichereMarke(o); toast('Position gesetzt'); zeichneMarke(); }
  if (was === 'fertig') { if (tN) { clearTimeout(tN); tN = 0; await sichereMarke(o); } history.back(); }
  if (was === 'weg' && sicher(b, 'Wirklich löschen?')) { clearTimeout(tN); try { await M.entferne([o]); marken = marken.filter(x => x !== o); blattZu(); history.back(); } catch (e) { fehler(e); } }
};
$('grossZu').onclick = () => $('gross').close();
/* weg: löscht das gezeigte Foto. Ohne weg nur ansehen. */
let fotoWeg = null;
function zeigeFoto(url, weg) { fotoWeg = weg; $('grossBild').src = url; const b = $('fotoWeg'); b.classList.toggle('hide', !weg); b.classList.remove('warn'); b.textContent = 'Foto löschen'; delete b.dataset.sicher; $('gross').showModal(); }
$('fotoWeg').onclick = e => { if (fotoWeg && sicher(e.target, 'Wirklich löschen?')) fotoWeg(); };
async function loescheFoto() {
  const o = marke(), i = +$('gross').dataset.i; if (!o) return;
  const id = o.fotos[i], n = { ...o, fotos: o.fotos.filter(x => x !== id), geaendert: Date.now() };
  if (!i) { const b = n.fotos[0] && await M.foto(n.fotos[0]), x = b && await createImageBitmap(b); n.bild = x ? await kleiner(x, 112, .75, true) : ''; }
  try { await M.ohneFoto(n, id); Object.assign(o, n); $('gross').close(); zeichneFotos(); } catch (e) { fehler(e); }
}

/* Fahrpläne */
const STATUS = { primary: 'Mit Betreiber oder Behörde abgeglichen', indirect: 'Nur indirekt geprüft', mixed: 'Teilweise bestätigt', window: 'Nur Betriebsfenster bestätigt', unverified: 'Erste und letzte Fahrt nicht bestätigt' };
const TAGE = { daily: 'täglich', weekday: 'Mo bis Fr', sat: 'Sa', sun: 'So', weekend: 'Sa, So, Feiertag', sunholiday: 'So, Feiertag' };
const tarifText = t => t.typ === 'fest' ? geld({ von: t.preis, bis: t.preis, ca: t.ca }) : t.typ === 'spanne' ? geld({ von: t.von, bis: t.bis, ca: t.ca }) : t.typ === 'stationen' ? geld({ von: t.tabelle[0], bis: t.tabelle.at(-1), ca: t.ca }) : t.typ === 'zonen' ? geld({ von: t.kern[0], bis: t.deckel }) : t.typ === 'abschnitte' ? geld({ von: t.vor, bis: t.ganz }) : t.typ === 'paar' ? 'ab ' + geld({ von: Math.min(...Object.values(t.paare)), bis: Math.min(...Object.values(t.paare)) }) : 'Preis vor Ort';
function zeichnePlan() {
  $('vPlan').innerHTML = '<h2>Boote</h2><p class="mut">Zeiten gelten am Startanleger, nicht an deinem Halt.</p>' + Object.values(stadt.linien).filter(l => l.art === 'boot').map(l => `<details><summary><i class="punkt" style="background:${l.farbe}"></i><span style="flex:1">${esc(l.name)}</span><span class="mut">${tarifText(stadt.tarife[l.tarif])}</span></summary><div>${esc(l.erkennen)}</div><div class="${l.status === 'primary' ? 'mut' : 'warn'}">${STATUS[l.status] || 'Nicht bestätigt'}</div><table><tr><th>Strecke</th><th>Erste</th><th>Letzte</th></tr>${l.fahrten.map(f => `<tr><td>${esc(f.direction.replace(' ≈', ''))}<br><span class="mut">${TAGE[f.day] || f.day}, ${esc(f.rhythm)}</span>${f.window ? `<br><span class="mut">${esc(f.window)}</span>` : ''}</td><td>${esc(f.first)}</td><td>${esc(f.last)}</td></tr>`).join('')}</table><p class="mut">${esc(l.pruefung)} ${esc(l.hinweis)}</p><p class="mut">Quellen: ${l.quellen.map(i => `<a href="${esc(stadt.quellen[i].url)}" target="_blank" rel="noopener">${esc(stadt.quellen[i].name)}</a>`).join(', ')}</p></details>`).join('')
    + '<h2>Bahnen</h2>' + Object.values(stadt.linien).filter(l => l.art === 'bahn').map(l => `<div class="karte neben"><span><i class="punkt" style="background:${l.farbe}"></i>${esc(l.name)}<br><span class="mut">${esc(l.richtung[1])} bis ${esc(l.richtung[0])}</span></span><span class="mut">${tarifText(stadt.tarife[l.tarif])}</span></div>`).join('') + '<p class="mut">Bahnen fahren etwa von 05:30 bis 24:00 Uhr alle paar Minuten. Die letzte Bahn hängt an der Station aus.</p>';
}

/* Mehr */
function zeichneMehr() {
  const k = lies('kurs:' + stadt.waehrung.code, null);
  $('vMehr').innerHTML = `
  <h2>Personen</h2><div class="zeile"><button data-p="-1" aria-label="Weniger">−</button><div class="karte" style="text-align:center;margin:0" id="pZahl">${personen()}</div><button data-p="1" aria-label="Mehr">+</button></div>
  ${hotelKasten()}
  <h2>Wechselkurs</h2><div class="zeile"><input id="kurs" inputmode="decimal" autocomplete="off" aria-label="${esc(stadt.waehrung.code)} für 1 Euro" placeholder="${esc(stadt.waehrung.code)} für 1 Euro" value="${k ? String(k.rate).replace('.', ',') : ''}"><button data-kurs>Tageskurs holen</button></div><p class="mut">${k ? esc(stadt.waehrung.code) + ' für 1 Euro, ' + (k.hand ? 'von Hand' : 'Tageskurs') + ' vom ' + new Date(k.am).toLocaleDateString('de-DE') : 'Ohne Kurs zeigt die App nur ' + esc(stadt.waehrung.code) + '.'}</p>
  <h2>Anzeige</h2><select id="farbWahl" aria-label="Hell oder dunkel">${[['auto', 'Wie das Handy'], ['hell', 'Hell'], ['dunkel', 'Dunkel']].map(([k, t]) => `<option value="${k}" ${lies('farbe', 'auto') === k ? 'selected' : ''}>${t}</option>`).join('')}</select>
  ${B && !/iPhone|iPad|iPod/.test(navigator.userAgent) ? '<h2>Schnelllink zur Kasse</h2><div class="zeile"><a class="haupt zweit" href="kasse/">Eigenes Symbol anlegen</a></div><p class="mut">Öffnet vom Startbildschirm direkt die Betragseingabe. Nur für Android.</p>' : ''}
  <h2>Weitergeben</h2><div class="zeile"><button data-app>App an Mitreisende schicken</button></div>
  <h2>Auf den Startbildschirm</h2><p class="mut">Android, Chrome: Menü mit den drei Punkten, dann „App installieren“ oder „Zum Startbildschirm“.<br>iPhone, Safari: Teilen, dann „Zum Home-Bildschirm“.<br>Einmal mit Internet öffnen, bis oben „offline bereit“ steht.</p>
  ${staedte.length > 1 ? `<h2>Stadt</h2><select id="stadtWahl">${staedte.map(s => `<option value="${esc(s.id)}" ${s.id === stadt.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>` : ''}
  <h2>Version</h2><p id="stand" class="mut">${version ? 'Stand ' + version.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' Uhr' : 'Stand nicht lesbar'}</p><div class="zeile"><button data-update>Jetzt aktualisieren</button></div>
  <h2>Gut zu wissen</h2><ul class="mut" style="padding-left:20px">${stadt.hinweise.map(x => `<li>${esc(x)}</li>`).join('')}<li>Dein Standort bleibt auf dem Handy. Erst „Google Maps öffnen“ führt zu Google.</li><li>Private Ausgaben bleiben auf diesem Handy. Niemand sonst sieht sie, auch nicht, wenn du die App weitergibst.</li>${B ? '<li>Was du in der Kasse für die Gruppe einträgst, liegt bei Google Firebase und ist für alle in der Gruppe sichtbar.</li>' : ''}</ul>
  ${stadt.umstieg ? `<details><summary>Quellen für Stationen und Umsteigen</summary><p class="mut">Ausgänge, Gleise, Etagen und Bezahlen, Stand 02.01.2027. Bis auf Sam Yan nicht vor Ort geprüft, im Zweifel gilt das Schild. Gleise aus OpenStreetMap: Die Richtung ist aus der Lage der Bahnsteige abgeleitet.</p>${Object.values(stadt.umstieg.quellen).map(q => `<p>${q.url ? `<a href="${esc(q.url)}" target="_blank" rel="noopener">${esc(q.name)}</a>` : esc(q.name)}</p>`).join('')}</details>` : ''}
  <details><summary>Preisquellen</summary><table>${Object.values(stadt.tarife).filter(t => t.typ !== 'offen').map(t => `<tr><td>${esc(t.name)}</td><td>${tarifText(t)}</td><td>${t.quelle ? `<a href="${esc(t.quelle.url)}" target="_blank" rel="noopener">${esc(t.quelle.name)}</a>` : 'Richtwert, nicht beim Betreiber belegt'}</td></tr>`).join('')}</table></details>
  <details><summary>Lagedaten und Lizenz</summary><p class="mut">${esc(stadt.geodaten.text)}, ${esc(stadt.geodaten.lizenz)}, Stand ${new Date(stadt.geodaten.stand).toLocaleDateString('de-DE')}. <a href="${stadt.geodaten.url}" target="_blank" rel="noopener">Lizenz</a>, <a href="${stadt.geodaten.quelle}" target="_blank" rel="noopener">Quelle</a>, <a href="staedte/${stadt.id}.json">Datendatei</a>.</p></details>`;
  if ($('hName')) { $('hName').onchange = benenneHotel; if (hotelName) { $('hotelBox').scrollIntoView(); $('hName').focus({ preventScroll: true }); $('hName').select(); } } hotelName = false;
  $('farbWahl').onchange = e => { merke('farbe', e.target.value); farbe(); };
  $('kurs').onchange = () => { const v = +$('kurs').value.replace(',', '.'); if (v > 0) { merke('kurs:' + stadt.waehrung.code, { rate: v, am: Date.now(), hand: true }); zeichneMehr(); } else toast('Kurs ungültig'); };
  if ($('stadtWahl')) $('stadtWahl').onchange = e => { merke('stadt', e.target.value); location.href = location.pathname; };
}
$('vMehr').onclick = async e => {
  if (e.target.closest('[data-update]')) return sucheUpdate(true);
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.p) { merke('personen', Math.min(20, Math.max(1, personen() + +b.dataset.p))); $('pZahl').textContent = personen(); }
  if (b.dataset.h === 'hier') { if (!pos || weitWeg() || pos.acc > 300) return toast(weitWeg() ? 'Du bist nicht in ' + stadt.name : 'Standort noch zu ungenau'); b.disabled = true; await neuesHotel({ lat: +pos.lat.toFixed(6), lon: +pos.lon.toFixed(6) }, 100); zeichneMehr(); }
  if (b.dataset.h === 'name') benenneHotel();
  if (b.dataset.h === 'karte') { geh('vKarte'); setzen = 'hotel'; zeichneKarte(); }
  if (b.dataset.hja) { await behalteAltes(null, 0); setzeHotel(marken.find(o => o.id === b.dataset.hja)); zeichneMehr(); }
  if (b.dataset.h === 'halt') sucheAuf('hotel');
  if (b.dataset.h === 'weg') { localStorage.removeItem(K + sk('hotel')); if (lies(sk('hotelOrt'), null) === 'keins') localStorage.removeItem(K + sk('hotelOrt')); zeichneMehr(); }
  if ('kurs' in b.dataset) holeKurs(true);
  if ('app' in b.dataset) teile('Unterwegs in ' + stadt.name + ': Richtung, Weg und Preis', adresse(''));
};
async function holeKurs(tipp) {
  const c = stadt.waehrung.code, k = lies('kurs:' + c, null);
  if (!tipp && k && (k.hand || Date.now() - k.am < 864e5)) return;
  try { const j = await (await fetch('https://api.frankfurter.dev/v2/rate/eur/' + c.toLowerCase())).json(); if (!(j.rate > 0)) throw 0; merke('kurs:' + c, { rate: j.rate, am: Date.now() }); if (ansicht === 'vMehr' && tipp) zeichneMehr(); }
  catch { if (tipp) toast('Kurs nicht geladen, bitte von Hand eintragen'); }
}

/* Los */
async function lade() {
  const p = new URLSearchParams(location.search);
  staedte = await (await fetch('staedte/liste.json')).json();
  const s = staedte.find(x => x.id === (p.get('stadt') || lies('stadt', ''))) || staedte[0];
  stadt = await (await fetch(s.datei)).json(); N = netz(stadt);
  if (stadt.landDatei) {
    const [land, b] = await Promise.all([stadt.landDatei, 'bilder.json'].map(async f => (await fetch(f)).json()));
    H = hilfe({ $, esc, lies, merke, toast, geh, teile, geld, euro, land, bilder: b.bilder, kasse: !!firebase, pos: () => pos, naheHalt: () => { const n = !weitWeg() && nahe(stadt, pos, 12, 2000).find(x => !x.drueben); return n ? n.h.name : ''; } });
  }
  // Fahrpläne und Einstellungen sind Kacheln in der Hilfe. Ohne Landesdaten gibt es keine Hilfe, dann stehen sie unten.
  $('hilfeKnopf').classList.toggle('hide', !H); $('planKnopf').classList.toggle('hide', !!H); $('mehrKnopf').classList.toggle('hide', !!H);
  if (firebase) {
    B = kassenbuch({ $, esc, lies, merke, toast, geh, teile, adresse, sicher, herunter, tagName, config: firebase, stadt: () => stadt, pos: () => pos, reisekasse: () => G.ausgaben(lieseReisekasse()), reiseWechsel: () => G.geldwechsel(lieseReisekasse()), reiseBelege: id => G.belegIds(lieseReisekasse(), id), ortFehler: () => gpsFehler, allesSichern: alleSichern, kleiner, leseBild, fehler, zeigeFoto, aufKarte: geldZeigen, neuGezeichnet: kasseNeu,
      // Selbst eingetragener Kurs zuerst, dann der aus der Reisekasse, dann der Tageskurs
      kurs: c => { const k = lies('kurs:' + c, null); let r = null; if (c === 'THB' && !k?.hand) try { r = JSON.parse(localStorage.getItem('reisekasse:set'))?.rate; } catch { /* keine Reisekasse */ } return r > 0 ? r : k?.rate; },
      setzeKurs: (c, rate) => { if (rate) merke('kurs:' + c, { rate, am: Date.now(), hand: true }); else { localStorage.removeItem('unterwegs:kurs:' + c); holeKurs(); } } });
    $('kasseKnopf').classList.remove('hide');
  }
  try { marken = await M.alle(); } catch { /* privater Modus: App läuft ohne eigene Orte */ }
  try { holeRoute(); } catch { routeZu(); }
  history.replaceState(null, ''); zeige('vStart'); gpsAn(); if (stadt.karte) grundDaten().catch(() => {}); kompass(false); holeKurs();
  const ein = location.hash; if (B && ein.includes('gruppe=')) { history.replaceState(null, '', location.pathname + location.search); B.einladung(ein); }
  if (B && p.has('kasse')) { history.replaceState(null, '', location.pathname); B.schnell(); }
  fotoVerloren();
  const nach = p.get('nach'); if (nach) { history.replaceState(null, '', location.pathname); los(nach); }
}
lade().catch(() => { $('meldung').textContent = 'Die Stadtdaten konnten nicht geladen werden. Bitte mit Internet neu öffnen.'; $('meldung').classList.remove('hide'); });
/* Update: Der Hintergrunddienst meldet, sobald neue Dateien vollständig geladen sind. Neu gestartet wird nur auf Tipp. */
const update = { am: null, zeit: 0, laut: false, uhr: 0 };
const eigenerStand = fetch('version.json').then(r => r.json()).then(v => { update.am = v.am; version = new Date(v.am); if (ansicht === 'vMehr') zeichneMehr(); }).catch(() => {});
async function sucheUpdate(tipp) {
  const da = $('neu').classList.contains('hide'); if (tipp && !da) return ladeNeu();
  if (!navigator.serviceWorker?.controller) return tipp && location.reload();
  clearTimeout(update.uhr); update.zeit = Date.now(); if (tipp) { update.laut = true; toast('Suche Update, das kann bei schwachem Netz dauern'); }
  navigator.serviceWorker.getRegistration().then(r => r?.update()).catch(() => {});
  navigator.serviceWorker.controller.postMessage('suche');
}
// Eine angefangene Eingabe geht beim Neuladen verloren, deshalb erst speichern lassen
const offeneEingabe = () => [...document.querySelectorAll('main:not(.hide):not(#vSuche):not(#vMehr) :is(textarea,input:not([type=checkbox],[type=radio],[type=file],[type=search]))')].some(e => e.offsetParent && e.value !== e.defaultValue);
const ladeNeu = () => offeneEingabe() ? toast('Bitte erst deine Eingabe speichern, dann aktualisieren') : location.reload();
$('neu').onclick = ladeNeu;
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('message', async e => {
    await eigenerStand; const { ok, am } = e.data, neu = !!am && am !== update.am;
    if (neu) { $('toast').classList.add('hide'); $('neu').classList.remove('hide'); }
    else if (update.laut) toast(ok ? 'Du hast die neueste Version' : 'Netz zu schwach. Ich versuche es weiter, solange die App offen ist');
    update.laut = false;
    if (!ok && !neu) update.uhr = setTimeout(() => sucheUpdate(), 30000);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - update.zeit > 6e4) sucheUpdate(); });
  addEventListener('online', () => sucheUpdate());
  navigator.serviceWorker.ready.then(() => setTimeout(() => sucheUpdate(), 1500));
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').then(() => navigator.serviceWorker.ready).then(() => { $('offline').textContent = 'offline bereit'; }).catch(() => { $('offline').textContent = 'nur mit Internet'; });
