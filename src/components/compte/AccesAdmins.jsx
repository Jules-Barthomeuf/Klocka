import React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { toast } from "@/components/ui/avis";
import { ENTREES_ADMIN, ENTREES_AUTRE, PILIERS_ACCES } from "@/lib/menu";
import Chargement from "@/components/ui/Chargement";

// Les accès de l'équipe, page par page (6 oct. 2026) : Jules seul les voit et
// les change. Tout est fermé par défaut ; un clic sur une page l'ouvre à la
// personne, un autre la referme. Depuis le 14 nov. 2026, une page fermée quitte le menu de la personne (avant, elle y
// restait avec un cadenas) ; par son adresse, elle s'ouvre sur « Accès réservé ».

export default function AccesAdmins() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError } = useQuery({ queryKey: ["acces-pages"], queryFn: () => base44.request("GET", "/api/admin/acces-pages") });
  const poser = useMutation({
    mutationFn: (corps) => base44.request("POST", "/api/admin/acces-pages", { body: corps }),
    // La barre suit tout de suite (14 nov. 2026, Jules : « je dois le voir directement dans la navbar, sans recharger »).
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["acces-pages"] }); queryClient.invalidateQueries({ queryKey: ["current-user"] }); },
    onError: (e) => toast.error(e?.message || "Accès non modifiés"),
  });
  if (isLoading) return <Chargement />;
  if (isError || !data) return null;
  const toujours = new Set(data.toujours_ouvertes || []);
  // Les piliers d'abord, sous leur nom de la barre ; puis tout le reste (14 nov. 2026, Jules).
  const piliers = PILIERS_ACCES.filter((e) => !toujours.has(e.cle));
  const clesPiliers = new Set(piliers.map((e) => e.cle));
  const reste = [...ENTREES_ADMIN, ...ENTREES_AUTRE].filter((e, i, t) => !toujours.has(e.cle) && !clesPiliers.has(e.cle) && t.findIndex((x) => x.cle === e.cle) === i);
  const pages = [...piliers, ...reste];
  return (
    <section className="rounded-bloc border border-trait bg-surface p-5 md:p-6">
      <p className="m-0 text-[17px] text-encre">Accès de l'équipe</p>
      <p className="m-0 mt-1 text-[13px] text-ardoise">Vous seul voyez ce réglage. Tout est fermé par défaut : cliquez sur une page pour l'ouvrir à la personne. Une page fermée est cachée de son menu ; par son adresse, elle s'ouvre sur « Accès réservé ». Prospection, Emailing et ALX se ferment aussi côté serveur. Le Dashboard et le Compte restent toujours ouverts.</p>
      <div className="mt-5 flex flex-col gap-5">
        {(data.admins || []).map((a) => {
          const ouvertes = new Set(a.pages_ouvertes || []);
          const fermees = new Set(pages.map((e) => e.cle).filter((c) => !ouvertes.has(c)));
          const basculer = (cle) => {
            const n = new Set(ouvertes);
            if (n.has(cle)) n.delete(cle); else n.add(cle);
            poser.mutate({ email: a.email, pages_ouvertes: [...n] });
          };
          return (
            <div key={a.email} className="border-t border-trait pt-4 first:border-t-0 first:pt-0">
              <p className="m-0 text-[15px] text-encre">{a.nom}{a.vous && <span className="ml-2 text-[12.5px] text-menthe">vous, pour essayer : une page cachée quitte aussi votre menu</span>}</p>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="m-0 text-[12.5px] text-ardoise">{a.email} · {ouvertes.size ? `${ouvertes.size} page${ouvertes.size > 1 ? "s" : ""} ouverte${ouvertes.size > 1 ? "s" : ""}` : "tout est fermé"}</p>
                <span className="flex gap-1.5">
                  <button type="button" onClick={() => poser.mutate({ email: a.email, pages_ouvertes: pages.map((e) => e.cle) })} disabled={poser.isPending || !fermees.size} className="h-7 rounded-full border border-trait px-2.5 text-[12px] text-craie hover:text-encre disabled:opacity-40" style={{ background: "transparent" }}>Tout ouvrir</button>
                  <button type="button" onClick={() => poser.mutate({ email: a.email, pages_ouvertes: [] })} disabled={poser.isPending || !ouvertes.size} className="h-7 rounded-full border border-trait px-2.5 text-[12px] text-craie hover:text-encre disabled:opacity-40" style={{ background: "transparent" }}>Tout fermer</button>
                </span>
              </div>
              {[["Les piliers", piliers], ["Le reste", reste]].map(([titre, liste]) => (
                <div key={titre} className="mt-3">
                  <p className="m-0 mb-1.5 text-[12px] text-brume">{titre}</p>
                  <div className="flex flex-wrap gap-1.5">
                {liste.map((e) => {
                  const ferme = fermees.has(e.cle);
                  return (
                    <button key={e.cle} type="button" onClick={() => basculer(e.cle)} disabled={poser.isPending}
                      aria-pressed={!ferme} title={ferme ? `Ouvrir ${e.label} à ${a.nom}` : `Fermer ${e.label} à ${a.nom}`}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors disabled:opacity-60 ${ferme ? "border-trait text-brume" : "border-menthe/50 bg-menthe/10 text-encre"}`}
                      style={ferme ? { background: "transparent" } : undefined}>
                      {ferme && <Lock className="h-3 w-3" strokeWidth={2} />}{e.label}
                    </button>
                  );
                })}
                  </div>
                </div>
              ))}
            </div>
          );
        })}
        {!(data.admins || []).filter((a) => !a.vous).length && <p className="m-0 text-[13.5px] text-brume">Aucun autre admin pour l'instant.</p>}
      </div>

      {/* Les mandataires (3 déc. 2026, Jules : « rajouter les mandataires pour leur donner accès ou pas à certaines
          pages ») : tout leur est ouvert par défaut, comme avant ; un clic ferme une page, un autre la rouvre. Fermée, elle
          quitte leur menu et s'ouvre sur « Accès réservé » ; fermer Twenty CRM ferme aussi son écran côté serveur. */}
      <div className="mt-8 border-t border-trait pt-6">
        <p className="m-0 text-[17px] text-encre">Mandataires</p>
        <p className="m-0 mt-1 text-[13px] text-ardoise">Tout leur est ouvert par défaut. Cliquez sur une page pour la fermer au mandataire, recliquez pour la rouvrir. Dans le CRM, un mandataire ne voit que l'espace KPartners.</p>
        <div className="mt-5 flex flex-col gap-5">
          {(data.mandataires || []).map((m) => {
            const fermees = new Set(m.pages_fermees || []);
            const pagesM = data.pages_mandataire || [];
            const poserM = (liste) => poser.mutate({ email: m.email, pages_fermees_mandataire: liste });
            const basculer = (cle) => {
              const n = new Set(fermees);
              if (n.has(cle)) n.delete(cle); else n.add(cle);
              poserM([...n]);
            };
            return (
              <div key={m.email} className="border-t border-trait pt-4 first:border-t-0 first:pt-0">
                <p className="m-0 text-[15px] text-encre">{m.nom}</p>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="m-0 text-[12.5px] text-ardoise">{m.email} · {fermees.size ? `${fermees.size} page${fermees.size > 1 ? "s" : ""} fermée${fermees.size > 1 ? "s" : ""}` : "tout est ouvert"}</p>
                  <span className="flex gap-1.5">
                    <button type="button" onClick={() => poserM([])} disabled={poser.isPending || !fermees.size} className="h-7 rounded-full border border-trait px-2.5 text-[12px] text-craie hover:text-encre disabled:opacity-40" style={{ background: "transparent" }}>Tout ouvrir</button>
                    <button type="button" onClick={() => poserM(pagesM.map((e) => e.cle))} disabled={poser.isPending || fermees.size === pagesM.length} className="h-7 rounded-full border border-trait px-2.5 text-[12px] text-craie hover:text-encre disabled:opacity-40" style={{ background: "transparent" }}>Tout fermer</button>
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {pagesM.map((e) => {
                    const ferme = fermees.has(e.cle);
                    return (
                      <button key={e.cle} type="button" onClick={() => basculer(e.cle)} disabled={poser.isPending}
                        aria-pressed={!ferme} title={ferme ? `Ouvrir ${e.label} à ${m.nom}` : `Fermer ${e.label} à ${m.nom}`}
                        className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors disabled:opacity-60 ${ferme ? "border-trait text-brume" : "border-menthe/50 bg-menthe/10 text-encre"}`}
                        style={ferme ? { background: "transparent" } : undefined}>
                        {ferme && <Lock className="h-3 w-3" strokeWidth={2} />}{e.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {!(data.mandataires || []).length && <p className="m-0 text-[13.5px] text-brume">Aucun mandataire pour l'instant.</p>}
        </div>
      </div>
    </section>
  );
}
