import React, { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight } from "lucide-react";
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

const EXERCICES = [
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

function Accueil({ onOuvrir }) {
  const { data } = useQuery({ queryKey: ["formation-moi"], queryFn: () => base44.request("GET", "/api/formation/moi") });
  return (
    <>
      <h2 className="k-section-titre mb-4">Exercices</h2>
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
  const [params, setParams] = useSearchParams();
  const ouvert = EXERCICES.find((x) => x.cle === params.get("exercice")) || null;
  const qc = useQueryClient();
  const ouvrir = (cle) => setParams((p) => { const n = new URLSearchParams(p); if (cle) n.set("exercice", cle); else n.delete("exercice"); return n; });
  const finie = useCallback(() => qc.invalidateQueries({ queryKey: ["formation-moi"] }), [qc]);

  return (
    <div className="min-h-screen px-5 py-5 text-encre md:p-8">
      <div className="mx-auto max-w-[1240px]">
        {ouvert ? (
          <>
            <div className="mb-6 flex flex-wrap items-center gap-4">
              <button type="button" onClick={() => ouvrir(null)} aria-label="Retour à Se former" className="k-btn k-btn--verre k-btn--rond"><ArrowLeft className="h-4 w-4" /></button>
              <h1 className="k-titre-page m-0 text-encre">{ouvert.titre}</h1>
            </div>
            <ouvert.Jeu key={ouvert.cle} onFinie={finie} />
          </>
        ) : (
          <>
            <h1 className="k-titre-page m-0 mb-8 text-encre md:mb-10">Se former</h1>
            <Accueil onOuvrir={ouvrir} />
          </>
        )}
      </div>
    </div>
  );
}
