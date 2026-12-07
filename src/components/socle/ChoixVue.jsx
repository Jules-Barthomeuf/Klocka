import React from "react";
import { Columns2, LayoutGrid, List } from "lucide-react";

// Les trois vues d'une page de liste, en icônes : Dossiers (6 déc. 2026) et Projets (7 déc. 2026, Jules : « organiser en
// grille, etc., comme dans Dossiers »).
const VUES = [["apercu", "Liste et aperçu", Columns2], ["cartes", "Vue cartes", LayoutGrid], ["liste", "Vue liste", List]];

export default function ChoixVue({ vue, onChoisir }) {
  return (
    <div className="k-seg k-seg--36 flex-none" role="radiogroup" aria-label="Affichage">
      {VUES.map(([id, mot, Icone]) => (
        <button key={id} type="button" role="radio" aria-checked={vue === id} aria-pressed={vue === id} onClick={() => onChoisir(id)} aria-label={mot} title={mot} className="!w-10 !justify-center !px-0">
          <Icone className="h-4 w-4" strokeWidth={1.8} />
        </button>
      ))}
    </div>
  );
}
