import React from "react";

// Les briques de la page Coûts IA (6 déc. 2026, au dessin du Simulateur et de l'Analyse d'un dossier), partagées par la
// facture (pages/CoutsIA.jsx) et ses prévisions (PrevisionsCouts.jsx).

export const nombreFr = (n, d = 2) => new Intl.NumberFormat("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }).format(n || 0);
export const dollars = (n) => (n == null ? "—" : `${nombreFr(n)} $`);
export const jourCourt = (iso) => new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
export const jourMois = (iso) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
export const moisEn = (iso) => new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: "UTC" }).format(new Date(`${iso}T12:00:00Z`));
export const Majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);

/** Un montant, l'unité plus petite en `ardoise` (comme l'euro des tableaux du Simulateur). */
export function Somme({ valeur, unite = "$", petite = "text-[11px]", decimales = 2 }) {
  if (valeur == null) return <span className="text-brume">—</span>;
  return (
    <span className="whitespace-nowrap tabular-nums">
      {nombreFr(valeur, decimales)}<span className={`${petite} text-ardoise`}> {unite}</span>
    </span>
  );
}

/** Un chiffre clé, au dessin des indicateurs du Simulateur (SimKpiRow, `KpiTraits`). */
export function Kpi({ libelle, valeur, sous, decimales = 2 }) {
  return (
    <div className="k-kpi-carte min-w-0 rounded-[14px] pb-2.5 pl-3.5 pr-2 pt-1.5">
      <div className="truncate text-[14px] leading-[20px] text-ardoise">{libelle}</div>
      <div className="mt-1 whitespace-nowrap font-titre text-[26px] leading-[32px] tracking-[-0.02em] text-encre">
        <Somme valeur={valeur} petite="text-[14px]" decimales={decimales} />
      </div>
      {sous && <div className="mt-1 text-[12.5px] leading-[18px] text-ardoise">{sous}</div>}
    </div>
  );
}

/** Un titre de section, au dessin de « Budget total » et « Tableau annuel détaillé ». */
export function TitreSection({ titre, droite = null }) {
  return (
    <div className="flex items-baseline justify-between gap-3 px-1 pb-2">
      <h2 className="m-0 font-titre text-[17px] font-medium leading-6 text-encre">{titre}</h2>
      {droite && <span className="text-[13px] text-ardoise">{droite}</span>}
    </div>
  );
}

/** Une ligne de liste, au dessin des tableaux de l'Analyse : un filet, l'intitulé en medium, le chiffre à droite. */
export function Ligne({ titre, detail, valeur, unite = "$" }) {
  return (
    <div className="flex items-center gap-4 border-b border-divider px-2 py-[10px] transition-colors last:border-b-0 hover:bg-encre/[0.05]">
      <div className="min-w-0 flex-1">
        <p className="m-0 text-[13.5px] font-medium leading-5 text-encre">{titre}</p>
        {detail && <p className="m-0 text-[12.5px] leading-[18px] text-ardoise">{detail}</p>}
      </div>
      <span className="flex-none text-[13.5px] leading-5 text-encre"><Somme valeur={valeur} unite={unite} /></span>
    </div>
  );
}
