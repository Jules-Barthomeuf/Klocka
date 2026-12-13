import React, { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, X, TriangleAlert, ChevronDown } from "lucide-react";
import { calculerPlan, nouveauProjet, SCENARIOS } from "@/lib/plan-patrimoine";
import { milliers, decimal } from "@/lib/chiffres";

// Le plan patrimoine (13 déc. 2026, Jules : « qu'on bâtisse ensemble un module de planification du patrimoine ; je veux
// faire un projet cette année-là avec 400 000 ; en année 1 je vais faire 3 projets ; voir les rendements, et ce que ça
// ferait à la fin, sur 20 ans ou sur 30 ans »). Remplace Vision dans le menu du client. Première version à discuter :
// le plan se garde dans le navigateur (localStorage), rien n'est envoyé ; le calcul est celui du simulateur, projet par
// projet (src/lib/plan-patrimoine.js).

const CLE = "klocka-plan-patrimoine";
const HORIZONS = [20, 25, 30];
const AN0 = new Date().getFullYear();

const EXEMPLE = () => ({
  horizon: 30, scenario: "central", epargneDepart: 150000, epargneMensuelle: 1500, objectifMensuel: 5000,
  projets: [
    nouveauProjet({ annee: 1, prix: 400000, rendement: 7 }),
    nouveauProjet({ annee: 1, prix: 400000, rendement: 7.5 }),
    nouveauProjet({ annee: 3, prix: 600000, rendement: 7 }),
    nouveauProjet({ annee: 6, prix: 800000, rendement: 6.5 }),
  ],
});

function lire() {
  try {
    const v = JSON.parse(localStorage.getItem(CLE) || "null");
    if (v && Array.isArray(v.projets)) return { ...EXEMPLE(), ...v };
  } catch { /* plan illisible : on repart de l'exemple */ }
  return EXEMPLE();
}

/** « 400 000 € », « 1,65 M € », « −12 400 € ». */
function eur(v, { signe = false } = {}) {
  const n = Number(v) || 0;
  const s = n < 0 ? "−" : signe && n > 0 ? "+" : "";
  const a = Math.abs(n);
  return a >= 1_000_000 ? `${s}${decimal(a / 1_000_000, 2)} M €` : `${s}${milliers(a)} €`;
}

function Champ({ label, value, onChange, suffixe, pas = 1, min = 0, max }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-[12.5px] text-ardoise">{label}</span>
      <span className="flex h-10 items-center gap-1.5 rounded-champ bg-ctl px-3">
        <input type="number" inputMode="decimal" step={pas} min={min} max={max} value={value}
          onChange={(e) => onChange(e.target.value === "" ? 0 : Number(e.target.value))}
          className="w-full min-w-0 bg-transparent text-[14px] tabular-nums text-encre outline-none max-md:text-[16px]" />
        {suffixe && <span className="flex-none text-[13px] text-brume">{suffixe}</span>}
      </span>
    </label>
  );
}

function Seg({ valeurs, valeur, onChange, rendu = (v) => v }) {
  return (
    <div className="k-seg k-seg--36">
      {valeurs.map((v) => <button key={v} type="button" aria-pressed={v === valeur} onClick={() => onChange(v)}>{rendu(v)}</button>)}
    </div>
  );
}

