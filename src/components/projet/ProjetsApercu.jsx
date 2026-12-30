import React, { useEffect, useRef, useState } from "react";
import { COLONNES_PROJET } from "@/components/projet/CarteProjet";
import { Apercu } from "@/components/preanalyse/DossiersApercu";

// La page Projets en deux parties (7 déc. 2026, Jules : « mets à gauche les cards, on peut défiler dedans, et à droite la
// preview ») : à gauche, la colonne des cartes, qui défile seule et se charge au fil du défilement ; à droite, sur toute la
// hauteur, le projet de la carte survolée tel que le client le voit, dans les cadres de la page Dossiers (Apercu). La page,
// elle, ne défile pas. Un clic sur une carte ouvre le projet, comme avant. Sous lg, les cartes seules.

// Le survol ne change l'aperçu qu'une fois la souris posée ; faire défiler les cartes ne compte pas.
const POSE_MS = 60;

export default function ProjetsApercu({ projets, carte, entete = null, pied = null, vide = null, onFin = null, vue = "apercu", ancienne = false }) {
  const [choisi, setChoisi] = useState(projets[0]?.id || null);
  const t = useRef({ pose: null, defile: 0 });
  // La liste change (filtre, recherche, suite) : on garde le choix s'il y est encore, sinon le premier.
  useEffect(() => { if (!projets.some((p) => p.id === choisi)) setChoisi(projets[0]?.id || null); }, [projets, choisi]);
  useEffect(() => () => clearTimeout(t.current.pose), []);
  const viser = (id) => {
    if (id === choisi || t.current.sur === id || Date.now() - t.current.defile < 160) return;
    clearTimeout(t.current.pose);
    t.current.sur = id;
    t.current.pose = setTimeout(() => { t.current.sur = null; setChoisi(id); }, POSE_MS);
  };
  const oublier = () => { clearTimeout(t.current.pose); t.current.sur = null; };
  const ici = projets.findIndex((p) => p.id === choisi);
  const avance = [projets[ici + 1], projets[ici - 1]].filter(Boolean).map((p) => p.id);
  const defiler = (e) => {
    const el = e.currentTarget;
    t.current.defile = Date.now();
    oublier();
    if (onFin && el.scrollHeight - el.scrollTop - el.clientHeight < 1800) onFin();
  };
  // Les cartes en grille ou les projets en lignes (7 déc. 2026, Jules : « comme dans Dossiers ») : toute la largeur, sans aperçu ;
  // la liste défile et se charge de la même façon.
  if (vue !== "apercu") {
    return (
      <div className="flex min-h-0 flex-col" style={{ height: "calc(100dvh - 124px)", minHeight: 560 }}>
        {entete}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-8 [scrollbar-width:thin]" onScroll={defiler}>
          {vue === "liste" ? (
            <>
              <div className={`${COLONNES_PROJET} px-4 pb-2 text-[12.5px] text-ardoise max-md:hidden`}>
                <span /><span>Projet</span><span>Étape</span><span className="text-right">Prix</span><span className="text-right">Rdt net</span><span>Clients</span><span />
              </div>
              {projets.map((p, i) => <div key={p.id} className={i % 2 ? "bg-encre/[0.025]" : ""}>{carte(p, { ligne: true })}</div>)}
              <div className="grid">{vide}</div>
            </>
          ) : (
            <div className="grid items-start gap-x-4 gap-y-5 [grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr))]">
              {projets.map((p) => <React.Fragment key={p.id}>{carte(p)}</React.Fragment>)}
              {vide}
            </div>
          )}
          {pied}
        </div>
      </div>
    );
  }
  return (
    <div className="grid grid-cols-[minmax(360px,30fr)_minmax(0,70fr)] gap-6 max-lg:grid-cols-1" style={{ height: "calc(100dvh - 124px)", minHeight: 560 }}>
      <div className="flex min-h-0 min-w-0 flex-col">
        {entete}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" onScroll={defiler}
          style={{ maskImage: "linear-gradient(#000 calc(100% - 40px), transparent)", WebkitMaskImage: "linear-gradient(#000 calc(100% - 40px), transparent)" }}>
          <div className="grid gap-4 max-lg:grid-cols-[repeat(auto-fill,minmax(min(340px,100%),1fr))]">
            {projets.map((p) => (
              <div key={p.id} data-projet={p.id} aria-current={p.id === choisi || undefined} onPointerMove={(e) => { if (e.pointerType === "mouse") viser(p.id); }} onPointerLeave={oublier}
                className={`rounded-carte transition-opacity duration-300 ${p.id === choisi ? "" : "lg:opacity-75 lg:hover:opacity-100"}`}>
                {carte(p)}
              </div>
            ))}
            {vide}
          </div>
          {pied}
        </div>
      </div>
      <div className="min-h-0 max-lg:hidden">
        {/* Monté dès l'ouverture, même sans projet encore lu : son cadre démarre pendant que la liste se lit (18 déc. 2026). */}
        <Apercu projet dealId={choisi || null} avance={avance} donnees={(id) => (ancienne ? null : projets.find((p) => p.id === id))} />
      </div>
    </div>
  );
}
