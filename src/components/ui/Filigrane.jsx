import React from "react";

/** Le grand chiffre en filigrane d'une carte, en dégradé qui s'efface vers le bas (--k-ghost-grad). Né dans le mode appel
 *  (le rang de l'agence), repris par la carte d'un agent du Dashboard (17 déc. 2026). */
export function Filigrane({ children, className = "", style = null }) {
  if (children == null || children === "") return null;
  return (
    <span aria-hidden="true" className={`pointer-events-none absolute z-0 select-none whitespace-nowrap font-titre font-medium leading-none tracking-[-0.06em] ${className}`}
      style={{ backgroundImage: "var(--k-ghost-grad)", WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent", ...style }}>
      {children}
    </span>
  );
}
