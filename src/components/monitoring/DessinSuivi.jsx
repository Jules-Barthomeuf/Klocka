import React from "react";

// Le dessin du Suivi (6 déc. 2026, Jules : « redesigne toute la partie Suivi, au design du simulateur et de l'analyse
// d'un dossier, juste en clair comme en sombre »). Les briques communes aux pages Usage, Appels, Extension, Statistiques
// et Simulateur, reprises des écrans de référence plutôt qu'inventées :
// - les filtres et segments en pastilles rondes séparées, comme Graphiques / Revente / Négociation du simulateur ;
// - les chiffres clés en petites cartes `k-kpi-carte`, comme les indicateurs du simulateur (KpiTraits, SimKpiRow.jsx) ;
// - les titres de section en DM Sans 17 px medium, comme Budget total ou Tableau annuel détaillé ;
// - les tableaux au dessin de `TableauAnalyse` (AnalysePieces.jsx) : sans carte ni contour, un filet `divider` entre les
//   lignes, en-têtes en `ardoise`, survol `encre/0.05`.

/**
 * À poser sur la racine d'une page du Suivi : en clair, les filets des tableaux au gris du rail des curseurs (`border`),
 * comme le simulateur du dossier (`.k-sim-nu`, 6 déc. 2026) ; `trait` s'efface sur le fond clair. En sombre, rien ne change.
 */
export const PAGE_SUIVI = "[[data-theme=clair]_&]:[--k-divider:var(--k-border)]";

/** Le titre d'une section du Suivi. */
export const TITRE_SECTION = "m-0 font-titre text-[17px] font-medium leading-6 text-encre";

/** Un tableau du Suivi : les classes de l'en-tête, des cellules et des lignes. */
export const TABLEAU = {
  table: "w-full border-collapse",
  th: "px-2 py-2.5 text-[13px] font-normal leading-5 text-ardoise",
  ligne: "border-t border-divider transition-colors hover:bg-encre/[0.05]",
  td: "px-2 py-2.5 text-[14px] leading-[22px] tabular-nums text-encre",
};

/**
 * Les filtres d'une page (période, vue, personne) en pastilles rondes séparées de 6 px, la choisie sur `seg-on`.
 * Même interface que `Filtres` (mandataire/elements.jsx) : `options` = [[valeur, mot, nombre?, teinte?]].
 */
export function FiltresSuivi({ options, valeur, onChange, label = "Filtres", className = "" }) {
  return (
    <div role="group" aria-label={label} className={`flex max-w-full flex-wrap gap-1.5 ${className}`}>
      {options.map(([v, mot, n, teinte]) => (
        <button key={String(v)} type="button" onClick={() => onChange(v)} aria-pressed={valeur === v}
          className="k-pastille-ronde k-pastille-ronde--texte max-md:h-10">
          {teinte && <span aria-hidden className="inline-block h-2 w-2 flex-none rounded-full" style={{ background: teinte }} />}
          {mot}{n != null && <span className="tabular-nums text-ardoise">{n}</span>}
        </button>
      ))}
    </div>
  );
}

/**
 * Un chiffre clé, au dessin des indicateurs du simulateur : petite carte `k-kpi-carte` arrondie à 14 px, libellé en
 * `ardoise` 14 px, chiffre en DM Sans 26 px, une ligne d'explication en 12,5 px. `children` se pose dessous (une courbe).
 * Avec `onClick`, la carte se choisit : la choisie prend un voile plus fort (`aria-pressed`).
 */
export function ChiffreCle({ libelle, valeur, note = null, children = null, onClick = null, actif = false, title, className = "" }) {
  const contenu = (
    <>
      <span className="block truncate text-[14px] leading-5 text-ardoise">{libelle}</span>
      <span className="mt-1 block whitespace-nowrap font-titre text-[26px] leading-8 tracking-[-0.02em] text-encre" style={{ fontVariantNumeric: "tabular-nums" }}>{valeur}</span>
      {note != null && note !== "" && <span className="mt-1 block truncate text-[12.5px] leading-[18px] text-ardoise">{note}</span>}
      {children}
    </>
  );
  const base = `k-kpi-carte block min-w-0 rounded-[14px] pb-2.5 pl-3.5 pr-3 pt-2 text-left ${className}`;
  if (!onClick) return <div className={base} title={title}>{contenu}</div>;
  // Un bouton : les fonds en `!` pour passer devant la règle des boutons ; la choisie, le voile de la ligne allumée.
  return (
    <button type="button" onClick={onClick} aria-pressed={actif} title={title}
      className={`${base} border-0 ${actif ? "!bg-encre/[0.08]" : "!bg-encre/[0.03] hover:!bg-encre/[0.05]"}`}>
      {contenu}
    </button>
  );
}
