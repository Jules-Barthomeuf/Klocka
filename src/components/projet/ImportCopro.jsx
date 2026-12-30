import React, { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import ImportPhotos from "./ImportPhotos";

// L'import de l'onglet Copropriété (29 déc. 2026, Jules : « on a souvent assez d'images de l'extérieur, pas de l'intérieur :
// un module d'import séparé »). Sous le contenu de l'onglet, ouvert tant que l'immeuble 3D n'est pas fait ; « Lancer »
// l'envoie à Klock, et l'immeuble paraît en tête de l'onglet. L'équipe seule. Voir server/copro-3d.js.
const MOTS = {
  bouton: "Photos de l'immeuble", retirer: "Retirer l'immeuble 3D", lance: "Demande envoyée à Klock : vous serez notifié quand l'immeuble sera prêt",
  refaire: "Réservé à l'équipe : de nouvelles photos et « Relancer » refont l'immeuble.",
  vide: "Réservé à l'équipe : des photos de l'extérieur suffisent pour créer l'immeuble en 3D.",
  note: "Votre consigne pour Klock, si besoin (ex. reproduis cet immeuble en 3D de façon réaliste ; le local est à gauche de la porte)",
  aide: "La façade depuis la rue, des captures Google Earth avec le toit et l'arrière.",
};

export default function ImportCopro({ project }) {
  const queryClient = useQueryClient();
  const cle = ["copro-3d", project.id];
  const { data: etat } = useQuery({
    queryKey: cle,
    queryFn: () => base44.request("GET", `/api/projets/${project.id}/copro-3d`),
    refetchInterval: (q) => (q.state.data?.demande?.statut === "en_attente" ? 6000 : false),
  });
  // L'immeuble vient d'être posé ou retiré : le projet affiché se relit.
  const enPlace = project.copro_3d?.immeuble || project.copro_3d?.scene ? project.copro_3d.le || true : null;
  const fait = etat ? etat.fait : enPlace;
  useEffect(() => {
    if (fait !== enPlace) queryClient.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "copro-3d" && (q.queryKey.includes(project.id) || /project/i.test(String(q.queryKey[0]))) });
  }, [fait, enPlace, project.id, queryClient]);
  if (!etat) return null;
  return (
    <ImportPhotos key={fait ? "fait" : "vide"} racine={`/api/projets/${project.id}/copro-3d`} etat={etat} majEtat={(e) => e && queryClient.setQueryData(cle, e)}
      fait={!!fait} mots={MOTS} max={20} attenteDefaut={1200} ouvertDepart={!fait && etat.demande?.statut !== "en_attente"} />
  );
}
