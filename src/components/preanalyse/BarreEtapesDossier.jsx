import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronRight, Sparkles } from "lucide-react";
import { LARGEUR_BARRE_DOSSIER, MARGE_BARRE_DOSSIER } from "@/lib/barre-dossier";
import { gestesBarre, publierBarre, useEtatBarre } from "@/lib/barre-dossier-etat";
import { ETAPES_MENU } from "@/lib/dossiers-architecture";

// Sans Vidéo (1er déc. 2026, Jules : « remove Vidéo dans la barre ») ; l'étape reste au menu de droite des écrans étroits.
const ETAPES = ETAPES_MENU.filter((e) => e.id !== "video");

// La barre du dossier (1er déc. 2026, Jules, planche /PlancheDossier ; à l'essai sur les dossiers de
// src/lib/barre-dossier.js) : à gauche, les étapes du dossier, et sous l'Analyse ouverte ses parties, Data Room en tête
// et le Simulateur à part, en dessous. Elle remplace le panneau des parties de l'Analyse et le menu des étapes de droite.
//
// Fixe, à droite du menu en icônes (--k-rail-largeur), au même endroit à toutes les étapes ; dessinée par le Layout, qui
// reste monté d'une page à l'autre (« il faut que ce soit smooth ») : elle ne disparaît pas entre le dossier et le projet.
// Ce qu'elle montre vient des pages (src/lib/barre-dossier-etat.js). L'étape cliquée s'allume aussitôt ; le surlignage
// glisse d'une entrée à l'autre et l'Analyse se déplie en douceur.
//
// Posée sur une carte pleine (2 déc. 2026, Jules : « la barre de nav du dossier, redesignons-la, ajoute une card
// derrière ») : k-carte-fond arrondie à 16 px, le haut à 22 px, celui des boutons de la bande de 80 px (36 px centrés : « aligné avec
// le haut du bouton Importer depuis Google Drive, tout le temps ici »), à la place du filet de droite ; à la hauteur de son
// contenu (« fit to content, pas toute la hauteur »), défilante si elle dépasse l'écran.

const RESSORT = { type: "spring", stiffness: 520, damping: 42, mass: 0.7 };
const DOUX = { duration: 0.26, ease: [0.22, 1, 0.36, 1] };

/** Le fond de l'entrée choisie : un seul, qui glisse d'une entrée à l'autre. */
const Surlignage = () => <motion.span layoutId="barre-dossier-surlignage" transition={RESSORT} className="absolute inset-0 rounded-[8px] bg-rail-actif" aria-hidden="true" />;

function Titre({ p }) {
  return (
    <span className="relative inline-flex min-w-0 flex-1 items-center gap-1.5">
      <span className="truncate">{p.titre}</span>
      {p.point && <span className={`h-2 w-2 flex-none rounded-full ${p.point === "alerte" ? "bg-alerte" : p.point === "en_cours" ? "animate-pulse bg-brume" : "bg-menthe"}`} />}
      {p.compte > 0 && <span className="flex-none rounded-full bg-menthe/15 px-1.5 text-[11px] tabular-nums text-menthe">{p.compte}</span>}
    </span>
  );
}

