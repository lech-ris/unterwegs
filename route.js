// Routen, Preise und Entfernungen. Kennt keine Stadt und keine Oberfläche: alles kommt aus staedte/*.json.
const STEG = 60, RAND = 25; // Meter
const R = 6371000, rad = x => x * Math.PI / 180;
export function meter(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lon - a.lon) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
export function peilung(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}
// Luftlinie mal 1,3 Umweg bei 70 m pro Minute
export const gehMin = m => m * 1.3 / 70;

const seite = (p, q, r) => (q[1] - p[1]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[1] - p[1]);
export function ueberFluss(fluss, a, b) {
  const p = [a.lat, a.lon], q = [b.lat, b.lon];
  for (let i = 1; i < (fluss || []).length; i++) {
    const c = fluss[i - 1], d = fluss[i];
    if (seite(p, q, c) * seite(p, q, d) < 0 && seite(c, d, p) * seite(c, d, q) < 0) return true;
  }
  return false;
}
/** Stelle auf einer Linie aus [lat, lon]-Punkten, die einem Ort am nächsten liegt. */
function lot(l, o, c) {
  let b = null;
  for (let i = 1; i < l.length; i++) {
    const [a, z] = [l[i - 1], l[i]], dx = (z[1] - a[1]) * c, dy = z[0] - a[0], t = Math.max(0, Math.min(1, ((o.lon - a[1]) * c * dx + (o.lat - a[0]) * dy) / (dx * dx + dy * dy || 1)));
    const p = [a[0] + dy * t, a[1] + (z[1] - a[1]) * t], m = meter(o, { lat: p[0], lon: p[1] });
    if (!b || m < b.m) b = { m, i, t, p };
  }
  return b;
}
const stueck = (l, a, b) => a.i + a.t <= b.i + b.t ? [a.p, ...l.slice(a.i, b.i), b.p] : [b.p, ...l.slice(b.i, a.i), a.p].reverse();
/** Verlauf einer Route für die Karte: je Schritt [lat, lon]-Punkte. Boote folgen dem Wasser, Fußwege sind Luftlinie. */
export function verlauf(stadt, r, wasserwege = {}) {
  const c = Math.cos(rad(stadt.mitte[0])), pt = o => [o.lat, o.lon]; let vor = hatOrt(r.von) ? r.von : null;
  return r.schritte.map(s => {
    const a = s.art === 'fahrt' ? s.von : vor, b = s.nach; vor = hatOrt(b) ? b : vor;
    if (!hatOrt(a) || !hatOrt(b)) return null;
    let l = [pt(a), pt(b)];
    if (s.verkehr === 'bahn') {
      const h = stadt.linien[s.linie].halte, [x, y] = [s.pos[0], s.pos.at(-1)];
      l = h.filter(([, p]) => p >= Math.min(x, y) && p <= Math.max(x, y)).sort((p, q) => (p[1] - q[1]) * (x <= y ? 1 : -1)).map(([id]) => stadt.halte[id]).filter(hatOrt).map(pt);
    } else if (s.verkehr === 'boot' || s.art === 'bord') {
      const w = wasserwege[s.linie] || stadt.fluss || [], u = lot(w, a, c), v = lot(w, b, c);
      if (u?.m < 400 && v?.m < 400) l = [pt(a), ...stueck(w, u, v), pt(b)];
    }
    return { art: s.art, farbe: s.farbe, l };
  }).filter(Boolean);
}

/** Zwischenpunkte für die ganze Strecke in Google Maps: Ein- und Ausstiege ab Schritt `ab`, dazu je ein Halt in großen Bögen.
    Google nimmt im Handy-Browser nur 3 Zwischenpunkte an, sonst 9 (developers.google.com/maps/documentation/urls). Bögen füllen deshalb nur bis 3 auf. */
