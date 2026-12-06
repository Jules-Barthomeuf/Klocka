import React from "react";
import { milliers, decimal } from "@/lib/chiffres";

// L'onglet Paramètres avancés devient les hypothèses du dossier (5 déc. 2026, Jules) : toutes les hypothèses par famille,
// chacune avec sa valeur, d'où elle vient (Saisi, un document de l'analyse, Fiche, Par défaut) et, si elle s'écarte de la
// valeur par défaut, laquelle c'était. Les lignes viennent de lignesHypotheses (src/lib/simulateur-analyses.js) ; les
// réglages qui n'ont pas de curseur (vacance, travaux, revalorisation, renégociation) suivent, sous « Réglages avancés ».

const ecrire = (v, unite) => {
  if (v === null || v === undefined || v === "") return "—";
  if (typeof v === "boolean") return v ? "Oui" : "Non";
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  if (unite === "€") return `${milliers(n)} €`;
  if (unite === "%") return `${decimal(n, 2)} %`;
  return `${decimal(n, 1)} ${unite}`;
};

function Source({ source }) {
  const saisi = source === "Saisi";
  const defaut = source === "Par défaut";
  return (
    <span className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[12px] ${defaut ? "text-ardoise" : "bg-ctl text-encre"}`}>
      {!defaut && <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: saisi ? "rgb(var(--k-couleur-rgb))" : "var(--k-ink)" }} />}
      {source}
    </span>
  );
}

export default function SimHypotheses({ groupes, children = null }) {
  const modifiees = groupes.flatMap((g) => g.lignes).filter((l) => l.source !== "Par défaut").length;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="m-0 font-titre text-[17px] font-medium leading-6 text-encre">Hypothèses du dossier</h2>
        <span className="text-[13px] text-ardoise">{modifiees} venue{modifiees > 1 ? "s" : ""} du dossier ou saisie{modifiees > 1 ? "s" : ""}, le reste par défaut</span>
      </div>
      <section aria-label="Hypothèses du dossier" className="overflow-hidden rounded-[24px]" style={{ background: "var(--k-panel)", border: "var(--k-card-border)" }}>
        {groupes.map((g, i) => (
          <div key={g.famille} className={i ? "border-t border-trait" : ""}>
            <p className="m-0 px-[22px] pb-1.5 pt-4 text-[13px] text-ardoise">{g.famille}</p>
            {g.lignes.map((l) => (
              <div key={l.cle} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 px-[22px] py-2.5 text-[14px] transition-colors hover:bg-encre/[0.03]">
                <span className="min-w-0 truncate text-encre">{l.libelle}</span>
                <span className="whitespace-nowrap text-right" style={{ fontVariantNumeric: "tabular-nums" }}>
                  <span className="font-titre text-[15px] text-encre">{ecrire(l.valeur, l.unite)}</span>
                  {l.modifie && l.defaut !== undefined && Number(l.defaut) !== 0 && <span className="ml-2 text-[12px] text-ardoise">défaut {ecrire(l.defaut, l.unite)}</span>}
                </span>
                <span className="flex w-[120px] justify-end"><Source source={l.source} /></span>
              </div>
            ))}
          </div>
        ))}
      </section>
      {children && (
        <>
          <div className="mt-3 px-1"><h2 className="m-0 font-titre text-[17px] font-medium leading-6 text-encre">Réglages avancés</h2></div>
          {children}
        </>
      )}
    </div>
  );
}
