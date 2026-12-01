import React from "react";
import { Navigate } from "react-router-dom";
import { createPageUrl } from "@/utils";

// Les relances ont rejoint la Prospection (16 oct. 2026, Jules) ; depuis le 1er déc. 2026, chacun a les siennes, cinq
// par jour dans « À faire » : l'ancienne adresse ouvre le mode appel sur mes relances du jour.
export default function Relances() {
  return <Navigate to={`${createPageUrl("Prospection")}?relances=1`} replace />;
}
