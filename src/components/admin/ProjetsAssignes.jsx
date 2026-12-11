import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Handshake, Loader2 } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CLASSE_ICONE } from "@/components/socle/BoutonsEnTete";

// Les projets présentés aux clients sur une période (11 déc. 2026, Jules : « une icône comme pour les notes ; on clique,
// on voit tous les projets assignés ; on règle la date, d'une date à une autre »). Le mois en cours par défaut ; le
// nombre du mois en pastille sur l'icône. Lu dans la base, sans IA (server/assignations-projets.js).

const jourIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Les périodes toutes faites : du premier jour au dernier, en AAAA-MM-JJ. */
function periodes(maintenant = new Date()) {
  const a = maintenant.getFullYear();
  const m = maintenant.getMonth();
  const auj = jourIso(maintenant);
  return [
    { cle: "mois", titre: "Ce mois-ci", du: jourIso(new Date(a, m, 1)), au: auj },
    { cle: "precedent", titre: "Mois dernier", du: jourIso(new Date(a, m - 1, 1)), au: jourIso(new Date(a, m, 0)) },
    { cle: "trois", titre: "3 mois", du: jourIso(new Date(a, m - 2, 1)), au: auj },
    { cle: "annee", titre: "Cette année", du: jourIso(new Date(a, 0, 1)), au: auj },
  ];
}

const dateCourte = (iso) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const prenom = (email) => {
  const p = String(email || "").split(/[._@-]/)[0];
  return p ? p[0].toUpperCase() + p.slice(1) : "";
};

const lire = (du, au) => base44.request("GET", `/api/projets/assignations?du=${du}&au=${au}`);

const CHAMP = "h-9 rounded-champ border border-trait bg-surface px-2.5 text-[13.5px] text-encre tabular-nums outline-none focus:border-menthe max-md:text-[16px]";

function Fenetre({ ouvert, onFermer, onOuvrir }) {
  const choix = useMemo(() => periodes(), []);
  const [du, setDu] = useState(choix[0].du);
  const [au, setAu] = useState(choix[0].au);
  const { data, isLoading, error } = useQuery({ queryKey: ["projets-assignes", du, au], queryFn: () => lire(du, au), enabled: ouvert && !!du && !!au });
  const actif = choix.find((p) => p.du === du && p.au === au)?.cle || null;
  const lignes = data?.lignes || [];

  return (
    <Dialog open={ouvert} onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="max-w-[720px] max-h-[86vh] flex flex-col gap-0 p-0">
        <DialogHeader className="px-6 pt-6 pb-4">
          <DialogTitle className="text-[20px] font-normal text-encre">Projets présentés aux clients</DialogTitle>
          <DialogDescription className="text-[13.5px] text-ardoise">Chaque projet assigné à un client, à la date de l'assignation.</DialogDescription>
        </DialogHeader>

        <div className="px-6 pb-4 flex flex-wrap items-center gap-2.5">
          <div className="flex flex-wrap rounded-full bg-rail-actif p-1">
            {choix.map((p) => (
              <button key={p.cle} type="button" onClick={() => { setDu(p.du); setAu(p.au); }}
                className={`rounded-full px-3 py-1 text-[13px] transition-colors ${actif === p.cle ? "bg-surface-pleine text-encre" : "text-ardoise hover:text-encre"}`}>
                {p.titre}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-[12.5px] text-ardoise">Du
            <input type="date" value={du} max={au} onChange={(e) => e.target.value && setDu(e.target.value)} aria-label="Du" className={CHAMP} />
          </label>
          <label className="flex items-center gap-1.5 text-[12.5px] text-ardoise">au
            <input type="date" value={au} min={du} onChange={(e) => e.target.value && setAu(e.target.value)} aria-label="Au" className={CHAMP} />
          </label>
        </div>

        <div className="px-6 pb-3 flex flex-wrap items-baseline gap-x-6 gap-y-1">
          <p className="m-0 text-[18px] text-encre tabular-nums">{data ? data.nb_projets : "…"} <span className="text-[13.5px] text-ardoise">{data?.nb_projets === 1 ? "projet présenté" : "projets présentés"}</span></p>
          <p className="m-0 text-[18px] text-encre tabular-nums">{data ? data.nb_assignations : "…"} <span className="text-[13.5px] text-ardoise">{data?.nb_assignations === 1 ? "assignation" : "assignations"}</span></p>
          <p className="m-0 text-[18px] text-encre tabular-nums">{data ? data.nb_clients : "…"} <span className="text-[13.5px] text-ardoise">{data?.nb_clients === 1 ? "client" : "clients"}</span></p>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-6">
          {isLoading && <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin text-ardoise" /></div>}
          {error && <p className="py-8 text-center text-[13.5px] text-ardoise">Lecture impossible : {error.message || "réessayez"}.</p>}
          {data && !lignes.length && <p className="py-8 text-center text-[13.5px] text-ardoise">Aucun projet assigné sur cette période.</p>}
          {lignes.length > 0 && (
            <ul className="m-0 list-none border-y border-trait p-0">
              {lignes.map((l) => (
                <li key={`${l.projet_id}|${l.email}|${l.le}`} className="border-t border-trait first:border-t-0">
                  <button type="button" disabled={!l.existe} onClick={() => onOuvrir(l.projet_id)}
                    className="flex w-full items-center gap-4 px-2 py-3.5 text-left transition-colors hover:bg-encre/[0.03] disabled:cursor-default"
                    style={{ background: "transparent" }}>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] text-encre">{l.titre}</span>
                      <span className="block truncate text-[13.5px] text-ardoise">
                        {[l.client, l.par ? `par ${prenom(l.par)}` : null, l.encore ? null : "retiré depuis"].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="flex-none text-right text-[13.5px] tabular-nums text-ardoise" title={l.estimee ? "Assignation d'avant le 11 déc. 2026 : date de la première visite du client, sinon de la création du projet" : undefined}>
                      {dateCourte(l.le)}{l.estimee ? " (estimée)" : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {data?.estimees > 0 && (
            <p className="mt-3 text-[12.5px] text-brume">
              {data.estimees === 1 ? "Une date est estimée" : `${data.estimees} dates sont estimées`} : avant le 11 déc. 2026, l'assignation n'était pas datée. On prend la première visite du client sur le projet, sinon la création du projet.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** L'icône de l'en-tête de Projets, avec le nombre de projets présentés ce mois-ci. */
export function BoutonProjetsAssignes({ onOuvrir }) {
  const [ouvert, setOuvert] = useState(false);
  const mois = useMemo(() => periodes()[0], []);
  const { data } = useQuery({ queryKey: ["projets-assignes", mois.du, mois.au], queryFn: () => lire(mois.du, mois.au), staleTime: 60_000 });
  const n = data?.nb_projets || 0;
  return (
    <>
      <button type="button" onClick={() => setOuvert(true)} className={CLASSE_ICONE}
        aria-label="Projets présentés aux clients" title={`Projets présentés aux clients : ${n} ce mois-ci`}>
        <Handshake className="h-[18px] w-[18px]" strokeWidth={1.7} />
        {n > 0 && (
          <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-menthe px-1 text-[11px] tabular-nums text-sur-menthe">{n}</span>
        )}
      </button>
      <Fenetre ouvert={ouvert} onFermer={() => setOuvert(false)} onOuvrir={(id) => { setOuvert(false); onOuvrir(id); }} />
    </>
  );
}
