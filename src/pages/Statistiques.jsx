import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import ApercuStatistiques from "@/components/monitoring/ApercuStatistiques";
import MesStatistiques from "@/components/monitoring/MesStatistiques";
import { couleursDouces, useCouleurs } from "@/components/monitoring/GraphesAppels";
import { CarteRecordPage } from "@/components/RecordEquipe";
import AgentsFavoris from "@/components/monitoring/AgentsFavoris";
import { TitrePage } from "@/components/mandataire/elements";
import { FiltresSuivi, PAGE_SUIVI } from "@/components/monitoring/DessinSuivi";
import OngletsSuivi from "@/components/OngletsSuivi";
import { useUser } from "@/components/providers/UserProvider";
import { useSearchParams } from "react-router-dom";
import Entonnoir from "@/components/statistiques/Entonnoir";
import CercleMemoire from "@/components/memoire/CercleMemoire";
import Monitoring from "@/pages/Monitoring";
import SuiviAppels from "@/pages/SuiviAppels";

// Statistiques (20 nov. 2026, Jules : « des statistiques de fiches, par analyste, global », puis « ajoute un menu
// Statistiques ») : une entrée du menu, sous Appels. Refaite le 22 nov. 2026 d'après la maquette de Jules (« la page
// complète ») : à gauche le record (même carte que la pop-up de la semaine) et le classement commun des meilleurs agents ;
// à droite quatre chiffres, les fiches semaine par semaine, puis « Mes statistiques ». Le tableau par analyste, les
// agents et villes de la période et la liste des fiches à corriger (FichesParAnalyste) ne sont plus sur la page. Le
// classement des meilleurs agents retiré le même jour (22 nov. 2026, Jules : « enlève le truc des agents immobiliers ») ;
// MeilleursAgents.jsx et ses routes sont gardés. La carte « Vérifier le compte » retirée le 23 nov. 2026 (Jules : « ça
// marche pas, c'est pas ce que je veux ») ; l'onglet « Fiches transférées » qui l'a remplacée, retiré le même jour (Jules :
// « les mails c'est pas ceux que j'ai reçus, enlève ce module »). FichesAVerifier.jsx gardé.

const PERIODES = [[7, "7 jours"], [30, "30 jours"], [90, "90 jours"], [365, "Un an"]];

// Les statistiques avancées (13 déc. 2026, Jules : « les pourcentages de fiches qu'on reçoit, combien vont en projets ; les
// taux qu'on devrait avoir à chaque étape et où se focus d'abord ; mettre dedans usage et appels » ; « reprends ce qu'on
// a mis dans la page Statistiques, Suivi ») : quatre parties, `?partie=`. L'Entonnoir d'abord ; Fiches, la page
// d'avant ; Usage et Appels, les pages du Suivi rangées ici (/Suivi et /SuiviAppels y mènent), pour qui a le Suivi ouvert.
// Fiches d'abord (17 déc. 2026, Jules : « le truc de fiche dans Mémoire, j'adore le design ; on arrive sur Fiches et on voit
// exactement le truc ») : le cercle de la Mémoire, le même composant. L'ancienne page Fiches (record, chiffres, par analyste)
// devient « Par analyste ».
const PARTIES = [["fiches", "Fiches"], ["entonnoir", "Entonnoir"], ["analystes", "Par analyste"], ["usage", "Usage"], ["appels", "Appels"]];

