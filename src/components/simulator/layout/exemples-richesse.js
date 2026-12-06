// Deux projections d'exemple pour les planches du graphique Création de richesse (6 déc. 2026). Calcul simplifié, pas
// celui du simulateur : un crédit amortissable mensuel, un loyer indexé moins 10 % de charges, le bien revalorisé de
// 1 % par an. Le premier a un cash-flow négatif les premières années, le second positif d'emblée.

function projection({ prixRevient, apport, taux, duree, loyer, indexation = 0.02, charges = 0.1, revalorisation = 0.01 }) {
  const emprunt = Math.max(0, prixRevient - apport);
  const r = taux / 100 / 12;
  const mensualite = emprunt > 0 ? (emprunt * r) / (1 - (1 + r) ** -(duree * 12)) : 0;
  let crd = emprunt;
  let cumul = 0;
  let recup = null;
  let double = null;
  const tableauAnnuel = [{ annee: 0, capitalRembourse: 0, cashFlowAnnuel: 0, patrimoineNet: prixRevient - emprunt }];
  for (let t = 1; t <= 25; t += 1) {
    let capital = 0;
    let annuite = 0;
    for (let m = 0; m < 12 && crd > 0.5; m += 1) {
      const interet = crd * r;
      const c = Math.min(crd, mensualite - interet);
      capital += c;
      annuite += c + interet;
      crd -= c;
    }
    const cf = loyer * (1 + indexation) ** (t - 1) * (1 - charges) - annuite;
    cumul += cf + capital;
    if (recup === null && cumul >= apport) recup = t;
    if (double === null && cumul >= 2 * apport) double = t;
    tableauAnnuel.push({ annee: t, capitalRembourse: capital, cashFlowAnnuel: cf, patrimoineNet: prixRevient * (1 + revalorisation) ** t - crd });
  }
  const a20 = tableauAnnuel[20];
  return {
    tableauAnnuel,
    indicateurs: {
      apportInitial: apport, nbAnnees: 20, anneeRecuperationApport: recup, anneeDoubleApport: double,
      creationRichesseBrute: a20.patrimoineNet - apport, multipleNetFondsPropres: a20.patrimoineNet / apport,
    },
  };
}

export const EXEMPLES_RICHESSE = [
  { cle: "negatif", nom: "Négatif au début", detail: "1,43 M€ de prix de revient, 216 k€ d'apport, 3,9 % sur 20 ans, 82 000 € de loyer",
    calculs: projection({ prixRevient: 1_431_400, apport: 216_071, taux: 3.9, duree: 20, loyer: 82_000 }) },
  { cle: "positif", nom: "Positif d'emblée", detail: "La même chose avec 110 000 € de loyer",
    calculs: projection({ prixRevient: 1_431_400, apport: 216_071, taux: 3.9, duree: 20, loyer: 110_000 }) },
];
