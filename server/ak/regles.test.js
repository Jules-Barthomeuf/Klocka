// Les règles de conduite (30 nov. 2026) : le fichier se lit, chaque règle a sa raison, seules les validées entrent.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regles, reglesPourConsigne } from './regles.js';

test('chaque règle du recueil a un titre, un texte, sa raison et un état connu', () => {
  const liste = regles();
  assert.ok(liste.length >= 5);
  for (const r of liste) {
    assert.ok(r.id && r.titre && r.texte && r.pourquoi && r.depuis, r.id);
    assert.ok(['a_valider', 'validee', 'rejetee'].includes(r.etat), r.id);
  }
  assert.equal(new Set(liste.map((r) => r.id)).size, liste.length, 'ids uniques');
});

test('seules les règles validées entrent dans une consigne', () => {
  assert.equal(reglesPourConsigne([{ titre: 'A.', texte: 'a', etat: 'a_valider' }]), '');
  const bloc = reglesPourConsigne([{ titre: 'A.', texte: 'texte a', etat: 'validee' }, { titre: 'B.', texte: 'texte b', etat: 'rejetee' }, { titre: 'C.', texte: 'texte c', etat: 'validee' }]);
  assert.match(bloc, /RÈGLES DE CONDUITE/);
  assert.match(bloc, /1\. A\. texte a\n2\. C\. texte c/);
  assert.doesNotMatch(bloc, /texte b/);
});
