// Les objectifs de chacun (11 déc. 2026) : le calcul, sans Twenty ni IA.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.NODE_TEST_CONTEXT = '1';
process.env.KLOCKA_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'klocka-objectifs-'));
const O = await import('./objectifs.js');

test('le mix : sans historique, seul ; sinon la part de chaque rôle', () => {
  assert.deepEqual(O.mixDe([]), { seul: 1, leader: 0, coleader: 0, connu: false });
  const m = O.mixDe(['seul', 'leader', 'leader', 'coleader']);
  assert.equal(m.seul, 0.25);
  assert.equal(m.leader, 0.5);
  assert.equal(m.coleader, 0.25);
});

test('les projets nécessaires tiennent compte du palier du 6e projet', () => {
  const seul = O.mixDe([]);
  // 5 projets à 500 € puis le 6e à 700 € : 3 200 € pour 3 000 € visés.
  assert.deepEqual(O.projetsNecessaires({ reste: 3000, rang: 0, mix: seul }), { n: 6, somme: 3200 });
  // Déjà 5 projets : tout se paie 700 €.
  assert.deepEqual(O.projetsNecessaires({ reste: 1400, rang: 5, mix: seul }), { n: 2, somme: 1400 });
  assert.equal(O.projetsNecessaires({ reste: 0, rang: 0, mix: seul }).n, 0);
  // Leader et co-leader à parts égales : 250 € en moyenne avant le palier.
  assert.equal(O.primeAttendue(1, { seul: 0, leader: 0.5, coleader: 0.5 }), 250);
});

test("les taux de l'équipe : les moyennes de Jules, et la part des présentés qui va à l'acte mesurée", () => {
  const t = O.tauxEquipe({ actes12: 11 });
  assert.equal(t.dossier_par_fiche, 40 / 110);
  assert.equal(t.projet_par_dossier, 15 / 40);
  assert.equal(t.acte_par_projet, 11 / 12 / 15);
  assert.equal(t.acte_mesure, true);
  assert.equal(O.tauxEquipe({ actes12: 1 }).acte_par_projet, 1 / 15, 'trop peu d\'actes : un sur quinze');
});

test("l'entonnoir en totaux sur 12 mois : des actes aux fiches, et l'étape qui bloque", () => {
  const taux = { dossier_par_fiche: 0.5, projet_par_dossier: 0.5, acte_par_projet: 0.1 };
  const e = O.entonnoir({ actes: 10, taux, fait: { fiches: 400, dossiers: 100, projets: 50, actes: 5 } });
  assert.deepEqual(e.etapes.map((x) => [x.cle, x.objectif]), [['fiches', 400], ['dossiers', 200], ['projets', 100], ['actes', 10]]);
  assert.equal(e.blocage, 'dossiers', 'assez de fiches, trop peu pré-analysées');
  assert.equal(O.entonnoir({ actes: 10, taux, fait: { fiches: 100, dossiers: 50, projets: 25, actes: 2.5 } }).blocage, 'fiches', 'tout baisse dès les fiches');
  assert.equal(O.entonnoir({ actes: 10, taux, fait: { fiches: 400, dossiers: 200, projets: 100, actes: 10 } }).blocage, null, 'tout est tenu');
  // Avec les moyennes de l'équipe et 11 actes par an : 21 actes demandent 344 projets présentés, 918 dossiers, 2 525 fiches.
  const vrai = O.entonnoir({ actes: 21, taux: O.tauxEquipe({ actes12: 11 }), fait: { fiches: 0, dossiers: 0, projets: 0, actes: 0 } });
  assert.deepEqual(vrai.etapes.map((x) => x.objectif), [2525, 918, 344, 21]);
});

test("les primes d'une personne : acquises à l'acte sur 12 mois, en cours au total, le palier", () => {
  const cartes = [
    { statut: 'FINALISEE', date_acte: '2026-06-01', primes: [{ nom: 'Coralie', role: 'seul', rang: 1, montant: 500 }] },
    { statut: 'FINALISEE', date_acte: '2025-06-01', primes: [{ nom: 'Coralie', role: 'leader', rang: 2, montant: 350 }] },
    { statut: 'COMPROMIS', primes: [{ nom: 'Coralie', role: 'seul', rang: 3, montant: 500 }, { nom: 'Maxime', role: 'coleader', rang: 1, montant: 150 }] },
    { statut: 'LOI_EN_COURS', primes: [{ nom: 'Maxime', role: 'seul', rang: 2, montant: 500 }] },
  ];
  const c = O.primesDe('Coralie', cartes, { aujourdhui: '2026-12-11' });
  assert.equal(c.acquis_12_mois, 500);
  assert.equal(c.acquis_total, 850);
  assert.equal(c.en_cours, 500);
  assert.equal(c.rang, 3);
  assert.equal(c.prochain.seul, 500, 'le 4e projet est encore à 500 €');
  assert.equal(O.primesDe('Maxime', cartes, { aujourdhui: '2026-12-11' }).en_cours, 650, 'le total, sans pondération');
});

test("l'objectif se pose en euros, et se refuse s'il ne se lit pas", () => {
  assert.deepEqual(O.poserObjectif({ email: 'Coralie.G@klocka.immo', montant: '6000' }), { ok: true, montant: 6000 });
  assert.equal(O.objectifDe('coralie.g@klocka.immo').montant, 6000);
  assert.throws(() => O.poserObjectif({ email: 'x@k.fr', montant: 'beaucoup' }), /montant/);
});

test('les présentations de la semaine : chacun, la semaine d\'avant, la cible de l\'équipe', () => {
  const personnes = [{ nom: 'Coralie Guillaud', email: 'c@k' }, { nom: 'Maxime Pama', email: 'm@k' }];
  const projets = [
    { qui: 'c@k', jour: '2026-12-07' }, { qui: 'c@k', jour: '2026-12-11' }, { qui: 'c@k', jour: '2026-12-04' },
    { qui: 'm@k', jour: '2026-12-01' }, { qui: 'm@k', jour: '2026-12-14' }, { qui: 'x@k', jour: '2026-12-08' },
  ];
  const r = O.presentationsParSemaine(projets, personnes, { lundi: '2026-12-07' });
  assert.deepEqual(r.personnes.map((x) => [x.prenom, x.cette_semaine, x.semaine_derniere]), [['Coralie', 2, 1], ['Maxime', 0, 1]]);
  assert.deepEqual(r.equipe, { cette_semaine: 2, semaine_derniere: 2, cible: 4 });
  assert.equal(r.lundi_avant, '2026-11-30');
});
