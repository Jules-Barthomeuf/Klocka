import React from "react";
import { Link } from "react-router-dom";

/**
 * Les titres de l'entrée « Agents » (11 déc. 2026, Jules : « à la place d'Appels, Agents ; dedans la prospection, les
 * relances et une vue d'ensemble »), côte à côte au titre de page comme Dossiers / Projets. Celui où l'on est en
 * dégradé, les autres en gris et cliquables.
 * La petite maison (le calendrier des relances) est retirée le 17 déc. 2026 (Jules : « on s'en sert pas trop en vrai ») :
 * à sa place, Nouveaux, les agents ajoutés depuis l'extension et leur premier mail. Un ancien lien ?vue=tableau y mène.
 */
// Nouveaux caché le 19 déc. 2026 (Jules : « le truc Nouveaux, cache-le pour l'instant ») : la page reste à
// /Relances?vue=nouveaux, seul son titre quitte la tête.
export const VUES_AGENTS = [
  ["prospection", "Prospection", "/Prospection"],
  ["relances", "Relances", "/Relances"],
];

export default function TitresAgents({ ici, className = "", style = undefined }) {
  return (
    <nav aria-label="Agents" style={style} className={`k-titre-page flex flex-wrap items-center gap-x-[22px] gap-y-1 ${className}`}>
      {VUES_AGENTS.map(([cle, mot, lien]) => (cle === ici
        ? <h1 key={cle} aria-current="page" className="k-titre-page k-titre-degrade m-0">{mot}</h1>
        : <Link key={cle} to={lien} className="k-titre-degrade--autre no-underline">{mot}</Link>))}
    </nav>
  );
}
