/* Eigene Notizen und Erfahrungen: nur Text, nur auf diesem Handy (localStorage unterwegs:notizen). Gesichert werden sie mit den Orten. */
export const ARTEN = { notiz: 'Notiz', erfahrung: 'Erfahrung' };
const text = (s, n) => typeof s === 'string' ? s.slice(0, n) : '';
/* Sicherungen kommen als Datei: nur bekannte Felder in erwarteter Form übernehmen */
export function pruefe(n) {
  if (!n || typeof n.id !== 'string' || !/^[\w-]{1,60}$/.test(n.id)) return null;
  const x = { id: n.id, art: Object.hasOwn(ARTEN, n.art) ? n.art : 'notiz', titel: text(n.titel, 120), text: text(n.text, 20000), am: Number.isFinite(n.am) ? n.am : Date.now(), geaendert: Number.isFinite(n.geaendert) ? n.geaendert : 0 };
  return leer(x) ? null : x;
}
export const leer = n => !(n.titel + n.text).trim();
export const ueberschrift = n => n.titel.trim() || n.text.trim().split('\n')[0].slice(0, 60) || 'Ohne Titel';
/* Neuerer Stand gewinnt, je Kennung bleibt ein Eintrag */
export const zuUebernehmen = (neu, da) => { const m = new Map(da.map(n => [n.id, n])); return [...new Map((Array.isArray(neu) ? neu : []).map(pruefe).filter(Boolean).map(n => [n.id, n])).values()].filter(n => !(m.get(n.id)?.geaendert >= n.geaendert)); };
export const dazu = (neu, da) => [...new Map([...da, ...neu].map(n => [n.id, n])).values()];

