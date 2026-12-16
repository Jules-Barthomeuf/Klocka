import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { Switch } from "@/components/ui/switch";
import PagesCrm from "@/components/compte/PagesCrm";
import AccesAdmins from "@/components/compte/AccesAdmins";

// Les Paramètres du CRM (15 déc. 2026, Jules : « un truc Paramètres avec les colonnes de chaque tableau et les accès à
// chaque page ; on peut masquer une colonne, et se donner accès ou pas aux différentes pages ; les colonnes qu'on masque
// s'appliquent pour tout le monde, l'accès est individuel »). Jules seul. Deux onglets :
//   Colonnes : chaque tableau et ses champs ; un champ masqué quitte le tableau de tout le monde, quelle que soit la vue
//              (server/crm/ecran.js, colonnesMasquees) ; il reste dans la fiche et dans Twenty.
//   Accès    : personne par personne, les pages du CRM qu'elle voit (PagesCrm), puis les pages de Klocka (AccesAdmins),
//              les mêmes réglages qu'Utilisateurs, réunis ici.

function Colonnes({ dossiers, masquees, onMasquer, courant }) {
  const tableaux = useMemo(() => dossiers.filter((d) => !d.ferme).flatMap((d) => d.objets.filter((o) => !o.ferme && o.champs?.length).map((o) => ({ ...o, espace: d.nom || "Autres" })))
    .filter((o, i, t) => t.findIndex((x) => x.singulier === o.singulier) === i), [dossiers]);
  const [choisi, setChoisi] = useState(courant || tableaux[0]?.singulier || null);
  const o = tableaux.find((x) => x.singulier === choisi) || tableaux[0];
  if (!o) return <p className="m-0 text-[14px] text-ardoise">Aucun tableau à régler.</p>;
  const caches = new Set(masquees[o.singulier] || []);
  const espaces = [...new Set(tableaux.map((x) => x.espace))];
  return (
    <div className="flex min-h-0 gap-6 max-md:flex-col">
      <nav aria-label="Tableaux" className="w-[220px] flex-none max-md:w-auto">
        {espaces.map((e) => (
          <div key={e} className="mb-4">
            <div className="mb-1.5 px-3 text-[12px] uppercase tracking-[.14em] text-brume">{e}</div>
            {tableaux.filter((x) => x.espace === e).map((x) => {
              const n = (masquees[x.singulier] || []).length;
              return (
                <button key={x.singulier} type="button" onClick={() => setChoisi(x.singulier)} aria-pressed={x.singulier === o.singulier}
                  className={`flex h-9 w-full items-center justify-between gap-2 rounded-[12px] px-3 text-left text-[14px] transition-colors ${x.singulier === o.singulier ? "bg-ctl text-encre" : "text-craie hover:bg-ctl hover:text-encre"}`}
                  style={x.singulier === o.singulier ? undefined : { background: "transparent" }}>
                  <span className="truncate">{x.nom}</span>
                  {n > 0 && <span className="flex-none text-[12px] tabular-nums text-ardoise">{n} masquée{n > 1 ? "s" : ""}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
      <section className="min-w-0 flex-1" aria-label={`Colonnes de ${o.nom}`}>
        <p className="m-0 mb-3 text-[13px] text-ardoise">
          Une colonne masquée disparaît du tableau pour tout le monde, dans toutes ses vues. Elle reste dans la fiche.
        </p>
        <ul className="m-0 list-none border-t border-divider p-0">
          {o.champs.map((c) => {
            const principal = c.nom === o.principal;
            const masquee = caches.has(c.nom);
            return (
              <li key={c.nom} className="flex min-h-[46px] items-center gap-3 border-b border-divider">
                <span className={`min-w-0 flex-1 truncate text-[14px] ${masquee ? "text-brume" : "text-encre"}`}>{c.libelle || c.nom}</span>
                <span className="flex-none text-[13px] text-ardoise">{principal ? "Toujours montrée" : masquee ? "Masquée pour tous" : "Montrée"}</span>
                <Switch checked={!masquee} disabled={principal} onCheckedChange={(v) => onMasquer(o.singulier, c.nom, !v)} className="k-interrupteur flex-none" aria-label={`${masquee ? "Montrer" : "Masquer"} ${c.libelle || c.nom}`} />
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function Acces() {
  const { data, isLoading, isError, error } = useQuery({ queryKey: ["crm-pages-chacun"], queryFn: () => base44.request("GET", "/api/admin/crm/pages"), staleTime: 60_000 });
  const [ouvert, setOuvert] = useState(null);
  return (
    <div className="flex flex-col gap-8">
      <section aria-label="Pages du CRM">
        <h3 className="m-0 mb-1 text-[16px] font-medium text-encre">Pages du CRM</h3>
        <p className="m-0 mb-3 text-[13px] text-ardoise">Pour chaque personne : les pages qu'elle voit dans le CRM. Un clic sur une page la cache ou la montre, pour elle seule.</p>
        {isLoading ? <p className="m-0 text-[13px] text-ardoise">Lecture des droits de Twenty…</p>
          : isError ? <p className="m-0 text-[13px] text-ardoise">{error?.message || "Twenty CRM ne répond pas."}</p>
          : (
            <ul className="m-0 list-none border-t border-divider p-0">
              {(data?.personnes || []).map((p) => {
                const caches = new Set(p.cachees || []);
                const vues = (p.pages || []).filter((x) => !caches.has(x.singulier)).length;
                const deplie = ouvert === p.email;
                return (
                  <li key={p.email} className="border-b border-divider">
                    <button type="button" onClick={() => setOuvert(deplie ? null : p.email)} aria-expanded={deplie}
                      className="flex min-h-[48px] w-full items-center gap-3 text-left" style={{ background: "transparent" }}>
                      <ChevronDown className={`h-3.5 w-3.5 flex-none text-ardoise transition-transform ${deplie ? "" : "-rotate-90"}`} />
                      <span className="min-w-0 flex-1 truncate text-[14px] text-encre">{p.nom}</span>
                      <span className="flex-none text-[13px] text-ardoise">{p.equipe ? "Équipe" : "Mandataire"}</span>
                      <span className="w-[120px] flex-none text-right text-[13px] tabular-nums text-ardoise">{p.sans_acces ? "Sans accès" : `${vues} page${vues > 1 ? "s" : ""} sur ${(p.pages || []).length}`}</span>
                    </button>
                    {deplie && <div className="pb-4 pl-7"><PagesCrm email={p.email} /></div>}
                  </li>
                );
              })}
            </ul>
          )}
      </section>
      <section aria-label="Pages de Klocka">
        <h3 className="m-0 mb-1 text-[16px] font-medium text-encre">Pages de Klocka</h3>
        <p className="m-0 mb-3 text-[13px] text-ardoise">Les pages du menu ouvertes à chacun dans l'équipe.</p>
        <AccesAdmins />
      </section>
    </div>
  );
}

export default function ParametresCrm({ dossiers, masquees, onMasquer, onFermer, courant = null }) {
  const [onglet, setOnglet] = useState("colonnes");
  useEffect(() => {
    const echap = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", echap);
    return () => window.removeEventListener("keydown", echap);
  }, [onFermer]);
  return createPortal(
    <div className="fixed inset-0 z-[70] grid place-items-center p-4 max-md:p-0" role="presentation">
      <div className="absolute inset-0 bg-fond/50 backdrop-blur-[6px]" onClick={onFermer} aria-hidden />
      <div role="dialog" aria-modal="true" aria-label="Paramètres du CRM" style={{ background: "var(--k-verre-epais)" }}
        className="k-verre k-entree relative flex h-[88vh] w-full max-w-[1080px] flex-col overflow-hidden shadow-[0_30px_80px_rgb(0_0_0/0.45)] max-md:h-full max-md:rounded-none">
        <div className="flex items-center gap-4 px-8 pb-4 pt-7 max-md:flex-wrap max-md:px-5">
          <h2 className="m-0 font-titre text-[26px] font-medium leading-tight text-encre">Paramètres</h2>
          <div className="k-seg k-seg--36" role="group" aria-label="Colonnes ou accès">
            <button type="button" aria-pressed={onglet === "colonnes"} onClick={() => setOnglet("colonnes")}>Colonnes</button>
            <button type="button" aria-pressed={onglet === "acces"} onClick={() => setOnglet("acces")}>Accès</button>
          </div>
          <span className="flex-1" />
          <button type="button" onClick={onFermer} aria-label="Fermer" className="k-btn k-btn--rond h-9 w-9 flex-none"><X className="h-4 w-4" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-8 max-md:px-5">
          {onglet === "colonnes" ? <Colonnes dossiers={dossiers} masquees={masquees} onMasquer={onMasquer} courant={courant} /> : <Acces />}
        </div>
      </div>
    </div>,
    document.body,
  );
}
