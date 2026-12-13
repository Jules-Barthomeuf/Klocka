import React from "react";
import { Link, useLocation } from "react-router-dom";
import { prechargerAuSurvol } from "@/lib/precharger";

// Suivi : une seule entrée dans le menu, quatre pages derrière (les Appels
// depuis le 9 oct. 2026 : l'usage de la Prospection, des Relances et du Rappel ; les Mandataires, le même jour).
//
// L'usage de la plateforme et ce que coûte chaque geste répondent à la même
// question — qu'est-ce qui tourne, et à quel prix. Deux lignes dans la barre
// latérale les séparaient sans raison ; elles se lisent l'une après l'autre.

// Usage et Appels rangés dans Statistiques (13 déc. 2026, Jules : « mettre dedans usage et appels ») : leurs onglets
// partent, leurs adresses mènent à Statistiques, qui passe en tête.
const PAGES = [
  { to: "/Statistiques", page: "Statistiques", mot: "Statistiques" },
  // L'extension (29 nov. 2026, Jules) : adoption, qualité (les pouces), impact.
  { to: "/SuiviExtension", page: "SuiviExtension", mot: "Extension" },
  // Statistiques, sortie de la carte du profil (3 déc. 2026, Jules : « Statistiques mets dans Suivi ») : en tête ci-dessus.
  // Les clients sur le simulateur, en direct, et leurs questions à l'IA (5 déc. 2026, Jules : « une mine d'or »).
  // Clients (10 déc. 2026, Jules) : toute la plateforme, plus seulement le simulateur ; la page garde son adresse.
  { to: "/SuiviSimulateur", page: "SuiviSimulateur", mot: "Clients" },
  // La part des réponses d'une IA qui citent Klocka (8 déc. 2026, Jules : « un module AEO, dans Suivi »).
  { to: "/SuiviAeo", page: "SuiviAeo", mot: "AEO" },
  // Réunion et Corrections retirées le 25 nov. 2026 (Jules : « dans Suivi, enlève Corrections ; Réunion, je veux qu'elle
  // soit dans le mode Enregistrement de l'assistant ») : la Réunion s'ouvre depuis « Mode » dans le chat de l'Assistant ;
  // les deux pages restent à leur adresse.
  // Mandataires, Chat et Assistant KPartners retirés des onglets le 6 nov. 2026 (Jules), comme Coûts IA et Agent testeur
  // le 16 oct. ; leurs pages restent à leur adresse.
];

export default function OngletsSuivi({ className = "" }) {
  const { pathname } = useLocation();
  // Sous le titre, centrés, en pilules comme les sections de Paramètres (15 nov. 2026, Jules : posés au-dessus du titre,
  // ils passaient sous lui, que la page cale à hauteur du logo ; « Usage, Appels, Réunion, Corrections au milieu »).
  // En pastilles rondes séparées (6 déc. 2026, Jules : « toute la partie Suivi au design du simulateur ») : celles de
  // Graphiques / Revente / Négociation, 6 px d'écart, la page ouverte sur `seg-on`.
  return (
    <nav aria-label="Pages du Suivi" className={`flex justify-center ${className}`}>
      <div className="inline-flex max-w-full gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {PAGES.map((p) => {
          const actif = pathname.toLowerCase() === p.to.toLowerCase();
          return (
            <Link
              key={p.to}
              to={p.to}
              aria-current={actif ? "page" : undefined}
              onMouseEnter={() => prechargerAuSurvol(p.page)}
              onFocus={() => prechargerAuSurvol(p.page)}
              className={`k-pastille-ronde k-pastille-ronde--texte flex-none no-underline max-md:h-10 ${actif ? "bg-seg-on" : ""}`}
            >
              {p.mot}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