// `integre` : le contenu seul, dans le Dashboard (13 déc. 2026, Jules) ; Appels y a son propre mot, il quitte les parties.
export default function Statistiques({ integre = false }) {
  const user = useUser();
  const [params, setParams] = useSearchParams();
  const suiviOuvert = !(user?.pages_fermees || []).includes("Monitoring");
  const parties = PARTIES.filter(([k]) => (suiviOuvert || (k !== "usage" && k !== "appels")) && !(integre && k === "appels"));
  const demandee = params.get("partie");
  const partie = parties.some(([k]) => k === demandee) ? demandee : "fiches";
  // Trente jours d'office pour l'entonnoir : sur une semaine, les taux ne disent presque rien.
  const [joursEntonnoir, setJoursEntonnoir] = useState(30);
  const choisir = (k) => setParams((p) => {
    const n = new URLSearchParams(p);
    if (k === "fiches") n.delete("partie"); else n.set("partie", k);
    return n;
  }, { replace: true });
  return (
    <div className={`${integre ? "" : "min-h-screen"} text-encre ${PAGE_SUIVI}`}>
      <div className={integre ? "" : "mx-auto max-w-[1500px] px-5 py-[22px] md:px-8"}>
        {!integre && <TitrePage titre="Statistiques" className="mb-3" />}
        {!integre && <OngletsSuivi className="mb-4" />}
        {/* Sur Fiches, les parties montent dans la ligne du cercle, à gauche de sa recherche et de son zoom (17 déc. 2026, Jules). */}
        {partie !== "fiches" && <div className="mb-6 flex flex-wrap items-center justify-between gap-2.5">
          <FiltresSuivi label="Les parties des statistiques" valeur={partie} onChange={choisir} options={parties} />
          {partie === "entonnoir" && <FiltresSuivi label="Période" valeur={joursEntonnoir} onChange={setJoursEntonnoir} options={PERIODES} />}
        </div>}
        {partie === "entonnoir" && <Entonnoir jours={joursEntonnoir} />}
        {partie === "fiches" && <div className="flex h-[calc(100dvh-170px)] min-h-[560px] flex-col max-md:h-auto"><CercleMemoire entete={<FiltresSuivi label="Les parties des statistiques" valeur={partie} onChange={choisir} options={parties} />} /></div>}
        {partie === "analystes" && <Fiches user={user} />}
        {partie === "usage" && <Monitoring integre />}
        {partie === "appels" && <SuiviAppels integre />}
      </div>
    </div>
  );
}

function Fiches({ user }) {
  // Sept jours d'office (24 nov. 2026, Jules : « on doit arriver sur le mode 7 jours directement »).
  const [jours, setJours] = useState(7);
  const c = useCouleurs();
  const { data } = useQuery({ queryKey: ["fiches-analystes", jours], queryFn: () => base44.request("GET", `/api/monitoring/fiches-analystes?jours=${jours}`), placeholderData: (prev) => prev, staleTime: 30_000 });
  // Une couleur par personne, la même partout sur la page (graphiques, pastilles).
  const teintes = data ? couleursDouces(data.analystes, c) : {};
  const equipe = data ? [...data.analystes].sort((x, y) => y.fiches - x.fiches || x.prenom.localeCompare(y.prenom)).map((a) => ({ email: a.email, prenom: a.prenom, teinte: teintes[a.email] })) : [];

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2.5">
        <p className="m-0 max-w-[760px] text-[13.5px] leading-[1.55] text-ardoise">Les fiches reçues par l'équipe, et ce qu'elles deviennent. Une fiche compte ses biens : un PDF de trois biens en vaut trois.</p>
        <FiltresSuivi label="Période" valeur={jours} onChange={setJours} options={PERIODES} />
      </div>
      <div className="grid grid-cols-1 items-start gap-x-12 gap-y-10 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="flex flex-col gap-10">
          <CarteRecordPage r={data?.record_analyste} />
          {/* Sous le record, les agents étoilés par l'équipe (24 nov. 2026, Jules). */}
          <AgentsFavoris jours={jours} teintes={teintes} />
        </div>
        <div className="flex min-w-0 flex-col gap-12">
          <ApercuStatistiques jours={jours} />
          {equipe.length > 0 && <MesStatistiques equipe={equipe} moi={String(user?.email || "").toLowerCase()} c={c} />}
        </div>
      </div>
    </>
  );
}
