import test from 'node:test';
import assert from 'node:assert/strict';
import { montant, euros, pourcent, milliers, ilYa } from '../src/lib/chiffres.js';
import { groupeDe, trier, compterGroupes, rendementDe, responsablesDe } from '../src/lib/liste-dossiers.js';

const E = '\u00a0';

test('montant : euros complets sous le million, millions au-dessus, jamais de k€', () => {
  assert.deepEqual(montant(410000), { nombre: `410${E}000`, unite: '€' });
  assert.deepEqual(montant(999999), { nombre: `999${E}999`, unite: '€' });
  assert.deepEqual(montant(1450000), { nombre: '1,45', unite: 'M €' });
  assert.deepEqual(montant(2000000), { nombre: '2', unite: 'M €' });
  assert.equal(montant(0), null);
  assert.equal(montant(null), null);
  assert.equal(milliers(26000), `26${E}000`);
});

test('pourcent : une décimale au plus, sans zéro inutile', () => {
  assert.deepEqual(pourcent(6.341), { nombre: '6,3', unite: '%' });
  assert.deepEqual(pourcent(6), { nombre: '6', unite: '%' });
  assert.equal(pourcent(undefined), null);
  assert.equal(pourcent(null), null);
});

test('ilYa : minutes, heures, hier, jours', () => {
  const now = Date.parse('2026-12-04T15:00:00');
  assert.equal(ilYa('2026-12-04T14:50:00', now), 'il y a 10 min');
  assert.equal(ilYa('2026-12-04T13:00:00', now), 'il y a 2 h');
  assert.equal(ilYa('2026-12-03T10:00:00', now), 'hier');
  assert.equal(ilYa('2026-12-01T10:00:00', now), 'il y a 3 j');
  assert.equal(ilYa(null, now), '');
});

const d = (o) => ({ deal_id: o.id, titre: o.id, statut: 'analyse', etape_max: 2, lots: [{ prix_fai: o.prix, loyer_annuel: o.loyer }], ...o });

test('groupes : pré-analyse, analyse (vidéo comprise), proposé dès le projet', () => {
  assert.equal(groupeDe(d({ id: 'a' })), 'preanalyse');
  assert.equal(groupeDe(d({ id: 'b', nb_pieces: 2 })), 'analyse');
  assert.equal(groupeDe(d({ id: 'c', projet_id: 'p1' })), 'propose');
  assert.equal(groupeDe(d({ id: 'e', nb_offres: 1 })), 'propose');
  assert.deepEqual(compterGroupes([d({ id: 'a' }), d({ id: 'b', nb_pieces: 1 }), d({ id: 'c', projet_id: 'x' })]), { tous: 3, preanalyse: 1, analyse: 1, propose: 1 });
});

test('tri : rendement et prix décroissants, les dossiers sans valeur à la fin ; activité garde l\'ordre reçu', () => {
  const l = [d({ id: 'x', prix: 400000, loyer: 20000 }), d({ id: 'y' }), d({ id: 'z', prix: 300000, loyer: 21000 })];
  assert.deepEqual(trier(l, 'rendement').map((x) => x.deal_id), ['z', 'x', 'y']);
  assert.deepEqual(trier(l, 'prix').map((x) => x.deal_id), ['x', 'z', 'y']);
  assert.deepEqual(trier(l, 'activite').map((x) => x.deal_id), ['x', 'y', 'z']);
  assert.equal(rendementDe(l[0]), 5);
});

test('euros complets pour les cartes, tris par étape et par responsable (stables)', () => {
  assert.deepEqual(euros(1450000), { nombre: `1${E}450${E}000`, unite: '€' });
  const l = [d({ id: 'p', projet_id: 'x', responsables: ['Maxime'] }), d({ id: 'a', nb_pieces: 1, responsable: 'coralie.x@klocka.immo' }), d({ id: 'r' }), d({ id: 'a2', nb_pieces: 1, responsables: ['Jules'] })];
  assert.deepEqual(trier(l, 'etape').map((x) => x.deal_id), ['r', 'a', 'a2', 'p']);
  assert.deepEqual(trier(l, 'responsable').map((x) => x.deal_id), ['a', 'a2', 'p', 'r']);
  assert.deepEqual(responsablesDe(l[1]), ['Coralie']);
});
