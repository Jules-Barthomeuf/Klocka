import React, { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCw } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import CartesPresse from "@/components/analyse/CartesPresse";

// L'onglet Presse de l'Analyse (30 nov. 2026, Jules : « voir ce qui est dit dans la presse, par exemple K-Way à Quimper :
// un article sur le magasin qui s'est fait piller ; juste des liens sur ce que ça a trouvé »). Une recherche web sur le
// locataire dans sa ville, lancée à la première ouverture et gardée trente jours (server/deal/presse.js) ; « Relancer »
// la refait. Les articles en cartes dessinées, comme les Actualités du projet (CartesPresse.jsx), chacune masquable.

const leLu = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }) : null);

export default function PresseDossier({ dealId, apercu = false }) {
  const queryClient = useQueryClient();
  const cle = ["presse-dossier", dealId];
  const { data, isLoading, isError, error } = useQuery({
    queryKey: cle,
    queryFn: () => base44.request("GET", `/api/preanalyse/dossiers/${dealId}/presse${apercu ? "" : "?lancer=1"}`),
    staleTime: 300_000,
    enabled: !!dealId,
    // La recherche tourne en fond une à trois minutes : on redemande toutes les quatre secondes tant qu'elle tourne.
    refetchInterval: (q) => (q.state.data?.en_cours ? 4000 : false),
  });
  const relancer = useMutation({
    mutationFn: () => base44.request("POST", `/api/preanalyse/dossiers/${dealId}/presse`),
    onSuccess: (r) => queryClient.setQueryData(cle, r),
    onError: (e) => toast.error(e?.message || "Recherche impossible"),
  });
  const erreur = data?.error;
  useEffect(() => { if (erreur) toast.error(erreur); }, [erreur]);
  const enCours = isLoading || relancer.isPending || !!data?.en_cours;
  const articles = data?.articles || [];
  const masques = articles.filter((a) => a.masque).length;
  const sujet = data?.locataire && data?.ville ? `« ${data.locataire} » à ${data.ville}` : null;

  return (
    <section>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-[13.5px] text-ardoise">
          {enCours ? `Recherche dans la presse${sujet ? ` sur ${sujet}` : ""}, une à deux minutes…`
            : data?.manque ? `Il manque ${data.manque} dans le dossier pour chercher.`
            : sujet ? `${articles.length ? `${articles.length} article${articles.length > 1 ? "s" : ""}${masques ? ` dont ${masques} masqué${masques > 1 ? "s" : ""} au client` : ""}` : "Aucun article"} sur ${sujet}${data?.le ? `, cherché le ${leLu(data.le)}` : ""}.` : null}
        </p>
        {!apercu && !data?.manque && (
          <button type="button" onClick={() => relancer.mutate()} disabled={enCours}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-trait px-3 text-[13px] text-craie hover:text-encre disabled:opacity-40" style={{ background: "transparent" }}>
            {enCours ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}Relancer
          </button>
        )}
      </div>
      {isError && <p className="m-0 text-[13.5px] text-ardoise">{error?.message || "La presse n'a pas pu être lue."}</p>}
      {!!articles.length && <CartesPresse articles={articles} dealId={apercu ? null : dealId} />}
    </section>
  );
}
