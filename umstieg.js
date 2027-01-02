// Umsteigen: was zwischen zwei Fahrten zu tun ist, in der Reihenfolge, in der man es braucht. Ohne Oberfläche, nur Text.
// Ausgänge, Gleise und Ebenen stehen mit Quelle in der Stadtdatei unter "umstieg". Fehlt dort etwas, heißt es "den Schildern folgen", nie geraten.
import { nummer, ticketBis, meter, hatOrt } from './route.js';

const mitNr = (st, h, linie) => [h.name, nummer(st, h, linie)].filter(Boolean).join(' ');
const gleis = (st, h, s, pos) => st.umstieg?.gleise.find(g => g.station === h.id && g.linie === s.linie && (g.pos == null || g.pos === pos) && (g.r == null || g.r === s.r));

/** Gleis beim Einsteigen in diese Fahrt, sonst leer. „wohl“, wenn die Nummer nur aus dem Muster der Linie folgt. */
export function gleisText(st, s) {
  if (s.verkehr !== 'bahn') return '';
  const g = gleis(st, s.von, s, s.pos?.[0]), x = g?.gleis ? g : st.umstieg?.gleisreihen?.find(x => x.linie === s.linie && x.stationen.includes(s.von.id)), n = x && (x.gleis || x[s.r === 1 ? 'hin' : 'rueck']);
  return n ? `${x.muster ? 'wohl ' : ''}Gleis ${n}` : '';
}

const bahnhof = (st, h, linie) => st.umstieg?.bahnhoefe?.find(b => b.linien.includes(linie) && b.stationen.includes(h.id));
/** Liegt die Station über der Straße oder unter der Erde? Hilft beim Suchen des Eingangs. */
export const lage = (st, s) => ({ hoch: '↑ Über der Straße, Aufgang suchen', tief: '↓ Unter der Erde, Abgang suchen' })[s?.verkehr === 'bahn' && bahnhof(st, s.von, s.linie)?.lage] || '';
/** Vom Eingang zum richtigen Bahnsteig. drin: schon hinter der Sperre. zeilen: [Überschrift, Text]. */
export function zugang(st, s, drin) {
  const b = s.verkehr === 'bahn' && bahnhof(st, s.von, s.linie); if (!b) return [];
  const g = gleisText(st, s), zu = !g ? `„${s.richtung}“` : g.startsWith('wohl') ? `„${s.richtung}“ (${g})` : g, tief = b.lage === 'tief', zeilen = [];
  const E = n => `${n}. ${tief ? 'UG' : 'Etage'}`, genau = gleis(st, s.von, s, s.pos?.[0])?.etage;
  if (!drin && b.kasse) zeilen.push(['Etagen', `Kasse ${E(b.kasse)}, Bahnsteig ${E(genau || String(b.steig).replace(' und', '. oder'))}`]);
  const z = !drin && st.umstieg.zahlen?.find(x => x.linien.includes(s.linie)); if (z) zeilen.push(['Zahlen', z.text]);
  zeilen.push(['Bahnsteig', { seite: `Nach der Sperre die Treppe zu ${zu}`, mitte: `Einer für beide Richtungen, dort Seite ${zu}`, stapel: genau ? `${E(genau)}, ${zu}` : `Eigene Etage je Richtung, Rolltreppe zu ${zu}`, einzeln: `Ein Gleis für beide Richtungen, am Zug auf „${s.richtung}“ achten` }[b.art]]);
  return zeilen;
}

