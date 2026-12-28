// Les commandes personnalisées du simulateur (23 déc. 2026, Jules : « on écrit RDT1 et ça affiche le rendement en année 1
// à l'écran, souligné ou entouré ; la commande à gauche, à droite ce qu'elle fait, et le simulateur la comprend »).
// Pure, sans IA : l'explication se lit avec des mots connus (l'indicateur, l'année, entouré ou souligné), et la valeur se
// prend dans les calculs du simulateur (calculerTableauAnnuel), recalculée à chaque réglage.
// Les commandes sont celles de chacun (préférence `sim_commandes`) ; écran : SimCommandes.jsx ; tests :
// server/simulateur-commandes.test.js.
import { normaliser } from "./commande-vocale.js";
import { decimal, milliers } from "./chiffres.js";

export const MAX_COMMANDES = 40;
export const EXEMPLE = Object.freeze({ commande: "RDT1", explication: "Affiche le rendement en année 1" });

// Les commandes proposées d'office (26 déc. 2026, Jules : « on doit avoir accès à des paramètres déjà préremplis ») :
// utilisables sans rien régler ; une commande à soi du même nom passe devant. Celles qui finissent par l'année servent
// pour toutes (RDT1, RDT5…).
export const COMMANDES_PROPOSEES = Object.freeze([
  { commande: "RDT1", explication: "Le rendement en année 1" },
  { commande: "RDTM", explication: "Le rendement moyen" },
  { commande: "CF1", explication: "Le cash-flow par mois en année 1" },
  { commande: "CFM", explication: "Le cash-flow moyen par mois" },
  { commande: "CFC", explication: "Le cash-flow cumulé à la revente" },
  { commande: "TRI", explication: "Le TRI" },
  { commande: "MULT", explication: "Le multiple sur l'apport" },
  { commande: "RICH", explication: "La création de richesse" },
  { commande: "MENS", explication: "La mensualité du crédit" },
  { commande: "CRD10", explication: "Le capital restant dû en année 10" },
  { commande: "PR", explication: "Le prix de revient" },
  { commande: "APP", explication: "L'apport" },
  { commande: "EMP", explication: "Le montant emprunté" },
  { commande: "LOY1", explication: "Le loyer en année 1" },
  { commande: "IMP1", explication: "L'impôt en année 1" },
  { commande: "PAT", explication: "Le patrimoine net à la revente" },
  { commande: "REV", explication: "Le prix de revente" },
  { commande: "PV", explication: "La plus-value" },
  { commande: "RECUP", explication: "L'année où l'apport est récupéré" },
  // Des recherches (26 déc. 2026, Jules : « chercher comment faire pour que le rendement soit de 7 % ») : le nombre à la
  // fin se change en tapant (R7 définie, R8 cherche 8 %).
  { commande: "R7", explication: "Les réglages pour un rendement de 7 % en année 1" },
  { commande: "TRI12", explication: "Les réglages pour un TRI de 12 %" },
  { commande: "CFM300", explication: "Les réglages pour 300 € de cash-flow moyen par mois" },
  { commande: "AUTOF", explication: "Les réglages pour un cash-flow par mois à 0 en année 1" },
].map(Object.freeze));

/** Pure : les commandes proposées que la personne n'a pas refaites à son nom. */
export function proposeesRestantes(perso = []) {
  const siennes = new Set(perso.map((c) => codeCommande(c.commande)).filter(Boolean));
  return COMMANDES_PROPOSEES.filter((c) => !siennes.has(c.commande));
}

/** Pure : un prix tapé au clavier (26 déc. 2026, Jules : « quand on tape un prix, ça change le prix négocié FAI direct ») :
 *  « 450000 », « 450K », « 2M » ; entre 10 000 € et 100 M€, sinon null. */
export function prixTape(texte) {
  const m = codeCommande(texte).match(/^(\d{1,9})(K|M)?$/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] === "M" ? 1_000_000 : m[2] === "K" ? 1000 : 1);
  return n >= 10_000 && n <= 100_000_000 ? n : null;
}

/** Pure : toutes les commandes utilisables, les siennes d'abord. */
export function toutesLesCommandes(perso = []) {
  return [...perso.filter((c) => codeCommande(c.commande)), ...proposeesRestantes(perso)];
}

