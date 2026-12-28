import React from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, PanelLeft, Sparkles } from "lucide-react";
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

// À la maquette Pré-analyse (4 déc. 2026, Jules, capture : « exactement ce que je veux ») : la carte de verre de 22 px de
// rayon, le bouton qui la replie en haut à droite ; les étapes en 15 px sur 40 px, celle qui est ouverte en gras sur fond
// `ctl` avec sa coche ; « En cours » en `ardoise` à droite de l'étape où en est le dossier ; les parties de l'Analyse en
// 14 px `ardoise`, sous un filet, sans écart entre les groupes, leur compte écrit (« 16 clauses ») ; un filet, puis IA.
// `dansLaPage` : posée dans le dossier, sous son en-tête (Analyse.jsx), collante ; sans, fixe à droite du menu (le projet).

const RESSORT = { type: "spring", stiffness: 520, damping: 42, mass: 0.7 };
const DOUX = { duration: 0.26, ease: [0.22, 1, 0.36, 1] };
// Ouvrir et fermer les étapes (7 déc. 2026, Jules : « fais plus doux, c'est brusque ») : un départ lent et une arrivée posée.
const glisse = (quoi) => `${quoi} 620ms cubic-bezier(0.45, 0.05, 0.15, 1)`;
const CLE_REPLIE = "klocka.etapes-dossier.replie";

/** Le fond de l'entrée choisie : un seul, qui glisse d'une entrée à l'autre. */
const Surlignage = ({ arrondi = "rounded-[12px]" }) => <motion.span layoutId="barre-dossier-surlignage" transition={RESSORT} className={`absolute inset-0 ${arrondi} bg-ctl`} aria-hidden="true" />;

/** Pure : le compte d'une partie, écrit (« 16 clauses » au Bail, « 3 à voir » ailleurs). */
export function compteEcrit(cle, n) {
  if (!(n > 0)) return null;
  return cle === "bail" ? `${n} clause${n > 1 ? "s" : ""}` : `${n} à voir`;
}

function Titre({ p }) {
  const compte = compteEcrit(p.cle, p.compte);
  return (
    <span className="relative flex min-w-0 flex-1 items-center gap-2" title={compte || undefined}>
      <span className="truncate">{p.titre}</span>
      {p.point && <span title="Point à regarder" className={`h-[7px] w-[7px] flex-none rounded-full ${p.point === "alerte" ? "bg-alerte" : p.point === "en_cours" ? "animate-pulse bg-brume" : "bg-alerte"}`} />}
      {/* Plus de compte (« 14 clauses », « 7 à voir ») à côté des parties (5 déc. 2026, Jules) : il reste au survol. */}
    </span>
  );
}

/**
 * Le repère d'une étape, sur le fil (5 déc. 2026, Jules : « redesigne la navbar des dossiers, plus à gauche, mieux ») :
 * faite, un rond `encre` et sa coche ; celle où en est le dossier, un anneau et son point dans la couleur système ;
 * les autres, un anneau gris.
 */
function Repere({ faite, enCours }) {
  if (faite) return <span className="relative z-[1] grid h-[18px] w-[18px] flex-none place-items-center rounded-full bg-encre text-fond"><Check className="h-[11px] w-[11px]" strokeWidth={3} aria-label="faite" /></span>;
  if (enCours) return <span className="relative z-[1] grid h-[18px] w-[18px] flex-none place-items-center rounded-full bg-fond" style={{ boxShadow: "inset 0 0 0 1.5px rgb(var(--k-couleur-rgb))" }}><span className="h-1.5 w-1.5 rounded-full" style={{ background: "rgb(var(--k-couleur-rgb))" }} /></span>;
  return <span className="relative z-[1] h-[18px] w-[18px] flex-none rounded-full border-[1.5px] border-brume bg-fond" />;
}

function lireReplie() { try { return localStorage.getItem(CLE_REPLIE) === "1"; } catch { return false; } }

