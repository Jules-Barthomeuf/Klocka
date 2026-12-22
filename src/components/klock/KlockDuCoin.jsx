import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Plus, Settings, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { Klock, KlockBulle } from "./Klock";
import FeedbackKlock, { enregistrerRemarque, useThemeApp } from "./FeedbackKlock";
import { useUser } from "@/components/providers/UserProvider";
import ReglagesKlock from "./ReglagesKlock";
import { useTailleKlock } from "@/lib/taille-klock";

// Le chat est lourd : il ne se charge qu'à la première ouverture.
const ChatDashboard = lazy(() => import("@/components/dashboard/ChatDashboard"));

// Le petit Klock du coin (19 déc. 2026, Jules : « une petite Klock de feedback en bas à droite, pour les admins sauf
// Paul ; on passe la souris ou on clique, et ça ouvre le feedback comme dans la page, sans quitter celle où on est »).
// Depuis le 21 déc. 2026 (oui de Jules), on lui parle de là, au clavier ou au micro, sur toutes les pages : la fenêtre
// s'ouvre sur la conversation, et « Signaler un problème » garde le Feedback à côté (FeedbackKlock, la même remarque que
// sur la page, avec la page où l'on est). Le chat est celui du Dashboard (`cible="coin"`) : il laisse de côté ce que la
// page envoie à son propre chat.
//
// La roue, à droite du « + » de « Parler à Klock » (21 déc. 2026, Jules) : la taille du Klock du coin, et sa voix.
// Tout passe en douceur (même jour, Jules : « soft et doux ») : la fenêtre s'ouvre et se ferme en fondu, une partie
// s'efface pendant que l'autre arrive, et la hauteur suit (`k-coin`, `k-coin-partie` dans index.css).
//
// Un seul endroit (22 déc. 2026, demande de Nora, oui de Jules : « que ce soit un endroit, réunis les deux trucs ») :
// plus d'onglets, on écrit à Klock. Un message qui ressemble à un problème, Klock propose de l'envoyer à l'équipe
// (`signaler` du chat) ; le petit bouton « Signaler », en haut, garde le Feedback complet (capture, précisions).
//
// Le survol ouvre, et la souris qui s'en va referme, sauf si l'on a commencé : un clic, une touche, ou du texte, et la
// fenêtre reste jusqu'à la croix, Échap ou un clic à côté. Fermée, elle reste montée : la conversation et le texte en
// cours sont gardés, de page en page.

const GRACE_MS = 300;
const ENTETE = 50; // l'en-tête et les filets de la fenêtre

/** Une partie de la fenêtre : toujours posée au même endroit, visible ou effacée. `onHauteur` : sa hauteur naturelle. */
function Partie({ active, hauteur, onHauteur, className = "", children }) {
  const contenu = useRef(null);
  useEffect(() => {
    if (!onHauteur || !contenu.current) return undefined;
    const obs = new ResizeObserver(([e]) => onHauteur(e.target.offsetHeight));
    obs.observe(contenu.current);
    return () => obs.disconnect();
  }, [onHauteur]);
  return (
    <div data-active={active} aria-hidden={!active} className={`k-coin-partie absolute inset-x-0 top-0 ${onHauteur ? "overflow-y-auto" : ""} ${className}`} style={onHauteur ? { maxHeight: hauteur } : { height: hauteur }}>
      {onHauteur ? <div ref={contenu}>{children}</div> : children}
    </div>
  );
}

/** « Parler à Klock » tant que la conversation est vide, au dessin de « Signaler un problème » (22 déc. 2026, Jules) : sa
 *  phrase dans la bulle, et Klock debout sur la saisie (même taille, ses pieds passent derrière la carte). */
function KlockQuiAttend({ theme, actif }) {
  return (
    // `overflow-hidden` : le bas de Klock est coupé au ras de la saisie (ses pieds « derrière » la carte), sans faire défiler.
    <div className="flex h-full flex-col items-center justify-end overflow-hidden">
      <KlockBulle mot="Dis-moi ce qu'il te faut, à l'écrit ou au micro." theme={theme} />
      <div style={{ margin: "8px 0 -21px" }}>
        <Klock action="pret" theme={theme} taille={170} suitLaSouris={actif} />
      </div>
    </div>
  );
}

