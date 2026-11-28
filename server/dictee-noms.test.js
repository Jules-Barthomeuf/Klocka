// La dictée et les noms propres (28 nov. 2026, Jules : « Lorient est devenu L'Orient, Christophe Lepas est devenu
// Microsoft Lepas ») : les mots collés, la casse du CRM, les noms proches donnés à la relecture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { corrigerDictee, nomsProches } from './dictee-lexique.js';

const lexique = ['Lorient', 'Christophe Lepas', 'Saint-Malo', 'Mâcon'];

test('dictée : « L\'Orient » rejoint Lorient, « Saint Malo » rejoint Saint-Malo', () => {
  assert.equal(corrigerDictee("Pour L'Orient, le dossier avance.", lexique), 'Pour Lorient, le dossier avance.');
  assert.equal(corrigerDictee("Le local à l'orient de la ville.", lexique), 'Le local à Lorient de la ville.');
  assert.equal(corrigerDictee('On va à Saint Malo demain.', lexique), 'On va à Saint-Malo demain.');
  assert.equal(corrigerDictee('Un maçon passe lundi.', lexique), 'Un maçon passe lundi.', 'un nom commun reste');
});

test('dictée : les noms proches de ce qui a été dit, pour la relecture', () => {
  const n = nomsProches("Microsoft Lepas veut savoir pour L'Orient.", lexique);
  assert.ok(n.includes('Christophe Lepas'));
  assert.ok(n.includes('Lorient'));
  assert.ok(!n.includes('Saint-Malo'));
});
