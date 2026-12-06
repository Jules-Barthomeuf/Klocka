// Les trois onglets du simulateur refaits le 5 déc. 2026 (Jules : « on ne les utilise pas assez alors que c'est vraiment
// utile ») : Revente répond à « quand revendre », Paramètres avancés devient les hypothèses du dossier ; la Négociation
// garde ses baisses d'avant (SimScenarios). Ce fichier ne fait que les calculs, avec le moteur du simulateur
// (calculerTableauAnnuel) : un chiffre vu ici ne diffère jamais du reste de la page.

import { calculerTableauAnnuel } from "../components/simulator/CalculFinancier.js";

const nombre = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/**
 * Pure : pour chaque année de revente possible (1 à `max`), ce que rapporte le projet si l'on revend cette année-là :
 * le TRI brut sur l'apport, la richesse créée, le multiple sur fonds propres, le prix de vente net.
 */
export function courbeRevente(parametres, max = 25) {
  const lignes = [];
  for (let annee = 1; annee <= max; annee++) {
    const c = calculerTableauAnnuel({ ...parametres, anneeRevente: annee });
    lignes.push({
      annee,
      tri: nombre(c.indicateurs.triBrut),
      richesse: nombre(c.indicateurs.creationRichesseBrute),
      multiple: nombre(c.indicateurs.multipleNetFondsPropres),
      prixVenteNet: nombre(c.revente?.prixVenteNet),
      cashFlowCumule: nombre(c.indicateurs.cashFlowCumule),
    });
  }
  return lignes;
}

/** Pure : l'année de revente au meilleur TRI ; à TRI égal, la plus tôt. Null sans TRI positif. */
export function meilleureAnnee(courbe) {
  let meilleure = null;
  for (const l of courbe) if (l.tri > 0 && (!meilleure || l.tri > meilleure.tri + 1e-9)) meilleure = l;
  return meilleure;
}

/** Les hypothèses montrées dans l'onglet, par famille, avec leur unité. */
export const HYPOTHESES = [
  ["Acquisition", [["prixBienFAI", "Prix FAI", "€"], ["prixBienNegocie", "Prix négocié FAI", "€"], ["surface", "Surface pondérée", "m²"], ["tauxDroitsEnregistrement", "Frais de notaire", "%"], ["tauxFeesKlocka", "Honoraires Klocka", "%"], ["tauxCommissionAgent", "Honoraires d'agence", "%"]]],
  ["Location", [["loyerInitialHTHC", "Loyer annuel HT HC", "€"], ["indexation", "Indexation des loyers", "%"], ["chargesCopropriete", "Charges de copropriété", "€"], ["taxeFonciere", "Taxe foncière", "€"], ["gestionLocative", "Gestion locative", "%"]]],
  ["Financement", [["apport", "Apport", "€"], ["dureeCredit", "Durée du crédit", "ans"], ["tauxInteret", "Taux d'intérêt", "%"], ["tauxAssuranceCredit", "Assurance emprunteur", "%"]]],
  ["Frais annuels", [["comptabilite", "Comptabilité", "€"], ["assurancePNE", "Assurance PNE", "€"], ["chargesDiverses", "Charges diverses", "€"], ["fraisDossierBancaire", "Frais de dossier bancaire", "€"], ["coutCreationSociete", "Création de société", "€"]]],
  ["Revente", [["anneeRevente", "Année de revente", "ans"], ["rendementBrutAcheteur", "Rendement attendu par l'acquéreur", "%"], ["tauxCommissionAgentRevente", "Honoraires de revente", "%"]]],
];

/**
 * Pure : les lignes des hypothèses. Pour chacune, sa valeur, celle par défaut, si elle s'en écarte, et d'où elle vient :
 * « Saisi » (tapé ici), un document de l'analyse (`sources[cle]`, « Bail », « Taxe foncière »…), « Fiche » (lu sur la
 * fiche du bien), sinon « Par défaut ». `defauts` : les valeurs de départ du simulateur ; `fiche` : les clés venues de la
 * fiche.
 */
export function lignesHypotheses(valeurs, defauts = {}, { saisis = [], sources = {}, fiche = [] } = {}) {
  const tapes = new Set(saisis);
  const deLaFiche = new Set(fiche);
  return HYPOTHESES.map(([famille, champs]) => ({
    famille,
    lignes: champs.map(([cle, libelle, unite]) => {
      const valeur = valeurs[cle];
      const defaut = defauts[cle];
      const modifie = defaut !== undefined && valeur !== undefined && Number(valeur) !== Number(defaut);
      const source = tapes.has(cle) ? "Saisi" : sources[cle] ? String(sources[cle]) : deLaFiche.has(cle) ? "Fiche" : modifie ? "Saisi" : "Par défaut";
      return { cle, libelle, unite, valeur, defaut, modifie, source };
    }),
  }));
}
