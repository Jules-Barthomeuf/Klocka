import React from "react";
import { useNavigate } from "react-router-dom";
import { Mic, NotepadText } from "lucide-react";
import { createPageUrl } from "@/utils";
import { appelMicro } from "@/lib/appel-micro";
import { usePanneauEpingle } from "@/components/dashboard/CadreEpingle";

// Les boutons ronds en verre de 44 px de l'en-tête des pages de la refonte (4 déc. 2026) : Dossiers, Projets.
export const CLASSE_ICONE = "k-btn k-btn--verre k-btn--rond relative flex-none text-encre";

/** Dicter une note à l'assistant. */
export function BoutonMicro() {
  return (
    <button type="button" onClick={appelMicro} aria-label="Dicter une note" title="Dicter une note à l'assistant" className={CLASSE_ICONE}>
      <Mic className="h-[18px] w-[18px]" strokeWidth={1.7} />
    </button>
  );
}

/** Notes (maquette Dossiers, 4 déc. 2026) : ouvre la Note de l'assistant, épinglée à droite de sa page. */
export function BoutonNotes() {
  const [, choisir] = usePanneauEpingle();
  const naviguer = useNavigate();
  return (
    <button type="button" onClick={() => { choisir("brouillon"); naviguer(createPageUrl("Dashboard")); }} className={CLASSE_ICONE} aria-label="Notes" title="Ouvrir mes notes">
      <NotepadText className="h-[18px] w-[18px]" strokeWidth={1.7} />
    </button>
  );
}
