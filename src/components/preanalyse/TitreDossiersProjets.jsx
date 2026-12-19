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
// Le dégradé du titre (6 déc. 2026, .k-titre-degrade) est remplacé le 19 déc. 2026 par les onglets soulignés ci-dessous.
// En onglets soulignés, comme Prospection / Relances (19 déc. 2026, Jules : « mets Projets et Dossiers comme dans le nouvel
// endroit Relation ») : même dessin que NavRelances (20 px, 28 px entre eux, soulignement de 2 px posé sur le filet de la
// ligne de titre). La ligne qui les porte met le filet : LIGNE_DOSSIERS, à ajouter à l'en-tête de la page.
export const LIGNE_DOSSIERS = "md:min-h-[54px] md:border-b md:border-trait";

export default function TitreDossiersProjets({ actif }) {
  return (
    <nav aria-label="Dossiers et projets" className="mr-auto flex flex-none gap-7 self-stretch max-md:basis-full max-md:border-b max-md:border-trait max-md:pr-12">
      {MOTS.map(([page, mot]) => {
        const ici = page === actif;
        const classe = `-mb-px flex items-center border-b-2 px-0.5 pt-0.5 text-[20px] max-md:pb-3 leading-tight no-underline ${ici ? "border-encre text-encre" : "border-transparent text-ardoise hover:text-encre"}`;
        return ici
          ? <h1 key={page} aria-current="page" className={`m-0 font-normal ${classe}`}>{mot}</h1>
          : <Link key={page} to={createPageUrl(page)} className={classe}>{mot}</Link>;
      })}
    </nav>
  );
}
