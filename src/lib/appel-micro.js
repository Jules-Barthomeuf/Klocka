// Le micro de l'assistant (2 déc. 2026, Jules : « exactement comme le mode appel, avec la carte et la suite de
// l'appel ») : un clic ouvre l'écran d'appel (AppelMicro), chargé par le Layout après le premier affichage. S'il n'est
// pas encore là, le geste attend et l'écran le reprend en arrivant.
//
// Depuis le 20 déc. 2026, le portable le pilote aussi (« Enregistrer », puis « Terminer » : src/lib/telecommande-appel.js) :
// `sens` dit au serveur des rappels d'où vient l'appel, la fin se demande par EVT_APPEL_MICRO_FIN, et l'écran prévient
// par EVT_APPEL_MICRO_FINI quand l'enregistrement s'arrête, quelle qu'en soit la raison.

export const EVT_APPEL_MICRO = "klocka:appel-micro";
export const EVT_APPEL_MICRO_FIN = "klocka:appel-micro-fin";
export const EVT_APPEL_MICRO_FINI = "klocka:appel-micro-fini";
// Le micro est vraiment ouvert (22 déc. 2026) : la télécommande ne dit « enregistre » au portable qu'à ce moment-là.
export const EVT_APPEL_MICRO_ECOUTE = "klocka:appel-micro-ecoute";
let enAttente = null;

/** Ouvre l'écran d'appel et lance l'enregistrement. */
export function appelMicro({ sens = null } = {}) {
  if (typeof window === "undefined") return;
  if (!window.__klockaAppelMicroPret) enAttente = { sens };
  window.dispatchEvent(new CustomEvent(EVT_APPEL_MICRO, { detail: { sens } }));
}

/** Termine l'appel en cours, comme le bouton Raccrocher. */
export function terminerAppelMicro() {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(EVT_APPEL_MICRO_FIN));
}

/** Le geste resté en attente, rendu une seule fois ({ sens } ou null). */
export const appelMicroEnAttente = () => { const x = enAttente; enAttente = null; return x; };
