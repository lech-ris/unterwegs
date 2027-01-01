import { satz, zahl } from './sprache.js';

/* Hilfe: Notruf, Regeln, Sprache, Zeigebilder, Anleitung. Kennt kein Land, alle Inhalte kommen aus laender/<land>.json. */
const ANLEITUNG = [
  ['Den Weg finden', ['Unten „Start“ antippen, dann „Wohin?“ und das Ziel eingeben.', 'Die App zeigt Richtung, Linie, Ausstieg und Preis. Oben stehen mehrere Wege zur Auswahl.', 'Den Preis rechnet sie für die Personenzahl unter „Hilfe“, „Einstellungen“.']],
  ['Standort und Richtung', ['Beim ersten Öffnen den Standort erlauben.', 'Der Pfeil zeigt zum nächsten Halt. Antippen schaltet den Kompass ein.', 'Kommt kein Standort: im Handy die Ortung einschalten und dem Browser den Zugriff erlauben.']],
  ['Umsteigen', ['Zwischen zwei Fahrten steht in der Route „Umsteigen“. Antippen zeigt, wo du aussteigst, wohin du gehst und welches Schild gilt.', 'Sobald der Umstieg ansteht, ist die Karte von selbst offen.', 'Steht dort „Den Schildern folgen“, fehlt ein Beleg für den genauen Weg.']],
  ['Ziel vorzeigen', ['In der Route bei einer Fahrt „🎫 Zeigen“ antippen.', 'Groß auf Thai und Englisch erscheint nur das Ziel, bis zu dem dein Ticket gilt. Das kann hinter dem nächsten Umstieg liegen.', 'Handy am Schalter oder dem Schaffner hinhalten.']],
  ['Orte merken', ['Auf der Karte „Hier merken“ antippen oder eine Stelle auswählen.', 'Unter „Orte“ kommen Notiz und Fotos dazu.', 'Orte liegen nur auf diesem Handy. Unter „Orte“ regelmäßig eine Sicherung speichern.']],
  ['Notizen und Erfahrungen', ['„Hilfe“, „Notizen“ öffnen und „+ Notiz“ oder „+ Erfahrung“ antippen. Gespeichert wird von selbst.', '„Teilen“ schickt einen einzelnen Eintrag weiter. Sonst sieht ihn niemand.', '„Alles sichern“ speichert Notizen, Orte und die Kasse mit Fotos in einer Datei. Gib sie nicht weiter, sie enthält den Gruppencode. Zurückholen unter „Orte“, „Einlesen“.']],
  ['Ausgaben auf der Karte', ['Gezeigt werden alle Zahlungen der Gruppe, deine privaten und die Ausgaben aus der Reisekasse im selben Browser.', '„Ausgaben“ auf der Karte schaltet mit jedem Tipp weiter: Ausgaben, Ausgaben mit Fotos, aus. Der Knopf erscheint, sobald es Ausgaben gibt.', 'Fotos siehst nur du, auf dem Handy, mit dem sie gemacht wurden.', 'Unter der Karte nach Tag und Art filtern. Der Betrag rechts öffnet die Liste.']],
  ['Gruppenkasse', ['„Kasse“ antippen und eine Gruppe anlegen oder mit Code beitreten. Die Einladung schickst du unter „Gruppe“.', '„Kasse“ antippen und gleich den Betrag tippen. Dann wählen, wer gezahlt hat und für wen. Ohne Netz sendet die App später.', '„Abrechnung“ zeigt, wer wem wie viel zahlt. Vorher die Prüfzahl auf allen Handys vergleichen.', 'Der Ort wird beim Eintragen von selbst gemerkt, die Gruppe sieht ihn auf der Karte. „Ort teilen“ schaltet das aus. 📷 macht ein Foto dazu, das bleibt auf deinem Handy.', '„Nur für mich“ hält eine Ausgabe privat. Private Einträge liegen nur auf diesem Handy.', '„Aus der Reisekasse übernehmen“ holt alle dortigen Ausgaben auf einmal in die Gruppe. Vorher alle Personen eintragen, sonst wird falsch geteilt.', '„Geldwechsel“: eintragen, was du in Euro bezahlt und was du bekommen hast. Daraus wird der Kurs für neue Ausgaben. Abheben mit der Karte gehört auch dorthin.', 'Mit Karte bezahlt: unter dem Betrag auf „Karte“ tippen. Der Eurobetrag ist geschätzt, bis du unter „Bar und Karte“ einträgst, was die Bank abgebucht hat. Dort stehen auch die Summen. Ob bar oder Karte, sieht die Gruppe nicht.', 'Am Kartenterminal immer Baht wählen, nicht Euro. Die Umrechnung vor Ort ist meist teurer.', 'Unter „Gruppe“, „Anteile festlegen“ bestimmst du in Prozent oder mit festem Betrag, wer wie viel trägt. Sonst zahlen alle gleich.']],
  ['Mit Bildern verständigen', ['„Zeigebilder“ öffnen, Thema wählen, Bild antippen.', 'Das Handy hinhalten. Dein Gegenüber sieht Bild und Satz in Landessprache.', 'Es tippt die Antwort an, du liest sie auf Deutsch.']],
  ['Sprechen und Zahlen', ['Zuerst wählen, ob ein Mann oder eine Frau spricht. Das ändert die Höflichkeitsform.', 'Der Lautsprecher liest den Satz vor. Ein Tipp auf den Satz zeigt ihn groß.', 'Unter „Zahlen“ einen Betrag eingeben und vorlesen lassen.']],
  ['Ohne Internet', ['Einmal mit Internet öffnen und warten, bis oben „offline bereit“ steht.', 'Danach gehen Karte, Wege, Sätze, Bilder und Nummern ohne Netz. Anrufe brauchen Mobilfunk.', 'Das Vorlesen geht nur offline, wenn die Stimme auf dem Handy installiert ist.']],
  ['Deine Daten', ['Es gibt keine Anmeldung. Standort, Orte, Notizen und Einstellungen bleiben auf dem Handy.', 'Links zu Google Maps und zu Quellen öffnen andere Anbieter.', 'Das Vorlesen übernimmt die Stimme deines Handys. Je nach Einstellung verarbeitet ihr Anbieter den Text online.']]];

