import React, { useEffect } from "react";
import { PRESENTATION, quitterPresentation } from "@/lib/presentation";

// La pilule du mode présentation (8 déc. 2026, Jules : « quitter le mode présentation en bas dans la notification
// flottante »), au dessin de celle de « Se connecter en tant que ». Ni nom de client ni nom de projet : elle se voit à l'écran partagé.
export default function BandeauPresentation() {
  const montre = !!PRESENTATION && window.self === window.top;
  // Cmd + clic ouvrirait un onglet neuf, qui est celui de l'équipe : pendant la présentation, les liens de l'application
  // s'ouvrent dans le même onglet.
  useEffect(() => {
    if (!montre) return undefined;
    const clic = (e) => {
      if (!(e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1)) return;
      const lien = e.target.closest?.("a[href]");
      if (!lien || lien.origin !== window.location.origin || lien.pathname.startsWith("/uploads")) return;
      e.preventDefault();
      e.stopPropagation();
      window.location.assign(lien.href);
    };
    document.addEventListener("click", clic, true);
    document.addEventListener("auxclick", clic, true);
    return () => { document.removeEventListener("click", clic, true); document.removeEventListener("auxclick", clic, true); };
  }, [montre]);
  if (!montre) return null;
  return (
    <div role="status" className="fixed bottom-4 left-1/2 z-[60] flex -translate-x-1/2 items-center gap-3 rounded-full border border-bord-vif bg-surface-pleine py-1.5 pl-4 pr-1.5 text-[13.5px] text-encre shadow-lg print:hidden max-md:bottom-[calc(env(safe-area-inset-bottom)+5rem)]">
      <span className="whitespace-nowrap">Mode présentation</span>
      <button type="button" onClick={quitterPresentation} className="h-8 whitespace-nowrap rounded-full border border-trait px-3 text-[13px] text-encre transition-colors hover:bg-encre/10" style={{ background: "transparent" }}>
        Quitter
      </button>
    </div>
  );
}
