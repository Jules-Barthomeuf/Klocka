// Les têtes d'essai (4 déc. 2026, Jules : « je veux juste voir comment ça ferait ; en local, et en ligne il y aura les bonnes
// photos ») : des photos de test (public/essai/clients, ignoré par git) sur les recherches clients et les relances du jour
// sans photo, sur le poste de développement seulement (jamais dans la version en ligne) ; `?tetes=non` les retire.
// Rien n'est écrit : elles ne vivent qu'à l'écran.

/** Vrai en local, sauf `?tetes=non`. */
export function tetesEssai() {
  if (!import.meta.env?.DEV || typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("tetes") !== "non";
}

/** La k-ième tête d'essai (huit en boucle). */
export const teteEssai = (k) => `/essai/clients/${(k % 8) + 1}.png`;