export function etappen(stadt, r, ab = 0) {
  const fahrten = r.schritte.slice(ab).filter(s => s.art !== 'fuss'), l = [], bogen = [], ziel = r.schritte.at(-1).nach;
  fahrten.forEach((s, i) => {
    if (s.art === 'fahrt' && !(ab && i === 0 && r.schritte[ab] === s)) l.push({ o: s.von, n: i });
    const [a, b] = [s.von, s.nach]; let best = null;
    if (s.art === 'fahrt' && hatOrt(a) && hatOrt(b)) for (const h of s.ids.slice(1, -1).map(id => stadt.halte[id]).filter(hatOrt)) { const m = meter(a, h) + meter(h, b) - meter(a, b); if (m > 300 && (!best || m > best.m)) best = { o: h, m, n: i + .5 }; }
    if (best) bogen.push(best);
    l.push({ o: s.nach, n: i + .9 });
  });
  const p = []; let vor = ab ? null : r.von;
  for (const x of l) if (hatOrt(x.o)) { if (!(hatOrt(vor) && meter(vor, x.o) < 250)) p.push(x); vor = x.o; }
  while (p.length && hatOrt(ziel) && meter(p.at(-1).o, ziel) < 150) p.pop();
  for (const b of bogen.sort((x, y) => y.m - x.m)) if (p.length < 3) p.push(b);
  return p.sort((x, y) => x.n - y.n).slice(0, 9).map(x => [+x.o.lat.toFixed(5), +x.o.lon.toFixed(5)]);
}

/** Der befahrene Teil des Flusses, vom ersten bis zum letzten Anleger, als [lat, lon]-Punkte für die Karte. */
export function bootsweg(stadt) {
  const l = stadt.fluss || [], c = Math.cos(rad(stadt.mitte[0])), da = new Set(stadt.fahrten.flatMap(f => f.halte)), orte = [];
  for (const [id, h] of Object.entries(stadt.halte)) if (h.art === 'boot' && hatOrt(h) && da.has(id)) {
    const b = lot(l, h, c);
    if (b?.m < 400) orte.push(b);
  }
  if (orte.length < 2) return [];
  orte.sort((a, b) => a.i + a.t - b.i - b.t);
  const v = orte[0], n = orte.at(-1);
  return stueck(l, v, n);
}
export const hatOrt = h => Number.isFinite(h?.lat);

/** Halte nach Entfernung. Am Anleger zählt dessen Ufer, auf dem Fluss (p.wasser) gibt es kein falsches Ufer. */
export function nahe(stadt, p, n = 5, max = 3000) {
  const l = Object.entries(stadt.halte).filter(([, h]) => hatOrt(h))
    .map(([id, h]) => ({ id, h, m: meter(p, h) })).filter(x => x.m <= max).sort((a, b) => a.m - b.m);
  const steg = l.find(x => x.h.art === 'boot'), q = steg?.m <= STEG ? steg.h : p;
  return l.map(x => ({ ...x, drueben: !p.wasser && ueberFluss(stadt.fluss, q, x.h) })).slice(0, n);
}

/** Mitten auf dem Fluss? Ufernahe Punkte und Anleger zählen als Land, sonst würde ungenaues GPS im Hotel zum Boot. */

export function aufWasser(stadt, p) {
  if (!stadt.wasser || p.acc > 60 || Object.values(stadt.halte).some(h => h.art === 'boot' && hatOrt(h) && meter(p, h) <= STEG)) return false;
  const kx = 111320 * Math.cos(rad(p.lat)), ky = 111320;
  return stadt.wasser.some(w => {
    let innen = false, rand = Infinity;
    for (let i = 0, j = w.length - 1; i < w.length; j = i++) {
      const ax = (w[j][1] - p.lon) * kx, ay = (w[j][0] - p.lat) * ky, bx = (w[i][1] - p.lon) * kx, by = (w[i][0] - p.lat) * ky, dx = bx - ax, dy = by - ay;
      if ((ay > 0) !== (by > 0) && ax - ay * dx / dy > 0) innen = !innen;
      const u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      rand = Math.min(rand, Math.hypot(ax + u * dx, ay + u * dy));
    }
    return innen && rand > RAND;
  });
}

