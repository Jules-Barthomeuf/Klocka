import React from "react";
import { usePersonnalisation } from "@/components/providers/PersonnalisationProvider";
import { PERSONNAGES_HAKA } from "@/lib/personnalisation";
import { NOM_EQUIPE, useNomAssistant } from "@/lib/nom-assistant";
import { Klock } from "@/components/klock/Klock";
import { useThemeApp } from "@/components/klock/FeedbackKlock";

// Le portrait de l'assistant, le même dans tous les chats. Côté équipe, la tête de Klock, immobile (21 déc. 2026, demande de
// Nora, oui de Jules) ; ailleurs, le personnage choisi dans Paramètres > Personnalisation (18 oct. 2026, Jules).
function TeteKlock({ className }) {
  const theme = useThemeApp();
  return (
    <span role="img" aria-label={NOM_EQUIPE} className={`klock-avatar ${className} inline-block flex-none select-none`}>
      <Klock action="pret" theme={theme} taille={36} suitLaSouris={false} />
    </span>
  );
}

export default function AvatarAK({ className = "h-9 w-9" }) {
  const { prefs } = usePersonnalisation();
  const nom = useNomAssistant();
  if (nom === NOM_EQUIPE) return <TeteKlock className={className} />;
  const src = PERSONNAGES_HAKA[prefs?.personnage_haka] || PERSONNAGES_HAKA["haka-1"];
  return <img src={src} alt={nom} draggable={false} className={`${className} flex-none select-none rounded-full object-cover`} />;
}
