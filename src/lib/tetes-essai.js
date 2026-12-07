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

const plus = (jour, n) => { const d = new Date(`${jour}T12:00:00Z`); for (let i = 0; i < n; i++) do d.setUTCDate(d.getUTCDate() + 1); while ([0, 6].includes(d.getUTCDay())); return d.toISOString().slice(0, 10); };
/**
 * Des relances d'exemple pour les jours d'après (7 déc. 2026, Jules : « je ne vois pas Demain et l'autre tableau ») : en
 * local seulement, quand la base du poste n'en a pas. `jour` : aujourd'hui. Rien n'est écrit, rien ne s'ouvre.
 */
export const relancesEssai = (jour) => (tetesEssai() && jour ? Array.from({ length: 10 }, (_, k) => ({ cle: `exemple-${k}`, nom: `Exemple ${k + 1}`, agence: null, agence_id: null, prevu: plus(jour, k < 5 ? 1 : 2) })) : []);
