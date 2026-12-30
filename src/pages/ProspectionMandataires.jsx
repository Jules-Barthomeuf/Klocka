import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { allerA } from "@/lib/aller";
import { toast } from "@/components/ui/avis";
import { TitrePage } from "@/components/mandataire/elements";
import Chargement from "@/components/ui/Chargement";
import { createPageUrl } from "@/utils";

// Les mandataires (10 déc. 2026, Jules : « aller sur un site mandataire et mettre ces mandataires dans un truc de prospection
// exprès » ; « tu coches, puis Ajouter à la liste ; c'est toi qui décides, pas l'IA »). Les annonces relevées depuis
// l'extension (mode Mandataires, « Analyser la page »), regroupées par mandataire toutes sources confondues, classées : les
// murs loués dans les critères comptent fort, les murs libres et les fonds peu, une recherche client dans sa ville donne un
// bonus. Ceux déjà chez nous sont signalés. Rien ne se calcule par l'IA ici (server/prospection-mandataires.js).

const CLE = ["mandataires"];
const BOUTON = "inline-flex h-9 flex-none items-center rounded-full bg-menthe px-4 text-[14px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50";
const prix = (p) => (p ? (p >= 1000000 ? `${String(Math.round(p / 100000) / 10).replace(".", ",")} M€` : `${Math.round(p / 1000)} k€`) : "—");
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;
const EXCLUS = [["bureaux", "Bureaux"], ["profession_liberale", "Professions libérales"], ["autre", "Autres biens"]];

function Criteres({ criteres }) {
  const queryClient = useQueryClient();
  const [prixMax, setPrixMax] = useState(String(criteres.prix_max));
  const [exclus, setExclus] = useState(criteres.exclus);
  useEffect(() => { setPrixMax(String(criteres.prix_max)); setExclus(criteres.exclus); }, [criteres.prix_max, criteres.exclus]);
  const poser = useMutation({
    mutationFn: (c) => base44.request("PUT", "/api/mandataires/criteres", { body: c }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: CLE }),
  });
  const garder = (patch) => poser.mutate({ prix_max: Number(String(prixMax).replace(/\D/g, "")) || criteres.prix_max, exclus, ...patch });
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[16px] bg-surface px-5 py-4">
      <span className="text-[13.5px] text-ardoise">La cible</span>
      <label className="flex items-center gap-2 text-[14px] text-encre">
        Prix au plus
        <input id="prix-max" inputMode="numeric" value={Number(prixMax).toLocaleString("fr-FR")} onChange={(e) => setPrixMax(e.target.value.replace(/\D/g, ""))} onBlur={() => garder({})}
          className="h-9 w-[130px] rounded-full border border-bord-doux bg-transparent px-3 text-[14px] tabular-nums text-encre outline-none focus:border-bord-vif" />
        €
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13.5px] text-ardoise">Sans</span>
        {EXCLUS.map(([cle, mot]) => {
          const actif = exclus.includes(cle);
          return (
            <button key={cle} type="button" aria-pressed={actif} onClick={() => { const e = actif ? exclus.filter((x) => x !== cle) : [...exclus, cle]; setExclus(e); garder({ exclus: e }); }}
              className={`h-8 rounded-full px-3 text-[13px] transition-colors ${actif ? "bg-ctl text-encre" : "text-ardoise"}`} style={actif ? undefined : { background: "transparent" }}>
              {actif && <Check className="mr-1 inline h-3.5 w-3.5" />}{mot}
            </button>
          );
        })}
      </div>
      <span className="text-[13px] text-brume">Murs loués : 10 points par annonce ; murs libres 3, fonds 2 ; +5 si un client cherche dans sa ville.</span>
    </div>
  );
}