/** `vueParDefaut` : l'étape de la page avant qu'elle ne la dise (le Projet, sur la page des projets). */
export default function BarreEtapesDossier({ vueParDefaut = null }) {
  const { vue: vuePubliee, faites, groupes, partie, occupe, ia, iaOuverte } = useEtatBarre();
  const vue = vuePubliee || vueParDefaut;
  // L'Analyse se déplie quand on y est ; un clic sur son nom la replie.
  const [deplie, setDeplie] = useState(true);
  useEffect(() => { if (vue === "analyse") setDeplie(true); }, [vue]);

  const aller = (id) => {
    if (id === vue) return;
    publierBarre({ vue: id });
    gestesBarre.onAller?.(id);
  };
  const choisirPartie = (cle) => { publierBarre({ partie: cle }); gestesBarre.onPartie?.(cle); };

  return (
    <motion.div initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={DOUX}
      className="fixed top-0 z-30 hidden h-[100dvh] pb-3 pt-[22px] md:block"
      style={{ left: "var(--k-rail-largeur, 56px)", paddingLeft: MARGE_BARRE_DOSSIER, width: MARGE_BARRE_DOSSIER + LARGEUR_BARRE_DOSSIER, transition: "left 200ms ease" }}>
      <nav aria-label="Étapes du dossier" className="flex max-h-full flex-col overflow-y-auto rounded-[16px] k-carte-fond p-2 [scrollbar-width:none]">
        {ETAPES.map((e) => {
          const analyse = e.id === "analyse";
          const ouverte = vue === e.id;
          const depliee = analyse && ouverte && deplie && groupes.some((g) => g.length);
          // Une étape sans parties, ouverte, s'éclaire ; l'Analyse ouverte s'éclaire par sa partie (repliée : par son nom).
          const eclairee = ouverte && (!analyse || !depliee);
          return (
            <div key={e.id} className="mb-0.5">
              <button type="button" disabled={occupe} aria-expanded={analyse ? depliee : undefined} aria-current={eclairee ? "page" : undefined}
                onClick={() => {
                  if (analyse && ouverte) { setDeplie((d) => !d); return; }
                  if (analyse) setDeplie(true);
                  aller(e.id);
                }}
                className="relative flex h-9 w-full items-center gap-2 rounded-[8px] px-2.5 text-left text-[14px] text-encre transition-colors hover:bg-relief"
                style={{ background: "transparent" }}>
                {eclairee && <Surlignage />}
                <span className="relative min-w-0 flex-1 truncate">{e.label}</span>
                {faites.includes(e.id) && <Check className="relative h-3.5 w-3.5 flex-none text-menthe" strokeWidth={2} aria-label="faite" />}
                {analyse && <ChevronRight className={`relative h-3.5 w-3.5 flex-none text-brume transition-transform duration-200 ${depliee ? "rotate-90" : ""}`} />}
              </button>
              <AnimatePresence initial={false}>
                {depliee && (
                  <motion.div key="parties" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={DOUX} className="overflow-hidden">
                    <div className="mb-2 ml-3 border-l border-trait pl-1.5">
                      {groupes.filter((g) => g.length).map((g, i) => (
                        <React.Fragment key={i}>
                          {i > 0 && <span aria-hidden="true" className="block h-3" />}
                          {g.map((p) => {
                            const choisie = partie === p.cle;
                            return (
                              <button key={p.cle} type="button" onClick={() => choisirPartie(p.cle)} aria-current={choisie ? "page" : undefined}
                                className={`relative flex h-8 w-full items-center rounded-[8px] px-2.5 text-left text-[14px] transition-colors ${choisie ? "text-encre" : "text-craie hover:bg-relief hover:text-encre"}`}
                                style={{ background: "transparent" }}>
                                {choisie && <Surlignage />}
                                <Titre p={p} />
                              </button>
                            );
                          })}
                        </React.Fragment>
                      ))}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
        {/* L'onglet IA, comme dans l'ancien panneau des parties : l'assistant du dossier s'ouvre à gauche. */}
        {ia && (
          <>
            <span aria-hidden="true" className="block h-4" />
            <button type="button" onClick={() => gestesBarre.onIA?.()} aria-pressed={iaOuverte} title={iaOuverte ? "Fermer l'assistant" : "Ouvrir l'assistant"}
              className={`flex h-9 w-full items-center gap-2 rounded-[8px] px-2.5 text-left text-[14px] transition-colors ${iaOuverte ? "bg-rail-actif text-encre" : "text-craie hover:bg-relief hover:text-encre"}`}
              style={iaOuverte ? undefined : { background: "transparent" }}>
              <Sparkles className="h-4 w-4 flex-none text-menthe" strokeWidth={1.8} /><span className="min-w-0 flex-1 truncate">IA</span>
            </button>
          </>
        )}
      </nav>
    </motion.div>
  );
}
