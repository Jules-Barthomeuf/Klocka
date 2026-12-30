import React, { useEffect, useRef, useState } from "react";
import { ArrowUp, Loader2 } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { Carte, EnTeteOnglet } from "./Cartes";
import VisiteVirtuelle from "./VisiteVirtuelle";
import ImportPhotos, { Chrono } from "./ImportPhotos";
import AvatarAK from "@/components/AvatarAK";

// L'onglet Visite d'un projet (28 déc. 2026, Jules : « un onglet Visite à droite de Marché ; les admins mettent les photos
// qu'ils veulent, ça fait le truc et on le voit en 3D directement dans la page »). La visite faite se montre à tous ceux
// qui voient le projet ; l'équipe Klocka a en plus « Photos de la visite » : ajouter ou retirer des photos (et le plan),
// une précision pour Klock, puis « Lancer ». Klock la fabrique sur le Mac de Jules (veille du clone, VISITE_3D) et elle
// paraît ici, avec une notification. Voir server/visite-3d.js.

const jour = (d) => new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
const MOTS = {
  bouton: "Photos de la visite", retirer: "Retirer la visite", lance: "Demande envoyée à Klock : vous serez notifié quand la visite sera prête",
  refaire: "Réservé à l'équipe : de nouvelles photos et « Relancer » refont la visite.", vide: "Réservé à l'équipe : les photos du local et le plan font la visite.",
  note: "Une précision pour Klock, si besoin (ex. la cave n'est pas sur le plan, la terrasse fait 18 couverts)", aide: "Photos de chaque pièce, le plan en image, une photo de la façade.",
};

// `partie` : « haut » le titre et la visite (au-dessus de la barre des onglets), « bas » le reste (sous la barre).
export default function VisiteProjet({ project, equipe = false, partie = "tout" }) {
  const queryClient = useQueryClient();
  const cle = ["visite-projet", project.id];
  const { data: etat } = useQuery({
    queryKey: cle,
    queryFn: () => base44.request("GET", `/api/projets/${project.id}/visite`),
    enabled: equipe,
    refetchInterval: (q) => (q.state.data?.demande?.statut === "en_attente" ? 15000 : false),
  });
  const visite = equipe ? etat?.visite ?? project.visite_3d?.visite : project.visite_3d?.visite;
  const haut = (
    <>
      <EnTeteOnglet titre="Visite" contexte={visite ? `Faite d'après les photos le ${jour(visite.le)}` : null} />
      {visite ? <VisiteVirtuelle key={visite.dossier} dossier={visite.dossier} maj={visite.modifie_le} partie={partie === "tout" ? "tout" : "scene"} />
        : <Carte className="p-6 text-[14px] text-ardoise">{equipe ? "Pas encore de visite. Ajoutez les photos du local et le plan, puis Lancer : Klock fabrique la visite et vous êtes notifié quand elle est prête." : "La visite de ce local n'est pas encore prête."}</Carte>}
      {/* Le chat juste sous la visite (28 déc. 2026, Jules), au-dessus de la barre des onglets. */}
      {equipe && visite && <ChatVisite id={project.id} etat={etat} majEtat={(e) => e && queryClient.setQueryData(cle, e)} />}
    </>
  );
  const bas = (
    <>
      {visite && partie === "bas" && <VisiteVirtuelle key={visite.dossier} dossier={visite.dossier} maj={visite.modifie_le} partie="dessous" />}
      {equipe && <ImportPhotos racine={`/api/projets/${project.id}/visite`} fait={!!etat?.visite} mots={MOTS} etat={etat} majEtat={(e) => e && queryClient.setQueryData(cle, e)} />}
    </>
  );
  if (partie === "haut") return <div>{haut}</div>;
  if (partie === "bas") return <div>{bas}</div>;
  return <div>{haut}{bas}</div>;
}