export function hilfe({ $, esc, lies, merke, toast, geh, teile, geld, euro, land, bilder, kasse, pos, naheHalt }) {
  let karte = null, antwort = null, thema = 0, kapitel = 0, eingabe = '', tafelZahl = '';
  const L = land, wer = () => lies('sprecher', 'm') === 'w' ? 'w' : 'm';
  const bild = (n, k = '') => bilder[n] ? `<img class="zb ${k}" alt="" src="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 128 128">' + bilder[n] + '</svg>')}">` : '';
  const tag = d => new Date(d + 'T12:00').toLocaleDateString('de-DE');
  const quellen = q => `<p class="mut quelle">Quelle: ${q.map(k => `<a href="${esc(L.quellen[k].url)}" target="_blank" rel="noopener">${esc(L.quellen[k].name)}</a> (${tag(L.quellen[k].stand)})`).join(', ')}</p>`;
  const ton = (th, name) => `<button class="ton" data-ton="${esc(th)}" aria-label="Vorlesen: ${esc(name)}"><svg viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/></svg></button>`;
  const ruf = ([name, tel, text]) => `<a class="karte neben ruf" href="tel:${tel}"><span>${esc(name)}</span><b>${esc(text)}</b></a>`;
  const sprecher = () => `<div class="zeile wer" role="group" aria-label="Wer spricht?"><button data-wer="m" aria-pressed="${wer() === 'm'}">Ein Mann spricht</button><button data-wer="w" aria-pressed="${wer() === 'w'}">Eine Frau spricht</button></div>`;
  const chips = (l, an) => `<div class="chips">${l.map((g, i) => `<button data-gruppe="${i}" aria-pressed="${i === an}">${esc(g.titel)}</button>`).join('')}</div>`;

  /* Vorlesen mit der Stimme des Handys: keine Audiodateien, keine Lizenzkosten */
  const stimmen = () => speechSynthesis.getVoices(), kurz = L.sprache.code.slice(0, 2);
  const passt = v => v.lang.toLowerCase().replace('_', '-').startsWith(kurz);
  if ('speechSynthesis' in window) stimmen(); // stößt das Laden an
  function sprich(th) {
    if (!('speechSynthesis' in window)) return ohneStimme();
    const alle = stimmen(), v = alle.filter(passt).sort((a, b) => b.localService - a.localService)[0];
    if (alle.length && !v) return ohneStimme();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(th); u.lang = L.sprache.code; u.rate = .85; if (v) u.voice = v;
    u.onerror = e => { if (!['interrupted', 'canceled'].includes(e.error)) ohneStimme(); };
    speechSynthesis.speak(u);
  }
  function ohneStimme() {
    $('stimmeText').innerHTML = `<b>Keine Stimme für ${esc(L.sprache.name)} gefunden</b><p>Android: Einstellungen öffnen, nach „Sprachausgabe“ suchen, die Google-Sprachausgabe wählen und dort die Sprachdaten für ${esc(L.sprache.name)} installieren.</p><p>iPhone: Einstellungen, Bedienungshilfen, Gesprochene Inhalte, Stimmen, ${esc(L.sprache.name)}.</p><p class="mut">Danach die App neu öffnen. Lautschrift und Zeigebilder gehen auch ohne Stimme.</p>`;
    if (!$('stimme').open) $('stimme').showModal();
  }
  $('stimmeZu').onclick = () => $('stimme').close();

  const zeichne = {
    vHilfe() {
      $('vHilfe').innerHTML = `<h2>Notruf in ${esc(L.name)}</h2><div class="notruf">${L.notruf.map(n => `<a href="tel:${n.nummer}">${bild(n.bild)}<span><b>${n.nummer}</b>${esc(n.name)}</span></a>`).join('')}</div>
      <button class="karte" data-standort><b>Meinen Standort durchgeben</b><br><span class="mut" id="woBinIch"></span></button>
      <div class="kachel2">${[['vBilder', 'framed-picture', 'Zeigebilder', 'Verständigen ohne Worte'], ['vSprechen', 'speech-balloon', 'Sprechen', 'Sätze zum Vorlesen'], ['vZahlen', 'input-numbers', 'Zahlen', 'Beträge auf ' + L.sprache.name], ['vNummern', 'telephone-receiver', 'Wichtige Nummern', 'Botschaft, Karte sperren'], ['vRegeln', 'balance-scale', 'Recht und Regeln', 'Was teuer werden kann'], ['vNotizen', 'memo', 'Notizen', 'Eigene Erfahrungen'], ['vAnleitung', 'open-book', 'Anleitung', 'So geht die App'], ['vPlan', 'ferry', 'Fahrpläne', 'Boote und Bahnen'], ['vMehr', 'gear', 'Einstellungen', 'Personen, Hotel, Kurs']].map(([v, b, t, u]) => `<button data-geh="${v}">${bild(b)}<b>${esc(t)}</b><span class="mut">${esc(u)}</span></button>`).join('')}</div>`;
      this.standort();
    },
    standort() {
      const e = $('woBinIch'), p = pos(); if (!e) return;
      const h = p && naheHalt(); e.textContent = p ? p.lat.toFixed(5) + ', ' + p.lon.toFixed(5) + ' (± ' + Math.round(p.acc) + ' m' + (Date.now() - p.t > 120000 ? ', vor ' + Math.round((Date.now() - p.t) / 60000) + ' Min.' : '') + ')' + (h ? ' · bei ' + h : '') : 'Noch kein Standort gefunden';
    },
    vBilder() {
      const g = L.bilder[thema];
      $('vBilder').innerHTML = chips(L.bilder, thema) + (g.titel === 'Allergie' ? '<p class="warn">Die Karte ersetzt keine Vorsicht. Fischsauce, Garnelenpaste und Erdnüsse stecken oft in Gerichten, denen man es nicht ansieht.</p>' : '')
        + `<div class="bilder">${g.karten.map((k, i) => `<button data-karte="${i}"><span class="${k.nein ? 'nein' : ''}">${bild(k.bild)}</span>${esc(k.de)}</button>`).join('')}</div>`;
    },
    vSprechen() {
      $('vSprechen').innerHTML = sprecher() + chips(L.phrasen, kapitel) + L.phrasen[kapitel].saetze.map((s, i) => { const x = satz(L, s, wer()); return `<div class="satz"><button data-satz="${i}"><b>${esc(s.de)}</b><span class="lt">${esc(x.laut)}</span><span class="mut" lang="${L.sprache.code}">${esc(x.th)}</span></button>${ton(x.th, s.de)}</div>`; }).join('')
        + `<details><summary>So liest du die Lautschrift</summary>${L.sprache.lautText.concat(L.sprache.hoeflichText).map(t => `<p class="mut">${esc(t)}</p>`).join('')}</details>${L.sprache.geprueft ? '' : `<p class="warn">${esc(L.sprache.pruefung)}</p>`}`;
    },
    vZahlen() {
      $('vZahlen').innerHTML = `<label for="zEin">Zahl oder Betrag</label><input id="zEin" inputmode="numeric" autocomplete="off" maxlength="7" placeholder="zum Beispiel 250" value="${eingabe}"><div id="zAus" aria-live="polite"></div>
      <h2>Zum Lernen</h2>${L.zahlen.beispiele.map(n => { const z = zahl(L.zahlen, n); return `<div class="satz zahl"><b>${n.toLocaleString('de-DE')}</b><span class="lt">${esc(z.laut)}<br><span class="mut" lang="${L.sprache.code}">${z.zeichen} · ${z.th}</span></span>${ton(z.th, String(n))}</div>`; }).join('')}`;
      $('zEin').oninput = () => { eingabe = $('zEin').value = $('zEin').value.replace(/\D/g, ''); this.betrag(); };
      this.betrag();
    },
    betrag() {
      const z = eingabe && zahl(L.zahlen, +eingabe);
      $('zAus').innerHTML = z ? `<div class="karte neben" style="margin-top:10px"><span><span class="gross" lang="${L.sprache.code}">${z.zeichen}</span><br><b class="lt">${esc(z.laut)}</b><br><span class="mut"><span lang="${L.sprache.code}">${z.th}</span>${esc(euro(+eingabe))}</span></span>${ton(z.th, eingabe)}</div>` : '';
    },
    vNummern() {
      const block = b => `<div class="karte"><b>${esc(b.land || b.name)}</b>${b.adresse ? `<br><span class="mut">${esc(b.adresse)}</span>` : ''}${b.nummern.map(ruf).join('')}${b.text ? `<p class="mut">${esc(b.text)}</p>` : ''}${quellen(b.quellen)}</div>`;
      const einzeln = n => `<div class="karte">${ruf([n.name, n.nummer, n.nummer])}<p class="mut">${esc(n.text)}</p>${quellen(n.quellen)}</div>`;
      $('vNummern').innerHTML = '<h2>Notruf</h2>' + L.notruf.map(einzeln).join('') + `<h2>In der Nähe suchen</h2><div class="zeile">${[['Krankenhaus', 'hospital'], ['Apotheke', 'pharmacy'], ['Polizei', 'police station']].map(([t, s]) => `<a class="haupt zweit" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s)}">${t}</a>`).join('')}</div><p class="mut">Öffnet Google Maps, braucht Internet.</p><h2>Botschaften</h2>` + L.botschaften.map(block).join('') + '<h2>Bankkarte sperren</h2>' + L.karten.map(block).join('') + '<h2>Weitere Nummern</h2>' + L.nummern.map(einzeln).join('');
    },
    vRegeln() {
      $('vRegeln').innerHTML = `<p class="mut">Stand ${tag(L.stand)}. Keine Rechtsberatung. Regeln ändern sich, im Zweifel gilt die verlinkte Quelle.</p>` + L.regeln.map(g => `<h2>${esc(g.titel)}</h2>` + g.punkte.map(p => `<details><summary><span style="flex:1">${esc(p.titel)}</span>${p.ernst ? '<span class="ernst">Wichtig</span>' : ''}</summary>${esc(p.text)}${quellen(p.quellen)}</details>`).join('')).join('');
    },
    vAnleitung() {
      $('vAnleitung').innerHTML = ANLEITUNG.filter(([t]) => kasse || t !== 'Gruppenkasse').map(([t, s]) => [t, kasse && t === 'Deine Daten' ? [...s, 'Einträge für die Gruppe liegen bei Google Firebase. Alle in der Gruppe sehen sie.'] : s]).map(([t, s], i) => `<details ${i ? '' : 'open'}><summary>${esc(t)}</summary><ol>${s.map(x => `<li>${esc(x)}</li>`).join('')}</ol></details>`).join('')
        + '<details><summary>Quellen und Lizenzen</summary><p class="mut">Zeigebilder: Noto Emoji, © Google Inc., <a href="lizenzen/noto-emoji.txt" target="_blank" rel="noopener">Apache-Lizenz 2.0</a>. Quellen zu Nummern und Regeln stehen direkt beim Eintrag, Kartendaten unter „Einstellungen“.</p></details>';
    },
    vTafel() {
      const x = satz(L, karte, wer()), a = karte.antwort;
      $('vTafel').innerHTML = `${karte.bild ? `<div class="tBild ${karte.nein ? 'nein' : ''}">${bild(karte.bild)}</div>` : ''}<p class="tTh" lang="${L.sprache.code}">${esc(x.th)}</p>
      <div class="satz"><span><b>${esc(karte.de)}</b><span class="lt">${esc(x.laut)}</span></span>${ton(x.th, karte.de)}</div>
      ${a === 'zahl' || a === 'uhr' ? `<p class="mut" lang="${L.sprache.code}">${L.sprache.bitteZahl}</p>${a === 'uhr' ? '<input type="time" id="tUhr" aria-label="Uhrzeit">' : '<input id="tZahl" inputmode="numeric" maxlength="7" autocomplete="off" aria-label="Zahl"><p id="tErg" class="gross" aria-live="polite"></p>'}` : a ? `<p class="mut" lang="${L.sprache.code}">${L.sprache.bitteTippen}</p><div class="antworten">${L.antworten[a].map((r, i) => `<button data-antwort="${i}" aria-pressed="${antwort === i}">${bild(r.bild)}<span lang="${L.sprache.code}">${esc(r.th)}</span><small>${esc(r.de)}</small></button>`).join('')}</div>` : ''}`;
      if ($('tZahl')) { const t = $('tZahl'), neu = () => { tafelZahl = t.value = t.value.replace(/\D/g, ''); $('tErg').textContent = tafelZahl ? geld({ von: +tafelZahl, bis: +tafelZahl }) + euro(+tafelZahl) : ''; }; t.value = tafelZahl; t.oninput = neu; neu(); }
    }
  };
  const TITEL = { vHilfe: 'Hilfe', vBilder: 'Zeigebilder', vSprechen: 'Sprechen', vZahlen: 'Zahlen', vNummern: 'Nummern', vRegeln: 'Regeln', vAnleitung: 'Anleitung', vTafel: 'Zum Zeigen' };
  const auf = k => { karte = k; antwort = null; tafelZahl = ''; geh('vTafel'); };
  for (const v of Object.keys(TITEL)) $(v).onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.geh) geh(d.geh);
    if (d.ton) sprich(d.ton);
    if (d.wer) { merke('sprecher', d.wer); zeichne[v](); }
    if (d.gruppe) { if (v === 'vBilder') thema = +d.gruppe; else kapitel = +d.gruppe; zeichne[v](); }
    if (d.karte) auf(L.bilder[thema].karten[+d.karte]);
    if (d.satz) auf(L.phrasen[kapitel].saetze[+d.satz]);
    if (d.antwort) { antwort = +d.antwort; zeichne.vTafel(); }
    if ('standort' in d) { const p = pos(); if (!p) return toast('Noch kein Standort gefunden'); teile('Ich bin hier: ' + p.lat.toFixed(5) + ', ' + p.lon.toFixed(5), `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(5)},${p.lon.toFixed(5)}`); }
  };
  return { titel: v => TITEL[v], gibt: v => v in TITEL && (v !== 'vTafel' || !!karte), zeichne: v => zeichne[v]?.(), standort: () => zeichne.standort() };
}
