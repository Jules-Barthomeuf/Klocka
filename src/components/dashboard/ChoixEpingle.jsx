import React from "react";
import { useNavigate } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { useQuery } from "@tanstack/react-query";
import { Mic } from "lucide-react";
import { appelMicro } from "@/lib/appel-micro";
import { base44 } from "@/api/base44Client";
import { AnimatePresence } from "framer-motion";
import { Colonne, usePanneauEpingle } from "@/components/dashboard/CadreEpingle";
import ListeBrouillon from "@/components/dashboard/PastilleBrouillon";
import ListeFiches from "@/components/dashboard/PastilleFiches";
import ListeAFaire from "@/components/dashboard/PastilleAFaire";

// Le sélecteur du coin (28 nov. 2026, Jules : « comme dans la carte du profil, avec les trucs Auto, Sombre ; tu recopies
// le même style ») : le dessin d'Apparence de src/components/MenuProfil.jsx, carré (rayons 10 et 7 px), le choisi en
// petite carte pervenche (Jules : « plutôt que du gris »). Depuis le 1er déc. 2026, sans bord : le fond gris arrondi des
// cartes de « À faire » (rayons 12 et 9 px), le micro en premier bouton, en `craie` comme les autres. Le fond est celui de
// la saisie du chat (`barre`), comme les cartes des trois panneaux et la carte du profil (1er déc. 2026, Jules).

export function ChoixEpingle() {
  const [choisi, choisir] = usePanneauEpingle();
  const naviguer = useNavigate();
  const actions = useQuery({ queryKey: ["fiche-dossier-mes-actions"], queryFn: () => base44.request("GET", "/api/fiche-dossier/mes-actions"), staleTime: 20_000, refetchInterval: 120_000, retry: false });
  const brouillon = useQuery({ queryKey: ["brouillon"], queryFn: () => base44.request("GET", "/api/fiche-dossier/brouillon"), staleTime: 30_000, retry: false });
  const n = (actions.data?.actions || []).length;
  const plein = String(brouillon.data?.texte || "").trim().length > 0;
  const places = [
    ["brouillon", "Notes", plein ? <span key="p" className="h-1.5 w-1.5 rounded-full bg-menthe" aria-label="pas vide" /> : null],
    ["fiches", "Fiches", null],
    ["afaire", "À faire", n ? <span key="n" className="tabular-nums" style={{ color: "rgb(var(--k-couleur-rgb))" }}>{n}</span> : null],
  ];
  return (
    // Au dessin des cartes de « À faire » (1er déc. 2026, Jules : « le même type de card, un peu à la Revolut ») : fond
    // gris arrondi, sans bord ; le choisi reste la petite carte pervenche.
    // La pilule de verre de la maquette Assistant (4 déc. 2026, Jules, Klocka-page-assistant.html) : 36 px de haut, toute
    // ronde, blanc à 7 % flouté et liseré, les mots en 14 px espacés de 22 px, le compte de « À faire » en lavande (à la Couleur depuis le 6 déc. 2026, Jules : « le petit 2 en pervenche, en couleur système »).
    // Le choisi garde un fond discret, le panneau ouvert se voit à droite.
    <div className="flex h-9 items-center gap-[14px] rounded-full bg-panel pl-1.5 pr-2.5 shadow-[inset_0_0_0_1px_var(--k-bord-doux)] backdrop-blur-[18px]" role="group" aria-label="Panneau à droite">
      {/* Le micro, premier du sélecteur, à gauche de Note (1er déc. 2026, Jules) : il ouvre l'appel du mode appel (AppelMicro). */}
      <button type="button" onClick={appelMicro} aria-label="Enregistrer un appel" title="Enregistrer un appel : la carte et la suite du mode appel"
        className="-mr-px grid h-7 w-7 flex-none place-items-center rounded-full text-encre transition-colors duration-200 hover:bg-ctl">
        <Mic className="h-[17px] w-[17px]" strokeWidth={1.7} />
      </button>
      {places.map(([v, mot, marque]) => (
        <button key={v} type="button" // « Notes » ouvre sa page entière (21 déc. 2026, Jules) ; la colonne s'ouvre depuis cette page.
          onClick={() => { if (v === "brouillon") { choisir(null); naviguer(createPageUrl("Notes")); } else choisir(choisi === v ? null : v); }} aria-pressed={choisi === v}
          className={`-mx-1 inline-flex h-7 items-center gap-[7px] rounded-full px-2 text-[14px] text-encre transition-colors duration-200 ${choisi === v ? "bg-ctl" : "hover:bg-ctl"}`}>
          {mot}{marque}
        </button>
      ))}
    </div>
  );
}

/** La colonne et l'onglet choisi ; `choisi` null la fait repartir à droite. Changer d'onglet ne la referme pas. */
export function PanneauEpingle({ choisi }) {
  const contenu = choisi === "brouillon" ? <ListeBrouillon key="brouillon" />
    : choisi === "fiches" ? <ListeFiches key="fiches" />
      : choisi === "afaire" ? <ListeAFaire key="afaire" /> : null;
  return <AnimatePresence>{contenu && <Colonne key="colonne">{contenu}</Colonne>}</AnimatePresence>;
}
