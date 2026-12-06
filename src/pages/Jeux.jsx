import React from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import LaRue from "@/components/formation/LaRue";
import Chargement from "@/components/ui/Chargement";

// Les jeux immobiliers (26 nov. 2026, Jules : « une Street View, et on devine le prix au mètre carré de la rue pour une
// boutique ; pas des jeux chronométrés, des jeux immobiliers, des choses vraies »). Les loyers sont les lectures Equimmox
// en base, les prix les annonces de murs de l'export Equimmox (server/jeux-immo.js).
// Le 27 nov. (Jules : « à la fin, on a un leaderboard ») : La rue seule, et son classement entre les admins.
// Le 5 déc. : le même jeu que l'espace client (Se former, src/components/formation/LaRue.jsx), avec l'explication de
// chaque manche ; ici le classement reste celui de l'équipe, avec les prénoms. En dessous, les clients qui s'entraînent
// dans Se former, avec leur vrai nom (eux ne voient que des pseudos).

const EXERCICES = [["rue", "La rue"], ["rendement", "Le rendement"], ["actifs", "Deux actifs"], ["bail", "Le bail piégé"]];
const jour = (d) => (d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : "");

function ClientsQuiSEntrainent() {
  const { data, isLoading } = useQuery({ queryKey: ["formation-suivi"], queryFn: () => base44.request("GET", "/api/formation/suivi") });
  const clients = data?.clients || [];
  return (
    <section className="k-card mt-8 p-6 max-md:p-4">
      <h2 className="m-0 px-1 font-titre text-[19px] font-normal text-encre">Les clients qui s'entraînent</h2>
      <p className="m-0 mt-1 px-1 text-[13.5px] text-ardoise">Dans Se former, leur meilleur score par exercice. Entre eux, ils ne se voient que sous leur pseudo.</p>
      {isLoading ? <div className="py-6"><Chargement taille="petit" titre="Les clients arrivent" /></div>
        : !clients.length ? <p className="m-0 px-1 py-5 text-[14px] text-ardoise">Aucun client n'a encore joué.</p>
          : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <thead>
                  <tr className="text-[12px] uppercase tracking-[.12em] text-brume">
                    <th className="px-1 py-2 font-normal">Client</th>
                    {EXERCICES.map(([k, mot]) => <th key={k} className="px-1 py-2 font-normal">{mot}</th>)}
                    <th className="px-1 py-2 text-right font-normal">Dernière partie</th>
                  </tr>
                </thead>
                <tbody>
                  {clients.map((c) => (
                    <tr key={c.email} className="border-t border-trait">
                      <td className="px-1 py-3">
                        <span className="block text-[15px] text-encre">{c.nom}</span>
                        <span className="block text-[12.5px] text-brume">{c.pseudo || "Sans pseudo"}</span>
                      </td>
                      {EXERCICES.map(([k]) => {
                        const p = c.progression?.[k];
                        return (
                          <td key={k} className="px-1 py-3 text-[14px] tabular-nums">
                            {p?.parties ? <><span className="text-encre">{Math.round((p.meilleur / p.sur) * 100)} %</span><span className="ml-1.5 text-[12.5px] text-brume">{p.parties} partie{p.parties > 1 ? "s" : ""}</span></> : <span className="text-brume">–</span>}
                          </td>
                        );
                      })}
                      <td className="px-1 py-3 text-right text-[13.5px] text-ardoise">{jour(c.derniere)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
    </section>
  );
}

export default function Jeux() {
  const user = useUser();
  if (user && user.role !== "admin") return <p className="p-8 text-[14px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;
  return (
    <div className="min-h-screen px-5 py-5 text-encre md:p-8">
      <div className="mx-auto max-w-[1240px]">
        <header className="mb-8 max-w-[640px]">
          <h1 className="k-titre-page m-0 text-encre">La rue</h1>
          <p className="m-0 mt-2 text-[15px] leading-[1.6] text-ardoise">Le loyer d'une boutique et le prix des murs, sur des adresses réelles. Les clients jouent au même jeu dans Se former.</p>
        </header>
        <LaRue urlScore="/api/jeux/score" urlClassement="/api/jeux/classement" anonyme={false} />
        <ClientsQuiSEntrainent />
      </div>
    </div>
  );
}
