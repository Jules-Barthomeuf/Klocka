import React, { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@/components/ui/avis";
import { base44 } from "@/api/base44Client";
import { ArrowRight } from "lucide-react";
import Chargement from "@/components/ui/Chargement";

// L'entonnoir des Statistiques (13 déc. 2026, Jules : « les pourcentages de fiches qu'on reçoit, combien vont en projets ;
// où se focus d'abord »). Les comptes viennent du serveur (server/statistiques-avancees.js) : rien n'est recalculé ici.
// Même jour (Jules : « vraiment un entonnoir, qu'on voit l'entonnoir ; les cibles, enlève ; pas le bon style de carte ») :
// l'entonnoir est dessiné, une tranche par étape dont la largeur suit le nombre ; plus de cibles à l'écran. La carte « Où se
// concentrer d'abord » retirée le même jour (Jules : « enlève »).

const pct = (x) => (x == null ? "–" : `${Math.round(x * 100)} %`);
const jourLisible = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
const PRECEDENTE = { dossiers: "des fiches", projets: "des dossiers", lois: "des projets", actes: "des projets" };

// Un entonnoir par ligne (18 déc. 2026, Jules, planche /PlancheChoix, choix B ; avant, le même jour, une bande d'étapes, et
// le 13 déc. des colonnes hautes, planche /PlancheEntonnoir) : l'équipe en tête, puis chaque analyste. Trois filets par
// ligne, fiches, dossiers, projets, à l'échelle des fiches de l'équipe, dans la « Couleur » choisie (--k-couleur-rgb), de
// plus en plus légère ; leur nombre au bout ; à droite, la part de la fiche au projet.
const FORCES = [1, 0.6, 0.35];
const teinte = (i) => `rgb(var(--k-couleur-rgb) / ${FORCES[Math.min(i, FORCES.length - 1)]})`;
const MOTS = { fiches: "fiches", dossiers: "dossiers", projets: "projets" };

function LigneEntonnoir({ nom, etapes, global, max, tete = false }) {
  const parCle = (cle) => etapes.find((x) => x.cle === cle);
  return (
    <div className={`grid grid-cols-[110px_minmax(0,1fr)_88px] items-center gap-5 border-t border-divider py-3.5 first:border-t-0 max-sm:grid-cols-[80px_minmax(0,1fr)_64px] max-sm:gap-3 ${tete ? "pb-5" : ""}`}>
      <span className={`truncate text-[14.5px] text-encre ${tete ? "font-medium" : ""}`}>{nom}</span>
      <div className="flex min-w-0 flex-col gap-1.5">
        {["fiches", "dossiers", "projets"].map((cle, i) => {
          const e = parCle(cle);
          const n = e?.nombre || 0;
          return (
            <div key={cle} className="flex items-center gap-2.5" title={`${n} ${MOTS[cle]}${e?.taux != null ? `, ${pct(e.taux)} ${PRECEDENTE[cle] || ""}` : ""}`}>
              <span className="h-[4px] rounded-full" style={{ width: `${Math.max(1, (n / max) * 100)}%`, maxWidth: "calc(100% - 64px)", background: teinte(i), transition: "width .6s cubic-bezier(.22,1,.36,1)" }} />
              <span className="whitespace-nowrap text-[12px] tabular-nums text-ardoise">{n} <span className="text-brume">{MOTS[cle]}</span></span>
            </div>
          );
        })}
      </div>
      <span className="text-right font-titre text-[20px] tabular-nums text-encre" title="De la fiche reçue au projet présenté">{pct(global)}</span>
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
  const lois = etapes.find((e) => e.cle === "lois");
  const actes = etapes.find((e) => e.cle === "actes");

  return (
    <div className="grid grid-cols-1 items-start gap-y-10">
      <section className="flex min-w-0 flex-col gap-5" aria-label="L'entonnoir, par analyste">
        <p className="m-0 text-[13.5px] leading-[1.55] text-ardoise">
          Du {jourLisible(data.depuis)} à aujourd'hui, {data.jours} jour{data.jours > 1 ? "s" : ""}{data.borne ? " (les statistiques partent du 16 novembre)" : ""}.
          {equipe.global != null && <> De la fiche reçue au projet présenté : <span className="text-encre">{pct(equipe.global)}</span>.</>}
        </p>
        <div className="flex justify-end text-[12px] text-ardoise">De la fiche au projet</div>
        <div className="-mt-3">
          <LigneEntonnoir nom="Équipe" etapes={etapes} global={equipe.global} max={max} tete />
          {personnes.map((p) => <LigneEntonnoir key={p.email} nom={p.prenom} etapes={p.etapes} global={p.global} max={max} />)}
        </div>
        {(lois || actes) && <p className="m-0 text-[13px] text-ardoise">Puis, pour l'équipe : {[lois && `${lois.nombre} offre${lois.nombre > 1 ? "s" : ""} (${pct(lois.taux)} des projets)`, actes && `${actes.nombre} acte${actes.nombre > 1 ? "s" : ""}`].filter(Boolean).join(", ")}.</p>}
        {!data.twenty && <p className="m-0 text-[12.5px] text-brume">Twenty ne répond pas : les actes ne se lisent pas.</p>}
        <SourceOffres offres={data.offres} />
      </section>
    </div>
  );
}
