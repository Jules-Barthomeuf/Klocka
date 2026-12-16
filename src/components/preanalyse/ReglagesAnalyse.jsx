import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, EyeOff, GripVertical, SlidersHorizontal } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { COLONNES_ANALYSE, DENSITES, STYLES_TABLEAU, deplacerColonne, poserReglage, reinitialiserReglage, useColonnesAnalyse } from "@/lib/colonnes-analyse";

// Le bouton Réglages des tableaux de l'Analyse, à la place de « Valider le bail » (16 déc. 2026, Jules : « on règle comment
// les colonnes sont organisées dans le tableau, et on masque celles qu'on ne veut pas » ; puis « hyper personnaliser cette
// partie, choisir mon style de tableau et autres choses »). Tout se garde dans ce navigateur (src/lib/colonnes-analyse.js).

const MOT = Object.fromEntries(COLONNES_ANALYSE.map((c) => [c.cle, c.mot]));

function Section({ titre, children }) {
  return (
    <div className="px-2 py-2">
      <p className="m-0 mb-2 text-[12.5px] text-ardoise">{titre}</p>
      {children}
    </div>
  );
}

function Pastilles({ options, valeur, onChoisir, libelle }) {
  return (
    <div role="group" aria-label={libelle} className="flex flex-wrap gap-1.5">
      {options.map(([v, mot]) => (
        <button key={v} type="button" aria-pressed={valeur === v} onClick={() => onChoisir(v)} className="k-pastille-ronde k-pastille-ronde--texte">{mot}</button>
      ))}
    </div>
  );
}

function Bascule({ mot, coche, onChange }) {
  return (
    <label className="flex h-9 cursor-pointer items-center justify-between gap-3 rounded-[10px] px-1 text-[14px] text-encre">
      {mot}
      <Switch checked={coche} onCheckedChange={onChange} aria-label={mot} />
    </label>
  );
}

export default function ReglagesAnalyse() {
  const r = useColonnesAnalyse();
  const [ouvert, setOuvert] = useState(false);
  const bouton = useRef(null);
  const boite = useRef(null);
  useEffect(() => {
    if (!ouvert) return undefined;
    const ailleurs = (e) => { if (!boite.current?.contains(e.target) && !bouton.current?.contains(e.target)) setOuvert(false); };
    const touche = (e) => { if (e.key === "Escape") setOuvert(false); };
    document.addEventListener("pointerdown", ailleurs);
    window.addEventListener("keydown", touche);
    return () => { document.removeEventListener("pointerdown", ailleurs); window.removeEventListener("keydown", touche); };
  }, [ouvert]);

  const changer = (x) => poserReglage({ ...r, ...x });
  // Glisser-déposer, de gauche à droite comme dans le tableau (16 déc. 2026, Jules : « drag and drop, et de gauche à
  // droite, pas de haut en bas »).
  const [tenue, setTenue] = useState(null);
  const [survolee, setSurvolee] = useState(null);
  const basculerColonne = (cle) => changer({ masquees: r.masquees.includes(cle) ? r.masquees.filter((c) => c !== cle) : [...r.masquees, cle] });

  const rect = ouvert ? bouton.current?.getBoundingClientRect() : null;
  return (
    <>
      <button ref={bouton} type="button" onClick={() => setOuvert((v) => !v)} aria-haspopup="dialog" aria-expanded={ouvert}
        className="k-btn k-btn--verre !px-4 !text-[14px] !font-medium">
        <SlidersHorizontal className="h-4 w-4" strokeWidth={1.8} />Réglages
      </button>
      {ouvert && rect && createPortal(
        <div ref={boite} role="dialog" aria-label="Réglages des tableaux" data-garde-volet
          className="fixed z-[70] max-h-[calc(100vh-24px)] w-[420px] overflow-y-auto rounded-[18px] border border-card-border bg-panel-solid p-2 shadow-[0_18px_44px_rgb(0_0_0/0.5)] duration-150 animate-in fade-in-0 zoom-in-95"
          style={{ top: Math.min(rect.bottom + 8, window.innerHeight - 200), left: Math.max(12, rect.right - 420) }}>
          <Section titre="Colonnes : glissez pour changer l'ordre, l'œil les masque">
            <div role="list" className="flex gap-1.5" onDragEnd={() => { setTenue(null); setSurvolee(null); }}>
              {r.ordre.map((cle) => {
                const masquee = r.masquees.includes(cle);
                const fixe = cle === "intitule";
                return (
                  <div key={cle} role="listitem" draggable
                    onDragStart={(e) => { setTenue(cle); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", cle); }}
                    onDragOver={(e) => { if (!tenue) return; e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (survolee !== cle) setSurvolee(cle); }}
                    onDragLeave={() => setSurvolee((x) => (x === cle ? null : x))}
                    onDrop={(e) => { e.preventDefault(); if (tenue) deplacerColonne(tenue, cle); setTenue(null); setSurvolee(null); }}
                    title="Glisser pour déplacer"
                    className={`flex h-10 min-w-0 flex-1 cursor-grab items-center gap-0.5 rounded-[12px] pl-1.5 pr-0.5 transition-[background-color,opacity,box-shadow] active:cursor-grabbing ${tenue === cle ? "opacity-40" : ""} ${survolee === cle && tenue !== cle ? "bg-seg-on shadow-[inset_0_0_0_1.5px_rgb(var(--k-encre-rgb)/0.35)]" : "bg-ctl"}`}>
                    <GripVertical aria-hidden className="h-3.5 w-3.5 flex-none text-brume" />
                    <span className={`min-w-0 flex-1 truncate text-[13.5px] ${masquee ? "text-brume line-through" : "text-encre"}`}>{MOT[cle]}</span>
                    <button type="button" disabled={fixe} onClick={() => basculerColonne(cle)} aria-pressed={!masquee}
                      aria-label={fixe ? "L'intitulé reste affiché" : masquee ? `Afficher ${MOT[cle]}` : `Masquer ${MOT[cle]}`} title={fixe ? "Toujours affiché" : masquee ? "Afficher" : "Masquer"}
                      className="grid h-7 w-7 flex-none place-items-center rounded-full text-ardoise transition-colors hover:text-encre disabled:opacity-30" style={{ background: "transparent" }}>
                      {masquee ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </Section>
          <span aria-hidden className="mx-2 my-1 block h-px bg-trait" />
          <Section titre="Style du tableau">
            <Pastilles libelle="Style du tableau" options={STYLES_TABLEAU} valeur={r.style} onChoisir={(style) => changer({ style })} />
          </Section>
          <Section titre="Densité">
            <Pastilles libelle="Densité" options={DENSITES} valeur={r.densite} onChoisir={(densite) => changer({ densite })} />
          </Section>
          <span aria-hidden className="mx-2 my-1 block h-px bg-trait" />
          <div className="px-2 py-1">
            <Bascule mot="Tout le texte, sans couper à deux lignes" coche={r.texte_entier} onChange={(texte_entier) => changer({ texte_entier })} />
            <Bascule mot="Notes et sources en haut" coche={r.bandeau} onChange={(bandeau) => changer({ bandeau })} />
          </div>
          <span aria-hidden className="mx-2 my-1 block h-px bg-trait" />
          <button type="button" onClick={reinitialiserReglage} className="flex h-10 w-full items-center rounded-[12px] px-3 text-left text-[14px] text-ardoise transition-colors hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
            Revenir au réglage d'origine
          </button>
        </div>,
        document.body,
      )}
    </>
  );
}