function Chiffre({ label, valeur, detail, accent }) {
  return (
    <div className="min-w-0 flex-1 basis-[180px]">
      <p className="m-0 text-[12.5px] text-ardoise">{label}</p>
      <p className="k-nombre m-0 mt-1 truncate text-[26px] leading-8 tabular-nums" style={accent ? { color: "rgb(var(--k-couleur-rgb))" } : undefined}>{valeur}</p>
      {detail && <p className="m-0 mt-0.5 text-[12.5px] text-brume">{detail}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// La frise : une colonne par année, les projets posés dessus.
// ---------------------------------------------------------------------------

function Frise({ horizon, projets, choisi, onChoisir, onAjouter }) {
  return (
    <div className="overflow-x-auto pb-1 [scrollbar-width:thin]">
      <div className="grid min-w-[760px] gap-1" style={{ gridTemplateColumns: `repeat(${horizon}, minmax(0, 1fr))` }}>
        {Array.from({ length: horizon }, (_, i) => i + 1).map((a) => {
          const ici = projets.filter((p) => p.annee === a);
          return (
            <div key={a} className="group flex min-h-[132px] flex-col items-stretch gap-1 rounded-[10px] px-0.5 pb-1 pt-1 transition-colors hover:bg-encre/[0.03]">
              <span className={`text-center text-[11px] tabular-nums ${a % 5 === 0 || a === 1 ? "text-ardoise" : "text-brume"}`}>{a}</span>
              {ici.map((p) => (
                <button key={p.id} type="button" onClick={() => onChoisir(p.id)} title={`${eur(p.prix)} · ${decimal(p.rendement)} %`}
                  className="rounded-[8px] px-0.5 py-1.5 text-center text-[11px] leading-tight tabular-nums transition-colors"
                  style={p.id === choisi
                    ? { background: "rgb(var(--k-couleur-rgb))", color: "rgb(var(--k-fond-rgb))" }
                    : { background: "rgb(var(--k-couleur-rgb) / 0.16)", color: "var(--k-ink)" }}>
                  {p.prix >= 1_000_000 ? `${decimal(p.prix / 1_000_000, 1)} M` : `${Math.round(p.prix / 1000)} k`}
                </button>
              ))}
              <button type="button" onClick={() => onAjouter(a)} aria-label={`Ajouter un projet en année ${a}`}
                className="mx-auto mt-auto grid h-6 w-6 place-items-center rounded-full text-brume opacity-0 transition-opacity hover:bg-ctl hover:text-encre group-hover:opacity-100 focus:opacity-100">
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex min-w-[760px] justify-between px-1 text-[11px] text-brume">
        <span>{AN0 + 1}</span><span>{AN0 + horizon}</span>
      </div>
    </div>
  );
}

function EditeurProjet({ projet, calcule, horizon, onChanger, onRetirer, onFermer }) {
  const maj = (k) => (v) => onChanger({ ...projet, [k]: v });
  return (
    <div className="mt-4 rounded-bloc bg-encre/[0.03] p-5">
      <div className="mb-4 flex items-center gap-3">
        <p className="m-0 flex-1 text-[15px] text-encre">Projet de l'année {projet.annee} <span className="text-ardoise">· {AN0 + projet.annee}</span></p>
        <button type="button" onClick={onRetirer} className="k-btn k-btn--discret !text-[13px]"><Trash2 className="h-3.5 w-3.5" /> Retirer</button>
        <button type="button" onClick={onFermer} aria-label="Fermer" className="k-btn k-btn--verre k-btn--rond"><X className="h-4 w-4" /></button>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Champ label="Année" value={projet.annee} onChange={(v) => maj("annee")(Math.min(horizon, Math.max(1, Math.round(v))))} min={1} max={horizon} />
        <Champ label="Prix des murs" value={projet.prix} onChange={maj("prix")} suffixe="€" pas={10000} />
        <Champ label="Rendement brut" value={projet.rendement} onChange={maj("rendement")} suffixe="%" pas={0.25} />
        <Champ label="Apport" value={projet.apportPct} onChange={maj("apportPct")} suffixe="%" pas={5} max={100} />
        <Champ label="Durée du crédit" value={projet.duree} onChange={maj("duree")} suffixe="ans" min={5} max={25} />
        <Champ label="Taux" value={projet.taux} onChange={maj("taux")} suffixe="%" pas={0.1} />
      </div>
      {calcule && (
        <p className="m-0 mt-4 text-[13.5px] text-ardoise">
          Prix de revient {eur(calcule.prixRevient)} · apport {eur(calcule.apport)} · emprunt {eur(calcule.emprunt)}
          {calcule.mensualite > 0 && <> · mensualité {eur(calcule.mensualite)}</>} · loyer {eur(projet.prix * projet.rendement / 100)} par an
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Les courbes : la richesse, empilée projet par projet, et le revenu par mois.
// ---------------------------------------------------------------------------

const LARG = 1000;

function Courbes({ plan, objectifMensuel, survol, onSurvol }) {
  const { annees, projets } = plan;
  const n = annees.length;
  const x = (i) => (n <= 1 ? 0 : (i / (n - 1)) * LARG);

  // Étage du haut : la valeur nette de chaque projet, empilée (sous zéro ramenée à zéro), et la richesse totale en trait.
  const H1 = 220;
  const maxRichesse = Math.max(1, ...annees.map((a) => Math.max(a.richesse, Object.values(a.parProjet).reduce((s, v) => s + Math.max(0, v), 0))));
  const minRichesse = Math.min(0, ...annees.map((a) => a.richesse));
  const y1 = (v) => H1 - ((v - minRichesse) / (maxRichesse - minRichesse)) * (H1 - 8);
  const couches = [];
  const bas = annees.map(() => 0);
  projets.forEach((p, k) => {
    const haut = annees.map((a, i) => bas[i] + Math.max(0, a.parProjet[p.id] || 0));
    const d = `M${annees.map((_, i) => `${x(i)},${y1(haut[i])}`).join(" L")} L${annees.map((_, i) => `${x(n - 1 - i)},${y1(bas[n - 1 - i])}`).join(" L")} Z`;
    couches.push(<path key={p.id} d={d} style={{ fill: `rgb(var(--k-couleur-rgb) / ${0.5 - (k % 5) * 0.08})` }} />);
    haut.forEach((v, i) => { bas[i] = v; });
  });
  const ligneRichesse = `M${annees.map((a, i) => `${x(i)},${y1(a.richesse)}`).join(" L")}`;

  // Étage du bas : le revenu par mois (cash-flow), autour d'un axe du 0 marqué, et l'objectif en pointillés.
  const H2 = 120;
  const mois = annees.map((a) => a.cashFlow / 12);
  const lim = Math.max(1, objectifMensuel || 0, ...mois.map(Math.abs));
  const y2 = (v) => H2 / 2 - (v / lim) * (H2 / 2 - 6);
  const barre = LARG / n;

  return (
    <div className="relative">
      <p className="m-0 mb-2 text-[12.5px] text-ardoise">Richesse nette : tout revendu, dettes payées, plus la trésorerie</p>
      <svg viewBox={`0 0 ${LARG} ${H1}`} preserveAspectRatio="none" className="block h-[220px] w-full">
        {minRichesse < 0 && <line x1="0" x2={LARG} y1={y1(0)} y2={y1(0)} style={{ stroke: "var(--k-trait)" }} strokeWidth="1" vectorEffect="non-scaling-stroke" />}
        {couches}
        <path d={ligneRichesse} fill="none" style={{ stroke: "var(--k-ink)" }} strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {survol != null && <line x1={x(survol)} x2={x(survol)} y1="0" y2={H1} style={{ stroke: "var(--k-ink)" }} strokeOpacity="0.3" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      </svg>
      <p className="m-0 mb-2 mt-6 text-[12.5px] text-ardoise">Ce que le patrimoine vous verse chaque mois (sous l'axe : vous complétez)</p>
      <svg viewBox={`0 0 ${LARG} ${H2}`} preserveAspectRatio="none" className="block h-[120px] w-full">
        {mois.map((m, i) => (
          <rect key={i} x={i * barre + barre * 0.18} width={barre * 0.64} y={Math.min(y2(m), y2(0))} height={Math.max(1, Math.abs(y2(m) - y2(0)))}
            style={{ fill: m >= 0 ? "rgb(var(--k-couleur-rgb))" : "var(--k-ink)", opacity: m >= 0 ? (survol === i ? 1 : 0.8) : (survol === i ? 0.45 : 0.25) }} />
        ))}
        <line x1="0" x2={LARG} y1={y2(0)} y2={y2(0)} style={{ stroke: "var(--k-ink)" }} strokeOpacity="0.5" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        {objectifMensuel > 0 && <line x1="0" x2={LARG} y1={y2(objectifMensuel)} y2={y2(objectifMensuel)} style={{ stroke: "rgb(var(--k-couleur-rgb))" }} strokeDasharray="6 5" strokeWidth="1" vectorEffect="non-scaling-stroke" />}
      </svg>
      {/* Le survol : une bande par année, au-dessus des deux dessins. */}
      <div className="absolute inset-x-0 bottom-0 top-6 flex" onMouseLeave={() => onSurvol(null)}>
        {annees.map((a, i) => <div key={a.annee} className="h-full flex-1" onMouseEnter={() => onSurvol(i)} onTouchStart={() => onSurvol(i)} />)}
      </div>
      <div className="mt-2 flex justify-between text-[11px] tabular-nums text-brume">
        {annees.filter((a) => a.annee === 1 || a.annee % 5 === 0).map((a) => <span key={a.annee}>an {a.annee}</span>)}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

export default function PlanPatrimoine() {
  const [etat, setEtat] = useState(lire);
  const [choisi, setChoisi] = useState(null);
  const [survol, setSurvol] = useState(null);
  const [tableau, setTableau] = useState(false);
  useEffect(() => { try { localStorage.setItem(CLE, JSON.stringify(etat)); } catch { /* stockage plein : le plan reste à l'écran */ } }, [etat]);

  const maj = (k) => (v) => setEtat((e) => ({ ...e, [k]: v }));
  const projets = etat.projets.filter((p) => p.annee <= etat.horizon);
  const plan = useMemo(() => calculerPlan({ ...etat, projets }), [etat]);
  const { fin, manques, anneeObjectif, apportTotal } = plan;
  const vue = survol != null ? plan.annees[survol] : fin;

  const ajouter = (annee) => {
    const p = nouveauProjet({ annee });
    setEtat((e) => ({ ...e, projets: [...e.projets, p] }));
    setChoisi(p.id);
  };
  const changer = (p) => setEtat((e) => ({ ...e, projets: e.projets.map((x) => (x.id === p.id ? p : x)) }));
  const retirer = (id) => { setEtat((e) => ({ ...e, projets: e.projets.filter((x) => x.id !== id) })); setChoisi(null); };
  const projetChoisi = etat.projets.find((p) => p.id === choisi) || null;

  return (
    <div className="min-h-screen px-5 py-5 text-encre md:p-8">
      <div className="mx-auto max-w-[1180px]">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4 md:mb-10">
          <h1 className="k-titre-page m-0 text-encre">Votre plan patrimoine</h1>
          <div className="flex flex-wrap items-center gap-2">
            <Seg valeurs={HORIZONS} valeur={etat.horizon} onChange={maj("horizon")} rendu={(v) => `${v} ans`} />
            <Seg valeurs={Object.keys(SCENARIOS)} valeur={etat.scenario} onChange={maj("scenario")} rendu={(v) => SCENARIOS[v].label} />
          </div>
        </div>

        {/* Les chiffres de l'année survolée, ou de la dernière année du plan. */}
        <section className="k-card mb-6 flex flex-wrap gap-x-8 gap-y-5 px-7 py-6 max-md:px-5">
          <Chiffre label={survol != null ? `En année ${vue.annee} · ${AN0 + vue.annee}` : `Dans ${etat.horizon} ans · ${AN0 + etat.horizon}`} valeur={eur(vue?.richesse)} detail="Richesse nette" accent />
          <Chiffre label="Loyers encaissés" valeur={eur(vue?.loyers)} detail="Par an" />
          <Chiffre label="Ce que ça vous verse" valeur={eur((vue?.cashFlow || 0) / 12, { signe: true })} detail="Par mois, après crédits, charges et impôt" />
          <Chiffre label="Dette restante" valeur={eur(vue?.dette)} detail={`${plan.projets.length} projet${plan.projets.length > 1 ? "s" : ""} · ${eur(apportTotal)} d'apport en tout`} />
        </section>

        <section className="k-card mb-6 px-7 py-6 max-md:px-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="k-section-titre m-0">Vos projets, année par année</h2>
            <button type="button" onClick={() => ajouter(1)} className="k-btn k-btn--verre !text-[13px]"><Plus className="h-3.5 w-3.5" /> Ajouter un projet</button>
          </div>
          <Frise horizon={etat.horizon} projets={projets} choisi={choisi} onChoisir={(id) => setChoisi(id === choisi ? null : id)} onAjouter={ajouter} />
          {projetChoisi && (
            <EditeurProjet projet={projetChoisi} calcule={plan.projets.find((p) => p.id === projetChoisi.id)} horizon={etat.horizon}
              onChanger={changer} onRetirer={() => retirer(projetChoisi.id)} onFermer={() => setChoisi(null)} />
          )}
        </section>

        <section className="k-card mb-6 px-7 py-6 max-md:px-5">
          <Courbes plan={plan} objectifMensuel={etat.objectifMensuel} survol={survol} onSurvol={setSurvol} />
        </section>

        <section className="k-card mb-6 px-7 py-6 max-md:px-5">
          <h2 className="k-section-titre m-0 mb-4">Votre capacité</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Champ label="Épargne disponible aujourd'hui" value={etat.epargneDepart} onChange={maj("epargneDepart")} suffixe="€" pas={10000} />
            <Champ label="Épargne mise de côté chaque mois" value={etat.epargneMensuelle} onChange={maj("epargneMensuelle")} suffixe="€" pas={100} />
            <Champ label="Revenu visé par mois" value={etat.objectifMensuel} onChange={maj("objectifMensuel")} suffixe="€" pas={500} />
          </div>
          <div className="mt-5 flex flex-col gap-2 text-[14px]">
            {etat.objectifMensuel > 0 && (
              <p className="m-0 text-ardoise">
                {anneeObjectif
                  ? <>Vous touchez {eur(etat.objectifMensuel)} par mois en <span className="text-encre">année {anneeObjectif} ({AN0 + anneeObjectif})</span>.</>
                  : <>Avec ce plan, {eur(etat.objectifMensuel)} par mois n'est pas atteint en {etat.horizon} ans.</>}
              </p>
            )}
            {manques.length > 0 ? (
              <p className="m-0 flex items-start gap-2 text-ambre">
                <TriangleAlert className="mt-0.5 h-4 w-4 flex-none" />
                <span>Il manque {eur(manques[0].manque)} d'apport en année {manques[0].annee}{manques.length > 1 ? `, et la trésorerie reste négative ${manques.length} an${manques.length > 1 ? "s" : ""}` : ""} : décalez un projet, baissez l'apport ou augmentez l'épargne.</span>
              </p>
            ) : (
              <p className="m-0 text-ardoise">Chaque apport est couvert par votre épargne et les loyers des projets d'avant.</p>
            )}
          </div>
        </section>

        <section className="k-card mb-6 px-7 py-5 max-md:px-5">
          <button type="button" onClick={() => setTableau((t) => !t)} className="flex w-full items-center justify-between text-left" style={{ background: "transparent" }}>
            <h2 className="k-section-titre m-0">Année par année</h2>
            <ChevronDown className={`h-4 w-4 text-ardoise transition-transform ${tableau ? "rotate-180" : ""}`} />
          </button>
          {tableau && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-[13.5px] tabular-nums">
                <thead>
                  <tr className="text-left text-[12.5px] text-ardoise">
                    {["Année", "Apports", "Loyers", "Par mois", "Dette", "Trésorerie", "Richesse nette"].map((t) => <th key={t} className="border-b border-trait py-2 pr-4 font-normal">{t}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {plan.annees.map((a) => (
                    <tr key={a.annee} className="text-encre">
                      <td className="border-b border-trait py-2 pr-4">{a.annee} <span className="text-brume">· {AN0 + a.annee}</span></td>
                      <td className="border-b border-trait py-2 pr-4">{a.apports ? eur(a.apports) : <span className="text-brume">·</span>}</td>
                      <td className="border-b border-trait py-2 pr-4">{eur(a.loyers)}</td>
                      <td className="border-b border-trait py-2 pr-4">{eur(a.cashFlow / 12, { signe: true })}</td>
                      <td className="border-b border-trait py-2 pr-4">{eur(a.dette)}</td>
                      <td className={`border-b border-trait py-2 pr-4 ${a.tresorerie < 0 ? "text-ambre" : ""}`}>{eur(a.tresorerie)}</td>
                      <td className="border-b border-trait py-2 pr-4">{eur(a.richesse)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <p className="m-0 mb-10 max-w-[820px] text-[12.5px] leading-5 text-brume">
          Ce plan suppose : chaque projet calculé comme dans le simulateur (droits, honoraires Klocka, crédit, charges, impôt,
          deux remises en état) ; des loyers indexés de {decimal(SCENARIOS[etat.scenario].indexation)} % par an ; une revente au
          rendement d'achat plus {decimal(SCENARIOS[etat.scenario].ecartRevente)} point, commission comprise ; aucune vacance.
          C'est une projection, pas une promesse.
        </p>
      </div>
    </div>
  );
}
