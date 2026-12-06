import React from "react";
import { useUser } from "@/components/providers/UserProvider";
import SimChartCarousel from "@/components/simulator/layout/SimChartCarousel";
import { EXEMPLES_RICHESSE } from "@/components/simulator/layout/exemples-richesse";

// La planche du graphique Création de richesse (6 déc. 2026, Jules : « crée une planche ; ça s'arrête à l'an 20, un
// bouton 20 et 25 »). Le vrai composant, tel qu'il est dans le simulateur, sur deux projections d'exemple. Réservée à
// l'équipe, hors menu. Les pistes du signe du cash-flow sont sur /PlancheCashFlow.

export default function PlancheRichesse() {
  const user = useUser();
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-8 px-6 py-8 max-md:px-4">
      <div>
        <h1 className="m-0 text-[24px] font-normal text-encre">Création de richesse</h1>
        <p className="m-0 mt-1 text-[13.5px] text-ardoise">Le graphique du simulateur tel qu'il est maintenant : deux courbes, l'année de revente allumée, le bouton 20 ans / 25 ans à gauche des graphiques. Chiffres d'exemple, pas ceux d'un dossier.</p>
      </div>
      {EXEMPLES_RICHESSE.map((e) => (
        <div key={e.cle}>
          <p className="m-0 text-[15px] text-encre">{e.nom}</p>
          <p className="m-0 mt-0.5 text-[12.5px] text-ardoise">{e.detail}</p>
          <SimChartCarousel calculs={e.calculs} anneeRevente={20} />
        </div>
      ))}
    </div>
  );
}
