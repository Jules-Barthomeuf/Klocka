import React, { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/avis";
import { base44 } from "@/api/base44Client";
import Chargement from "@/components/ui/Chargement";
import { TABLEAU, TITRE_SECTION } from "@/components/monitoring/DessinSuivi";

// L'entonnoir des Statistiques (13 déc. 2026, Jules : « les pourcentages de fiches qu'on reçoit, combien vont en projets ;
// où se focus d'abord »). Les comptes viennent du serveur (server/statistiques-avancees.js) : rien n'est recalculé ici.
// Même jour (Jules : « vraiment un entonnoir, qu'on voit l'entonnoir ; les cibles, enlève ; pas le bon style de carte ») :
// l'entonnoir est dessiné, une tranche par étape dont la largeur suit le nombre ; plus de cibles à l'écran ; la seule carte,
// « Où se concentrer d'abord », au dessin des cartes de deal du Dashboard (`relief`, rayon 18, sans bord).

const pct = (x) => (x == null ? "–" : `${Math.round(x * 100)} %`);
const jourLisible = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
const PRECEDENTE = { dossiers: "des fiches", projets: "des dossiers", lois: "des projets", actes: "des projets" };

const HAUT = 76; // la hauteur d'une tranche
const MIN = 0.16; // la tranche la plus étroite garde 16 % de la largeur, pour qu'on y lise encore quelque chose

// Une tranche : un trapèze centré, du haut (sa largeur) au bas (celle de l'étape suivante), le vert plus léger en
// descendant ; le nombre et le mot posés dessus.
function Tranche({ e, haut, bas, rang, total }) {
  const g = (1 - haut) * 50, d = (1 - bas) * 50;
  const force = 0.62 - (0.4 * rang) / Math.max(1, total - 1);
  return (
    <div className="relative" style={{ height: HAUT }}>
      <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 100 ${HAUT}`} preserveAspectRatio="none" aria-hidden>
        <polygon points={`${g},0 ${100 - g},0 ${100 - d},${HAUT - 3} ${d},${HAUT - 3}`} className="fill-menthe" style={{ fillOpacity: force }} />
      </svg>
      <div className="relative flex h-full flex-col items-center justify-center pb-[3px] text-center">
        <span className="font-titre text-[26px] leading-8 tabular-nums text-encre">{e.nombre}</span>
        <span className="text-[13px] leading-[18px] text-encre/80">{e.mot}</span>
      </div>
    </div>
  );
}

// Le passage d'une étape à la suivante, à droite de sa tranche : la part gardée de l'étape d'avant.
function Passage({ e, focus }) {
  if (!e.de) return <span className="text-[13px] text-ardoise">le départ</span>;
  return (
    <span className="flex flex-col text-[15px] leading-5 tabular-nums sm:flex-row sm:items-baseline sm:gap-1.5">
      <span className={focus ? "text-neg" : "text-encre"}>{pct(e.taux)}</span><span className="whitespace-nowrap text-[13px] text-ardoise">{PRECEDENTE[e.cle]}</span>
    </span>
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
      const r = await base44.request("POST", "/api/statistiques/offres-yousign", { csv: await fichier.text() });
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
  const largeur = (n) => MIN + (1 - MIN) * (n / max);
  const focus = equipe.focus;
  const parCle = (p, cle) => p.etapes.find((x) => x.cle === cle);

  return (
    <div className="grid grid-cols-1 items-start gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_380px]">
      <section className="flex min-w-0 flex-col gap-5" aria-label="L'entonnoir">
        <p className="m-0 text-[13.5px] leading-[1.55] text-ardoise">
          Du {jourLisible(data.depuis)} à aujourd'hui, {data.jours} jour{data.jours > 1 ? "s" : ""}{data.borne ? " (les statistiques partent du 16 novembre)" : ""}.
          {equipe.global != null && <> De la fiche reçue au projet présenté : <span className="text-encre">{pct(equipe.global)}</span>.</>}
        </p>
        <ol className="m-0 grid list-none grid-cols-[minmax(0,1fr)_132px] p-0 max-sm:grid-cols-[minmax(0,1fr)_96px]">
          {etapes.map((e, i) => (
            <li key={e.cle} className="contents">
              <Tranche e={e} haut={largeur(e.nombre)} bas={largeur(etapes[i + 1]?.nombre ?? e.nombre * 0.8)} rang={i} total={etapes.length} />
              <div className="flex items-center pl-5 max-sm:pl-3" style={{ height: HAUT }}><Passage e={e} focus={focus?.cle === e.cle} /></div>
            </li>
          ))}
        </ol>
        {!data.twenty && <p className="m-0 text-[12.5px] text-brume">Twenty ne répond pas : les actes ne se lisent pas.</p>}
        <SourceOffres offres={data.offres} />
      </section>

      <aside className="max-lg:order-first">
        <section className="flex flex-col gap-2 rounded-[18px] bg-relief px-5 py-4" aria-label="Où se concentrer d'abord">
          <h3 className={TITRE_SECTION}>Où se concentrer d'abord</h3>
          {focus ? (
            <>
              <p className="m-0 text-[15px] leading-[22px] text-encre">{focus.taux != null && PRECEDENTE[focus.cle] ? `${focus.mot} : ${pct(focus.taux)} ${PRECEDENTE[focus.cle]}.` : focus.mot}</p>
              <p className="m-0 text-[14px] leading-[21px] text-ardoise">{focus.phrase}</p>
            </>
          ) : (
            <p className="m-0 text-[14px] leading-[21px] text-ardoise">Aucune étape ne coince sur la période.</p>
          )}
        </section>
      </aside>

      {personnes.length > 0 && (
        <section className="flex min-w-0 flex-col gap-3 lg:col-span-2" aria-label="Par personne">
          <h3 className={TITRE_SECTION}>Par personne</h3>
          <div className="overflow-x-auto">
            <table className={TABLEAU.table}>
              <thead>
                <tr className="text-left">
                  <th className={`${TABLEAU.th} whitespace-nowrap`}>Personne</th>
                  <th className={`${TABLEAU.th} whitespace-nowrap text-right`}>Fiches reçues</th>
                  <th className={`${TABLEAU.th} whitespace-nowrap text-right`}>Dossiers</th>
                  <th className={`${TABLEAU.th} whitespace-nowrap text-right`}>Projets</th>
                  <th className={`${TABLEAU.th} whitespace-nowrap text-right`}>De la fiche au projet</th>
                  <th className={`${TABLEAU.th} whitespace-nowrap`}>Où se concentrer</th>
                </tr>
              </thead>
              <tbody>
                {personnes.map((p) => {
                  const d = parCle(p, "dossiers"), pr = parCle(p, "projets");
                  return (
                    <tr key={p.email} className={TABLEAU.ligne}>
                      <td className={TABLEAU.td}>{p.prenom}</td>
                      <td className={`${TABLEAU.td} whitespace-nowrap text-right`}>{parCle(p, "fiches").nombre}</td>
                      <td className={`${TABLEAU.td} whitespace-nowrap text-right`}>{d.nombre} <span className="text-[13px] text-ardoise">{pct(d.taux)}</span></td>
                      <td className={`${TABLEAU.td} whitespace-nowrap text-right`}>{pr.nombre} <span className="text-[13px] text-ardoise">{pct(pr.taux)}</span></td>
                      <td className={`${TABLEAU.td} whitespace-nowrap text-right`}>{pct(p.global)}</td>
                      <td className={`${TABLEAU.td} text-ardoise`}>{p.focus ? p.focus.mot : "–"}</td>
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
