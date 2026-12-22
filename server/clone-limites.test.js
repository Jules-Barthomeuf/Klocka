import test from 'node:test';
import assert from 'node:assert/strict';
import { GESTES, gestesAvecChoix } from './clone-limites.js';

test('limites de Klock : le choix de Jules, sinon le défaut ; les verrouillés restent non', () => {
  const g = gestesAvecChoix({ textes: false, nouvelle_page: true, payant: true, inconnu: true });
  const de = (id) => g.find((x) => x.id === id);
  assert.equal(de('textes').permis, false);
  assert.equal(de('nouvelle_page').permis, true);
  assert.equal(de('payant').permis, false);
  assert.equal(de('bug_affichage').permis, true);
  assert.equal(g.length, GESTES.length);
  assert.equal(new Set(GESTES.map((x) => x.id)).size, GESTES.length);
});
