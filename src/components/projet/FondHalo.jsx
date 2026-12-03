import React from "react";
import { alpha } from "@/design/jetons";

// Le fond des pages : une base unie et une seule lueur, à la couleur choisie dans Paramètres (l'accent).
//
// 3 déc. 2026 (Jules, sur deux captures : « le halo est trop présent ; une seule couleur, la couleur système qu'on a
// choisie », puis « voici le design que je veux ») : plus de nappe rose ni d'accent sombre. Une petite ellipse de
// l'accent collée en haut au centre : on n'en voit que la moitié basse, une tache douce d'environ 600 × 200 px qui
// s'éteint bien avant le titre de la page. Le reste de l'écran est la base unie.

// La base suit le thème : figée en dur, elle peignait une dalle presque noire
// derrière chaque page une fois le mode clair choisi.
export const FOND_BASE = "rgb(var(--k-fond-halo-rgb))";

const HALO = `radial-gradient(50% 50% at 50% 50%, ${alpha("menthe", 0.2)} 0%, ${alpha("menthe", 0.09)} 40%, ${alpha("menthe", 0.02)} 70%, transparent 100%)`;

/**
 * `remonte` (px) : le halo monté d'autant et son fondu raccourci d'autant, pour une page où il doit prendre moins de
 * place (la fiche, 1er déc. 2026, Jules : « ça prend trop de place, il faut le remonter »). 0 par défaut : inchangé.
 */
export default function FondHalo({ remonte = 0 }) {
  // Posé sur le viewport, pas dans la colonne de contenu : le halo doit passer
  // sous la barre latérale, sinon la nav translucide n'a rien à laisser voir et
  // le dégradé s'arrête net au bord du menu.
  return (
    <div aria-hidden="true" className="k-fond-halo pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div className="absolute inset-0" style={{ background: FOND_BASE }} />
      <div
        className="absolute left-1/2 -translate-x-1/2"
        style={{ top: -210 - remonte, width: 720, height: 420, background: HALO }}
      />
    </div>
  );
}
