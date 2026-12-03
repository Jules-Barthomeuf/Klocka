import React, { useState } from "react";
import { ChevronRight } from "lucide-react";

// Le tableau annuel détaillé au dessin des tableaux de l'application (10 nov. 2026, Jules : « redesign le tableau
// annuel du bas ») : cadre `trait` à 12 px, en-tête de 35 px, lignes de 36 px en 13,5 px, plus de bandes colorées.
// Une partie se déplie d'un clic, son total sur sa ligne. Sans aucune couleur depuis le 10 nov. 2026 (Jules : « beaucoup
// trop de couleurs ») : ni pastilles, ni colonne de revente teintée ; seuls les chiffres du cash-flow et du patrimoine
// disent leur signe, en vert ou en rouge. La première colonne garde ses traits entre les lignes.

// Une partie s'ouvre et se ferme en hauteur, en fondu (10 nov. 2026, Jules : « plus smooth ») : les lignes restent
// dans le tableau, repliées à zéro par une grille 0fr / 1fr, pour que la hauteur glisse au lieu de sauter.
function Pli({ ouverte, droite = false, children }) {
  return (
    <div className={`grid transition-[grid-template-rows,opacity] duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${ouverte ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
      <div className="min-h-0 overflow-hidden">
        <div className={`flex min-h-9 items-center py-1.5 ${droite ? "justify-end" : ""}`}>{children}</div>
      </div>
    </div>
  );
}

export default function SimDataTable({ calculs, anneeRevente, formatCurrency }) {
  // An 1 jusqu'à cinq ans après la fin du crédit : 25 ans pour un prêt de 20.
  const rows = calculs.tableauAnnuel.slice(1, (calculs.horizonAffichage || 25) + 1);
  // Le cash-flow cumulé depuis l'an 1 (2 déc. 2026, Jules : « une ligne cashflow cumulés au-dessus de capital remboursé »).
  const cumuls = new Map();
  rows.reduce((somme, r) => { const s = somme + (r.cashFlowAnnuel || 0); cumuls.set(r.annee, s); return s; }, 0);

  const fmtCur = (v) => formatCurrency(v || 0);
  const fmtAbs = (v) => formatCurrency(Math.abs(v || 0));
  const fmtPct = (v) => (v != null && v !== "" ? `${v}%` : "—");
  const dashZero = (v, fmt = fmtAbs) => (v ? fmt(v) : "—");

  const sections = [
    {
      title: "Loyers",
      summaryKey: "loyersNets",
      rows: [
        { label: "Loyers bruts HT HC", get: (r) => fmtCur(r.loyerBrutAnnuel) },
        { label: "Vacance (mois)", get: (r) => (r.nbMoisVacance ? r.nbMoisVacance : "—") },
        { label: "Coût vacance", get: (r) => fmtAbs(r.coutVacance) },
        { label: "Charges copropriété", get: (r) => fmtAbs(r.chargesCopro) },
        { label: "Taxe foncière", get: (r) => fmtAbs(r.taxeFonciere) },
        { label: "Loyers nets", get: (r) => fmtCur(r.loyersNets), fort: true },
        { label: "Rendement locatif net", get: (r) => fmtPct(r.rendementLocatifNet) },
      ],
    },
    {
      title: "Crédit bancaire",
      summaryKey: "echeanceAnnuelle",
      rows: [
        { label: "Intérêts", get: (r) => fmtAbs(r.interetsAnnuels) },
        { label: "Capital remboursé", get: (r) => fmtAbs(r.capitalRembourse) },
        { label: "Échéance annuelle", get: (r) => fmtCur(r.echeanceAnnuelle), fort: true },
        { label: "Capital restant dû", get: (r) => fmtCur(r.capitalRestantDu) },
        { label: "IRA", get: (r) => dashZero(r.ira) },
        { label: "Assurance crédit", get: (r) => fmtAbs(r.assuranceCredit) },
      ],
    },
    {
      title: "Charges d'exploitation",
      summaryFn: (r) => (r.gestionLocativeCost || 0) + (r.travauxBailleurCost || 0) + (r.comptabiliteCost || 0) + (r.assurancePNECost || 0) + (r.chargesDiversesCost || 0),
      rows: [
        { label: "Gestion locative", get: (r) => fmtAbs(r.gestionLocativeCost) },
        { label: "Charges acquisition", get: () => "—" },
        { label: "Travaux bailleur", get: (r) => dashZero(r.travauxBailleurCost) },
        { label: "Comptabilité", get: (r) => fmtAbs(r.comptabiliteCost) },
        { label: "Assurance PNE", get: (r) => fmtAbs(r.assurancePNECost) },
        { label: "Charges diverses", get: (r) => dashZero(r.chargesDiversesCost) },
      ],
    },
    {
      title: "Fiscalité",
      summaryKey: "impot",
      rows: [
        { label: "Amortissement", get: (r) => fmtAbs(r.amortissement) },
        { label: "Bénéfice imposable", get: (r) => fmtCur(r.beneficeImposable) },
        { label: "Impôt IS", get: (r) => fmtAbs(r.impot), fort: true },
      ],
    },
    {
      title: "TVA",
      summaryKey: "tresorerieTVACashFlow",
      rows: [
        { label: "TVA collectée", get: (r) => dashZero(r.tvaCollectee, fmtCur) },
        { label: "TVA déductible", get: (r) => dashZero(r.tvaDeductible, fmtCur) },
        { label: "Crédit de TVA", get: (r) => dashZero(r.creditTVA, fmtCur) },
        { label: "Trésorerie TVA", get: (r) => dashZero(r.tresorerieTVACashFlow, fmtCur) },
      ],
    },
    {
      title: "Cash-flow et patrimoine",
      // Ouverte, sa ligne de tête devient « Cash-flow / an », qui n'est donc plus répétée dessous (2 déc. 2026, Jules :
      // « fermée, Cash-flow et patrimoine avec la ligne actuelle ; ouverte, à la place la ligne cf par an »).
      titreOuvert: "Cash-flow / an",
      summaryKey: "cashFlowAnnuel",
      rows: [
        { label: "Cash-flow / mois", get: (r) => fmtCur(r.cashFlowMensuel) },
        { label: "Cash-flow cumulé", get: (r) => fmtCur(cumuls.get(r.annee)) },
        { label: "Capital remb. cumulé", get: (r) => fmtCur(r.capitalRembourseCumule) },
      ],
    },
  ];

  const getSummary = (sec, r) => (sec.summaryFn ? sec.summaryFn(r) : sec.summaryKey ? r[sec.summaryKey] : null);

  // Le cash-flow ouvert d'office : c'est la ligne qu'on vient lire.
  const [ouvertes, setOuvertes] = useState(() => new Set(["Cash-flow et patrimoine"]));
  const toutOuvert = ouvertes.size === sections.length;
  const basculer = (t) => setOuvertes((s) => { const n = new Set(s); if (n.has(t)) n.delete(t); else n.add(t); return n; });

  const revente = (r) => anneeRevente && r.annee === Number(anneeRevente);
  // Plus de fond sur les lignes qu'on vient lire (2 déc. 2026, Jules : « enlève la couleur de fond des lignes cf/an,
  // capital remboursé cumulé etc. ») : elles se distinguent par leur texte en `encre` (fort).
  const premiere = "sticky left-0 z-10 bg-rail border-r border-b border-trait";
  // Des colonnes d'année plus larges (17 nov. 2026, Jules) : « 1 097 295 € » tenait mal et se lisait « 097 295 € ».
  const COL = "min-w-[124px] px-5";
  const signe = (sec, v) => (sec.title !== "Cash-flow et patrimoine" ? null : String(v).trim().startsWith("-") ? "text-alerte" : /\d/.test(String(v)) && !/^0\b/.test(String(v).trim()) ? "text-vert" : null);

  return (
    <div className="overflow-hidden k-verre">
      <div className="flex h-[35px] items-center justify-between gap-3 border-b border-trait px-4">
        <p className="m-0 text-[12.5px] text-encre">Tableau annuel détaillé</p>
        <button type="button" onClick={() => setOuvertes(toutOuvert ? new Set() : new Set(sections.map((s) => s.title)))}
          className="text-[12.5px] text-ardoise hover:text-encre" style={{ background: "transparent" }}>
          {toutOuvert ? "Tout replier" : "Tout déplier"}
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13.5px] [&_tbody_tr:last-child]:border-b-0">
          <thead>
            <tr className="h-[35px] border-b border-trait">
              <th className={`${premiere} px-4 text-left text-[12.5px] font-normal text-ardoise whitespace-nowrap`}>Ligne</th>
              {rows.map((r) => (
                <th key={r.annee} className={`${COL} text-right text-[12.5px] font-normal whitespace-nowrap ${revente(r) ? "text-encre" : "text-ardoise"}`}>
                  An {r.annee}{revente(r) ? " · revente" : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sections.map((sec) => {
              const ouverte = ouvertes.has(sec.title);
              return (
                <React.Fragment key={sec.title}>
                  <tr onClick={() => basculer(sec.title)} className="group h-9 cursor-pointer border-b border-trait transition-colors hover:bg-encre/[0.03]">
                    <td className={`${premiere} px-4 whitespace-nowrap max-md:min-w-[140px] max-md:whitespace-normal`}>
                      <span className="inline-flex items-center gap-2 font-medium text-encre">
                        <ChevronRight className={`h-3.5 w-3.5 flex-none text-ardoise transition-transform duration-300 ${ouverte ? "rotate-90" : ""}`} />
                        {ouverte && sec.titreOuvert ? sec.titreOuvert : sec.title}
                      </span>
                    </td>
                    {rows.map((r) => {
                      const sum = getSummary(sec, r);
                      const v = sum != null ? fmtCur(sum) : "";
                      return <td key={r.annee} className={`${COL} text-right font-medium tabular-nums whitespace-nowrap ${signe(sec, v) || "text-encre"}`}>{v}</td>;
                    })}
                  </tr>
                  {sec.rows.map((row) => (
                    <tr key={row.label} aria-hidden={!ouverte} className={`hover:bg-encre/[0.03] ${ouverte ? "border-b border-trait" : ""}`}>
                      <td className={`${premiere} ${ouverte ? "" : "!border-b-0"} py-0 pl-[38px] pr-4 whitespace-nowrap max-md:min-w-[140px] max-md:whitespace-normal`}>
                        <Pli ouverte={ouverte}>
                          <span className={`${row.fort ? "text-encre" : "text-ardoise"}`}>
                            {row.label}
                          </span>
                        </Pli>
                      </td>
                      {rows.map((r) => {
                        const v = row.get(r);
                        return (
                          <td key={r.annee} className={`${COL} py-0 text-right tabular-nums whitespace-nowrap ${signe(sec, v) || (row.fort ? "text-encre" : "text-craie")}`}>
                            <Pli ouverte={ouverte} droite>{v}</Pli>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </React.Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
