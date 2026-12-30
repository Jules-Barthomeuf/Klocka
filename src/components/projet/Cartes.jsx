import React from "react";

// Le registre de la page projet (maquette du 28 septembre 2026) : des cartes
// à peine bordées sur le fond du thème, un titre d'onglet à 28 px avec son
// contexte en gris à côté, des pastilles pour les écarts. Tous les onglets
// s'en servent, pour que Bien, Locataire ou Copropriété se lisent comme Marché.

/** Le titre d'un onglet : le nom, le contexte en gris, la source à droite. */
export function EnTeteOnglet({ titre, contexte = null, source = null, className = "mb-5" }) {
  return (
    <div className={`${className} flex flex-wrap items-baseline justify-between gap-3`}>
      <div className="flex flex-wrap items-baseline gap-3.5">
        <h2 className="m-0 text-[28px] max-md:text-[24px] font-medium tracking-[-0.01em] text-encre">{titre}</h2>
        {contexte && <span className="text-[14px] text-ardoise">{contexte}</span>}
      </div>
      {source && <span className="text-[12px] text-ardoise">{source}</span>}
    </div>
  );
}

/** Une carte, au registre de l'onglet Marché : voir .k-carte dans index.css. */
export function Carte({ children, className = "", grille = true }) {
  return <div className={`k-carte ${grille ? "" : "sans-grille "}${className}`}>{children}</div>;
}

/**
 * Une carte nommée, au registre de l'onglet Marché (29 déc. 2026, Jules : « applique le même style de cartes partout ») :
 * le nom hors de la carte, en haut à gauche, à 16 px, son info à côté, ce qui le précise à droite (un bouton, une
 * source) ; la carte serrée, 16 px de marge intérieure. `classeCarte` va sur la carte, `className` sur l'ensemble.
 */
export function CarteNommee({ nom = null, info = null, droite = null, grille = true, className = "", classeCarte = "", children }) {
  return (
    <div className={`flex min-w-0 flex-col gap-2.5 ${className}`}>
      {(nom || droite) && (
        <div className="flex min-h-6 min-w-0 items-center gap-1.5 px-1">
          {nom && <span className="min-w-0 truncate text-[16px] font-medium text-encre">{nom}</span>}
          {info}
          {droite && <span className="ml-auto flex flex-none items-center gap-1.5">{droite}</span>}
        </div>
      )}
      <div className={`k-carte min-w-0 flex-1 p-4 ${grille ? "" : "sans-grille "}${classeCarte}`}>{children}</div>
    </div>
  );
}

/** Le nom d'une partie faite de plusieurs cartes, au pas du nom d'une carte (CarteNommee). */
export function NomCarte({ children, droite = null, className = "mb-2.5" }) {
  return (
    <div className={`flex min-h-6 min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 px-1 ${className}`}>
      <span className="min-w-0 text-[16px] font-medium text-encre">{children}</span>
      {droite && <span className="text-[13px] text-ardoise">{droite}</span>}
    </div>
  );
}

/** Le titre d'une carte, et sa ligne d'explication en dessous. */
export function TitreCarte({ titre, sous = null, droite = null }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-[16px] font-medium text-encre">{titre}</span>
        {sous && <span className="text-[13px] text-ardoise">{sous}</span>}
      </div>
      {droite}
    </div>
  );
}

/** Un chiffre dans une carte : l'intitulé au-dessus, la valeur en grand. */
export function Chiffre({ label, valeur, unite = null, accent = false, children = null }) {
  return (
    <div className="flex flex-col gap-2.5">
      <span className="text-[13px] text-ardoise">{label}</span>
      <div className="flex items-baseline gap-1.5" style={{ fontVariantNumeric: "tabular-nums" }}>
        <span className={`text-[32px] max-md:text-[26px] font-medium tracking-[-0.02em] ${accent ? "text-menthe" : "text-encre"}`}>{valeur}</span>
        {unite && <span className="text-[14px] text-ardoise">{unite}</span>}
      </div>
      {children}
    </div>
  );
}

/** Une pastille d'écart : verte quand ça monte, rouge quand ça baisse. */
export function Pastille({ children, ton = "menthe" }) {
  const couleurs = ton === "alerte" ? "bg-alerte/[0.14] text-alerte" : ton === "neutre" ? "bg-relief text-craie" : "bg-menthe/[0.14] text-menthe";
  return (
    <span className={`inline-flex h-6 items-center whitespace-nowrap rounded-full px-2.5 text-[12px] font-medium ${couleurs}`} style={{ fontVariantNumeric: "tabular-nums" }}>
      {children}
    </span>
  );
}

/** Une rangée de cellules dans une seule carte, séparées par un filet. */
export function RangeeCarte({ cellules }) {
  const liste = (cellules || []).filter(Boolean);
  if (!liste.length) return null;
  return (
    <Carte className="flex flex-wrap overflow-hidden">
      {liste.map((c, i) => (
        <div key={i} className={`flex-[1_1_240px] p-4 ${i > 0 ? "border-l border-trait max-md:border-l-0 max-md:border-t" : ""}`}>{c}</div>
      ))}
    </Carte>
  );
}