export function notizen({ $, esc, lies, merke, geh, teile, sicher, glatt, sichern, neueId }) {
  let offen = null, art = '', q = '';
  const alle = () => { const l = lies('notizen', []); return Array.isArray(l) ? l : []; };
  const datum = t => new Date(t).toLocaleDateString('de-DE', { dateStyle: 'medium' });
  const halte = () => { offen.geaendert = Date.now(); merke('notizen', dazu([offen], alle())); };
  function liste() {
    const s = glatt(q), l = alle().filter(n => (!art || n.art === art) && (!s || glatt(n.titel + n.text).includes(s))).sort((a, b) => b.am - a.am);
    $('nListe').innerHTML = l.map(n => { const u = ueberschrift(n), rest = (n.titel.trim() ? n.text : n.text.trim().slice(u.length)).trim(); return `<button class="liste" data-notiz="${n.id}"><span><b>${esc(u)}</b>${rest ? `<span class="mut">${esc(rest.slice(0, 90))}${rest.length > 90 ? ' …' : ''}</span>` : ''}<span class="mut" style="display:block">${ARTEN[n.art]}, ${datum(n.am)}</span></span></button>`; }).join('') || (alle().length ? '<p class="mut">Kein Treffer.</p>' : '');
  }
  const zeichne = {
    vNotizen() {
      if (alle().some(leer)) merke('notizen', alle().filter(n => !leer(n))); // angefangen und wieder geleert
      const l = alle(), stand = lies('sicherung', 0), neu = l.filter(n => n.geaendert > stand).length;
      if (!l.length) { art = q = ''; }
      $('vNotizen').innerHTML = `<div class="zeile"><button data-neu="notiz" class="haupt">+ Notiz</button><button data-neu="erfahrung" class="haupt">+ Erfahrung</button></div>
      ${l.length ? `<div class="zeile"><input id="nSuche" type="search" placeholder="Suchen" aria-label="Notizen durchsuchen" value="${esc(q)}"></div><div class="chips">${[['', 'Alle'], ['notiz', 'Notizen'], ['erfahrung', 'Erfahrungen']].map(([k, t]) => `<button data-art="${k}" aria-pressed="${art === k}">${t}</button>`).join('')}</div>` : '<div class="karte"><b>Noch nichts notiert</b><p class="mut">Notizen: Zimmernummer, Packliste, was noch zu tun ist. Erfahrungen: was gut war, was du anders machen würdest. Restaurants und andere Orte merkst du dir besser unter „Orte“, dort mit Fotos und Lage.</p></div>'}
      <div id="nListe"></div>
      ${l.length ? `<h2>Sichern</h2><p class="${neu ? 'warn' : 'mut'}">${neu ? `${neu} ${neu === 1 ? 'Eintrag ist' : 'Einträge sind'} noch nicht gesichert. Löschst du die Browserdaten, ist das weg.` : 'Alles gesichert.'}</p><div class="zeile"><button data-sichern>Alles sichern</button></div><p class="mut">Sichert Notizen, eigene Orte und die Kasse in einer Datei. Sie ist nur für dich. Zurückholen unter „Orte“, „Einlesen“.</p>` : ''}`;
      if ($('nSuche')) $('nSuche').oninput = e => { q = e.target.value; liste(); };
      liste();
    },
    vNotiz() {
      const n = offen; if (!n) return;
      // Alles zum Antippen steht oben und bleibt beim Scrollen stehen, die Tastatur verdeckt den unteren Teil
      $('vNotiz').innerHTML = `<div id="nKopf" class="zeile"><button data-fertig class="haupt">Sichern</button><button data-teilen>Teilen</button><button data-weg>Löschen</button></div>
      <input id="nTitel" aria-label="Titel" placeholder="Titel" value="${esc(n.titel)}" maxlength="120" enterkeyhint="next" style="font-weight:600;margin-bottom:8px">
      <textarea id="nText" aria-label="Text" placeholder="Text" rows="6" maxlength="20000">${esc(n.text)}</textarea>
      <div class="chips">${Object.entries(ARTEN).map(([k, t]) => `<button data-art="${k}" aria-pressed="${n.art === k}">${t}</button>`).join('')}</div>
      <p class="mut">Vom ${datum(n.am)}. Jede Eingabe wird sofort gespeichert, nur auf diesem Handy.</p>`;
      $('nTitel').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('nText').focus(); } };
      $('nTitel').oninput = e => { n.titel = e.target.value; halte(); };
      $('nText').oninput = e => { n.text = e.target.value; halte(); };
    }
  };
  $('vNotizen').onclick = e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.neu) { offen = { id: neueId(), art: d.neu, titel: '', text: '', am: Date.now(), geaendert: 0 }; geh('vNotiz'); $('nTitel').focus(); navigator.storage?.persist?.().catch(() => {}); }
    if (d.notiz) { offen = alle().find(n => n.id === d.notiz); if (offen) geh('vNotiz'); }
    if ('art' in d) { art = d.art; for (const c of b.parentElement.children) c.setAttribute('aria-pressed', c === b); liste(); }
    if ('sichern' in d) sichern(b);
  };
  $('vNotiz').onclick = e => {
    const b = e.target.closest('button'); if (!b || !offen) return; const d = b.dataset;
    if (d.art) { offen.art = d.art; for (const c of b.parentElement.children) c.setAttribute('aria-pressed', c === b); if (!leer(offen)) halte(); }
    if ('teilen' in d && !leer(offen)) teile([offen.titel.trim(), offen.text.trim()].filter(Boolean).join('\n\n'));
    if ('weg' in d && (leer(offen) || sicher(b, 'Wirklich löschen?'))) { merke('notizen', alle().filter(n => n.id !== offen.id)); offen = null; history.back(); }
    if ('fertig' in d) history.back();
  };
  const TITEL = { vNotizen: 'Notizen', vNotiz: 'Eintrag' };
  return { alle, titel: v => TITEL[v], gibt: v => v !== 'vNotiz' || !!offen, zeichne: v => zeichne[v]?.(), uebernimm: neu => merke('notizen', dazu(neu, alle())) };
}
