import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader2, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { base44 } from "@/api/base44Client";
import { createPageUrl } from "@/utils";
import { toast } from "@/components/ui/avis";

// Mes relances du jour, en tête de « À faire » (1er déc. 2026, Jules). Un agent, un analyste : seules les miennes,
// cinq par jour, figées à la première lecture (server/prospection/mes-relances.js). Un clic sur la carte ouvre le mode
// appel sur la première à faire, un clic sur une ligne sur celle-là ; l'appel validé la coche, rien ne la remplace. Les
// cinq faites, « Bravo » au milieu et « Ajouter 5 » en haut. Dessous, « Est-ce à toi ? » pour les agents que plusieurs ont appelés.

const CLE = ["mes-relances"];
export const useMesRelances = ({ enabled = true } = {}) => useQuery({ queryKey: CLE, queryFn: () => base44.request("GET", "/api/prospection/mes-relances"), staleTime: 30_000, refetchInterval: 120_000, retry: false, enabled });

const libelleAgent = (x) => [x.nom, x.agence && x.agence !== x.nom ? x.agence : null].filter(Boolean).join(" · ") || "Agent";

export default function RelancesDuJour() {
  const { data } = useMesRelances();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [repondues, setRepondues] = useState(() => new Set());
  const plus = useMutation({
    mutationFn: () => base44.request("POST", "/api/prospection/mes-relances/plus"),
    onSuccess: (r) => queryClient.setQueryData(CLE, r),
    onError: (e) => toast.error(e?.message || "Pas de relance en plus."),
  });
  const repondre = useMutation({
    mutationFn: ({ q, oui }) => base44.request("POST", "/api/prospection/mes-relances/a-moi", { body: { agent_id: q.agent_id, agence_id: q.agence_id, oui } }),
    onMutate: ({ q }) => setRepondues((s) => new Set(s).add(q.cle)),
    onSuccess: (r, { q, oui }) => {
      queryClient.invalidateQueries({ queryKey: CLE });
      toast.success(oui ? `${libelleAgent(q)} est à toi` : `${libelleAgent(q)} n'est pas à toi`, {
        action: { mot: "Annuler", faire: () => base44.request("POST", "/api/prospection/mes-relances/a-moi/annuler", { body: { avant: r.avant } }).then(() => { setRepondues((s) => { const n = new Set(s); n.delete(q.cle); return n; }); queryClient.invalidateQueries({ queryKey: CLE }); }) },
      });
    },
    onError: (e, { q }) => { setRepondues((s) => { const n = new Set(s); n.delete(q.cle); return n; }); toast.error(e?.message || "La réponse n'a pas été notée."); },
  });
  // Supprimer une relance (1er déc. 2026, Jules) : elle sort des relances, sans notification (Jules : « pas besoin »).
  const supprimer = useMutation({
    mutationFn: (x) => base44.request("POST", "/api/prospection/mes-relances/supprimer", { body: { cle: x.cle } }),
    onMutate: (x) => queryClient.setQueryData(CLE, (d) => (d ? { ...d, lot: (d.lot || []).filter((y) => y.cle !== x.cle) } : d)),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CLE }),
    onError: (e) => { queryClient.invalidateQueries({ queryKey: CLE }); toast.error(e?.message || "La relance n'a pas été supprimée."); },
  });
  // « Pas à moi » au survol d'une relance (2 déc. 2026, Jules) : l'agent n'est plus à moi, il sort de mon lot et sa place
  // se remplit de la suivante ; « Annuler » le remet.
  const pasAMoi = useMutation({
    mutationFn: (x) => base44.request("POST", "/api/prospection/mes-relances/pas-a-moi", { body: { cle: x.cle } }),
    onMutate: (x) => queryClient.setQueryData(CLE, (d) => (d ? { ...d, lot: (d.lot || []).filter((y) => y.cle !== x.cle) } : d)),
    onSuccess: (r, x) => {
      queryClient.invalidateQueries({ queryKey: CLE });
      toast.success(`${libelleAgent(x)} n'est plus à toi`, {
        action: { mot: "Annuler", faire: () => base44.request("POST", "/api/prospection/mes-relances/pas-a-moi/annuler", { body: { avant: r.avant } }).then(() => queryClient.invalidateQueries({ queryKey: CLE })) },
      });
    },
    onError: (e) => { queryClient.invalidateQueries({ queryKey: CLE }); toast.error(e?.message || "La relance n'a pas été retirée."); },
  });
  if (!data?.ok) return null;
  const lot = data.lot || [];
  const questions = (data.questions || []).filter((q) => !repondues.has(q.cle));
  // Les cinq du jour ne se remplacent pas (1er déc. 2026, Jules : « sinon c'est pas motivant ») : faites, la liste laisse
  // place à « Bravo » au milieu de la carte, et « Ajouter 5 » sur la ligne du titre s'il en reste ; un lot vide (rien de
  // dû au matin) propose d'en ajouter si d'autres sont venues.
  const toutesFaites = !!data.terminees || (lot.length > 0 && lot.every((x) => x.fait));
  const aCharger = !lot.length && !toutesFaites && data.restantes > 0;
  if (!lot.length && !toutesFaites && !aCharger && !questions.length) return null;
  const n = Math.min(data.par_jour, data.restantes || 0);
  const fini = toutesFaites || aCharger;
  const ouvrir = (cle = null) => navigate(`${createPageUrl("Prospection")}?relances=1${cle ? `&cle=${encodeURIComponent(cle)}` : ""}`);

  return (
    <>
      {(lot.length > 0 || toutesFaites || aCharger) && (
        <section className="k-voile-carte flex flex-col rounded-[16px] px-4 pb-2 pt-3">
          <div className="flex items-center gap-2 pb-1">
            <button type="button" onClick={() => ouvrir()} disabled={fini} className="flex min-w-0 flex-1 items-center text-left disabled:cursor-default" style={{ background: "transparent" }}
              aria-label={fini ? "Relances du jour faites" : "Ouvrir le mode appel sur mes relances"}>
              <h3 className="m-0 text-[12px] font-medium uppercase tracking-[0.08em] text-brume">Relances</h3>
            </button>
            {/* Faites : « Ajouter 5 » sur la ligne du titre (1er déc. 2026, Jules) ; sinon le compte. */}
            {fini ? (data.restantes > 0 && (
              <button type="button" onClick={() => plus.mutate()} disabled={plus.isPending}
                className="inline-flex items-center gap-1.5 text-[13.5px] text-craie transition-colors hover:text-encre disabled:opacity-60" style={{ background: "transparent" }}>
                {plus.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Ajouter {n}
              </button>
            )) : <span className="text-[13.5px] tabular-nums text-ardoise">{data.faites} / {lot.length}</span>}
          </div>
          {fini ? (
            // « Bravo » au milieu de la carte, dans les deux sens (1er déc. 2026, Jules : « vraiment au milieu »).
            <div className="flex min-h-[120px] items-center justify-center px-2 py-4 text-center">
              <span className="text-[15px] leading-[1.45] text-encre [text-wrap:balance]">
                {aCharger ? "D'autres relances t'attendent." : data.restantes ? "Bravo, tes relances du jour sont faites." : "Bravo, plus rien à relancer aujourd'hui."}
              </span>
            </div>
          ) : (
            <ul className="m-0 list-none p-0">
              {lot.map((x) => (
                <li key={x.cle} className="group/ligne flex items-start gap-3 py-[7px]">
                  <span className={`mt-[3px] grid h-[17px] w-[17px] flex-none place-items-center rounded-[5px] border-[1.5px] ${x.fait ? "border-menthe bg-menthe text-sur-menthe" : "border-bord-vif text-transparent"}`} aria-hidden>
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                  <button type="button" onClick={() => ouvrir(x.cle)} disabled={x.fait}
                    className={`flex min-w-0 flex-1 flex-col pt-px text-left ${x.fait ? "" : "group"}`} style={{ background: "transparent" }}>
                    <span className={`break-words text-[15px] leading-[1.4] ${x.fait ? "text-ardoise line-through decoration-ardoise" : "text-encre group-hover:text-menthe"}`}>{libelleAgent(x)}</span>
                  </button>
                  {!x.fait && (
                    <button type="button" onClick={() => pasAMoi.mutate(x)} title="Cet agent n'est pas le tien : la relance passe à celui qui l'a appelé"
                      className="mt-px h-[22px] flex-none whitespace-nowrap rounded-full px-2 text-[12.5px] text-ardoise opacity-0 transition-opacity hover:bg-relief hover:text-encre focus-visible:opacity-100 group-hover/ligne:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
                      Pas à moi
                    </button>
                  )}
                  {!x.fait && (
                    <button type="button" onClick={() => supprimer.mutate(x)} aria-label={`Supprimer la relance : ${libelleAgent(x)}`} title="Supprimer la relance"
                      className="mt-px grid h-[22px] w-[22px] flex-none place-items-center rounded-full text-ardoise opacity-0 transition-opacity hover:text-alerte focus-visible:opacity-100 group-hover/ligne:opacity-100 max-md:opacity-100" style={{ background: "transparent" }}>
                      <X className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      {questions.length > 0 && (
        <section className="k-voile-carte rounded-[16px] px-4 pb-2 pt-3">
          <h3 className="m-0 pb-1 text-[12px] font-medium uppercase tracking-[0.08em] text-brume">Est-ce à toi ?{data.questions_total > questions.length ? <span className="ml-1.5 normal-case tracking-normal tabular-nums">{data.questions_total}</span> : null}</h3>
          <ul className="m-0 list-none p-0">
            {questions.map((q) => (
              <li key={q.cle} className="flex flex-col gap-1.5 border-t border-trait py-2.5 first:border-t-0">
                <span className="break-words text-[15px] leading-[1.4] text-encre">{libelleAgent(q)}</span>
                <span className="text-[12.5px] leading-[1.45] text-ardoise">
                  {q.toute_l_equipe ? "Personne de l'équipe n'est noté dessus." : q.autres?.length ? `Appelé aussi par ${q.autres.join(", ")}.` : null}
                  {q.appels?.[0] ? ` Dernier appel : ${new Date(q.appels[0].le).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}, ${q.appels[0].par}${q.appels[0].issue ? `, ${q.appels[0].issue.toLowerCase()}` : ""}.` : ""}
                </span>
                <span className="flex gap-2">
                  <button type="button" onClick={() => repondre.mutate({ q, oui: true })} className="inline-flex h-8 items-center rounded-full bg-menthe px-4 text-[13px] text-sur-menthe hover:bg-menthe-survol">Oui, à moi</button>
                  <button type="button" onClick={() => repondre.mutate({ q, oui: false })} className="inline-flex h-8 items-center rounded-full border border-bord-doux px-4 text-[13px] text-craie transition-colors hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>Non</button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