/** Pure : la commande telle qu'on la compare, en capitales sans espaces (« rdt 1 » → « RDT1 »). */
export function codeCommande(texte) {
  return String(texte || "").toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9]/g, "").slice(0, 16);
}

/** Pure : une liste de commandes sûre, sans doublon ni ligne vide de part et d'autre. */
export function normaliserCommandes(liste) {
  if (!Array.isArray(liste)) return [];
  const vues = new Set();
  const sortie = [];
  for (const c of liste) {
    if (!c || typeof c !== "object") continue;
    const commande = String(c.commande || "").slice(0, 16);
    const explication = String(c.explication || "").slice(0, 200);
    const code = codeCommande(commande);
    if (code && vues.has(code)) continue;
    if (code) vues.add(code);
    sortie.push({ commande, explication });
    if (sortie.length >= MAX_COMMANDES) break;
  }
  return sortie;
}

const abs = (v) => Math.abs(Number(v) || 0);
const num = (v) => Number(v) || 0;

// Les indicateurs qu'une explication peut nommer. `an(r, ctx)` : la valeur d'une année du tableau ; `global(c, ctx)` : la
// valeur d'ensemble (sur la durée de détention). Le mot le plus long trouvé l'emporte : « cash flow cumule » avant
// « cash flow ». `unite` : % | € | × | an.
export const INDICATEURS = [
  { cle: "rendement", libelle: "Rendement net", unite: "%", mots: ["rendement", "rendement net", "rendement locatif", "rentabilite", "rdt"],
    an: (r) => num(r.rendementLocatifNet), global: (c) => num(c.indicateurs.rendementLocatifGlobalNet), libelleGlobal: "Rendement net moyen" },
  { cle: "cashflow_mois", libelle: "Cash-flow par mois", unite: "€", mots: ["cash flow par mois", "cash flow moyen par mois", "cash flow mensuel moyen", "cash flow mensuel", "cashflow par mois", "cashflow mensuel", "cash flow mois", "tresorerie par mois", "cf mensuel"],
    an: (r) => num(r.cashFlowMensuel), global: (c) => num(c.indicateurs.cashFlowMoyenMois), libelleGlobal: "Cash-flow moyen par mois" },
  { cle: "cashflow", libelle: "Cash-flow de l'année", unite: "€", mots: ["cash flow", "cashflow", "cash flow annuel", "cashflow annuel", "tresorerie", "cf"],
    an: (r) => num(r.cashFlowAnnuel), global: (c) => num(c.indicateurs.cashFlowMoyenAn), libelleGlobal: "Cash-flow moyen par an" },
  { cle: "cashflow_cumule", libelle: "Cash-flow cumulé", unite: "€", mots: ["cash flow cumule", "cashflow cumule", "cash flow total", "cashflow total", "cumul du cash flow", "cumul de cash flow"],
    an: (r, x) => x.cumul(r.annee), auRevente: true },
  { cle: "loyer_brut", libelle: "Loyer brut", unite: "€", mots: ["loyer", "loyers", "loyer brut", "loyers bruts", "loyer annuel"], an: (r) => num(r.loyerBrutAnnuel),
    global: (c) => num(c.indicateurs.loyerAnnuelMoyen), libelleGlobal: "Loyer brut moyen" },
  { cle: "loyer_net", libelle: "Loyers nets", unite: "€", mots: ["loyer net", "loyers nets"], an: (r) => num(r.loyersNets),
    global: (c) => num(c.indicateurs.loyerNetMoyen), libelleGlobal: "Loyer net moyen" },
  { cle: "crd", libelle: "Capital restant dû", unite: "€", mots: ["capital restant du", "capital restant", "restant du", "crd", "reste a rembourser", "dette"],
    an: (r) => num(r.capitalRestantDu), auRevente: true },
  { cle: "capital_rembourse", libelle: "Capital remboursé dans l'année", unite: "€", mots: ["capital rembourse", "amortissement du credit"], an: (r) => abs(r.capitalRembourse) },
  { cle: "capital_cumule", libelle: "Capital remboursé cumulé", unite: "€", mots: ["capital rembourse cumule", "capital cumule", "capital rembourse au total"], an: (r) => num(r.capitalRembourseCumule), auRevente: true },
  { cle: "interets", libelle: "Intérêts", unite: "€", mots: ["interets", "interet", "interets du credit"], an: (r) => abs(r.interetsAnnuels) },
  { cle: "echeance_an", libelle: "Échéance du crédit", unite: "€", mots: ["echeance annuelle", "annuite", "annuites", "remboursement annuel"], an: (r) => num(r.echeanceAnnuelle) },
  { cle: "mensualite", libelle: "Mensualité du crédit", unite: "€", mots: ["mensualite", "mensualites", "echeance mensuelle", "echeance"], global: (c) => num(c.echeanceMensuelle) },
  { cle: "impot", libelle: "Impôt (IS)", unite: "€", mots: ["impot", "impots", "is", "impot sur les societes", "fiscalite"], an: (r) => abs(r.impot) },
  { cle: "benefice", libelle: "Bénéfice imposable", unite: "€", mots: ["benefice", "benefice imposable", "resultat fiscal"], an: (r) => num(r.beneficeImposable) },
  { cle: "patrimoine", libelle: "Patrimoine net", unite: "€", mots: ["patrimoine", "patrimoine net", "valeur nette"], an: (r) => num(r.patrimoineNet), auRevente: true },
  { cle: "gain", libelle: "Gain net cumulé", unite: "€", mots: ["gain", "gain net", "gain net cumule", "enrichissement", "richesse cumulee"], an: (r) => num(r.gainNetCumule), auRevente: true },
  { cle: "richesse", libelle: "Création de richesse", unite: "€", mots: ["creation de richesse", "richesse creee", "richesse"], global: (c) => num(c.indicateurs.creationRichesseBrute) },
  { cle: "tri", libelle: "TRI brut", unite: "%", mots: ["tri", "taux de rendement interne", "taux interne"], global: (c) => num(c.indicateurs.triBrut) },
  { cle: "multiple", libelle: "Multiple fonds propres", unite: "×", mots: ["multiple", "multiple fonds propres", "multiple sur l apport", "effet de levier", "levier"], global: (c) => num(c.indicateurs.multipleNetFondsPropres) },
  { cle: "prix_revient", libelle: "Prix de revient", unite: "€", mots: ["prix de revient", "cout total", "budget total", "budget", "cout de revient"], global: (c) => num(c.prixRevient) },
  { cle: "emprunt", libelle: "Montant emprunté", unite: "€", mots: ["emprunt", "montant emprunte", "montant du pret", "pret", "credit"], global: (c) => num(c.montantEmprunt) },
  { cle: "apport", libelle: "Apport", unite: "€", mots: ["apport", "fonds propres", "mise de depart"], global: (c) => num(c.indicateurs.apportInitial) },
  { cle: "droits", libelle: "Droits d'enregistrement", unite: "€", mots: ["droits", "droits d enregistrement", "frais de notaire", "notaire"], global: (c) => num(c.droitsEnregistrement) },
  { cle: "honoraires", libelle: "Honoraires Klocka", unite: "€", mots: ["honoraires klocka", "frais klocka", "fees klocka", "fees", "honoraires"], global: (c) => num(c.totalFraisKlocka) },
  { cle: "incentive", libelle: "Incentive Klocka", unite: "€", mots: ["incentive", "incentive klocka"], global: (c) => num(c.incentiveKlocka) },
  { cle: "prix_revente", libelle: "Prix de revente", unite: "€", mots: ["prix de revente", "prix de vente", "revente", "valeur de revente"], global: (c) => num(c.revente?.prixVenteFAI) },
  { cle: "net_vendeur", libelle: "Prix net vendeur", unite: "€", mots: ["net vendeur", "prix net vendeur", "prix de vente net", "prix net"], global: (c) => num(c.revente?.prixVenteNet) },
  { cle: "plus_value", libelle: "Plus-value", unite: "€", mots: ["plus value", "plusvalue"], global: (c) => num(c.indicateurs.plusValue) },
  { cle: "impot_pv", libelle: "Impôt sur la plus-value", unite: "€", mots: ["impot sur la plus value", "impot plus value", "impot de plus value"], global: (c) => num(c.indicateurs.impotPlusValue) },
  { cle: "recup_apport", libelle: "Apport récupéré", unite: "an", mots: ["recuperation de l apport", "apport recupere", "apport est recupere", "recuperer l apport", "retour sur apport", "recuperation apport"], global: (c) => c.indicateurs.anneeRecuperationApport },
];

