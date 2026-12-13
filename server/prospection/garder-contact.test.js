import test from 'node:test';
import assert from 'node:assert/strict';
import { mailGarderContact, memeMessage, concerne } from './garder-contact.js';

test('le mail de départ : le prénom, nos recherches, la signature', () => {
  const m = mailGarderContact({ prenom: 'Claire', ville: 'Nantes' }, { clients: [{}, {}], signature: { analyste: 'Nora', telephone: '06 00 00 00 00' } });
  assert.equal(m.objet, 'Des nouvelles de Klocka');
  assert.match(m.texte, /^Bonjour Claire,/);
  assert.match(m.texte, /2 investisseurs cherchent en ce moment des murs commerciaux loués à Nantes/);
  assert.match(m.texte, /Nora, Klocka\n06 00 00 00 00$/);
  // Sans recherche dans sa ville : nos critères ; sans prénom : « Bonjour, ».
  assert.match(mailGarderContact({ nom: 'Geoffrey DUHAYON' }).texte, /^Bonjour Geoffrey,/);
  const n = mailGarderContact({}, { signature: { analyste: 'Nora' } });
  assert.match(n.texte, /^Bonjour,/);
  assert.match(n.texte, /jusqu'à 3 M€ et dès 5 % de rendement/);
});

test('le même message que le précédent : la salutation passe au prénom du nouvel agent', () => {
  assert.equal(memeMessage('Bonjour Claire,\n\nUn mot.', 'Marc'), 'Bonjour Marc,\n\nUn mot.');
  assert.equal(memeMessage('Un mot.', 'Marc'), 'Bonjour Marc,\n\nUn mot.');
  assert.equal(memeMessage('Bonjour Claire,\nUn mot.', ''), 'Bonjour,\nUn mot.');
});

test('les admins hors Paul', () => {
  assert.equal(concerne({ role: 'admin', email: 'nora@klocka.immo' }), true);
  assert.equal(concerne({ role: 'admin', email: 'paul.dz@klocka.immo' }), false);
  assert.equal(concerne({ role: 'mandataire', email: 'x@y.fr' }), false);
});

test('les quatre modèles proposés se remplissent sans laisser d\'accolade', async () => {
  const { MODELES_PROPOSES, variablesRelance, remplirModele } = await import('./modele-relance.js');
  assert.equal(MODELES_PROPOSES.length, 4);
  const vars = variablesRelance({ prenom: 'Claire', ville: 'Nantes', recherches: ['Murs de boulangerie, budget jusqu\'à 900 k€'], analyste: 'Nora', telephone: '06 00' });
  for (const m of MODELES_PROPOSES) {
    const r = remplirModele(m, vars);
    assert.doesNotMatch(`${r.objet}\n${r.texte}`, /[{}]/, m.cle);
    assert.match(r.texte, /^Bonjour Claire,/);
    assert.match(r.texte, /Nora, Klocka\n06 00$/);
  }
  assert.equal(remplirModele(MODELES_PROPOSES[1], vars).objet, 'Nos investisseurs cherchent à Nantes');
  // Sans prénom : « Bonjour, » ; un mot inconnu entre accolades reste tel quel.
  assert.match(remplirModele({ objet: 'x', texte: 'Bonjour {prénom},\n{autre}' }, variablesRelance({})).texte, /^Bonjour,\n\{autre\}$/);
});