// Le bouton qui replie les étapes posées dans la page est en haut de la barre, ouverte ou fermée (28 déc. 2026, Jules) ; au pied du 14 au 28 déc. (avant : à droite
// du titre, 5 déc.) ; BoutonEtapes reste exporté, plus monté. L'état se partage ici.
// Sur le Simulateur, les étapes se replient d'office (5 déc. 2026, Jules : « le simulateur ne prend pas toute la place ; un
// séparateur, une fine ligne verticale à droite de la barre de navigation, qui court tout le long, et juste à droite le
// simulateur ») ; le bouton du titre les rouvre le temps de la visite (`ouvertesSimu`), sans toucher au choix gardé.
const etapes = { replie: lireReplie(), posees: 0, ouvertesSimu: false, surSimu: false };
const abonnes = new Set();
const prevenir = () => abonnes.forEach((f) => f());
const sAbonner = (f) => { abonnes.add(f); return () => abonnes.delete(f); };
function basculerEtapes() {
  if (etapes.surSimu) { etapes.ouvertesSimu = !etapes.ouvertesSimu; prevenir(); return; }
  etapes.replie = !etapes.replie;
  try { localStorage.setItem(CLE_REPLIE, etapes.replie ? "1" : "0"); } catch { /* sans mémoire */ }
  prevenir();
}
const repliees = () => (etapes.surSimu ? !etapes.ouvertesSimu : etapes.replie);
const useEtapes = () => React.useSyncExternalStore(sAbonner, () => `${etapes.replie ? 1 : 0}:${etapes.posees}:${etapes.surSimu ? 1 : 0}:${etapes.ouvertesSimu ? 1 : 0}`);

// Les étapes fixes (projet d'un dossier) sont-elles repliées ? Le Layout rend alors leur place à la page (15 déc. 2026,
// Jules : « quand on ferme la barre de navigation du dossier, ça doit mettre le reste à la place »).
export function useEtapesRepliees() { useEtapes(); return etapes.replie; }
export const LARGEUR_BARRE_REPLIEE = 72;

/** Le bouton des étapes, à côté du titre de la page (WorkflowDeal). */
export function BoutonEtapes() {
  useEtapes();
  if (!etapes.posees) return null;
  return (
    <button type="button" onClick={basculerEtapes} aria-label={repliees() ? "Ouvrir les étapes" : "Fermer les étapes"} title={repliees() ? "Ouvrir les étapes" : "Fermer les étapes"}
      className="hidden h-8 w-8 flex-none place-items-center rounded-[10px] text-ardoise transition-colors hover:bg-ctl hover:text-encre md:grid" style={{ background: "transparent" }}>
      <PanelLeft className="h-4 w-4" strokeWidth={1.7} />
    </button>
  );
}