/** Nummer am Halt, wie sie auf den Schildern steht ("N8", "BL22"). An Umsteigestationen mit Linie nur deren Nummer. Kürzel ohne Ziffer sind eigene der App, außer CEN. */
export function nummer(stadt, h, linie) {
  const teile = (h?.code || '').split(' / ').filter(c => /^[A-Z]{1,2}\d|^CEN$/.test(c)); if (teile.length < 2 || !linie) return teile.join('/');
  const art = c => c.match(/^[A-Z]+/)[0], arten = new Set((stadt.linien[linie].halte || []).map(([id]) => stadt.halte[id].code).filter(c => !c.includes(' / ')).map(art));
  return teile.find(c => arten.has(art(c))) || teile.join('/');
}
/** Himmelsrichtung ab einem Halt in Grad: zum ersten Halt voraus, der mindestens 1,5 km entfernt ist. Die Endstation taugt nicht, weil Fluss und Linien Bögen machen. */
export function fahrtGrad(stadt, halte, i, r) {
  const a = stadt.halte[halte[i]]; let ziel = null; if (!hatOrt(a)) return null;
  for (let j = i + r; j >= 0 && j < halte.length; j += r) { const h = stadt.halte[halte[j]]; if (hatOrt(h)) { ziel = h; if (meter(a, h) >= 1500) break; } }
  return ziel && peilung(a, ziel);
}
/** Was fährt an diesem Halt: je Linie und Richtung der Stand jetzt, der nächste Beginn oder "aus". */
export function abfahrten(n, id, wann) {
  const je = new Map();
  for (const s of n.dienst) if (s.plan) for (const r of [1, -1]) {
    const i = s.halte.indexOf(id), ende = r === 1 ? s.halte.length - 1 : 0; if (i < 0 || i === ende) continue;
    const p = s.plan[wann.tag]?.[r], ver = r === 1 ? s.ab[i] : s.ab.at(-1) - s.ab[i], k = s.linie + r + s.halte[ende];
    let x = { linie: s.linie, r, bis: s.halte[ende], grad: fahrtGrad(n.stadt, s.halte, i, r), stand: 'aus' };
    if (p && !p.f) x = { ...x, stand: 'unklar', takt: p.t };
    else if (p) {
      const f = p.f.map(([a, b]) => [a + ver, b + ver]), jetzt = f.find(([a, b]) => wann.min >= a && wann.min <= b), dann = f.find(([a]) => a > wann.min);
      if (jetzt) x = { ...x, stand: 'jetzt', takt: p.t, letzte: jetzt[1], unsicher: !!p.u }; else if (dann) x = { ...x, stand: 'spaeter', ab: dann[0], unsicher: !!p.u };
    }
    const rang = ['jetzt', 'unklar', 'spaeter', 'aus'], v = je.get(k);
    if (!v || rang.indexOf(x.stand) < rang.indexOf(v.stand) || x.stand === 'spaeter' && v.stand === 'spaeter' && x.ab < v.ab) je.set(k, x);
  }
  return [...je.values()];
}

/** Wochentag, Uhrzeit und Feiertag in der Zeitzone der Stadt. */
export function uhr(stadt, d = new Date()) {
  const t = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: stadt.zeitzone, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(d).map(p => [p.type, p.value]));
  const frei = stadt.feiertage.includes(t.month + '-' + t.day);
  return { min: +t.hour * 60 + +t.minute, tag: frei ? 'holiday' : t.weekday === 'Sat' ? 'sat' : t.weekday === 'Sun' ? 'sun' : 'weekday' };
}

