import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowRight, Check, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { EtatPartie, Etiquette, FinDePartie, Segments, usePartieEnvoyee } from "./commun";

// Le bail piégé (5 déc. 2026, Jules) : quatre clauses d'un bail inventé, dont une coûte au propriétaire. Le client la
// désigne ; chaque clause dit ensuite ce qu'elle est (courante, ou le piège et pourquoi), puis la leçon. Les baux vivent
// dans server/formation-contenus.js. 100 points pour le piège trouvé, 0 sinon.

export default function BailPiege({ onFinie, nombre = 6 }) {
  const [tirage, setTirage] = useState(0);
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ["formation-partie", "bail", tirage],
    queryFn: () => base44.request("GET", `/api/formation/partie/bail?n=${nombre}`),
    staleTime: Infinity,
  });
  const manches = data?.manches || [];
  const [i, setI] = useState(0);
  const [choix, setChoix] = useState([]);
  const n = manches.length;
  const b = manches[i];
  const c = choix[i];
  const juste = (k, x) => x != null && manches[k]?.clauses[x]?.piege;
  const total = choix.reduce((s, x, k) => s + (juste(k, x) ? 100 : 0), 0);
  const finie = n > 0 && i >= n && choix.filter((x) => x != null).length === n;
  const partie = usePartieEnvoyee({ finie, tirage, jeu: "bail", total, n, onFinie });
  const rejouer = () => { setTirage((x) => x + 1); setI(0); setChoix([]); };

  if (isError || !n) return <EtatPartie isError={isError} refetch={refetch} charge={isFetching} vide="Aucun bail à lire pour l'instant." />;

  if (!b) {
    return (
      <FinDePartie jeu="bail" total={total} n={n} partie={partie} onRejouer={rejouer}
        manches={manches.map((m, k) => ({
          titre: m.titre,
          sous: juste(k, choix[k]) ? "Piège trouvé" : `Le piège : ${m.clauses.find((x) => x.piege)?.texte}`,
          points: juste(k, choix[k]) ? 100 : 0,
        }))} />
    );
  }

  const repondu = c != null;
  const trouve = repondu && b.clauses[c].piege;
  const choisir = (x) => !repondu && setChoix((t) => { const u = t.slice(); u[i] = x; return u; });

  return (
    <div className="mx-auto grid w-full max-w-[860px] gap-5">
      <section className="k-card px-7 py-6 max-md:px-5">
        <div className="flex items-center justify-between gap-3">
          <span className="k-pastille">Le bail piégé</span>
          <span className="text-[13px] tabular-nums text-ardoise">Manche {i + 1} sur {n} · {total} pts</span>
        </div>
        <Segments n={n} faites={i + (repondu ? 1 : 0)} />
        <h2 className="m-0 mt-5 font-titre text-[26px] font-normal leading-tight tracking-[-0.01em] text-encre">Quelle clause coûte au propriétaire ?</h2>
        <p className="m-0 mt-1 text-[14px] text-ardoise">Vous achetez les murs : le bail du locataire vient avec. Une seule de ces clauses vous fera perdre de l'argent.</p>
      </section>

      <section className="k-card px-7 py-7 max-md:px-5">
        <Etiquette>Extrait</Etiquette>
        <h3 className="m-0 mt-2 font-titre text-[20px] font-normal text-encre">{b.titre}</h3>
        <ol className="m-0 mt-5 grid gap-3 p-0">
          {b.clauses.map((x, k) => {
            const ici = c === k;
            const etat = !repondu ? null : x.piege ? "piege" : ici ? "rate" : "courante";
            return (
              <li key={k} className="list-none">
                <button type="button" onClick={() => choisir(k)} disabled={repondu}
                  className={`flex w-full gap-4 rounded-[18px] px-5 py-4 text-left transition-colors duration-200 ${!repondu ? "bg-ctl hover:bg-seg-on" : etat === "piege" ? "bg-pos/10" : etat === "rate" ? "bg-neg/10" : "bg-ctl opacity-70"}`}>
                  <span className={`grid h-7 w-7 flex-none place-items-center rounded-full font-titre text-[13px] ${etat === "piege" ? "bg-pos text-fond" : etat === "rate" ? "bg-neg text-fond" : "bg-encre/10 text-encre"}`}>
                    {etat === "piege" ? <Check className="h-3.5 w-3.5" /> : etat === "rate" ? <X className="h-3.5 w-3.5" /> : `${k + 1}`}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[15.5px] leading-[1.6] text-encre">« {x.texte} »</span>
                    {repondu && (
                      <span className={`mt-2 block text-[13.5px] leading-[1.55] ${etat === "piege" ? "text-encre" : "text-ardoise"}`}>
                        {x.piege ? x.explication : x.note}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </section>

      {repondu && (
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="k-card grid gap-5 px-7 py-7 max-md:px-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <p className={`m-0 font-titre text-[24px] font-normal ${trouve ? "text-pos" : "text-neg"}`}>{trouve ? "Piège trouvé." : "Ce n'était pas celle-là."}</p>
            <p className="m-0 text-right">
              <span className="k-nombre block leading-none" style={{ fontSize: 44 }}>{trouve ? 100 : 0}</span>
              <span className="text-[12.5px] text-brume">points</span>
            </p>
          </div>
          <div className="rounded-[18px] bg-ctl px-5 py-4">
            <Etiquette>À retenir</Etiquette>
            <p className="m-0 mt-1.5 text-[15px] leading-[1.55] text-encre">{b.lecon}</p>
          </div>
          <button type="button" onClick={() => setI((x) => x + 1)} className="k-btn k-btn--principal justify-self-start !text-[14px]">
            {i + 1 >= n ? "Voir mon score" : "Bail suivant"} <ArrowRight className="h-4 w-4" />
          </button>
        </motion.section>
      )}
    </div>
  );
}