const ORDINAUX = { premiere: 1, premier: 1, deuxieme: 2, seconde: 2, second: 2, troisieme: 3, quatrieme: 4, cinquieme: 5, sixieme: 6, septieme: 7, huitieme: 8, neuvieme: 9, dixieme: 10 };

/** Pure : l'année que dit la phrase normalisée : un nombre, « revente », « moyenne », ou null. */
export function anneeDite(t) {
  // « à la ligne 1 » vaut l'année 1 (26 déc. 2026, Jules : « le rendement à la ligne 1 »).
  const m = t.match(/\b(?:annee|an|ligne)\s?(\d{1,2})\b/) || t.match(/\b(\d{1,2})\s?(?:e|eme|er|ere|re)?\s(?:annee|an|ligne)\b/)
    || t.match(/\ba\s(\d{1,2})\s(?:ans?)\b/);
  if (m) return Number(m[1]);
  for (const [mot, n] of Object.entries(ORDINAUX)) if (new RegExp(`\\b${mot}\\s(?:annee|an|ligne)\\b`).test(t)) return n;
  if (/\b(?:a la revente|revente|derniere annee|fin de detention|a la sortie|sortie)\b/.test(t)) return "revente";
  if (/\b(?:moyen|moyenne|en moyenne|sur la duree)\b/.test(t)) return "moyenne";
  return null;
}

