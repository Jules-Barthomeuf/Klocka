import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nombreFrancais, quotePartEnPourcent, quotePartAffichee } from './quote-part.js';
import { valeurRangee } from './projet-edition.js';

test('nombreFrancais : la virgule décimale et les espaces de milliers', () => {
  assert.equal(nombreFrancais('9,7'), 9.7);
  assert.equal(nombreFrancais('68 674 €'), 68674);
  assert.equal(nombreFrancais('1.200,50'), 1200.5);
  assert.equal(nombreFrancais('9.7'), 9.7);
  assert.equal(nombreFrancais(''), null);
  assert.equal(nombreFrancais('abc'), null);
});

test('quotePartEnPourcent : pourcentage tapé tel quel', () => {
  assert.equal(quotePartEnPourcent('9,7'), 9.7);
  assert.equal(quotePartEnPourcent('9,7 %'), 9.7);
  assert.equal(quotePartEnPourcent(9.7), 9.7);
});

test('quotePartEnPourcent : tantièmes ramenés en pourcentage', () => {
  assert.equal(quotePartEnPourcent('97/1000'), 9.7);
  assert.equal(quotePartEnPourcent('97/1000èmes'), 9.7);
  assert.equal(quotePartEnPourcent('970/10 000'), 9.7);
  assert.equal(quotePartEnPourcent('97 tantièmes sur 1000'), 9.7);
  assert.equal(quotePartEnPourcent('Lot 12 : 245/10000 tantièmes généraux'), 2.45);
});

test('quotePartEnPourcent : une date ne passe pas pour une fraction', () => {
  assert.equal(quotePartEnPourcent('AG du 12/03'), null);
  assert.equal(quotePartEnPourcent(''), null);
});

test('quotePartAffichee : le texte tapé tel quel, un ancien nombre en pourcentage', () => {
  assert.equal(quotePartAffichee('97/1000'), '97/1000');
  assert.equal(quotePartAffichee(' 970 tantièmes généraux '), '970 tantièmes généraux');
  assert.equal(quotePartAffichee(9.7), '9,7 %');
  assert.equal(quotePartAffichee(0), '');
  assert.equal(quotePartAffichee(''), '');
  assert.equal(quotePartAffichee(null), '');
});

test('valeurRangee : la quote-part reste du texte libre', () => {
  assert.equal(valeurRangee('quote_part_lot', '97/1000'), '97/1000');
  assert.equal(valeurRangee('quote_part_lot', '9,7'), '9,7');
  assert.equal(valeurRangee('quote_part_lot', ''), '');
});
