import test from 'node:test';
import assert from 'node:assert/strict';
import { COMMANDES_PROPOSEES, prixTape, codeCommande, comprendreExplication, normaliserCommandes, proposeesRestantes, toutesLesCommandes, trouverCommande, valeurCommande } from '../src/lib/simulateur-commandes.js';
import { calculerTableauAnnuel, parametresDuProjet } from '../src/components/simulator/CalculFinancier.js';

const calculs = calculerTableauAnnuel(parametresDuProjet({}));

test('le code se compare sans espaces ni casse', () => {
  assert.equal(codeCommande('rdt 1'), 'RDT1');
  assert.equal(codeCommande(' Cf-moy '), 'CFMOY');
});

test("l'exemple de Jules : RDT1 = le rendement en année 1, entouré", () => {
  const c = comprendreExplication('Affiche le rendement en année 1');
  assert.ok(c.ok);
  assert.equal(c.indicateur.cle, 'rendement');
  assert.equal(c.annee, 1);
  assert.equal(c.forme, 'entoure');
  const v = valeurCommande(c, calculs, { anneeRevente: 20 });
  assert.equal(v.unite, ' %');
  assert.equal(v.valeur, Number(calculs.tableauAnnuel[1].rendementLocatifNet));
  assert.match(v.libelle, /année 1/);
});

test('les années, la revente, souligné', () => {
  assert.equal(comprendreExplication('le cash-flow par mois de la 5e année').annee, 5);
  assert.equal(comprendreExplication('le cash-flow par mois de la 5e année').indicateur.cle, 'cashflow_mois');
  assert.equal(comprendreExplication('première année : loyer net').annee, 1);
  // 26 déc. 2026, Jules : « le rendement à la ligne 1 ».
  const l = comprendreExplication('le rendement à la ligne 1');
  assert.equal(l.indicateur.cle, 'rendement');
  assert.equal(l.annee, 1);
  const r = comprendreExplication('souligne le rendement à la revente');
  assert.equal(r.indicateur.cle, 'rendement');
  assert.equal(r.annee, 'revente');
  assert.equal(r.forme, 'souligne');
  assert.equal(comprendreExplication('affiche le prix de revente').indicateur.cle, 'prix_revente');
  assert.equal(comprendreExplication('capital restant dû en année 10').indicateur.cle, 'crd');
  assert.equal(comprendreExplication('le cash flow cumulé année 8').indicateur.cle, 'cashflow_cumule');
});

test('un chiffre d’ensemble ignore l’année ; sans année, la moyenne', () => {
  const tri = comprendreExplication('affiche le TRI');
  assert.equal(tri.indicateur.cle, 'tri');
  assert.equal(valeurCommande(tri, calculs).valeur, Number(calculs.indicateurs.triBrut));
  const moy = valeurCommande(comprendreExplication('le rendement moyen'), calculs, { anneeRevente: 20 });
  assert.equal(moy.valeur, Number(calculs.indicateurs.rendementLocatifGlobalNet));
});

test("ce qui n'est pas compris le dit", () => {
  assert.equal(comprendreExplication('fais un café').ok, false);
  assert.equal(comprendreExplication('le rendement brut année 1').ok, false);
  assert.equal(comprendreExplication('').ok, false);
});

test('une commande à numéro sert pour toutes les années', () => {
  const liste = [{ commande: 'RDT1', explication: 'Affiche le rendement en année 1' }, { commande: 'TRI', explication: 'le TRI' }];
  assert.equal(trouverCommande('rdt 1', liste).annee, 1);
  const cinq = trouverCommande('RDT5', liste);
  assert.equal(cinq.annee, 5);
  assert.equal(valeurCommande(cinq.comprise, calculs).valeur, Number(calculs.tableauAnnuel[5].rendementLocatifNet));
  assert.equal(trouverCommande('TRI2', liste), null);
  assert.equal(trouverCommande('XYZ', liste), null);
});

test("au-delà du tableau, l'erreur le dit", () => {
  const v = valeurCommande(comprendreExplication('rendement année 39'), calculs);
  assert.ok(v.erreur);
});

