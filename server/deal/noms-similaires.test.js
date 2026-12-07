import test from 'node:test';
import assert from 'node:assert/strict';
import { dossiersSimilaires, nomsProches } from './noms-similaires.js';

test('un nom proche se reconnaît malgré la casse, les accents, la ponctuation, une faute', () => {
  assert.ok(nomsProches('KFC Lyon', 'kfc - LYON'));
  assert.ok(nomsProches('Boulangerie Marseille', 'Boulangerie · Marseille République'));
  assert.ok(nomsProches('Boulangeri Marseille', 'Boulangerie Marseille'));
  assert.ok(nomsProches('Suez', 'Suez - Bordeaux'));
  assert.ok(nomsProches('12 rue de la Paix, Nice', '12 rue de la Paix'));
});

test('deux biens différents ne se confondent pas', () => {
  assert.ok(!nomsProches('KFC Lyon', 'KFC Lille'));
  assert.ok(!nomsProches('Lyon', 'KFC Lyon'));
  assert.ok(!nomsProches('12 rue de la Paix', '14 rue de la Paix'));
  assert.ok(!nomsProches('', 'KFC Lyon'));
});

test('le nom identique passe devant, les archivés ne comptent pas', () => {
  const r = dossiersSimilaires('KFC Lyon', [{ deal_id: 'a', titre: 'KFC Lyon 2e' }, { deal_id: 'b', titre: 'KFC Lyon' }, { deal_id: 'c', titre: 'KFC Lyon', archived: true }]);
  assert.deepEqual(r.map((x) => x.deal_id), ['b', 'a']);
});
