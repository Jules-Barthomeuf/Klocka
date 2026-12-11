import React from "react";
import { Link } from "react-router-dom";
import { Home } from "lucide-react";

/**
 * Les titres de l'entrée « Agents » (11 déc. 2026, Jules : « à la place d'Appels, Agents ; dedans la prospection, les
 * relances et une vue d'ensemble ») : une petite maison à gauche (le tableau de bord, « au lieu d'écrire Tableau de
 * bord »), puis Prospection et Relances, côte à côte au titre de page comme Dossiers / Projets. Celui où l'on est en
 * dégradé (la maison en blanc), les autres en gris et cliquables.
 */
export const VUES_AGENTS = [
  ["prospection", "Prospection", "/Prospection"],
  ["relances", "Relances", "/Relances"],
];
const LIEN_TABLEAU = "/Relances?vue=tableau";

export default function TitresAgents({ ici, className = "", style = undefined }) {
  const maison = ici === "tableau";
  return (
    <nav aria-label="Agents" style={style} className={`k-titre-page flex flex-wrap items-center gap-x-[22px] gap-y-1 ${className}`}>
      {maison && <h1 className="sr-only">Tableau de bord</h1>}
      <Link to={LIEN_TABLEAU} aria-label="Tableau de bord" title="Tableau de bord : les appels et les relances de chacun, jour par jour"
        aria-current={maison ? "page" : undefined}
        className={`grid h-10 w-10 flex-none place-items-center rounded-full transition-colors ${maison ? "bg-relief text-encre" : "text-ardoise hover:bg-ctl hover:text-encre"}`}>
        <Home className="h-[22px] w-[22px]" strokeWidth={1.7} />
      </Link>
      {VUES_AGENTS.map(([cle, mot, lien]) => (cle === ici
        ? <h1 key={cle} aria-current="page" className="k-titre-page k-titre-degrade m-0">{mot}</h1>
        : <Link key={cle} to={lien} className="k-titre-degrade--autre no-underline">{mot}</Link>))}
    </nav>
  );
}