test('la liste gardée est sûre', () => {
  assert.deepEqual(normaliserCommandes(null), []);
  assert.equal(normaliserCommandes([{ commande: 'A', explication: 'x' }, { commande: 'a', explication: 'y' }]).length, 1);
  assert.equal(normaliserCommandes([{ commande: '', explication: '' }]).length, 1);
});

test('les commandes proposées se comprennent toutes et donnent un chiffre', () => {
  const attendu = { RDT1: 'rendement', RDTM: 'rendement', CF1: 'cashflow_mois', CFM: 'cashflow_mois', CFC: 'cashflow_cumule', TRI: 'tri', MULT: 'multiple', RICH: 'richesse', MENS: 'mensualite', CRD10: 'crd', PR: 'prix_revient', APP: 'apport', EMP: 'emprunt', LOY1: 'loyer_brut', IMP1: 'impot', PAT: 'patrimoine', REV: 'prix_revente', PV: 'plus_value', RECUP: 'recup_apport', R7: 'rendement', TRI12: 'tri', CFM300: 'cashflow_mois', AUTOF: 'cashflow_mois' };
  for (const c of COMMANDES_PROPOSEES) {
    const lu = comprendreExplication(c.explication);
    assert.ok(lu.ok, `${c.commande} : ${lu.raison}`);
    assert.equal(lu.indicateur.cle, attendu[c.commande], c.commande);
    const v = valeurCommande(lu, calculs, { anneeRevente: 20 });
    assert.ok(!v.erreur && v.nombre != null, c.commande);
  }
  assert.equal(valeurCommande(comprendreExplication('Le cash-flow moyen par mois'), calculs).valeur, Number(calculs.indicateurs.cashFlowMoyenMois));
});

test('une commande à soi passe devant la proposée du même nom', () => {
  const perso = [{ commande: 'rdt1', explication: 'souligne le TRI' }];
  assert.equal(proposeesRestantes(perso).some((c) => c.commande === 'RDT1'), false);
  const toutes = toutesLesCommandes(perso);
  assert.equal(trouverCommande('RDT1', toutes).comprise.indicateur.cle, 'tri');
  assert.equal(trouverCommande('CRD5', toutesLesCommandes([])).annee, 5);
});

test('un prix tapé : chiffres, K ou M, entre 10 000 € et 100 M€', () => {
  assert.equal(prixTape('450000'), 450000);
  assert.equal(prixTape('450k'), 450000);
  assert.equal(prixTape('2M'), 2000000);
  assert.equal(prixTape('1200K'), 1200000);
  assert.equal(prixTape('450'), null);
  assert.equal(prixTape('RDT1'), null);
  assert.equal(prixTape('999999999'), null);
});

test('une question : CF1T200 donne, réglage par réglage, de quoi arriver à 200 €/mois en année 1', async () => {
  const { questionDite, reglagesPourCible } = await import('../src/lib/simulateur-cible.js');
  const commandes = toutesLesCommandes([]);
  const q = questionDite('cf1t200', commandes);
  assert.equal(q.cible, 200);
  assert.equal(q.base.comprise.indicateur.cle, 'cashflow_mois');
  assert.equal(questionDite('RDT1T6,5', commandes).cible, 6.5);
  assert.equal(questionDite('CRD10T300K', commandes).cible, 300000);
  assert.equal(questionDite('TRI', commandes), null);
  const p = { ...parametresDuProjet({}), prixBienFAI: 327000, prixBienNegocie: 327000, loyerInitialHTHC: 27840, apport: 70000 };
  const r = reglagesPourCible(q.base.comprise, p, 200);
  assert.ok(Number.isFinite(r.actuel));
  const prix = r.leviers.find((l) => l.cle === 'prixBienNegocie');
  const loyer = r.leviers.find((l) => l.cle === 'loyerInitialHTHC');
  assert.ok(prix.atteint && loyer.atteint);
  // L'arrondi au pas laisse le chiffre obtenu à quelques euros de la cible.
  assert.ok(Math.abs(loyer.obtenu - 200) < 15, `loyer donne ${loyer.obtenu}`);
  assert.ok(Math.abs(prix.obtenu - 200) < 15, `prix donne ${prix.obtenu}`);
  // Un cash-flow plus haut demande un loyer plus haut que l'actuel s'il est en dessous.
  if (r.actuel < 200) assert.ok(loyer.valeur > p.loyerInitialHTHC);
  assert.ok(reglagesPourCible(comprendreExplication("L'année où l'apport est récupéré"), p, 5).erreur);
});

