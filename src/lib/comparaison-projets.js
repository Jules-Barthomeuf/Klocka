// Comparer ses projets (10 déc. 2026, Jules : « surtout le module de comparaison de projets »). Pur, sans React : les
// chiffres d'un projet tels que le simulateur les calcule (parametresDuProjet puis calculerTableauAnnuel), le gagnant de
// chaque ligne, et « En bref », une phrase par ligne gagnée. Aucun appel au modèle. Le prix de revient et le rendement
// viennent de la carte du projet (chiffresDuProjet, passés par la page) : la comparaison ne dit pas un autre chiffre
// que la carte et le simulateur.

import { calculerTableauAnnuel, parametresDuProjet } from "../components/simulator/CalculFinancier.js";

const nombre = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));

/** Les années qui restent jusqu'à l'échéance du bail, à une décimale ; null sans date lisible. */
export function anneesDeBail(project, maintenant = new Date()) {
  const d = Date.parse(project?.echeance_bail || project?.bail_date_echeance || "");
  if (!Number.isFinite(d)) return null;
  return Math.max(0, Math.round(((d - maintenant.getTime()) / (365.25 * 86400000)) * 10) / 10);
}

/** Les chiffres d'un projet pour la comparaison. `carte` : { prixRevient, rendement } de chiffresDuProjet. */
export function metriquesProjet(project, carte = {}, maintenant = new Date()) {
  // L'apport à 15 % du prix de revient pour tous (le défaut du simulateur) : un apport réglé à 300 € sur un projet
  // faisait gagner ce projet sur l'apport, le multiple et le TRI, sans rien dire du bien. Les autres hypothèses (taux,
  // durée, revente) restent celles de chaque projet.
  const params = parametresDuProjet({ ...project, sim_apport: null });
  let ind = {};
  if (params.prixBienNegocie > 0 && params.loyerInitialHTHC > 0) {
    try { ind = calculerTableauAnnuel(params).indicateurs || {}; } catch { ind = {}; }
  }
  const surface = nombre(params.surface) || null;
  const loyer = nombre(params.loyerInitialHTHC) || null;
  const loyerM2 = surface && loyer ? Math.round(loyer / surface) : null;
  const marcheM2 = nombre(project.marche_baux_moyenne) || nombre(project.marche_offre_moyenne) || null;
  const prixRevient = nombre(carte.prixRevient) || null;
  return {
    id: project.id,
    prixFai: nombre(project.sim_prix_bien_fai) || nombre(project.prix_acquisition) || prixRevient,
    prixRevient,
    prixM2: surface && prixRevient ? Math.round(prixRevient / surface) : null,
    apport: nombre(ind.apportInitial) ?? (nombre(params.apport) || null),
    loyer,
    loyerM2,
    ecartMarche: loyerM2 && marcheM2 ? Math.round(((loyerM2 - marcheM2) / marcheM2) * 100) : null,
    rendement: nombre(carte.rendement) || nombre(ind.rendementLocatifGlobalNet) || null,
    cashFlowMois: nombre(ind.cashFlowMoyenMois),
    tri: nombre(ind.triBrut),
    recuperation: nombre(ind.anneeRecuperationApport),
    richesse: nombre(ind.creationRichesseBrute),
    multiple: nombre(ind.multipleNetFondsPropres),
    horizon: nombre(ind.nbAnnees) || nombre(params.anneeRevente),
    bail: anneesDeBail(project, maintenant),
    surface,
    locataire: String(project.nom_locataire || "").trim() || null,
    activite: String(project.activite_locataire || project.activite_detail || "").trim() || null,
  };
}

/**
 * Les lignes du tableau, par partie. `sens` : « haut » (plus, c'est mieux), « bas » (moins, c'est mieux) ou rien (on
 * montre sans désigner de gagnant). `format` : euros, euros_mois, euros_m2, pct, pct_ecart, annees, an, multiple, m2, texte.
 */
