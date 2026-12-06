import test from "node:test";
import assert from "node:assert/strict";
import { nettoyerPatch, vacancesDuMotif, consigneSimulateur, resumeEtat } from "./simulateur-ia.js";

test("nettoyerPatch : clés inconnues écartées, bornes, oui/non", () => {
  const p = nettoyerPatch({ reponse: "ok", champs: { tauxInteret: 40, sansCredit: "oui", inconnu: 3, dureeCredit: "25" }, vacance: { mois: 10, tous_les_ans: 5 }, travaux: [{ annee: 3, montant: 20000 }, { annee: 40, montant: 1 }] });
  assert.deepEqual(p.champs, { tauxInteret: 15, sansCredit: true, dureeCredit: 25 });
  assert.deepEqual(p.vacance, { mois: 10, tous_les_ans: 5, a_partir: 5 });
  assert.deepEqual(p.travaux, [{ annee: 3, montant: 20000 }]);
});

test("vacancesDuMotif : 10 mois tous les 5 ans, puis une seule fois, puis rien", () => {
  const t = vacancesDuMotif({ mois: 10, tous_les_ans: 5, a_partir: 5 });
  assert.deepEqual([t[4], t[9], t[14], t[19], t[24]], [10, 10, 10, 10, 10]);
  assert.equal(t.filter(Boolean).length, 5);
  assert.equal(vacancesDuMotif({ mois: 6, tous_les_ans: 0, a_partir: 2 }).filter(Boolean).length, 1);
  assert.equal(vacancesDuMotif({ mois: 0, tous_les_ans: 5, a_partir: 5 }).filter(Boolean).length, 0);
});

test("consigneSimulateur : l'état en clair, sans les 25 zéros", () => {
  const r = resumeEtat({ tauxInteret: 3.9, vacancesLocatives: [0, 0, 6], travauxBailleur: [] });
  assert.match(r, /tauxInteret=3.9/);
  assert.match(r, /an 3: 6 mois/);
  assert.match(consigneSimulateur("simule 10 mois de vacance tous les 5 ans", { tauxInteret: 3.9 }), /Demande : simule/);
});
