// Les colonnes des tableaux de l'Analyse (16 déc. 2026, Jules : « un bouton Réglages à la place de Valider le bail : on
// règle comment les colonnes sont organisées dans le tableau, et on masque celles qu'on ne veut pas »).
// Un seul réglage pour tous les tableaux des pièces (Bail, Quittances, Copropriété, Diagnostics, PV d'AG, autres pièces),
// gardé dans ce navigateur. L'intitulé reste toujours affiché : sans lui, une ligne ne dit plus de quoi elle parle.
import React from "react";

export const COLONNES_ANALYSE = [
  { cle: "intitule", mot: "Intitulé", fixe: true },
  { cle: "valeur", mot: "Valeur" },
  { cle: "notes", mot: "Notes" },
  { cle: "sources", mot: "Sources" },
];
const CLES = COLONNES_ANALYSE.map((c) => c.cle);
const CLE_LOCALE = "klocka.colonnes-analyse";
// Le reste du réglage (même jour, Jules : « hyper personnaliser cette partie, choisir mon style de tableau et autres
// choses ») : le style, la densité, le texte entier ou sur deux lignes, le bandeau Notes et Sources.
export const STYLES_TABLEAU = [["raye", "Rayé"], ["filets", "Filets"], ["cartes", "Cartes"]];
export const DENSITES = [["aeree", "Aérée"], ["compacte", "Compacte"]];
// Par défaut, le style de la capture de Jules (28 déc. 2026 : « mettre de base ce style de tableau ») : une carte par ligne,
// l'intitulé, la source, le passage (notes), la valeur, le texte entier.
const DEFAUT = { ordre: ["intitule", "sources", "notes", "valeur"], masquees: [], style: "cartes", densite: "aeree", texte_entier: true, bandeau: true };

/** Pure : un réglage complet et sûr (clés connues, toutes présentes une fois, l'intitulé jamais masqué). */
export function reglagePropre(brut) {
  const ordre = Array.isArray(brut?.ordre) ? brut.ordre.filter((c, i, t) => CLES.includes(c) && t.indexOf(c) === i) : [];
  for (const c of CLES) if (!ordre.includes(c)) ordre.push(c);
  const masquees = Array.isArray(brut?.masquees) ? brut.masquees.filter((c) => CLES.includes(c) && c !== "intitule") : [];
  const style = STYLES_TABLEAU.some(([v]) => v === brut?.style) ? brut.style : DEFAUT.style;
  const densite = DENSITES.some(([v]) => v === brut?.densite) ? brut.densite : DEFAUT.densite;
  return { ordre, masquees: [...new Set(masquees)], style, densite, texte_entier: typeof brut?.texte_entier === "boolean" ? brut.texte_entier : DEFAUT.texte_entier, bandeau: brut?.bandeau !== false };
}

function lire() {
  try { return reglagePropre(JSON.parse(localStorage.getItem(CLE_LOCALE) || "null") || DEFAUT); } catch { return reglagePropre(DEFAUT); }
}

let reglage = lire();
const abonnes = new Set();
const sAbonner = (f) => { abonnes.add(f); return () => abonnes.delete(f); };

export function poserReglage(r) {
  reglage = reglagePropre(r);
  try { localStorage.setItem(CLE_LOCALE, JSON.stringify(reglage)); } catch { /* sans mémoire : vaut pour cette page */ }
  abonnes.forEach((f) => f());
}
export const reinitialiserReglage = () => poserReglage(DEFAUT);

/** Pure : l'ordre où `cle` prend la place de `vers` (glisser-déposer, de gauche à droite). */
export function ordreDeplace(ordre, cle, vers) {
  const i = ordre.indexOf(cle);
  const j = ordre.indexOf(vers);
  if (i < 0 || j < 0 || i === j) return ordre;
  const n = ordre.filter((c) => c !== cle);
  n.splice(j, 0, cle);
  return n;
}
/** Glisser une colonne sur une autre, depuis les Réglages ou l'en-tête du tableau. */
export const deplacerColonne = (cle, vers) => poserReglage({ ...reglage, ordre: ordreDeplace(reglage.ordre, cle, vers) });

/** Le réglage courant, qui suit chaque changement. */
export function useColonnesAnalyse() {
  return React.useSyncExternalStore(sAbonner, () => reglage);
}

/** Pure : les colonnes affichées, dans l'ordre choisi. */
export const colonnesVisibles = (r) => r.ordre.filter((c) => !r.masquees.includes(c));
