import React, { useLayoutEffect, useRef, useState } from "react";
import { ChevronRight } from "lucide-react";

// Le tableau annuel détaillé à la maquette du simulateur (4 déc. 2026, Jules, Klocka-page-simulateur.html) : le titre
// hors de la carte, à sa droite les tranches d'années en segmented (un clic fait défiler jusqu'à la tranche) et « Tout
// déplier » ; une carte de rayon 24, la colonne des lignes (240 px) collée à gauche, les années à 112 px, la colonne
// « Total N ans » collée à droite. Les montants en chiffres tabulaires, l'euro petit et gris, un tiret pour zéro ; seuls
// le cash-flow par an (rouge s'il est négatif) et le capital remboursé cumulé (vert) ont une couleur. Une partie se
// déplie d'un clic, son total sur sa ligne (10 nov. 2026).

// Une partie s'ouvre et se ferme en hauteur, en fondu (10 nov. 2026, Jules : « plus smooth ») : les lignes restent
// dans le tableau, repliées à zéro par une grille 0fr / 1fr, pour que la hauteur glisse au lieu de sauter.
function Pli({ ouverte, droite = false, centre = false, children }) {
  return (
    <div className={`grid transition-[grid-template-rows,opacity] duration-300 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${ouverte ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
      <div className="min-h-0 overflow-hidden">
        <div className={`k-pli flex items-center py-[9px] ${centre ? "justify-center" : droite ? "justify-end" : ""}`}>{children}</div>
      </div>
    </div>
  );
}

const NOMBRE = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
// « −27 054 » : espaces simples entre les milliers, vrai signe moins.
const chiffres = (v) => NOMBRE.format(Math.round(v)).replace(/[\u202F\u00A0]/g, " ").replace(/^-/, "−");

/** Un montant : le nombre, puis « € » en 12 px gris ; un tiret gris pour zéro ou rien. */
function Montant({ v, unite = "€", avant = null }) {
  if (v == null || v === "" || Number.isNaN(Number(v)) || Math.round(Number(v)) === 0) return <span className="text-ardoise">—</span>;
  return (
    <span>
      {avant && <span className="text-[12px] text-ardoise">{avant} </span>}
      {chiffres(Number(v))}
      {unite && <span className="text-[12px] text-ardoise"> {unite}</span>}
    </span>
  );
}

const LARGEUR_AN = 100;
const TRANCHES = [[1, 5, "An 1–5"], [6, 10, "6–10"], [11, 15, "11–15"], [16, 20, "16–20"], [21, 25, "21–25"]];

export default function SimDataTable({ calculs, anneeRevente, decoupe = false }) {
  // An 1 jusqu'à cinq ans après la fin du crédit : 25 ans pour un prêt de 20.
  const rows = calculs.tableauAnnuel.slice(1, (calculs.horizonAffichage || 25) + 1);
  const nbAns = Number(anneeRevente) || rows.length;
  const jusquaRevente = rows.filter((r) => r.annee <= nbAns);
  // Le cash-flow cumulé depuis l'an 1 (2 déc. 2026, Jules : « une ligne cashflow cumulés au-dessus de capital remboursé »).
  const cumuls = new Map();
  rows.reduce((somme, r) => { const s = somme + (r.cashFlowAnnuel || 0); cumuls.set(r.annee, s); return s; }, 0);

  const abs = (v) => (v == null ? v : Math.abs(v));
  // `total` : « somme » des années jusqu'à la revente, « dernier » (la valeur de l'année de revente), « moyenne », ou rien.
  const sections = [
    {
      title: "Loyers",
      summaryKey: "loyersNets",
      rows: [
        { label: "Loyers bruts HT HC", get: (r) => r.loyerBrutAnnuel },
        { label: "Vacance (mois)", get: (r) => r.nbMoisVacance, unite: "mois" },
        { label: "Coût vacance", get: (r) => abs(r.coutVacance) },
        { label: "Charges copropriété", get: (r) => abs(r.chargesCopro) },
        { label: "Taxe foncière", get: (r) => abs(r.taxeFonciere) },
        { label: "Loyers nets", get: (r) => r.loyersNets, fort: true },
        { label: "Rendement locatif net", get: (r) => r.rendementLocatifNet, pct: true, total: null, vedette: true },
      ],
    },
    {
      title: "Crédit bancaire",
      summaryKey: "echeanceAnnuelle",
      rows: [
        { label: "Intérêts", get: (r) => abs(r.interetsAnnuels) },
        { label: "Capital remboursé", get: (r) => abs(r.capitalRembourse) },
        { label: "Échéance annuelle", get: (r) => r.echeanceAnnuelle, fort: true },
        { label: "Capital restant dû", get: (r) => r.capitalRestantDu, total: "dernier" },
        { label: "IRA", get: (r) => r.ira },
        { label: "Assurance crédit", get: (r) => abs(r.assuranceCredit) },
      ],
    },
    {
      title: "Charges d'exploitation",
      summaryFn: (r) => (r.gestionLocativeCost || 0) + (r.travauxBailleurCost || 0) + (r.comptabiliteCost || 0) + (r.assurancePNECost || 0) + (r.chargesDiversesCost || 0),
      rows: [
        { label: "Gestion locative", get: (r) => abs(r.gestionLocativeCost) },
        { label: "Charges acquisition", get: () => null, total: null },
        { label: "Travaux bailleur", get: (r) => r.travauxBailleurCost },
        { label: "Comptabilité", get: (r) => abs(r.comptabiliteCost) },
        { label: "Assurance PNE", get: (r) => abs(r.assurancePNECost) },
        { label: "Charges diverses", get: (r) => r.chargesDiversesCost },
      ],
    },
    {
      title: "Fiscalité",
      summaryKey: "impot",
      rows: [
        { label: "Amortissement", get: (r) => abs(r.amortissement) },
        { label: "Bénéfice imposable", get: (r) => r.beneficeImposable },
        { label: "Impôt IS", get: (r) => abs(r.impot), fort: true },
      ],
    },
    {
      title: "TVA",
      summaryKey: "tresorerieTVACashFlow",
      rows: [
        { label: "TVA collectée", get: (r) => r.tvaCollectee },
        { label: "TVA déductible", get: (r) => r.tvaDeductible },
        { label: "Crédit de TVA", get: (r) => r.creditTVA },
        { label: "Trésorerie TVA", get: (r) => r.tresorerieTVACashFlow },
      ],
    },
    {
      // « Cash-flow / an » ouvert ou fermé, comme la maquette ; le capital remboursé cumulé en ligne à part, dessous.
      title: "Cash-flow / an",
      summaryKey: "cashFlowAnnuel",
      signe: true,
      rows: [
        { label: "Cash-flow / mois", get: (r) => r.cashFlowMensuel, total: "moyenne" },
        { label: "Cash-flow cumulé", get: (r) => cumuls.get(r.annee), total: "dernier" },
      ],
    },
  ];

  const getSummary = (sec, r) => (sec.summaryFn ? sec.summaryFn(r) : sec.summaryKey ? r[sec.summaryKey] : null);
  const totalDe = (get, mode = "somme") => {
    if (!mode || !jusquaRevente.length) return null;
    if (mode === "dernier") return get(jusquaRevente[jusquaRevente.length - 1]);
    const somme = jusquaRevente.reduce((s, r) => s + (Number(get(r)) || 0), 0);
    return mode === "moyenne" ? somme / jusquaRevente.length : somme;
  };

  // Le cash-flow ouvert d'office : c'est la ligne qu'on vient lire.
  const [ouvertes, setOuvertes] = useState(() => new Set(["Cash-flow / an"]));
  const toutOuvert = ouvertes.size === sections.length;
  const basculer = (t) => setOuvertes((s) => { const n = new Set(s); if (n.has(t)) n.delete(t); else n.add(t); return n; });

  // Les tranches d'années : un clic fait défiler le tableau jusqu'à la première année de la tranche.
  const defile = useRef(null);
  // `decoupe` (le Simulateur du dossier, 5 déc. 2026, Jules) : les colonnes fixes n'ont plus de fond ; les cases des années
  // se découpent là où elles passeraient sous elles (220 px à gauche, 170 à droite), recalculé au défilement.
  useLayoutEffect(() => {
    const el = defile.current;
    if (!decoupe || !el) return undefined;
    let image = 0;
    const caler = () => {
      cancelAnimationFrame(image);
      image = requestAnimationFrame(() => {
        const gauche = el.scrollLeft + 220;
        const droite = el.scrollLeft + el.clientWidth - 170;
        for (const c of el.querySelectorAll("[data-an]")) {
          const g = Math.max(0, gauche - c.offsetLeft);
          const d = Math.max(0, c.offsetLeft + c.offsetWidth - droite);
          c.style.clipPath = g || d ? `inset(0 ${d}px 0 ${g}px)` : "";
        }
      });
    };
    caler();
    el.addEventListener("scroll", caler, { passive: true });
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(caler);
    ro?.observe(el);
    return () => { cancelAnimationFrame(image); el.removeEventListener("scroll", caler); ro?.disconnect(); };
  });
  const [tranche, setTranche] = useState(0);
  const tranches = TRANCHES.filter(([debut]) => debut <= rows.length);
  const allerA = (i) => { setTranche(i); defile.current?.scrollTo({ left: (tranches[i][0] - 1) * LARGEUR_AN, behavior: "smooth" }); };
  const suivre = (e) => {
    const premiere = Math.round(e.currentTarget.scrollLeft / LARGEUR_AN) + 1;
    const i = tranches.findIndex(([debut, fin]) => premiere >= debut && premiere <= fin);
    if (i >= 0 && i !== tranche) setTranche(i);
  };

  const revente = (r) => r.annee === nbAns;
  const filet = "border-t border-trait";
  const premiere = "sticky left-0 z-10 w-[220px] min-w-[220px] border-r border-trait bg-panel-solid pl-[22px] pr-[18px] text-left font-normal whitespace-nowrap";
  const colAn = "w-[100px] min-w-[100px] text-right font-normal tabular-nums whitespace-nowrap";
  // La colonne du total, élargie et centrée (4 déc. 2026, Jules : « on voit des chiffres dépasser à gauche, mets la colonne
  // plus large et centre Total 20 ans ») : 170 px, un filet à gauche pour couper net les années qui passent dessous.
  const colTotal = "sticky right-0 z-10 w-[170px] min-w-[170px] border-l border-trait bg-panel-solid px-[14px] text-center tabular-nums whitespace-nowrap";
  const couleurSigne = (v) => (Number(v) < 0 ? "text-[color:var(--k-neg)]" : "text-encre");

  return (
    <div className="k-sim-tableau flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <h2 className="m-0 font-titre text-[17px] font-medium leading-[24px] text-encre">Tableau annuel détaillé</h2>
        {/* Les tranches d'années et « Tout déplier » en pastilles rondes séparées, comme Graphiques, Revente, Négociation
            (6 déc. 2026, Jules : « le même style que les boutons Graphique, Revente ; et Tout déplier aussi, séparés »). */}
        <div className="flex flex-wrap items-center gap-1.5">
          {tranches.length > 1 && (
            <div role="group" aria-label="Années affichées" className="flex flex-wrap items-center gap-1.5 max-md:hidden">
              {tranches.map(([, , mot], i) => (
                <button key={mot} type="button" aria-pressed={tranche === i} onClick={() => allerA(i)} className="k-pastille-ronde k-pastille-ronde--texte">{mot}</button>
              ))}
            </div>
          )}
          <button type="button" onClick={() => setOuvertes(toutOuvert ? new Set() : new Set(sections.map((s) => s.title)))}
            className="k-pastille-ronde k-pastille-ronde--texte ml-1.5">
            {toutOuvert ? "Tout replier" : "Tout déplier"}
          </button>
        </div>
      </div>
      <section aria-label="Tableau annuel détaillé" className="overflow-hidden rounded-[24px] bg-panel" style={{ border: "var(--k-card-border)" }}>
        <div ref={defile} onScroll={suivre} className="overflow-x-auto [scrollbar-color:var(--k-trait)_transparent] [scrollbar-width:thin]">
          <table className="w-max min-w-full border-separate border-spacing-0 text-[14px] leading-[20px] text-encre">
            <thead>
              <tr className="text-[13px] text-ardoise">
                <th className={`${premiere} py-2.5`}>Ligne</th>
                {rows.map((r) => (
                  <th key={r.annee} data-an className={`${colAn} py-2.5 ${revente(r) ? "text-encre" : ""}`}>An {r.annee}</th>
                ))}
                <th className={`${colTotal} py-2.5 font-normal`}>Total {nbAns} ans</th>
              </tr>
            </thead>
            <tbody>
              {sections.map((sec) => {
                const ouverte = ouvertes.has(sec.title);
                const total = totalDe((r) => getSummary(sec, r));
                return (
                  <React.Fragment key={sec.title}>
                    <tr onClick={() => basculer(sec.title)} aria-expanded={ouverte} className="group cursor-pointer">
                      <td className={`${premiere} ${filet} py-[9px]`}>
                        <span className="inline-flex items-center gap-2">
                          <ChevronRight className={`h-3.5 w-3.5 flex-none text-ardoise transition-transform duration-300 ${ouverte ? "rotate-90" : ""}`} strokeWidth={2} />
                          {sec.title}
                        </span>
                      </td>
                      {rows.map((r) => {
                        const v = getSummary(sec, r);
                        return <td key={r.annee} data-an className={`${colAn} ${filet} py-[9px] transition-colors group-hover:bg-encre/[0.03] ${sec.signe ? couleurSigne(v) : ""}`}><Montant v={v} /></td>;
                      })}
                      <td className={`${colTotal} ${filet} py-[9px] font-medium ${sec.signe ? couleurSigne(total) : ""}`}><Montant v={total} /></td>
                    </tr>
                    {sec.rows.map((row) => {
                      const t = totalDe(row.get, row.total === undefined ? "somme" : row.total);
                      const bord = ouverte ? filet : "";
                      return (
                        <tr key={row.label} aria-hidden={!ouverte} className={`k-ligne-detail ${row.vedette ? "k-ligne-vedette" : ""}`}>
                          <td className={`${premiere} ${bord} py-0`}>
                            <Pli ouverte={ouverte}><span className={`pl-6 ${row.fort ? "text-encre" : "text-ardoise"}`}>{row.label}</span></Pli>
                          </td>
                          {rows.map((r) => (
                            <td key={r.annee} data-an className={`${colAn} ${bord} py-0 ${row.fort ? "text-encre" : "text-ardoise"}`}>
                              <Pli ouverte={ouverte} droite>
                                {row.pct ? (r && row.get(r) != null && row.get(r) !== "" ? <span>{String(row.get(r)).replace(".", ",")}<span className="text-[12px]"> %</span></span> : <span>—</span>) : <Montant v={row.get(r)} unite={row.unite === undefined ? "€" : row.unite} />}
                              </Pli>
                            </td>
                          ))}
                          <td className={`${colTotal} ${bord} py-0 text-ardoise`}>
                            <Pli ouverte={ouverte} centre>
                              {row.pct || t == null ? <span>—</span> : <Montant v={t} unite={row.unite === undefined ? "€" : row.unite} avant={row.total === "moyenne" ? "moy." : null} />}
                            </Pli>
                          </td>
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })}
              {/* Le capital remboursé cumulé, une ligne à part comme les autres, sans le titre « Patrimoine » au-dessus (6 déc. 2026,
                  Jules : « le truc Patrimoine, enlève-le, que Capital remboursé cumulé soit une ligne à part ») ; en vert. */}
              <tr className="group">
                <td className={`${premiere} ${filet} py-[9px]`}>
                  <span className="inline-flex items-center gap-2"><span aria-hidden className="h-3.5 w-3.5 flex-none" />Capital remboursé cumulé</span>
                </td>
                {rows.map((r) => (
                  <td key={r.annee} data-an className={`${colAn} ${filet} py-[9px] text-[color:var(--k-pos)]`}><Montant v={r.capitalRembourseCumule} /></td>
                ))}
                <td className={`${colTotal} ${filet} py-[9px] font-medium text-[color:var(--k-pos)]`}>
                  <Montant v={totalDe((r) => r.capitalRembourseCumule, "dernier")} />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
