// Rechnen für die Gruppenkasse. Ohne Oberfläche und ohne Netz. Beträge sind ganze Hundertstel (Satang, Cent), damit nichts verloren geht.
const ZEICHEN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // ohne I, O, 0, 1
/* 12 Zeichen aus 32 sind 60 Bit: nicht zu erraten. Der Code ist der Schlüssel zur Gruppe. */
export const neuerCode = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => ZEICHEN[b % 32]).join('');
export const codeText = c => c.replace(/(.{4})(?=.)/g, '$1-');
export function codeAus(t) {
  const m = String(t || '').match(/gruppe=([A-Za-z2-9-]+)/), c = (m ? m[1] : String(t || '')).toUpperCase().replace(/[^A-Z0-9]/g, '');
  return new RegExp(`^[${ZEICHEN}]{12}$`).test(c) ? c : '';
}
export const kennung = () => Date.now().toString(36) + Array.from(crypto.getRandomValues(new Uint8Array(8)), b => (b % 36).toString(36)).join('');

/* Letztes Trennzeichen mit ein oder zwei Ziffern dahinter ist das Komma, alle anderen sind Tausenderpunkte */
export function betragAus(s) {
  s = String(s).replace(/\s/g, '').replace('−', '-');
  const m = s.match(/^(-?)([\d.,]*?)(?:[.,](\d{1,2}))?$/); if (!m) return NaN;
  const g = m[2].replace(/[.,]/g, ''); if (!g && !m[3]) return NaN;
  const n = +(g || 0) * 100 + +((m[3] || '0').padEnd(2, '0'));
  return Number.isSafeInteger(n) && n < 1e11 ? (m[1] ? -n : n) : NaN;
}

/* kurs: Einheiten der Währung für 1 Euro. Er steht im Eintrag, damit alle Handys dasselbe rechnen. */
export const cent = e => e.waehrung === 'EUR' ? e.betrag : Math.round(e.betrag / e.kurs);
/* Kartenzahlung: Die echte Abbuchung steckt im Kurs, so rechnen auch Handys richtig, die von der Karte nichts wissen. karte und abbuchung bleiben auf dem eigenen Handy. */
export const kursAus = (betrag, abbuchung) => betrag / abbuchung;
export const vorlaeufig = e => !!e.karte && e.typ === 'ausgabe' && !e.weg && e.waehrung !== 'EUR' && !e.abbuchung;
/* Was eine Person selbst bezahlt hat, in Cent. Ohne Angabe zählt es als bar. */
export function zahlarten(l, ich) {
  const s = { bar: 0, karte: 0, vorlaeufig: 0 };
  for (const e of l) if (!e.weg && e.typ === 'ausgabe' && e.zahler === ich) { s[e.karte ? 'karte' : 'bar'] += cent(e); if (vorlaeufig(e)) s.vorlaeufig += cent(e); }
  return s;
}
/* regeln: [{ id, teile: { person: Hundertstel Prozent oder { fix: Cent } }, ab: Tag oder '' für alles, geaendert }]. Für einen Eintrag gilt die zuletzt festgelegte Aufteilung, die seinen Tag umfasst. */
export const regelFuer = (tag, regeln = []) => regeln.filter(r => !r.ab || r.ab <= tag).sort((a, b) => Date.parse(a.geaendert) - Date.parse(b.geaendert) || (a.id < b.id ? -1 : 1)).at(-1) || null;
/* Gewicht je Person, null heißt gleichmäßig. Sind nur einige beteiligt, zählt ihr Verhältnis untereinander. Tragen alle Beteiligten 0 %, wird gleichmäßig geteilt. */
export function gewichte(e, regeln) {
  const t = e.typ === 'zahlung' || e.privat ? null : regelFuer(e.tag, regeln)?.teile; if (!t || !Object.keys(t).length) return null;
  const g = [...new Set(e.fuer)].sort().map(p => Number.isInteger(t[p]) && t[p] > 0 && t[p] <= 10000 ? t[p] : 0);
  return g.every(x => x === g[0]) ? null : g;
}
/* Verteilt auf den Cent genau. Wer die Restcents trägt, wechselt je Eintrag und ist auf jedem Handy gleich. l: Personen, sortiert. g: Gewichte oder null */
function aufteilen(summe, l, g, id) {
  const n = l.length, r = new Map(); if (!n) return r;
  let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const v = Math.sign(summe), platz = i => (i + n - h % n) % n;
  if (!g) { const basis = Math.trunc(summe / n), rest = Math.abs(summe - basis * n); l.forEach((p, i) => r.set(p, basis + (platz(i) < rest ? v : 0))); return r; }
  const s = Math.abs(summe), W = g.reduce((a, b) => a + b, 0), t = g.map(w => Math.floor(s * w / W)); let rest = s - t.reduce((a, b) => a + b, 0);
  // Restcents an die größten Bruchteile, wer 0 % trägt, bekommt nie einen
  for (const i of g.map((_, i) => i).filter(i => g[i]).sort((a, b) => s * g[b] % W - s * g[a] % W || platz(a) - platz(b))) if (rest > 0) { t[i]++; rest--; }
  l.forEach((p, i) => r.set(p, t[i] ? v * t[i] : 0));
  return r;
}
/* Ein einzelner Eintrag, ohne feste Beträge */
export const anteile = (e, regeln) => aufteilen(cent(e), [...new Set(e.fuer)].sort(), gewichte(e, regeln), e.id);

