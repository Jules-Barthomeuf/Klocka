// La liste de la page Dossiers, refonte « tableau de bord » (4 déc. 2026, Jules) : les dossiers en cartes de chiffres
// (prix demandé, loyer par an, rendement en filigrane), filtrés par un segmented Tous / Pré-analyse / Analyse / Proposé
// et triés au choix. Pur : le serveur filtre, compte et trie avec ces mêmes fonctions (routes/preanalyse.js).
import { etapeAuto } from "./dossiers-architecture.js";

/** Les groupes du segmented, dans l'ordre de l'écran. « Proposé » : le dossier a sa page client (Projet) ou plus loin. */
export const GROUPES = [
  { id: "preanalyse", label: "Pré-analyse" },
  { id: "analyse", label: "Analyse" },
  { id: "propose", label: "Proposé" },
];

/** Pure : le groupe d'un dossier de la liste. */
export function groupeDe(d) {
  const e = etapeAuto(d);
  if (e === "preanalyse") return "preanalyse";
  if (e === "analyse" || e === "video") return "analyse";
  return "propose";
}

/** Les tris de la maquette Dossiers (4 déc. 2026) : [valeur, libellé]. Prix, rendement et nom restent connus du serveur. */
export const TRIS = [
  ["activite", "Dernière activité"],
  ["etape", "Étape"],
  ["responsable", "Responsable"],
];

const ORDRE_GROUPE = { preanalyse: 0, analyse: 1, propose: 2 };

/** Pure : les responsables d'un dossier, par prénom (« Maxime », « Coralie »), sinon celui qui l'a créé. */
export function responsablesDe(d) {
  if (Array.isArray(d?.responsables) && d.responsables.length) return d.responsables.map(String);
  const r = String(d?.responsable || "").split("@")[0].split(/[.\s]/)[0];
  return r ? [r.charAt(0).toUpperCase() + r.slice(1)] : [];
}

const lot0 = (d) => (Array.isArray(d?.lots) ? d.lots[0] : null) || {};

/** Pure : le prix demandé (FAI) du premier lot, ou null. */
export const prixDe = (d) => (Number(lot0(d).prix_fai) > 0 ? Number(lot0(d).prix_fai) : null);

/** Pure : le loyer annuel HT HC du premier lot, ou null. */
export const loyerDe = (d) => (Number(lot0(d).loyer_annuel) > 0 ? Number(lot0(d).loyer_annuel) : null);

/** Pure : le rendement brut (loyer ÷ prix, en %), ou null. */
export function rendementDe(d) {
  const p = prixDe(d);
  const l = loyerDe(d);
  return p && l ? (l / p) * 100 : null;
}

/** Pure : la ville à montrer sur la carte. */
export const villeDe = (d) => lot0(d).ville || null;

/** Pure : l'adresse (rue) du premier lot, ou null. */
export const adresseDe = (d) => lot0(d).adresse || null;

/**
 * Pure : trie une copie de la liste. `activite` garde l'ordre reçu (le serveur range par dernière ouverture) ; les
 * autres tris mettent les dossiers sans valeur à la fin.
 */
export function trier(dossiers, tri = "activite") {
  const l = [...(dossiers || [])];
  // Le tri est stable : à étape ou responsable égal, l'ordre reçu (dernière activité) reste.
  if (tri === "etape") return l.sort((a, b) => ORDRE_GROUPE[groupeDe(a)] - ORDRE_GROUPE[groupeDe(b)]);
  if (tri === "responsable") {
    // Les dossiers sans responsable à la fin.
    const qui = (x) => responsablesDe(x)[0] || null;
    return l.sort((a, b) => (!qui(a) - !qui(b)) || (qui(a) ? qui(a).localeCompare(qui(b), "fr", { sensitivity: "base" }) : 0));
  }
  if (tri === "nom") return l.sort((a, b) => String(a.titre || "").localeCompare(String(b.titre || ""), "fr", { sensitivity: "base" }));
  const val = tri === "prix" ? prixDe : tri === "rendement" ? rendementDe : null;
  if (!val) return l;
  return l.sort((a, b) => (val(b) ?? -Infinity) - (val(a) ?? -Infinity));
}

/** Pure : le nombre de dossiers par groupe, et le total. */
export function compterGroupes(dossiers) {
  const n = { tous: 0, preanalyse: 0, analyse: 0, propose: 0 };
  for (const d of dossiers || []) { n.tous += 1; n[groupeDe(d)] += 1; }
  return n;
}
