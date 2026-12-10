import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { useUser } from "@/components/providers/UserProvider";
import { createPortal } from "react-dom";
import { motion } from "framer-motion";
import { ArrowLeftRight, ChartNoAxesColumnIncreasing, Eye, SlidersHorizontal, Sparkles, TrendingUp } from "lucide-react";
import { useSuiviSimulateur } from "@/lib/suivi-simulateur";
import SimReglagesMobile from "./SimReglagesMobile";
import SimKpiRow from "./SimKpiRow";
import SimBudgetDonut from "./SimBudgetDonut";
import SimChartCarousel from "./SimChartCarousel";
import SimDataTable from "./SimDataTable";
import SimQuandRevendre from "./SimQuandRevendre";
import SimScenarios from "./SimScenarios";
import SimHypotheses from "./SimHypotheses";
import SimChatIA from "./SimChatIA";

// Le simulateur, un seul dessin partout (5 déc. 2026, Jules : « le simulateur de /Simulateur doit être exactement pareil
// dans la pré-analyse, etc. ») : celui de la page Simulateur. À gauche le rail des réglages en carte (260 px), à la hauteur
// des blocs de droite, ses réglages défilant dedans ; à droite les vues en segmenté (la pastille glisse d'une vue à
// l'autre), puis les blocs de la vue, chacun titré hors de sa carte ; le tableau annuel sur toute la largeur dessous.
// Au téléphone, le rail s'ouvre depuis la pilule du bas (SimReglagesMobile).
//
// Les vues (même jour) : Graphiques ; Revente (« quand revendre ») ; Négociation (les baisses d'avant, remises au style de
// la page, même jour) ;
// Paramètres avancés (les hypothèses du dossier, puis les réglages sans curseur).

export const VUES_SIMULATEUR = [
  // L'IA à gauche de Graphiques (5 déc. 2026, Jules) : le chat prend la place des réglages, les graphiques restent à droite.
  // Des icônes plus pleines (5 déc. 2026, Jules : « pas une étincelle pour l'IA ; un peu plus pleines, comme ma capture ») :
  // trait de 2,4 dans les pastilles.
  // L'IA en étincelles pleines (5 déc. 2026, Jules, planche de l'icône : « B »).
  { id: "ia", label: "IA", icone: Sparkles, plein: true },
  { id: "graphiques", label: "Graphiques", icone: ChartNoAxesColumnIncreasing },
  { id: "revente", label: "Revente", icone: TrendingUp },
  // Négociation : deux flèches, l'une vers l'autre (5 déc. 2026, Jules : « juste deux aiguilles »).
  { id: "scenarios", label: "Négociation", icone: ArrowLeftRight },
  { id: "avance", label: "Paramètres avancés", icone: SlidersHorizontal },
];

const DOUX = [0.22, 1, 0.36, 1];

/**
 * `parametres` : ce que reçoit calculerTableauAnnuel (apport compris) ; `calculs` : son résultat. `onChange(cle, valeur)` :
 * poser une valeur (l'année de revente, le prix négocié). `hypotheses` : les groupes de lignesHypotheses ; `avances` : les
 * réglages sans curseur. `nego` : { prixRef, niveau, onNiveau } pour la Négociation. `actions` : à droite des vues ; `bandeaux` : au-dessus des blocs. `idCadre` : distingue les
 * pastilles glissantes de deux simulateurs sur la même page. `compact` : une colonne étroite (fenêtres du projet) ; pas de
 * rail à gauche, il se déplie au-dessus des blocs quand `railOuvert`.
 */
/** Les changements de l'IA posés dans le simulateur : un réglage par son setter (« setSansCredit »), sinon `onChange`. */
function appliquerIA(patch, onChange, advanced) {
  for (const [cle, valeur] of Object.entries(patch.champs || {})) {
    const set = advanced?.[`set${cle[0].toUpperCase()}${cle.slice(1)}`];
    if (set) set(valeur); else onChange(cle, valeur);
  }
  if (patch.vacancesLocatives) advanced?.setVacancesLocatives?.(patch.vacancesLocatives);
  if (patch.travauxBailleur) advanced?.setTravauxBailleur?.(patch.travauxBailleur);
}

