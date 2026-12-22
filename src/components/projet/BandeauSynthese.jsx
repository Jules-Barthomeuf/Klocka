import React, { useState } from "react";
import moment from "moment";
import "moment/locale/fr";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { Carte } from "./Cartes";
import { bailRestant, valeurHistorique } from "@/lib/bandeau-synthese";

// Le bandeau de synthèse, sous la photo d'un projet (22 déc. 2026, Nora, oui de Jules) : prix, loyer, rendement global,
// bail restant et verdict du dossier, pour juger le bien sans faire défiler la page. Pour l'équipe seule : le client
// garde sa page telle quelle et ne voit jamais le verdict. Sans IA : des chiffres déjà calculés et le verdict posé à la main.

// Les mots du verdict, ceux du dossier (DealResultat, VERDICTS).
const VERDICTS = {
  "GO": { libelle: "Conforme", classe: "text-menthe" },
  "GO SOUS RÉSERVE": { libelle: "Conforme sous réserve", classe: "text-ambre" },
  "INSUFFISANT": { libelle: "Dossier incomplet", classe: "text-craie" },
  "NO-GO": { libelle: "Non conforme", classe: "text-alerte" },
};

// L'historique des modifications (22 déc. 2026, Nora, oui de Jules) : prix, loyer, apport, dates du bail ; qui, quand,
// avant et après (server/historique-projet.js). Ouvert au clic, lu à l'ouverture seulement.
function Historique({ projetId }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["historique-projet", projetId],
    queryFn: () => base44.request("GET", `/api/projets/${projetId}/historique`),
    staleTime: 0,
    retry: false,
  });
  const lignes = data?.lignes || [];
  return (
    <div className="w-full border-t border-trait px-6 py-4 max-md:px-4">
      {isLoading ? <p className="m-0 text-[13px] text-ardoise">Lecture de l'historique…</p>
        : isError ? <p className="m-0 text-[13px] text-alerte">L'historique ne s'est pas chargé.</p>
        : !lignes.length ? <p className="m-0 text-[13px] text-ardoise">Aucun changement du prix, du loyer, de l'apport ou des dates du bail depuis le 22 décembre 2026.</p>
        : (
          <ul className="m-0 flex list-none flex-col p-0">
            {lignes.map((l) => (
              <li key={l.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-trait py-2.5 text-[14px] last:border-b-0">
                <span className="min-w-[180px] text-encre">{l.libelle}</span>
                <span className="text-ardoise" style={{ fontVariantNumeric: "tabular-nums" }}>{valeurHistorique(l.avant, l.genre)} → <span className="text-encre">{valeurHistorique(l.apres, l.genre)}</span></span>
                <span className="ml-auto text-[13px] text-ardoise">{l.qui} · {moment(l.le).format("D MMM YYYY à HH:mm")}</span>
              </li>
            ))}
          </ul>
        )}
    </div>
  );
}

export default function BandeauSynthese({ project, prix, loyer, rendement, anneesBail, formatCurrency }) {
  const { data: deal } = useQuery({
    queryKey: ["deal-verdict", project?.deal_id],
    queryFn: () => base44.entities.Deal.get(project.deal_id),
    enabled: !!project?.deal_id,
    staleTime: 60_000,
    retry: false,
  });
  const brut = deal?.verdict_choisi && typeof deal.verdict_choisi === "object" ? deal.verdict_choisi.valeur : deal?.verdict_choisi;
  const verdict = VERDICTS[brut] || null;
  const cases = [
    { label: "Prix FAI", valeur: prix > 0 ? formatCurrency(prix) : "—" },
    { label: "Loyer annuel HT HC", valeur: loyer > 0 ? formatCurrency(loyer) : "—" },
    { label: "Rendement global net", valeur: rendement > 0 ? `${Number(rendement).toFixed(1).replace(".", ",")} %` : "—", classe: rendement > 0 ? "text-menthe" : "" },
    { label: "Bail restant", valeur: bailRestant(anneesBail) },
    { label: "Verdict du dossier", valeur: verdict?.libelle || (project?.deal_id ? "Pas encore posé" : "Sans dossier"), classe: verdict?.classe || "text-ardoise" },
  ];
  const [historique, setHistorique] = useState(false);
  return (
    <Carte className="mb-6 flex flex-wrap overflow-hidden">
      {cases.map((c, i) => (
        <div key={c.label} className={`flex flex-[1_1_160px] flex-col gap-1.5 px-6 py-5 max-md:px-4 max-md:py-4 ${i > 0 ? "border-l border-trait max-md:border-l-0 max-md:border-t" : ""}`}>
          <span className="text-[13px] text-ardoise">{c.label}</span>
          <span className={`text-[20px] font-medium leading-tight tracking-[-0.01em] whitespace-nowrap ${c.classe || "text-encre"}`} style={{ fontVariantNumeric: "tabular-nums" }}>{c.valeur}</span>
        </div>
      ))}
      {project?.id && (
        <div className="flex flex-[0_0_auto] items-center border-l border-trait px-5 max-md:w-full max-md:border-l-0 max-md:border-t max-md:py-3">
          <button type="button" onClick={() => setHistorique((h) => !h)} aria-expanded={historique}
            className="h-9 rounded-full border border-trait px-3.5 text-[13px] text-craie transition-colors hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>
            {historique ? "Fermer" : "Historique"}
          </button>
        </div>
      )}
      {historique && <Historique projetId={project.id} />}
    </Carte>
  );
}
