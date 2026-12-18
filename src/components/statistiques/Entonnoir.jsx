import React, { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/avis";
import { base44 } from "@/api/base44Client";
import { ArrowRight } from "lucide-react";
import Chargement from "@/components/ui/Chargement";
import { TABLEAU, TITRE_SECTION } from "@/components/monitoring/DessinSuivi";

// L'entonnoir des Statistiques (13 déc. 2026, Jules : « les pourcentages de fiches qu'on reçoit, combien vont en projets ;
// où se focus d'abord »). Les comptes viennent du serveur (server/statistiques-avancees.js) : rien n'est recalculé ici.
// Même jour (Jules : « vraiment un entonnoir, qu'on voit l'entonnoir ; les cibles, enlève ; pas le bon style de carte ») :
// l'entonnoir est dessiné, une tranche par étape dont la largeur suit le nombre ; plus de cibles à l'écran. La carte « Où se
// concentrer d'abord » retirée le même jour (Jules : « enlève »).

const pct = (x) => (x == null ? "–" : `${Math.round(x * 100)} %`);
const jourLisible = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
const PRECEDENTE = { dossiers: "des fiches", projets: "des dossiers", lois: "des projets", actes: "des projets" };

// La bande de l'entonnoir (18 déc. 2026, Jules : « l'entonnoir, ça ne va pas ; un truc qui réunisse entonnoir et par
// analyste ») : les colonnes hautes du 13 déc. (planche /PlancheEntonnoir, piste D) laissent la place à une bande d'étapes
// lue de gauche à droite : le nombre, le mot, un filet à la largeur du nombre dans la « Couleur » choisie (--k-couleur-rgb),
// de plus en plus légère d'une étape à l'autre, et le taux de passage entre deux étapes. Les analystes suivent dessous.
const FORCES = [1, 0.78, 0.6, 0.45, 0.34];
const teinte = (i) => `rgb(var(--k-couleur-rgb) / ${FORCES[Math.min(i, FORCES.length - 1)]})`;

function Etape({ e, max, rang }) {
  return (
    <div className="flex min-w-[110px] flex-1 flex-col gap-1.5">
      <span className="font-titre text-[28px] leading-8 tabular-nums text-encre">{e.nombre}</span>
      <span className="text-[13px] leading-[17px] text-ardoise">{e.mot}</span>
      <span className="mt-1.5 h-[3px] rounded-full" style={{ width: `${Math.max(3, (e.nombre / max) * 100)}%`, background: teinte(rang) }} />
    </div>
  );
}

function Passage({ e }) {
  return (
    <div className="flex flex-none items-center gap-1 self-center pb-6" title={`${pct(e.taux)} ${PRECEDENTE[e.cle] || ""}`}>
      <span className="rounded-full bg-relief px-2.5 py-1 text-[13px] tabular-nums text-encre">{pct(e.taux)}</span>
      <ArrowRight className="h-4 w-4 text-brume" />
    </div>
  );
}

// D'où viennent les offres (13 déc. 2026, Jules : l'export de Yousign) : une ligne sous l'entonnoir, et de quoi déposer
// l'export suivant. Sans export, Twenty, au jour de la saisie de la transaction.
function SourceOffres({ offres }) {
  const queryClient = useQueryClient();
  const champ = useRef(null);
  const [envoi, setEnvoi] = useState(false);
  const deposer = async (fichier) => {
    if (!fichier) return;
    setEnvoi(true);
    try {
      const r = await base44.request("POST", "/api/statistiques/offres-yousign", { body: { csv: await fichier.text() } });
      toast.success(`${r.signees} offres signées lues dans l'export.`);
      queryClient.invalidateQueries({ queryKey: ["statistiques-avancees"] });
      queryClient.invalidateQueries({ queryKey: ["mon-objectif"] });
    } catch (e) { toast.error(e?.message || "L'export n'a pas été lu."); } finally { setEnvoi(false); if (champ.current) champ.current.value = ""; }
  };
  return (
    <p className="m-0 text-[12.5px] leading-[1.55] text-brume">
      {offres?.source === "yousign"
        ? <>Offres : les LOI signées sur Yousign (export jusqu'au {jourLisible(offres.jusqua)}), une par client et par bien, versions comptées une fois, MDI à part. </>
        : <>Offres : les transactions de Twenty, au jour où elles y ont été saisies. </>}
      <button type="button" onClick={() => champ.current?.click()} disabled={envoi} className="text-ardoise underline-offset-2 hover:text-encre hover:underline disabled:opacity-50" style={{ background: "transparent" }}>
        {envoi ? "Lecture…" : offres?.source === "yousign" ? "Déposer un export plus récent" : "Déposer l'export Yousign"}
      </button>
      <input ref={champ} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => deposer(e.target.files?.[0])} />
    </p>
  );
}

export default function Entonnoir({ jours }) {
  const { data, isLoading, error } = useQuery({
    queryKey: ["statistiques-avancees", jours],
    queryFn: () => base44.request("GET", `/api/statistiques/avancees?jours=${jours}`),
    placeholderData: (prev) => prev,
    staleTime: 30_000,
  });
  if (error) return <p className="m-0 text-[13.5px] text-ardoise">{error.message || "Accès réservé."}</p>;
  if (isLoading || !data) return <Chargement taille="grand" />;
  const { equipe, personnes } = data;
  const etapes = equipe.etapes;
  const max = Math.max(1, ...etapes.map((e) => e.nombre));
  const parCle = (p, cle) => p.etapes.find((x) => x.cle === cle);
  const maxFiches = Math.max(0, ...personnes.map((p) => parCle(p, "fiches")?.nombre || 0));

  return (
    <div className="grid grid-cols-1 items-start gap-y-10">
      <section className="flex min-w-0 flex-col gap-5" aria-label="L'entonnoir">
        <p className="m-0 text-[13.5px] leading-[1.55] text-ardoise">
          Du {jourLisible(data.depuis)} à aujourd'hui, {data.jours} jour{data.jours > 1 ? "s" : ""}{data.borne ? " (les statistiques partent du 16 novembre)" : ""}.
          {equipe.global != null && <> De la fiche reçue au projet présenté : <span className="text-encre">{pct(equipe.global)}</span>.</>}
        </p>
        <div className="flex items-start gap-4 overflow-x-auto pb-1">
          {etapes.map((e, i) => (
            <React.Fragment key={e.cle}>
              {i > 0 && <Passage e={e} />}
              <Etape e={e} max={max} rang={i} />
            </React.Fragment>
          ))}
        </div>
        {!data.twenty && <p className="m-0 text-[12.5px] text-brume">Twenty ne répond pas : les actes ne se lisent pas.</p>}
        <SourceOffres offres={data.offres} />
      </section>


      {personnes.length > 0 && (
        <section className="flex min-w-0 flex-col gap-3" aria-label="Par analyste">
          <h3 className={TITRE_SECTION}>Par analyste</h3>
          <div className="overflow-x-auto">
            <table className={TABLEAU.table}>
              <thead>
                <tr className="text-left">
                  <th className={`${TABLEAU.th} whitespace-nowrap`}>Analyste</th>
                  <th className={`${TABLEAU.th} whitespace-nowrap text-right`}>Fiches reçues</th>
                  <th className={`${TABLEAU.th} whitespace-nowrap text-right`}>Dossiers</th>
                  <th className={`${TABLEAU.th} whitespace-nowrap text-right`}>Projets</th>
                  <th className={`${TABLEAU.th} whitespace-nowrap text-right`}>De la fiche au projet</th>
                </tr>
              </thead>
              <tbody>
                {personnes.map((p) => {
                  const d = parCle(p, "dossiers"), pr = parCle(p, "projets");
                  return (
                    <tr key={p.email} className={TABLEAU.ligne}>
                      <td className={TABLEAU.td}>{p.prenom}</td>
                      <td className={`${TABLEAU.td} whitespace-nowrap text-right`}>
                        {/* La part de l'analyste dans les fiches de l'équipe, en filet (18 déc. 2026). */}
                        <span className="inline-flex items-center justify-end gap-3">
                          <span className="h-[3px] w-[72px] overflow-hidden rounded-full bg-encre/[0.08] max-sm:hidden"><span className="block h-full rounded-full" style={{ width: `${maxFiches ? (parCle(p, "fiches").nombre / maxFiches) * 100 : 0}%`, background: teinte(0) }} /></span>
                          {parCle(p, "fiches").nombre}
                        </span>
                      </td>
                      <td className={`${TABLEAU.td} whitespace-nowrap text-right`}>{d.nombre} <span className="text-[13px] text-ardoise">{pct(d.taux)}</span></td>
                      <td className={`${TABLEAU.td} whitespace-nowrap text-right`}>{pr.nombre} <span className="text-[13px] text-ardoise">{pct(pr.taux)}</span></td>
                      <td className={`${TABLEAU.td} whitespace-nowrap text-right`}>{pct(p.global)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
