import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lienDeCarte, adresseWeb } from './lien-carte.js';

test('lienDeCarte : le lien collé passe avant le lien calculé', () => {
  const p = { liens_remplaces: { bodacc: 'https://www.bodacc.fr/annonce/123' } };
  assert.equal(lienDeCarte(p, 'bodacc', 'https://www.bodacc.fr/'), 'https://www.bodacc.fr/annonce/123');
  assert.equal(lienDeCarte(p, 'pappers', 'https://www.pappers.fr/'), 'https://www.pappers.fr/');
  assert.equal(lienDeCarte({ liens_remplaces: { pappers: '  ' } }, 'pappers', 'x'), 'x');
  assert.equal(lienDeCarte(null, 'pappers', 'x'), 'x');
});

test('adresseWeb : complète https://, refuse ce qui n\'est pas une adresse', () => {
  assert.equal(adresseWeb('facebook.com/traversin'), 'https://facebook.com/traversin');
  assert.equal(adresseWeb('https://www.pappers.fr/entreprise/123456789'), 'https://www.pappers.fr/entreprise/123456789');
  assert.equal(adresseWeb(''), '');
  assert.equal(adresseWeb('pas une adresse'), null);
  assert.equal(adresseWeb('bonjour'), null);
});