export default function ProspectionMandataires() {
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({ queryKey: CLE, queryFn: () => base44.request("GET", "/api/mandataires") });
  const [coches, setCoches] = useState(new Set());
  const [tous, setTous] = useState(false);
  const liste = useMemo(() => (data?.mandataires || []).filter((m) => tous || m.dans_la_cible > 0), [data, tous]);
  const ajouter = useMutation({
    mutationFn: () => base44.request("POST", "/api/mandataires/ajouter", { body: { cles: [...coches] } }),
    onSuccess: (r) => {
      toast.success(r.ajoutes ? `${pluriel(r.ajoutes, "mandataire")} dans la liste « ${r.liste} » de la Prospection.` : "Déjà tous dans la liste.");
      setCoches(new Set());
      queryClient.invalidateQueries({ queryKey: CLE });
    },
    onError: (e) => toast.error(e?.message || "Pas ajouté."),
  });
  const basculer = (cle) => setCoches((c) => { const n = new Set(c); if (n.has(cle)) n.delete(cle); else n.add(cle); return n; });
  if (isLoading) return <Chargement />;
  if (error) return <p className="p-8 text-alerte">{error.message}</p>;
  return (
    <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-6 pb-28 pt-6 max-md:px-4">
      <TitrePage titre="Mandataires" nombre={liste.length || null}
        actions={<button type="button" onClick={() => allerA(createPageUrl("Prospection"))} className="inline-flex h-9 items-center rounded-full px-4 text-[14px] text-craie hover:text-encre" style={{ background: "transparent" }}>Ouvrir la Prospection</button>} />
      <p className="m-0 max-w-[70ch] text-[14px] leading-[1.55] text-ardoise">
        Les annonces relevées avec l'extension (mode Mandataires, « Analyser la page » sur une recherche de local commercial ou de murs), regroupées par mandataire, toutes sources confondues. Cochez ceux à appeler, puis « Ajouter à la liste ».
      </p>
      <Criteres criteres={data.criteres} />
      {!data.mandataires.length ? (
        <p className="m-0 rounded-[16px] border border-dashed border-trait px-5 py-8 text-center text-[14px] text-ardoise">
          Aucune annonce relevée pour l'instant. Dans l'extension, ouvrez le mode Mandataires sur une recherche Leboncoin, IAD, SAFTI ou Capifrance, puis « Analyser la page ».
        </p>
      ) : (
        <div className="flex flex-col">
          <div className="flex items-center justify-between gap-4 pb-2">
            <span className="text-[13.5px] text-ardoise">{pluriel(data.annonces, "annonce")} relevée{data.annonces > 1 ? "s" : ""} · {pluriel(liste.length, "mandataire")}{tous ? "" : " dans la cible"}</span>
            <button type="button" onClick={() => setTous((t) => !t)} className="text-[13.5px] text-craie hover:text-encre" style={{ background: "transparent" }}>{tous ? "Seulement la cible" : "Voir aussi hors cible"}</button>
          </div>
          <div role="table" className="flex flex-col">
            <div role="row" className="grid grid-cols-[28px_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)_56px] items-center gap-4 border-b border-divider px-2 pb-2 text-[12.5px] text-ardoise max-lg:hidden">
              <span /><span>Mandataire</span><span>Dans la cible</span><span>Sa meilleure annonce</span><span>Chez nous</span><span className="text-right">Score</span>
            </div>
            {liste.map((m) => {
              const coche = coches.has(m.cle);
              return (
                <div key={m.cle} role="row" onClick={() => !m.dans_la_liste && basculer(m.cle)}
                  className={`grid cursor-pointer grid-cols-[28px_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.6fr)_minmax(0,1fr)_56px] items-start gap-4 border-b border-divider px-2 py-3.5 text-[14.5px] leading-[21px] transition-colors hover:bg-encre/[0.03] max-lg:grid-cols-[28px_minmax(0,1fr)] ${coche ? "bg-encre/[0.05]" : ""}`}>
                  <span className={`mt-0.5 grid h-5 w-5 place-items-center rounded-[6px] border ${m.dans_la_liste ? "border-transparent bg-ctl text-ardoise" : coche ? "border-menthe bg-menthe text-sur-menthe" : "border-bord-vif"}`} aria-label={m.dans_la_liste ? "Déjà dans la liste" : coche ? "Coché" : "À cocher"}>
                    {(coche || m.dans_la_liste) && <Check className="h-3.5 w-3.5" strokeWidth={2.4} />}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-encre">{m.nom}</span>
                    <span className="block truncate text-[13px] text-ardoise">{[m.reseau, m.villes.slice(0, 2).join(", "), m.telephone].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="min-w-0 text-[13.5px] text-craie max-lg:col-start-2">
                    {[m.par_type.murs_loues ? `${m.par_type.murs_loues} murs loués` : null, m.par_type.murs_libres ? `${m.par_type.murs_libres} murs libres` : null, m.par_type.fonds ? pluriel(m.par_type.fonds, "fonds").replace("fondss", "fonds") : null].filter(Boolean).join(" · ") || "Hors cible"}
                    {m.sites.length > 1 && <span className="block text-[12.5px] text-brume">vu sur {m.sites.join(", ")}</span>}
                  </span>
                  <span className="min-w-0 text-[13.5px] max-lg:col-start-2">
                    {m.exemple ? (
                      <>
                        <span className="block truncate text-encre">{m.exemple.titre}</span>
                        <span className="block text-ardoise">
                          {[prix(m.exemple.prix), m.exemple.rendement ? `${String(m.exemple.rendement).replace(".", ",")} %` : null, m.exemple.ville].filter(Boolean).join(" · ")}
                          {m.exemple.lien && <a href={m.exemple.lien} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="ml-2 inline-flex translate-y-[2px] text-ardoise hover:text-encre" aria-label="Ouvrir l'annonce"><ExternalLink className="h-3.5 w-3.5" /></a>}
                        </span>
                        {m.client && <span className="block truncate text-[12.5px] text-menthe-texte">Client : {m.client.nom}</span>}
                      </>
                    ) : <span className="text-brume">—</span>}
                  </span>
                  <span className="min-w-0 text-[13px] text-ardoise max-lg:col-start-2">{m.dans_la_liste ? "Dans la liste Mandataires" : m.chez_nous || "Pas chez nous"}</span>
                  <span className="text-right font-titre text-[17px] tabular-nums text-encre max-lg:col-start-2 max-lg:text-left">{m.score}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {coches.size > 0 && (
        <div className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full bg-surface-pleine py-2 pl-5 pr-2 shadow-lg" style={{ boxShadow: "inset 0 0 0 1px var(--k-bord-doux), 0 18px 40px rgb(0 0 0 / .25)" }}>
          <span className="text-[14px] text-encre">{pluriel(coches.size, "mandataire")} coché{coches.size > 1 ? "s" : ""}</span>
          <button type="button" onClick={() => ajouter.mutate()} disabled={ajouter.isPending} className={BOUTON}>{ajouter.isPending ? "J'ajoute…" : "Ajouter à la liste"}</button>
        </div>
      )}
    </div>
  );
}
