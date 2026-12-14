import React, { useState, useMemo } from "react";
import { calculerTableauAnnuel } from "@/components/simulator/CalculFinancier";

// Négociation en % de baisse sur le prix négocié FAI.
// On recalcule un jeu d'indicateurs clés pour chaque niveau afin de comparer l'impact.
const NIVEAUX = [0, 2, 5, 8, 10, 12, 15];

function PMT(rate, nper, pv) {
  if (rate === 0) return -pv / nper;
  const pvif = Math.pow(1 + rate, nper);
  return -(rate * pv * pvif) / (pvif - 1);
}

// Recalcul allégé des indicateurs clés en fonction d'un prix négocié donné.
// Reprend la même logique de coûts que la page principale (droits, fees, frais, crédit, revente).
const pourcent = (v) => (v == null ? "–" : `${String(v).replace(".", ",")} %`);

function computeScenario(params, prixNegocie) {
  const {
    prixBienFAI, apport: apportBase, prixBienNegocieRef,
    tauxDroitsEnregistrement, tauxFeesKlocka, feesKlockaType, tauxIncentiveKlocka,
    fraisDossierBancaire, coutCreationSociete, fraisCourtage,
    dureeCredit, tauxInteret, loyerInitialHTHC, indexation,
    anneeRevente, tauxCommissionAgentRevente, rendementBrutAcheteur
  } = params;

  const feesKlocka = feesKlockaType === "fixe" ? tauxFeesKlocka : prixNegocie * (tauxFeesKlocka / 100);
  const incentiveKlocka = Math.max(0, (prixBienFAI > 0 ? prixBienFAI : prixNegocie) - prixNegocie) * (tauxIncentiveKlocka / 100);
  const totalFraisKlocka = feesKlocka + incentiveKlocka;
  const droitsEnregistrement = prixNegocie * (tauxDroitsEnregistrement / 100);
  const fraisDivers = fraisDossierBancaire + coutCreationSociete + fraisCourtage;
  const prixRevient = prixNegocie + droitsEnregistrement + totalFraisKlocka + fraisDivers;

  // On conserve le même ratio d'apport que le scénario de référence.
  const ratioApport = prixBienNegocieRef > 0 ? apportBase / prixBienNegocieRef : 0.15;
  const apport = Math.round(prixRevient * (ratioApport > 0 ? Math.min(ratioApport, 1) : 0.15));
  const montantEmprunt = Math.max(0, prixRevient - apport);
  const echeanceMensuelle = montantEmprunt > 0 ? Math.abs(PMT(tauxInteret / 100 / 12, dureeCredit * 12, montantEmprunt)) : 0;

  // Loyer à l'année de revente (indexé)
  let loyerRevente = loyerInitialHTHC;
  for (let a = 2; a <= anneeRevente; a++) loyerRevente = loyerRevente * (1 + indexation / 100);

  const prixVenteFAI = rendementBrutAcheteur > 0 ? loyerRevente / (rendementBrutAcheteur / 100) : 0;
  const commissionRevente = prixVenteFAI * (tauxCommissionAgentRevente / 100);
  const prixVenteNet = prixVenteFAI - commissionRevente;

  // Capital restant dû à l'année de revente
  let capitalRestant = montantEmprunt;
  const tauxMensuel = tauxInteret / 100 / 12;
  for (let m = 0; m < anneeRevente * 12 && capitalRestant > 0; m++) {
    const interet = capitalRestant * tauxMensuel;
    capitalRestant = Math.max(0, capitalRestant - (echeanceMensuelle - interet));
  }

  const margeBrute = prixVenteNet - prixRevient;
  // Le rendement moyen (14 déc. 2026, Jules : « dans Négociation, afficher le rendement moyen, pas le rendement brut à
  // l'année 1 ») : le même que la case « Rendement net » du simulateur (moyenne des rendements nets annuels jusqu'à la
  // revente), recalculé au prix négocié avec le même apport proportionnel.
  let rendementMoyen = null;
  try {
    const r = Number(calculerTableauAnnuel({ ...params, prixBienNegocie: prixNegocie, apport }).indicateurs.rendementLocatifGlobalNet);
    rendementMoyen = Number.isFinite(r) ? r : null;
  } catch { rendementMoyen = null; }
  const patrimoineNet = prixVenteNet - capitalRestant;
  const creationRichesse = prixVenteNet - capitalRestant - apport;

  return {
    prixNegocie: Math.round(prixNegocie),
    prixRevient: Math.round(prixRevient),
    apport,
    montantEmprunt: Math.round(montantEmprunt),
    echeanceMensuelle: Math.round(echeanceMensuelle),
    rendementMoyen: rendementMoyen == null ? null : rendementMoyen.toFixed(1),
    prixVenteNet: Math.round(prixVenteNet),
    margeBrute: Math.round(margeBrute),
    patrimoineNet: Math.round(patrimoineNet),
    creationRichesse: Math.round(creationRichesse)
  };
}