/** `vueParDefaut` : l'étape de la page avant qu'elle ne la dise (le Projet, sur la page des projets). */
// `flottante` : ouverte par le rond de l'Offre (5 déc. 2026, Jules : « dans l'Offre, plus la barre de navigation du dossier,
// juste un rond en haut à gauche qui l'ouvre ») : toujours dépliée, sur un fond plein ; son bouton du haut la ferme (`onFermer`).
export default function BarreEtapesDossier({ vueParDefaut = null, dansLaPage = false, flottante = false, onFermer = null }) {
  const { vue: vuePubliee, faites, groupes, partie, occupe, ia, iaOuverte } = useEtatBarre();
  const vue = vuePubliee || vueParDefaut;
  useEtapes();
  const posee = dansLaPage && !flottante;
  React.useEffect(() => {
    if (!posee) return undefined;
    etapes.posees += 1; prevenir();
    return () => { etapes.posees -= 1; prevenir(); };
  }, [posee]);
  // L'étape Simulateur : repliées d'office, rouvertes au bouton du titre ; on en sort, elles reprennent le choix gardé.
  const surSimu = posee && vue === "analyse" && partie === "simulateur";
  React.useEffect(() => {
    if (etapes.surSimu === surSimu) return;
    etapes.surSimu = surSimu;
    etapes.ouvertesSimu = false;
    prevenir();
  }, [surSimu]);
  const replie = flottante ? false : posee && surSimu ? !etapes.ouvertesSimu : etapes.replie;
  const basculer = () => (flottante ? onFermer?.() : basculerEtapes());
  // L'Analyse reste toujours dépliée, à toutes les étapes, et ne se replie nulle part (2 déc. 2026, Jules : « laisse
  // toujours ouverte la partie Analyse, on ne peut la fermer nulle part ; dans Projet, on la voit quand même »).
  const aller = (id) => {
    if (id === vue) return;
    publierBarre({ vue: id });
    gestesBarre.onAller?.(id);
  };
  // Une partie choisie depuis une autre étape mène à l'Analyse, sur cette partie.
  const choisirPartie = (cle) => { publierBarre({ partie: cle, vue: "analyse" }); gestesBarre.onPartie?.(cle); };
  // L'étape où en est le dossier : la première qui n'est pas faite.
  const enCours = ETAPES.find((e) => !faites.includes(e.id))?.id || null;

  const carte = (
    <nav aria-label="Étapes du dossier" style={{ transition: glisse("width") }} className={`flex max-h-full flex-col gap-0.5 overflow-y-auto overflow-x-hidden motion-reduce:!transition-none [scrollbar-width:none] ${flottante ? "rounded-[22px] bg-panel-solid p-2 shadow-[inset_0_0_0_1px_var(--k-bord-doux),0_18px_44px_rgb(0_0_0/0.45)] backdrop-blur-[18px]" : ""} ${replie ? (posee ? "w-0" : "w-10") : "w-[200px]"}`}>
      {/* Sans carte (5 déc. 2026, Jules) : les étapes posées sur la page, en fil ; le bouton qui les replie en tête, à gauche. */}
      {!posee && <div className={`flex pb-2 ${flottante ? "justify-end" : "justify-start"}`}>
        <button type="button" onClick={basculer} aria-label={replie ? "Ouvrir les étapes" : "Fermer les étapes"} title={replie ? "Ouvrir les étapes" : "Fermer les étapes"}
          className="grid h-8 w-8 place-items-center rounded-[10px] text-ardoise transition-colors hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
          <PanelLeft className="h-4 w-4" strokeWidth={1.7} />
        </button>
      </div>}
      {/* Replié, le contenu reste posé à sa largeur et s'efface en fondu pendant que la carte se resserre (5 déc. 2026,
          Jules : « tout doit être soft ») : rien ne se replie ligne à ligne. */}
      <div style={{ transition: glisse("grid-template-rows") }} className={`grid motion-reduce:!transition-none ${replie && !posee ? "grid-rows-[0fr]" : "grid-rows-[1fr]"}`}>
      <div className={`flex min-h-0 w-[184px] flex-col gap-0.5 overflow-hidden transition-opacity ${replie ? "pointer-events-none opacity-0 duration-300" : "opacity-100 delay-200 duration-500"}`} aria-hidden={replie} inert={replie ? "" : undefined}>
      {ETAPES.map((e) => {
        const analyse = e.id === "analyse";
        const ouverte = vue === e.id;
        const depliee = analyse && groupes.some((g) => g.length);
        // Une étape sans parties, ouverte, s'éclaire ; l'Analyse ouverte s'éclaire par sa partie (sans parties : par son nom).
        const eclairee = ouverte && (!analyse || !depliee);
        return (
          <div key={e.id} className="relative">
            {/* Le fil qui relie les repères, jusqu'à l'étape suivante (parties de l'Analyse comprises). */}
            {e.id !== ETAPES[ETAPES.length - 1].id && <span aria-hidden className="k-fil-etapes absolute bottom-[-2px] left-[20px] top-[29px] w-px bg-trait" />}
            <button type="button" data-etape={e.id} disabled={occupe} aria-current={eclairee ? "page" : undefined} onClick={() => aller(e.id)}
              className={`relative flex h-10 w-full items-center gap-3 rounded-[12px] px-[11px] text-left text-[15px] transition-colors hover:bg-ctl ${eclairee ? "font-semibold text-encre" : ouverte ? "text-encre" : "text-craie hover:text-encre"}`}
              style={{ background: "transparent" }}>
              {eclairee && <Surlignage />}
              <Repere faite={faites.includes(e.id)} enCours={enCours === e.id} />
              <span className="relative min-w-0 flex-1 truncate">{e.label}</span>
              {enCours === e.id && !faites.includes(e.id) && <span className="relative flex-none text-[12px] font-normal text-ardoise">En cours</span>}
            </button>
            <AnimatePresence initial={false}>
              {depliee && (
                <motion.div key="parties" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={DOUX} className="overflow-hidden">
                  <div className="mb-1.5 ml-[29px] mt-0.5">
                    {groupes.filter((g) => g.length).flat().map((p) => {
                      // La partie s'éclaire quand on est dans l'Analyse ; ailleurs, la liste reste là, sans choix.
                      const choisie = vue === "analyse" && partie === p.cle;
                      return (
                        <button key={p.cle} type="button" data-partie={p.cle} onClick={() => choisirPartie(p.cle)} aria-current={choisie ? "page" : undefined}
                          className={`relative flex h-[34px] w-full items-center rounded-[10px] pl-3 pr-2.5 text-left text-[14px] transition-colors ${choisie ? "font-semibold text-encre" : "text-ardoise hover:bg-ctl hover:text-encre"}`}
                          style={{ background: "transparent" }}>
                          {choisie && <Surlignage arrondi="rounded-[10px]" />}
                          <Titre p={p} />
                        </button>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
      {/* L'onglet IA, après un filet : l'assistant du dossier s'ouvre à gauche. */}
      {ia && (
        <>
          <span aria-hidden="true" className="mx-2 my-1.5 block h-px bg-trait" />
          <button type="button" onClick={() => gestesBarre.onIA?.()} aria-pressed={iaOuverte} title={iaOuverte ? "Fermer l'assistant" : "Ouvrir l'assistant"}
            className={`flex h-10 w-full items-center gap-3 rounded-[12px] px-[11px] text-left text-[15px] text-encre transition-colors hover:bg-ctl ${iaOuverte ? "bg-ctl font-semibold" : ""}`}
            style={iaOuverte ? undefined : { background: "transparent" }}>
            <span className="grid h-[18px] w-[18px] flex-none place-items-center" style={{ color: "rgb(var(--k-couleur-rgb))" }}><Sparkles className="h-4 w-4" strokeWidth={1.8} /></span>
            <span className="min-w-0 flex-1 truncate">IA</span>
          </button>
        </>
      )}
      </div>
      </div>
    </nav>
  );

  if (flottante) return carte;
  if (dansLaPage) {
    return (
      <>
      {/* Repliées, les étapes ne gardent plus de place : leur largeur va à zéro et la marge reprend l'écart du flex (gap-8).
          Jamais retirées de la page (7 déc. 2026, Jules : « dans le simulateur, quand on ouvre la navigation, c'est
          brusque ») : la colonne s'ouvre, son contenu arrive et la page se décale, dans le même mouvement. */}
      {/* Plus de filet vertical sur le Simulateur (6 déc. 2026, Jules : « enlève la ligne » ; il passait sur les cartes). */}
      {/* Le bouton qui ferme ou ouvre les étapes est dans la barre, en bas (14 déc. 2026, Jules : « intégré dans cette
          barre ; là c'est dans la partie du haut de la page, je veux que ce soit en bas ») : la barre court sur la hauteur
          de l'écran, les étapes en haut, le bouton au pied ; fermée, seul le bouton reste, en haut de la même colonne, à
          gauche du titre de la page (16 déc. 2026, Jules : « mets l'icône du bas en haut, à gauche de Travaux »). */}
      <motion.aside initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={DOUX}
        className="sticky top-0 z-20 hidden h-[calc(100dvh-110px)] flex-none flex-col self-start pb-2 md:flex">
        <div className="flex min-h-0 flex-1 flex-col">{carte}</div>
        <button type="button" onClick={basculer} aria-label={replie ? "Ouvrir les étapes" : "Fermer les étapes"} title={replie ? "Ouvrir les étapes" : "Fermer les étapes"}
          className="order-first mb-2 grid h-8 w-8 flex-none place-items-center rounded-[10px] text-ardoise transition-colors hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
          <PanelLeft className="h-4 w-4" strokeWidth={1.7} />
        </button>
      </motion.aside>
      </>
    );
  }
  return (
    <motion.div initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={DOUX}
      className="fixed top-0 z-30 hidden h-[100dvh] pb-3 pt-[22px] md:block"
      style={{ left: "var(--k-rail-largeur, 56px)", paddingLeft: MARGE_BARRE_DOSSIER, width: replie ? LARGEUR_BARRE_REPLIEE : MARGE_BARRE_DOSSIER + LARGEUR_BARRE_DOSSIER, transition: "left 500ms cubic-bezier(0.22, 1, 0.36, 1), width 500ms cubic-bezier(0.22, 1, 0.36, 1)" }}>
      {carte}
    </motion.div>
  );
}