export const PARTIES = [
  { titre: "Le prix", lignes: [
    { cle: "prixFai", libelle: "Prix affiché", format: "euros" },
    { cle: "prixRevient", libelle: "Prix de revient", aide: "Le prix, les frais de notaire, nos honoraires et les frais divers.", format: "euros", sens: "bas" },
    { cle: "apport", libelle: "Apport", aide: "Ce que vous mettez de votre poche, compté à 15 % du prix de revient pour tous.", format: "euros", sens: "bas" },
    { cle: "prixM2", libelle: "Prix de revient au m²", format: "euros_m2", sens: "bas" },
  ] },
  { titre: "Ce qu'il rapporte", lignes: [
    { cle: "loyer", libelle: "Loyer annuel", format: "euros", sens: "haut" },
    { cle: "rendement", libelle: "Rendement net", aide: "Ce que rapporte le bien chaque année, une fois les charges payées.", format: "pct", sens: "haut" },
    { cle: "cashFlowMois", libelle: "Cash-flow par mois", aide: "Ce qui vous reste chaque mois, crédit et charges payés.", format: "euros_mois", sens: "haut" },
    { cle: "ecartMarche", libelle: "Loyer face au marché", aide: "Un loyer sous le prix du quartier est plus facile à garder, ou à relouer.", format: "pct_ecart", sens: "bas" },
  ] },
  { titre: "Dans la durée", lignes: [
    { cle: "richesse", libelle: "Richesse créée", aide: "Ce que l'opération vous laisse à la revente.", format: "euros", sens: "haut", horizon: true },
    { cle: "multiple", libelle: "Multiple de l'apport", aide: "Combien de fois votre apport vous revient.", format: "multiple", sens: "haut" },
    { cle: "recuperation", libelle: "Apport récupéré", format: "an", sens: "bas" },
    { cle: "tri", libelle: "TRI", aide: "Le rendement de votre argent, par an, revente comprise.", format: "pct", sens: "haut" },
  ] },
  { titre: "Le locataire et le bail", lignes: [
    { cle: "locataire", libelle: "Locataire", format: "texte" },
    { cle: "bail", libelle: "Bail", aide: "Les années qui restent avant l'échéance du bail.", format: "annees", sens: "haut" },
    { cle: "surface", libelle: "Surface", format: "m2" },
  ] },
];

/** Pure : l'identifiant du gagnant d'une ligne, ou null (moins de deux valeurs, ou égalité en tête). */
export function gagnant(metriques, cle, sens) {
  if (!sens) return null;
  const vals = metriques.filter((m) => typeof m[cle] === "number" && Number.isFinite(m[cle]));
  if (vals.length < 2) return null;
  const tries = [...vals].sort((a, b) => (sens === "haut" ? b[cle] - a[cle] : a[cle] - b[cle]));
  return tries[0][cle] === tries[1][cle] ? null : tries[0].id;
}

const euros = (v) => `${Math.round(v).toLocaleString("fr-FR")} €`;
const pct = (v) => `${Number(v).toFixed(1).replace(".", ",")} %`;

/** Pure : la valeur telle qu'on l'affiche ; « — » quand elle manque. */
export function afficher(m, ligne) {
  const v = m[ligne.cle];
  if (v === null || v === undefined || v === "") return "—";
  switch (ligne.format) {
    case "euros": return euros(v);
    case "euros_mois": return `${v > 0 ? "+" : ""}${euros(v)} / mois`;
    case "euros_m2": return `${euros(v)} / m²`;
    case "pct": return pct(v);
    case "pct_ecart": return v === 0 ? "au prix du marché" : `${Math.abs(v)} % ${v < 0 ? "sous" : "au-dessus du"} marché`;
    case "annees": return v < 1 ? "moins d'un an" : `encore ${Math.round(v)} an${Math.round(v) > 1 ? "s" : ""}`;
    case "an": return `en ${Math.round(v)} an${Math.round(v) > 1 ? "s" : ""}`;
    case "multiple": return `× ${Number(v).toFixed(2).replace(".", ",")}`;
    case "m2": return `${Math.round(v)} m²`;
    case "texte": return [m.locataire, m.activite].filter(Boolean).join(" · ") || "—";
    default: return String(v);
  }
}

const PHRASES = {
  rendement: (v) => `rapporte le plus : ${pct(v)} net`,
  cashFlowMois: (v) => `vous laisse le plus chaque mois : ${v > 0 ? "+" : ""}${euros(v)}`,
  apport: (v) => `demande le moins d'apport : ${euros(v)}`,
  richesse: (v, m) => `crée le plus de richesse : ${euros(v)}${m.horizon ? ` en ${m.horizon} ans` : ""}`,
  bail: (v) => `a le bail le plus long : ${v < 1 ? "moins d'un an" : `encore ${Math.round(v)} ans`}`,
  ecartMarche: (v) => (v < 0 ? `a le loyer le plus sûr : ${Math.abs(v)} % sous le marché` : null),
};

/** Pure : « En bref », une phrase par ligne clé gagnée : { id, texte }. */
export function enBref(metriques) {
  const dit = [];
  for (const ligne of PARTIES.flatMap((p) => p.lignes)) {
    const phrase = PHRASES[ligne.cle];
    if (!phrase) continue;
    const id = gagnant(metriques, ligne.cle, ligne.sens);
    if (!id) continue;
    const m = metriques.find((x) => x.id === id);
    const texte = phrase(m[ligne.cle], m);
    if (texte) dit.push({ id, cle: ligne.cle, texte });
  }
  return dit;
}