export default function KlockDuCoin() {
  const qc = useQueryClient();
  const user = useUser();
  const signaler = useCallback(async (texte) => {
    await enregistrerRemarque({ texte, user });
    qc.invalidateQueries({ queryKey: ["all-suggestions"] });
  }, [user, qc]);
  const theme = useThemeApp();
  const [taille] = useTailleKlock();
  const [ouvert, setOuvert] = useState(false);
  const [monte, setMonte] = useState(false);
  const [tenu, setTenu] = useState(false);
  const [onglet, setOnglet] = useState("parler");
  const [roue, setRoue] = useState(false); // les réglages, par-dessus « Parler à Klock »
  const vue = onglet === "parler" && roue ? "regler" : onglet;
  const [reglerVu, setReglerVu] = useState(false);
  const [hauteurs, setHauteurs] = useState({ signaler: 0, regler: 0 });
  const mesurerSignaler = useCallback((h) => setHauteurs((x) => ({ ...x, signaler: h })), []);
  const mesurerRegler = useCallback((h) => setHauteurs((x) => ({ ...x, regler: h })), []);
  const [conversation, setConversation] = useState(0); // « Nouvelle conversation » en ouvre une neuve
  const zone = useRef(null);
  const dedans = useRef(false);
  const fermeture = useRef(0);

  // Seul dans le coin depuis le 20 déc. 2026 : la bulle de l'assistant n'y est plus.
  const bas = 20;
  const hauteurMax = "100vh - 56px"; // Klock rentré dans la fenêtre : 20 px d'air en haut comme en bas, et l'écart
  const partieMax = `calc(${hauteurMax} - ${ENTETE}px)`;
  // « Parler à Klock » prend exactement la hauteur de « Signaler un problème » (22 déc. 2026, Jules : « reprends exactement
  // la même taille ») : la partie Signaler est montée d'office, cachée, pour être mesurée ; 380 px le temps de la mesure.
  const hauteurParler = `min(${(hauteurs.signaler || 380) + ENTETE}px, ${hauteurMax})`;

  const ouvrir = (garder = false) => {
    clearTimeout(fermeture.current);
    setMonte(true);
    setOuvert(true);
    if (garder) setTenu(true);
  };
  const fermer = () => { clearTimeout(fermeture.current); setOuvert(false); setTenu(false); };
  const quitter = () => {
    if (tenu) return;
    fermeture.current = window.setTimeout(() => setOuvert(false), GRACE_MS);
  };
  const choisir = (v) => { setOnglet(v); setRoue(false); };

  useEffect(() => () => clearTimeout(fermeture.current), []);
  // La conversation qu'on ne voit plus se tait et coupe le micro.
  const parle = ouvert && vue === "parler";
  useEffect(() => { if (monte && !parle) window.dispatchEvent(new CustomEvent("klocka:coin-ferme")); }, [monte, parle]);
  useEffect(() => {
    if (!ouvert) return;
    const touche = (e) => { if (e.key === "Escape" && !e.defaultPrevented) fermer(); };
    // Un menu ou une fenêtre ouverts depuis la conversation sont posés ailleurs dans la page : `dedans` les reconnaît.
    const clic = (e) => {
      const dansLaFenetre = dedans.current || zone.current?.contains(e.target);
      dedans.current = false;
      if (tenu && !dansLaFenetre) fermer();
    };
    window.addEventListener("keydown", touche);
    window.addEventListener("mousedown", clic);
    return () => { window.removeEventListener("keydown", touche); window.removeEventListener("mousedown", clic); };
  }, [ouvert, tenu]);

  const ROND = "grid h-8 w-8 place-items-center rounded-full text-ardoise hover:bg-encre/[0.08] hover:text-encre";
  return (
    <div ref={zone} className="k-coin-zone pointer-events-none fixed right-5 z-[45] flex flex-col items-end print:hidden max-md:hidden" style={{ bottom: bas }}
      onMouseEnter={() => ouvrir()} onMouseLeave={quitter}>
      {monte && (
        <section
          aria-label="Klock"
          data-ouvert={ouvert}
          aria-hidden={!ouvert}
          onMouseDown={() => { dedans.current = true; setTenu(true); }}
          onKeyDown={(e) => { if (e.key !== "Escape") setTenu(true); }}
          className={"k-coin relative flex w-[520px] max-w-[calc(100vw-40px)] flex-col overflow-hidden rounded-[24px] border border-trait bg-fond shadow-[var(--k-pop-shadow)]"}
          style={{ height: vue === "parler" ? hauteurParler : `min(${hauteurs[vue] + ENTETE}px, ${hauteurMax})` }}
        >
          <div className="flex flex-none items-stretch gap-6 border-b border-trait pl-5 pr-3">
            <span className="mr-auto flex h-12 items-center text-[15px] text-encre">{onglet === "signaler" ? "Signaler un problème" : "Klock"}</span>
            <div className="flex items-center gap-0.5">
              <button type="button" onClick={() => choisir(onglet === "signaler" ? "parler" : "signaler")} title={onglet === "signaler" ? "Revenir à la conversation" : "Signaler un problème, avec une capture"}
                className="mr-1 h-8 rounded-full border border-trait px-3 text-[13px] text-ardoise transition-colors hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>
                {onglet === "signaler" ? "Revenir" : "Signaler"}
              </button>
              {onglet === "parler" && (
                <button type="button" onClick={() => { setRoue(false); setConversation((n) => n + 1); }} aria-label="Nouvelle conversation" title="Nouvelle conversation" className={ROND} style={{ background: "transparent" }}>
                  <Plus className="h-4 w-4" />
                </button>
              )}
              {onglet === "parler" && (
                <button type="button" onClick={() => { setReglerVu(true); setRoue((x) => !x); }} aria-pressed={roue} aria-label="Réglages de Klock" title={roue ? "Revenir à la conversation" : "Réglages : taille et voix"}
                  className={`${ROND} ${roue ? "text-encre" : ""}`} style={{ background: "transparent" }}>
                  <Settings className={`h-4 w-4 transition-transform duration-500 ${roue ? "rotate-90" : ""}`} />
                </button>
              )}
              <button type="button" onClick={fermer} aria-label="Fermer" title="Fermer" className={ROND} style={{ background: "transparent" }}>
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="relative min-h-0 flex-1">
            <Partie active={vue === "parler"} hauteur={`calc(${hauteurParler} - ${ENTETE}px)`} className="px-5">
              <Suspense fallback={<p className="m-0 pt-6 text-[14px] text-ardoise">Klock arrive…</p>}>
                <ChatDashboard key={conversation} espace="admin" cible="coin" compact sansBarreHaut sansSkills signaler={signaler} filVide={<KlockQuiAttend theme={theme} actif={ouvert && vue === "parler"} />} />
              </Suspense>
            </Partie>
            <Partie active={vue === "signaler"} hauteur={partieMax} onHauteur={mesurerSignaler}>
              <div className="px-5 pb-5 pt-4"><FeedbackKlock compact onEnvoye={() => qc.invalidateQueries({ queryKey: ["all-suggestions"] })} /></div>
            </Partie>
            {reglerVu && (
              <Partie active={vue === "regler"} hauteur={partieMax} onHauteur={mesurerRegler}>
                <div className="px-5 pb-5 pt-5"><ReglagesKlock actif={ouvert && vue === "regler"} /></div>
              </Partie>
            )}
          </div>
        </section>
      )}
      {/* Fenêtre ouverte, il rentre dedans (22 déc. 2026, Jules : « quand on passe la souris sur Klock, il va dans la
          fenêtre, sinon il y en a trop ») : il s'efface en se repliant, la fenêtre descend dans le coin, et c'est le Klock
          de la partie ouverte qu'on voit. Il revient à la fermeture (`k-coin-klock` dans index.css). */}
      <div className="k-coin-klock pointer-events-auto" data-rentre={ouvert} aria-hidden={ouvert} style={{ height: ouvert ? 0 : taille, width: taille }}>
        <Klock action="ennui" theme={theme} taille={taille} suitLaSouris={false} onClick={() => ouvrir(true)} />
      </div>
    </div>
  );
}
