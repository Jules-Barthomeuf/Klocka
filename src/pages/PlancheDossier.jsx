import React, { useState } from "react";
import {
  Activity, Brain, Building2, CalendarDays, ChartColumn, Check, ChevronDown, ChevronRight, Compass, Contact, Folder, Home,
  LayoutDashboard, Lightbulb, PanelLeftClose, PanelLeftOpen, Phone, Radar, Sparkles, Wrench,
} from "lucide-react";
import { useUser } from "@/components/providers/UserProvider";
import FondHalo from "@/components/projet/FondHalo";

// La planche du dossier (1er déc. 2026, Jules), telle que la vraie page : la barre de l'application réduite à ses
// icônes (le nom dans une bulle à droite au survol, le bouton du bas l'ouvre), la bande du haut avec le titre, puis la
// barre du dossier : les étapes, et sous l'étape ouverte ses parties.
// Décisions de Jules sur cette planche : la barre du dossier à 154 px (gardée le 1er déc. 2026), la Pré-analyse étape à
// part, avant l'Analyse ; sous l'Analyse, Data Room en tête et le Simulateur en dessous, à part.
// Réservée à l'équipe, hors menu (/PlancheDossier) ; la barre de l'application est cachée ici (Layout, pagesWithoutNavbar).

const LARGEUR_BARRE_DOSSIER = 154;

// La barre de l'application, ses entrées d'équipe les plus courantes, avec les icônes de Layout.jsx.
const RAIL = [
  ["Assistant", LayoutDashboard], ["Agenda", CalendarDays], ["Projets", Building2], ["Dossiers", Folder],
  ["Prospection", Phone], ["Agents", Contact], ["Off-market", Radar], ["ALX", Compass], ["Outils", Wrench],
  ["Statistiques", ChartColumn], ["Intelligence", Brain], ["Suivi", Activity], ["Feedback", Lightbulb],
];

// Les étapes du dossier ; les parties de l'Analyse dans l'ordre de WorkflowDeal (GRILLES_ANALYSE), celles du Projet
// dans l'ordre de la page projet (AdminProjets.jsx, ONGLETS_PAGE).
const ETAPES = [
  { id: "preanalyse", titre: "Pré-analyse", faite: true },
  { id: "analyse", titre: "Analyse", groupes: [["Data Room", "Bail", "Quittances", "Copropriété", "Diagnostics", "Bien/Contexte", "Marché", "Presse"], ["Simulateur"]] },
  { id: "projet", titre: "Projet", groupes: [["Marché", "Bien", "Locataire", "Analyse du bail", "Copropriété", "Documents"]] },
  { id: "video", titre: "Vidéo" },
  { id: "offre", titre: "Offre" },
  { id: "bancaire", titre: "Dossier bancaire" },
];

/** La barre de l'application : icônes seules, le nom dans une bulle à droite au survol ; le bouton du bas l'ouvre. */
function BarreApplication({ ouverte, onBasculer }) {
  return (
    <aside className="relative z-30 flex h-full flex-none flex-col py-5 transition-[width] duration-200" style={{ width: ouverte ? 228 : 56 }}>
      <nav aria-label="Menu" className="flex flex-1 flex-col gap-1">
        {RAIL.map(([label, Icone]) => {
          const ici = label === "Dossiers";
          if (ouverte) return (
            <span key={label} className={`mx-2 flex h-9 items-center gap-2.5 rounded-[10px] px-3 ${ici ? "bg-rail-actif text-encre" : "text-ardoise hover:bg-rail-actif hover:text-encre"}`}>
              <Icone className="h-[17px] w-[17px] flex-none" strokeWidth={1.7} /><span className="truncate text-[15px]">{label}</span>
            </span>
          );
          return (
            <span key={label} className="group relative mx-auto">
              <span className={`grid h-9 w-9 place-items-center rounded-[10px] transition-colors ${ici ? "bg-rail-actif text-encre" : "text-ardoise group-hover:bg-rail-actif group-hover:text-encre"}`}>
                <Icone className="h-[17px] w-[17px]" strokeWidth={1.7} />
              </span>
              <span role="tooltip" className="pointer-events-none absolute left-full top-1/2 ml-2 -translate-y-1/2 whitespace-nowrap rounded-[8px] bg-encre px-2.5 py-1 text-[12.5px] text-fond opacity-0 shadow-[0_18px_40px_rgb(0_0_0/0.18)] transition-opacity duration-150 group-hover:opacity-100">
                {label}
              </span>
            </span>
          );
        })}
      </nav>
      <button type="button" onClick={onBasculer} aria-label={ouverte ? "Réduire le menu" : "Ouvrir le menu"} title={ouverte ? "Réduire le menu" : "Ouvrir le menu"}
        className={`grid h-9 w-9 place-items-center rounded-[10px] text-ardoise hover:bg-rail-actif hover:text-encre ${ouverte ? "ml-4" : "mx-auto"}`} style={{ background: "transparent" }}>
        {ouverte ? <PanelLeftClose className="h-4 w-4" strokeWidth={1.8} /> : <PanelLeftOpen className="h-4 w-4" strokeWidth={1.8} />}
      </button>
    </aside>
  );
}

