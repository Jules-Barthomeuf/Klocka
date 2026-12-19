import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronLeft } from "lucide-react";
import ActionRonde from "@/components/prospection/ActionRonde";
import { RAISONS_PASSER } from "../../../server/prospection/file-relances-regles.js";

/*
 * « Passer » avec sa raison, en un geste (19 déc. 2026, Jules : « déjà envoyé, pas maintenant ou mauvais agent ; pas
 * maintenant demande une date ; c'est comme ça qu'on trouvera les erreurs de détection »). Le rond Passer ouvre trois
 * choix ; « Pas maintenant » propose quatre dates en un clic, ou une date au choix. Échap ou un clic dehors ferme.
 */

const jourLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
// Pas de relance le week-end : un samedi ou un dimanche devient le lundi (comme le serveur).
const ouvre = (d) => { const j = d.getDay(); if (j === 6) d.setDate(d.getDate() + 2); if (j === 0) d.setDate(d.getDate() + 1); return d; };
const dans = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ouvre(d); };
const lundiProchain = () => { const d = new Date(); d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7)); return d; };

export function MenuPasser({ onChoisir, onFermer }) {
  const ref = useRef(null);
  const [date, setDate] = useState(false);
  const [autre, setAutre] = useState("");
  useEffect(() => {
    const dehors = (e) => { if (!ref.current?.contains(e.target) && !e.target.closest?.("[data-passer]")) onFermer(); };
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    document.addEventListener("mousedown", dehors);
    document.addEventListener("keydown", echap);
    return () => { document.removeEventListener("mousedown", dehors); document.removeEventListener("keydown", echap); };
  }, [onFermer]);
  const choisir = (raison, jour = null) => { onFermer(); onChoisir(raison, jour); };
  const ligne = "rounded-[12px] px-3 py-2.5 text-left text-[15px] text-encre transition-colors hover:bg-ctl";
  const demain = jourLocal(dans(1));
  return (
    <div ref={ref} role="menu" aria-label="Pourquoi passer ?" className="absolute right-0 top-[84px] z-30 flex w-[250px] flex-col rounded-[18px] border border-card-border bg-panel-solid p-1.5 shadow-[0_18px_44px_rgb(0_0_0/0.5)] duration-150 animate-in fade-in-0">
      {!date ? (
        <>
          <span className="px-3 pb-1 pt-2 text-[12px] text-ardoise">Pourquoi passer ?</span>
          {RAISONS_PASSER.map(([cle, mot]) => (
            <button key={cle} type="button" role="menuitem" onClick={() => (cle === "pas_maintenant" ? setDate(true) : choisir(cle))} className={ligne} style={{ background: "transparent" }}>{mot}</button>
          ))}
        </>
      ) : (
        <>
          <button type="button" onClick={() => setDate(false)} className="flex items-center gap-1 px-2 pb-1 pt-2 text-[12px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
            <ChevronLeft className="h-3.5 w-3.5" />Revenir le
          </button>
          {[["Lundi", lundiProchain()], ["Dans une semaine", dans(7)], ["Dans deux semaines", dans(14)], ["Dans un mois", dans(30)]].map(([mot, d]) => (
            <button key={mot} type="button" role="menuitem" onClick={() => choisir("pas_maintenant", jourLocal(d))} className={`${ligne} flex items-center justify-between gap-3`} style={{ background: "transparent" }}>
              {mot}<span className="text-[13px] text-ardoise">{d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}</span>
            </button>
          ))}
          <form onSubmit={(e) => { e.preventDefault(); if (autre) choisir("pas_maintenant", autre); }} className="mt-1 flex items-center gap-2 border-t border-divider px-1.5 pb-1 pt-2.5">
            <input type="date" value={autre} min={demain} onChange={(e) => setAutre(e.target.value)} aria-label="Une autre date"
              className="h-9 min-w-0 flex-1 rounded-[10px] border-0 bg-relief px-2.5 text-[14px] text-encre outline-none [color-scheme:dark]" />
            <button type="submit" disabled={!autre} className="k-btn k-btn--secondaire h-9 px-3 text-[13.5px] disabled:opacity-40">OK</button>
          </form>
        </>
      )}
    </div>
  );
}

/** Le rond Passer et son menu de raisons. `ouvert` et `setOuvert` peuvent venir du parent (raccourci P). */
export default function BoutonPasser({ onChoisir, disabled = false, ouvert: ouvertParent = null, setOuvert: setOuvertParent = null }) {
  const [ouvertLocal, setOuvertLocal] = useState(false);
  const ouvert = ouvertParent ?? ouvertLocal;
  const setOuvert = setOuvertParent ?? setOuvertLocal;
  return (
    <div className="relative" data-passer>
      <ActionRonde icone={ArrowRight} mot="Passer" onClick={() => setOuvert(!ouvert)} pressed={ouvert} disabled={disabled} titre="Passer, en disant pourquoi (P)" />
      {ouvert && <MenuPasser onChoisir={onChoisir} onFermer={() => setOuvert(false)} />}
    </div>
  );
}
