// Verbindung zu Firebase über die REST-Schnittstelle: anonyme Anmeldung und Firestore. Ohne SDK, damit die App ohne Build auskommt.
const AUTH = 'https://identitytoolkit.googleapis.com/v1', TOKEN = 'https://securetoken.googleapis.com/v1', DATEN = 'https://firestore.googleapis.com/v1';
export class Netzfehler extends Error { constructor(status, text) { super(text); this.status = status; } }

const rein = v => v === null || v === undefined ? { nullValue: null } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : Array.isArray(v) ? { arrayValue: { values: v.map(rein) } } : typeof v === 'object' ? { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rein(x)])) } } : Number.isSafeInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
const raus = v => 'integerValue' in v ? +v.integerValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(raus) : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, raus(x)])) : 'timestampValue' in v ? v.timestampValue : 'nullValue' in v ? null : Object.values(v)[0];
const dok = d => ({ id: d.name.split('/').pop(), ...Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, raus(v)])) });

export function wolke(k, { lies, merke, hole = (...a) => fetch(...a) }) {
  const auth = k.auth || AUTH, token = k.token || TOKEN, wurzel = `projects/${k.projectId}/databases/(default)/documents`, daten = `${k.daten || DATEN}/${wurzel}`;
  async function ruf(url, o = {}) {
    // Ohne Zeitgrenze hängt der Abgleich in schlechtem Netz minutenlang
    let r; try { r = await hole(url, { ...o, signal: AbortSignal.timeout(20000) }); } catch { throw new Netzfehler(0, 'Keine Verbindung'); }
    const t = await r.text(); let j; try { j = t ? JSON.parse(t) : {}; } catch { throw new Netzfehler(r.status, 'Antwort nicht lesbar'); }
    if (!r.ok) { const e = (Array.isArray(j) ? j[0] : j)?.error; throw new Netzfehler(r.status, e?.message || 'Fehler ' + r.status); }
    return j;
  }
  let marke = null, laeuft = null;
  async function neu() {
    const alt = lies('konto', null); let j;
    if (alt?.refresh) try {
      j = await ruf(`${token}/token?key=${k.apiKey}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(alt.refresh) });
      j = { uid: j.user_id, id: j.id_token, refresh: j.refresh_token, bis: +j.expires_in };
    } catch (e) { if (!/TOKEN_EXPIRED|USER_NOT_FOUND|USER_DISABLED|INVALID_REFRESH_TOKEN/.test(e.message)) throw e; j = null; } // nur dann ein neues Konto
    if (!j) { const n = await ruf(`${auth}/accounts:signUp?key=${k.apiKey}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"returnSecureToken":true}' }); j = { uid: n.localId, id: n.idToken, refresh: n.refreshToken, bis: +n.expiresIn }; }
    merke('konto', { uid: j.uid, refresh: j.refresh });
    return marke = { uid: j.uid, id: j.id, bis: Date.now() + (j.bis - 120) * 1000 };
  }
  const konto = () => marke && marke.bis > Date.now() ? Promise.resolve(marke) : laeuft ||= neu().finally(() => { laeuft = null; });
  async function mit(pfad, body) {
    const a = await konto();
    return ruf(daten + pfad, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + a.id, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  }
  return {
    uid: async () => (await konto()).uid,
    hol: async pfad => { try { return dok(await mit('/' + pfad)); } catch (e) { if (e.status === 404) return null; throw e; } },
    /* l: [{ pfad, felder, zeit }] oder [{ pfad, weg: true }]. zeit: Feld, das der Server mit seiner Uhr füllt. Alles oder nichts. */
    schreib: l => mit(':commit', { writes: l.map(x => x.weg ? { delete: `${wurzel}/${x.pfad}` } : { update: { name: `${wurzel}/${x.pfad}`, fields: Object.fromEntries(Object.entries(x.felder).map(([f, v]) => [f, f === 'kurs' || f === 'lat' || f === 'lon' ? v == null ? rein(v) : { doubleValue: v } : rein(v)])) }, updateTransforms: [{ fieldPath: x.zeit, setToServerValue: 'REQUEST_TIME' }] }) }),
    /* Ohne seit: alles. Mit seit: nur Neueres, das spart Lesevorgänge. */
    liste: async (pfad, sammlung, seit) => (await mit(`/${pfad}:runQuery`, { structuredQuery: { from: [{ collectionId: sammlung }], ...(seit ? { where: { fieldFilter: { field: { fieldPath: 'geaendert' }, op: 'GREATER_THAN', value: { timestampValue: seit } } } } : {}) } })).filter(x => x.document).map(x => dok(x.document)),
  };
}
