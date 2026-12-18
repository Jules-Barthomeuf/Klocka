import test from 'node:test';
import assert from 'node:assert/strict';
import { devenirDesFiches, promessesDeLAgent } from './fiches-envoyees.js';

test('devenir : un dossier à deux fiches compte une fois, les projets par dossier', () => {
  const lignes = [{ deal_id: 'a' }, { deal_id: 'a' }, { deal_id: 'b' }, { deal_id: null }];
  assert.deepEqual(devenirDesFiches(lignes, new Set(['b', 'z'])), { fiches: 4, dossiers: 2, projets: 1 });
});

test('promesses : tenue quand une fiche arrive après, avant la promesse suivante', () => {
  const appels = [
    { le: '2026-12-01T10:00:00Z', resume: "Je vous envoie la fiche du local demain." },
    { le: '2026-12-10T10:00:00Z', resume: "Il va regarder ce qu'il a." },
    { le: '2026-12-12T10:00:00Z', resume: 'Pas de bien en ce moment.' },
  ];
  const r = promessesDeLAgent(appels, ['2026-12-03']);
  assert.equal(r.total, 2);
  assert.equal(r.tenues, 1);
  assert.equal(r.derniere.le, '2026-12-10');
  assert.equal(r.derniere.tenue, false);
  assert.equal(promessesDeLAgent([{ le: '2026-12-01', resume: 'Rien.' }], []), null);
});
