import { useSyncExternalStore } from "react";

// La taille du Klock du coin (21 déc. 2026, Jules : « qu'il soit plus gros, ou qu'on puisse personnaliser la taille »).
// 96 px au départ au lieu de 64 ; le choix de chacun est gardé dans le navigateur.

const CLE = "klocka.klock-taille.v1";
export const TAILLE_KLOCK = { min: 48, max: 200, pas: 4, depart: 96 };

/** Pure : une taille lue du navigateur, remise dans ses bornes. */
export function taillePropre(brut) {
  const n = Number(brut);
  return brut === null || brut === "" || !Number.isFinite(n) ? TAILLE_KLOCK.depart : Math.min(TAILLE_KLOCK.max, Math.max(TAILLE_KLOCK.min, Math.round(n)));
}

const abonnes = new Set();
const abonner = (f) => { abonnes.add(f); return () => abonnes.delete(f); };
let taille = null;
const lire = () => {
  if (taille === null) { try { taille = taillePropre(localStorage.getItem(CLE)); } catch { taille = TAILLE_KLOCK.depart; } }
  return taille;
};
const changer = (v) => {
  taille = taillePropre(v);
  try { localStorage.setItem(CLE, String(taille)); } catch { /* navigateur sans stockage */ }
  abonnes.forEach((f) => f());
};

export function useTailleKlock() {
  return [useSyncExternalStore(abonner, lire, () => TAILLE_KLOCK.depart), changer];
}
