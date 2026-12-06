import React, { useState } from "react";
import { useUser } from "@/components/providers/UserProvider";
import SimChartCarousel from "@/components/simulator/layout/SimChartCarousel";
import { EXEMPLES_RICHESSE } from "@/components/simulator/layout/exemples-richesse";

// La planche du signe du cash-flow (6 déc. 2026, Jules : « qu'on voie que c'est positif et que c'est négatif ; soit
// changer les couleurs, soit un autre type de design ; explore différentes pistes »). Le vrai graphique, un dessin du
// cash-flow par piste, sur deux projections d'exemple. Réservée à l'équipe, hors menu ; A choisie le même jour,
// en dégradé, et portée à l'écran ; puis (même jour, « je n'arrive pas à faire comprendre que c'est positif ou
// négatif ; plus marquer la ligne d'abscisse ») quatre pistes de l'axe, sans vert ni rouge.

const PISTES = [
  ["Avant", "voile", "Le dessin d'avant : la courbe à la couleur système, un voile un peu vert au-dessus de 0, un peu rouge au-dessous."],
  ["1", "axe", "Le 0 devient un vrai axe, plus marqué ; ses deux côtés sont nommés en mots de client : « le bien vous verse » au-dessus, « vous complétez » au-dessous. Plus de vert ni de rouge."],
  ["2", "zone", "L'axe marqué, et tout le dessous de 0 légèrement grisé, nommé « Vous complétez de votre poche » : on voit d'un coup d'œil quand la courbe passe dans la zone."],
  ["3", "etiquettes", "L'axe marqué, et le cash-flow de la première et de la dernière année écrit au bout de la courbe (« −13 816 € / an », « +19 903 € / an ») : le point de départ et d'arrivée se lisent sans survoler."],
  ["4 (choisie, à l'écran)", "abscisse", "Les années posées sur l'axe du 0, comme un vrai axe des abscisses : ce qui est sous les années est négatif, ce qui est au-dessus est positif."],
  ["5", "etages-axe", "Le cash-flow dans son propre étage, sous le capital, avec sa propre hauteur : à côté du capital (86 000 €), un cash-flow de −13 800 € n'est qu'une bande de quelques pixels ; ici il prend toute la place de son étage, autour d'un axe du 0 marqué et nommé."],
];

export default function PlancheCashFlow() {
  const user = useUser();
  const [cle, setCle] = useState(EXEMPLES_RICHESSE[0].cle);
  const ex = EXEMPLES_RICHESSE.find((e) => e.cle === cle);
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-8 px-6 py-8 max-md:px-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="m-0 text-[24px] font-normal text-encre">Cash-flow positif ou négatif</h1>
          <p className="m-0 mt-1 text-[13.5px] text-ardoise">Cinq façons de faire comprendre qu'un cash-flow est positif ou négatif, par l'axe du 0 plutôt que par le vert et le rouge. {ex.detail}. Chiffres d'exemple.</p>
        </div>
        <div role="group" aria-label="Exemple" className="k-seg">
          {EXEMPLES_RICHESSE.map((e) => (
            <button key={e.cle} type="button" aria-pressed={cle === e.cle} onClick={() => setCle(e.cle)}>{e.nom}</button>
          ))}
        </div>
      </div>
      {PISTES.map(([lettre, variante, texte]) => (
        <div key={variante}>
          <p className="m-0 text-[15px] text-encre">{lettre === "Avant" ? "Le dessin d'avant" : `Piste ${lettre}`}</p>
          <p className="m-0 mt-0.5 max-w-[760px] text-[12.5px] text-ardoise">{texte}</p>
          <SimChartCarousel key={`${variante}-${cle}`} calculs={ex.calculs} anneeRevente={20} variante={variante} />
        </div>
      ))}
    </div>
  );
}