test('commandes de recherche : la phrase dit la valeur visée, le nombre tapé au bout la change', async () => {
  const { reglagesPourCible } = await import('../src/lib/simulateur-cible.js');
  const r = comprendreExplication('Comment avoir un rendement de 7 % en année 1');
  assert.equal(r.recherche, true);
  assert.equal(r.cible, 7);
  assert.equal(r.annee, 1);
  assert.equal(comprendreExplication('pour que le TRI soit à 6,5').cible, 6.5);
  assert.equal(comprendreExplication('les réglages pour 300 000 € de patrimoine à la revente').cible, 300000);
  assert.equal(comprendreExplication('les réglages pour un cash-flow par mois à zéro').cible, 0);
  // « pour » seul n'en fait pas une recherche.
  assert.ok(!comprendreExplication('le cash-flow pour la première année').recherche);
  assert.ok(!comprendreExplication('Le rendement en année 1').recherche);
  assert.ok(!comprendreExplication("Les réglages pour l'année où l'apport est récupéré").ok);

  const toutes = toutesLesCommandes([]);
  assert.equal(trouverCommande('R7', toutes).comprise.cible, 7);
  assert.equal(trouverCommande('R8', toutes).comprise.cible, 8);
  assert.equal(trouverCommande('r6,5', toutes).comprise.cible, 6.5);
  assert.equal(trouverCommande('TRI15', toutes).comprise.cible, 15);
  assert.equal(trouverCommande('CFM500', toutes).comprise.cible, 500);
  assert.equal(trouverCommande('AUTOF', toutes).comprise.cible, 0);
  // Les commandes à année restent des années.
  assert.equal(trouverCommande('RDT5', toutes).annee, 5);
  assert.ok(!trouverCommande('RDT5', toutes).comprise.recherche);
  assert.ok(!trouverCommande('TRI', toutes).comprise.recherche);
  // Une des siennes, sans valeur : le nombre tapé la donne.
  const siennes = toutesLesCommandes([{ commande: 'OBJ', explication: 'les réglages pour atteindre le TRI' }]);
  assert.equal(trouverCommande('OBJ', siennes).comprise.cible, null);
  assert.equal(trouverCommande('OBJ11', siennes).comprise.cible, 11);

  const p = { ...parametresDuProjet({}), prixBienFAI: 327000, prixBienNegocie: 327000, loyerInitialHTHC: 27840, apport: 70000 };
  const t = trouverCommande('R7', toutes);
  const rep = reglagesPourCible(t.comprise, p, t.comprise.cible);
  assert.ok(!rep.erreur);
  assert.ok(rep.leviers.some((l) => l.atteint || l.deja));
});

test('recherche « positif » : un seuil à passer, arrondi du bon côté', async () => {
  const { reglagesPourCible } = await import('../src/lib/simulateur-cible.js');
  const toutes = toutesLesCommandes([{ commande: 'CF1P', explication: 'comment faire pour que le cf en année 1 soit positif' }]);
  const t = trouverCommande('CF1P', toutes);
  assert.equal(t.comprise.libelleCible, 'positif');
  assert.ok(t.comprise.cible > 0);
  const p = { ...parametresDuProjet({}), prixBienFAI: 500000, prixBienNegocie: 500000, loyerInitialHTHC: 27840, apport: 87300 };
  const r = reglagesPourCible(t.comprise, p, t.comprise.cible);
  for (const l of r.leviers.filter((x) => x.atteint)) assert.ok(l.obtenu >= 0, `${l.libelle} donne ${l.obtenu}`);
  const deja = reglagesPourCible(t.comprise, { ...p, loyerInitialHTHC: 60000 }, t.comprise.cible);
  assert.ok(deja.leviers.every((l) => l.deja));
});