/** Netz einmal aufbauen: Halte, dazu je Linie und Richtung eigene Knoten für "im Fahrzeug". */
export function netz(stadt) {
  const kanten = {}, add = (a, b, k) => (kanten[a] ??= []).push({ zu: b, ...k });
  const dienst = [];
  for (const [id, l] of Object.entries(stadt.linien)) if (l.art === 'bahn') {
    const pos = l.halte.map(h => h[1]);
    dienst.push({ id, linie: id, halte: l.halte.map(h => h[0]), pos, min: pos.slice(1).map((p, i) => Math.abs(p - pos[i]) * l.min) });
  }
  for (const f of stadt.fahrten) dienst.push(f);
  for (const s of dienst) {
    const ab = [0]; s.min.forEach(m => ab.push(ab.at(-1) + m)); s.ab = ab;
    for (const r of [1, -1]) {
      if (s.plan && !Object.values(s.plan).some(p => p[r])) continue;
      s.halte.forEach((h, i) => {
        const k = `${s.id}#${r}#${i}`, j = i + r;
        if (j >= 0 && j < s.halte.length) {
          add('h:' + h, k, { art: 'ein', s, r, i });
          add(k, `${s.id}#${r}#${j}`, { art: 'fahrt', min: Math.abs(ab[j] - ab[i]), s, r, i, j });
        }
        if (i - r >= 0 && i - r < s.halte.length) add(k, 'h:' + h, { art: 'aus' });
      });
    }
  }
  for (const [a, b, m] of stadt.wege) { add('h:' + a, 'h:' + b, { art: 'fuss', min: m }); add('h:' + b, 'h:' + a, { art: 'fuss', min: m }); }
  return { stadt, kanten, dienst };
}

function einstieg(stadt, e, zeit, wann) {
  if (!e.s.plan) {
    const [a, b] = stadt.bahnbetrieb;
    if (!wann.egal && (zeit < a || zeit > b)) return null;
    return { warten: stadt.linien[e.s.linie].warten };
  }
  const p = e.s.plan[wann.tag]?.[e.r];
  if (!p) return null;
  const halb = p.t / 2;
  if (wann.egal || !p.f) return { warten: halb, unsicher: !!p.u || !p.f };
  const ver = e.r === 1 ? e.s.ab[e.i] : e.s.ab.at(-1) - e.s.ab[e.i];
  for (const [a0, b0] of p.f) {
    const a = a0 + ver, b = b0 + ver;
    if (zeit > b) continue;
    const w = Math.max(0, a - zeit);
    if (w > 45) return null;
    return { warten: w + Math.min(halb, b - Math.max(zeit, a)), unsicher: !!p.u, letzte: b, geschaetzt: ver > 0 };
  }
  return null;
}

/** Ziel oder Start auflösen: "ziel:watpho", "r_siam" oder { lat, lon, name }. */
export function ort(stadt, k) {
  if (k && typeof k === 'object') return { name: k.name || 'Dein Standort', lat: k.lat, lon: k.lon, wasser: k.wasser, kurs: k.kurs, punkt: true };
  if (k?.startsWith('ziel:')) { const z = stadt.ziele.find(z => z.id === k.slice(5)); return z && { name: z.name, key: k, lat: z.lat, lon: z.lon, zugang: z.zugang }; }
  const h = stadt.halte[k];
  return h && { name: h.name, key: k, lat: h.lat, lon: h.lon, halt: k, zugang: [[k, 0]] };
}
/* An Bord: Anleger, an denen gerade Flussboote halten, bei bekannter Fahrtrichtung (kurs) nur die voraus */
function anBord(n, o, wann) {
  const st = n.stadt, l = Object.entries(st.halte).filter(([, h]) => h.art === 'boot' && hatOrt(h)).map(([id, h]) => ({ id, h, m: meter(o, h) }))
    .filter(x => x.m < 12000 && n.dienst.some(s => s.plan && s.halte.length > 5 && s.halte.includes(x.id)) && abfahrten(n, x.id, wann).some(a => a.stand === 'jetzt'));
  const fluss = l.filter(x => Math.min(...st.fluss.map(([lat, lon]) => meter(x.h, { lat, lon }))) < 400);
  const voraus = o.kurs == null ? fluss : fluss.filter(x => Math.abs((peilung(o, x.h) - o.kurs + 540) % 360 - 180) < 80);
  return (voraus.length ? voraus : fluss).map(x => [x.id, x.m * 1.15 / 230 + 1]); // rund 14 km/h
}
function zugang(stadt, o) {
  if (o.zugang) return o.zugang;
  const alle = nahe(stadt, o, 60, 6000).filter(x => !x.drueben);
  const l = alle.filter(x => x.m <= 1800);
  return (l.length >= 2 ? l : alle.slice(0, 3)).map(x => [x.id, gehMin(x.m)]);
}

