import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { ArrowRight, Check, X } from "lucide-react";
import { base44 } from "@/api/base44Client";
import { kEuros } from "@/lib/clients-commerces";
import { EtatPartie, Etiquette, FinDePartie, nf, Segments, usePartieEnvoyee } from "./commun";

// Deux actifs (5 déc. 2026, Jules : « je veux qu'on invente des actifs pour le Deux actifs, pas ceux de Klocka ») : deux
// murs inventés côte à côte, le client choisit celui qu'il achèterait, puis lit le choix de Klocka, son pourquoi et la
// leçon. Les paires vivent dans server/formation-contenus.js. 100 points pour le bon choix, 0 sinon.

const virgule = (x) => nf.format(Math.round(x * 10) / 10);
// Un montant ne se coupe pas en fin de ligne : « 30 000 € » garde ses espaces insécables.
const insecable = (t) => String(t).replace(/(\d) (\d{3})/g, "$1\u00a0$2").replace(/(\d) (€|%|m²)/g, "$1\u00a0$2");

function CarteActif({ lettre, actif, choisi, klocka, repondu, onChoisir }) {
  const bon = repondu && klocka;
  const rate = repondu && choisi && !klocka;
  return (
    <article className={`k-card flex min-w-0 flex-col p-6 transition-opacity duration-300 max-md:p-5 ${repondu && !choisi && !klocka ? "opacity-60" : ""} ${choisi ? "outline outline-1 outline-offset-[-1px] outline-encre/40" : ""}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-ctl font-titre text-[16px] text-encre">{lettre}</span>
        {bon && <span className="k-pastille inline-flex items-center gap-1.5 !text-pos"><Check className="h-3.5 w-3.5" /> Le choix de Klocka</span>}
        {rate && <span className="k-pastille inline-flex items-center gap-1.5 !text-neg"><X className="h-3.5 w-3.5" /> Votre choix</span>}
      </div>
      <h3 className="m-0 mt-4 font-titre text-[22px] font-normal leading-tight text-encre">{actif.titre}</h3>
      <p className="m-0 mt-1 text-[14px] text-ardoise">{actif.lieu}</p>
      <div className="mt-5 grid grid-cols-3 gap-3 rounded-[18px] bg-ctl px-4 py-4">
        {[["Prix", kEuros(actif.prix)], ["Loyer / an", `${nf.format(actif.loyer)} €`], ["Rendement", `${virgule(actif.rendement)} %`]].map(([k, v]) => (
          <div key={k} className="min-w-0"><Etiquette>{k}</Etiquette><p className="m-0 mt-1.5 font-titre text-[19px] tabular-nums text-encre">{v}</p></div>
        ))}
      </div>
      <dl className="m-0 mt-4 grid flex-1 content-start">
        {actif.faits.map(([k, v], i) => (
          <div key={k} className={`grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-4 py-2.5 ${i ? "border-t border-trait" : ""}`}>
            <dt className="text-[13.5px] text-ardoise">{k}</dt>
            <dd className="m-0 text-[14px] text-encre">{insecable(v)}</dd>
          </div>
        ))}
      </dl>
      {!repondu && (
        <button type="button" onClick={onChoisir} className="k-btn k-btn--verre mt-5 self-start !text-[14px]">Je choisis {lettre}</button>
      )}
    </article>
  );
}

export default function DeuxActifs({ onFinie, nombre = 6 }) {
  const [tirage, setTirage] = useState(0);
  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ["formation-partie", "actifs", tirage],
    queryFn: () => base44.request("GET", `/api/formation/partie/actifs?n=${nombre}`),
    staleTime: Infinity,
  });
  const manches = data?.manches || [];
  const [i, setI] = useState(0);
  const [choix, setChoix] = useState([]);
  const n = manches.length;
  const d = manches[i];
  const c = choix[i];
  const total = choix.reduce((s, x, k) => s + (x && manches[k] && x === manches[k].choix ? 100 : 0), 0);
  const finie = n > 0 && i >= n && choix.filter(Boolean).length === n;
  const partie = usePartieEnvoyee({ finie, tirage, jeu: "actifs", total, n, onFinie });
  const rejouer = () => { setTirage((x) => x + 1); setI(0); setChoix([]); };

  if (isError || !n) return <EtatPartie isError={isError} refetch={refetch} charge={isFetching} vide="Aucun duel à jouer pour l'instant." />;

  if (!d) {
    return (
      <FinDePartie jeu="actifs" total={total} n={n} partie={partie} onRejouer={rejouer}
        manches={manches.map((m, k) => ({
          titre: m.theme,
          sous: `${m.a.titre} ou ${m.b.titre} · ${choix[k] === m.choix ? "bon choix" : `Klocka choisit ${m.choix.toUpperCase()}`}`,
          points: choix[k] === m.choix ? 100 : 0,
        }))} />
    );
  }

  const choisir = (x) => setChoix((t) => { const u = t.slice(); u[i] = x; return u; });
  const juste = c === d.choix;

  return (
    <div className="grid gap-5">
      <section className="k-card px-7 py-6 max-md:px-5">
        <div className="flex items-center justify-between gap-3">
          <span className="k-pastille">Deux actifs</span>
          <span className="text-[13px] tabular-nums text-ardoise">Manche {i + 1} sur {n} · {total} pts</span>
        </div>
        <Segments n={n} faites={i + (c ? 1 : 0)} />
        <h2 className="m-0 mt-5 font-titre text-[26px] font-normal leading-tight tracking-[-0.01em] text-encre">Quel bien achèteriez-vous ?</h2>
        <p className="m-0 mt-1 text-[14px] text-ardoise">Deux biens inventés pour l'exercice. Lisez tout : la réponse n'est pas toujours le meilleur rendement.</p>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        {["a", "b"].map((x) => (
          <CarteActif key={x} lettre={x.toUpperCase()} actif={d[x]} choisi={c === x} klocka={d.choix === x} repondu={!!c} onChoisir={() => choisir(x)} />
        ))}
      </div>

      {c && (
        <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }} className="k-card grid gap-5 px-7 py-7 max-md:px-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <Etiquette>{d.theme}</Etiquette>
              <p className={`m-0 mt-2 font-titre text-[24px] font-normal ${juste ? "text-pos" : "text-neg"}`}>
                {juste ? "Bon choix." : `Klocka choisirait ${d.choix.toUpperCase()}.`}
              </p>
            </div>
            <p className="m-0 text-right">
              <span className="k-nombre block leading-none" style={{ fontSize: 44 }}>{juste ? 100 : 0}</span>
              <span className="text-[12.5px] text-brume">points</span>
            </p>
          </div>
          <div className="grid gap-3">
            <Etiquette>Pourquoi</Etiquette>
            <ul className="m-0 grid gap-2.5 p-0">
              {d.pourquoi.map((p) => (
                <li key={p} className="flex gap-3 text-[15px] leading-[1.55] text-encre"><span aria-hidden className="mt-[9px] h-1.5 w-1.5 flex-none rounded-full bg-encre/50" />{insecable(p)}</li>
              ))}
            </ul>
          </div>
          <div className="rounded-[18px] bg-ctl px-5 py-4">
            <Etiquette>À retenir</Etiquette>
            <p className="m-0 mt-1.5 text-[15px] leading-[1.55] text-encre">{insecable(d.lecon)}</p>
          </div>
          <button type="button" onClick={() => setI((x) => x + 1)} className="k-btn k-btn--principal justify-self-start !text-[14px]">
            {i + 1 >= n ? "Voir mon score" : "Duel suivant"} <ArrowRight className="h-4 w-4" />
          </button>
        </motion.section>
      )}
    </div>
  );
}
