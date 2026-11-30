import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { Briefcase, Eye, Loader2, PencilLine } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useLancerAgentProjet } from "@/components/projet/AgentProjet";
import ProjetContent from "@/components/projet/ProjetContent";

// L'étape Projet d'un dossier (26 nov. 2026, Jules : « projets et dossiers dans le même truc ; le projet, c'est une
// étape après notre analyse ») : la page que voit le client, dans le dossier, après l'Analyse. Elle suit l'analyse
// toute seule (server/deal/projet.js, projetSuitLeDossier). La modification se fait dans l'éditeur du projet (« Modifier
// le projet »). Plus de liste « Modifié pour le client, différent de l'analyse » (30 nov. 2026, Jules : « ne mets pas ce truc »).

const BOUTON = "inline-flex h-9 items-center gap-2 rounded-full border border-bord-doux px-4 text-[13.5px] text-encre transition-colors hover:border-bord-vif";


/** Sans projet : ce qu'est l'étape, et le geste qui le crée. */
function SansProjet({ dossier, onRefresh, apercu }) {
  const agent = useLancerAgentProjet(dossier, { onFini: onRefresh });
  return (
    <div className="k-entree k-verre flex flex-col items-start gap-3 p-6 max-md:p-5">
      <p className="m-0 text-[17px] text-encre">Le projet n'est pas encore créé</p>
      <p className="m-0 max-w-[560px] text-[14.5px] leading-[1.6] text-ardoise">
        Le projet est la page que voit le client. Il se remplit avec l'analyse du dossier, puis la suit : une pièce lue, une case corrigée, et il se met à jour.
      </p>
      <button type="button" onClick={agent.lancer} disabled={apercu || agent.enCours}
        className="mt-1 inline-flex h-10 items-center gap-2 rounded-full bg-menthe px-5 text-[14px] text-sur-menthe transition-colors hover:bg-menthe-survol disabled:opacity-60">
        {agent.enCours ? <Loader2 className="h-4 w-4 animate-spin" /> : <Briefcase className="h-4 w-4" />}
        {agent.enCours ? "Le projet se remplit…" : "Créer le projet"}
      </button>
      {agent.enCours && <p className="m-0 text-[13px] text-ardoise">L'agent relit le dossier et remplit le projet : suivez-le en bas à gauche.</p>}
    </div>
  );
}

export default function EtapeProjet({ dossier, onRefresh, apercu = false }) {
  const [commeClient, setCommeClient] = useState(false);
  const projetId = dossier?.projet_id || null;
  const { data: projet, isLoading, isError } = useQuery({
    queryKey: ["project", projetId],
    queryFn: () => base44.entities.Project.get(projetId),
    enabled: !!projetId,
    staleTime: 10_000,
  });
  if (!projetId) return <SansProjet dossier={dossier} onRefresh={onRefresh} apercu={apercu} />;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 max-w-[620px] text-[14px] leading-[1.55] text-ardoise">La page que voit le client. Elle suit l'analyse toute seule ; ce que tu changes pour le client reste tel quel.</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setCommeClient((c) => !c)} aria-pressed={commeClient}
            className={`${BOUTON} ${commeClient ? "!border-menthe/60 text-menthe" : ""}`} style={{ background: "transparent" }}>
            <Eye className="h-4 w-4" strokeWidth={1.8} />{commeClient ? "Vue de l'équipe" : "Voir comme le client"}
          </button>
          <Link to={`/Projets?id=${projetId}`} className={BOUTON}><PencilLine className="h-4 w-4" strokeWidth={1.8} />Modifier le projet</Link>
        </div>
      </div>
      {isLoading ? (
        <div className="k-verre h-[420px] animate-pulse" aria-hidden />
      ) : isError || !projet ? (
        <p className="m-0 text-[14px] text-ardoise">Le projet ne s'est pas chargé. Il s'ouvre quand même avec « Modifier le projet ».</p>
      ) : (
        <div className="k-entree min-w-0">
          <ProjetContent key={commeClient ? "client" : "equipe"} project={projet} isAdmin showAsClient={commeClient} ongletsCollants={false} />
        </div>
      )}
    </div>
  );
}
