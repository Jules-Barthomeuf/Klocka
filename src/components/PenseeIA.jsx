import React from "react";
import { ThinkingOrb } from "@/components/ui/thinking-orbs";
import { Klock } from "@/components/klock/Klock";
import { useThemeApp } from "@/components/klock/FeedbackKlock";
import { useAuthPeutEtre } from "@/lib/AuthContext";
import { vueDe } from "@/lib/vue";
import { useTailleKlock } from "@/lib/taille-klock";

// Klock à la place de l'orbe pour l'équipe (22 déc. 2026, Jules : « je veux qu'il devienne notre Assistant IA ») : quand
// l'orbe a la taille d'un avatar (le chat qui travaille, l'analyse qui lit), c'est Klock qui s'y met, avec le geste du
// travail en cours. Les mandataires et les clients gardent l'orbe ; dans une ligne de texte (20 px), l'orbe reste aussi.
const GESTE = { searching: "loupe", solving: "bricole", composing: "note", listening: "ecoute", shaping: "bricole" };

// Ce qu'on voit quand l'IA travaille : l'orbe, et un mot. Remplace le petit
// rond qui tourne partout où une action passe par le modèle.
//
//   etat   : working · searching · solving · listening · composing · shaping…
//   taille : 20 (dans une ligne de texte) ou 64 (comme un avatar). La
//            bibliothèque n'en connaît pas d'autres : ses réglages sont rangés
//            sous ces deux clés, et toute autre valeur la fait planter.
//   pixels : la taille à l'écran, quand on veut l'orbe plus grand qu'un
//            avatar. Le dessin reste en 64 (fois la densité de l'écran, donc
//            128 en pratique) et c'est l'affichage qui grandit.
//   texte  : le mot à côté, facultatif
//   clair  : true sur fond clair (bouton blanc), sinon fond sombre
//   commeLeCoin : Klock de la taille du Klock d'en bas à droite (réglée dans sa roue), pour la réflexion dans la
//            conversation (22 déc. 2026, Jules : « de la même taille que Klock en bas à droite »).
export default function PenseeIA({ etat = "working", taille = 20, pixels = null, texte = null, clair = false, className = "", commeLeCoin = false }) {
  const dessin = taille === 64 || pixels ? 64 : 20;
  const auth = useAuthPeutEtre();
  const theme = useThemeApp();
  const [tailleCoin] = useTailleKlock();
  if (dessin === 64 && vueDe(auth?.user) === "admin") {
    return (
      <span className={`inline-flex items-center gap-2 align-middle ${className}`}>
        <Klock action={GESTE[etat] || "ordi"} theme={theme} taille={pixels || (commeLeCoin ? tailleCoin : 64)} suitLaSouris={false} />
        {texte && <span className="text-ardoise text-[12.5px]">{texte}</span>}
      </span>
    );
  }
  return (
    <span className={`inline-flex items-center gap-2 align-middle ${className}`}>
      <span className={pixels ? "inline-flex" : dessin === 64 ? "[&_canvas]:!size-9 inline-flex" : "inline-flex [&_canvas]:!size-5"}>
        <ThinkingOrb state={etat} size={dessin} theme={clair ? "light" : "dark"} style={pixels ? { width: pixels, height: pixels } : undefined} />
      </span>
      {texte && <span className="text-ardoise text-[12.5px]">{texte}</span>}
    </span>
  );
}
