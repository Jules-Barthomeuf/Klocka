import React from "react";
import { Link } from "react-router-dom";
import { ChevronLeft } from "lucide-react";

// La navigation du module Relation (19 déc. 2026, Jules : version E de /PlancheOngletsRelation) : Prospection et
// Relances en onglets soulignés, posés sur le filet de la ligne de titre (la ligne qui les porte met le filet,
// border-b border-trait ; les onglets s'étirent sur toute sa hauteur pour que leur soulignement se pose dessus).
// Même jour, dans Relances, Appels et Mails à droite après un trait (`modes`) : la file alterne appels et mails, et celui
// qu'il faut faire s'allume tout seul ; un clic va au prochain de ce genre (Jules : « ça met en lumière Appel quand on
// doit appeler, Mail quand on doit écrire »). `retour` sert aux anciennes vues (?mode=…).
// Même jour (Jules : « pas bien aligné, pas les mêmes espaces partout ; la petite ligne à droite de Relances, comme dans
// l'autre partie ») : la même tête dans les deux pages, une seule mesure. Les onglets (28 px entre eux), un trait court
// de 24 px à 20 px de chaque côté, puis ce qui dépend de la page (`children` : la ville et son avancement dans la
// Prospection ; `modes` dans Relances) ; tout est centré sur la même ligne, celle du texte des onglets.
const VUES = [["prospection", "Prospection", "/Prospection"], ["relances", "Relances", "/Relances"]];

/** La ligne de la tête : 54 px, le filet dessous, le texte des onglets à la hauteur du centre de la photo de profil
 *  (12 px sous le haut de la page ; 72 px laissés à la photo, à droite). Première chose d'une page à 22 px de marge. */
// Sur téléphone, les onglets ont leur ligne et leur filet ; le reste passe dessous.
export const LIGNE_RELATION = "relative flex flex-wrap items-center gap-y-3 md:min-h-[54px] md:-mt-2.5 md:border-b md:border-trait md:pr-[72px]";

export default function OngletsRelation({ ici, retour = null, modes = null, children = null }) {
  const suite = children || retour || (modes && modes.length);
  return (
    <>
      <nav aria-label="Agents" className="flex flex-none gap-7 self-stretch max-md:basis-full max-md:border-b max-md:border-trait">
        {VUES.map(([cle, mot, lien]) => {
          const actif = cle === ici;
          const classe = `-mb-px flex items-center border-b-2 px-0.5 pt-0.5 text-[20px] max-md:pb-3 leading-tight no-underline ${actif ? "border-encre text-encre" : "border-transparent text-ardoise hover:text-encre"}`;
          return actif
            ? <h1 key={cle} aria-current="page" className={`m-0 font-normal ${classe}`}>{mot}</h1>
            : <Link key={cle} to={lien} className={classe}>{mot}</Link>;
        })}
      </nav>
      {suite && <span aria-hidden className="mx-5 h-6 w-px flex-none bg-trait max-md:hidden" />}
      {modes && !retour && (
        <div className="flex max-w-full items-center gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="group" aria-label="Appels ou mails">
          {modes.map((m) => (
            <button key={m.cle} type="button" aria-pressed={m.actif} onClick={m.onClick}
              className={`h-8 flex-none rounded-full px-3.5 text-[14px] transition-colors ${m.actif ? "bg-relief text-encre" : "text-ardoise hover:text-encre"}`}
              style={m.actif ? undefined : { background: "transparent" }}>{m.mot}</button>
          ))}
        </div>
      )}
      {retour && (
        <button type="button" onClick={retour}
          className="inline-flex h-8 items-center gap-1 pr-3 text-[14px] text-ardoise hover:text-encre"
          style={{ background: "transparent" }}>
          <ChevronLeft className="h-4 w-4" />Toutes les relances
        </button>
      )}
      {children}
    </>
  );
}