/** Umstieg vor der Fahrt mit Nummer i, sonst null. zeilen: [Überschrift, Text]. */
export function umstieg(st, schritte, i) {
  const b = schritte[i], fuss = schritte[i - 1]?.art === 'fuss' ? schritte[i - 1] : null, ia = i - (fuss ? 2 : 1), a = schritte[ia];
  if (b?.art !== 'fahrt' || !a || a.art === 'fuss' || !a.nach?.id) return null;
  const aus = a.nach, ein = b.von, bahn = b.verkehr === 'bahn', zeilen = [], U = st.umstieg?.ausgaenge || [];
  const gilt = a.art === 'fahrt' && schritte.indexOf(ticketBis(st, schritte, ia)) >= i;

  const davor = a.ids?.length > 2 ? st.halte[a.ids.at(-2)] : null, halt = mitNr(st, aus, a.linie);
  zeilen.push(['Aussteigen', davor ? `Nach ${mitNr(st, davor, a.linie)} kommt ${halt}, dort raus` : a.ids?.length === 2 ? `Gleich der nächste Halt, ${halt}` : `In ${halt}`]);

  let weg, kurz;
  if (fuss) {
    const x = U.find(u => u.ziel && (u.station === aus.id && u.ziel === ein.id || u.station === ein.id && u.ziel === aus.id)), raus = x?.station === aus.id;
    const luft = hatOrt(aus) && hatOrt(ein) ? Math.round(meter(aus, ein) / 10) * 10 : 0, dauer = `ca. ${Math.max(1, Math.round(fuss.min))} Min. zu Fuß${luft ? `, ${luft} m Luftlinie` : ''}`;
    const ziel = ein.art === 'boot' ? `Anleger ${ein.name}` : `Station ${ein.name}`, text = x?.text ? ` (${x.text})` : '';
    // Der Hinweis zum Ausgang ist aus Sicht der Station geschrieben und passt in Gegenrichtung nur, wenn er keine Richtung nennt
    weg = !x && (aus.art === 'boot' || ein.art === 'boot') ? `Zu ${ziel}, am besten mit „Fußweg in Google“ unten` : !x ? `Den Schildern zu „${ein.name}“ folgen. Der Ausgang ist nicht belegt` : raus ? `Ausgang ${x.ausgang}${text}, dann zu ${ziel}` : `Zu ${ziel}, Eingang ${x.ausgang}`;
    weg += `, ${dauer}`; kurz = x ? `${raus ? 'Ausgang' : 'Eingang'} ${x.ausgang}` : aus.art === 'boot' || ein.art === 'boot' ? `${Math.max(1, Math.round(fuss.min))} Min. zu Fuß` : 'Schildern folgen';
  } else if (!bahn) { weg = 'Am selben Anleger bleiben. Frag, an welchem Steg dein Boot hält'; kurz = 'selber Anleger'; }
  else {
    const p = gleis(st, aus, a, a.pos?.at(-1)), q = gleis(st, ein, b, b.pos[0]), x = U.find(u => !u.ziel && u.station === aus.id && (u.linie === a.linie || u.linie === b.linie));
    if (p?.ebene && q?.ebene && !x) {
      const n = q.ebene - p.ebene, auf = q.gleis ? `Gleis ${q.gleis}` : '';
      kurz = [n ? (n > 0 ? 'eine Ebene hoch' : 'eine Ebene runter') : 'gleicher Bahnsteig, gegenüber', auf].filter(Boolean).join(', ');
      weg = kurz[0].toUpperCase() + kurz.slice(1);
    } else if (x && a.linie !== b.linie) { const raus = x.linie === a.linie; kurz = `${raus ? 'Ausgang' : 'Eingang'} ${x.ausgang}`; weg = raus ? `Ausgang ${x.ausgang}, dann zu ${b.name}` : `Zu ${b.name}, Eingang ${x.ausgang}`; }
    else { kurz = 'Schildern folgen'; weg = `Den Schildern zu „${b.name}“ folgen. Der genaue Weg ist nicht belegt`; }
  }
  zeilen.push(['Weg', weg]);
  zeilen.push([bahn ? 'Schild' : 'Boot', bahn ? `${gleisText(st, b) && !weg.includes('Gleis') ? gleisText(st, b) + ', ' : ''}${b.name}, Richtung ${b.richtung}`.replace(/^w/, 'W') : `${b.erkennen || b.name}, Richtung ${b.richtung}`]);
  const karte = st.umstieg?.zahlen?.find(z => z.linien.includes(b.linie))?.kurz;
  zeilen.push(['Ticket', gilt ? 'Nicht durch die Sperre raus, dein Ticket gilt weiter' : bahn ? `Neues Ticket kaufen, bis ${mitNr(st, ticketBis(st, schritte, i).nach, ticketBis(st, schritte, i).linie)}${karte ? `. ${karte}` : ''}` : st.tarife[st.linien[b.linie].tarif].preis === 0 ? 'Dieses Boot kostet nichts' : 'Das Boot zahlst du extra']);
  // Ist der Weg mit Ebene und Gleis belegt, braucht es den Bahnsteig nicht noch einmal
  if (bahn && !/Ebene|gegenüber/.test(kurz)) zeilen.push(...zugang(st, b, gilt).filter(z => z[0] !== 'Zahlen'));
  // In der Reihenfolge, in der man es braucht: hinkommen, bezahlen, richtiger Bahnsteig
  const rang = ['Aussteigen', 'Weg', 'Etagen', 'Ticket', 'Bahnsteig', 'Schild', 'Boot']; zeilen.sort((x, y) => rang.indexOf(x[0]) - rang.indexOf(y[0]));
  const erster = st.halte[b.ids?.[1]];
  if (erster) zeilen.push(['Richtig, wenn', `als nächster Halt ${mitNr(st, erster, b.linie)} kommt`]);
  return { ort: aus.name, fuss: !!fuss, von: ia, pruef: erster ? `Richtig, wenn als nächster Halt ${mitNr(st, erster, b.linie)} kommt` : '', farbe: b.farbe, gilt, kurz: `${kurz}, ${gilt ? 'Ticket gilt weiter' : 'neu zahlen'}`, zeilen };
}
