import test from 'node:test';
import assert from 'node:assert/strict';
import { pruefe, zuUebernehmen, dazu, ueberschrift } from '../notizen.js';
import { sicherung, liesDatei } from '../marken.js';
const n = (id, geaendert, text = 'x') => ({ id, art: 'erfahrung', titel: '', text, am: 1, geaendert });

test('Notizen: Datei wird geprüft, neuerer Stand gewinnt', () => {
  assert.equal(pruefe({ id: '"><b>', text: 'x' }), null); assert.equal(pruefe(n('a', 1, ' ')), null); assert.equal(pruefe(null), null);
  assert.equal(pruefe({ ...n('a', 1), art: 'constructor' }).art, 'notiz');
  assert.deepEqual(zuUebernehmen([n('a', 5), n('b', 1), n('c', 1)], [n('a', 3), n('b', 2)]).map(x => x.id), ['a', 'c']);
  assert.deepEqual(zuUebernehmen(undefined, []), []);
  assert.equal(dazu([n('a', 5, 'neu')], [n('a', 3, 'alt')])[0].text, 'neu');
  assert.equal(ueberschrift(n('a', 1, 'Erste Zeile\nZweite')), 'Erste Zeile');
});
test('Notizen: Sicherung und Rückweg, verschickte Orte ohne Notizen', async () => {
  const datei = async b => new File([b], 's.json');
  const r = await liesDatei(await datei(await sicherung([], [n('a', 5)])));
  assert.equal(r.eigene, true); assert.deepEqual(zuUebernehmen(r.notizen, []), [n('a', 5)]);
  assert.ok(!(await (await sicherung([])).text()).includes('notizen'));
});
