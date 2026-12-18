// Les cartes de l'onglet Détails (17 déc. 2026) : le rangement gardé propre, le nom d'une carte neuve.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nomDeCarte, rangementPropre, creerCarte } from './fiche-cartes.js';

test('rangementPropre : titres nets, noms sûrs et sans doublon, rien d\'illisible', () => {
  assert.deepEqual(rangementPropre([[' Où on en est ', ['statut', 'statut', 'x y', 'remarques']], ['Le suivi', []]]), [['Où on en est', ['statut', 'remarques']], ['Le suivi', []]]);
  assert.equal(rangementPropre([]), null);
  assert.equal(rangementPropre([['', ['a']]]), null);
  assert.equal(rangementPropre('nimporte'), null);
});

test('nomDeCarte : carte + mots sans accents, libre parmi les champs pris', () => {
  assert.equal(nomDeCarte('Ses motivations'), 'carteSesMotivations');
  assert.equal(nomDeCarte('Où il veut aller', ['carteOuIlVeutAller']), 'carteOuIlVeutAller2');
  assert.equal(nomDeCarte('!!!'), 'carteLibre');
});

test('creerCarte : crée un champ texte dans le vrai tableau', async () => {
  const crees = [];
  const twenty = { objetsTwenty: async () => [{ id: 'o1', nameSingular: 'agentImmobilier', fields: [{ name: 'carteNotes' }] }], creerChamp: async (c) => { crees.push(c); return c; } };
  const r = await creerCarte('agentImmobilier', 'Notes', { twenty });
  assert.equal(r.ok, true);
  assert.equal(r.nom, 'carteNotes2');
  assert.equal(crees[0].type, 'TEXT');
  assert.equal(crees[0].objectMetadataId, 'o1');
  assert.equal((await creerCarte('agentImmobilier', '  ', { twenty })).ok, false);
});

test('libellés des cartes : gardés propres, un libellé vide rend celui d’origine', async () => {
  const { libellesPropres } = await import('./fiche-cartes.js');
  assert.deepEqual(libellesPropres({ budget: '  Budget max ', fondPropre: '', 'mauvais nom': 'x' }), { budget: 'Budget max' });
  assert.equal(libellesPropres(['x']), null);
});
