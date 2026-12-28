// Zahlwörter und Höflichkeitsformen. Alle Wörter kommen aus laender/<land>.json.
/* Ersetzt {ich} und hängt das höfliche Schlusswort an. wer: 'm' oder 'w' */
export function satz(l, s, wer) {
  const ich = l.sprache.ich[wer], h = l.sprache.hoeflich[s.art]?.[wer];
  return { th: s.th.replace('{ich}', ich.th) + (h ? h.th : ''), laut: s.laut.replace('{ich}', ich.laut) + (h ? ' ' + h.laut : '') };
}
/* 0 bis 9.999.999 nach thailändischer Regel: 11 = zehn-eins(ét), 20 = jii-zehn */
export function zahl(z, n) {
  if (!Number.isInteger(n) || n < 0 || n > 9999999) return null;
  const t = [], zeichen = [...String(n)].map(c => z.ziffern[c].zeichen).join('');
  if (!n) t.push(z.ziffern[0]);
  else [...String(n)].forEach((c, i, a) => {
    const s = a.length - 1 - i; c = +c; if (!c) return;
    if (!s) return t.push(c === 1 && n > 10 ? z.einer : z.ziffern[c]);
    if (s === 1 && c < 3) return t.push(c === 1 ? z.stellen[0] : z.zwanzig);
    t.push(z.ziffern[c], z.stellen[s - 1]);
  });
  return { zeichen, th: t.map(x => x.th).join(''), laut: t.map(x => x.laut).join(' ') };
}
