import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";

// Les limites de Klock (22 déc. 2026, Jules : « un document où je coche oui ou non aux choses qu'il a le droit de faire ;
// ensuite il reste dans ses limites ») : Oui, il le fait seul ; Non, il demande d'abord dans sa carte en bas à droite.
// Jules seul (le serveur refuse les autres). Chaque clic s'enregistre ; Klock relit la liste avant chaque remarque
// (server/clone-limites.js). « Toujours non » : les règles de Klocka, qui ne se cochent pas.

export default function LimitesKlock() {
  const queryClient = useQueryClient();
  const q = useQuery({ queryKey: ["clone-limites"], queryFn: () => base44.request("GET", "/api/clone/limites"), retry: false });
  const cocher = useMutation({
    mutationFn: (choix) => base44.request("POST", "/api/clone/limites", { body: { choix } }),
    onSuccess: (data) => queryClient.setQueryData(["clone-limites"], data),
    onError: (e) => toast.error(e?.message || "Choix non enregistré"),
  });
  const gestes = q.data?.gestes || [];
  const groupes = [...new Set(gestes.map((g) => g.groupe))];
  const permis = gestes.filter((g) => g.permis).length;

  return (
    <div className="mx-auto w-full max-w-[860px] px-6 pb-24 pt-10 max-md:px-4">
      <h1 className="m-0 text-[32px] font-medium tracking-[-0.02em] text-encre">Les limites de Klock</h1>
      <p className="m-0 mt-3 max-w-[640px] text-[15px] leading-[1.6] text-ardoise">
        Quand une remarque arrive dans le Feedback, Klock la traite seul s'il en a le droit : on le voit travailler dans sa carte,
        puis il dit « C'est bon » une fois fait en local. Pour un geste marqué Non, il demande d'abord dans sa carte.
      </p>
      {q.isError && <p className="mt-6 text-[14px] text-alerte">Réservé à Jules.</p>}
      {gestes.length > 0 && (
        <p className="m-0 mt-4 text-[13px] text-brume">
          {permis} geste{permis > 1 ? "s" : ""} permis sur {gestes.length}
          {q.data?.maj_le ? ` · coché le ${new Date(q.data.maj_le).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}` : " · valeurs proposées, rien n'est encore coché"}
        </p>
      )}
      {groupes.map((groupe) => (
        <section key={groupe} className="mt-9">
          <h2 className="m-0 mb-2 text-[17px] font-medium text-encre">{groupe}</h2>
          <div className="border-y border-trait">
            {gestes.filter((g) => g.groupe === groupe).map((g, i) => (
              <div key={g.id} className={`flex items-center justify-between gap-6 py-3.5 ${i > 0 ? "border-t border-trait" : ""}`}>
                <span className={`text-[15px] leading-[1.5] ${g.verrouille ? "text-ardoise" : "text-encre"}`}>{g.texte}</span>
                {g.verrouille ? (
                  <span className="flex-none text-[13px] text-ardoise">Toujours non</span>
                ) : (
                  <div className="k-seg flex-none" role="group" aria-label={g.texte}>
                    <button type="button" aria-pressed={g.permis} disabled={cocher.isPending} onClick={() => cocher.mutate({ [g.id]: true })}>Oui</button>
                    <button type="button" aria-pressed={!g.permis} disabled={cocher.isPending} onClick={() => cocher.mutate({ [g.id]: false })}>Non</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
