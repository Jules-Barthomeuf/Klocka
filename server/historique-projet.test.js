import test from 'node:test';
import assert from 'node:assert/strict';
import { changementsSuivis, lignesHistorique } from './historique-projet.js';
import { valeurHistorique, bailRestant } from '../src/lib/bandeau-synthese.js';

test('historique : seuls le prix, le loyer, l’apport et les dates du bail qui changent vraiment', () => {
  const avant = { sim_prix_bien_fai: 650000, loyer_annuel_ht: 42000, echeance_bail: '2030-03-31', titre: 'A', valeurs_forcees: {} };
  const patch = { sim_prix_bien_fai: '650000', loyer_annuel_ht: 45000, echeance_bail: '2031-03-31', titre: 'B', valeurs_forcees: { prix_revient: { valeur: 700000 } } };
  assert.deepEqual(changementsSuivis(avant, patch), [
    { champ: 'loyer_annuel_ht', avant: 42000, apres: 45000 },
    { champ: 'echeance_bail', avant: '2030-03-31', apres: '2031-03-31' },
    { champ: 'valeurs_forcees.prix_revient', avant: null, apres: 700000 },
  ]);
  assert.deepEqual(changementsSuivis(avant, { titre: 'C' }), []);
});

test('historique : la plus récente d’abord, sans ce qui est revenu à sa valeur', () => {
  const l = lignesHistorique([
    { id: 1, champ: 'sim_apport', avant: 100, apres: 100, le: '2026-12-22T10:00:00Z' },
    { id: 2, champ: 'loyer_annuel_ht', avant: 1, apres: 2, le: '2026-12-22T09:00:00Z' },
    { id: 3, champ: 'sim_prix_bien_fai', avant: 1, apres: 3, le: '2026-12-22T08:00:00Z', maj_le: '2026-12-22T11:00:00Z' },
  ]);
  assert.deepEqual(l.map((x) => x.id), [3, 2]);
  assert.equal(valeurHistorique(42000, 'euros'), '42 000 €');
  assert.equal(valeurHistorique('2030-03-31', 'date'), '31/03/2030');
  assert.equal(valeurHistorique(null, 'euros'), 'vide');
});

test('bandeau : le bail restant en années et mois', () => {
  assert.equal(bailRestant(3.25), '3 ans 3 mois');
  assert.equal(bailRestant(1), '1 an');
  assert.equal(bailRestant(0), 'Échu');
  assert.equal(bailRestant(null), '—');
});
