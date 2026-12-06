import React, { useMemo } from "react";
import { useUser } from "@/components/providers/UserProvider";
import SimDataTable from "@/components/simulator/layout/SimDataTable";
import { calculerTableauAnnuel, travauxParDefaut } from "@/components/simulator/CalculFinancier";
import { DEFAUTS_SIMULATEUR } from "@/lib/simulateur-defauts";

// La planche du Tableau annuel détaillé (6 déc. 2026, Jules : « le tableau, j'aime moyen ; fais plusieurs designs ; plus
// petit, peut-être les chiffres en blanc »). Le vrai tableau du dossier (règles `.k-sim-nu`), calculé par le simulateur
// sur les chiffres du dossier KFC Lyon 2e ; chaque piste ne change que des styles, posés ici sous `data-piste`.
// Réservée à l'équipe, hors menu.

const KFC = { ...DEFAUTS_SIMULATEUR, prixBienFAI: 1_650_000, prixBienNegocie: 1_150_000, surface: 180, loyerInitialHTHC: 90_000, loyerSoumisTVA: true, apport: 216_071, vacancesLocatives: Array(25).fill(0), travauxBailleur: travauxParDefaut(), commissionAgentActive: true };

const T = 'section[aria-label="Tableau annuel détaillé"]';
const CHIFFRES = ':is(td[data-an], td.sticky.right-0):not([class*="k-neg"]):not([class*="k-pos"])';
// Plus petit : 13,5 px, 10 px de haut et de bas, l'en-tête en 12,5 px.
const PETIT = (p) => `
  [data-piste="${p}"] ${T} thead th { font-size: 12.5px !important; padding-top: 8px !important; padding-bottom: 8px !important; }
  [data-piste="${p}"] ${T} tbody td { font-size: 13.5px !important; line-height: 20px !important; }
  [data-piste="${p}"] ${T} tbody tr.group > td { padding-top: 10px !important; padding-bottom: 10px !important; }
  [data-piste="${p}"] ${T} tr.k-ligne-detail .k-pli { padding-top: 8px !important; padding-bottom: 8px !important; }
  [data-piste="${p}"] ${T} td .text-\\[12px\\] { font-size: 11px !important; }`;
const BLANC = (p) => `[data-piste="${p}"] ${T} tbody tr.group > ${CHIFFRES} { color: var(--k-ink) !important; }`;
const SANS_ALTERNANCE = (p) => `[data-piste="${p}"] ${T} tbody tr.group > td { background-image: none !important; }`;
const STYLES = [
  PETIT("b"),
  PETIT("c"), BLANC("c"),
  PETIT("d"), BLANC("d"), SANS_ALTERNANCE("d"),
  // E : les lignes de section en DM Sans medium, les détails plus discrets, le total en gras, pas d'alternance.
  PETIT("e"), BLANC("e"), SANS_ALTERNANCE("e"),
  `[data-piste="e"] ${T} tbody tr.group > td:first-child { font-weight: 500; }
   [data-piste="e"] ${T} tbody tr.group > td.sticky.right-0 { font-weight: 600 !important; }
   [data-piste="e"] ${T} tr.k-ligne-detail td { font-size: 12.5px !important; }
   [data-piste="e"] ${T} tbody tr.group > td { border-top-color: rgb(var(--k-encre-rgb) / 0.14) !important; }`,
].join("\n");

const PISTES = [
  ["a", "Actuel", "Le tableau du dossier aujourd'hui : 15 px, chiffres gris qui s'allument au survol, une ligne sur deux teintée."],
  ["b", "Plus petit", "Tout en 13,5 px, 10 px d'air au lieu de 15, l'en-tête en 12,5 px ; les chiffres restent gris."],
  ["c", "Plus petit, chiffres blancs", "La même taille, les chiffres des lignes principales en blanc ; les lignes de détail restent grises."],
  ["d", "Plus petit, blanc, sans bandes", "Comme C, sans une ligne sur deux teintée : seuls les filets séparent les lignes."],
  ["e", "Relevé", "Comme D, les intitulés des lignes principales un peu plus gras, le total en gras, les détails plus petits (12,5 px), des filets un peu plus marqués entre les parties."],
];

export default function PlancheTableau() {
  const user = useUser();
  const calculs = useMemo(() => calculerTableauAnnuel(KFC), []);
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  return (
    <div className="k-sim-nu mx-auto flex w-full max-w-[1200px] flex-col gap-10 px-6 py-8 max-md:px-4">
      <style>{STYLES}</style>
      <div>
        <h1 className="m-0 text-[24px] font-normal text-encre">Tableau annuel détaillé</h1>
        <p className="m-0 mt-1 text-[13.5px] text-ardoise">Cinq dessins du tableau, avec les chiffres du dossier KFC Lyon 2e (calcul du simulateur). « Capital remboursé cumulé » est déjà une ligne à part, sans « Patrimoine ».</p>
      </div>
      {PISTES.map(([cle, nom, texte]) => (
        <div key={cle} data-piste={cle}>
          <p className="m-0 text-[15px] text-encre">{cle.toUpperCase()} · {nom}</p>
          <p className="m-0 mb-3 mt-0.5 max-w-[760px] text-[12.5px] text-ardoise">{texte}</p>
          <SimDataTable calculs={calculs} anneeRevente={20} decoupe />
        </div>
      ))}
    </div>
  );
}
