import React from "react";
import { ChevronRight } from "lucide-react";
import { Switch } from "@/components/ui/switch";

// Les briques des Paramètres, refaits le 25 nov. 2026 (Jules : « redesign la page Paramètres, je ne l'aime pas ») :
// une colonne de lecture, des groupes titrés au-dessus d'une carte, une ligne par réglage (son nom et sa note à gauche,
// le geste à droite). Plus d'étiquette en capitales qui répète l'onglet, plus de carte pleine largeur.
// Au dessin du simulateur depuis le 6 déc. 2026 (Jules : « redesigne la partie Feedback et Mon profil ») : le titre en
// DM Sans 17, la carte celle du panneau des champs (`k-sim-carte`, blanche en clair), des filets `divider` entre les
// lignes, l'interrupteur `.k-interrupteur`, les boutons en verre.

/** La carte d'un groupe : celle du panneau des champs du simulateur (SimControlRail, `CARTE_SECTION`). */
export const CARTE = "k-sim-carte overflow-hidden rounded-[18px] bg-encre/[0.055] shadow-[inset_0_0_0_1px_rgb(var(--k-encre-rgb)/0.06)]";

/** Un groupe : le titre et sa note au-dessus, les lignes dans une carte (`nu` : l'enfant porte sa carte). */
export function Groupe({ titre, note = null, action = null, nu = false, children, className = "" }) {
  return (
    <div className={`flex flex-col gap-3 ${className}`}>
      {(titre || action) && (
        <div className="flex items-end justify-between gap-4 px-1">
          <div className="min-w-0">
            {titre && <h2 className="m-0 font-titre text-[17px] font-medium leading-6 text-encre">{titre}</h2>}
            {note && <p className="m-0 mt-0.5 text-[13.5px] leading-[1.5] text-ardoise [text-wrap:pretty]">{note}</p>}
          </div>
          {action}
        </div>
      )}
      {nu ? children : <div className={`${CARTE} divide-y divide-divider`}>{children}</div>}
    </div>
  );
}

/**
 * Une ligne de réglage. `pile` : le geste passe sous le nom (un champ long, une liste de pastilles) ; `onClick` : toute
 * la ligne mène ailleurs, un chevron le dit.
 */
export function Rangee({ titre, note = null, pile = false, onClick = null, children = null }) {
  const corps = (
    <>
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[15px] leading-[22px] text-encre">{titre}</p>
        {note && <p className="m-0 mt-0.5 text-[13.5px] leading-[1.5] text-ardoise [text-wrap:pretty]">{note}</p>}
      </div>
      {children != null && <div className={pile ? "w-full min-w-0" : "flex min-w-0 flex-none items-center gap-2"}>{children}</div>}
      {onClick && <ChevronRight className="h-4 w-4 flex-none text-ardoise transition-transform group-hover:translate-x-0.5" />}
    </>
  );
  const classe = `flex min-h-[60px] gap-x-6 gap-y-3 px-5 py-[15px] ${pile ? "flex-col" : "items-center max-md:flex-wrap"}`;
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={`group w-full rounded-none border-0 bg-transparent text-left transition-colors hover:bg-encre/[0.05] ${classe}`}>
        {corps}
      </button>
    );
  }
  return <div className={classe}>{corps}</div>;
}

/** L'interrupteur des Paramètres : celui du panneau du simulateur (`.k-interrupteur`, ToggleRow de SimControlRail). */
export function Interrupteur({ actif, onChange, label }) {
  return <Switch checked={!!actif} onCheckedChange={(v) => onChange(!!v)} aria-label={label} className="k-interrupteur" />;
}

/**
 * Le bouton secondaire d'une ligne, 14 px medium, au fond `ctl` des pastilles du simulateur : posé dans une carte
 * blanche en clair, le verre de la recherche (blanc lui aussi) ne se voyait plus.
 */
export const BOUTON_LIGNE = "k-btn !h-8 flex-none bg-ctl !px-3.5 !text-[14px] font-medium text-encre hover:bg-encre/[0.1] disabled:opacity-50";

/** Le bouton principal d'une ligne. */
export const BOUTON_PRINCIPAL = "k-btn k-btn--principal !h-8 flex-none !px-3.5 !text-[14px] font-medium disabled:opacity-50";