function suche(n, von, nach, wann, ohne, g) {
  const st = n.stadt, zielMin = new Map(zugang(st, nach).map(([h, m]) => ['h:' + h, m]));
  const offen = [], best = new Map(); let ende = null;
  const push = x => { if ((best.get(x.k) ?? Infinity) <= x.kosten) return; best.set(x.k, x.kosten); offen.push(x); };
  const gehKosten = m => m * g.geh;
  const fertig = (x, m, direkt) => { const kosten = x.kosten + gehKosten(m); if (!ende || kosten < ende.kosten) ende = { ...x, kosten, zeit: x.zeit + m, letzter: m, direkt }; };
  const start = { zeit: 0, kosten: 0, weg: [], fahrten: 0 };
  const bord = von.wasser ? anBord(n, von, wann) : [];
  for (const [h, m] of bord) push({ ...start, k: 'h:' + h, zeit: m, kosten: m, erster: m, ab: h, bord: true });
  if (!bord.length) for (const [h, m] of zugang(st, von)) push({ ...start, k: 'h:' + h, zeit: m, kosten: gehKosten(m), erster: m, ab: h });
  if (!bord.length && hatOrt(von) && hatOrt(nach)) {
    const m = meter(von, nach);
    if (m < 2500 && !ueberFluss(st.fluss, von, nach)) fertig({ ...start, erster: 0, ab: null }, gehMin(m), true);
  }
  while (offen.length) {
    let b = 0; for (let i = 1; i < offen.length; i++) if (offen[i].kosten < offen[b].kosten) b = i;
    const x = offen.splice(b, 1)[0];
    if (ende && x.kosten >= ende.kosten) break;
    if (x.kosten > best.get(x.k)) continue;
    if (zielMin.has(x.k)) fertig(x, zielMin.get(x.k));
    for (const e of n.kanten[x.k] || []) {
      if (e.s && ohne.has(e.s.linie)) continue;
      let min = e.min || 0, kosten = min, info = null;
      if (e.art === 'fuss') kosten = gehKosten(min);
      if (e.art === 'aus' && x.weg.at(-1)?.art !== 'fahrt') continue;
      if (e.art === 'ein') {
        info = einstieg(st, e, wann.min + x.zeit, wann); if (!info) continue;
        const um = x.weg.at(-1)?.art === 'aus' ? 3 : 0; // Bahnsteig oder Steg wechseln
        min = info.warten + um; kosten = min + (x.fahrten ? g.um : 0) + g.geld * grundpreis(st.tarife[st.linien[e.s.linie].tarif]) + (info.unsicher ? 8 : 0);
      }
      push({ ...x, k: e.zu, zeit: x.zeit + min, kosten: x.kosten + kosten, fahrten: x.fahrten + (e.art === 'ein' ? 1 : 0), weg: [...x.weg, { ...e, von: x.k, min, info }] });
    }
  }
  return ende && aufbereiten(st, ende, von, nach, wann);
}

