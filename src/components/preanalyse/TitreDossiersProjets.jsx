import React from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";

// Dossiers et Projets, un seul endroit (26 nov. 2026, Jules : « projets et dossiers dans le même truc ») : une entrée
// « Dossiers » dans la barre, et en tête des deux listes, à la place du titre, les deux mots au corps du titre (24 px) ;
// celui de la page en `encre`, l'autre en `ardoise`, qui mène à l'autre liste. Depuis la refonte du 4 déc. 2026 : la taille
// du titre de page (.k-titre-page, celle du « Bonjour » de l'Assistant). Un projet est aussi l'étape Projet de
// son dossier.

const MOTS = [["Analyse", "Dossiers"], ["AdminProjets", "Projets"]];
// Le dégradé du titre de l'Analyse et du simulateur (6 déc. 2026, Jules : « un peu l'effet du titre de la page dans
// l'analyse ») : chaque mot s'éclaircit en descendant ; celui de la page en `encre`, l'autre en `brume`, plus clair au survol.
const DEGRADE_ACTIF = { backgroundImage: "linear-gradient(180deg, rgb(var(--k-encre-rgb)) 28%, rgb(var(--k-encre-rgb) / var(--k-titre-fondu-etape, 0.3)) 88%)" };
const DEGRADE_AUTRE = { backgroundImage: "linear-gradient(180deg, rgb(var(--k-brume-rgb)) 28%, rgb(var(--k-brume-rgb) / var(--k-titre-fondu-dossier, 0.22)) 88%)" };
const MOT = "k-titre-page truncate bg-clip-text pb-[0.08em] text-transparent";

export default function TitreDossiersProjets({ actif }) {
  return (
    <nav aria-label="Dossiers et projets" className="flex min-h-9 min-w-0 items-baseline gap-[22px] mr-auto max-md:pr-12">
      {MOTS.map(([page, mot]) => (page === actif
        ? <h1 key={page} className={`m-0 ${MOT}`} style={DEGRADE_ACTIF}>{mot}</h1>
        : <Link key={page} to={createPageUrl(page)} className={`${MOT} transition-[filter] hover:brightness-150`} style={DEGRADE_AUTRE}>{mot}</Link>))}
    </nav>
  );
}
