import React from "react";
import ChiffreDoux from "@/components/ui/ChiffreDoux";
import { milliers, decimal } from "@/lib/chiffres";

// Les Indicateurs clés à la maquette du simulateur (4 déc. 2026, Jules, Klocka-page-simulateur.html) : le titre hors de
// la carte et « sur N ans » à droite ; cinq cellules égales séparées d'un filet, le libellé gris, la valeur en DM Sans
// 26 px et son unité en petit gris ; une valeur négative en rouge. Les chiffres glissent toujours vers leur valeur
// (19 oct. 2026). Au téléphone, deux colonnes.

const signe = (n) => (n < 0 ? "−" : "");

function Kpi({ label, valeur, format, unite, negatif = false }) {
  return (
    <div className="min-w-0 px-[22px] pb-5 pt-[18px] max-md:px-4">
      <div className="text-[13px] leading-[17px] text-ardoise">{label}</div>
      <div className="mt-2 whitespace-nowrap font-titre text-[22px] leading-[26px] tracking-[-0.02em]" style={{ color: negatif ? "var(--k-neg)" : "var(--k-ink)", fontVariantNumeric: "tabular-nums" }}>
        <ChiffreDoux valeur={valeur} format={format} />
        <span className="text-[14px]" style={negatif ? { opacity: 0.7 } : { color: "var(--k-secondary)" }}>{unite}</span>
      </div>
    </div>
  );
}

export default function SimKpiRow({ calculs, anneeRevente, traits = false }) {
  const ind = calculs.indicateurs;
  const cashFlow = Number(ind.cashFlowMoyenMois);
  const euros = (n) => `${signe(n)}${milliers(n)}`;
  const cards = [
    { label: "Rendement net", valeur: Number(ind.rendementLocatifGlobalNet), format: (n) => decimal(n, 1).replace(/^(-?\d+)$/, "$1,0"), unite: " %", sous: `moyenne sur ${anneeRevente} ans` },
    { label: "Cash-flow / mois", valeur: cashFlow, format: euros, unite: " €", negatif: cashFlow < 0, sous: "après crédit et charges" },
    // Plus de Création de richesse ici (6 déc. 2026, Jules : « enlève Création de richesse en 20 ans en haut ») : le
    // chiffre est en tête du graphique Création de richesse, juste dessous.
    { label: "Multiple fonds propres", valeur: Number(ind.multipleNetFondsPropres), format: (n) => n.toFixed(2).replace(".", ","), unite: "×", sous: "sur l'apport" },
    { label: `TRI brut sur ${anneeRevente} ans`, valeur: Number(ind.triBrut), format: (n) => n.toFixed(2).replace(".", ","), unite: " %", sous: "taux de rendement interne" },
  ];

  if (traits) return <KpiTraits cards={cards} />;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <h2 className="m-0 font-titre text-[17px] font-medium leading-6 text-encre">Indicateurs clés</h2>
        <span className="text-[13px] text-ardoise">sur {anneeRevente} ans</span>
      </div>
      <section aria-label="Indicateurs clés" className="overflow-hidden rounded-[24px]" style={{ background: "var(--k-panel)", border: "var(--k-card-border)" }}>
        {/* Cinq colonnes d'au moins 172 px : quand la place manque (le chat de l'IA ouvert, 5 déc. 2026, Jules : « on ne voit
            pas les noms complets »), elles passent à la ligne au lieu de se couper. Les cellules s'étirent : chaque ligne
            remplit la largeur, sans case vide. Un filet à gauche et en haut ; décalée d'un pixel, la rangée cache ceux du bord. */}
        <div className="-ml-px -mt-px flex flex-wrap [&>div]:min-w-[172px] [&>div]:flex-1 [&>div]:border-l [&>div]:border-t [&>div]:border-trait">
          {cards.map((c) => <Kpi key={c.label} {...c} />)}
        </div>
      </section>
    </div>
  );
}

/**
 * Les Indicateurs clés de la maquette, piste H (5 déc. 2026, Jules : « H ») : sans carte ni fond ; cinq colonnes, chacune
 * derrière un trait vertical de 2 px dans la couleur système à 50 %, qui s'avive au survol ; le libellé en `ardoise` 14 px,
 * le chiffre en DM Sans 26 gris qui s'allume en `encre` au survol (comme le Budget total), une ligne d'explication en
 * 12,5 px dessous ; une valeur négative reste rouge.
 */
function KpiTraits({ cards }) {
  return (
    // Plus de titre ni de « sur N ans » au-dessus (5 déc. 2026, Jules : « ça sert à rien, c'est marqué dans les cartes ») ;
    // 16 px de plus dessous, avant Création de richesse annuelle (« un peu plus d'espace »).
    <div className="mb-4 flex flex-col">
      <section aria-label="Indicateurs clés" className="grid grid-cols-4 gap-2 max-lg:grid-cols-2">
        {cards.map((c) => (
          // Un survol doux sur toute la colonne (même jour, Jules : « l'effet soft quand on passe sur chaque indicateur ») : un
          // fond `encre/0.03`, le trait qui s'avive et luit, le chiffre qui s'allume, en 450 ms.
          // Les chiffres en blanc d'emblée (6 déc. 2026, Jules : « les 4 indicateurs en blanc »), plus gris qui s'allume.
          // Plus de trait vertical entre les indicateurs (6 déc. 2026, Jules : « enlève les lignes séparées ») : le texte ne
          // bouge pas (même retrait), le survol garde le fond doux et le chiffre qui s'allume.
          // Chaque indicateur dans sa petite carte, d'emblée, au dessin du survol (6 déc. 2026, Jules : « dans des petites
          // cartes, comme quand on passe la souris dessus », dans les deux modes) : `.k-kpi-carte`, index.css.
          <div key={c.label} className="k-kpi-carte group/kpi min-w-0 rounded-[14px] pb-2.5 pl-3.5 pr-2 pt-1.5">
            <div className="truncate text-[14px] leading-[20px] text-ardoise">{c.label}</div>
            <div className={`mt-1 whitespace-nowrap font-titre text-[26px] leading-[32px] tracking-[-0.02em] transition-colors duration-[450ms] ${c.negatif ? "" : "text-encre"}`}
              style={{ fontVariantNumeric: "tabular-nums", ...(c.negatif ? { color: "var(--k-neg)" } : {}) }}>
              <ChiffreDoux valeur={c.valeur} format={c.format} />
              <span className="text-[14px] text-ardoise">{c.unite}</span>
            </div>
            {c.sous && <div className="mt-1 truncate text-[12.5px] leading-[18px] text-ardoise">{c.sous}</div>}
          </div>
        ))}
      </section>
    </div>
  );
}
