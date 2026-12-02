import React from "react";
import { PhoneOff, X } from "lucide-react";
import { ETIQUETTE } from "@/components/prospection/StyleAppel";

// La carte de l'appel en cours, celle du mode appel (21 oct. 2026, Jules : « comme dans la liste » ; deux colonnes depuis
// le 16 nov. 2026) : en tête le nom, la personne à qui l'on parle et la durée au milieu, Raccrocher et la croix ; dessous la
// transcription à gauche, les notes et la calculatrice à droite ; en pied ce qui est enregistré. Sortie de FicheAppel le
// 2 déc. 2026 (Jules : le micro de l'assistant « exactement comme le mode appel, avec la carte et la suite de l'appel ») :
// la même carte sert au mode appel et à l'appel enregistré depuis l'assistant ou l'extension.

/**
 * @param {{ titre: string, sur?: string|null, personne?: string|null, alertes?: string[], duree: number,
 *   onRaccrocher: () => void, onAnnuler?: (() => void)|null, raccrocher?: string, occupe?: boolean,
 *   milieu: React.ReactNode, droite?: React.ReactNode, pied?: React.ReactNode }} props
 */
export default function CarteEnLigne({ titre, sur = null, personne = null, alertes = [], duree = 0, onRaccrocher, onAnnuler = null, raccrocher = "Raccrocher", occupe = false, milieu, droite = null, pied = null }) {
  return (
    <div className="overflow-hidden k-verre">
      <div className="relative flex flex-wrap items-center justify-between gap-4 px-4 py-3 max-md:px-4">
        {/* Pendant l'appel (16 nov. 2026, Jules) : plus de pastille « En ligne » ni « Essai » ; la durée seule, au milieu,
            sur la ligne du nom. */}
        <span aria-label="Durée de l'appel" className="order-last text-[24px] font-normal leading-[1.2] tabular-nums text-craie md:absolute md:left-1/2 md:top-1/2 md:-translate-x-1/2 md:-translate-y-1/2">
          {Math.floor((duree || 0) / 60)}:{String((duree || 0) % 60).padStart(2, "0")}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          {sur && <span className="text-[12.5px] text-ardoise">{sur}</span>}
          {/* Le nom, puis la personne à qui l'on parle, sur une ligne alignée sur Raccrocher (16 nov. 2026, Jules). */}
          <p className="m-0 break-words text-[24px] font-normal leading-[1.2] tracking-[-0.01em] text-encre">
            {titre}
            {personne && <span className="text-[15px] tracking-normal text-ardoise"> · {personne}</span>}
          </p>
          {alertes.length > 0 && (
            <div className="flex flex-col gap-1">
              {alertes.map((t) => <span key={t} className="text-[13.5px] leading-[1.5] text-ambre">{t}</span>)}
            </div>
          )}
        </div>
        <div className="flex flex-none flex-col items-end gap-2">
          <div className="flex items-center gap-3">
            {/* Plus de micro qui respire pendant l'appel (16 nov. 2026, Jules) : les rubans disent l'écoute. */}
            <button type="button" onClick={onRaccrocher} disabled={occupe} className="inline-flex h-11 items-center gap-2.5 rounded-full bg-menthe px-6 text-[15px] text-sur-menthe transition-colors hover:bg-menthe-survol disabled:opacity-50">
              <PhoneOff className="h-[18px] w-[18px]" strokeWidth={2} />{raccrocher}
            </button>
            {/* Annuler : comme si l'appel n'avait pas eu lieu (rien n'est noté, l'écoute s'efface). */}
            {onAnnuler && (
              <button type="button" onClick={onAnnuler} disabled={occupe} aria-label="Annuler l'appel" title="Annuler : rien n'est noté"
                className="grid h-11 w-11 place-items-center rounded-full border border-bord-doux text-craie transition-colors hover:border-bord-vif hover:text-encre disabled:opacity-50" style={{ background: "transparent" }}><X className="h-4 w-4" /></button>
            )}
          </div>
        </div>
      </div>

      {/* Des filets en fond, pas en bordure : la grille de points efface les bordures horizontales (index.css). */}
      <div aria-hidden className="h-px bg-trait" />
      {/* Deux colonnes pendant l'appel (16 nov. 2026, Jules) : la transcription, puis les notes et la calculatrice. */}
      <div className="grid lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <div className={`flex min-w-0 flex-col gap-3 border-trait p-4 max-lg:order-1 ${droite ? "lg:border-r" : ""}`}>{milieu}</div>
        {droite && <div className="flex min-w-0 flex-col gap-3 p-4 max-lg:order-2 max-lg:border-t max-lg:border-trait">{droite}</div>}
      </div>
      {pied && (
        <>
          <div aria-hidden className="h-px bg-trait" />
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">{pied}</div>
        </>
      )}
    </div>
  );
}

/** Les notes de l'appel : elles l'emportent sur la transcription (email, numéro, nom, date). */
export function ZoneNotes({ valeur, onChange, nu = false, rows = 3 }) {
  return (
    <label className={`flex min-w-0 flex-col gap-2 ${nu ? "" : "rounded-[12px] border border-bord-doux bg-transparent p-6 max-md:p-5"}`}>
      <span className={nu ? "m-0 text-[12.5px] text-ardoise" : ETIQUETTE}>Notes</span>
      <textarea value={valeur} onChange={(e) => onChange(e.target.value)} rows={rows}
        placeholder={nu ? "Email, numéro, nom, date : elles l'emportent sur la transcription" : "Email, numéro, nom, date : ce qui compte et que le micro capte mal. Les notes l'emportent sur la transcription."}
        className={`w-full resize-y px-3.5 py-3 text-[15px] leading-[1.5] text-encre outline-none max-md:text-[16px] ${nu ? "rounded-[12px] border border-bord-doux bg-transparent placeholder:text-brume focus:border-bord-vif" : "rounded-champ border border-bord-doux bg-transparent focus:border-bord-vif"}`} />
    </label>
  );
}
