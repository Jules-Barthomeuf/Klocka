import { calculerTableauAnnuel, parametresDuProjet } from "../components/simulator/CalculFinancier.js";

// Le plan patrimoine du client (13 déc. 2026, Jules : « je veux faire un projet cette année-là avec 400 000 ; en année 1
// je vais faire 3 projets ; voir les rendements, et ce que ça ferait à la fin, sur 20 ou 30 ans »). Chaque projet prévu
// passe dans le calcul du simulateur (calculerTableauAnnuel), le même que pour un vrai projet : frais d'acquisition,
// honoraires Klocka, crédit, charges, impôt, revente au rendement de sortie. Le plan ne fait qu'empiler ces tableaux,
// chacun décalé à son année d'achat. Pur : aucun appel, aucune IA.

/** Les hypothèses de marché, au choix du client. Revente : le rendement auquel un acheteur reprendrait les murs. */
export const SCENARIOS = {
  prudent: { label: "Prudent", indexation: 1.5, ecartRevente: 1 },
  central: { label: "Central", indexation: 2, ecartRevente: 0.5 },
  favorable: { label: "Favorable", indexation: 2.5, ecartRevente: 0 },
};

let suivant = 1;
/** Un projet prévu : l'année du plan (1 = l'an prochain), le prix des murs, le rendement brut d'achat, le financement. */
export function nouveauProjet(champs = {}) {
  return { id: `p${Date.now().toString(36)}${suivant++}`, annee: 1, prix: 400000, rendement: 7, apportPct: 15, duree: 20, taux: 3.9, ...champs };
}

/** Le tableau du simulateur pour un projet prévu, sur 31 ans. */
export function tableauDuProjet(projet, scenario = SCENARIOS.central) {
  const base = {
    sim_prix_bien_negocie: projet.prix,
    sim_loyer_initial_ht: Math.round(projet.prix * (projet.rendement / 100)),
    sim_duree_credit: projet.duree,
    sim_taux_interet: projet.taux,
    sim_indexation_loyers: scenario.indexation,
    sim_annee_revente: 30,
    sim_rendement_capital: projet.rendement + scenario.ecartRevente,
  };
  // L'apport se dit en part du prix de revient (frais compris) : on calcule le prix de revient, puis l'apport.
  const essai = calculerTableauAnnuel(parametresDuProjet(base));
  const apport = Math.round(essai.prixRevient * (projet.apportPct / 100));
  const params = parametresDuProjet({ ...base, sim_apport: apport, sim_sans_credit: projet.apportPct >= 100 });
  const r = calculerTableauAnnuel(params);
  return { prixRevient: r.prixRevient, apport: r.indicateurs.apportInitial, emprunt: r.montantEmprunt, mensualite: r.echeanceMensuelle, lignes: r.tableauAnnuel };
}

/**
 * Le plan, année par année, de 1 à `horizon`. Un projet acheté en année a compte, à la fin de l'année Y ≥ a, la ligne
 * Y − a + 1 de son tableau. La trésorerie part de l'épargne de départ, gagne l'épargne de l'année et les cash-flows,
 * et paie les apports : sous zéro, le plan n'est pas finançable tel quel cette année-là.
 */
export function calculerPlan({ projets = [], horizon = 20, scenario = "central", epargneDepart = 0, epargneMensuelle = 0, objectifMensuel = 0 }) {
  const sc = SCENARIOS[scenario] || SCENARIOS.central;
  const calcules = projets.map((p) => ({ ...p, ...tableauDuProjet(p, sc) }));
  const annees = [];
  let tresorerie = epargneDepart;
  let anneeObjectif = null;
  for (let y = 1; y <= horizon; y++) {
    const ligne = { annee: y, loyers: 0, cashFlow: 0, dette: 0, valeurNette: 0, apports: 0, parProjet: {} };
    for (const p of calcules) {
      if (y < p.annee) continue;
      const l = p.lignes[y - p.annee + 1];
      if (!l) continue;
      if (y === p.annee) ligne.apports += p.apport;
      ligne.loyers += l.loyerBrutAnnuel;
      ligne.cashFlow += l.cashFlowAnnuel;
      ligne.dette += l.capitalRestantDu;
      ligne.valeurNette += l.patrimoineNet;
      ligne.parProjet[p.id] = l.patrimoineNet;
    }
    tresorerie += epargneMensuelle * 12 + ligne.cashFlow - ligne.apports;
    ligne.tresorerie = tresorerie;
    // La richesse : ce que vaudrait tout revendre ce jour-là (net de la dette et de la commission), plus la trésorerie.
    ligne.richesse = ligne.valeurNette + tresorerie;
    // Le revenu une fois les crédits finis : les loyers nets de l'année, sans mensualité, se lisent dans le cash-flow.
    if (anneeObjectif == null && objectifMensuel > 0 && ligne.cashFlow / 12 >= objectifMensuel) anneeObjectif = y;
    annees.push(ligne);
  }
  const manques = annees.filter((a) => a.tresorerie < 0).map((a) => ({ annee: a.annee, manque: -a.tresorerie }));
  const fin = annees[annees.length - 1] || null;
  const apportTotal = calcules.reduce((s, p) => s + p.apport, 0);
  return { projets: calcules, annees, fin, manques, anneeObjectif, apportTotal };
}
