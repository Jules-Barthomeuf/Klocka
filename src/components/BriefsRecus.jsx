import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, X } from "lucide-react";
import { base44 } from "@/api/base44Client";

/**
 * « Brief prêt » (19 déc. 2026, Jules : « on assigne un projet à un client, on a directement le briefing, qu'on reçoit sur
 * l'application ») : une carte en bas au milieu de l'écran pour celui qui vient d'assigner ; Lire ouvre la page du brief
 * (/Brief), « Plus tard » la ferme. Rien d'autre ne s'envoie.
 */
export default function BriefsRecus() {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["briefs-a-lire"], queryFn: () => base44.request("GET", "/api/briefs/a-lire"), refetchInterval: 15_000, staleTime: 10_000, retry: false });
  const plusTard = useMutation({
    mutationFn: (id) => base44.request("POST", `/api/briefs/${id}/plus-tard`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["briefs-a-lire"] }),
  });
  const liste = q.data?.briefs || [];
  const b = liste[0];
  if (!b || window.location.pathname.startsWith("/Brief")) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-5 z-[65] flex justify-center px-3 print:hidden max-md:bottom-24">
    <section aria-label="Brief prêt" className="k-doux pointer-events-auto flex w-[420px] max-w-full items-center gap-3.5 rounded-[20px] bg-surface-pleine py-3.5 pl-4 pr-3 text-encre shadow-[var(--k-pop-shadow)]">
      <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-encre/[0.06]"><FileText className="h-[18px] w-[18px]" strokeWidth={1.7} /></span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[12.5px] text-ardoise">Brief prêt{liste.length > 1 ? ` · ${liste.length}` : ""}</span>
        <span className="truncate text-[14.5px]">{b.projet} pour {b.client}</span>
      </span>
      <a href={`/Brief?id=${encodeURIComponent(b.id)}`} className="k-pastille-ronde k-pastille-ronde--texte flex-none text-encre no-underline">Lire</a>
      <button type="button" onClick={() => plusTard.mutate(b.id)} aria-label="Plus tard" title="Plus tard" className="grid h-8 w-8 flex-none place-items-center rounded-full text-ardoise hover:bg-encre/[0.08] hover:text-encre" style={{ background: "transparent" }}>
        <X className="h-3.5 w-3.5" />
      </button>
    </section>
    </div>
  );
}
