import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, Loader2 } from "lucide-react";
import { base44 } from "@/api/base44Client";

// Ses appels, un par un (20 déc. 2026, Jules : « dans la page Relance, je veux pouvoir relire la transcription de chaque
// appel, en tout cas voir le résumé complet »). Sous l'historique : la date, qui a appelé, l'issue, le résumé en entier,
// et la transcription au clic (ou ses phrases gardées, quand la transcription ne l'est pas). Sans IA : ce qui est en base
// (server/prospection/boite-promesses.js, appelsDeLAgent). Un agent du carnet, ou l'agence de prospection de l'écran d'appel.

const ISSUES = { a_des_murs: "A un bien", veut_mail: "Veut un mail", interesse: "Intéressé", a_rappeler: "À rappeler", autre: "Autre", pas_de_murs: "Pas de bien", repondeur: "Répondeur", pas_de_reponse: "Pas de réponse", pas_interesse: "Pas intéressé" };
const jourCourt = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "");

function Appel({ x, ouvert: ouvertAuDepart, marque }) {
  const [ouvert, setOuvert] = useState(ouvertAuDepart);
  const citations = x.citations || [];
  const aLire = x.transcription || citations.length;
  return (
    <div className="flex flex-col gap-1.5 border-t border-trait py-3 first:border-t-0 first:pt-0">
      <span className="text-[12px] text-brume">{[jourCourt(x.le), x.appelant?.qui, ISSUES[x.issue] || x.issue, marque].filter(Boolean).join(" · ")}</span>
      {x.resume ? <p className="m-0 whitespace-pre-line text-[14px] leading-[1.55] text-encre">{x.resume}</p> : <p className="m-0 text-[13px] text-brume">Pas de résumé pour cet appel.</p>}
      {x.notes && <p className="m-0 whitespace-pre-line text-[13px] text-ardoise">Notes : {x.notes}</p>}
      {aLire ? (
        <>
          <button type="button" onClick={() => setOuvert((v) => !v)} aria-expanded={ouvert}
            className="inline-flex items-center gap-1 self-start text-[13px] text-ardoise transition-colors hover:text-encre" style={{ background: "transparent" }}>
            {x.transcription ? (ouvert ? "Masquer la transcription" : "Lire la transcription") : (ouvert ? "Masquer ses phrases" : "Ses phrases (transcription non gardée)")}
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${ouvert ? "rotate-180" : ""}`} />
          </button>
          {ouvert && (x.transcription
            ? <p className="m-0 max-h-[360px] overflow-y-auto whitespace-pre-wrap rounded-[12px] bg-relief px-3 py-2 text-[13px] leading-[1.55] text-encre">{x.transcription}</p>
            : <div className="flex flex-col gap-1">{citations.map((c, i) => <span key={i} className="text-[13px] text-encre">« {c} »</span>)}</div>)}
        </>
      ) : <span className="text-[12px] text-brume">Appel non enregistré : ni transcription ni phrase gardée.</span>}
    </div>
  );
}

export default function AppelsTranscrits({ agentId = null, agenceId = null, appelId = null, titre = "Ses appels" }) {
  const cle = agentId ? `agent=${encodeURIComponent(agentId)}` : `agence=${encodeURIComponent(agenceId || "")}`;
  const { data, isLoading, error } = useQuery({
    queryKey: ["appels-transcrits", agentId, agenceId],
    queryFn: () => base44.request("GET", `/api/prospection/fiches-promises/appels?${cle}`),
    enabled: !!(agentId || agenceId),
    staleTime: 60_000,
  });
  if (!agentId && !agenceId) return null;
  const appels = data?.appels || [];
  return (
    <div className="flex flex-col gap-2">
      {titre && <span className="text-[12.5px] text-ardoise">{titre}{appels.length ? ` · ${appels.length}` : ""}</span>}
      {isLoading ? <p className="m-0 flex items-center gap-2 text-[13px] text-ardoise"><Loader2 className="h-3.5 w-3.5 animate-spin" />Lecture des appels…</p>
        : error ? <p className="m-0 text-[13px] text-ardoise">Les appels ne se lisent pas.</p>
          : !appels.length ? <p className="m-0 text-[13px] text-ardoise">Aucun appel gardé.</p>
            : <div className="flex flex-col">{appels.map((x) => <Appel key={x.id} x={x} ouvert={false} marque={x.id === appelId ? "l'appel de la ligne" : null} />)}</div>}
    </div>
  );
}
