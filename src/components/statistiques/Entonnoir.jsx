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

// Les colonnes (13 déc. 2026, Jules, planche /PlancheEntonnoir : « mets la D », « je n'aime pas le gris, prends des
// variantes de couleur système ») : une colonne par étape, de gauche à droite, chacune dans sa couleur du système ; ce qui
// ne passe pas de l'étape d'avant en hachures de la même couleur ; le taux entre deux colonnes. Même jour (Jules : « des
// variantes de la couleur choisie, pas différentes couleurs, sinon il y en a trop ») : une seule couleur, la « Couleur »
// choisie dans Personnalisation (la teinte du halo, en franc : --k-couleur-rgb, index.css), de plus en plus légère d'une
// étape à l'autre. Pas l'accent, qui reste blanc depuis le 4 déc.
const HAUT = 280; // la hauteur des colonnes
const FORCES = [1, 0.78, 0.6, 0.45, 0.34];
const teinte = (i, a = FORCES[Math.min(i, FORCES.length - 1)]) => `rgb(var(--k-couleur-rgb) / ${a})`;

function Colonne({ e, avant, max, rang }) {
  const part = (n) => (n / max) * 100;
  const haut = part(avant ? avant.nombre : e.nombre); // le nombre au-dessus de la colonne, ou de sa perte
  return (
    <div className="flex min-w-[96px] flex-1 flex-col gap-2">
      <div className="relative mt-9 rounded-[14px]" style={{ height: HAUT }}>
        {avant && <div className="absolute inset-x-0 bottom-0 rounded-[14px]" style={{ height: `${part(avant.nombre)}%`, background: `repeating-linear-gradient(135deg, ${teinte(rang, 0.2)} 0 6px, transparent 6px 12px)` }} />}
        <div className="absolute inset-x-0 bottom-0 rounded-[14px]" style={{ height: `${Math.max(2, part(e.nombre))}%`, background: teinte(rang) }} />
        <span className={`absolute inset-x-0 text-center font-titre text-[24px] leading-7 tabular-nums text-encre`} style={{ bottom: `calc(${haut}% + 8px)` }}>{e.nombre}</span>
      </div>
      <span className="text-center text-[13px] leading-[17px] text-ardoise">{e.mot}</span>
    </div>
  );
}

// Le passage d'une étape à la suivante, entre deux colonnes : la part gardée de l'étape d'avant.
function Passage({ e }) {
  return (
    <div className="flex w-[72px] flex-none flex-col items-center justify-end gap-1 pb-[60px] max-sm:w-[52px]" style={{ height: HAUT + 96 }} title={`${pct(e.taux)} ${PRECEDENTE[e.cle] || ""}`}>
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

  return (
    <div className="grid grid-cols-1 items-start gap-y-10">
      <section className="flex min-w-0 flex-col gap-5" aria-label="L'entonnoir">
        <p className="m-0 text-[13.5px] leading-[1.55] text-ardoise">
          Du {jourLisible(data.depuis)} à aujourd'hui, {data.jours} jour{data.jours > 1 ? "s" : ""}{data.borne ? " (les statistiques partent du 16 novembre)" : ""}.
          {equipe.global != null && <> De la fiche reçue au projet présenté : <span className="text-encre">{pct(equipe.global)}</span>.</>}
        </p>
        <div className="flex items-end gap-2 overflow-x-auto pb-1">
          {etapes.map((e, i) => (
            <React.Fragment key={e.cle}>
              {i > 0 && <Passage e={e} />}
              <Colonne e={e} avant={etapes[i - 1]} max={max} rang={i} />
            </React.Fragment>
          ))}
        </div>
        {!data.twenty && <p className="m-0 text-[12.5px] text-brume">Twenty ne répond pas : les actes ne se lisent pas.</p>}
        <SourceOffres offres={data.offres} />
      </section>


      {personnes.length > 0 && (
        <section className="flex min-w-0 flex-col gap-3" aria-label="Par personne">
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
