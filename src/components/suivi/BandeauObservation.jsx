import React from "react";
import { createPortal } from "react-dom";
import { Eye } from "lucide-react";

// Le client prévenu qu'on regarde son écran (10 déc. 2026, Jules) : seulement si l'admin l'a coché dans Paramètres >
// Suivi (décoché par défaut). Une pilule en bas au centre, « Maxime regarde votre écran ».
export default function BandeauObservation({ noms = [] }) {
  if (!noms.length || typeof document === "undefined") return null;
  const qui = noms.length > 1 ? `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]} regardent votre écran` : `${noms[0]} regarde votre écran`;
  return createPortal(
    <div role="status" className="pointer-events-none fixed bottom-5 left-1/2 z-[70] -translate-x-1/2 duration-300 animate-in fade-in slide-in-from-bottom-2 max-md:bottom-24">
      <span className="inline-flex h-9 items-center gap-2 rounded-full border border-bord-doux bg-surface-pleine px-4 text-[13.5px] text-encre shadow-[0_10px_30px_rgb(0_0_0/0.18)]">
        <Eye className="h-4 w-4 text-ardoise" />{qui}
      </span>
    </div>,
    document.body,
  );
}