// Le chat de la visite (28 déc. 2026, Jules : « les admins vont pouvoir chatter et modifier la visite comme ils veulent »).
// Une retouche simple (noms, départ, cacher une pièce, titre, surfaces, à vérifier, « annule ») est faite tout de suite
// par le serveur, sans IA (server/visite-3d-ordres.js). Le reste (sol, mobilier, lumière) part à Klock, la session
// Claude Code du Mac de Jules sur son abonnement, qui ne refait que les pièces touchées : quelques minutes, Mac allumé.
const IDEES = ["Renomme la Salle arrière en Réserve", "Commence la visite par la rue", "Mets un parquet plus clair dans la salle"];
function ChatVisite({ id, etat, majEtat }) {
  const [texte, setTexte] = useState("");
  const fin = useRef(null);
  const fil = etat?.fil || [];
  const demande = etat?.demande;
  const attend = demande?.statut === "en_attente" && demande?.type === "modification";
  const envoyer = useMutation({
    mutationFn: (t) => base44.request("POST", `/api/projets/${id}/visite/message`, { body: { texte: t } }),
    onSuccess: (r) => { majEtat(r?.etat); setTexte(""); },
    onError: (e) => toast.error(e?.message || "Message non envoyé"),
  });
  useEffect(() => { fin.current?.scrollIntoView({ block: "nearest" }); }, [fil.length, attend]);
  const partir = () => { const t = texte.trim(); if (t && !envoyer.isPending) envoyer.mutate(t); };
  return (
    <Carte className="mt-4 p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h3 className="m-0 text-[17px] font-medium text-encre">Modifier la visite</h3>
        <span className="text-[13px] text-ardoise">Noms, départ, pièces, surfaces : tout de suite. Sol, mobilier, lumière : quelques minutes.</span>
      </div>
      {fil.length > 0 && (
        <div className="mb-3 max-h-[360px] space-y-3 overflow-y-auto pr-1">
          {fil.map((m, i) => (m.de === "klock" ? (
            <div key={i} className="flex items-start gap-2.5">
              <AvatarAK className="h-8 w-8" />
              <p className="m-0 max-w-[80%] whitespace-pre-line pt-1 text-[14.5px] leading-relaxed text-encre">{m.texte}</p>
            </div>
          ) : (
            <div key={i} className="flex justify-end">
              <p className="m-0 max-w-[80%] whitespace-pre-line rounded-[18px] bg-barre px-4 py-2.5 text-[14.5px] leading-relaxed text-encre">{m.texte}</p>
            </div>
          )))}
          {attend && demande?.maj && <div className="pl-[42px]"><Chrono depuis={demande.le} attente={etat?.attente || 2700} /></div>}
          <div ref={fin} />
        </div>
      )}
      {!fil.length && (
        <div className="mb-3 flex flex-wrap gap-1.5">
          {IDEES.map((t) => (
            <button key={t} type="button" onClick={() => setTexte(t)} className="h-9 rounded-full border border-trait bg-surface-pleine px-3.5 text-[13.5px] text-encre hover:bg-surface">{t}</button>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2 rounded-[18px] bg-barre p-2 pl-4">
        <textarea value={texte} onChange={(e) => setTexte(e.target.value)} rows={1} maxLength={2000} aria-label="Ce qu'il faut changer dans la visite"
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); partir(); } }}
          placeholder={attend ? "Ajouter une précision, Klock lira tout ensemble" : "Ce qu'il faut changer dans la visite"}
          className="max-h-40 min-h-[36px] flex-1 resize-none bg-transparent py-2 text-[14.5px] text-encre placeholder:text-brume focus:outline-none" />
        <button type="button" onClick={partir} disabled={!texte.trim() || envoyer.isPending} aria-label="Envoyer à Klock"
          className="grid h-9 w-9 flex-none place-items-center rounded-full bg-encre text-fond disabled:opacity-40">
          {envoyer.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowUp className="h-4 w-4" strokeWidth={2} />}
        </button>
      </div>
    </Carte>
  );
}
