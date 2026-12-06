import React, { useEffect } from "react";
import { Ecran, retirerStyles } from "@/tokimo-maquette/moteur";

// Tokimo Admin (5 déc. 2026, Jules) : une partie à part de Klocka, un passage vers une autre plateforme. /Tokimo l'ouvre
// en plein écran, sans barre Klocka ni bouton de retour (même jour, Jules : « je veux pas qu'il y ait de trucs pour
// revenir ») : on en sort par la barre d'adresse.
// C'est une maquette : les écrans de Claude Design tournent tels quels (src/tokimo-maquette), avec leurs données
// fictives gardées dans le navigateur. Rien n'appelle le serveur ni l'IA : aucun crédit consommé.

export default function TokimoAdmin() {
  useEffect(() => {
    const avant = document.title;
    document.title = "Tokimo Admin";
    return () => { document.title = avant; retirerStyles(); };
  }, []);
  return <Ecran nom="Plateforme" />;
}
