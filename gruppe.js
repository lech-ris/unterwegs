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
/* Verteilt auf den Cent genau. Wer die Restcents trägt, wechselt je Eintrag und ist auf jedem Handy gleich. */
export function anteile(e, summe = cent(e)) {
  const l = [...new Set(e.fuer)].sort(), n = l.length, r = new Map(); if (!n) return r;
  const basis = Math.trunc(summe / n), rest = Math.abs(summe - basis * n), v = Math.sign(summe);
  let h = 0; for (const c of e.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  l.forEach((p, i) => r.set(p, basis + ((i + n - h % n) % n < rest ? v : 0)));
  return r;
}
/* Plus: bekommt Geld. Minus: schuldet. */
export function salden(eintraege, personen = []) {
  const s = new Map(personen.map(p => [p, 0]));
  for (const e of eintraege) {
    if (e.weg || e.privat) continue;
    s.set(e.zahler, (s.get(e.zahler) || 0) + cent(e));
    for (const [p, c] of anteile(e)) s.set(p, (s.get(p) || 0) - c);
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
export function pruefzahl(l) {
  let h = 5381; for (const t of zaehlen(l).map(e => [e.id, e.typ, e.betrag, e.waehrung, e.kurs, e.zahler, [...e.fuer].sort()].join()).sort()) for (const c of t) h = (h * 33 ^ c.charCodeAt(0)) >>> 0;
  return String(h % 10000).padStart(4, '0');
}
export function csv(l, name) {
  const q = v => { v = String(v ?? ''); if (/^[=+\-@\t]/.test(v) && !/^-?[\d,]+$/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; }, z = c => (c / 100).toFixed(2).replace('.', ',');
  const kopf = ['Datum', 'Uhrzeit', 'Typ', 'Notiz', 'Art', 'Betrag', 'Währung', 'Kurs', 'Euro', 'Gezahlt von', 'Für', 'Eingetragen von', 'Nur für mich', 'Breite', 'Länge'];
  return '\ufeff' + [kopf, ...l.filter(e => !e.weg).map(e => [e.tag, e.zeit, e.typ === 'zahlung' ? 'Rückzahlung' : 'Ausgabe', e.notiz, e.kat, z(e.betrag), e.waehrung, String(e.kurs).replace('.', ','), z(cent(e)), name(e.zahler), e.fuer.map(name).join(', '), name(e.autor), e.privat ? 'ja' : '', e.lat ?? '', e.lon ?? ''])].map(r => r.map(q).join(';')).join('\r\n');
}
