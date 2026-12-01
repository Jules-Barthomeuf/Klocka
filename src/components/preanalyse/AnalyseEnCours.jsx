import React, { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { base44 } from "@/api/base44Client";

// La pastille de l'analyse en cours (1er déc. 2026, Jules : « une notification flottante en bas à gauche qui reste tout
// le temps : votre dossier est en train d'être analysé, le nombre de pièces analysées sur le total, qui augmente petit à
// petit, un rond autour en couleur système ; pas trop grosse ; quand c'est fini, un check ; on clique, on va dessus »).
// Le serveur retient l'analyse lancée et lit son avancement (server/deal/data-room.js, analysesSuivies).

export const CLE_ANALYSES = ["analyses-en-cours"];

/** Les analyses lancées par soi ; interrogées toutes les deux secondes tant que l'une tourne. Relues au lancement. */
export function useAnalysesEnCours(actif) {
  const { data } = useQuery({
    queryKey: CLE_ANALYSES,
    queryFn: () => base44.request("GET", "/api/preanalyse/analyses-en-cours"),
    enabled: actif,
    refetchInterval: (q) => ((q.state.data?.analyses || []).some((a) => !a.fini) ? 2000 : 60000),
  });
  return data?.analyses || [];
}

/** Le rond : l'avancement à l'accent de l'application, le check une fois fini. */
function Rond({ part, fini }) {
  const r = 15;
  const tour = 2 * Math.PI * r;
  return (
    <span className="relative grid h-9 w-9 flex-none place-items-center">
      <svg viewBox="0 0 36 36" className="absolute inset-0 h-9 w-9 -rotate-90" aria-hidden>
        <circle cx="18" cy="18" r={r} fill="none" stroke="currentColor" strokeWidth="3" className="text-trait" />
        <circle cx="18" cy="18" r={r} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" className="text-menthe transition-[stroke-dashoffset] duration-700 ease-out"
          strokeDasharray={tour} strokeDashoffset={tour * (1 - Math.max(0.04, Math.min(1, part)))} />
      </svg>
      {fini && <span className="grid h-[22px] w-[22px] place-items-center rounded-full bg-menthe text-sur-menthe"><Check className="h-3.5 w-3.5" strokeWidth={2.6} /></span>}
    </span>
  );
}

function Pastille({ a, onOuvrir, onFermer }) {
  const titre = a.fini ? "Votre dossier est analysé" : "Votre dossier est en train d'être analysé";
  const detail = `${a.nom} · ${a.lues} / ${a.total} pièce${a.total > 1 ? "s" : ""}${a.fini && a.erreurs ? `, ${a.erreurs} non lue${a.erreurs > 1 ? "s" : ""}` : ""}`;
  return (
    <div className="alx-entree flex w-[320px] max-w-[calc(100vw-32px)] items-center gap-3 rounded-[16px] border border-trait bg-surface-pleine py-2.5 pl-3 pr-2 text-encre shadow-[0_18px_40px_rgb(0_0_0/0.18)]">
      <button type="button" onClick={onOuvrir} title="Aller à l'analyse" className="flex min-w-0 flex-1 items-center gap-3 text-left" style={{ background: "transparent" }}>
        <Rond part={a.total ? a.lues / a.total : 0} fini={a.fini} />
        <span className="min-w-0">
          <span className="block truncate text-[13.5px] text-encre">{titre}</span>
          <span className="mt-0.5 block truncate text-[12.5px] tabular-nums text-ardoise">{detail}</span>
        </span>
      </button>
      {a.fini && (
        <button type="button" onClick={onFermer} aria-label="Fermer" title="Fermer"
          className="grid h-7 w-7 flex-none place-items-center rounded-full text-ardoise hover:text-encre" style={{ background: "transparent" }}>
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

/** Les pastilles, dans la pile du bas à gauche (avec celles de l'agent qui rentre le projet). */
export default function AnalysesEnCours({ actif }) {
  const analyses = useAnalysesEnCours(actif);
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  // Une analyse finie relit le dossier : ses onglets montrent ce qui vient d'être lu.
  const avant = useRef({});
  useEffect(() => {
    for (const a of analyses) {
      if (avant.current[a.deal_id] === false && a.fini) {
        queryClient.invalidateQueries({ queryKey: ["analyse-pieces", a.deal_id] });
        queryClient.invalidateQueries({ queryKey: ["autres-pieces", a.deal_id] });
        queryClient.invalidateQueries({ queryKey: ["depots", a.deal_id] });
      }
      avant.current[a.deal_id] = a.fini;
    }
  }, [analyses, queryClient]);
  if (!analyses.length) return null;
  const fermer = (dealId) => {
    queryClient.setQueryData(CLE_ANALYSES, (d) => ({ analyses: (d?.analyses || []).filter((x) => x.deal_id !== dealId) }));
    base44.request("POST", `/api/preanalyse/dossiers/${dealId}/analyse-suivie/fermer`).catch(() => {});
  };
  const ouvrir = (a) => {
    // Le dossier s'ouvre sur l'Analyse, à l'onglet de la première pièce lue (WorkflowDeal lit les deux mémoires) ; déjà
    // ouvert, il y va par l'évènement.
    try {
      sessionStorage.setItem(`klocka_vue_${a.deal_id}`, JSON.stringify({ vue: "analyse", le: new Date().toISOString() }));
      if (a.onglet) localStorage.setItem("klocka_grille_analyse", a.onglet);
    } catch { /* sans mémoire */ }
    navigate(`/Dossiers?deal_id=${encodeURIComponent(a.deal_id)}`);
    window.dispatchEvent(new CustomEvent("klocka:aller-analyse", { detail: { deal_id: a.deal_id, onglet: a.onglet || null } }));
    if (a.fini) fermer(a.deal_id);
  };
  return analyses.map((a) => <Pastille key={a.deal_id} a={a} onOuvrir={() => ouvrir(a)} onFermer={() => fermer(a.deal_id)} />);
}