function aufbereiten(st, x, von, nach, wann) {
  const S = [], H = id => ({ ...st.halte[id], id });
  const fuss = (zu, min) => { const l = S.at(-1); if (l?.art === 'fuss') { l.min += min; l.nach = zu; } else if (min > 0) S.push({ art: 'fuss', nach: zu, min }); };
  const ziel = { name: nach.name, key: nach.key, lat: nach.lat, lon: nach.lon };
  if (x.bord) S.push({ art: 'bord', nach: H(x.ab), min: x.erster }); else if (x.ab && x.erster) fuss(H(x.ab), x.erster);
  for (const e of x.weg) {
    if (e.art === 'fuss') fuss(H(e.zu.slice(2)), e.min);
    if (e.art === 'ein') {
      const l = st.linien[e.s.linie], v = S.at(-1);
      // Gleiche Linie, gleiche Richtung, gleicher Halt: sitzen bleiben
      if (v?.art === 'fahrt' && v.linie === e.s.linie && v.r === e.r && v.dienst !== e.s.id) { v.dienst = e.s.id; v.min += e.min; v.unsicher ||= e.info.unsicher; v.richtung = richtung(st, l, e); continue; }
      S.push({ art: 'fahrt', linie: e.s.linie, name: l.name, farbe: l.farbe, erkennen: l.erkennen, verkehr: l.art, dienst: e.s.id, r: e.r, von: H(e.s.halte[e.i]), min: 0, warten: e.min, pos: [e.s.pos?.[e.i] ?? e.i], ids: [e.s.halte[e.i]], grad: fahrtGrad(st, e.s.halte, e.i, e.r), richtung: richtung(st, l, e), ...e.info });
    }
    if (e.art === 'fahrt') { const v = S.at(-1); v.min += e.min; v.nach = H(e.s.halte[e.j]); v.pos.push(e.s.pos?.[e.j] ?? e.j); v.ids.push(v.nach.id); }
  }
  if (x.letzter || !S.length) fuss(ziel, x.letzter || 1);
  // Auch Fußwege bekommen ihre Himmelsrichtung, wenn beide Enden bekannt sind
  let vor = von; for (const s of S) { if (s.art === 'fuss') s.grad = hatOrt(vor) && hatOrt(s.nach) && meter(vor, s.nach) > 40 ? peilung(vor, s.nach) : null; vor = s.nach; }
  // Übersprungene Nummern zählen im Tarif, aber nicht als Halt
  for (const s of S) if (s.art === 'fahrt') s.stationen = s.verkehr === 'bahn' ? Math.abs(s.pos.at(-1) - s.pos[0]) : null;
  const fahrten = S.filter(s => s.art === 'fahrt'), geh = S.filter(s => s.art === 'fuss').reduce((a, s) => a + s.min, 0);
  // Vergleichswert unabhängig davon, womit gesucht wurde
  const kosten = x.zeit + geh * (NORMAL.geh - 1) + Math.max(0, fahrten.length - 1) * NORMAL.um + fahrten.filter(s => s.unsicher).length * 8;
  return { schritte: S, min: x.zeit, fuss: geh, umstiege: Math.max(0, fahrten.length - 1), kosten, preis: { ...preis(st, S), bord: !!x.bord }, von, nach, egal: !!wann.egal, linien: fahrten.map(s => s.linie), unsicher: fahrten.some(s => s.unsicher) };
}
function richtung(st, l, e) {
  if (l.richtung) {
    // "über X" nur nennen, solange X noch vor einem liegt
    const t = l.richtung[e.r === 1 ? 0 : 1], ueber = t.match(/ \(über (.+)\)$/), voraus = e.r === 1 ? e.s.halte.slice(e.i + 1) : e.s.halte.slice(0, e.i);
    return ueber && !voraus.some(h => st.halte[h].name === ueber[1]) ? t.slice(0, ueber.index) : t;
  }
  return st.halte[e.r === 1 ? e.s.halte.at(-1) : e.s.halte[0]].name;
}

