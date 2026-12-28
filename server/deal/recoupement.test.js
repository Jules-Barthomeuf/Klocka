import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

// ilc.js lit la mémoire (db.js) : une base de test, jamais la vraie.
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-recoupement-'));
const { recouper, chercherDansLesPieces } = await import('./recoupement.js');

const src = (id, donnees = {}) => ({ document_id: id, document_nom: `${id}.pdf`, page: 2, citation: 'passage', donnees });
const grille = (lignes) => ({ lignes: lignes.map(([id, valeur, donnees]) => ({ id, valeur, statut: 'ia', retenue: `d-${id}`, sources: [{ ...src(`d-${id}`, donnees), valeur }] })) });

test('activité interdite par le règlement : bloquant', () => {
  const grilles = {
    bail: grille([['destination', 'Restauration traditionnelle et vente à emporter', {}]]),
    rcp: grille([['activites_interdites', 'Restauration, discothèque', { liste: ['Restauration', 'Discothèque'] }]]),
  };
  const { points } = recouper({ grilles });
  const p = points.find((x) => x.cle === 'activite');
  assert.equal(p.etat, 'bloquant');
  assert.match(p.phrase, /Restauration/);
});

test('loyer indexé : quittances sous le loyer attendu', () => {
  const grilles = {
    bail: grille([['loyer_signature', '24 000 € / an', { annuel_ht: 24000 }], ['echeance', 'du 01/01/2020 au 31/12/2028', { debut: '01/01/2020' }], ['indexation', 'ILC 1T 2020', { indice: 'ILC' }]]),
    quittances: grille([['loyer_hc_ht', '2 000 €', { montant: 2000, periodicite: 'mensuel' }]]),
  };
  const indices = [{ periode: '2020-Q1', valeur: 100 }, { periode: '2026-Q2', valeur: 120 }];
  const p = recouper({ grilles, indices }).points.find((x) => x.cle === 'loyer_indexe');
  assert.equal(p.etat, 'attention');
  assert.ok(p.valeurs.some((v) => v.id === 'calcul' && /28 800/.test(v.valeur.replace(/\u202f|\u00a0/g, ' '))));
});

test('travaux votés laissés au bailleur, notre part par la quote-part', () => {
  const grilles = {
    pv_ag: grille([['travaux_votes', 'Ravalement voté 2024', { article_606: true }]]),
    bail: grille([['charges_bailleur', "Grosses réparations de l'article 606", {}]]),
    rcp: grille([['quote_part', '10 % (1000/10000)', { pct: 10 }]]),
  };
  const assemblees = [{ document_id: 'pv', annee: 2024, resolutions: [{ cle: 'pv:1', nom: 'Ravalement', issue: 'adoptee', montant: 50000 }] }];
  const p = recouper({ grilles, assemblees }).points.find((x) => x.cle === 'travaux');
  assert.equal(p.etat, 'attention');
  assert.equal(p.montant, 5000);
});

test('un point tranché descend et ne compte plus', () => {
  const croises = [{ cle: 'loyer', valeurs: [{ id: 'fiche', valeur: '1', source: 'Fiche' }, { id: 'bail', valeur: '2', source: 'Bail' }], ecart: true, motif: 'écart' }];
  const avant = recouper({ croises });
  const apres = recouper({ croises, decisions: { loyer: { retenu: 'bail', par: 'a@b.c' } } });
  assert.equal(avant.points[0].cle, 'loyer');
  assert.equal(apres.a_voir, avant.a_voir - 1);
  assert.ok(apres.points.find((x) => x.cle === 'loyer').tranche);
});

test('vérifier « loyer » dans les pièces : fiche, bail et quittances, en tête du recoupement', () => {
  const grilles = {
    bail: { lignes: [{ id: 'loyer_signature', libelle: 'Conditions financières — loyer de signature', sources: [{ ...src('b1'), type: 'bail', valeur: '36 000 € / an' }] }] },
    quittances: { lignes: [{ id: 'loyer_hc_ht', libelle: 'Loyer HC HT', sources: [{ ...src('q1'), type: 'quittances', valeur: '3 100 € / mois' }] }] },
  };
  const lot = { loyer_annuel_ht_hc: { absent: false, valeur: 36000 }, prix_fai: { absent: false, valeur: 400000 } };
  const p = chercherDansLesPieces('loyers', grilles, lot);
  assert.deepEqual(p.valeurs.map((v) => v.source), ['Fiche · Loyer annuel HT HC', 'Bail · loyer de signature', 'Quittances · Loyer HC HT']);
  assert.equal(p.etat, 'a_lire');
  assert.equal(p.valeurs[1].document_id, 'b1');
  const { points, a_voir } = recouper({ grilles, lot, ajouts: ['parking', 'loyer'] });
  assert.deepEqual(points.slice(0, 2).map((x) => x.cle), ['ajout:loyer', 'ajout:parking']);
  assert.equal(points[1].etat, 'incomplet');
  assert.equal(chercherDansLesPieces('  ', grilles, lot), null);
  assert.equal(a_voir, recouper({ grilles, lot }).a_voir);
});
