// Le pouls du plateau (13 déc. 2026, server/plateau.js) : toutes les 45 s tant que l'onglet est visible, la page ouverte et,
// quand un écran le dit, ce que la personne fait (« est en train de passer un appel avec … à Nancy »). L'équipe seulement.
// Un écran déclare son activité par useActivite(texte) ; null la retire.

import { useEffect } from "react";
import { base44 } from "@/api/base44Client";

const RYTHME_MS = 45000;
let activite = null;
let minuteur = null;
let page = null;

function envoyer() {
  if (typeof document === "undefined" || document.visibilityState !== "visible" || !page) return;
  base44.request("POST", "/api/plateau/pouls", { body: { page, url: window.location.href, activite } }).catch(() => {});
}

/** Lance le pouls (une fois par onglet) et dit la page ouverte. */
export function poulsDePage(nom) {
  page = nom;
  envoyer();
  if (minuteur) return;
  minuteur = setInterval(envoyer, RYTHME_MS);
  document.addEventListener("visibilitychange", envoyer);
}

/** Ce que fait la personne, dit par l'écran ; null quand c'est fini. */
export function declarerActivite(texte) {
  const t = texte ? String(texte).trim().slice(0, 160) : null;
  if (t === activite) return;
  activite = t;
  envoyer();
}

/** L'écran dit ce que fait la personne tant qu'il est là. */
export function useActivite(texte) {
  useEffect(() => {
    declarerActivite(texte);
    return () => declarerActivite(null);
  }, [texte]);
}
