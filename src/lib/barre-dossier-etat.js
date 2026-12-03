import { useSyncExternalStore } from "react";

// Ce que montre la barre du dossier (src/lib/barre-dossier.js), tenu hors des pages (1er déc. 2026, Jules : « il faut que
// ce soit smooth ») : la barre vit dans le Layout, qui reste monté d'une page à l'autre ; la page du dossier et celle du
// projet lui disent où l'on est. Elle ne disparaît donc jamais en passant du dossier au projet, et l'étape cliquée
// s'allume tout de suite, sans attendre la page suivante.
//
// Les données (étape, étapes faites, parties de l'Analyse) déclenchent un nouveau rendu de la barre quand elles changent ;
// les gestes (aller à une étape, ouvrir une partie, l'assistant) sont gardés à part, sans rendu.

// `actif` : une page à la barre est montée (le dossier ou le projet d'un dossier) ; `dealId` et `projetId` disent lesquels,
// pour que le Layout ne montre la barre que sur eux.
let etat = { actif: false, dealId: null, projetId: null, vue: null, faites: [], groupes: [], partie: null, occupe: false, iaOuverte: false, ia: false };
let signature = JSON.stringify(etat);
const abonnes = new Set();
const gestes = { onAller: null, onPartie: null, onIA: null };

/** La page dit où l'on est. Seules les données qui changent redessinent la barre. */
export function publierBarre(donnees, nouveauxGestes = null) {
  if (nouveauxGestes) Object.assign(gestes, nouveauxGestes);
  const suivant = { ...etat, ...donnees };
  const s = JSON.stringify(suivant);
  if (s === signature) return;
  etat = suivant;
  signature = s;
  abonnes.forEach((f) => f());
}

export const gestesBarre = gestes;

/** Ce que la barre montre en ce moment, lu sans s'abonner (le projet : les parties sont-elles celles de son dossier ?). */
export const etatBarre = () => etat;

// En quittant une page à la barre, on attend un peu avant de dire qu'il n'y en a plus : la page suivante (du dossier au
// projet) la reprend sans qu'elle disparaisse entre les deux.
let sortie = null;
export function entrerBarre(donnees) {
  clearTimeout(sortie);
  publierBarre({ ...donnees, actif: true });
}
export function quitterBarre() {
  clearTimeout(sortie);
  sortie = setTimeout(() => publierBarre({ actif: false }), 1500);
}

export function useEtatBarre() {
  return useSyncExternalStore((f) => { abonnes.add(f); return () => abonnes.delete(f); }, () => etat);
}
