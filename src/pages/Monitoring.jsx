import React, { useState } from "react";
import { Navigate } from "react-router-dom";
import { useUser } from "@/components/providers/UserProvider";
import OngletsSuivi from "@/components/OngletsSuivi";
import { FRAIS_USAGE, cleUsage, lireUsage } from "@/lib/suivi-usage-requete";
import { useQuery } from "@tanstack/react-query";
import { base44 } from "@/api/base44Client";
import SauvegardeBase from "@/components/monitoring/SauvegardeBase";
import TempsDeChargement from "@/components/monitoring/TempsDeChargement";
import { useCouleurs } from "@/components/monitoring/GraphesAppels";
import { TableauPersonnes, VueEnsemble } from "@/components/monitoring/UsagePlateforme";
import { TitrePage } from "@/components/mandataire/elements";
import { FiltresSuivi, PAGE_SUIVI } from "@/components/monitoring/DessinSuivi";
import Chargement from "@/components/ui/Chargement";

// Centre de suivi : qui utilise la plateforme, combien de temps, et sur quoi.
//
// Depuis le 19 oct. 2026 (Jules) : en tête, cinq chiffres et leur courbe, un
// grand graphique par jour, le temps par page et l'heure de la semaine ; puis
// le tableau par personne, dont chaque ligne s'ouvre sur ses sessions, page
// par page. Les colonnes IA et Actions, les outils de l'assistant et ce que
// coûte l'IA sont partis de cet écran (la page Coûts IA garde les coûts).
// Le 11 nov. 2026 (Jules), la qualité d'AK et l'historique des demandes à
// l'assistant en partent aussi, puis la Traçabilité (« Qui a fait quoi ») et
// « Quand le serveur est tombé » ;
// les demandes et le journal d'audit restent gardés en base.

const FENETRES = [
  { jours: 1, libelle: "1 jour" },
  { jours: 7, libelle: "7 jours" },
  { jours: 30, libelle: "30 jours" },
  { jours: 90, libelle: "90 jours" },
];

// L'Usage est rangé dans les Statistiques (13 déc. 2026, Jules : « mettre dedans usage et appels ») : /Suivi y mène, sauf
// à qui les Statistiques sont fermées. `integre` : le contenu seul, dans la page Statistiques.
export default function Monitoring({ integre = false }) {
  const user = useUser();
  const versStatistiques = !integre && !(user?.pages_fermees || []).includes("Statistiques");
  if (versStatistiques) return <Navigate to="/Statistiques?partie=usage" replace />;
  return <Usage integre={integre} />;
}

function Usage({ integre }) {
  const [jours, setJours] = useState(30);
  const c = useCouleurs();

  const { data, isLoading, error } = useQuery({
    queryKey: cleUsage(jours),
    queryFn: () => lireUsage(jours),
    staleTime: FRAIS_USAGE,
    placeholderData: (prev) => prev,
    refetchOnWindowFocus: true,
  });

  if (error) {
    return (
      <div className="bg-fond min-h-screen text-encre p-8">
        <p className="text-[13.5px] text-neg">{error.message || "Accès refusé."}</p>
      </div>
    );
  }

  const periode = <FiltresSuivi label="Période" valeur={jours} onChange={setJours} options={FENETRES.map((f) => [f.jours, f.libelle])} />;
  return (
    <div className={`${integre ? "" : "min-h-screen"} text-encre ${PAGE_SUIVI}`}>
      <div className={integre ? "" : "mx-auto max-w-[1500px] px-5 py-[22px] md:px-8"}>
        {integre ? <div className="mb-6 flex justify-end">{periode}</div> : <>
          <TitrePage titre="Usage de la plateforme" className="mb-3 md:!pr-[112px]" actions={periode} />
          <OngletsSuivi className="mb-4" />
        </>}

        {isLoading || !data ? (
          <Chargement taille="grand" />
        ) : (
          <div className="mb-12 flex flex-col gap-10">
            <VueEnsemble data={data} c={c} />
            <TableauPersonnes personnes={data.personnes} jours={jours} c={c} />
            <p className="m-0 -mt-6 text-[12.5px] leading-[1.6] text-ardoise">
              Une connexion : des pages ouvertes sans pause de plus de 30 minutes. Le temps sur une page va jusqu'à la page suivante ;
              sur la dernière, jusqu'au dernier signe du navigateur (il en envoie un toutes les 30 s tant que la page est visible, 30 minutes au plus),
              ou une minute quand il n'y en a pas (marqué « ~ » et en gris). Les battements existent depuis le 14 octobre 2026.
            </p>
          </div>
        )}

        <TempsDeChargement jours={jours} />

        <SauvegardeBase />
      </div>
    </div>
  );
}
