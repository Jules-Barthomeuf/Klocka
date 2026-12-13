import test from 'node:test';
import assert from 'node:assert/strict';
import { alertesDe, causeDe, echeancesDe, echeancesDesLettres, infoDeal, tableauDeBord, valeursDuSuivi } from './suivi-deals.js';

const carte = (x) => ({ objet: 'transactions2026', id: x.id || 'a', nom: x.nom || 'A', clients: 'Dupont', bien: '12 rue de la Paix, Nice', honoraires: 0, ...x });

test("la cause d'un arrêt : choisie, sinon dite par le statut ; « Avortée » sans choix reste à renseigner", () => {
  assert.equal(causeDe(carte({ statut: 'AVORTEE' }), null), null);
  assert.equal(causeDe(carte({ statut: 'AVORTEE' }), { raison_arret: 'vendeur_lent' }), 'vendeur_lent');
  assert.equal(causeDe(carte({ statut: 'OFFRE_REFUSEE' }), null), 'offre_refusee');
  assert.equal(causeDe(carte({ statut: 'FINANCEMENT_OUT' }), {}), 'financement');
  assert.equal(causeDe(carte({ statut: 'COMPROMIS' }), { raison_arret: 'autre' }), null);
});

test('les échéances : la LOI à la même adresse, sinon la règle de la maison, une date retouchée remplace la sienne', () => {
  const lettres = echeancesDesLettres([{ champs: { adresse_bien: '12 rue de la Paix, 06000 Nice', date: '2026-12-01' } }]);
  const e = echeancesDe(carte({ statut: 'LOI_EN_COURS' }), null, lettres);
  assert.equal(e.source, 'loi');
  assert.equal(e.validite, '2026-12-08');
  const est = echeancesDe(carte({ statut: 'LOI_EN_COURS', bien: '3 avenue Foch, Lyon', cree_le: '2026-12-01' }), null, lettres);
  assert.equal(est.source, 'estimees');
  const s = echeancesDe(carte({ statut: 'LOI_EN_COURS' }), { echeances: { validite: '2026-12-20' } }, lettres);
  assert.equal(s.validite, '2026-12-20');
  assert.equal(s.documents, e.documents);
  assert.deepEqual(s.saisies, ['validite']);
});

test("les alertes d'une LOI : vendeur muet, exclusivité finie, PV d'AG en retard, financement pas vérifié", () => {
  const echeances = { validite: '2026-12-08', documents: '2026-12-10', exclusivite: '2026-12-24' };
  const c = carte({ statut: 'LOI_EN_COURS', depuis: '2026-12-01' });
  const l = alertesDe(c, { echeances }, '2026-12-12').map((a) => [a.cle, a.niveau]);
  assert.deepEqual(l, [['validite', 'alerte'], ['pieces', 'alerte'], ['financement', 'attention']]);
  // Financement vérifié, pièces reçues, avant la validité : la réponse est attendue, rien d'autre.
  const ok = alertesDe(c, { echeances, financement: 'verifie', pieces_copro: true }, '2026-12-07');
  assert.deepEqual(ok.map((a) => a.cle), ['validite']);
  assert.equal(ok[0].niveau, 'attention');
  // L'exclusivité passée, avec une offre acceptée.
  const tard = alertesDe(carte({ statut: 'OFFRE_ACCEPTEE', depuis: '2026-12-20' }), { echeances, financement: 'verifie', pieces_copro: true }, '2026-12-28');
  assert.deepEqual(tard.map((a) => a.cle), ['exclusivite']);
});

test("le compromis a droit à trois mois ; un deal arrêté ou finalisé n'alerte pas", () => {
  assert.deepEqual(alertesDe(carte({ statut: 'COMPROMIS', depuis: '2026-10-01' }), { pieces_copro: true }, '2026-12-12'), []);
  assert.equal(alertesDe(carte({ statut: 'COMPROMIS', depuis: '2026-07-01' }), { pieces_copro: true }, '2026-12-12')[0].niveau, 'alerte');
  assert.deepEqual(alertesDe(carte({ statut: 'FINALISEE', depuis: '2026-01-01' }), {}, '2026-12-12'), []);
  assert.deepEqual(alertesDe(carte({ statut: 'AVORTEE', depuis: '2026-01-01' }), {}, '2026-12-12'), []);
});

test('le tableau de bord : chiffres, à traiter, pertes par cause, clients à replacer, entonnoir', () => {
  const auj = '2026-12-12';
  const l = [
    carte({ id: 'a', clients: 'Martin', statut: 'LOI_EN_COURS', honoraires: 20000, depuis: '2026-12-01', cree_le: '2026-12-01' }),
    carte({ id: 'b', clients: 'Durand', statut: 'FINALISEE', honoraires: 10000, depuis: '2026-11-01', date_acte: '2026-11-01', cree_le: '2026-06-01' }),
    carte({ id: 'c', clients: 'Mina', statut: 'AVORTEE', honoraires: 15000, depuis: '2026-11-20', cree_le: '2026-09-01' }),
    carte({ id: 'd', clients: 'Martin', statut: 'OFFRE_REFUSEE', honoraires: 5000, depuis: '2026-11-25', cree_le: '2026-10-01' }),
  ];
  const suivis = { 'transactions2026:c': { raison_arret: 'vendeur_lent' } };
  for (const c of l) c.deal = infoDeal(c, suivis[`${c.objet}:${c.id}`], [], auj);
  const t = tableauDeBord({ cartes: l, fait: { projets: 15 }, aujourdhui: auj });
  assert.equal(t.chiffres.encaisse.honoraires, 10000);
  assert.equal(t.chiffres.en_cours.honoraires, 20000);
  assert.equal(t.chiffres.reussite.taux, 1 / 3);
  assert.equal(t.chiffres.en_cours.probable, Math.round(20000 / 3));
  assert.equal(t.chiffres.perdu.honoraires, 20000);
  assert.deepEqual(t.a_traiter.map((x) => x.cle), ['transactions2026:a']);
  assert.deepEqual(t.pertes.map((p) => [p.cause, p.nombre]), [['vendeur_lent', 1], ['offre_refusee', 1]]);
  // Martin a encore un deal en cours : il n'est pas à replacer ; Mina l'est.
  assert.deepEqual(t.a_replacer.map((x) => x.clients), ['Mina']);
  assert.deepEqual(t.entonnoir.etapes.map((e) => [e.cle, e.nombre]), [['projets', 15], ['lois', 4], ['actes', 1]]);
  assert.equal(t.entonnoir.etapes[1].taux, 4 / 15);
  // Plus de LOI que de projets présentés : le taux ne s'affiche pas.
  assert.equal(tableauDeBord({ cartes: l, fait: { projets: 2 }, aujourdhui: auj }).entonnoir.etapes[1].taux, null);
});

test("ce que l'écran peut écrire : une cause connue, des dates propres, « replacé » daté", () => {
  assert.throws(() => valeursDuSuivi({ raison_arret: 'inconnue' }), /Cause inconnue/);
  assert.deepEqual(valeursDuSuivi({ raison_arret: '' }), { raison_arret: null });
  assert.deepEqual(valeursDuSuivi({ echeances: { validite: '08/12/2026', documents: 'n' } }).echeances, { validite: '2026-12-08', documents: null, exclusivite: null });
  assert.equal(valeursDuSuivi({ financement: 'verifie' }).financement, 'verifie');
  assert.equal(valeursDuSuivi({ financement: 'non' }).financement, null);
  assert.match(valeursDuSuivi({ replace: true }).replace_le, /^\d{4}-\d{2}-\d{2}$/);
});
