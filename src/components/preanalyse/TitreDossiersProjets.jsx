import React from "react";
import { Link } from "react-router-dom";
import { createPageUrl } from "@/utils";

// Dossiers et Projets, un seul endroit (26 nov. 2026, Jules : « projets et dossiers dans le même truc ») : une entrée
// « Dossiers » dans la barre, et en tête des deux listes, à la place du titre, les deux mots au corps du titre (24 px) ;
// celui de la page en `encre`, l'autre en `ardoise`, qui mène à l'autre liste. Depuis la refonte du 4 déc. 2026 : la taille
// du titre de page (.k-titre-page, celle du « Bonjour » de l'Assistant). Un projet est aussi l'étape Projet de
// son dossier.

// Suivi à droite de Projets (9 déc. 2026, Jules), retiré le 13 déc. 2026 (Jules : « je veux juste Dossier et Projet, pas
// Suivi à droite, ça sert à rien ») ; sa page (SuiviTransactions) supprimée le même jour : le kanban des transactions et
// la fiche d'un deal sont sur le Dashboard.
const MOTS = [["Analyse", "Dossiers"], ["AdminProjets", "Projets"]];
// Le dégradé du titre de l'Analyse et du simulateur (6 déc. 2026, Jules : « un peu l'effet du titre de la page dans
// l'analyse ») : chaque mot s'éclaircit en descendant ; celui de la page en `encre`, l'autre en `brume`, plus clair au survol.
// Les classes sont dans index.css (.k-titre-degrade), partagées avec Prospection / Relances.
const MOT = "k-titre-page truncate";

export default function TitreDossiersProjets({ actif }) {
  return (
    <nav aria-label="Dossiers et projets" className="flex min-h-9 min-w-0 items-baseline gap-[22px] mr-auto max-md:pr-12">
      {MOTS.map(([page, mot]) => (page === actif
        ? <h1 key={page} className={`m-0 ${MOT} k-titre-degrade`}>{mot}</h1>
        : <Link key={page} to={createPageUrl(page)} className={`${MOT} k-titre-degrade--autre`}>{mot}</Link>))}
    </nav>
  );
}
