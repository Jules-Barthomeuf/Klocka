import { test } from 'node:test';
import assert from 'node:assert/strict';
import { listerProjets } from './projets-liste.js';

const projets = [
  { id: 'a', titre: 'MACSF', sim_prix_bien_fai: 295000, rendement_net: 9.7 },
  { id: 'b', titre: 'KFC', sim_prix_bien_fai: 1650000, rendement_net: 6 },
  { id: 'c', titre: 'LCL', sim_prix_bien_fai: 3600000, rendement_net: 5.3 },
  { id: 'd', titre: 'Vieux', archived: true },
];
const clients = { a: 3, b: 2 };

test('compte les groupes du sélecteur', () => {
  assert.deepEqual(listerProjets(projets, {}, clients).groupes, { tous: 3, avec: 2, sans: 1, archives: 1 });
});

test('filtre avec, sans client et archivés', () => {
  assert.deepEqual(listerProjets(projets, { vue: 'avec' }, clients).projets.map((p) => p.id), ['a', 'b']);
  assert.deepEqual(listerProjets(projets, { vue: 'sans' }, clients).projets.map((p) => p.id), ['c']);
  assert.deepEqual(listerProjets(projets, { vue: 'archives' }, clients).projets.map((p) => p.id), ['d']);
});

test('trie par rendement, prix, clients ; récents par défaut', () => {
  assert.deepEqual(listerProjets(projets, {}, clients).projets.map((p) => p.id), ['a', 'b', 'c']);
  assert.deepEqual(listerProjets(projets, { tri: 'prix' }, clients).projets.map((p) => p.id), ['c', 'b', 'a']);
  assert.deepEqual(listerProjets(projets, { tri: 'rendement' }, clients).projets.map((p) => p.id), ['a', 'b', 'c']);
  assert.deepEqual(listerProjets(projets, { tri: 'clients', vue: 'tous' }, { c: 4, a: 1 }).projets.map((p) => p.id), ['c', 'a', 'b']);
});

test('le prix de la carte et du tri : le prix de revient du simulateur, plus haut que le FAI (15 déc. 2026)', async () => {
  const { prixDuProjet } = await import('./projets-liste.js');
  const p = { sim_prix_bien_fai: 295000, sim_prix_bien_negocie: 295000 };
  assert.ok(prixDuProjet(p) > 295000, 'droits et frais en plus');
  assert.equal(prixDuProjet({ prix_acquisition: 100000 }) > 0, true);
  assert.equal(prixDuProjet({}), 0);
});
