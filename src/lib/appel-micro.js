// Le micro de l'assistant (2 déc. 2026, Jules : « exactement comme le mode appel, avec la carte et la suite de
// l'appel ») : un clic ouvre l'écran d'appel (AppelMicro), chargé par le Layout après le premier affichage. S'il n'est
// pas encore là, le geste attend et l'écran le reprend en arrivant.

export const EVT_APPEL_MICRO = "klocka:appel-micro";
let enAttente = false;

/** Ouvre l'écran d'appel et lance l'enregistrement. */
export function appelMicro() {
  if (typeof window === "undefined") return;
  if (!window.__klockaAppelMicroPret) enAttente = true;
  window.dispatchEvent(new CustomEvent(EVT_APPEL_MICRO));
}

/** Le geste resté en attente, rendu une seule fois. */
export const appelMicroEnAttente = () => { const x = enAttente; enAttente = false; return x; };
