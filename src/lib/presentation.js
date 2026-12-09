// Le mode présentation d'un projet (8 déc. 2026, Jules), gardé par l'onglet : les autres onglets restent ceux de l'équipe.
// Toutes les requêtes portent l'id du projet (src/lib/local-sdk), et le serveur répond comme à un client qui n'a que
// celui-là (server/mode-presentation.js). Lu une fois au chargement : entrer et sortir rechargent la page, pour qu'aucune
// donnée de l'équipe ne reste à l'écran ni en mémoire.
const CLE = "klocka_presentation";

function lire() {
  try {
    const p = JSON.parse(window.sessionStorage.getItem(CLE) || "null");
    return p?.id ? p : null;
  } catch {
    return null;
  }
}

/** { id, retour } du projet présenté dans cet onglet, ou null. */
export const PRESENTATION = typeof window === "undefined" ? null : lire();

// « Précédent » peut ressortir de la mémoire du navigateur une page de l'autre mode : elle se recharge dans le bon.
if (typeof window !== "undefined") {
  window.addEventListener("pageshow", (e) => {
    if (e.persisted && (lire()?.id || null) !== (PRESENTATION?.id || null)) window.location.reload();
  });
}

/** Ouvre la présentation sur la page du projet ; `retour` : l'adresse où revenir en quittant. */
export function presenter(id, adresse, retour = window.location.pathname + window.location.search) {
  window.sessionStorage.setItem(CLE, JSON.stringify({ id, retour }));
  window.location.assign(adresse);
}

export function quitterPresentation() {
  const retour = lire()?.retour || PRESENTATION?.retour || "/";
  window.sessionStorage.removeItem(CLE);
  window.location.replace(retour);
}
