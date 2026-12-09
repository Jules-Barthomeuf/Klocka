import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { presenter } from "@/lib/presentation";
import { createPageUrl } from "@/utils";
import { Eye, Loader2, PencilLine, Presentation, RefreshCw, Sparkles } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { useLancerAgentProjet } from "@/components/projet/AgentProjet";
import ProjetContent from "@/components/projet/ProjetContent";

// L'étape Projet d'un dossier (26 nov. 2026, Jules : « projets et dossiers dans le même truc ; le projet, c'est une
// étape après notre analyse ») : la page que voit le client, dans le dossier, après l'Analyse. Elle suit l'analyse
// toute seule (server/deal/projet.js, projetSuitLeDossier). La modification se fait dans l'éditeur du projet (« Modifier
// le projet »). Plus de liste « Modifié pour le client, différent de l'analyse » (30 nov. 2026, Jules : « ne mets pas ce truc »).

const BOUTON = "inline-flex h-9 items-center gap-2 rounded-full border border-bord-doux px-4 text-[13.5px] text-encre transition-colors hover:border-bord-vif";


/**
 * Sans projet : ce qu'est l'étape, et le geste qui le crée. Au style des écrans du dossier (2 déc. 2026, Jules :
 * « redesign la page Le projet n'est pas encore créé ») : centré, une carte pleine, le bouton en pervenche, et les trois
 * temps du projet (créé depuis l'analyse, suit le dossier, vu par le client).
 */
const TEMPS = [
  [Sparkles, "Créé depuis l'analyse", "Photos, chiffres, bail, marché : l'agent remplit la page avec ce que le dossier sait."],
  [RefreshCw, "Il suit le dossier", "Une pièce lue, une case corrigée : le projet se met à jour seul."],
  [Eye, "Le client le voit", "C'est la page qu'on lui envoie ; ce que tu changes pour lui reste tel quel."],
];
function SansProjet({ dossier, onRefresh, apercu }) {
  const agent = useLancerAgentProjet(dossier, { onFini: onRefresh });
  return (
    <div className="k-entree mx-auto flex w-full max-w-[860px] flex-col items-center gap-8 pt-6 text-center">
      <div className="flex flex-col items-center gap-2">
        <h2 className="m-0 text-[24px] font-normal leading-[1.2] tracking-[-0.01em] text-encre">Le projet n'est pas encore créé</h2>
      </div>
      <div className="grid w-full gap-3 text-left md:grid-cols-3">
        {TEMPS.map(([Icone, titre, texte]) => (
          <div key={titre} className="k-carte-fond flex flex-col gap-2 rounded-[16px] px-5 py-4">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-barre text-pervenche"><Icone className="h-4 w-4" strokeWidth={1.8} /></span>
            <span className="text-[15px] text-encre">{titre}</span>
            <span className="text-[13.5px] leading-[1.5] text-craie">{texte}</span>
          </div>
        ))}
      </div>
      <div className="flex flex-col items-center gap-2">
        <button type="button" data-pilote="creer-projet" onClick={agent.lancer} disabled={apercu || agent.enCours}
          className="inline-flex h-11 items-center gap-2 rounded-full bg-pervenche px-6 text-[14px] font-medium text-sur-pervenche transition-opacity hover:opacity-90 disabled:opacity-60">
          {agent.enCours && <Loader2 className="h-4 w-4 animate-spin" />}
          {agent.enCours ? "Le projet se remplit…" : "Créer le projet"}
        </button>
        {agent.enCours && <p className="m-0 text-[13px] text-ardoise">L'agent relit le dossier et remplit le projet : suivez-le en bas à gauche.</p>}
      </div>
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
          <button type="button" onClick={() => presenter(projetId, `${createPageUrl("ProjetDetail")}?id=${projetId}`)} disabled={apercu} className={BOUTON} style={{ background: "transparent" }}>
            <Presentation className="h-4 w-4" strokeWidth={1.8} />Mode présentation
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