/** Pure : l'indicateur nommé (le mot le plus long trouvé), ou null. */
export function indicateurDit(t) {
  let meilleur = null, longueur = 0;
  const avecEspaces = ` ${t} `;
  for (const ind of INDICATEURS) {
    for (const mot of ind.mots) {
      if (mot.length > longueur && avecEspaces.includes(` ${mot} `)) { meilleur = ind; longueur = mot.length; }
    }
  }
  return meilleur;
}

/**
 * Pure : ce que le simulateur comprend d'une explication. { ok: true, indicateur, annee (nombre, "revente", "moyenne" ou
 * null), forme: "entoure" | "souligne", lecture } ou { ok: false, raison }.
 */
export function comprendreExplication(texte) {
  const t = normaliser(texte);
  if (!t) return { ok: false, raison: "Dites ce qu'elle affiche : « affiche le rendement en année 1 »." };
  if (/\brendement brut\b|\brentabilite brute\b/.test(t)) return { ok: false, raison: "Le simulateur calcule le rendement net, pas le brut : écrivez « rendement »." };
  // On retire « à la revente » avant de chercher l'indicateur, pour que « le rendement à la revente » reste le rendement.
  const sansRevente = t.replace(/\b(?:a la revente|de revente)\b/g, " ").replace(/\s+/g, " ").trim();
  const indicateur = (sansRevente !== t && indicateurDit(sansRevente)) || indicateurDit(t);
  if (!indicateur) return { ok: false, raison: "Pas compris : nommez un chiffre (rendement, cash-flow, TRI, capital restant dû, mensualité, plus-value…)." };
  let annee = anneeDite(t);
  if (typeof annee === "number" && (annee < 1 || annee > 40)) return { ok: false, raison: `L'année ${annee} n'existe pas dans le tableau.` };
  if (typeof annee === "number" && !indicateur.an) annee = null; // un chiffre d'ensemble n'a pas d'année : on la laisse
  const forme = /\bsoulign/.test(t) ? "souligne" : "entoure";
  // Une recherche : « les réglages pour un rendement de 7 % », « comment avoir 300 € de cash-flow par mois ».
  // « pour » seul ne suffit pas (« le cash-flow pour la première année ») : il faut une valeur dite, ou un mot de recherche.
  const cible = cibleDite(texte);
  if (RECHERCHE.test(t) || (/\bpour\b/.test(t) && cible != null)) {
    if (indicateur.unite === "an") return { ok: false, raison: "On ne cherche pas une année : nommez un chiffre (rendement, cash-flow, TRI…)." };
    // « positif », « négatif » sans valeur (26 déc. 2026, Jules : « pour que le cf en année 1 soit positif ») : on vise
    // juste au-dessus (ou au-dessous) de zéro, un euro ou un centième de point.
    const sens = cible == null && (/\bpositi(?:f|fs|ve|ves)\b|\bau dessus de (?:zero|0)\b/.test(t) ? 1 : /\bnegati(?:f|fs|ve|ves)\b|\ben dessous de (?:zero|0)\b/.test(t) ? -1 : 0);
    if (sens) {
      const pas = indicateur.unite === "%" ? 0.01 : indicateur.unite === "×" ? 0.01 : 1;
      const libelleCible = sens > 0 ? "positif" : "négatif";
      return { ok: true, indicateur, annee, forme, recherche: true, cible: sens * pas, libelleCible, lecture: lectureRecherche(indicateur, annee, sens * pas, libelleCible) };
    }
    return { ok: true, indicateur, annee, forme, recherche: true, cible, lecture: lectureRecherche(indicateur, annee, cible) };
  }
  return { ok: true, indicateur, annee, forme, lecture: lectureDe(indicateur, annee, forme) };
}

