import { useEffect } from "react";

// Le moment où une page peut servir (29 déc. 2026, Jules) : sa liste est à l'écran, même si une relecture est encore en
// route. Le chronomètre (NavigationTracker) l'envoie à côté du temps « à jour ». Une page qui ne le dit pas compte son
// temps « à jour » pour les deux : le chiffre ne s'embellit pas tout seul.
let dernier = null;

/** À appeler par la page ; `prete` : ce qu'on vient y chercher est affiché. */
export function usePageUtilisable(prete) {
  useEffect(() => {
    if (!prete) return undefined;
    const r = requestAnimationFrame(() => { dernier = { chemin: window.location.pathname, t: performance.now() }; });
    return () => cancelAnimationFrame(r);
  }, [prete]);
}

/** Les millisecondes entre `debut` et le moment où cette page a pu servir ; null si elle ne l'a pas dit. */
export function tempsUtilisable(chemin, debut) {
  return dernier && dernier.chemin === chemin && dernier.t >= debut ? Math.round(dernier.t - debut) : null;
}
