import React from "react";
import AppelMicro from "@/components/AppelMicro";

// La grande fenêtre d'appel de l'extension (2 déc. 2026, Jules : « on clique sur le micro et ça met une grande pop-up,
// comme un appel en gros ») : l'extension l'ouvre à part, centrée ; l'appel démarre à l'arrivée, la carte du mode appel
// prend tout l'écran, puis la suite de l'appel ; « Terminer » ferme la fenêtre. Hors menu, sans la barre de
// l'application (Layout, pagesWithoutNavbar).
export default function AppelFenetre() {
  return <AppelMicro fenetre />;
}
