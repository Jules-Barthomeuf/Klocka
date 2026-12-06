import React from "react";

/**
 * Une action en rond, son mot dessous (refonte « tableau de bord », 4 déc. 2026, maquette Klocka-page-prospection) :
 * 52 px sur `ctl`, le mot en 15 ; l'action principale (`accent` : Appeler, Raccrocher) en 64 px, pleine en `encre`,
 * son icône en `on-inverse`.
 */
export default function ActionRonde({ icone: I, mot, onClick, accent = false, disabled = false, titre = null, pressed = undefined }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={titre || undefined} aria-pressed={pressed}
      className={`group flex flex-col items-center gap-2.5 text-encre disabled:opacity-50 ${accent ? "w-[96px]" : "w-[84px]"} max-md:w-[72px]`} style={{ background: "transparent" }}>
      <span className={`grid place-items-center rounded-full transition-colors ${accent ? "h-16 w-16 bg-encre text-on-inverse group-hover:bg-encre/85" : `h-[52px] w-[52px] text-encre group-hover:bg-barre-relief ${pressed ? "bg-barre-relief" : "bg-ctl"}`}`}>
        <I className={accent ? "h-[22px] w-[22px]" : "h-5 w-5"} strokeWidth={1.8} />
      </span>
      <span className="text-center text-[15px] leading-5">{mot}</span>
    </button>
  );
}
