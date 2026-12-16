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

test('le plan d\'un objectif : projet par projet, combien en transaction, ce qu\'il faut en amont', async () => {
  const C = await import('./objectif-calcul.js');
  const taux = { au_bout: 12 / 42, transaction_par_projet: 60 / 234, projet_par_dossier: 15 / 40, dossier_par_fiche: 40 / 110 };
  // Le cas de Jules le 13 déc. 2026 : rang 2, deux projets en transaction (co-leader à 150 €, seul à 500 €), tout seul.
  const enCours = [{ nom: 'BELLIARDO', role: 'coleader', rang: 1, prime: 150 }, { nom: 'LEPAS', role: 'seul', rang: 2, prime: 500 }];
  const plan = C.planObjectif({ montant: 8000, rang: 2, enCours, parts: { seul: 100, leader: 0, coleader: 0 }, taux, semaines: 26 });
  // 150 + 500, puis 3e, 4e et 5e à 500 € (2 150 €), puis 700 € dès le 6e : 9 de plus (8 450 €). 14 projets au bout.
  assert.deepEqual(plan.lignes.map((l) => l.prime), [150, 500, 500, 500, 500, 700, 700, 700, 700, 700, 700, 700, 700, 700]);
  assert.equal(plan.cumul, 8450);
  assert.equal(plan.au_bout, 14);
  // 29 % vont au bout : 49 en transaction, dont 2 déjà : 47 à mettre en transaction.
  assert.equal(plan.en_transaction, Math.ceil(14 / (12 / 42)));
  assert.equal(plan.a_ouvrir, plan.en_transaction - 2);
  assert.equal(plan.presentes, Math.ceil(plan.a_ouvrir / (60 / 234)));
  assert.equal(plan.semaine.transactions, C.rythme(plan.a_ouvrir / 26));
  // Ce qui est déjà touché se retire ; atteint, plus rien à faire.
  assert.equal(C.planObjectif({ montant: 8000, acquis: 8000, rang: 2, parts: { seul: 100, leader: 0, coleader: 0 }, taux }).au_bout, 0);
  assert.equal(C.rythme(22 / 52), 0.5);
  assert.equal(C.rythme(12.2), 13);
  assert.equal(C.semainesJusqua('2026-12-13', '2027-06-13'), 26);
});

test('les parts seul / leader / co-leader : tirées de l\'historique, et le rôle de chaque projet suivant', async () => {
  const C = await import('./objectif-calcul.js');
  assert.deepEqual(C.partsDeLHistorique({}), { seul: 100, leader: 0, coleader: 0 });
  assert.deepEqual(C.partsDeLHistorique({ seul: 1, coleader: 1 }), { seul: 50, leader: 0, coleader: 50 });
  assert.deepEqual(C.partsDeLHistorique({ seul: 1, leader: 1, coleader: 1 }), { seul: 40, leader: 30, coleader: 30 });
  assert.deepEqual(C.rolesSuivants(4, { seul: 50, leader: 0, coleader: 50 }), ['seul', 'coleader', 'seul', 'coleader']);
  assert.equal(C.partsValides({ seul: 60, leader: 30, coleader: 0 }), null);
  assert.deepEqual(C.partsValides({ seul: '70', leader: 30, coleader: 0 }), { seul: 70, leader: 30, coleader: 0 });
});

test('les taux des transactions : mesurés, sinon par défaut', () => {
  const t = O.tauxTransactions({ finalisees: 12, arretees: 30, creees12: 60, projets12: 234 });
  assert.equal(t.au_bout, 12 / 42);
  assert.equal(t.transaction_par_projet, 60 / 234);
  const d = O.tauxTransactions({ finalisees: 1, arretees: 1, creees12: 1, projets12: 2 });
  assert.equal(d.au_bout_mesure, false);
  assert.equal(d.transaction_par_projet, O.TRANSACTION_PAR_PROJET_DEFAUT);
});