const stufe = (t, n) => n ? t[Math.min(n, t.length) - 1] : 0;
function einzel(st, t, abschnitte) {
  const a = abschnitte[0], b = abschnitte.at(-1), ca = !!t.ca, fest = p => ({ von: p, bis: p, ca });
  const n = abschnitte.reduce((x, s) => x + s.stationen, 0);
  if (t.typ === 'fest') return fest(t.preis);
  if (t.typ === 'spanne') return { von: t.von, bis: t.bis, ca };
  if (t.typ === 'stationen') return fest(stufe(t.tabelle, n));
  if (t.typ === 'zonen') {
    let k = 0, aus = 0;
    for (const s of abschnitte) for (let i = 1; i < s.pos.length; i++) {
      const [u, o] = st.linien[s.linie].kern, w = Math.abs(s.pos[i] - s.pos[i - 1]);
      if (Math.min(s.pos[i], s.pos[i - 1]) >= u && Math.max(s.pos[i], s.pos[i - 1]) <= o) k += w; else aus += w;
    }
    return fest(Math.min(t.deckel, stufe(t.kern, k) + stufe(t.aussen, aus)));
  }
  if (t.typ === 'abschnitte') { const p = [a.pos[0], b.pos.at(-1)], g = t.grenze; return fest(Math.max(...p) <= g ? t.vor : Math.min(...p) >= g ? t.nach : t.ganz); }
  if (t.typ === 'paar') { const p = t.paare[[a.von.id, b.nach.id].sort().join('|')]; return p == null ? { offen: true } : fest(p); }
  return { offen: true };
}
/** Letzte Fahrt, für die das Ticket dieser Fahrt noch gilt: Bahnen mit gleichem Tarif oder gemeinsamem Ticket, ohne Fußweg dazwischen. Boote zahlt man einzeln. */
export function ticketBis(st, schritte, i) {
  const tarif = s => st.linien[s.linie].tarif, gemeinsam = (a, b) => a === b || st.tarife[a].verbund?.mit === b || st.tarife[b].verbund?.mit === a;
  while (schritte[i].verkehr === 'bahn' && schritte[i + 1]?.art === 'fahrt' && schritte[i + 1].verkehr === 'bahn' && gemeinsam(tarif(schritte[i]), tarif(schritte[i + 1]))) i++;
  return schritte[i];
}
/** Preis je Schritt eintragen und Summe pro Person bilden. */
export function preis(st, schritte) {
  const gruppen = []; let vor = null;
  for (const s of schritte) {
    if (s.art !== 'fahrt') { vor = null; continue; }
    const t = st.linien[s.linie].tarif;
    if (vor && vor.t === t && s.verkehr === 'bahn') vor.s.push(s); else gruppen.push(vor = { t, s: [s] });
    s.tarif = t;
  }
  const sum = { von: 0, bis: 0, ca: false, offen: false };
  gruppen.forEach((g, i) => {
    const t = st.tarife[g.t], p = einzel(st, t, g.s);
    const nb = gruppen[i - 1], v = nb && (t.verbund?.mit === nb.t ? t.verbund : st.tarife[nb.t].verbund?.mit === g.t ? st.tarife[nb.t].verbund : null);
    if (v && schritte.indexOf(g.s[0]) === schritte.indexOf(nb.s.at(-1)) + 1 && !p.offen) { p.von -= v.abzug; p.bis -= v.abzug; p.ca = true; }
    g.s[0].preis = p; g.s.slice(1).forEach(s => { s.preis = { drin: true }; });
    if (p.offen) sum.offen = true; else { sum.von += p.von; sum.bis += p.bis; sum.ca ||= p.ca; }
  });
  return sum;
}

