import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import OngletsSuivi from "@/components/OngletsSuivi";
import { base44 } from "@/api/base44Client";
import { TitrePage } from "@/components/mandataire/elements";
import Chargement from "@/components/ui/Chargement";
import { PAGE_SUIVI, TITRE_SECTION } from "@/components/monitoring/DessinSuivi";

// Suivi > Simulateur (5 déc. 2026, Jules : « le simulateur, c'est une mine d'or : ce que le client cherche à voir, ses
// doutes, ses craintes ; on s'en sert pour notre communication ») : les sessions des clients, celles en cours en tête
// (relues toutes les 15 secondes), avec le projet, les vues ouvertes et chaque échange avec l'IA, mot pour mot.

const VUES = { ia: "IA", graphiques: "Graphiques", revente: "Revente", scenarios: "Négociation", avance: "Paramètres avancés" };
const heure = (iso) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const jour = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });

function Session({ s }) {
  const [ouverte, setOuverte] = useState(s.en_ce_moment || (s.messages?.length > 0 && s.messages.length <= 6));
  const vues = [...new Set((s.vues || []).map((v) => VUES[v.vue] || v.vue))];
  return (
    <li className="border-t border-divider first:border-t-0">
      <button type="button" onClick={() => setOuverte((o) => !o)} aria-expanded={ouverte}
        className={`flex w-full items-center gap-4 rounded-none border-0 px-2 py-3.5 text-left transition-colors hover:!bg-encre/[0.05] ${ouverte ? "!bg-encre/[0.03]" : ""}`} style={{ background: "transparent" }}>
        <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-ctl text-[14px] font-medium text-encre">{String(s.nom || "?")[0].toUpperCase()}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-[15px] text-encre">
            <span className="truncate">{s.nom}</span>
            {s.en_ce_moment && <span className="inline-flex flex-none items-center gap-1.5 text-[12px] text-pos"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-pos" />en ce moment</span>}
          </span>
          <span className="block truncate text-[13px] text-ardoise">
            {[s.projet, `${jour(s.ouverte_le)} à ${heure(s.ouverte_le)}`, vues.length ? `vu : ${vues.join(", ")}` : null].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="flex-none text-[13.5px] text-ardoise">{s.messages?.length ? `${s.messages.length} question${s.messages.length > 1 ? "s" : ""}` : "sans question"}</span>
        <ChevronDown className={`h-4 w-4 flex-none text-ardoise transition-transform duration-300 ${ouverte ? "rotate-180" : ""}`} />
      </button>
      {ouverte && s.messages?.length > 0 && (
        <div className="space-y-3 bg-encre/[0.03] px-2 pb-5 pl-[60px] pt-1 duration-300 animate-in fade-in">
          {s.messages.map((m, i) => (
            <div key={i} className="text-[14px] leading-[1.55]">
              <p className="m-0 text-encre"><span className="mr-2 text-[12px] text-ardoise">{heure(m.le)}</span>« {m.question} »</p>
              {m.reponse && <p className="m-0 mt-1 text-[14px] text-craie">{m.reponse}</p>}
            </div>
          ))}
        </div>
      )}
    </li>
  );
}

export default function SuiviSimulateur() {
  const { data, isLoading } = useQuery({
    queryKey: ["sessions-simulateur"],
    queryFn: () => base44.request("GET", "/api/simulateur/sessions"),
    refetchInterval: 15000,
  });
  const sessions = data?.sessions || [];
  const questions = sessions.reduce((n, s) => n + (s.messages?.length || 0), 0);
  return (
    // La même mise en page que les autres onglets du Suivi (6 déc. 2026) : le titre et les pastilles au même endroit ; la
    // liste sans carte, au dessin des tableaux de l'Analyse (un filet `divider` par ligne, le survol en voile).
    <div className={`min-h-screen text-encre ${PAGE_SUIVI}`}>
    <div className="mx-auto max-w-[1100px] px-5 pb-16 pt-[22px] md:px-8">
      <TitrePage titre="Suivi" className="mb-3" />
      <OngletsSuivi className="mb-4" />
      <div className="mt-8 flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className={TITRE_SECTION}>Les clients sur le simulateur</h2>
          <span className="text-[13px] text-ardoise">{sessions.length} session{sessions.length > 1 ? "s" : ""} · {questions} question{questions > 1 ? "s" : ""} à l'IA</span>
        </div>
        {isLoading ? <Chargement titre="Les sessions" /> : sessions.length ? (
          <ul className="m-0 list-none border-t border-divider p-0">{sessions.map((s) => <Session key={s.id} s={s} />)}</ul>
        ) : (
          <p className="m-0 border-t border-divider px-2 py-5 text-[14px] text-ardoise">Aucun client n'a encore ouvert le simulateur. Les sessions apparaîtront ici en direct, avec leurs questions à l'IA.</p>
        )}
      </div>
    </div>
    </div>
  );
}