export default function SimulateurCadre({ rail, compact = false, railOuvert = false, vue, onVue, parametres, calculs, anneeRevente, prixBienNegocie, onChange, formatCurrency, hypotheses, avances, nego = null, advanced = null, contexteIA = null, nomProjet = null, actions = null, bandeaux = null, pied = null, idCadre = "sim", className = "", vuesADroite = false, titreAGauche = null }) {
  // Le suivi des clients (5 déc. 2026, Jules : Suivi > Simulateur et notification de l'équipe) : une session par ouverture,
  // la vue regardée ; le serveur ignore l'équipe et les sessions « en tant que ». Rien d'affiché au client.
  const user = useUser();
  const suivi = !!user && user.role !== "admin";
  const session = useRef(null);
  if (!session.current) session.current = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `s-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  // IA s'ouvre et se referme du même bouton (10 déc. 2026, Jules : « cliquer sur IA et recliquer dessus pour fermer ») :
  // le second clic rend la vue d'avant.
  const vueAvantIA = useRef("graphiques");
  if (vue && vue !== "ia") vueAvantIA.current = vue;
  const choisirVue = (id) => onVue(id === "ia" && vue === "ia" ? vueAvantIA.current : id);
  useEffect(() => {
    if (!suivi) return;
    base44.request("POST", "/api/simulateur/activite", { body: { session: session.current, type: "vue", vue, projet: nomProjet || contexteIA?.projet || contexteIA?.adresse || null } }).catch(() => {});
  }, [suivi, vue]);
  // Le pouls, les réglages changés, le départ et l'écran en direct (10 déc. 2026, src/lib/suivi-simulateur.js). `observe` :
  // les prénoms des admins qui regardent et ont choisi de prévenir le client (Paramètres > Suivi), vide sinon.
  const observe = useSuiviSimulateur({ actif: suivi, session: session.current, vue, projet: nomProjet || contexteIA?.projet || contexteIA?.adresse || null, parametres });
  const appliquer = (patch) => appliquerIA(patch, onChange, advanced);
  // Le haut du Simulateur du dossier descend au moins jusqu'au bas de la carte Location (5 déc. 2026, Jules : « on ne doit
  // pas avoir à défiler dans le panneau pour voir Champs principaux, Acquisition et Location ») : mesuré dans le rail,
  // remesuré quand il change ; au-delà, le panneau défile en lui-même.
  const defileRail = useRef(null);
  const [hautMin, setHautMin] = useState(0);
  const etire = vuesADroite && hautMin > 0 && (vue === "graphiques" || vue === "ia");
  useLayoutEffect(() => {
    const el = defileRail.current;
    if (!vuesADroite || !el) return undefined;
    const mesurer = () => {
      const carte = el.querySelector('[data-carte-section="LOCATION"]');
      if (!carte) return;
      const bas = Math.ceil(carte.getBoundingClientRect().bottom - el.getBoundingClientRect().top + el.scrollTop);
      setHautMin((h) => (Math.abs(h - bas) > 1 ? bas : h));
    };
    mesurer();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(mesurer);
    if (ro) { ro.observe(el); for (const c of el.querySelectorAll("[data-carte-section]")) ro.observe(c); }
    return () => ro?.disconnect();
  }, [vuesADroite, vue]);
  const chat = <SimChatIA parametres={parametres} appliquer={appliquer} contexte={contexteIA} session={session.current} />;
  // Sur ordinateur, l'IA est une colonne pleine hauteur à gauche, à côté de la barre, comme le chat des dossiers ; la page
  // se pousse vers la droite (html.k-chat-simulateur, index.css). Elle reste montée : le fil se retrouve en revenant sur IA.
  const ia = vue === "ia";
  useEffect(() => {
    document.documentElement.classList.toggle("k-chat-simulateur", ia);
    return () => document.documentElement.classList.remove("k-chat-simulateur");
  }, [ia]);
  const colonne = typeof document !== "undefined" && createPortal(
    <aside aria-label="IA du simulateur" aria-hidden={!ia} inert={ia ? undefined : ""}
      className={`k-colonne-chat-simulateur fixed bottom-0 top-0 z-30 hidden border-r border-trait bg-transparent transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] md:block ${ia ? "translate-x-0 opacity-100" : "pointer-events-none -translate-x-4 opacity-0"}`}
      style={{ left: "var(--k-rail-largeur, 88px)", width: "var(--k-chat-simulateur, 420px)" }}>
      <SimChatIA pleinePage parametres={parametres} appliquer={appliquer} contexte={contexteIA} session={session.current} onFermer={() => onVue(vueAvantIA.current)} />
    </aside>,
    document.body,
  );
  return (
    <div className={`${className} ${titreAGauche ? "k-sim-titre-haut" : ""}`}>
      {colonne}
      {observe.length > 0 && typeof document !== "undefined" && createPortal(
        <div role="status" className="pointer-events-none fixed bottom-5 left-1/2 z-[70] -translate-x-1/2 duration-300 animate-in fade-in slide-in-from-bottom-2 max-md:bottom-24">
          <span className="inline-flex h-9 items-center gap-2 rounded-full border border-bord-doux bg-surface-pleine px-4 text-[13.5px] text-encre shadow-[0_10px_30px_rgb(0_0_0/0.18)]">
            <Eye className="h-4 w-4 text-ardoise" />
            {observe.length > 1 ? `${observe.slice(0, -1).join(", ")} et ${observe[observe.length - 1]} regardent votre écran` : `${observe[0]} regarde votre écran`}
          </span>
        </div>,
        document.body,
      )}
      <div data-zone="listes" className="k-sim flex min-h-0 items-stretch gap-4">
        {!compact && (
          <>
            <aside aria-label="Paramètres de simulation" className="relative hidden w-[300px] flex-shrink-0 self-stretch overflow-hidden md:block" style={hautMin ? { minHeight: hautMin } : undefined}>
              {/* Un peu plus large (260 → 300 px) et sans fond ni bord (5 déc. 2026, Jules : « l'élargir légèrement, retirer le
                  fond pour voir ») ; la sous-carte des champs principaux reste. */}
              {/* Sur la vue IA, le chat à la place des réglages ; ils reviennent avec les autres vues. */}
              <div ref={defileRail} className="absolute inset-0 overflow-y-auto overscroll-contain [scrollbar-width:thin]">{rail}</div>
            </aside>
            <SimReglagesMobile>{rail}</SimReglagesMobile>
          </>
        )}

        {/* Le bas du graphique tombe au bas de la carte Location (5 déc. 2026, Jules) : la colonne de droite prend la hauteur
            du haut ; le graphique grandit pour la remplir, les blocs gardent leur écart de 16 px (une relecture : « un grand
            vide de 200 px entre le budget et les indicateurs, ça casse le rythme »). */}
        <main className={`relative flex w-0 min-w-0 flex-1 flex-col gap-4 ${etire ? "self-stretch" : "self-start"}`}>
          {/* `vuesADroite` : les vues à droite, l'état d'enregistrement à gauche (5 déc. 2026, Jules, Simulateur du dossier). */}
          <div className={`flex flex-wrap items-center justify-between gap-3 ${vuesADroite ? "flex-row-reverse" : ""}`}>
            {/* Avec le titre à gauche, les gestes (Export complet) se rangent à gauche des vues, dans le même groupe. */}
            <div className="flex min-w-0 max-w-full items-center gap-2">
            {titreAGauche && actions}
            {vuesADroite ? (
              // Des pastilles rondes, une par vue, l'icône puis le nom (5 déc. 2026, Jules, sur sa capture).
              <div role="tablist" aria-label="Vues du simulateur" className="flex max-w-full items-center gap-1.5 overflow-x-auto [scrollbar-width:none]">
                {VUES_SIMULATEUR.map((t) => {
                  const Icone = t.icone;
                  return (
                    <button key={t.id} type="button" role="tab" aria-selected={vue === t.id} onClick={() => choisirVue(t.id)} className="k-pastille-ronde">
                      <Icone strokeWidth={t.plein ? 1.6 : 2.4} fill={t.plein ? "currentColor" : "none"} />{t.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div role="tablist" aria-label="Vues du simulateur" className="k-seg k-seg--fin max-w-full overflow-x-auto [scrollbar-width:none]">
              {VUES_SIMULATEUR.map((t) => {
                const ici = vue === t.id;
                return (
                  <button key={t.id} type="button" role="tab" aria-selected={ici} onClick={() => choisirVue(t.id)}
                    className={`relative !bg-transparent ${ici ? "!text-encre" : ""}`}>
                    {ici && <motion.span layoutId={`${idCadre}-vue`} transition={{ type: "spring", stiffness: 420, damping: 40 }} className="absolute inset-0 rounded-[10px] bg-ctl" aria-hidden="true" />}
                    <span className="relative">{t.label}</span>
                  </button>
                );
              })}
            </div>
            )}
            </div>
            {/* `titreAGauche` : le titre du premier bloc sur la ligne des vues (« Budget total », 5 déc. 2026, Jules) ; le bloc
                ne répète plus le sien (`k-sim-titre-haut`, index.css). */}
            {titreAGauche ? <h2 className="m-0 px-1 font-titre text-[17px] font-medium leading-6 text-encre">{titreAGauche}</h2>
              : actions && <div className="flex items-center gap-2">{actions}</div>}

          </div>

          {vue === "ia" && <div className="overflow-hidden rounded-[24px] border border-bord-doux bg-panel md:hidden">{chat}</div>}
          {compact && railOuvert && <div className="overflow-hidden rounded-[24px] border border-bord-doux bg-panel duration-300 animate-in fade-in slide-in-from-top-2">{rail}</div>}
          {bandeaux}

          {/* La vue entre en fondu en montant de 8 px (5 déc. 2026, Jules : « entre Revente, Négociation, Paramètres, c'est brusque »). */}
          <motion.div key={vue} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: DOUX }} className={`flex max-w-full flex-col gap-4 ${etire ? "flex-1" : ""}`}>
            {(vue === "graphiques" || vue === "ia") && (
              <>
                <SimBudgetDonut calculs={calculs} prixBienNegocie={prixBienNegocie} formatCurrency={formatCurrency} fin={vuesADroite} />
                <SimKpiRow calculs={calculs} anneeRevente={anneeRevente} formatCurrency={formatCurrency} traits={vuesADroite} />
                <SimChartCarousel calculs={calculs} anneeRevente={anneeRevente} formatCurrency={formatCurrency} remplir={etire} />
              </>
            )}
            {vue === "revente" && (
              <>
                <SimKpiRow calculs={calculs} anneeRevente={anneeRevente} formatCurrency={formatCurrency} />
                <SimQuandRevendre parametres={parametres} anneeRevente={anneeRevente} onAnnee={(a) => onChange("anneeRevente", a)} />
              </>
            )}
            {vue === "scenarios" && nego && <SimScenarios params={{ ...parametres, prixBienNegocieRef: nego.prixRef }} formatCurrency={formatCurrency} selectedNiveau={nego.niveau} onSelectNiveau={nego.onNiveau} />}
            {vue === "avance" && <SimHypotheses groupes={hypotheses}>{avances}</SimHypotheses>}
          </motion.div>
        </main>
      </div>
      {/* Le tableau annuel sur toute la largeur, sous le rail et les blocs (4 déc. 2026, Jules). */}
      {vue !== "avance" && (
        <div className="mt-4 max-md:pb-24">
          <SimDataTable calculs={calculs} anneeRevente={anneeRevente} formatCurrency={formatCurrency} dureeCredit={parametres.dureeCredit} decoupe={vuesADroite} />
        </div>
      )}
      {pied}
    </div>
  );
}