test('les primes se touchent quand le projet va au bout, depuis que l\'objectif est posé', () => {
  const cartes = [
    { statut: 'LOI_EN_COURS', nom: 'B', cree_le: '2026-12-20', primes: [{ nom: 'Maxime', role: 'seul', rang: 2, montant: 500 }] },
    { statut: 'FINALISEE', nom: 'A', cree_le: '2026-10-01', date_acte: '2026-12-15', primes: [{ nom: 'Maxime', role: 'seul', rang: 1, montant: 500 }] },
  ];
  const p = O.primesDe('Maxime', cartes, { aujourdhui: '2026-12-21', depuis: '2026-12-13' });
  assert.equal(p.acquis_depuis, 500);
  assert.deepEqual(p.en_cours_liste, [{ nom: 'B', role: 'seul', rang: 2, prime: 500 }]);
});

test('l\'étape qui coince : celle où le rapport chute le plus', () => {
  const cible = { fiches: 40, dossiers: 16, projets: 8, transactions: 4 };
  assert.equal(O.etapeQuiCoince({ fiches: 40, dossiers: 16, projets: 2, transactions: 1 }, cible), 'projets');
  assert.equal(O.etapeQuiCoince({ fiches: 10, dossiers: 4, projets: 2, transactions: 1 }, cible), 'fiches');
  assert.equal(O.etapeQuiCoince(cible, cible), null);
});

test('l\'objectif confirmé depuis le Dashboard le reste quand on le change ensuite', () => {
  O.poserObjectif({ email: 'nora.l@klocka.immo', montant: 6000 });
  assert.equal(O.objectifDe('nora.l@klocka.immo').confirme_le, null);
  O.poserObjectif({ email: 'nora.l@klocka.immo', montant: 8000, confirme: true });
  const le = O.objectifDe('nora.l@klocka.immo').confirme_le;
  assert.ok(le);
  O.poserObjectif({ email: 'nora.l@klocka.immo', montant: 9000 });
  assert.equal(O.objectifDe('nora.l@klocka.immo').confirme_le, le);
});

test('l\'échéance : entre demain et trois ans, gardée quand on change le montant', () => {
  const maintenant = new Date('2026-12-13T10:00:00Z');
  assert.throws(() => O.poserObjectif({ email: 'maxime.p@klocka.immo', montant: 8000, echeance: '2026-12-13', maintenant }), /échéance/);
  assert.throws(() => O.poserObjectif({ email: 'maxime.p@klocka.immo', montant: 8000, echeance: '2031-01-01', maintenant }), /échéance/);
  O.poserObjectif({ email: 'maxime.p@klocka.immo', montant: 8000, echeance: '2027-06-30', confirme: true, maintenant });
  assert.equal(O.objectifDe('maxime.p@klocka.immo').echeance, '2027-06-30');
  assert.equal(O.objectifDe('maxime.p@klocka.immo').depuis, '2026-12-13');
  O.poserObjectif({ email: 'maxime.p@klocka.immo', montant: 9000, maintenant });
  assert.equal(O.objectifDe('maxime.p@klocka.immo').echeance, '2027-06-30');
  // Les parts : gardées, refusées si elles ne font pas 100 %.
  O.poserObjectif({ email: 'maxime.p@klocka.immo', montant: 9000, parts: { seul: 70, leader: 30, coleader: 0 }, maintenant });
  assert.deepEqual(O.objectifDe('maxime.p@klocka.immo').parts, { seul: 70, leader: 30, coleader: 0 });
  assert.throws(() => O.poserObjectif({ email: 'maxime.p@klocka.immo', montant: 9000, parts: { seul: 70, leader: 0, coleader: 0 }, maintenant }), /100/);
});

