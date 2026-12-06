import React, { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, Eye, EyeOff, Loader2, RotateCw } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { dateLue, useMasquerArticle } from "@/components/analyse/CartesPresse";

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
  const masquer = useMasquerArticle(apercu ? null : dealId);
  const sujet = data?.locataire && data?.ville ? `« ${data.locataire} » à ${data.ville}` : null;

  // Les plus récents d'abord ; sans date, à la fin.
  const tries = [...articles].sort((x, y) => String(y.date || "").localeCompare(String(x.date || "")));

  // Refonte du 5 déc. 2026 (Jules : « redesign l'onglet Presse ») : au dessin des tableaux de l'Analyse, plus de cartes à
  // une de journal dessinée. Le titre `.k-section-titre` « Dans la presse » et le nombre d'articles, ce qu'on a cherché
  // dessous en `ardoise` ; une carte `k-card` en lignes : la pastille du journal (son initiale), le titre de l'article,
  // le journal et la date, le résumé s'il y en a ; à droite, masquer au client et lire l'article. Les Actualités du
  // projet gardent les cartes (CartesPresse).
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3 px-1">
        <div className="min-w-0">
          <h3 className="k-section-titre">Dans la presse</h3>
          <p className="m-0 mt-1 text-[13px] text-ardoise">
            {enCours ? `Recherche dans la presse${sujet ? ` sur ${sujet}` : ""}, une à deux minutes…`
              : data?.manque ? `Il manque ${data.manque} dans le dossier pour chercher.`
              : sujet ? `Recherche sur ${sujet}${data?.le ? `, le ${leLu(data.le)}` : ""}${masques ? ` · ${masques} masqué${masques > 1 ? "s" : ""} au client` : ""}` : null}
          </p>
        </div>
        <span className="flex flex-none items-center gap-3">
          {!!articles.length && <span className="text-[13px] text-ardoise">{articles.length} article{articles.length > 1 ? "s" : ""}</span>}
          {!apercu && !data?.manque && (
            <button type="button" onClick={() => relancer.mutate()} disabled={enCours} className="k-btn k-btn--verre !h-9 !px-3.5 !text-[13.5px]">
              {enCours ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RotateCw className="h-3.5 w-3.5" />}Relancer
            </button>
          )}
        </span>
      </div>
      {isError && <p className="k-card m-0 px-[22px] py-4 text-[14px] text-ardoise">{error?.message || "La presse n'a pas pu être lue."}</p>}
      {!enCours && !isError && !data?.manque && !articles.length && <p className="k-card m-0 px-[22px] py-5 text-[14px] text-ardoise">Aucun article trouvé{sujet ? ` sur ${sujet}` : ""}.</p>}
      {enCours && !articles.length && (
        <div className="k-card">
          {[0, 1, 2].map((i) => (
            <div key={i} className={`flex items-center gap-4 px-[22px] py-4 ${i ? "border-t border-trait" : ""}`}>
              <span className="kskel h-11 w-11 flex-none rounded-[12px] bg-ctl" />
              <span className="flex flex-1 flex-col gap-2"><span className="h-3 w-3/5 animate-pulse rounded-full bg-ctl" /><span className="h-2.5 w-1/4 animate-pulse rounded-full bg-ctl" /></span>
            </div>
          ))}
        </div>
      )}
      {!!tries.length && (
        <div className="k-card">
          {tries.map((a, i) => <LigneArticle key={a.url} a={a} premiere={i === 0} dealId={apercu ? null : dealId} masquer={masquer} />)}
        </div>
      )}
    </section>
  );
}

/** Un article : l'initiale du journal, le titre, le journal et la date, le résumé ; masquer au client et lire, à droite. */
function LigneArticle({ a, premiere, dealId, masquer }) {
  const initiale = String(a.media || a.titre || "?").replace(/^(le|la|les|l')\s*/i, "").trim()[0]?.toUpperCase() || "?";
  const enCours = masquer.isPending && masquer.variables?.url === a.url;
  return (
    <div className={`group relative flex items-start gap-4 px-[22px] py-4 transition-colors hover:bg-encre/[0.025] ${premiere ? "" : "border-t border-trait"}`}>
      <a href={a.url} target="_blank" rel="noopener noreferrer" aria-label={`${a.titre}${a.media ? `, ${a.media}` : ""}`} className="absolute inset-0 z-[1]" />
      <span aria-hidden className={`grid h-11 w-11 flex-none place-items-center rounded-[12px] bg-ctl font-titre text-[18px] text-encre ${a.masque ? "opacity-50" : ""}`}>{initiale}</span>
      <span className={`min-w-0 flex-1 ${a.masque ? "opacity-50" : ""}`}>
        <span className="block text-[15px] leading-[22px] text-encre group-hover:underline group-hover:decoration-bord-vif group-hover:underline-offset-4">{a.titre}</span>
        <span className="mt-0.5 block text-[13px] leading-[18px] text-ardoise">
          {[a.media, dateLue(a.date)].filter(Boolean).join(" · ") || "Source inconnue"}
          {a.masque && <span className="ml-2 inline-flex items-center gap-1.5 text-alerte"><span className="h-1.5 w-1.5 rounded-full bg-alerte" />Masqué au client</span>}
        </span>
        {a.resume && <span className="mt-1.5 line-clamp-2 block text-[14px] leading-[21px] text-craie">{a.resume}</span>}
      </span>
      <span className="relative z-[2] flex flex-none items-center gap-1 self-center">
        {dealId && (
          <button type="button" onClick={() => masquer.mutate({ url: a.url, masque: !a.masque })} disabled={enCours}
            aria-label={a.masque ? "Remontrer l'article" : "Masquer l'article"} title={a.masque ? "Remontrer l'article au client" : "Masquer l'article au client"}
            className="grid h-8 w-8 place-items-center rounded-full text-ardoise opacity-0 transition hover:bg-ctl hover:text-encre focus-visible:opacity-100 group-hover:opacity-100 disabled:opacity-50 max-md:opacity-100" style={{ background: "transparent" }}>
            {enCours ? <Loader2 className="h-4 w-4 animate-spin" /> : a.masque ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          </button>
        )}
        <a href={a.url} target="_blank" rel="noopener noreferrer" aria-label="Lire l'article" title="Lire l'article"
          className="grid h-8 w-8 place-items-center rounded-full text-ardoise transition hover:bg-ctl hover:text-encre group-hover:text-encre">
          <ArrowUpRight className="h-4 w-4" />
        </a>
      </span>
    </div>
  );
}