/** La barre du dossier : les étapes, et sous l'étape ouverte, ses parties. */
function BarreDossier({ ouverte, onOuvrir, partie, onPartie }) {
  return (
    <div className="flex-none border-r border-trait pr-3" style={{ width: LARGEUR_BARRE_DOSSIER }}>
      <nav aria-label="Étapes et parties du dossier" className="sticky top-0 flex flex-col pt-2">
        {ETAPES.map((e) => {
          const estOuverte = ouverte === e.id;
          const seule = !e.groupes;
          const ici = seule && partie.etape === e.id;
          return (
            <div key={e.id} className="mb-0.5">
              <button type="button" onClick={() => onOuvrir(e)} aria-expanded={seule ? undefined : estOuverte} aria-current={ici ? "page" : undefined}
                className={`flex h-9 w-full items-center gap-2 rounded-[8px] px-2.5 text-left text-[14px] text-encre transition-colors ${ici ? "bg-rail-actif" : "hover:bg-relief"}`}
                style={ici ? undefined : { background: "transparent" }}>
                <span className="min-w-0 flex-1 truncate">{e.titre}</span>
                {e.faite && <Check className="h-3.5 w-3.5 flex-none text-menthe" strokeWidth={2} aria-label="faite" />}
                {!seule && (estOuverte ? <ChevronDown className="h-3.5 w-3.5 flex-none text-brume" /> : <ChevronRight className="h-3.5 w-3.5 flex-none text-brume" />)}
              </button>
              {!seule && estOuverte && (
                <div className="mb-2 ml-3 border-l border-trait pl-1.5">
                  {e.groupes.map((g, i) => (
                    <React.Fragment key={i}>
                      {i > 0 && <span aria-hidden="true" className="block h-3" />}
                      {g.map((p) => {
                        const choisie = partie.etape === e.id && partie.nom === p;
                        return (
                          <button key={p} type="button" onClick={() => onPartie(e.id, p)} aria-current={choisie ? "page" : undefined}
                            className={`flex h-8 w-full items-center rounded-[8px] px-2.5 text-left text-[14px] transition-colors ${choisie ? "bg-rail-actif text-encre" : "text-craie hover:bg-relief hover:text-encre"}`}
                            style={choisie ? undefined : { background: "transparent" }}>
                            <span className="min-w-0 flex-1 truncate">{p}</span>
                          </button>
                        );
                      })}
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );
}

function Contenu({ partie }) {
  const etape = ETAPES.find((e) => e.id === partie.etape);
  return (
    <div className="min-w-0 flex-1 pt-2">
      <h1 className="m-0 text-[20px] font-normal text-encre">{partie.nom || etape?.titre}</h1>
      <div className="mt-6 grid gap-3 pb-10">
        {[0, 1, 2].map((k) => (
          <div key={k} className="rounded-bloc bg-surface-pleine p-5">
            <span className="block h-3 w-1/3 rounded-full bg-relief" />
            <span className="mt-4 block h-2.5 w-4/5 rounded-full bg-relief" />
            <span className="mt-2.5 block h-2.5 w-3/5 rounded-full bg-relief" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function PlancheDossier() {
  const user = useUser();
  const [menuOuvert, setMenuOuvert] = useState(false);
  const [ouverte, setOuverte] = useState("analyse");
  const [partie, setPartie] = useState({ etape: "analyse", nom: "Data Room" });

  const ouvrirEtape = (e) => {
    if (!e.groupes) { setPartie({ etape: e.id, nom: null }); return; }
    if (ouverte === e.id) { setOuverte(null); return; }
    setOuverte(e.id);
    if (partie.etape !== e.id) setPartie({ etape: e.id, nom: e.groupes[0][0] });
  };

  const racine = typeof document !== "undefined" ? document.documentElement.dataset : {};
  const avecHalo = racine.halo === "1" && racine.theme !== "clair";
  if (user && user.role !== "admin") return <p className="p-8 text-[15px] text-ardoise">Cette page est réservée à l'équipe Klocka.</p>;

  return (
    <div className="fixed inset-0 z-[60] flex bg-fond text-encre">
      {avecHalo && <FondHalo remonte={200} />}
      <BarreApplication ouverte={menuOuvert} onBasculer={() => setMenuOuvert((o) => !o)} />
      <div className="relative z-10 flex min-w-0 flex-1 flex-col pl-6 pr-8">
        {/* La bande du haut, comme dans un vrai dossier (Analyse.jsx) : les deux icônes au bord gauche, le titre au milieu. */}
        <header className="relative flex h-20 flex-none items-center gap-1">
          <span className="grid h-9 w-9 place-items-center rounded-full text-ardoise hover:bg-rail-actif hover:text-encre" title="Tous les dossiers"><Home className="h-4 w-4" /></span>
          <span className="grid h-9 w-9 place-items-center rounded-full text-ardoise hover:bg-rail-actif hover:text-encre" title="Assistant"><Sparkles className="h-4 w-4 text-menthe" strokeWidth={1.8} /></span>
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center px-24">
            <span className="truncate text-[17px] text-encre">Murs KFC, Antibes</span>
          </div>
        </header>
        <div className="flex min-h-0 flex-1 items-stretch gap-8 overflow-y-auto">
          <BarreDossier ouverte={ouverte} onOuvrir={ouvrirEtape} partie={partie} onPartie={(etape, nom) => setPartie({ etape, nom })} />
          <Contenu partie={partie} />
        </div>
      </div>
    </div>
  );
}