test("le palier : le millier suivant, compté sur les primes comme si les projets en transaction allaient au bout", async () => {
  const { palierObjectif } = await import('./objectif-calcul.js');
  // Le cas de Jules le 13 déc. 2026 : 150 € et 500 € en transaction, rien de touché, 10 000 € au 11 déc. 2027.
  const p = palierObjectif({ montant: 10000, acquis: 0, enCours: [{ prime: 150 }, { prime: 500 }], aujourdhui: '2026-12-13', echeance: '2027-12-11' });
  assert.equal(p.numero, 1); assert.equal(p.total, 10); assert.equal(p.cible, 1000); assert.equal(p.en_route, 650);
  assert.equal(Math.round(p.pct * 100), 65);
  // 350 € sur les 9 350 qui restent, pris sur 363 jours : 14 jours.
  assert.equal(p.date, '2026-12-27');
  // Les paliers, et les projets de plus à mettre en transaction pour chacun (primes suivantes : 350, 500, 150…).
  const q = palierObjectif({ montant: 3000, enCours: [{ prime: 150 }, { prime: 500 }], aujourdhui: '2026-12-13', echeance: '2027-12-11', primesSuivantes: [350, 500, 150, 450, 700] });
  assert.deepEqual(q.paliers.map((x) => x.projets), [1, 4, null]);
  assert.deepEqual(q.paliers.map((x) => x.cible), [1000, 2000, 3000]);
  assert.equal(q.paliers[2].date, '2027-12-11');
  // Au-delà d'un millier, le palier suivant ; le dernier est l'objectif lui-même.
  assert.equal(palierObjectif({ montant: 4500, acquis: 4200, aujourdhui: '2026-12-13', echeance: '2027-06-30' }).cible, 4500);
  const fini = palierObjectif({ montant: 4000, acquis: 4100, aujourdhui: '2026-12-13', echeance: '2027-06-30' });
  assert.equal(fini.atteint, true); assert.equal(fini.pct, 1); assert.equal(fini.date, null);
});

test('les flèches de Projets présentés : une ligne compte pour n, en plus ou en moins des projets créés', async () => {
  const personnes = [{ nom: 'Coralie Guillaud', email: 'c@k' }];
  const projets = [{ qui: 'c@k', jour: '2026-12-08' }, { qui: 'c@k', jour: '2026-12-09', n: 3 }, { qui: 'c@k', jour: '2026-12-10', n: -1 }];
  assert.equal(O.presentationsParSemaine(projets, personnes, { lundi: '2026-12-07' }).personnes[0].cette_semaine, 3);
  const D = await import('./dashboard-equipe.js');
  assert.deepEqual(D.parJour(['2026-12-08', { jour: '2026-12-09', n: 3 }, { jour: '2026-12-08', n: -1 }], { lundi: '2026-12-07', aujourdhui: '2026-12-10' }),
    [0, 0, 3, 0, null, null, null]);
});

test('ajusterPresentation : +1, -1, jamais sous zéro, et hors équipe refusé (base de test)', async () => {
  const { equipeDuSuivi } = await import('./suivi-transactions.js');
  const { SANS_RELANCES } = await import('./prospection/niveaux.js');
  const qui = equipeDuSuivi().find((p) => p.email && !SANS_RELANCES.has(p.email))?.email;
  if (!qui) return;
  const maintenant = new Date('2026-12-15T10:00:00Z');
  assert.equal((await O.ajusterPresentation(qui, 1, { maintenant })).cette_semaine, 1);
  assert.equal((await O.ajusterPresentation(qui, 1, { maintenant })).cette_semaine, 2);
  assert.equal((await O.ajusterPresentation(qui, -1, { maintenant })).cette_semaine, 1);
  assert.equal((await O.presentationsDeLaSemaine({ maintenant })).personnes.find((p) => p.email === qui).cette_semaine, 1);
  await O.ajusterPresentation(qui, -1, { maintenant });
  assert.equal((await O.ajusterPresentation(qui, -1, { maintenant })).ok, false);
  assert.equal((await O.ajusterPresentation('personne@ailleurs.fr', 1, { maintenant })).ok, false);
  // La semaine suivante repart de zéro.
  assert.equal((await O.presentationsDeLaSemaine({ maintenant: new Date('2026-12-22T10:00:00Z') })).personnes.find((p) => p.email === qui).cette_semaine, 0);
});
