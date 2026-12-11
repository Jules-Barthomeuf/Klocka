// La comparaison de projets (10 déc. 2026) : les chiffres du simulateur, le gagnant de chaque ligne, « En bref ».

import test from 'node:test';
import assert from 'node:assert/strict';
import { afficher, anneesDeBail, enBref, gagnant, metriquesProjet, PARTIES } from '../src/lib/comparaison-projets.js';

const ligne = (cle) => PARTIES.flatMap((p) => p.lignes).find((l) => l.cle === cle);
const projet = (id, prix, loyer, extra = {}) => ({ id, sim_prix_bien_fai: prix, sim_prix_bien_negocie: prix, sim_loyer_initial_ht: loyer, sim_surface: 100, ...extra });

test('metriquesProjet : les chiffres du simulateur, le loyer face au marché, le bail', () => {
  const m = metriquesProjet(projet('a', 300000, 24000, { marche_baux_moyenne: 300, echeance_bail: '2031-12-10', nom_locataire: 'KFC', activite_locataire: 'Restauration' }), { prixRevient: 330000, rendement: 7.2 }, new Date('2026-12-10'));
  assert.equal(m.prixRevient, 330000);
  assert.equal(m.rendement, 7.2);
  assert.equal(m.loyerM2, 240);
  assert.equal(m.ecartMarche, -20);
  assert.equal(m.bail, 5);
  assert.ok(Number.isFinite(m.cashFlowMois));
  assert.ok(m.apport > 0);
  assert.equal(afficher(m, ligne('ecartMarche')), '20 % sous marché');
  assert.equal(afficher(m, ligne('locataire')), 'KFC · Restauration');
  assert.equal(afficher(m, ligne('bail')), 'encore 5 ans');
});

test("metriquesProjet : l'apport à 15 % du prix de revient pour tous, quel que soit celui du projet", () => {
  const a = metriquesProjet(projet('a', 300000, 24000, { sim_apport: 300 }), { prixRevient: 330000 });
  const b = metriquesProjet(projet('b', 300000, 24000), { prixRevient: 330000 });
  assert.equal(a.apport, b.apport);
  assert.ok(a.apport > 40000);
});

test('metriquesProjet : un projet sans prix ni loyer ne casse rien', () => {
  const m = metriquesProjet({ id: 'x' }, {});
  assert.equal(m.cashFlowMois, null);
  assert.equal(afficher(m, ligne('rendement')), '—');
});

test('gagnant : le sens de la ligne, rien en cas d\'égalité ou de valeur seule', () => {
  const ms = [{ id: 'a', apport: 50, rendement: 7 }, { id: 'b', apport: 40, rendement: 7 }, { id: 'c', apport: null, rendement: null }];
  assert.equal(gagnant(ms, 'apport', 'bas'), 'b');
  assert.equal(gagnant(ms, 'rendement', 'haut'), null);
  assert.equal(gagnant([{ id: 'a', apport: 1 }, { id: 'b', apport: null }], 'apport', 'bas'), null);
  assert.equal(gagnant(ms, 'apport', undefined), null);
});

test('enBref : une phrase par ligne clé gagnée', () => {
  const ms = [
    { id: 'a', rendement: 8.9, cashFlowMois: 494, apport: 60000, bail: 7, ecartMarche: -12, richesse: 650000, horizon: 20 },
    { id: 'b', rendement: 6.1, cashFlowMois: -120, apport: 45000, bail: 2, ecartMarche: 5, richesse: 400000, horizon: 20 },
  ];
  const b = enBref(ms);
  const de = (cle) => b.find((x) => x.cle === cle);
  assert.equal(de('rendement').id, 'a');
  assert.equal(de('apport').id, 'b');
  assert.match(de('richesse').texte, /en 20 ans/);
  assert.match(de('ecartMarche').texte, /12 % sous le marché/);
  // Un loyer au-dessus du marché ne se vante pas.
  assert.equal(enBref([{ id: 'a', ecartMarche: 5 }, { id: 'b', ecartMarche: 10 }]).length, 0);
});

test('anneesDeBail : sans date lisible, rien', () => {
  assert.equal(anneesDeBail({ echeance_bail: 'bientôt' }), null);
  assert.equal(anneesDeBail({ bail_date_echeance: '2020-01-01' }, new Date('2026-12-10')), 0);
});
