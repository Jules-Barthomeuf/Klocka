import React from "react";
import { Link } from "react-router-dom";

// La navigation du module Relation (19 déc. 2026, Jules : version E de /PlancheOngletsRelation) : Prospection et
// Relances en onglets soulignés, posés sur le filet de la ligne de titre ; dans Relances, Appels, Mails et Fiches
// promises sur la même ligne, à droite après un trait, le choix sur fond relief. La ligne qui les porte met le filet
// (border-b border-trait) ; les onglets s'étirent jusqu'en bas pour que leur soulignement se pose dessus.
const VUES = [["prospection", "Prospection", "/Prospection"], ["relances", "Relances", "/Relances"]];
const MODES_RELANCES = [["appels", "Appels"], ["mails", "Mails"], ["promesses", "Fiches promises"]];

export default function OngletsRelation({ ici, mode = null, onChoisir = null, style = undefined }) {
  return (
    <>
      <nav aria-label="Agents" style={style} className="flex flex-none gap-7 self-stretch">
        {VUES.map(([cle, mot, lien]) => {
          const actif = cle === ici;
          const classe = `-mb-px flex items-end border-b-2 px-0.5 pb-3 text-[20px] leading-tight no-underline ${actif ? "border-encre text-encre" : "border-transparent text-ardoise hover:text-encre"}`;
          return actif
            ? <h1 key={cle} aria-current="page" className={`m-0 font-normal ${classe}`}>{mot}</h1>
            : <Link key={cle} to={lien} className={classe}>{mot}</Link>;
        })}
      </nav>
      {ici === "relances" && onChoisir && (
        <div className="mb-2 flex max-w-full items-center gap-1 self-end overflow-x-auto md:border-l md:border-trait md:pl-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Relances">
          {MODES_RELANCES.map(([m, mot]) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => onChoisir(m)}
              className={`flex-none rounded-full px-3 py-1 text-[14px] ${mode === m ? "bg-relief text-encre" : "text-ardoise hover:text-encre"}`}
              style={mode === m ? undefined : { background: "transparent" }}>{mot}</button>
          ))}
        </div>
      )}
    </>
  );
}
