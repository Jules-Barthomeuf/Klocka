// Les données d'essai de la Prospection, sur le poste de développement seulement (jamais en ligne) ; `?tetes=non` les
// retire. Les têtes des recherches clients sont parties avec elles (8 déc. 2026, Jules). Rien n'est écrit.

/** Vrai en local, sauf `?tetes=non`. */
export function tetesEssai() {
  if (!import.meta.env?.DEV || typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("tetes") !== "non";
}

const plus = (jour, n) => { const d = new Date(`${jour}T12:00:00Z`); for (let i = 0; i < n; i++) do d.setUTCDate(d.getUTCDate() + 1); while ([0, 6].includes(d.getUTCDay())); return d.toISOString().slice(0, 10); };
/**
 * Des relances d'exemple pour les jours d'après (7 déc. 2026, Jules : « je ne vois pas Demain et l'autre tableau ») : en
 * local seulement, quand la base du poste n'en a pas. `jour` : aujourd'hui. Rien n'est écrit, rien ne s'ouvre.
 */
export const relancesEssai = (jour) => (tetesEssai() && jour ? Array.from({ length: 10 }, (_, k) => ({ cle: `exemple-${k}`, nom: `Exemple ${k + 1}`, agence: null, agence_id: null, prevu: plus(jour, k < 5 ? 1 : 2) })) : []);