const NORMAL = { geh: 1.5, um: 6, geld: 0 };
const grundpreis = t => t.preis ?? t.von ?? t.kern?.[0] ?? t.tabelle?.[0] ?? t.vor ?? 0;
/** Bis zu fünf wirklich verschiedene Routen, die empfohlene zuerst, jede mit ihrem Vorteil. Fährt gerade nichts, wird ohne Uhrzeit gesucht. */
export function routen(n, von, nach, wann) {
  const st = n.stadt, alle = [], da = new Set(), boot = r => r.schritte.some(s => s.verkehr === 'boot' || s.art === 'bord');
  const nimm = r => { if (!r) return; r.id = r.schritte.map(s => s.art === 'fahrt' ? s.linie + s.r + s.von.id + s.nach.id : s.art === 'bord' ? 'b' + s.nach.id : 'f').join(); if (!da.has(r.id)) { da.add(r.id); alle.push(r); } };
  const mit = (ohne, g) => nimm(suche(n, von, nach, wann, new Set(ohne), { ...NORMAL, ...g })), art = a => Object.keys(st.linien).filter(l => st.linien[l].art === a);
  mit([]);
  if (!alle.length) return wann.egal ? [] : routen(n, von, nach, { ...wann, tag: 'weekday', egal: true });
  const erste = [...new Set(alle[0].linien)];
  for (const l of erste) mit([l]);
  if (erste.length > 1) mit(erste);
  if (alle[1]) mit([alle[0].linien[0], alle[1].linien[0]].filter(Boolean));
  mit([], { um: 40 }); mit([], { geh: 5 }); mit([], { geld: 1.5 }); // weniger umsteigen, weniger laufen, billiger
  mit(art('boot')); mit(art('bahn')); mit(art('bahn'), { um: 40 });
  alle.sort((a, b) => a.kosten - b.kosten);
  let l = alle.filter(r => r.min <= alle[0].min * 2.2 + 15);
  // Weg fällt, was in nichts besser ist als eine andere Route der gleichen Art
  const besser = (a, b) => boot(a) === boot(b) && a.min <= b.min + 1 && a.preis.bis <= b.preis.bis && a.preis.offen <= b.preis.offen && a.umstiege <= b.umstiege && a.fuss <= b.fuss + 2 && a.kosten < b.kosten;
  l = l.filter(b => !l.some(a => besser(a, b)));
  const i = l.findIndex(boot);
  // Steht man am Anleger und das Boot ist nicht viel langsamer, kommt es zuerst
  if (i > 0 && hatOrt(von) && l[i].kosten <= l[0].kosten + 20 && nahe(st, von, 8, 150).some(x => x.h.art === 'boot' && !x.drueben)) l.unshift(l.splice(i, 1)[0]);
  // Erst die Besten je Vorteil sichern, dann auffüllen
  const wahl = new Set([l[0]]), min = (f, von = l) => von.reduce((a, b) => f(b) < f(a) ? b : a, von[0]), fest = l.filter(r => !r.preis.offen);
  const top = { schnell: min(r => r.min), billig: fest.length ? min(r => r.preis.bis, fest) : null, um: min(r => r.umstiege), geh: min(r => r.fuss), boot: l.find(boot), bahn: l.find(r => !boot(r)) };
  for (const r of Object.values(top)) if (r) wahl.add(r);
  for (const r of l) if (wahl.size < 4) wahl.add(r);
  l = l.filter(r => wahl.has(r)).slice(0, 5);
  for (const r of l) r.vorteil = [];
  if (l.length > 1) {
    const allein = (f, ab, name) => { const w = l.map(f), m = Math.min(...w), k = w.indexOf(m); if (w.filter(x => x < m + ab).length === 1) l[k].vorteil.push(name); };
    allein(r => r.min, 3, 'am schnellsten');
    if (!l.some(r => r.preis.offen)) allein(r => r.preis.bis, 1, 'am günstigsten');
    allein(r => r.umstiege, 1, 'am wenigsten umsteigen');
    allein(r => r.fuss, 4, 'am wenigsten zu Fuß');
  }
  return l;
}