const CARTE = { background: "var(--k-panel)", border: "var(--k-card-border)" };
const Titre = ({ children, info = null }) => (
  <div className="flex items-baseline justify-between gap-3 px-1">
    <h2 className="m-0 font-titre text-[17px] font-medium leading-6 text-encre">{children}</h2>
    {info && <span className="text-[13px] text-ardoise">{info}</span>}
  </div>
);

function StatCell({ label, value, highlight = false }) {
  return (
    <div className="min-w-0 px-[22px] py-4 max-md:px-4">
      <div className="truncate text-[13px] text-ardoise">{label}</div>
      <div className="mt-1 whitespace-nowrap font-titre text-[18px] leading-[22px] tracking-[-0.02em]" style={{ color: highlight ? "rgb(var(--k-couleur-rgb))" : "var(--k-ink)", fontVariantNumeric: "tabular-nums" }}>{value}</div>
    </div>
  );
}

// La Négociation d'avant, remise le 5 déc. 2026 au style de la page (Jules : « remets comme avant, juste avec le bon
// style ») : les baisses en tuiles (la choisie s'éclaire et s'applique au simulateur), un prix personnalisé, le détail du
// scénario choisi en cellules séparées d'un filet, puis le comparatif en lignes ; titres hors des cartes, chiffres en DM
// Sans, la couleur choisie (Personnalisation) sur ce qui compte.
export default function SimScenarios({ params, formatCurrency, selectedNiveau, onSelectNiveau }) {
  const [internalNiveau, setInternalNiveau] = useState(0);
  const [customPrix, setCustomPrix] = useState("");
  const niveau = selectedNiveau !== undefined ? selectedNiveau : internalNiveau;
  const setNiveau = (n) => { setInternalNiveau(n); onSelectNiveau?.(n); };

  const prixRef = params.prixBienNegocieRef || params.prixBienFAI || 0;
  const scenarios = useMemo(
    () => NIVEAUX.map((n) => ({ niveau: n, prix: prixRef * (1 - n / 100), data: computeScenario(params, prixRef * (1 - n / 100)) })),
    [params, prixRef]
  );

  const customActive = customPrix !== "" && !isNaN(Number(customPrix)) && Number(customPrix) > 0;
  const customData = useMemo(
    () => customActive ? computeScenario(params, Number(customPrix)) : null,
    [params, customPrix, customActive]
  );

  const selected = customActive ? { niveau: "custom", data: customData } : scenarios.find((s) => s.niveau === niveau) || scenarios[0];
  const tuile = (actif) => `flex min-w-[104px] flex-col items-center gap-0.5 rounded-[16px] px-4 py-3 transition-[background-color,box-shadow] duration-300 ${actif ? "bg-seg-on shadow-[inset_0_0_0_1px_rgb(var(--k-couleur-rgb)/0.7)]" : "bg-ctl hover:bg-seg-on"}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <Titre info="la baisse choisie s'applique au simulateur">Simuler une négociation</Titre>
        <section aria-label="Simuler une négociation" className="rounded-[24px] p-2.5" style={CARTE}>
          <div className="flex flex-wrap gap-2">
            {scenarios.map((s) => (
              <button key={s.niveau} type="button" aria-pressed={!customActive && niveau === s.niveau}
                onClick={() => { setCustomPrix(""); setNiveau(s.niveau); }} className={tuile(!customActive && niveau === s.niveau)}>
                <span className="font-titre text-[18px] leading-[22px] tabular-nums text-encre">{s.niveau ? `−${s.niveau} %` : "0 %"}</span>
                <span className="text-[12px] tabular-nums text-ardoise">{formatCurrency(s.data.prixNegocie)}</span>
              </button>
            ))}
            <label className={`${tuile(customActive)} min-w-[160px] !items-start`}>
              <span className="text-[12px] text-ardoise">Prix personnalisé</span>
              <input type="number" value={customPrix} onChange={(e) => setCustomPrix(e.target.value)} placeholder={formatCurrency(prixRef)}
                className="sim-num-input w-full bg-transparent font-titre text-[16px] tabular-nums text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
            </label>
          </div>
        </section>
      </div>

      <div className="flex flex-col gap-3">
        <Titre>{selected.niveau === "custom" ? "Prix personnalisé" : selected.niveau ? `Négociation −${selected.niveau} %` : "Sans négociation"}</Titre>
        <section key={selected.niveau} aria-label="Scénario choisi" className="overflow-hidden rounded-[24px] duration-300 animate-in fade-in" style={CARTE}>
          <div className="grid grid-cols-4 max-md:grid-cols-2 [&>div]:border-trait [&>div:nth-child(n+5)]:border-t md:[&>div:not(:nth-child(4n+1))]:border-l max-md:[&>div:nth-child(n+3)]:border-t max-md:[&>div:nth-child(2n)]:border-l">
            <StatCell label="Prix négocié" value={formatCurrency(selected.data.prixNegocie)} highlight />
            <StatCell label="Prix de revient" value={formatCurrency(selected.data.prixRevient)} />
            <StatCell label="Apport estimé" value={formatCurrency(selected.data.apport)} />
            <StatCell label="Montant emprunté" value={formatCurrency(selected.data.montantEmprunt)} />
            <StatCell label="Échéance par mois" value={formatCurrency(selected.data.echeanceMensuelle)} />
            <StatCell label={`Rendement moyen sur ${params.anneeRevente} ans`} value={pourcent(selected.data.rendementMoyen)} highlight />
            <StatCell label="Prix de vente net" value={formatCurrency(selected.data.prixVenteNet)} />
            <StatCell label="Marge brute à la revente" value={formatCurrency(selected.data.margeBrute)} highlight />
          </div>
        </section>
      </div>

      <div className="flex flex-col gap-3">
        <Titre>Comparatif</Titre>
        <section aria-label="Comparatif des négociations" className="overflow-x-auto rounded-[24px]" style={CARTE}>
          <table className="w-full min-w-[560px] table-fixed border-collapse text-[14px]">
            <thead>
              <tr className="text-[12px] text-ardoise">
                <th className="px-[22px] pb-2.5 pt-4 text-left font-normal">Négociation</th>
                <th className="px-[22px] pb-2.5 pt-4 text-right font-normal">Prix négocié</th>
                <th className="px-[22px] pb-2.5 pt-4 text-right font-normal">Prix de revient</th>
                <th className="px-[22px] pb-2.5 pt-4 text-right font-normal">Rendement moyen</th>
                <th className="px-[22px] pb-2.5 pt-4 text-right font-normal">Marge brute</th>
              </tr>
            </thead>
            <tbody>
              {scenarios.map((s) => {
                const ici = !customActive && niveau === s.niveau;
                return (
                  <tr key={s.niveau} onClick={() => { setCustomPrix(""); setNiveau(s.niveau); }} aria-selected={ici}
                    className={`cursor-pointer border-t border-trait transition-colors duration-300 ${ici ? "bg-ctl" : "hover:bg-encre/[0.03]"}`}>
                    <td className="px-[22px] py-3 text-encre">{s.niveau ? `−${s.niveau} %` : "0 %"}</td>
                    <td className="px-[22px] py-3 text-right font-titre tabular-nums text-encre">{formatCurrency(s.data.prixNegocie)}</td>
                    <td className="px-[22px] py-3 text-right font-titre tabular-nums text-encre">{formatCurrency(s.data.prixRevient)}</td>
                    <td className="px-[22px] py-3 text-right font-titre tabular-nums text-encre">{pourcent(s.data.rendementMoyen)}</td>
                    <td className="px-[22px] py-3 text-right font-titre tabular-nums text-encre">{formatCurrency(s.data.margeBrute)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}
