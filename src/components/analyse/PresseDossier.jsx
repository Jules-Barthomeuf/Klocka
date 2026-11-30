import React, { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Loader2, RotateCw } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";

// L'onglet Presse de l'Analyse (30 nov. 2026, Jules : « voir ce qui est dit dans la presse, par exemple K-Way à Quimper :
// un article sur le magasin qui s'est fait piller ; juste des liens sur ce que ça a trouvé »). Une recherche web sur le
// locataire dans sa ville, lancée à la première ouverture et gardée trente jours (server/deal/presse.js) ; « Relancer »
// la refait. Les articles en lignes : le média et la date, le titre en lien, une phrase.

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const dateLue = (d) => {
  const m = String(d || "").match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
  if (!m) return null;
  const mois = m[2] ? MOIS[Number(m[2]) - 1] : null;
  return [m[3] ? Number(m[3]) : null, mois, m[1]].filter(Boolean).join(" ");
};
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
  const sujet = data?.locataire && data?.ville ? `« ${data.locataire} » à ${data.ville}` : null;

  return (
    <section className="max-w-[760px]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-[13.5px] text-ardoise">
          {enCours ? `Recherche dans la presse${sujet ? ` sur ${sujet}` : ""}, une à deux minutes…`
            : data?.manque ? `Il manque ${data.manque} dans le dossier pour chercher.`
            : sujet ? `${articles.length ? `${articles.length} article${articles.length > 1 ? "s" : ""}` : "Aucun article"} sur ${sujet}${data?.le ? `, cherché le ${leLu(data.le)}` : ""}.` : null}
        </p>
        {!apercu && !data?.manque && (
          <button type="button" onClick={() => relancer.mutate()} disabled={enCours}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-trait px-3 text-[13px] text-craie hover:text-encre disabled:opacity-40" style={{ background: "transparent" }}>
            {enCours ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}Relancer
          </button>
        )}
      </div>
      {isError && <p className="m-0 text-[13.5px] text-ardoise">{error?.message || "La presse n'a pas pu être lue."}</p>}
      {!!articles.length && (
        <ul className="m-0 list-none border-y border-trait p-0">
          {articles.map((a, i) => (
            <li key={a.url} className={i ? "border-t border-trait" : ""}>
              <a href={a.url} target="_blank" rel="noreferrer" className="group block px-2 py-4 hover:bg-relief/50">
                <span className="block text-[12.5px] text-ardoise">{[a.media, dateLue(a.date)].filter(Boolean).join(" · ")}</span>
                <span className="mt-0.5 flex items-start gap-1.5 text-[16px] leading-[1.35] text-encre">
                  <span className="min-w-0">{a.titre}</span>
                  <ExternalLink className="mt-1 h-3.5 w-3.5 flex-none text-ardoise group-hover:text-menthe" />
                </span>
                {a.resume && <span className="mt-1 block text-[13.5px] leading-[1.45] text-ardoise">{a.resume}</span>}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
