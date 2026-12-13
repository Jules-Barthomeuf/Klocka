import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Navigate, useLocation } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { base44 } from "@/api/base44Client";
import LaRue from "@/components/formation/LaRue";
import DeuxActifs from "@/components/formation/DeuxActifs";
import BailPiege from "@/components/formation/BailPiege";
import { Apercu } from "@/components/formation/Apercus";

// Se former (5 déc. 2026, Jules : « une partie de formation en immobilier commercial ; une sorte de jeu, enfin pas vraiment
// des jeux, des trucs qui les forment ; ils peuvent recommencer, ça leur permet de progresser »). Le client attend parfois
// des semaines entre deux projets : il s'entraîne ici à lire une rue, un rendement, un bail, et à choisir entre deux biens.
// Le même jour (« mets les autres exercices dont on a parlé ») : Le rendement, Deux actifs (des biens inventés) et Le bail
// piégé. La progression en tête est retirée le même jour (Jules : « enlève ça ») : le meilleur score reste sur chaque
// carte, et le pseudo se change sous le classement, en fin de partie.
// Le 13 déc. 2026 (Jules : « enlève le menu Se former ; mets les jeux de Se former dans Ressources ») : les exercices
// s'affichent dans Ressources, sous « S'entraîner » ; l'ancienne adresse /SeFormer y mène.

export const EXERCICES = [
  {
    cle: "rue", titre: "La rue", competence: "Lire un emplacement", detail: "6 manches · 5 min",
    phrase: "Une rue, un local : devinez son loyer ou le prix de ses murs.",
    Jeu: (p) => <LaRue jeu="rue" {...p} />,
  },
  {
    cle: "rendement", titre: "Le rendement", competence: "Juger un prix", detail: "6 manches · 5 min",
    phrase: "Des murs loués en vente : à quel rendement sont-ils proposés ?",
    Jeu: (p) => <LaRue jeu="rendement" {...p} />,
  },
  {
    cle: "actifs", titre: "Deux actifs", competence: "Choisir un investissement", detail: "6 duels · 8 min",
    phrase: "Deux biens face à face : lequel achèteriez-vous ?",
    Jeu: (p) => <DeuxActifs {...p} />,
  },
  {
    cle: "bail", titre: "Le bail piégé", competence: "Lire un bail", detail: "6 baux · 6 min",
    phrase: "Une clause coûte au propriétaire : trouvez-la.",
    Jeu: (p) => <BailPiege {...p} />,
  },
];

/** Les cartes des exercices, avec le meilleur score de la personne. */
export function CartesExercices({ onOuvrir }) {
  const { data } = useQuery({ queryKey: ["formation-moi"], queryFn: () => base44.request("GET", "/api/formation/moi") });
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {EXERCICES.map((x) => {
          const s = data?.progression?.[x.cle];
          const score = s?.meilleur != null && s?.sur ? Math.round((s.meilleur / s.sur) * 100) : null;
          return (
            <button key={x.cle} type="button" onClick={() => onOuvrir(x.cle)}
              className="k-card group flex flex-col p-2 text-left transition-[transform,background-color] duration-300 hover:-translate-y-0.5 hover:bg-encre/[0.03]">
              <Apercu cle={x.cle} />
              <span className="flex flex-1 flex-col px-2.5 pb-2.5 pt-3.5">
                <span className="text-[12px] uppercase tracking-[0.1em]" style={{ color: "rgb(var(--k-couleur-rgb))" }}>{x.competence}</span>
                <span className="mt-1 text-[16px] leading-6 text-encre">{x.titre}</span>
                <span className="mt-1 line-clamp-2 text-[13px] leading-[1.5] text-ardoise">{x.phrase}</span>
                <span className="mt-auto flex items-center justify-between gap-2 pt-3.5">
                  <span className="text-[12.5px] text-brume">{score != null ? <>Meilleur score <span className="text-encre">{score} %</span></> : x.detail}</span>
                  <span className="grid h-8 w-8 flex-none place-items-center rounded-full bg-ctl text-encre transition-colors duration-300 group-hover:bg-encre group-hover:text-fond">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

export default function Formation() {
  const { search } = useLocation();
  return <Navigate to={`/Ressources${search}`} replace />;
}
