import React from "react";

// Un chiffre du design system (refonte « tableau de bord », 4 déc. 2026, § 2) : le nombre en DM Sans, son unité en gris
// juste après, plus petite. `valeur` vient de src/lib/chiffres.js ({ nombre, unite }) ; sans valeur, un tiret gris.
// `taille` est celle du nombre en pixels ; `unite` celle de l'unité (par défaut la moitié, 11 px au moins) ;
// `interligne` et `espacement` suivent la maquette quand elle les donne.
export default function Chiffre({ valeur, taille = 30, unite = null, interligne = null, espacement = "-0.02em", className = "" }) {
  const style = { fontSize: taille, lineHeight: `${interligne ?? Math.round(taille * 1.14)}px`, letterSpacing: espacement };
  if (!valeur) return <span className={`k-nombre text-ardoise ${className}`} style={style}>—</span>;
  return (
    <span className={`k-nombre ${className}`} style={style}>
      {valeur.nombre}<span className="k-unite" style={unite ? { fontSize: unite } : undefined}>{valeur.unite}</span>
    </span>
  );
}