export const istFix = t => Number.isSafeInteger(t?.fix) && t.fix >= 0 && t.fix <= 1e8;
export const hatFix = r => !!r && Object.values(r.teile).some(istFix);
/* Anteile aller Einträge: Kennung -> Person -> Cent. Feste Beträge gelten über alle Einträge derselben Aufteilung, deshalb geht das nur für die ganze Liste. */
export function verteile(eintraege, regeln = []) {
  const aus = new Map(), fest = new Map();
  for (const e of eintraege) {
    if (e.weg) continue;
    const r = e.typ !== 'ausgabe' || e.privat ? null : regelFuer(e.tag, regeln);
    if (hatFix(r)) fest.set(r, [...(fest.get(r) || []), e]); else aus.set(e.id, anteile(e, regeln));
  }
  for (const [r, l] of fest) mitFesten(l, r.teile, aus);
  return aus;
}
/* Wer einen festen Betrag hat, trägt insgesamt genau diesen, verteilt über die Ausgaben, an denen er beteiligt ist. Den Rest tragen die anderen nach Prozent.
   Reichen die Ausgaben noch nicht, trägt er bis dahin alles davon. Ausgaben nur für Personen mit festem Betrag tragen diese auch darüber hinaus. */
function mitFesten(l, teile, aus) {
  const rest = new Map(Object.keys(teile).filter(p => istFix(teile[p])).sort().map(p => [p, teile[p].fix])), prozent = p => Number.isInteger(teile[p]) && teile[p] > 0 && teile[p] <= 10000 ? teile[p] : 0;
  const O = [...l].sort((a, b) => a.id < b.id ? -1 : 1).map(e => { const alle = [...new Set(e.fuer)].sort(); return { id: e.id, c: cent(e), alle, F: alle.filter(p => rest.has(p)), W: alle.filter(p => prozent(p)), t: new Map(alle.map(p => [p, 0])) }; });
  for (const o of O) if (!o.W.length) {
    const g = o.F.map(p => teile[p].fix), wer = o.F.length ? o.F : o.alle;
    for (const [p, c] of aufteilen(o.c, wer, g.some(x => x) ? g : null, o.id)) { o.t.set(p, c); if (rest.has(p)) rest.set(p, rest.get(p) - c); }
  }
  const M = O.filter(o => o.W.length), nimm = (o, p, c) => { c = Math.max(0, Math.min(c, o.c, rest.get(p))); o.c -= c; o.t.set(p, o.t.get(p) + c); rest.set(p, rest.get(p) - c); return c; };
  const P = M.filter(o => o.c > 0 && o.F.length);
  for (let runde = 0, bewegt = 1; bewegt && runde < 200; runde++) {
    bewegt = 0; const q = new Map([...rest].map(([p, r]) => { const da = P.reduce((s, o) => s + (o.F.includes(p) ? o.c : 0), 0); return [p, r > 0 && da > 0 ? Math.min(1, r / da) : 0]; }));
    for (const o of P) { const c = o.c, s = Math.max(1, o.F.reduce((a, p) => a + q.get(p), 0)); for (const p of o.F) bewegt += nimm(o, p, Math.floor(c * q.get(p) / s)); }
  }
  for (let bewegt = 1; bewegt;) { bewegt = 0; for (const o of P) for (const p of o.F) bewegt += nimm(o, p, 1); } // die letzten Cents
  for (const o of M) for (const [p, c] of aufteilen(o.c, o.W, o.W.map(prozent), o.id)) o.t.set(p, c);
  for (const o of O) aus.set(o.id, o.t);
}
/* Was jede Person insgesamt trägt, ohne Rückzahlungen */
export function kosten(eintraege, regeln) {
  const s = new Map(), l = zaehlen(eintraege), v = verteile(l, regeln); for (const e of l) if (e.typ === 'ausgabe') for (const [p, c] of v.get(e.id)) s.set(p, (s.get(p) || 0) + c);
  return s;
}
/* Plus: bekommt Geld. Minus: schuldet. */
export function salden(eintraege, personen = [], regeln) {
  const s = new Map(personen.map(p => [p, 0])), v = verteile(eintraege, regeln);
  for (const e of eintraege) {
    if (e.weg || e.privat) continue;
    s.set(e.zahler, (s.get(e.zahler) || 0) + cent(e));
    for (const [p, c] of v.get(e.id)) s.set(p, (s.get(p) || 0) - c);
  }
  return s;
}
export const ausgeglichen = s => [...s.values()].reduce((a, b) => a + b, 0) === 0;
/* Wer am meisten schuldet, zahlt zuerst an den, der am meisten bekommt. Höchstens eine Zahlung weniger als Personen. */
export function zahlungen(s) {
  const l = [...s].map(([p, c]) => ({ p, c })), z = [], ord = (a, b) => a.p < b.p ? -1 : 1;
  for (;;) {
    const von = l.filter(x => x.c < 0).sort((a, b) => a.c - b.c || ord(a, b))[0], an = l.filter(x => x.c > 0).sort((a, b) => b.c - a.c || ord(a, b))[0];
    if (!von || !an) return z;
    const c = Math.min(-von.c, an.c); von.c += c; an.c -= c; z.push({ von: von.p, an: an.p, cent: c });
  }
}
export const zaehlen = l => l.filter(e => !e.weg && !e.privat);
/* Zum Vergleichen zwischen Handys: gleiche Einträge ergeben die gleiche Zahl */
export function pruefzahl(l, regeln = []) {
  let h = 5381; for (const t of zaehlen(l).map(e => [e.id, e.typ, e.betrag, e.waehrung, e.kurs, e.zahler, [...e.fuer].sort()].join()).concat(regeln.map(r => 'anteile,' + [r.id, r.ab, ...Object.entries(r.teile).map(([p, t]) => p + ':' + (istFix(t) ? 'fix' + t.fix : t)).sort()].join())).sort()) for (const c of t) h = (h * 33 ^ c.charCodeAt(0)) >>> 0;
  return String(h % 10000).padStart(4, '0');
}
export function csv(l, name, regeln) {
  const q = v => { v = String(v ?? ''); if (/^[=+\-@\t]/.test(v) && !/^-?[\d,]+$/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }, z = c => (c / 100).toFixed(2).replace('.', ',');
  const v = verteile(l, regeln), kopf = ['Datum', 'Uhrzeit', 'Typ', 'Notiz', 'Art', 'Betrag', 'Währung', 'Kurs', 'Euro', 'Gezahlt von', 'Für', 'Anteile in Euro', 'Eingetragen von', 'Nur für mich', 'Breite', 'Länge', 'Bezahlt mit'];
  return '\ufeff' + [kopf, ...l.filter(e => !e.weg).map(e => [e.tag, e.zeit, { zahlung: 'Rückzahlung', wechsel: 'Geldwechsel' }[e.typ] || 'Ausgabe', e.notiz, e.kat, z(e.betrag), e.waehrung, String(Math.round(e.kurs * 1e6) / 1e6).replace('.', ','), z(cent(e)), name(e.zahler), e.fuer.map(name).join(', '), e.typ === 'ausgabe' ? [...v.get(e.id)].map(([p, c]) => name(p) + ' ' + z(c)).join('; ') : '', name(e.autor), e.privat ? 'ja' : '', e.lat ?? '', e.lon ?? '', vorlaeufig(e) ? 'Karte, Euro vorläufig' : e.karte ? 'Karte' : e.karte === false ? 'Bar' : ''])].map(r => r.map(q).join(';')).join('\r\n');
}
