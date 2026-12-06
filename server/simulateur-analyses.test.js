import test from "node:test";
import assert from "node:assert/strict";
import { DEFAUTS_SIMULATEUR } from "../src/lib/simulateur-defauts.js";
import { courbeRevente, meilleureAnnee, lignesHypotheses } from "../src/lib/simulateur-analyses.js";

const P = {
  ...DEFAUTS_SIMULATEUR,
  prixBienFAI: 1650000, prixBienNegocie: 1150000, surface: 180, loyerInitialHTHC: 95000, indexation: 2,
  tauxDroitsEnregistrement: 8, tauxFeesKlocka: 8, feesKlockaType: "pourcentage", tauxIncentiveKlocka: 20,
  tauxCommissionAgent: 5, commissionAgentType: "pourcentage", commissionAgentInclusFAI: true, commissionAgentActive: true,
  dureeCredit: 20, tauxInteret: 3.9, tauxAssuranceCredit: 0.25, anneeRevente: 20, tauxCommissionAgentRevente: 5,
  rendementBrutAcheteur: 6.5, comptabilite: 600, assurancePNE: 400, fraisDossierBancaire: 1000, coutCreationSociete: 1000,
  chargesCoproRefacturables: true, taxeFonciereRefacturable: true, apport: 216000,
  vacancesLocatives: Array(25).fill(0), travauxBailleur: Array(25).fill(0),
};

test("courbeRevente : une ligne par année, et la meilleure année au TRI le plus haut", () => {
  const c = courbeRevente(P, 25);
  assert.equal(c.length, 25);
  assert.equal(c[0].annee, 1);
  const m = meilleureAnnee(c);
  assert.ok(m);
  assert.ok(c.every((l) => l.tri <= m.tri + 1e-9));
});

test("lignesHypotheses : la source et l'écart à la valeur par défaut", () => {
  const g = lignesHypotheses({ tauxInteret: 3.9, dureeCredit: 25, surface: 180, taxeFonciere: 4000 }, { tauxInteret: 3.9, dureeCredit: 20, surface: 0, taxeFonciere: 0 }, { saisis: ["dureeCredit"], sources: { taxeFonciere: "Taxe foncière" }, fiche: ["surface"] });
  const l = Object.fromEntries(g.flatMap((x) => x.lignes).map((x) => [x.cle, x]));
  assert.equal(l.tauxInteret.source, "Par défaut");
  assert.equal(l.tauxInteret.modifie, false);
  assert.equal(l.dureeCredit.source, "Saisi");
  assert.equal(l.dureeCredit.modifie, true);
  assert.equal(l.taxeFonciere.source, "Taxe foncière");
  assert.equal(l.surface.source, "Fiche");
});
