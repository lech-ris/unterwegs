import * as R from './gruppe.js';
import { wolke } from './wolke.js';
import * as F from './belege.js';
import * as S from './kassensicherung.js';

/* Gruppenkasse: Oberfläche, Speicher auf dem Handy und Abgleich. Jeder Eintrag liegt zuerst hier und gilt erst als gesendet, wenn der Server ihn bestätigt. */
const ARTEN = ['Essen', 'Transport', 'Hotel', 'Ausflug', 'Einkauf', 'Gesundheit', 'Sonstiges'];
const TITEL = { vKasse: 'Kasse', vBuchung: 'Ausgabe', vAbrechnung: 'Abrechnung', vGruppe: 'Gruppe', vUebernahme: 'Aus der Reisekasse', vWechsel: 'Geldwechsel', vAnteile: 'Wer trägt wie viel?', vZahlart: 'Bar und Karte' };
const p2 = n => String(n).padStart(2, '0'), tagVon = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`, zeitVon = d => p2(d.getHours()) + ':' + p2(d.getMinutes());
const eur = c => (c / 100).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';

export function kassenbuch({ $, esc, lies, merke, toast, geh, teile, adresse, sicher, herunter, tagName, config, stadt, pos, kurs, setzeKurs, allesSichern, reisekasse, reiseWechsel, reiseBelege, ortFehler, kleiner, leseBild, fehler: speicherFehler, zeigeFoto, aufKarte, neuGezeichnet }) {
  const W = wolke(config, { lies, merke });
  /* Speicher: je Gruppe ein Schlüssel. Vor jeder Änderung frisch lesen, falls die App zweimal offen ist. */
  const ids = () => lies('gruppen', []), lade = id => lies('gruppe:' + id, null), aktiv = () => { const l = ids(), a = lies('gruppe', ''); return lade(l.includes(a) ? a : l[0]); };
  function aendere(id, f) {
    const g = lade(id); if (!g) return null; f(g);
    try { localStorage.setItem('unterwegs:gruppe:' + id, JSON.stringify(g)); } catch { toast('Speicher voll, nicht gesichert'); return null; }
    return g;
  }
  /* Privates verschwindet ganz. Die Kennung bleibt, damit eine alte Sicherung es nicht zurückbringt. */
  const streiche = (g, id) => { delete g.eintraege[id]; g.geloescht = [...new Set([...(g.geloescht || []), id])]; };
  const personen = g => Object.entries(g.personen).filter(([, p]) => !p.weg).map(([id, p]) => ({ id, name: p.name })).sort((a, b) => a.name.localeCompare(b.name, 'de'));
  const nameIn = g => id => g.personen[id]?.name || 'Unbekannt', liste = g => Object.values(g.eintraege), regeln = g => Object.values(g.anteile || {});
  const offene = g => liste(g).filter(e => e.offen && !e.privat).length + Object.values(g.personen).filter(p => p.offen).length;
  const zeichen = c => c === 'EUR' ? '€' : c === stadt().waehrung.code ? stadt().waehrung.zeichen : c === 'THB' ? '฿' : c;
  const original = e => (e.betrag / 100).toLocaleString('de-DE', { minimumFractionDigits: e.betrag % 100 ? 2 : 0, maximumFractionDigits: 2 }) + ' ' + zeichen(e.waehrung);
  const kursText = k => k.toLocaleString('de-DE', { maximumFractionDigits: 4 });
  const uhrText = t => new Date(t).toLocaleString('de-DE', tagVon(new Date(t)) === tagVon(new Date()) ? { hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

  /* Abgleich */
  let laeuft = false, nochmal = false, fehler = '', sicht = '', wartend = '';
  const FELDER = ['typ', 'notiz', 'kat', 'betrag', 'waehrung', 'kurs', 'zahler', 'fuer', 'tag', 'zeit', 'autor', 'weg'];
  const geraet = async (id, person) => { const uid = await W.uid(); await W.schreib([{ pfad: `gruppen/${id}/geraete/${uid}`, felder: { person }, zeit: 'gesehen' }]); return uid; };
  async function einer(id, voll) {
    let g = lade(id), gesendet = false; const uid = await W.uid();
    // Neues Konto auf diesem Handy, etwa nach gelöschten Browserdaten: mit dem Code wieder anmelden
    if (g.uid !== uid) { await geraet(id, g.ich); g = aendere(id, x => { x.uid = uid; x.gemeldet = Date.now(); }); }
    for (const [pid, p] of Object.entries(g.personen)) if (p.offen) {
      await W.schreib([{ pfad: `gruppen/${id}/personen/${pid}`, felder: { name: p.name, weg: !!p.weg }, zeit: 'geaendert' }]); gesendet = true;
      aendere(id, x => { if (x.personen[pid].name === p.name && !!x.personen[pid].weg === !!p.weg) delete x.personen[pid].offen; });
    }
    let abgelehnt = 0;
    for (const e of liste(g)) if (e.offen && !e.privat) {
      const f = Object.fromEntries(FELDER.map(k => [k, e[k]])); f.weg = !!e.weg; f.lat = e.ortTeilen ? e.lat : null; f.lon = e.ortTeilen ? e.lon : null;
      try { await W.schreib([{ pfad: `gruppen/${id}/eintraege/${e.id}`, felder: f, zeit: 'geaendert' }]); gesendet = true; }
      catch (x) { if (x.status !== 400 && x.status !== 403) throw x; abgelehnt++; continue; } // ein abgelehnter Eintrag darf die anderen nicht aufhalten
      aendere(id, x => { if (x.eintraege[e.id]?.offen === e.offen) x.eintraege[e.id].offen = 0; });
    }
    if (gesendet || !(Date.now() - g.gemeldet < 6e5)) { await geraet(id, g.ich); aendere(id, x => { x.gemeldet = Date.now(); }); }
    const seit = voll ? {} : g.seit || {}, [P, E, G, A] = await Promise.all([W.liste(`gruppen/${id}`, 'personen', seit.personen), W.liste(`gruppen/${id}`, 'eintraege', seit.eintraege), voll ? W.liste(`gruppen/${id}`, 'geraete') : null,
      // Abgelehnt, solange die neuen Regeln in Firebase nicht veröffentlicht sind: Der Rest läuft trotzdem
      W.liste(`gruppen/${id}`, 'anteile', seit.anteile).catch(e => { if (e.status === 403) return []; throw e; })]);
    // Eine Minute Überlappung: Der Server kann Einträge minimal versetzt sichtbar machen
    const bis = (l, alt) => l.length ? new Date(Math.max(...l.map(x => Date.parse(x.geaendert))) - 6e4).toISOString() : alt;
    let nach = 0;
    aendere(id, x => {
      const ganz = !seit.eintraege && !seit.personen;
      for (const p of P) if (!x.personen[p.id]?.offen) x.personen[p.id] = { name: p.name, ...(p.weg ? { weg: true } : {}) };
      for (const { geaendert, ...e } of E) {
        const da = x.eintraege[e.id]; if (da?.offen) continue;
        // Den nicht geteilten Ort behält nur das Handy, das ihn eingetragen hat
        x.eintraege[e.id] = { ...e, offen: 0, ortTeilen: e.lat != null, ...(da && e.lat == null && e.autor === x.ich ? { lat: da.lat, lon: da.lon } : {}), ...Object.fromEntries(['quelle', 'fotos', 'genau', 'wartet', 'karte', 'abbuchung'].filter(k => da?.[k] != null && (k !== 'abbuchung' || R.cent(e) === da.abbuchung) && (k !== 'genau' || da.lat != null && (e.lat == null || e.lat === da.lat))).map(k => [k, da[k]])) };
      }
      for (const a of A) (x.anteile ||= {})[a.id] = a;
      if (G) x.geraete = G.map(({ person, gesehen }) => ({ person, gesehen }));
      x.seit = { personen: bis(P, x.seit?.personen), eintraege: bis(E, x.seit?.eintraege), anteile: bis(A, x.seit?.anteile) }; x.abgleich = Date.now(); delete x.tot;
      if (ganz) nach = S.sendeFehlendes(x); // nach dem Einlesen einer Sicherung
    });
    if (nach) nochmal = nochmal || 'neu';
    if (abgelehnt) throw new Error(`${abgelehnt} ${abgelehnt === 1 ? 'Eintrag' : 'Einträge'} vom Server abgelehnt`);
  }
  async function abgleich(voll) {
    if (laeuft) { nochmal = nochmal || (voll ? 'voll' : 'neu'); return; }
    const a = aktiv(); if (!a) return;
    if (!navigator.onLine) { fehler = 'Kein Netz'; return stand(); }
    laeuft = true; fehler = ''; stand();
    for (const id of ids()) if (id === a.id || offene(lade(id)) || !lade(id).abgleich) try { await einer(id, voll); } catch (e) {
      if (e.status === 403) { aendere(id, g => { g.tot = true; }); fehler = 'Kein Zugriff auf die Gruppe'; } else fehler = e.status === 0 ? 'Keine Verbindung' : e.message;
    }
    laeuft = false; auffrischen(); neuGezeichnet();
    if (nochmal) { const v = nochmal === 'voll'; nochmal = false; await abgleich(v); }
  }
  const standText = g => { const n = offene(g); return laeuft ? 'Gleicht ab …' : g.tot ? 'Die Gruppe ist gelöscht oder nicht erreichbar. Deine Kopie bleibt auf diesem Handy.' : fehler ? `${fehler}${n ? `. ${n} noch nicht gesendet` : ''}` : n ? `${n} noch nicht gesendet` : g.abgleich ? `Abgeglichen um ${uhrText(g.abgleich)}` : 'Noch nicht abgeglichen'; };
  function stand() { const e = document.querySelector('[data-stand]'), g = aktiv(); if (e && g) { e.textContent = standText(g); e.className = !laeuft && (fehler || g.tot) ? 'warn' : 'mut'; } }
  /* Nach dem Abgleich neu zeichnen, aber niemandem das Tippen unterbrechen */
  let neuDabei = false, fund = null; // laufender Beitritt, darf nicht überzeichnet werden
  function auffrischen() { if (sicht === 'vKasse' && $('kRest')) { if (document.activeElement?.id !== 'gWahl') { $('kRest').innerHTML = kassenRest(); wahl(); stand(); } } else if (!fund && !neuDabei && aktiv() && ['vKasse', 'vAbrechnung', 'vGruppe'].includes(sicht) && !$(sicht).contains(document.activeElement?.closest('input,select'))) zeichne(sicht, true); else stand(); }

  /* Kasse */
  const eingabe = (id, text, wert = '', max = 40) => `<label for="${id}">${text}</label><input id="${id}" autocomplete="off" maxlength="${max}" value="${esc(wert)}">`;
  const anfang = weitere => `
    ${weitere ? '' : '<section class="karte"><b>Gemeinsam ausgeben, am Ende abrechnen</b><p class="mut">Jeder trägt auf dem eigenen Handy ein, was er für die Gruppe bezahlt hat. Die App rechnet aus, wer wem wie viel schuldet. Ohne Anmeldung, für beliebig viele Personen, auf Android und iPhone.</p></section>'}
    <h2>Neue Gruppe</h2>${eingabe('gName', 'Name der Gruppe', '', 60)}${eingabe('gIch', 'Dein Name')}<div class="zeile"><button class="haupt" data-k="anlegen">Gruppe anlegen</button></div>
    <h2>Mit Code beitreten</h2>${eingabe('gCode', 'Gruppencode', wartend ? R.codeText(wartend) : '', 200)}<div class="zeile"><button data-k="suchen" ${wartend ? 'class="haupt"' : ''}>Gruppe suchen</button></div>
    ${weitere ? '' : '<h2>Aus einer Sicherung</h2><div class="zeile"><button data-geh="vOrte">Unter „Orte“, „Einlesen“ zurückholen</button></div>'}
    <p class="mut">iPhone: Lege die App zuerst auf den Home-Bildschirm und tritt dann dort bei. Safari und die App auf dem Home-Bildschirm haben getrennte Daten.</p>
    <p class="mut">Gruppendaten liegen bei Google Firebase. Wer den Code kennt, kann beitreten und alles in der Gruppe sehen.</p>`;
  let geldorte = {}; // auf der Karte gesetzte Orte
  const hatFoto = e => e.fotos?.length || quelleVon(e) && reiseBelege(quelleVon(e)).length, marken = e => ((geldorte[e.id] || e).lat != null ? ' 📍' : '') + (hatFoto(e) ? ' 📷' : '') + (e.karte ? ' 💳' + (R.vorlaeufig(e) ? ' vorläufig' : '') : '');
  const zeile = (g, e, V) => {
    const n = nameIn(g), z = e.typ === 'zahlung', a = V?.get(e.id)?.get(g.ich);
    if (e.typ === 'wechsel') return `<button class="liste" data-e="${esc(e.id)}"><span><b>Geldwechsel</b><span class="mut">Kurs ${kursText(e.kurs)}. Nur für dich, keine Ausgabe</span></span><span class="r">${original(e)}<br><span class="mut">für ${eur(e.eur)}</span></span></button>`;
    return `<button class="liste" data-e="${esc(e.id)}"><span><b>${z ? `${esc(n(e.zahler))} an ${esc(n(e.fuer[0]))}` : esc(e.notiz || e.kat)}</b><span class="mut">${e.privat ? 'Nur für dich' : z ? 'Rückzahlung' : `${esc(n(e.zahler))} hat gezahlt`}${e.offen && !e.privat ? ', noch nicht gesendet' : ''}${marken(e)}</span></span><span class="r">${original(e)}${z || e.privat ? '' : `<br><span class="mut">${a == null ? 'ohne dich' : 'dein Teil ' + eur(a)}</span>`}</span></button>`;
  };
  /* Vor dem 29.12.2026 galt ein Ort als „nur für dich sichtbar“. Diese Einträge werden nur auf Wunsch freigegeben, einmal gefragt je Handy. */
  const ortVon = e => lies('geldorte', {})[e.id] || (e.lat != null ? { lat: e.lat, lon: e.lon } : null);
  const verborgen = (g, e) => !e.weg && !e.privat && e.typ === 'ausgabe' && e.autor === g.ich && !e.ortTeilen && !!ortVon(e);
  if (lies('ortalt', null) == null) merke('ortalt', ids().flatMap(id => { const g = lade(id); return liste(g).filter(e => verborgen(g, e)).map(e => e.id); }));
  const alteOrte = g => { const a = lies('ortalt', []); return a.length ? liste(g).filter(e => a.includes(e.id) && verborgen(g, e)) : []; };
  const fertigOrte = l => merke('ortalt', lies('ortalt', []).filter(id => !l.includes(id)));
  function gibFrei(g) {
    const l = alteOrte(g).map(e => [e.id, ortVon(e)]); if (!aendere(g.id, x => { for (const [id, p] of l) Object.assign(x.eintraege[id], p, { ortTeilen: true, offen: (x.eintraege[id].offen || 0) + 1 + Date.now() % 1e6 }); })) return;
    const o = lies('geldorte', {}); for (const [id] of l) delete o[id]; merke('geldorte', o); fertigOrte(l.map(x => x[0])); toast('Orte freigegeben'); auffrischen(); neuGezeichnet(); abgleich();
  }
  /* Auf der Karte gesetzt: Bei eigenen Einträgen gehört der Ort in den Eintrag, damit ihn auch die anderen sehen. false: kein eigener Eintrag */
  function setzeOrt(id, p) {
    const g = ids().map(lade).find(g => g.eintraege[id]), e = g?.eintraege[id]; if (!e || e.autor !== g.ich) return false;
    const teilen = !e.privat && (e.ortTeilen || !ortVon(e));
    if (!aendere(g.id, x => { const y = x.eintraege[id]; Object.assign(y, p, { ortTeilen: teilen }); delete y.genau; delete y.wartet; if (teilen) y.offen = (y.offen || 0) + 1 + Date.now() % 1e6; })) return true;
    if (D?.id === id) { Object.assign(D, p, { ortTeilen: teilen }); delete D.genau; halte(); }
    const o = lies('geldorte', {}); delete o[id]; merke('geldorte', o); if (teilen) abgleich(); return true;
  }
  function zeichneKasse() {
    const g = aktiv(); if (!g) return anfang();
    if (!D || D.id || D.quelle || D.g !== g.id || !D.betrag) entwurf(g);
    return `<div id="kForm">${formular()}</div><div id="kRest">${kassenRest()}</div>`;
  }
  /* Der neueste Tag ist offen. Was man auf- oder zuklappt, bleibt so, auch nach dem Abgleich. */
  const tagAuf = {};
  /* Getrennt vom Formular, damit der Abgleich die Eingabe nicht stört */
  function kassenRest() {
    const g = aktiv(), s = R.salden(liste(g), Object.keys(g.personen), regeln(g)), ich = s.get(g.ich) || 0, L = liste(g).filter(e => !e.weg).sort((a, b) => (b.tag + b.zeit + b.id).localeCompare(a.tag + a.zeit + a.id));
    geldorte = lies('geldorte', {}); const V = R.verteile(L, regeln(g)); const o = [...new Set(L.map(e => e.tag))].map((tag, i) => {
      const l = L.filter(e => e.tag === tag), A = l.filter(e => e.typ === 'ausgabe'), summe = A.reduce((x, e) => x + R.cent(e), 0), teil = A.reduce((x, e) => x + (V.get(e.id)?.get(g.ich) || 0), 0);
      return `<details class="tag" ${tagAuf[tag] ?? !i ? 'open' : ''}><summary data-tag="${esc(tag)}"><span><b>${tagName(tag, true)}</b><span class="mut">${l.length} ${l.length === 1 ? 'Eintrag' : 'Einträge'}</span></span>${A.length ? `<span class="r"><b>${eur(summe)}</b><br><span class="mut">dein Teil ${eur(teil)}</span></span>` : ''}</summary>${l.map(e => zeile(g, e, V)).join('')}</details>`;
    }).join('');
    return `${ids().length > 1 ? `<select id="gWahl" aria-label="Gruppe">${ids().map(id => `<option value="${id}" ${id === g.id ? 'selected' : ''}>${esc(lade(id).name)}</option>`).join('')}</select>` : ''}
    <section class="karte" style="margin-top:8px"><div class="mut">${esc(g.name)}</div><div class="gross">${ich ? (ich > 0 ? 'Du bekommst ' : 'Du schuldest ') + eur(Math.abs(ich)) : 'Alles ausgeglichen'}</div><div data-stand role="status" class="mut"></div><div class="zeile" style="margin-bottom:0"><button data-geh="vAbrechnung">Abrechnung</button><button data-geh="vGruppe">Gruppe</button></div><div class="zeile" style="margin-bottom:0"><button data-geh="vWechsel">Geldwechsel</button><button data-geh="vZahlart">Bar und Karte${(n => n ? ` (${n} offen)` : '')(offeneKarten(g).length)}</button></div></section>
    ${alteOrte(g).length ? `<section class="karte"><b>Orte für die Gruppe freigeben?</b><p class="mut">${alteOrte(g).length === 1 ? 'Eine Zahlung von dir hat einen Ort, den' : alteOrte(g).length + ' Zahlungen von dir haben einen Ort, den'} bisher nur du siehst. Nach dem Freigeben sehen ihn alle auf der Karte.</p><div class="zeile" style="margin-bottom:0"><button data-k="orteNein">Für mich behalten</button><button class="haupt" data-k="orteJa">Freigeben</button></div></section>` : ''}
    ${kandidaten().length ? '<div class="zeile"><button data-geh="vUebernahme">' + `Aus der Reisekasse übernehmen (${kandidaten().length})</button></div>` : ''}
    ${o || `<p class="mut">Noch nichts eingetragen. ${personen(g).length < 2 ? 'Lade unter „Gruppe“ zuerst die anderen ein.' : ''}</p>`}`;
  }

  /* Eintragen. Der Entwurf wird laufend gemerkt, falls das Handy die App beendet. */
  let D = lies('buchung', null);
  const halte = () => merke('buchung', D);
  function entwurf(g, o = {}) {
    const d = new Date(), P = frisch();
    D = { g: g.id, id: null, betrag: '', waehrung: lies('kassenwaehrung', '') === 'EUR' ? 'EUR' : stadt().waehrung.code, kurs: '', kat: '', notiz: '', zahler: g.ich, fuer: personen(g).map(p => p.id), tag: tagVon(d), zeit: zeitVon(d), privat: false, ortTeilen: true, lat: null, lon: null, ...P, hier: true, seit: Date.now(), fotos: [], ...o }; halte();
  }
  /* Ort der Zahlung. Nur ein Standort, der seit dem Öffnen der App gemessen wurde: Der letzte von vorhin wäre oft falsch. */
  let ortZeit = 0, wartet = true;
  const WARTEN = 3e5, frisch = () => { const P = pos(); return P && ortZeit && P.acc <= 300 ? { lat: +P.lat.toFixed(5), lon: +P.lon.toFixed(5), genau: Math.round(P.acc) } : null; };
  function standort() {
    ortZeit = Date.now(); const P = frisch(); if (!P) return ortInfo();
    if (D?.hier && !D.id && (D.lat == null ? Date.now() - D.seit < WARTEN : Date.now() - D.seit < 6e4 && P.genau < D.genau)) { Object.assign(D, P); halte(); }
    ortInfo(); if (!wartet) return; wartet = false;
    // Schon gesichert, bevor der Standort kam: jetzt nachtragen
    let neu = false, senden = false;
    for (const id of ids()) if (liste(lade(id)).some(e => e.wartet)) aendere(id, g => { for (const e of liste(g)) if (e.wartet) {
      if (!e.weg && Date.now() - e.wartet.seit < WARTEN) { Object.assign(e, P, { ortTeilen: e.wartet.teilen }); neu = true; if (e.wartet.teilen) { e.offen = (e.offen || 0) + 1 + Date.now() % 1e6; senden = true; } }
      delete e.wartet;
    } });
    if (neu) { neuGezeichnet(); auffrischen(); } if (senden) abgleich();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) ortZeit = 0; });
  const gesperrt = () => /freigegeben|keinen Standort/.test(ortFehler()) ? 'Ohne Ort: Der Standort ist für diese Seite nicht erlaubt. In den Browser-Einstellungen erlauben, dann die App neu öffnen.' : '';
  const g0 = () => D && lade(D.g);
  function ortInfo() {
    const x = $('bOrt'); if (!x || !D) return; const da = lies('geldorte', {})[D.id], teil = da && (!D.id || g0()?.eintraege[D.id]?.autor !== g0()?.ich) ? ', nur für dich' : D.ortTeilen && !D.privat ? ', die Gruppe sieht ihn' : ', nur für dich sichtbar';
    x.className = 'mut'; x.innerHTML = D.id || D.quelle ? (da ? '📍 Ort von dir gesetzt' + teil : D.lat != null ? '📍 Ort gespeichert' + teil : 'Ohne Ort') + (D.id ? ` <button type="button" data-k="karte">${da || D.lat != null ? 'Auf der Karte' : 'Ort setzen'}</button>` : '')
      : D.tag !== tagVon(new Date()) ? 'Anderer Tag: wird ohne Ort gesichert. Danach kannst du ihn auf der Karte setzen.' : D.lat != null ? `📍 Ort erfasst, auf ${D.genau} m genau${teil}` : gesperrt() ? esc(gesperrt()) : '📍 Suche Standort. Du kannst schon sichern, er wird nachgetragen.';
  }
  /* Fotos: nur auf diesem Handy, sie werden nie gesendet */
  let bilder = [], fotoLaeuft = false;
  async function fotoZeile() {
    const d = D, box = $('bFotos'); if (!d || !box) return;
    const eigene = await Promise.all((d.fotos || []).map(id => F.hole(id).then(b => b && { id, b }).catch(() => null))), q = d.id || d.quelle ? reiseBelege(quelleVon(d)).filter(x => !d.fotos?.includes('rk-' + x)) : [], alt = q.length ? await F.ausReisekasse(q) : [];
    if (D !== d || $('bFotos') !== box) return;
    bilder.forEach(x => URL.revokeObjectURL(x.url)); bilder = [...eigene.filter(Boolean), ...alt.map(b => ({ b }))].map(x => ({ id: x.id, url: URL.createObjectURL(x.b) }));
    box.classList.toggle('hide', !bilder.length); box.innerHTML = bilder.map((x, i) => `<button type="button" data-bild="${i}" aria-label="Foto ${i + 1} groß"><img src="${x.url}" alt=""></button>`).join('');
  }
  /* Bei einer gesicherten Ausgabe sofort festhalten, ohne „Ändern“ */
  function fotosFest() { halte(); if (!D.id) return true; const ok = aendere(D.g, g => { if (g.eintraege[D.id]) g.eintraege[D.id].fotos = [...D.fotos]; }); fotoZeile(); return ok; }
  async function neueFotos(dateien) {
    const d = D; if (!d) return; if (!dateien.length) return toast('Es kam kein Foto an. Bitte noch einmal oder aus der Galerie wählen.'); if (fotoLaeuft) return toast('Einen Moment, das vorige Foto wird noch gespeichert'); fotoLaeuft = true; toast('Foto wird gespeichert …'); let gut = 0;
    try { for (const x of dateien) {
      let b; try { b = await leseBild(x); } catch { toast('Datei ließ sich nicht als Foto lesen'); continue; }
      try { const id = F.neueId(); await F.sichere(id, await kleiner(b, 1600, .8)); if (D !== d) return; d.fotos = [...(d.fotos || []), id]; gut++; } finally { b.close(); }
    } if (gut && fotosFest()) toast(gut === 1 ? 'Foto gespeichert' : gut + ' Fotos gespeichert'); } catch (e) { speicherFehler(e); } finally { fotoLaeuft = false; }
    navigator.storage?.persist?.().catch(() => {}); fotoZeile();
  }
  /* Abbuchung in Cent mit dem Vorzeichen des Betrags. 0: noch keine, NaN: keine gültige Zahl */
  const abCent = () => { const t = String(D.abgebucht || '').trim(); if (!D.karte || D.waehrung === 'EUR' || !t) return 0; const a = Math.abs(R.betragAus(t)); return a > 0 ? a * (R.betragAus(D.betrag) < 0 ? -1 : 1) : NaN; };
  const geschaetzt = () => +String(D.kurs || kurs(D.waehrung) || '').replace(',', '.') || 0, weitWeg = (k, alt) => alt > 0 && (k > alt * 1.25 || k < alt / 1.25);
  const kursZahl = () => D.waehrung === 'EUR' ? 1 : abCent() ? R.kursAus(R.betragAus(D.betrag), abCent()) : +String(D.kurs || kurs(D.waehrung) || '').replace(',', '.') || 0;
  const alsText = b => (b / 100).toLocaleString('de-DE', { useGrouping: false, minimumFractionDigits: b % 100 ? 2 : 0 });
  function zeichneBuchung() {
    const g = D && lade(D.g); if (!g) return '<p class="mut">Keine Ausgabe offen.</p>';
    const alt = D.id && g.eintraege[D.id], fremd = alt && alt.autor !== g.ich, n = nameIn(g);
    if (alt && (fremd || alt.typ === 'zahlung')) return `<section class="karte"><div class="gross">${original(alt)}</div><b>${alt.typ === 'zahlung' ? 'Rückzahlung' : esc(alt.notiz || alt.kat)}</b><p class="mut">${tagName(alt.tag, true)}, ${esc(alt.zeit)}<br>${esc(n(alt.zahler))} ${alt.typ === 'zahlung' ? 'an ' + esc(n(alt.fuer[0])) : 'hat gezahlt, für ' + alt.fuer.map(p => esc(n(p))).join(', ')}${alt.waehrung !== 'EUR' ? `<br>${eur(R.cent(alt))}, Kurs ${kursText(alt.kurs)}` : ''}</p><p class="mut">Eingetragen von ${esc(n(alt.autor))}.${fremd ? ` Nur ${esc(n(alt.autor))} kann das ändern.` : ''}</p>${fremd ? '' : '<div class="zeile"><button data-k="weg">Löschen</button></div>'}</section>`;
    return formular();
  }
  /* Alles Wichtige liegt über der geöffneten Tastatur, deshalb steht Sichern oben neben dem Betrag */
  function formular() {
    return `<form id="bForm" autocomplete="off">
    <div class="bZeile"><input id="bBetrag" inputmode="decimal" enterkeyhint="done" placeholder="0" aria-label="Betrag" value="${esc(D.betrag)}"><button type="button" data-k="waehrung" id="bGeld" aria-label="Währung wechseln"></button><button class="haupt" id="bOk">${D.id ? 'Ändern' : 'Sichern'}</button></div>
    <div class="bZeile" id="bWie"><div id="bKarte" class="chips" role="group" aria-label="Womit bezahlt?"></div><div id="bInfo" class="mut" role="status"></div></div><div id="bRest"><div id="bAbZ" class="bZeile hide"><label for="bAb">Abgebucht in €</label><input id="bAb" inputmode="decimal" enterkeyhint="done" placeholder="später nachtragen" value="${esc(D.abgebucht || '')}"></div><div id="bArten"></div>
    <div class="bZeile"><input id="bNotiz" enterkeyhint="done" maxlength="200" placeholder="Wofür? (optional)" aria-label="Wofür" value="${esc(D.notiz)}"><label class="datei bBild" title="Foto machen">📷<input type="file" id="bKamera" accept="image/*" capture="environment" aria-label="Foto machen"></label><label class="datei bBild" title="Aus der Galerie">🖼️<input type="file" id="bGalerie" accept="image/*" multiple aria-label="Foto aus der Galerie"></label></div>
    <div id="bFotos" class="fotos hide"></div><div id="bLeute"></div><div id="bOrt" class="mut"></div><div id="bMehr"></div>${D.id ? '<div class="zeile"><button type="button" data-k="weg">Löschen</button></div>' : ''}</div></form>`;
  }
  /* Nur die Knöpfe neu zeichnen: Ein ersetztes Eingabefeld würde die Tastatur schließen */
  let mehr = false;
  function buchungTeile() {
    const g = D && lade(D.g); if (!g || !$('bForm')) return;
    const alt = D.id && g.eintraege[D.id], n = nameIn(g), leute = personen(g), extra = [...new Set([D.zahler, ...D.fuer])].filter(p => !leute.some(l => l.id === p)).map(id => ({ id, name: n(id) })), alle = [...leute, ...extra].sort((a, b) => (b.id === g.ich) - (a.id === g.ich));
    const chip = (art, p, an) => `<button type="button" data-${art}="${esc(p.id)}" aria-pressed="${an}">${p.id === g.ich ? 'Ich' : esc(p.name)}</button>`;
    $('bGeld').textContent = zeichen(D.waehrung);
    $('bKarte').innerHTML = [['', 'Bar'], ['1', 'Karte']].map(([w, t]) => `<button type="button" data-karte="${w}" aria-pressed="${!!D.karte === !!w}">${t}</button>`).join('');
    $('bAbZ').classList.toggle('hide', !D.karte || D.waehrung === 'EUR');
    $('bArten').innerHTML = ARTEN.map(a => `<button type="button" data-kat="${a}" aria-pressed="${D.kat === a}">${a}</button>`).join('');
    $('bLeute').innerHTML = D.privat ? '' : `<div class="bWer" role="group" aria-label="Wer hat gezahlt?"><span>Zahlt</span><div class="chips">${alle.map(p => chip('zahler', p, D.zahler === p.id)).join('')}</div></div><div class="bWer" role="group" aria-label="Für wen?"><span>Für</span><div class="chips">${alle.length > 1 ? `<button type="button" data-k="alle" aria-pressed="${leute.every(p => D.fuer.includes(p.id))}">Alle</button>` : ''}${alle.map(p => chip('fuer', p, D.fuer.includes(p.id))).join('')}</div></div>`;
    $('bMehr').innerHTML = `<div class="chips">${alt && !alt.privat ? '' : `<button type="button" data-k="privat" aria-pressed="${D.privat}">Nur für mich</button>`}${D.privat || D.lat == null && !(D.hier && D.tag === tagVon(new Date())) ? '' : `<button type="button" data-k="ort" aria-pressed="${D.ortTeilen}">Ort teilen</button>`}<button type="button" data-k="mehr" aria-expanded="${mehr}">Datum, Kurs ${mehr ? '▴' : '▾'}</button></div>
    ${D.privat ? '<p class="mut" style="margin:0">Niemand sonst sieht diesen Eintrag.</p>' : ''}${mehr ? `<div class="zeile"><input type="date" id="bTag" aria-label="Datum" value="${esc(D.tag)}"><input type="time" id="bZeit" aria-label="Uhrzeit" value="${esc(D.zeit)}"></div>${D.waehrung === 'EUR' || abCent() ? '' : `<label for="bKurs">${esc(D.waehrung)} für 1 Euro</label><input id="bKurs" inputmode="decimal" value="${esc(String(D.kurs || kurs(D.waehrung) || '').replace('.', ','))}">`}` : ''}`;
    info(); ortInfo();
  }
  function teilText(b, k) {
    const g = lade(D.g), e = { id: D.id || 'neu', typ: 'ausgabe', betrag: b, waehrung: D.waehrung, kurs: k, fuer: D.fuer, tag: D.tag }, a = R.anteile(e, regeln(g));
    if (R.hatFix(R.regelFuer(D.tag, regeln(g)))) return 'nach festgelegten Anteilen';
    return !R.gewichte(e, regeln(g)) ? `je Person ${eur(Math.round(R.cent(e) / D.fuer.length))}` : a.has(g.ich) ? `dein Teil ${eur(a.get(g.ich))}` : 'nach festgelegten Anteilen';
  }
  function info() {
    const e = $('bInfo'), b = R.betragAus(D?.betrag ?? ''), k = D && kursZahl(); if (!e) return;
    // In der Kasse erscheint der Rest des Formulars mit der ersten Ziffer. Davor sieht man Stand und Liste.
    for (const i of ['bRest', 'bKarte']) $(i).classList.toggle('hide', sicht === 'vKasse' && !D.betrag);
    const ab = abCent(), vorl = D.karte && D.waehrung !== 'EUR' && !ab, weit = b && ab > 0 && weitWeg(k, geschaetzt()); e.className = weit ? 'warn' : 'mut';
    e.textContent = !b ? '' : Number.isNaN(ab) ? 'Abbuchung bitte als Zahl eintragen' : weit ? `Kurs wäre ${kursText(k)}. Stimmt die Abbuchung?` : !k ? 'Kein Kurs. Bitte unter „Datum, Kurs“ eintragen.' : [D.waehrung === 'EUR' ? '' : (vorl ? 'vorläufig ' : '') + eur(R.cent({ betrag: b, waehrung: D.waehrung, kurs: k })), D.privat || D.fuer.length < 2 ? '' : teilText(b, k)].filter(Boolean).join(', ');
  }
  function sichere() {
    const g = lade(D.g), b = R.betragAus(D.betrag), k = kursZahl(); if (!g) return;
    if (fotoLaeuft) return toast('Einen Moment, das Foto wird noch gespeichert');
    if (!b) { toast('Bitte einen Betrag eingeben'); return $('bBetrag').focus(); }
    if (Number.isNaN(abCent())) { toast('Bitte die Abbuchung in Euro als Zahl eintragen'); return $('bAb').focus(); }
    if (!(k > 0)) { toast('Bitte den Wechselkurs eintragen'); mehr = true; buchungTeile(); return $('bKurs').focus(); }
    if (!D.privat && !D.fuer.length) return toast('Bitte wählen, für wen');
    if (!D.tag) return toast('Bitte ein Datum wählen');
    const id = D.id || R.kennung(), alt = g.eintraege[id], heute = D.tag === tagVon(new Date()), ort = D.hier && !heute ? { lat: null, lon: null } : { lat: D.lat, lon: D.lon, ...(D.genau != null ? { genau: D.genau } : {}) }, spaeter = D.hier && !D.id && heute && D.lat == null; // nachgetragen: der jetzige Ort wäre falsch
    const e = { id, typ: 'ausgabe', betrag: b, waehrung: D.waehrung, kurs: k, kat: D.kat || 'Sonstiges', notiz: D.notiz.trim(), zahler: D.privat ? g.ich : D.zahler, fuer: D.privat ? [g.ich] : D.fuer, tag: D.tag, zeit: D.zeit || '', ...ort, ortTeilen: !D.privat && D.ortTeilen && ort.lat != null, privat: D.privat, autor: g.ich, weg: false, offen: (alt?.offen || 0) + 1 + Date.now() % 1e6, ...(D.quelle ? { quelle: D.quelle } : {}), ...(D.fotos?.length ? { fotos: D.fotos } : {}), karte: !!D.karte, ...(abCent() ? { abbuchung: abCent() } : {}), ...(spaeter ? { wartet: { seit: Date.now(), teilen: !D.privat && D.ortTeilen } } : {}) };
    if (!aendere(D.g, x => { x.eintraege[id] = e; })) return;
    tagAuf[e.tag] = true; merke('kassenwaehrung', D.waehrung); D = null; halte(); navigator.storage?.persist?.().catch(() => {});
    wartet ||= spaeter; toast((alt ? 'Geändert: ' : 'Gesichert: ') + original(e) + (alt ? '' : e.lat != null ? ', mit Ort' : spaeter && !gesperrt() ? ', Ort folgt' : ', ohne Ort')); neuGezeichnet();
    if (sicht === 'vBuchung') history.back(); else { document.activeElement?.blur(); zeichne('vKasse', true); }
    abgleich();
  }

  /* Abrechnung */
  function zeichneAbrechnung() {
    const g = aktiv(); if (!g) return anfang();
    const n = nameIn(g), l = liste(g), s = R.salden(l, Object.entries(g.personen).filter(([, p]) => !p.weg).map(([id]) => id), regeln(g)), Z = R.zahlungen(s), o = offene(g), zahl = R.zaehlen(l);
    const zuletzt = p => Math.max(0, ...(g.geraete || []).filter(x => x.person === p).map(x => Date.parse(x.gesehen)));
    return `${R.ausgeglichen(s) ? '' : '<p class="warn">Die Rechnung geht nicht auf. Bitte noch nichts bezahlen und den Fehler melden.</p>'}
    ${o ? `<p class="warn">${o} ${o === 1 ? 'Eintrag' : 'Einträge'} auf diesem Handy noch nicht gesendet. Die anderen sehen eine andere Rechnung.</p>` : ''}
    ${(l => l.length ? `<p class="warn">${l.length === 1 ? 'Eine Kartenzahlung' : l.length + ' Kartenzahlungen'} auf diesem Handy noch mit geschätztem Eurobetrag. Trage vor dem Bezahlen die Abbuchung nach.</p><div class="zeile"><button data-geh="vZahlart">Abbuchung nachtragen</button></div>` : '')(offeneKarten(g).filter(e => !e.privat))}
    <p class="mut">Aufteilung: ${anteilText(g)}</p><div class="zeile"><button data-geh="vAnteile">Anteile festlegen</button></div>
    <h2>Wer zahlt wem?</h2>${Z.map((z, i) => `<section class="karte"><div class="neben"><span>${esc(n(z.von))} an ${esc(n(z.an))}</span><b>${eur(z.cent)}</b></div><div class="zeile" style="margin-bottom:0"><button data-zahl="${i}">Als bezahlt eintragen</button></div></section>`).join('') || '<p>Niemand schuldet jemandem etwas.</p>'}
    <h2>Stand je Person</h2>${[...s].sort((a, b) => b[1] - a[1]).map(([p, c]) => `<div class="liste karte" style="margin-bottom:6px"><span><b>${esc(n(p))}</b><span class="mut">${zuletzt(p) ? 'Zuletzt abgeglichen: ' + uhrText(zuletzt(p)) : 'Ohne eigenes Handy in der Gruppe'}</span></span><span class="r" style="color:var(--${c < 0 ? 'bad' : 'ok'})">${c > 0 ? '+' : ''}${eur(c)}</span></div>`).join('')}
    <h2>Vor dem Bezahlen prüfen</h2><p>${zahl.length} ${zahl.length === 1 ? 'Eintrag' : 'Einträge'}, Prüfzahl <b>${R.pruefzahl(l, regeln(g))}</b></p><p class="mut">Steht auf allen Handys dieselbe Prüfzahl, haben alle dieselben Einträge und Anteile. Weicht sie ab, dort „Jetzt abgleichen“ antippen.</p>
    <div class="zeile"><button data-k="voll">Jetzt abgleichen</button></div><div data-stand role="status" class="mut"></div>`;
  }

  /* Gruppe */
  function zeichneGruppe() {
    const g = aktiv(); if (!g || neuDabei) return anfang(!!g);
    const genutzt = new Set(liste(g).filter(e => !e.weg).flatMap(e => [e.zahler, e.autor, ...e.fuer]).concat(g.ich, (g.geraete || []).map(x => x.person)));
    return `<section class="karte"><div class="mut">Gruppencode</div><div class="gross" style="font-size:24px;user-select:all">${R.codeText(g.id)}</div><p class="mut">Wer den Code kennt, kann beitreten und alles sehen. Mit dem Code kommst du auch auf einem neuen Handy wieder hinein.</p><div class="zeile" style="margin-bottom:0"><button class="haupt" data-k="einladen">Einladung schicken</button></div></section>
    <h2>Personen</h2>${personen(g).map(p => `<div class="zeile"><input data-name="${p.id}" maxlength="40" aria-label="Name" style="flex:4" value="${esc(p.name)}">${genutzt.has(p.id) ? '' : `<button data-raus="${p.id}" aria-label="${esc(p.name)} entfernen">×</button>`}</div>`).join('')}
    <div class="zeile"><input id="gNeu" maxlength="40" placeholder="Name" aria-label="Name der neuen Person" style="flex:2"><button data-k="person">Dazu</button></div><p class="mut">Du kannst alle schon hier eintragen. Wer später mit dem Code beitritt, tippt dann seinen Namen an. Neue Personen zählen nur bei Ausgaben, die danach eingetragen werden.</p>
    <h2>Wer trägt wie viel?</h2><p class="mut">${anteilText(g)}</p><div class="zeile"><button data-geh="vAnteile">Anteile festlegen</button></div>
    <h2>Sichern</h2>${sicherText()}<div class="zeile"><button data-k="alles">Alles sichern</button></div><p class="mut">Eine Datei mit Kasse, Fotos, Orten und Notizen. Zurückholen unter „Orte“, „Einlesen“. Sie enthält deinen Gruppencode und Privates, gib sie nicht weiter.</p>
    <div class="zeile"><button data-k="csv">Als Tabelle speichern (CSV)</button></div><p class="mut">Öffnet sich in Google Tabellen oder Excel. Nur zum Ansehen, ohne Fotos.</p>
    <details><summary>So funktioniert die Kasse</summary><ul class="mut" style="padding-left:20px"><li>Trage jede Ausgabe nur einmal ein: der, der bezahlt hat, oder jemand für ihn.</li><li>Der Betrag wird auf alle unter „Für“ verteilt: gleichmäßig oder nach den Anteilen, die ihr unter „Wer trägt wie viel?“ festlegt.</li><li>Ohne Netz geht alles weiter. Gesendet wird, sobald die App mit Netz offen ist.</li><li>Ändern und löschen kann nur, wer eingetragen hat.</li><li>Der Kurs steht fest im Eintrag. So rechnen alle Handys gleich.</li><li>Den Ort einer Gruppenausgabe sehen alle auf der Karte. Mit „Ort teilen“ schaltest du das für eine Ausgabe aus. „Nur für mich“ sieht niemand sonst.</li><li>„Als bezahlt eintragen“ überweist kein Geld. Es hält nur fest, dass jemand gezahlt hat.</li></ul></details>
    <h2>Gruppen</h2><div class="zeile"><button data-k="weitere">Weitere Gruppe</button><button data-k="verlassen">Verlassen</button></div>${g.gruender ? '<div class="zeile"><button data-k="loeschen">Gruppe für alle löschen</button></div>' : ''}`;
  }
  const nameOk = t => (t || '').trim().replace(/\s+/g, ' ').slice(0, 40);
  const netz = async (b, f) => { b.disabled = true; try { await f(); } catch (e) { toast(e.status === 0 ? 'Keine Verbindung' : 'Geht gerade nicht: ' + e.message); } finally { b.disabled = false; } };
  function dazu(g) { localStorage.setItem('unterwegs:gruppe:' + g.id, JSON.stringify(g)); merke('gruppen', [...new Set([...ids(), g.id])]); merke('gruppe', g.id); wartend = ''; neuDabei = false; navigator.storage?.persist?.().catch(() => {}); }
  async function anlegen() {
    const name = nameOk($('gName').value), ich = nameOk($('gIch').value); if (!name || !ich) return toast('Bitte beide Namen eintragen');
    const uid = await W.uid(), id = R.neuerCode(), p = R.kennung();
    await W.schreib([{ pfad: 'gruppen/' + id, felder: { name, gruender: uid }, zeit: 'angelegt' }]); await geraet(id, p);
    dazu({ id, name, gruender: true, ich: p, uid, personen: { [p]: { name: ich, offen: 1 } }, eintraege: {} }); geh('vGruppe'); zeichne('vGruppe'); abgleich(true);
  }
  async function suchen() {
    const id = R.codeAus($('gCode').value); if (!id) return toast('Der Code hat zwölf Zeichen, etwa ABCD-EFGH-JKLM');
    if (ids().includes(id)) { merke('gruppe', id); wartend = ''; neuDabei = false; geh('vKasse'); return zeichne('vKasse'); }
    const d = await W.hol('gruppen/' + id); if (!d) return toast('Keine Gruppe mit diesem Code');
    const p = R.kennung(), uid = await geraet(id, p), P = (await W.liste('gruppen/' + id, 'personen')).filter(x => !x.weg);
    fund = { id, name: d.name, uid, p, gruender: d.gruender === uid, P };
    $(sicht).innerHTML = `<h2>${esc(d.name)}</h2><p>Wer bist du?</p><div class="chips">${P.map(x => `<button data-bin="${esc(x.id)}">${esc(x.name)}</button>`).join('')}</div><p class="mut">Tippe deinen Namen nur an, wenn du es wirklich bist. Sonst trage dich neu ein.</p>${eingabe('gIch', 'Neu dabei: dein Name')}<div class="zeile"><button class="haupt" data-k="beitreten">Beitreten</button></div>`;
  }
  async function beitreten(pid) {
    const ich = pid ? '' : nameOk($('gIch').value); if (!pid && !ich) return toast('Bitte deinen Namen eintragen');
    if (!pid && fund.P.some(x => x.name.toLowerCase() === ich.toLowerCase())) return toast('Den Namen gibt es schon. Tippe ihn oben an oder nimm einen anderen.');
    if (pid) await geraet(fund.id, pid);
    dazu({ id: fund.id, name: fund.name, gruender: fund.gruender, ich: pid || fund.p, uid: fund.uid, personen: { ...Object.fromEntries(fund.P.map(x => [x.id, { name: x.name }])), ...(pid ? {} : { [fund.p]: { name: ich, offen: 1 } }) }, eintraege: {} });
    fund = null; toast('Willkommen in der Gruppe'); geh('vKasse'); zeichne('vKasse'); abgleich(true);
  }
  /* Sicherung. Gemerkt wird ein Fingerabdruck dessen, was nur auf diesem Handy liegt: Einträge der anderen kommen auch ohne Datei zurück. */
  const marke = () => { let h = 5381; const t = JSON.stringify([ids().map(id => liste(lade(id)).filter(e => e.privat || e.fotos?.length || e.offen || e.karte || e.lat != null && !e.ortTeilen).map(e => [e.id, e.privat ? [e.betrag, e.tag, e.notiz] : 0, e.fotos, e.lat, !!e.weg, ...(e.karte ? [1, e.abbuchung] : [])])), lies('geldorte', {})]); for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0; return h; };
  const gesichert = () => !ids().length || lies('sicherung:kasse', null) === marke();
  const sicherText = () => gesichert() ? '<p class="mut">Kasse gesichert.</p>' : `<p class="warn">${lies('sicherung:kasse', null) == null ? 'Die Kasse ist noch nie gesichert.' : 'In der Kasse ist seit der letzten Sicherung etwas neu.'} Löschst du die Browserdaten, sind Fotos, private Einträge und eigene Orte weg.</p>`;
  /* Belege der Reisekasse kommen mit in die Datei, als rk-Kennung. Beim Einlesen zählen sie nur, wenn die Reisekasse sie dort nicht mehr hat. */
  function packe() {
    if (!ids().length) return null;
    const fotos = {}, G = ids().map(id => { const g = structuredClone(lade(id)); for (const e of liste(g)) if (!e.weg) {
      for (const f of e.fotos || []) fotos[f] = () => F.hole(f);
      for (const f of quelleVon(e) ? reiseBelege(quelleVon(e)) : []) { const k = 'rk-' + f; if (!/^[\w-]{1,60}$/.test(k) || fotos[k]) continue; e.fotos = [...(e.fotos || []), k]; fotos[k] = async () => (await F.ausReisekasse([f]))[0]; }
    } return g; });
    return { daten: S.packe(G, lies('geldorte', {})), fotos, fertig: (m => () => merke('sicherung:kasse', m))(marke()) };
  }
  /* Was eine Datei bringen würde. Geändert wird hier noch nichts. */
  async function vorschau(roh, belege) {
    const { gruppen, geldorte } = S.pruefe(roh), uid = lies('konto', null)?.uid, da = new Set(await F.ids().catch(() => [])), l = [], fotos = new Map();
    for (const n of gruppen) {
      for (const e of Object.values(n.eintraege)) if (e.fotos) { const r = quelleVon(e) ? reiseBelege(quelleVon(e)).map(x => 'rk-' + x) : []; e.fotos = e.fotos.filter(f => (belege.has(f) || da.has(f)) && !r.includes(f)); if (!e.fotos.length) delete e.fotos; }
      const alt = lade(n.id), z = S.fuehreZusammen(n, ids().includes(n.id) ? alt : null, uid); let bilder = 0;
      for (const e of liste(z.g)) if (!e.weg) for (const f of e.fotos || []) if (!da.has(f) && belege.has(f) && !fotos.has(f)) { fotos.set(f, belege.get(f)); bilder++; }
      if (z.neu || z.dazu || z.ergaenzt || bilder) l.push({ roh: n, name: n.name, neu: z.neu, dazu: z.dazu, ergaenzt: z.ergaenzt, fremd: z.fremd, bilder });
    }
    const orte = Object.fromEntries(Object.entries(geldorte).filter(([id]) => !lies('geldorte', {})[id]));
    return { l, fotos, orte, leer: !l.length && !Object.keys(orte).length };
  }
  async function uebernimm(v) {
    if (v.fotos.size) await F.sichereAlle([...v.fotos]); // zuerst die Fotos, damit kein Eintrag auf ein fehlendes zeigt
    for (const { roh } of v.l) { const z = S.fuehreZusammen(roh, ids().includes(roh.id) ? lade(roh.id) : null, lies('konto', null)?.uid); localStorage.setItem('unterwegs:gruppe:' + roh.id, JSON.stringify(z.g)); if (z.neu) merke('gruppen', [...new Set([...ids(), roh.id])]); if (!ids().includes(lies('gruppe', ''))) merke('gruppe', roh.id); }
    merke('geldorte', { ...v.orte, ...lies('geldorte', {}) }); const g = aktiv(), w = g && wechsel(g)[0]; if (w && !lies('kurs:' + w.waehrung, null)?.hand) setzeKurs(w.waehrung, w.kurs);
    neuGezeichnet(); abgleich(true);
  }
  function vergiss(id) { localStorage.removeItem('unterwegs:gruppe:' + id); merke('gruppen', ids().filter(x => x !== id)); neuGezeichnet(); geh('vKasse'); zeichne('vKasse'); }
  async function loeschen(g) {
    const P = 'gruppen/' + g.id, uid = await W.uid(), l = (await Promise.all(['eintraege', 'personen', 'geraete', 'anteile'].map(async s => (await W.liste(P, s).catch(e => { if (s === 'anteile' && e.status === 403) return []; throw e; })).map(x => `${P}/${s}/${x.id}`)))).flat().filter(p => !p.endsWith('/' + uid));
    for (let i = 0; i < l.length; i += 300) await W.schreib(l.slice(i, i + 300).map(pfad => ({ pfad, weg: true })));
    await W.schreib([{ pfad: `${P}/geraete/${uid}`, weg: true }, { pfad: P, weg: true }]); vergiss(g.id); toast('Gruppe gelöscht');
  }

  /* Übernahme aus der Reisekasse: dort wird nichts geändert */
  const quelleVon = e => e.quelle || (/^rk[a-z0-9]/.test(e.id) ? e.id.slice(2) : ''); // die Kennung verrät die Herkunft auch nach einem Handywechsel
  const uebernommen = () => new Set(ids().flatMap(id => liste(lade(id)).filter(e => !e.weg).map(quelleVon).filter(Boolean)));
  const kandidaten = () => { const u = uebernommen(); return reisekasse().filter(a => !u.has(a.id) && Math.round(a.betrag * 100)); };
  let U = null, letzte = [];
  function uebernahmeAnfang() {
    const g = aktiv(); if (!g) { U = null; return; }
    // Gleicher Tag und Betrag steht schon in der Kasse: vermutlich von Hand eingetragen, deshalb abgewählt
    const da = new Set(liste(g).filter(e => !e.weg && e.typ === 'ausgabe' && !quelleVon(e)).map(e => [e.tag, e.betrag, e.waehrung].join()));
    const doppelt = new Set(kandidaten().filter(a => da.has([a.tag, Math.round(a.betrag * 100), a.waehrung].join())).map(a => a.id));
    U = { zahler: g.ich, fuer: personen(g).map(p => p.id), privat: false, doppelt, ohne: new Set(doppelt) };
  }
  const kursFuer = a => a.waehrung === 'EUR' ? 1 : a.kurs || +kurs(a.waehrung) || 0;
  const gewaehlt = () => kandidaten().filter(a => !U.ohne.has(a.id) && kursFuer(a) > 0);
  function zeichneUebernahme() {
    const g = aktiv(); if (!g) return anfang(); if (!U) uebernahmeAnfang();
    const L = kandidaten(), w = gewaehlt(), P = personen(g).sort((a, b) => (b.id === g.ich) - (a.id === g.ich)), summe = w.reduce((s, a) => s + R.cent({ betrag: Math.round(a.betrag * 100), waehrung: a.waehrung, kurs: kursFuer(a) }), 0);
    const allein = P.length < 2 && !U.privat;
    const chip = (art, p, an) => `<button data-${art}="${esc(p.id)}" aria-pressed="${an}">${p.id === g.ich ? 'Ich' : esc(p.name)}</button>`;
    const zurueck = letzte.length ? `<div class="zeile"><button data-k="uebZurueck">Letzte Übernahme zurücknehmen (${letzte.length})</button></div>` : '';
    if (!L.length) return `<p>Alles übernommen.</p>${zurueck}`;
    let tag = ''; const zeilen = L.map(a => { const an = !U.ohne.has(a.id), k = kursFuer(a) > 0; let o = ''; if (a.tag !== tag) { tag = a.tag; o = `<h2>${tagName(tag, true)}</h2>`; } return o + `<button class="liste" data-rk="${esc(a.id)}" role="checkbox" aria-checked="${an && k}" ${k ? '' : 'disabled'}><span class="haken">${an && k ? '✓' : ''}</span><span style="flex:1"><b>${esc(a.notiz || a.art)}</b><span class="mut">${esc(a.zeit)}, ${esc(a.art)}${U.doppelt.has(a.id) ? '. Steht vielleicht schon in der Kasse' : ''}${k ? '' : '. Kein Kurs'}</span></span><span class="r">${a.betrag.toLocaleString('de-DE')} ${zeichen(a.waehrung)}</span></button>`; }).join('');
    return `<div id="uKopf"><div class="bWer"><span>Zahlt</span><div class="chips">${U.privat ? chip('uz', { id: g.ich }, true) : P.map(p => chip('uz', p, U.zahler === p.id)).join('')}</div></div>
    <div class="bWer"><span>Für</span><div class="chips">${U.privat ? '' : `<button data-k="uAlle" aria-pressed="${P.every(p => U.fuer.includes(p.id))}">Alle</button>${P.map(p => chip('uf', p, U.fuer.includes(p.id))).join('')}`}<button data-k="uPrivat" aria-pressed="${U.privat}">Nur für mich</button></div></div>
    <button class="haupt" style="width:100%;margin-top:8px" data-k="uebernehmen" ${w.length && !allein ? '' : 'disabled'}>${w.length ? `${w.length} ${w.length === 1 ? 'Ausgabe' : 'Ausgaben'}, ${eur(summe)} übernehmen` : 'Nichts ausgewählt'}</button></div>
    ${allein ? '<p class="warn">Du bist noch allein in der Gruppe. Dann würde alles nur für dich zählen. Trage zuerst die anderen mit Namen ein. Beim Beitreten tippen sie ihren Namen an.</p><div class="zeile"><button data-geh="vGruppe">Personen eintragen</button></div>' : ''}
    <p class="mut">${U.privat ? 'Diese Ausgaben bleiben nur auf diesem Handy.' : 'Alle in der Gruppe sehen Betrag, Notiz, Datum und Ort der gewählten Ausgaben.'} In der Reisekasse bleibt alles unverändert.</p>${U.doppelt.size ? `<p class="warn">${U.doppelt.size} ${U.doppelt.size === 1 ? 'Ausgabe steht' : 'Ausgaben stehen'} vermutlich schon in der Kasse (gleicher Tag und Betrag) und ${U.doppelt.size === 1 ? 'ist' : 'sind'} deshalb abgewählt.</p>` : ''}${L.some(a => !(kursFuer(a) > 0)) ? '<p class="warn">Ausgaben ohne Kurs fehlen. Trage unter „Hilfe“, „Einstellungen“ einen Wechselkurs ein, dann gehen auch sie.</p>' : ''}${zurueck}
    <details><summary>Einzelne abwählen</summary><div class="zeile"><button data-k="uWahl">${w.length ? 'Keine auswählen' : 'Alle auswählen'}</button></div>${zeilen}</details>`;
  }
  function uebernehmen() {
    const g = aktiv(), l = gewaehlt(), neu = {};
    for (const a of l) {
      const id = /^[a-z0-9]{4,36}$/.test(a.id) ? 'rk' + a.id : R.kennung(), alt = g.eintraege[id];
      neu[id] = { id, typ: 'ausgabe', betrag: Math.round(a.betrag * 100), waehrung: a.waehrung, kurs: kursFuer(a), kat: a.art.slice(0, 40), notiz: a.notiz.slice(0, 200), zahler: U.privat ? g.ich : U.zahler, fuer: U.privat ? [g.ich] : [...U.fuer], tag: a.tag, zeit: a.zeit.slice(0, 5), lat: a.lat, lon: a.lon, ortTeilen: !U.privat && a.lat != null, privat: U.privat, autor: g.ich, weg: false, offen: (alt?.offen || 0) + 1 + Date.now() % 1e6, quelle: a.id };
    }
    if (!aendere(g.id, x => Object.assign(x.eintraege, neu))) return; // alles oder nichts
    letzte = Object.keys(neu); toast(`${l.length} ${l.length === 1 ? 'Ausgabe' : 'Ausgaben'} übernommen`); neuGezeichnet(); zeichne('vUebernahme', true); scrollTo(0, 0); abgleich();
  }

  /* Geldwechsel: liegt nur auf diesem Handy, zählt nie als Ausgabe und setzt den Kurs für neue Ausgaben */
  let X = null;
  const wechsel = g => liste(g).filter(e => e.typ === 'wechsel' && !e.weg).sort((a, b) => (b.tag + b.zeit + b.id).localeCompare(a.tag + a.zeit + a.id));
  function zeichneWechsel() {
    const g = aktiv(); if (!g) return anfang(); const c = X ? X.waehrung : stadt().waehrung.code, w = c === 'EUR' ? null : zeichen(c), hier = wechsel(g).filter(e => e.waehrung === c), k = kurs(c);
    // Aus der Reisekasse mitgezählt, außer derselbe Wechsel ist hier noch einmal eingetragen
    const alt = reiseWechsel().filter(a => a.waehrung === c && !hier.some(e => e.tag === a.tag && e.betrag === a.betrag && e.eur === a.eur)), L = [...hier, ...alt.map(a => ({ ...a, alt: true }))].sort((a, b) => (b.tag + b.zeit).localeCompare(a.tag + a.zeit));
    const sE = L.reduce((s, e) => s + e.eur, 0), sB = L.reduce((s, e) => s + e.betrag, 0);
    if (!w) return '<p class="mut">Hier wird mit Euro bezahlt, ein Wechsel ist nicht nötig.</p>';
    return `<form id="xForm" autocomplete="off"><div class="bWer"><label for="xE" style="flex:1;margin:0">Bezahlt in €<input id="xE" inputmode="decimal" enterkeyhint="next" placeholder="0" value="${X ? alsText(X.eur) : ''}"></label><label for="xT" style="flex:1;margin:0">Bekommen in ${esc(w)}<input id="xT" inputmode="decimal" enterkeyhint="done" placeholder="0" value="${X ? alsText(X.betrag) : ''}"></label></div>
    <div id="xInfo" role="status" style="min-height:24px;margin:8px 0"></div>
    <div class="zeile"><button class="haupt">${X ? 'Ändern' : 'Sichern'}</button><input type="date" id="xTag" aria-label="Datum" value="${esc(X?.tag || tagVon(new Date()))}"></div>${X ? '<div class="zeile"><button type="button" data-k="xWeg">Löschen</button></div>' : ''}</form>
    ${k ? `<p>Kurs jetzt: <b>${kursText(+k)} ${esc(w)}</b> für 1 €</p>` : ''}${L.length ? `<h2>Bisher gewechselt</h2><section class="karte" id="xSumme"><div class="mut">Ganze Reise, ${L.length} Mal gewechselt</div><div class="neben"><span>Bezahlt</span><b>${eur(sE)}</b></div><div class="neben"><span>Bekommen</span><b>${original({ betrag: sB, waehrung: c })}</b></div><div class="neben"><span>Kurs im Schnitt</span><b>${kursText(Math.round(sB / sE * 100) / 100)}</b></div></section>`
      + L.map(e => e.alt ? `<div class="liste karte" style="margin-bottom:6px"><span><b>${tagName(e.tag)}</b><span class="mut">Kurs ${kursText(Math.round(e.kurs * 100) / 100)}, aus der Reisekasse</span></span><span class="r">${original(e)}<br><span class="mut">für ${eur(e.eur)}</span></span></div>`
        : `<button class="liste" data-e="${esc(e.id)}" ${e.id === X?.id ? 'aria-current="true"' : ''}><span><b>${tagName(e.tag)}</b><span class="mut">Kurs ${kursText(Math.round(e.kurs * 100) / 100)}</span></span><span class="r">${original(e)}<br><span class="mut">für ${eur(e.eur)}</span></span></button>`).join('') : ''}
    <details><summary>So wird gerechnet</summary><p class="mut">Gilt für Wechselstube und Geldautomat. Rechne Gebühren bei „Bezahlt“ mit ein, dann stimmt der Kurs.</p><p class="mut">Beispiel: 100 € bezahlt, 3.750 ฿ bekommen, das ist Kurs 37,5. Ein Essen für 375 ฿ zählt dann als 10 €.</p><p class="mut">Der neueste Wechsel bestimmt den Kurs für neue Ausgaben. Schon Eingetragenes behält seinen Kurs. Ein Wechsel ist keine Ausgabe und bleibt nur auf diesem Handy.</p></details>`;
  }
  const xKurs = () => { const e = R.betragAus($('xE').value), t = R.betragAus($('xT').value); return e > 0 && t > 0 ? { e, t, k: Math.round(t / e * 1e4) / 1e4 } : null; };
  function xInfo() { const x = xKurs(), alt = x && kurs(X ? X.waehrung : stadt().waehrung.code), weit = alt && (x.k > alt * 1.25 || x.k < alt / 1.25); $('xInfo').className = weit ? 'warn' : ''; $('xInfo').textContent = !x ? '' : `Kurs ${kursText(x.k)} für 1 €${weit ? '. Weicht stark vom bisherigen Kurs ab. Beträge richtig herum?' : ''}`; }
  /* Nach Ändern oder Löschen gilt der neueste verbliebene Wechsel. Ein danach von Hand gesetzter Kurs bleibt. */
  function kursNach(g, c, altKurs) {
    const n = wechsel(g).find(e => e.waehrung === c);
    if (altKurs != null && Math.abs(kurs(c) - altKurs) > 1e-9) return false;
    setzeKurs(c, n ? n.kurs : null); return true;
  }
  function sichereWechsel() {
    const g = aktiv(), x = xKurs(), tag = $('xTag').value; if (!x || !(x.k > 0)) return toast('Bitte beide Beträge eintragen'); if (!tag) return toast('Bitte ein Datum wählen');
    const c = X ? X.waehrung : stadt().waehrung.code, war = wechsel(g)[0], id = X?.id || R.kennung(), jetzt = new Date();
    const e = { id, typ: 'wechsel', betrag: x.t, eur: x.e, waehrung: c, kurs: x.k, kat: 'Geldwechsel', notiz: '', zahler: g.ich, fuer: [g.ich], tag, zeit: X?.tag === tag ? X.zeit : tag === tagVon(jetzt) ? zeitVon(jetzt) : '', lat: null, lon: null, ortTeilen: false, privat: true, autor: g.ich, weg: false, offen: 0 };
    const n = aendere(g.id, y => { y.eintraege[id] = e; }); if (!n) return;
    const gilt = wechsel(n)[0].id === id || war?.id === id ? kursNach(n, c, X && war?.id === id ? X.kurs : null) : false;
    X = null; toast(gilt ? `Gesichert. Neuer Kurs ${kursText(+kurs(c))}` : 'Gesichert. Der Kurs bleibt unverändert'); neuGezeichnet(); document.activeElement?.blur(); history.back();
  }

  /* Bar und Karte: Die Zahlart kennt nur dieses Handy. Die nachgetragene Abbuchung ändert den Kurs im Eintrag, den bekommen alle. */
  let Y = {};
  const offeneKarten = g => liste(g).filter(e => e.autor === g.ich && R.vorlaeufig(e)).sort((a, b) => (a.tag + a.zeit + a.id).localeCompare(b.tag + b.zeit + b.id));
  function zeichneZahlart() {
    const g = aktiv(); if (!g) return anfang();
    const l = liste(g), s = R.zahlarten(l, g.ich), O = offeneKarten(g), K = l.filter(e => e.karte && !e.weg && e.typ === 'ausgabe' && !R.vorlaeufig(e)).sort((a, b) => (b.tag + b.zeit + b.id).localeCompare(a.tag + a.zeit + a.id));
    return `<section class="karte"><div class="mut">Von dir bezahlt, ganze Reise</div><div class="neben"><span>Bar</span><b>${eur(s.bar)}</b></div><div class="neben"><span>Karte</span><b>${eur(s.karte)}</b></div>${s.vorlaeufig ? `<div class="neben mut"><span>davon noch vorläufig</span><span>${eur(s.vorlaeufig)}</span></div>` : ''}<div class="neben"><span>Zusammen</span><b>${eur(s.bar + s.karte)}</b></div></section>
    ${O.length ? `<h2>Abbuchung nachtragen</h2><p class="mut">Trage ein, was die Bank in Euro abgebucht hat, samt Gebühr.</p>${O.map(e => `<form class="karte abb" data-abb="${esc(e.id)}" autocomplete="off"><div class="neben"><span><b>${esc(e.notiz || e.kat)}</b><br><span class="mut">${tagName(e.tag)} ${esc(e.zeit)}</span></span><span class="r">${original(e)}<br><span class="mut">etwa ${eur(R.cent(e))}</span></span></div><div class="bZeile"><input data-ab-id="${esc(e.id)}" inputmode="decimal" enterkeyhint="done" placeholder="Abgebucht in €" aria-label="Abgebucht in Euro" value="${esc(Y[e.id] || '')}"><button>Sichern</button></div></form>`).join('')}` : ''}
    ${K.length ? `<h2>Mit Karte bezahlt</h2>${K.map(e => `<button class="liste" data-e="${esc(e.id)}"><span><b>${esc(e.notiz || e.kat)}</b><span class="mut">${tagName(e.tag)} ${esc(e.zeit)}</span></span><span class="r">${eur(R.cent(e))}${e.waehrung === 'EUR' ? '' : `<br><span class="mut">${original(e)}</span>`}</span></button>`).join('')}` : ''}
    ${O.length || K.length ? '' : '<p>Noch keine Kartenzahlung eingetragen. Tippe beim Eintragen unter dem Betrag auf „Karte“.</p>'}
    <p class="mut">Früher Eingetragenes zählt als bar. War etwas davon mit Karte, öffne es in der Kasse und tippe auf „Karte“. Die Zahlart bleibt auf diesem Handy, die Gruppe sieht nur den Betrag.</p><p class="mut">Abheben am Automaten ist keine Kartenzahlung. Das gehört zu „Geldwechsel“.</p>`;
  }
  function nachtragen(id, b) {
    const g = aktiv(), e = g?.eintraege[id], x = Math.abs(R.betragAus(Y[id] || '')); if (!e || !R.vorlaeufig(e)) return zeichne('vZahlart', true);
    if (!(x > 0)) return toast('Bitte den Betrag in Euro eintragen');
    const a = e.betrag < 0 ? -x : x, k = R.kursAus(e.betrag, a); if (weitWeg(k, e.kurs) && !sicher(b, 'Weicht stark ab. Stimmt das?')) return;
    if (!aendere(g.id, y => Object.assign(y.eintraege[id], { kurs: k, abbuchung: a, offen: (y.eintraege[id].offen || 0) + 1 + Date.now() % 1e6 }))) return;
    delete Y[id]; toast(`Gesichert: ${eur(a)}`); neuGezeichnet(); zeichne('vZahlart', true); abgleich();
  }

  /* Anteile: Jede Festlegung ist ein neues Dokument. Sie wird sofort gesendet, damit nie zwei Handys verschieden rechnen. */
  let T = null;
  const prozent = h => (h / 100).toLocaleString('de-DE', { maximumFractionDigits: 2 });
  const giltHeute = g => { const r = R.regelFuer(tagVon(new Date()), regeln(g)); return r && Object.keys(r.teile).length ? r : null; };
  function anteilText(g) {
    const r = giltHeute(g); if (!r) return 'Alle tragen gleich viel.';
    const P = personen(g), ohne = P.filter(p => !(p.id in r.teile)), F = P.filter(p => R.istFix(r.teile[p.id])), w = P.filter(p => p.id in r.teile && !F.includes(p));
    return (F.length ? F.map(p => `${esc(p.name)} fest ${eur(r.teile[p.id].fix)}`).join(', ') + '. Vom Rest ' : '') + w.map(p => `${esc(p.name)} ${prozent(r.teile[p.id])} %`).join(', ') + (r.ab ? `, ab ${tagName(r.ab)}` : '') + (ohne.length ? `. <span class="warn">${ohne.map(p => esc(p.name)).join(', ')} ohne Anteil, zahlt also nichts mit.</span>` : '');
  }
  function zeichneAnteile() {
    const g = aktiv(); if (!g) return anfang(); const P = personen(g), r = giltHeute(g);
    if (!T) { const t = r?.teile || {}; T = { g: g.id, ab: '', fix: P.filter(p => R.istFix(t[p.id])).map(p => p.id), w: Object.fromEntries(P.map(p => [p.id, !r ? prozent(Math.round(10000 / P.length)) : R.istFix(t[p.id]) ? alsText(t[p.id].fix) : prozent(t[p.id] || 0)])) }; }
    const fix = p => T.fix.includes(p.id);
    return `<p>Lege fest, wer was von den gemeinsamen Kosten trägt: Prozent oder einen festen Betrag. Tippe auf % oder €, um zu wechseln.</p>${P.length < 2 ? '<p class="warn">Trage zuerst unter „Gruppe“ alle Personen ein.</p>' : ''}
    ${P.map(p => `<div class="liste karte" style="margin-bottom:6px"><label for="t-${p.id}" style="flex:1;margin:0"><b>${p.id === g.ich ? 'Ich' : esc(p.name)}</b><span class="mut" data-kosten="${p.id}"></span></label><input id="t-${p.id}" data-teil="${p.id}" inputmode="decimal" autocomplete="off" style="width:88px;flex:none;text-align:right" value="${esc(T.w[p.id] ?? '0')}"><button data-einheit="${p.id}" style="flex:none;width:48px;padding:0" aria-label="${fix(p) ? 'Fester Betrag in Euro, zu Prozent wechseln' : 'Prozent, zu festem Betrag wechseln'}">${fix(p) ? '€' : '%'}</button></div>`).join('')}
    <div id="tInfo" role="status" style="margin:8px 0"></div><div class="zeile"><button data-k="tGleich">Alle gleich</button></div>
    <div class="bWer"><span>Gilt</span><div class="chips"><button data-ab="" aria-pressed="${!T.ab}">Für alles, auch Bisheriges</button><button data-ab="${tagVon(new Date())}" aria-pressed="${!!T.ab}">Ab heute</button></div></div>
    <div class="zeile"><button class="haupt" data-k="tSichern">Anteile festlegen</button></div>
    <p class="mut">Fester Betrag: So viel trägt die Person insgesamt, nicht je Ausgabe. Den Rest teilen sich die anderen nach Prozent. Solange die Ausgaben noch nicht reichen, trägt sie alles, woran sie beteiligt ist, bis ihr Betrag erreicht ist. Ausgaben nur für sie allein trägt sie auch darüber hinaus.</p>
    <p class="mut">Prozent: Sind bei einer Ausgabe nur einige beteiligt, zählt ihr Verhältnis untereinander. Beispiel: 50 % und 25 % teilen sich ein Essen zu zweit 2 zu 1.</p><p class="mut">Alle in der Gruppe sehen die Anteile und können sie ändern. Eingetragene Rückzahlungen bleiben bestehen.</p>`;
  }
  /* Teile in Hundertstel Prozent oder { fix: Cent }, {} für gleich, t null bei ungültiger Eingabe */
  const zahlAus = t => /^\s*0*([.,]0*)?\s*$/.test(t ?? '') ? 0 : R.betragAus(t);
  function teileAus(g) {
    const P = personen(g), F = P.filter(p => T.fix.includes(p.id)), W = P.filter(p => !F.includes(p)), z = W.map(p => zahlAus(T.w[p.id])), f = F.map(p => zahlAus(T.w[p.id])), s = z.reduce((a, b) => a + b, 0), nein = text => ({ t: null, text });
    if (z.some(x => !(x >= 0 && x <= 10000))) return nein('Bitte bei Prozent nur Zahlen von 0 bis 100 eintragen');
    if (f.some(x => !(x >= 0 && x <= 1e8))) return nein('Bitte einen gültigen Betrag eintragen');
    if (!W.length) return nein('Mindestens eine Person muss den Rest in Prozent tragen');
    // Ein Drittel lässt sich nicht genau eintippen: 33,33 dreimal ist erlaubt
    if (Math.abs(s - 10000) > W.length) return nein(`Prozente zusammen ${prozent(s)} %, ${s < 10000 ? `es fehlen ${prozent(10000 - s)} %` : `${prozent(s - 10000)} % zu viel`}`);
    return { text: F.length ? `Fest zusammen ${eur(f.reduce((a, b) => a + b, 0))}, der Rest zu 100 % verteilt` : 'Zusammen 100 %', t: !F.length && z.every(x => x === z[0]) ? {} : Object.fromEntries([...W.map((p, i) => [p.id, z[i]]), ...F.map((p, i) => [p.id, { fix: f[i] }])]) };
  }
  /* Beim Wechsel auf einen festen Betrag übernehmen die anderen dessen Prozente im gleichen Verhältnis */
  function einheit(g, id) {
    if (T.fix.includes(id)) { T.fix = T.fix.filter(p => p !== id); T.w[id] = personen(g).every(p => p.id === id || T.fix.includes(p.id)) ? '100' : '0'; return; }
    T.fix.push(id); T.w[id] = '';
    const W = personen(g).filter(p => !T.fix.includes(p.id)), z = W.map(p => zahlAus(T.w[p.id]) || 0), s = z.reduce((a, b) => a + b, 0);
    W.forEach((p, i) => { T.w[p.id] = prozent(Math.round(s > 0 ? z[i] / s * 10000 : 10000 / W.length)); });
  }
  function tInfo() {
    const g = aktiv(); if (!g || !T || !$('tInfo')) return; const { t, text } = teileAus(g), alt = R.kosten(liste(g), regeln(g)), neu = t && R.kosten(liste(g), [...regeln(g), { id: 'neu', teile: t, ab: T.ab, geaendert: '9999-01-01T00:00:00Z' }]);
    for (const e of document.querySelectorAll('[data-kosten]')) { const p = e.dataset.kosten, a = alt.get(p) || 0, n = neu ? neu.get(p) || 0 : a; e.textContent = `trägt bisher ${eur(a)}${n !== a ? `, neu ${eur(n)}` : ''}`; }
    $('tInfo').className = t ? 'mut' : 'warn'; $('tInfo').textContent = text;
    const b = document.querySelector('[data-k=tSichern]'); b.disabled = !t; delete b.dataset.sicher; b.classList.remove('warn'); b.textContent = 'Anteile festlegen'; // geänderte Zahlen neu bestätigen lassen
  }
  async function sichereAnteile() {
    const g = aktiv(), { t } = teileAus(g); if (!t) return;
    const id = R.kennung();
    try { await W.schreib([{ pfad: `gruppen/${g.id}/anteile/${id}`, felder: { teile: t, ab: T.ab, autor: g.ich }, zeit: 'geaendert' }]); }
    catch (e) { tInfo(); if (e.status === 403) return toast('Nicht gespeichert: In Firebase fehlen noch die neuen Regeln'); throw e; }
    aendere(g.id, x => { (x.anteile ||= {})[id] = { id, teile: t, ab: T.ab, autor: g.ich, geaendert: new Date().toISOString() }; }); // bis der Abgleich die Serverzeit bringt
    T = null; toast('Anteile festgelegt'); neuGezeichnet(); history.back(); abgleich();
  }

  const ZEICHNE = { vKasse: zeichneKasse, vBuchung: zeichneBuchung, vAbrechnung: zeichneAbrechnung, vGruppe: zeichneGruppe, vUebernahme: zeichneUebernahme, vWechsel: zeichneWechsel, vAnteile: zeichneAnteile, vZahlart: zeichneZahlart };
  const wahl = () => { if ($('gWahl')) $('gWahl').onchange = e => { merke('gruppe', e.target.value); zeichne('vKasse'); }; };
  let tippen = false; // nur nach einem Tipp auf „Kasse“ öffnet sich die Tastatur, nicht beim Zurückgehen
  function zeichne(v, still) {
    if (!still) { fund = null; if (v === 'vUebernahme') { letzte = []; uebernahmeAnfang(); } if (v !== 'vWechsel') X = null; if (v === 'vAnteile') T = null; } if (sicht === 'vGruppe' && v !== 'vGruppe') neuDabei = false;
    sicht = TITEL[v] ? v : ''; if (!sicht) return;
    for (const x of ['vKasse', 'vBuchung']) if (x !== v) $(x).innerHTML = ''; // beide nutzen dasselbe Formular
    const offen = still && $(v).querySelector('details')?.open; $(v).innerHTML = ZEICHNE[v](); if (offen) $(v).querySelector('details').open = true;
    if (v === 'vAnteile') tInfo();
    stand(); if (v === 'vBuchung' || v === 'vKasse') { mehr = false; buchungTeile(); fotoZeile(); wahl(); }
    if (!still && ['vKasse', 'vAbrechnung'].includes(v)) abgleich(v === 'vAbrechnung');
    if (tippen && v === 'vKasse') $('bBetrag')?.focus(); tippen = false;
  }
  const anders = () => { halte(); buchungTeile(); };
  function klick(ev) {
    const t = ev.target.closest('summary[data-tag]'); if (t) { tagAuf[t.dataset.tag] = !t.parentElement.open; return; }
    const b = ev.target.closest('button'), g = aktiv(); if (!b) return; const d = b.dataset, k = d.k;
    if (d.geh) return geh(d.geh);
    if (d.e) { const e = g.eintraege[d.e]; if (e.typ === 'wechsel') { X = e; return sicht === 'vWechsel' ? zeichne('vWechsel', true) : geh('vWechsel'); } D = { ...e, g: g.id, betrag: alsText(e.betrag), kurs: e.abbuchung ? '' : String(e.kurs), abgebucht: e.abbuchung ? alsText(Math.abs(e.abbuchung)) : '' }; halte(); return geh('vBuchung'); }
    if (d.rk) { if (!U.ohne.delete(d.rk)) U.ohne.add(d.rk); return zeichne('vUebernahme', true); }
    if (d.uz) { U.zahler = d.uz; return zeichne('vUebernahme', true); }
    if (d.uf) { U.fuer = U.fuer.includes(d.uf) ? U.fuer.filter(p => p !== d.uf) : [...U.fuer, d.uf]; return zeichne('vUebernahme', true); }
    if (k === 'uAlle') { U.fuer = personen(g).map(p => p.id); return zeichne('vUebernahme', true); }
    if (k === 'uPrivat') { U.privat = !U.privat; return zeichne('vUebernahme', true); }
    if (k === 'uWahl') { U.ohne = new Set(gewaehlt().length ? kandidaten().map(a => a.id) : []); return zeichne('vUebernahme', true); }
    if (k === 'uebernehmen') { if (!U.privat && !U.fuer.length) return toast('Bitte wählen, für wen'); if (U.privat || sicher(b, `${b.textContent}? Nochmal tippen`)) uebernehmen(); return; }
    if (k === 'uebZurueck' && sicher(b, 'Wirklich zurücknehmen?')) { aendere(g.id, x => { for (const id of letzte) { const e = x.eintraege[id]; if (!e) continue; if (e.privat) streiche(x, id); else { e.weg = true; e.offen = (e.offen || 0) + 1 + Date.now() % 1e6; } } }); letzte = []; uebernahmeAnfang(); neuGezeichnet(); zeichne('vUebernahme', true); return abgleich(); }
    if (k === 'karte') return aufKarte(D.id);
    if (d.bild) { const x = bilder[+d.bild]; return x && zeigeFoto(x.url, x.id && (() => { D.fotos = D.fotos.filter(f => f !== x.id); fotosFest(); $('gross').close(); fotoZeile(); })); }
    if (d.kat) { D.kat = D.kat === d.kat ? '' : d.kat; return anders(); }
    if (d.zahler) { D.zahler = d.zahler; return anders(); }
    if (d.fuer) { D.fuer = D.fuer.includes(d.fuer) ? D.fuer.filter(p => p !== d.fuer) : [...D.fuer, d.fuer]; return anders(); }
    if (d.bin) return netz(b, () => beitreten(d.bin));
    if (d.raus) { aendere(g.id, x => { x.personen[d.raus].weg = true; x.personen[d.raus].offen = 1; }); zeichne('vGruppe', true); return abgleich(); }
    if (d.zahl) {
      if (!sicher(b, 'Wirklich bezahlt? Nochmal tippen')) return;
      const z = R.zahlungen(R.salden(liste(g), [], regeln(g)))[+d.zahl], t = new Date(), id = R.kennung(); if (!z) return zeichne('vAbrechnung');
      aendere(g.id, x => { x.eintraege[id] = { id, typ: 'zahlung', betrag: z.cent, waehrung: 'EUR', kurs: 1, kat: '', notiz: '', zahler: z.von, fuer: [z.an], tag: tagVon(t), zeit: zeitVon(t), lat: null, lon: null, ortTeilen: false, privat: false, autor: g.ich, weg: false, offen: 1 }; });
      toast('Rückzahlung eingetragen'); return zeichne('vAbrechnung');
    }
    if (k === 'waehrung') { D.waehrung = D.waehrung === 'EUR' ? stadt().waehrung.code : 'EUR'; D.kurs = ''; return anders(); }
    if (d.karte != null) { D.karte = !!d.karte; return anders(); }
    if (k === 'privat') { D.privat = !D.privat; if (!D.privat) D.ortTeilen = true; return anders(); }
    if (k === 'orteJa') return gibFrei(g);
    if (k === 'orteNein') { fertigOrte(alteOrte(g).map(e => e.id)); return auffrischen(); }
    if (k === 'ort') { D.ortTeilen = !D.ortTeilen; return anders(); }
    if (k === 'mehr') { mehr = !mehr; return buchungTeile(); }
    if (k === 'alle') { D.fuer = personen(lade(D.g)).map(p => p.id); return anders(); }
    if (k === 'weg' && sicher(b, 'Wirklich löschen?')) { aendere(D.g, x => { const e = x.eintraege[D.id]; if (e.privat) streiche(x, D.id); else { e.weg = true; e.offen = (e.offen || 0) + 1 + Date.now() % 1e6; } }); D = null; halte(); toast('Gelöscht'); neuGezeichnet(); history.back(); return abgleich(); }
    if ('ab' in d) { T.ab = d.ab; return zeichne('vAnteile', true); }
    if (d.einheit) { einheit(g, d.einheit); zeichne('vAnteile', true); return $('t-' + d.einheit).focus(); }
    if (k === 'tGleich') { T.fix = []; for (const p of personen(g)) T.w[p.id] = prozent(Math.round(10000 / personen(g).length)); return zeichne('vAnteile', true); }
    if (k === 'tSichern') { if (sicher(b, 'Gilt für alle. Nochmal tippen')) netz(b, sichereAnteile); return; }
    if (k === 'xWeg' && sicher(b, 'Wirklich löschen?')) { const war = wechsel(g)[0].id === X.id, n = aendere(g.id, x => streiche(x, X.id)); if (n && war) kursNach(n, X.waehrung, X.kurs); X = null; toast('Gelöscht'); neuGezeichnet(); return history.back(); }
    if (k === 'voll') return abgleich(true);
    if (k === 'anlegen') return netz(b, anlegen);
    if (k === 'suchen') return netz(b, suchen);
    if (k === 'beitreten') return netz(b, () => beitreten());
    if (k === 'einladen') return teile(`Komm in unsere Gruppenkasse „${g.name}“.\n\nCode: ${R.codeText(g.id)}\n\n1. Link öffnen\n2. App auf den Startbildschirm legen (iPhone: Teilen, „Zum Home-Bildschirm“)\n3. Dort „Kasse“ antippen und den Code eingeben`, adresse('#gruppe=' + g.id)); // hinter #, damit der Code nicht an den Webserver geht
    if (k === 'person') { const n = nameOk($('gNeu').value); if (!n) return toast('Bitte einen Namen eintragen'); if (personen(g).some(p => p.name.toLowerCase() === n.toLowerCase())) return toast('Den Namen gibt es schon'); aendere(g.id, x => { x.personen[R.kennung()] = { name: n, offen: 1 }; }); zeichne('vGruppe', true); return abgleich(); }
    if (k === 'alles') return allesSichern(b);
    if (k === 'csv') return herunter(new Blob([R.csv(liste(g).sort((a, b) => (a.tag + a.zeit).localeCompare(b.tag + b.zeit)), nameIn(g), regeln(g))], { type: 'text/csv' }), `kasse-${tagVon(new Date())}.csv`);
    if (k === 'weitere') { neuDabei = true; $('vGruppe').innerHTML = anfang(true); return scrollTo(0, 0); }
    if (k === 'verlassen') { const o = offene(g), p = liste(g).filter(e => e.privat && !e.weg).length; if (!sicher(b, o || p ? `${o + p} Einträge gehen verloren. Trotzdem?` : 'Wirklich verlassen?')) return; return netz(b, async () => { if (!g.tot) await W.schreib([{ pfad: `gruppen/${g.id}/geraete/${await W.uid()}`, weg: true }]); vergiss(g.id); }); }
    if (k === 'loeschen' && sicher(b, 'Alles für alle löschen? Nochmal tippen')) return netz(b, () => loeschen(g));
  }
  for (const v of Object.keys(TITEL)) $(v).onclick = klick;
  $('kasseKnopf').addEventListener('click', () => { tippen = true; });
  for (const v of ['vKasse', 'vBuchung']) {
  $(v).onsubmit = e => { e.preventDefault(); sichere(); };
  $(v).onchange = e => { if (e.target.id === 'bKamera' || e.target.id === 'bGalerie') { const l = [...e.target.files]; e.target.value = ''; neueFotos(l); } };
  $(v).oninput = e => { const k = { bBetrag: 'betrag', bNotiz: 'notiz', bTag: 'tag', bZeit: 'zeit', bKurs: 'kurs', bAb: 'abgebucht' }[e.target.id]; if (!k) return;
    if (k === 'betrag' && !D.betrag && !D.id && !D.quelle) { entwurf(lade(D.g), { notiz: D.notiz, fotos: D.fotos || [] }); buchungTeile(); } // Zeit und Ort gelten ab der ersten Ziffer
    D[k] = e.target.value; halte(); info(); ortInfo(); };
  // Antippen eines Knopfs darf die Tastatur nicht schließen
  for (const t of ['pointerdown', 'mousedown']) $(v).addEventListener(t, e => { if (e.target.closest('#bForm button')) e.preventDefault(); });
  }
  $('vWechsel').onsubmit = e => { e.preventDefault(); if (document.activeElement?.id === 'xE' && !$('xT').value) return $('xT').focus(); sichereWechsel(); };
  $('vWechsel').oninput = xInfo;
  $('vZahlart').oninput = e => { const id = e.target.dataset.abId; if (id) { Y[id] = e.target.value; const b = e.target.form.querySelector('button'); delete b.dataset.sicher; b.classList.remove('warn'); b.textContent = 'Sichern'; } };
  $('vZahlart').onsubmit = e => { e.preventDefault(); nachtragen(e.target.dataset.abb, e.target.querySelector('button')); };
  $('vAnteile').oninput = e => { const p = e.target.dataset.teil; if (p) { T.w[p] = e.target.value; tInfo(); } };
  $('vAnteile').addEventListener('focusin', e => { if (e.target.dataset.teil) e.target.select(); });
  $('vGruppe').onchange = e => { const id = e.target.dataset.name, n = nameOk(e.target.value), g = aktiv(); if (!id) return; if (!n) { e.target.value = g.personen[id].name; return; } aendere(g.id, x => { x.personen[id].name = n; x.personen[id].offen = 1; }); abgleich(); };
  addEventListener('online', () => abgleich()); addEventListener('offline', () => { fehler = 'Kein Netz'; stand(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) abgleich(); });
  setInterval(() => { if (sicht && !document.hidden) abgleich(); }, 20000);
  abgleich();
  F.raeumeAuf(new Set([...ids().flatMap(id => liste(lade(id)).filter(e => !e.weg).flatMap(e => e.fotos || [])), ...(D?.fotos || [])])).catch(() => {});

  return {
    zeichne, titel: v => TITEL[v] || '', schnell: () => { tippen = true; geh('vKasse'); },
    einladung: t => { wartend = R.codeAus(t); if (!wartend) return false; if (ids().includes(wartend)) { merke('gruppe', wartend); wartend = ''; } else if (ids().length) { geh('vGruppe'); neuDabei = true; $('vGruppe').innerHTML = anfang(true); return true; } geh('vKasse'); return true; },
    setzeOrt,
    /* Für die Karte: jede Zahlung mit vollem Betrag. meins ist der eigene Anteil in Euro. */
    ausgaben: (rk = new Map(reisekasse().map(r => [r.id, r.fotos]))) => ids().flatMap(id => { const g = lade(id), V = R.verteile(liste(g), regeln(g)); return liste(g).filter(e => !e.weg && e.typ === 'ausgabe').map(e => ({ id: e.id, tag: e.tag, zeit: e.zeit, betrag: e.betrag / 100, waehrung: e.waehrung, kurs: e.kurs, art: e.kat, notiz: e.notiz, lat: e.lat, lon: e.lon, korrigiert: false, genau: e.genau ?? null, fotos: [...new Set([...(e.fotos || []), ...(rk.get(quelleVon(e)) || [])])], euro: R.cent(e) / 100, meins: (V.get(e.id).get(g.ich) || 0) / 100, teil: e.privat ? 'Nur für dich' : `Gezahlt von ${nameIn(g)(e.zahler)} für ${e.fuer.length > 1 && personen(g).every(p => e.fuer.includes(p.id)) ? 'alle' : e.fuer.map(nameIn(g)).join(', ')}. ${V.get(e.id).get(g.ich) ? 'Dein Anteil ' + eur(V.get(e.id).get(g.ich)) : 'Ohne Anteil von dir'}${R.vorlaeufig(e) ? '. Karte, Eurobetrag vorläufig' : ''}`, sicht: e.privat || e.lat == null ? '' : e.ortTeilen ? ' Die Gruppe sieht ihn.' : ' Nur du siehst ihn.' })); }),
    uebernommen, standort, packe, vorschau, uebernimm, sicherText, gesichert, leer: () => !ids().length,
  };
}