const RECHERCHE = /\b(?:pour (?:que|qu|avoir|atteindre|arriver|obtenir|faire)|comment|reglages?|parametres?|cherche[rz]?|trouver?|objectif|atteindre|viser|arriver a)\b/;

/** Pure : la valeur visée dans une phrase de recherche (« 7 % », « 300 € », « 6,5 », « 300 000 », « 50 k », « zéro »),
 *  hors des années (« en année 1 », « à 20 ans ») ; null si la phrase n'en dit pas. */
export function cibleDite(texte) {
  let s = String(texte || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’'`]/g, " ");
  s = s.replace(/(\d)[\s\u00a0\u202f](?=\d{3}\b)/g, "$1");
  s = s.replace(/\b(?:annee|an|ligne)s?\s?\d{1,2}\b/g, " ")
    .replace(/\b\d{1,2}\s?(?:e|eme|er|ere|re)?\s(?:annee|an|ligne)s?\b/g, " ")
    .replace(/\b(?:a|sur|en|pendant|de)\s\d{1,2}\s?ans?\b/g, " ");
  const m = s.match(/(-|moins\s)?(\d+(?:[.,]\d+)?)\s?(k|m)?(?![a-z])/);
  if (m) {
    const n = Number(m[2].replace(",", ".")) * (m[3] === "m" ? 1e6 : m[3] === "k" ? 1e3 : 1) * (m[1] ? -1 : 1);
    return Number.isFinite(n) ? n : null;
  }
  if (/\b(?:zero|equilibre|autofinance|autofinancement)\b/.test(s)) return 0;
  return null;
}

const cibleLue = (v, unite) => (unite === "%" ? `${String(v).replace(".", ",").replace("-", "−")} %` : unite === "×" ? `${String(v).replace(".", ",")}×` : `${signe(v)}${milliers(v)} €`);

function lectureRecherche(ind, annee, cible, libelleCible) {
  const q = quand(ind, annee);
  const nom = q ? `${ind.libelle}, ${q}` : ind.libelleGlobal || ind.libelle;
  if (libelleCible) return `${nom} · réglages pour qu'il soit ${libelleCible}`;
  return `${nom} · ${cible == null ? "réglages : ajoutez la valeur au bout" : `réglages pour ${cibleLue(cible, ind.unite)}`}`;
}

// Quand se lit le chiffre : une année du tableau (« année 5 », « à la revente »), ou null pour le chiffre d'ensemble.
function quand(ind, annee) {
  if (ind.an && typeof annee === "number") return `année ${annee}`;
  if (ind.an && annee === "revente") return "à la revente";
  if (ind.global) return null;
  return ind.auRevente ? "à la revente" : "année 1";
}

function lectureDe(ind, annee, forme) {
  const q = quand(ind, annee);
  const nom = q ? `${ind.libelle}, ${q}` : ind.libelleGlobal || ind.libelle;
  return `${nom} · ${forme === "souligne" ? "souligné" : "entouré"}`;
}

/** Pure : la commande tapée, retrouvée dans la liste. Une commande à numéro sert pour toutes les années : RDT1 définie,
 *  RDT5 donne l'année 5. { commande, comprise, annee } ou null. */
export function trouverCommande(saisie, commandes = []) {
  const code = codeCommande(saisie);
  if (!code) return null;
  for (const c of commandes) {
    if (codeCommande(c.commande) !== code) continue;
    const comprise = comprendreExplication(c.explication);
    return { commande: c, code, comprise, annee: comprise.ok ? comprise.annee : null };
  }
  // Une recherche dont la commande finit par sa valeur (R7, TRI12), ou sans valeur : le nombre tapé au bout devient la
  // valeur visée (R8, R6,5, TRI15).
  const dit = String(saisie || "").toUpperCase().replace(/\s+/g, "").match(/^(.*?[A-Z])(\d+(?:[.,]\d+)?)(K|M)?$/);
  if (dit) {
    for (const c of commandes) {
      const autre = codeCommande(c.commande).match(/^(.*?[A-Z])(\d+)$/);
      const comprise = comprendreExplication(c.explication);
      if (!comprise.ok || !comprise.recherche || comprise.libelleCible) continue;
      const prefixe = autre && (comprise.cible == null || Number(autre[2]) === Math.abs(comprise.cible)) ? autre[1] : codeCommande(c.commande);
      if (prefixe !== codeCommande(dit[1])) continue;
      const cible = Number(dit[2].replace(",", ".")) * (dit[3] === "M" ? 1e6 : dit[3] === "K" ? 1e3 : 1) * (comprise.cible < 0 ? -1 : 1);
      return { commande: c, code: `${prefixe}${dit[2]}${dit[3] || ""}`, comprise: { ...comprise, cible, lecture: lectureRecherche(comprise.indicateur, comprise.annee, cible) }, annee: comprise.annee };
    }
  }
  const m = code.match(/^(.*?[A-Z])(\d{1,2})$/);
  if (!m) return null;
  for (const c of commandes) {
    const autre = codeCommande(c.commande).match(/^(.*?[A-Z])(\d{1,2})$/);
    if (!autre || autre[1] !== m[1]) continue;
    const comprise = comprendreExplication(c.explication);
    if (!comprise.ok || typeof comprise.annee !== "number" || comprise.annee !== Number(autre[2])) continue;
    const annee = Number(m[2]);
    if (annee < 1 || annee > 40) return null;
    return { commande: c, code, comprise: { ...comprise, annee, lecture: lectureDe(comprise.indicateur, annee, comprise.forme) }, annee };
  }
  return null;
}

const signe = (n) => (n < 0 ? "−" : "");

/** Pure : le chiffre à afficher, d'après les calculs du simulateur. { libelle, nombre, unite, negatif } ou { erreur }. */
export function valeurCommande(comprise, calculs, { anneeRevente } = {}) {
  if (!comprise?.ok || !calculs?.tableauAnnuel) return { erreur: comprise?.raison || "Commande inconnue." };
  const ind = comprise.indicateur;
  const revente = Number(anneeRevente) || calculs.indicateurs?.nbAnnees || 20;
  const q = quand(ind, comprise.annee);
  let valeur, libelle;
  if (q) {
    const annee = typeof comprise.annee === "number" ? comprise.annee : q === "à la revente" ? revente : 1;
    const ligne = calculs.tableauAnnuel[annee];
    if (!ligne) return { erreur: `Le tableau s'arrête à l'année ${calculs.tableauAnnuel.length - 1}.` };
    const cumuls = new Map();
    calculs.tableauAnnuel.slice(1).reduce((s, r) => { const v = s + num(r.cashFlowAnnuel); cumuls.set(r.annee, v); return v; }, 0);
    valeur = ind.an(ligne, { cumul: (a) => cumuls.get(a) || 0 });
    libelle = `${ind.libelle}, ${q === "à la revente" ? `à la revente (année ${annee})` : `année ${annee}`}`;
  } else {
    valeur = ind.global(calculs);
    libelle = ind.libelleGlobal ? `${ind.libelleGlobal} sur ${revente} ans` : ind.libelle;
  }
  if (ind.unite === "an") {
    if (valeur == null) return { libelle, nombre: "jamais", unite: "", negatif: false };
    return { libelle, nombre: `année ${valeur}`, unite: "", negatif: false };
  }
  const v = Number(valeur) || 0;
  if (ind.unite === "%") return { libelle, nombre: decimal(v, 2).replace("-", "−"), unite: " %", negatif: v < 0, valeur: v };
  if (ind.unite === "×") return { libelle, nombre: v.toFixed(2).replace(".", ",").replace("-", "−"), unite: "×", negatif: v < 0, valeur: v };
  return { libelle, nombre: `${signe(v)}${milliers(v)}`, unite: " €", negatif: v < 0, valeur: v };
}
