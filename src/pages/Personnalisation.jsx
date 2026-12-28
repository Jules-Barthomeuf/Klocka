import React, { useEffect, useRef, useState } from "react";
import BoiteMail from "@/components/dashboard/BoiteMail";
import ImportFiches from "@/components/fiche-dossier/ImportFiches";
import { vueDe } from "@/lib/vue";
import { Check, Maximize2 } from "lucide-react";
import jetons from "@/design/jetons.json";
import { Groupe, Interrupteur, Rangee } from "@/components/compte/Reglages";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useUser } from "@/components/providers/UserProvider";
import { usePersonnalisation } from "@/components/providers/PersonnalisationProvider";
import { CLAIR, SOMBRE, OPTIONS, PERSONNAGES_HAKA, accentHex, hexVersHsv, hsvVersHex, themeEffectif } from "@/lib/personnalisation";
import { GROUPE_PARAMETRES, masquesDe } from "@/lib/menu";
import ProfilCompte from "@/components/compte/ProfilCompte";
import Competences from "@/components/haka/Competences";
import Sources from "@/components/socle/Sources";
import AccesAdmins from "@/components/compte/AccesAdmins";
import MesMails from "@/components/compte/MesMails";
import CoordonneesSms from "@/components/compte/CoordonneesSms";
import HeuresAppels from "@/components/compte/HeuresAppels";
import { ListeVilles } from "@/components/mandataire/VillesMandataire";
import { estApercuTelephone } from "@/components/ApercuTelephone";
import { TitrePage } from "@/components/mandataire/elements";
import { createPageUrl } from "@/utils";
import { Link, useNavigate } from "react-router-dom";
import { prechargerAuSurvol } from "@/lib/precharger";

// L'onglet Assistant (portrait, longueur des réponses, tableaux), caché le 25 nov. 2026 (Jules : « tu peux cacher
// Assistant, si c'est demandé je le remettrai ») : true le remet.
const HAKA_VISIBLE = false;

// La page Personnalisation : chacun règle l'application pour lui. Tout
// s'applique à l'instant, sur la page elle-même : c'est l'aperçu. Les
// réglages suivent le compte (PersonnalisationProvider), pas l'appareil.

const etiq = "m-0 text-[11px] uppercase tracking-[.16em] text-brume";
// Une pastille d'outil au repos : sans fond, le mot en `ardoise` ; le survol lui donne le fond de la pastille choisie.
const OUTIL_NU = "!bg-transparent text-ardoise hover:!bg-seg-on hover:text-encre";

/** Une ligne de réglage : le nom et sa note à gauche, les choix à droite. */
function Reglage({ titre, note, children }) {
  return (
    <div className="grid gap-3 border-t border-trait py-5 first:border-t-0 md:grid-cols-[220px_minmax(0,1fr)] md:gap-8">
      <div>
        <p className="m-0 text-[14px] font-medium text-encre">{titre}</p>
        {note && <p className="m-0 mt-1 text-[12.5px] leading-[1.5] text-ardoise">{note}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/** Des pilules à choix unique. `rendre` habille un libellé (une police, une forme). */
function Pilules({ valeur, valeurs = null, options, onChoisir, rendre }) {
  return options.map(([v, mot]) => {
    const actif = valeurs ? valeurs.includes(v) : v === valeur;
    return (
      <button
        key={String(v)}
        type="button"
        onClick={() => onChoisir(v)}
        aria-pressed={actif}
        className={`rounded-full border px-3.5 py-1.5 max-md:py-2 text-[13px] transition-colors ${actif ? "border-menthe bg-menthe/10 text-encre" : "border-bord-doux text-craie hover:border-bord-vif hover:text-encre"}`}
        style={{ background: actif ? undefined : "transparent" }}
      >
        {rendre ? rendre(v, mot) : mot}
      </button>
    );
  });
}

/** Une pastille de couleur ronde ; la choisie est cerclée et cochée. */
function Pastille({ couleur, actif, nom, onClick, theme, fond = null }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={actif} aria-label={nom} title={nom}
      className={`grid h-8 w-8 flex-none place-items-center rounded-full transition-transform hover:scale-110 ${actif ? "outline outline-2 outline-offset-2 outline-encre/70" : ""}`}
      style={{ background: fond || couleur }}>
      {actif && <Check className="h-4 w-4" style={{ color: theme === CLAIR ? "rgb(255 255 255)" : "rgb(0 0 0 / .7)" }} strokeWidth={3} />}
    </button>
  );
}

/**
 * La couleur d'accent (9 oct. 2026 ; en pastilles rondes depuis la refonte du 25 nov.) : les teintes proposées, la
 * couleur enregistrée (« Ma couleur »), et la roue qui ouvre le sélecteur, un aperçu, puis « Enregistrer la couleur ».
 */
function ChoixAccent({ prefs, changer }) {
  // Les cinq couleurs de l'application, celles de la carte du profil (5 déc. 2026, Jules : « la couleur d'accent reprend
  // juste les couleurs qu'on a, comme dans la carte du profil admin ; on choisit Prusse, on voit Prusse, pas de seconde
  // couleur ») : la couleur choisie est celle du halo et de la page (`halo_teinte`), et l'accent revient à son défaut.
  // Plus de palette de onze teintes ni de roue.
  const nom = OPTIONS.halo_teinte.find(([v]) => v === prefs.halo_teinte)?.[1] || "Prusse";
  return (
    <Rangee titre="Couleur" note={`${nom} · le halo, les graphiques et les touches de couleur de l'application.`} pile>
      <div role="radiogroup" aria-label="Couleur de l'application" className="flex flex-wrap items-center gap-2">
        {OPTIONS.halo_teinte.map(([v, mot]) => (
          <span key={v} className="flex flex-col items-center gap-1.5">
            <button type="button" role="radio" aria-checked={prefs.halo_teinte === v} aria-label={mot} title={mot} data-teinte={v}
              onClick={() => changer({ halo_teinte: v, accent: "blanc" })}
              className="k-carte-profil-pastille !h-10 !w-10 transition-transform hover:scale-105"><span /></button>
            <span className={`text-[12px] ${prefs.halo_teinte === v ? "text-encre" : "text-ardoise"}`}>{mot}</span>
          </span>
        ))}
      </div>
    </Rangee>
  );
}

/** Le dessin d'un thème, en miniature : la barre, deux lignes de texte, un bouton à l'accent. */
function Miniature({ c, accent }) {
  return (
    <span className="flex h-full w-full gap-1.5 p-2" style={{ background: c.fond }}>
      <span className="w-[20%] rounded-[5px]" style={{ background: c.rail }} />
      <span className="flex flex-1 flex-col gap-1.5 rounded-[6px] p-2" style={{ background: c["surface-pleine"] }}>
        <span className="h-1.5 w-3/5 rounded-full" style={{ background: c.encre }} />
        <span className="h-1.5 w-2/5 rounded-full" style={{ background: c.ardoise }} />
        <span className="mt-auto h-3 w-2/5 rounded-full" style={{ background: accent }} />
      </span>
    </span>
  );
}

/** Le mode : trois vignettes, chacune le dessin du thème qu'elle allume ; « Comme l'appareil » montre les deux. */
function ChoixMode({ prefs, changer }) {
  const sombre = jetons.couleurs;
  const clair = jetons.couleurs_clair;
  const acS = accentHex(prefs.accent, SOMBRE);
  const acC = accentHex(prefs.accent, CLAIR);
  return (
    <div className="grid grid-cols-3 gap-3 max-sm:gap-2">
      {OPTIONS.mode.map(([v, mot]) => {
        const actif = prefs.mode === v;
        return (
          <button key={v} type="button" onClick={() => changer({ mode: v })} aria-pressed={actif} className="group flex flex-col gap-2 text-left" style={{ background: "transparent" }}>
            <span className={`relative block aspect-[16/10] w-full overflow-hidden rounded-[12px] border transition-colors ${actif ? "border-menthe outline outline-1 outline-menthe" : "border-trait group-hover:border-bord-vif"}`}>
              {v === "clair" ? <Miniature c={clair} accent={acC} /> : <Miniature c={sombre} accent={acS} />}
              {v === "appareil" && <span className="absolute inset-0" style={{ clipPath: "polygon(50% 0, 100% 0, 100% 100%, 50% 100%)" }}><Miniature c={clair} accent={acC} /></span>}
            </span>
            <span className={`flex items-center gap-1.5 px-0.5 text-[13.5px] ${actif ? "text-encre" : "text-craie"}`}>
              {actif && <Check className="h-3.5 w-3.5 text-menthe" strokeWidth={2.4} />}{mot}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Le sélecteur de couleur : un carré (saturation de gauche à droite, valeur
 * de haut en bas) dans la teinte choisie, et le spectre dessous. On glisse
 * le curseur, ou on tape le code.
 */
function SelecteurCouleur({ valeur, onChoisir }) {
  const [hsv, setHsv] = useState(() => hexVersHsv(valeur));
  const [saisie, setSaisie] = useState(valeur);
  const carre = useRef(null);
  const spectre = useRef(null);
  useEffect(() => { setSaisie(valeur); if (hsvVersHex(...hsv) !== valeur) setHsv(hexVersHsv(valeur)); }, [valeur]);
  const poser = (h, s0, v) => { setHsv([h, s0, v]); onChoisir(hsvVersHex(h, s0, v)); };
  const glisser = (zone, lire) => (e) => {
    const el = zone.current;
    if (!el) return;
    el.setPointerCapture?.(e.pointerId);
    const suivre = (ev) => { const r = el.getBoundingClientRect(); lire(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height))); };
    suivre(e);
    const fin = () => { el.removeEventListener("pointermove", suivre); el.removeEventListener("pointerup", fin); el.removeEventListener("pointercancel", fin); };
    el.addEventListener("pointermove", suivre);
    el.addEventListener("pointerup", fin);
    el.addEventListener("pointercancel", fin);
  };
  const [h, sat, val] = hsv;
  return (
    <div className="flex w-full max-w-[320px] flex-col gap-3">
      <div
        ref={carre}
        onPointerDown={glisser(carre, (x, y) => poser(h, x, 1 - y))}
        className="relative h-[170px] cursor-crosshair touch-none rounded-[10px]"
        style={{ backgroundColor: `hsl(${h} 100% 50%)`, backgroundImage: "linear-gradient(to top, rgb(0 0 0), transparent), linear-gradient(to right, rgb(255 255 255), transparent)" }}
      >
        <span className="pointer-events-none absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2" style={{ left: `${sat * 100}%`, top: `${(1 - val) * 100}%`, borderColor: "rgb(255 255 255)", boxShadow: "0 0 0 1px rgb(0 0 0 / .4)", background: valeur }} />
      </div>
      <div
        ref={spectre}
        onPointerDown={glisser(spectre, (x) => poser(x * 360, sat, val))}
        className="relative h-3 cursor-pointer touch-none rounded-full"
        style={{ backgroundImage: `linear-gradient(to right, ${[0, 60, 120, 180, 240, 300, 360].map((d) => `hsl(${d} 100% 50%)`).join(", ")})` }}
      >
        <span className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2" style={{ left: `${(h / 360) * 100}%`, borderColor: "rgb(255 255 255)", boxShadow: "0 0 0 1px rgb(0 0 0 / .4)", background: `hsl(${h} 100% 50%)` }} />
      </div>
      <label className="flex items-center gap-2 text-[12.5px] text-ardoise">
        Code
        <input
          value={saisie}
          onChange={(e) => { const v = e.target.value.trim(); setSaisie(v); if (/^#?[0-9a-f]{6}$/i.test(v)) onChoisir((v.startsWith("#") ? v : `#${v}`).toLowerCase()); }}
          spellCheck={false}
          className="w-[96px] rounded-md border border-bord-doux bg-transparent px-2 py-1 font-mono text-[12.5px] text-encre outline-none focus:border-menthe"
        />
      </label>
    </div>
  );
}

/** La bannière en bas des mails (8 oct. 2026) : celle de son adresse Klocka, telle qu'elle part. Dans Mails depuis le 25 nov. */
function SignatureMails({ email }) {
  const [absente, setAbsente] = useState(false);
  const local = String(email || "").toLowerCase().endsWith("@klocka.immo") ? String(email).toLowerCase().split("@")[0] : null;
  return (
    <Groupe titre="Signature" note="En bas de chaque mail parti de votre boîte Klocka, à la place de la signature en texte.">
      {local && !absente
        ? <div className="p-4"><img src={`/signatures/${local}.jpg`} alt="Votre bannière de signature" onError={() => setAbsente(true)} className="block w-full max-w-[520px] rounded-[8px]" /></div>
        : <p className="m-0 px-5 py-4 text-[13.5px] text-ardoise">Pas encore de bannière pour cette adresse : demandez-la à Jules.</p>}
    </Groupe>
  );
}

/** Les pages du Suivi, une ligne chacune (25 nov. 2026, refonte des Paramètres) : l'onglet les montre au lieu d'emmener ailleurs. */
const PAGES_SUIVI = [
  ["Statistiques", "Statistiques", "Les fiches reçues, pour l'équipe et par analyste, semaine après semaine."],
  ["Monitoring", "Usage", "Qui se sert de quoi sur la plateforme, et ce que coûte chaque geste d'IA."],
  ["SuiviAppels", "Appels", "La Prospection, les relances et les rappels, par personne et par mode."],
  ["SuiviReunion", "Réunion", "Enregistrer une réunion d'équipe, qui nourrit l'Intelligence."],
  ["SuiviCorrections", "Corrections", "Ce que l'équipe corrige sur les projets rentrés, et les règles qui en sont tirées."],
  ["SuiviSimulateur", "Simulateur", "Les clients sur le simulateur : leurs visites, leurs réglages, leurs questions à l'IA, et leur écran en direct."],
];

export default function Personnalisation() {
  const user = useUser();
  const { prefs, changer, etat, connecte } = usePersonnalisation();
  const [portraitsGrands, setPortraitsGrands] = useState(false);
  const admin = user?.role === "admin";
  // La vue client (un client, ou un admin qui regarde comme lui) : pas de page
  // d'ouverture, d'entrées de menu ni de bulle d'assistant, et tout dans une
  // seule carte.
  // Un admin en Vue Client ou en Vue Mandataire règle comme un client : pas
  // d'éditeur du menu admin ni de réglages de l'assistant dans ces vues.
  const vueClient = !admin || vueDe(user) !== "admin";
  // Le mandataire (ou l'admin en Vue Mandataire) a la page large de l'équipe :
  // ses réglages à gauche, ses habilitations à droite, là où l'admin a l'assistant.
  const vueMandataire = vueDe(user) === "mandataire";
  // « Choisir les communes » (onglet Agent IA) arrive sur #agent.
  useEffect(() => {
    if (!vueMandataire || window.location.hash !== "#agent") return undefined;
    const t = setTimeout(() => document.getElementById("agent")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    return () => clearTimeout(t);
  }, [vueMandataire]);
  const large = !vueClient || vueMandataire;
  // Les sections de la page, selon qui regarde. Simplifiée le 25 nov. 2026 (Jules : « simplifier au maximum ») : à
  // gauche ce qui est à la personne (Profil, Mails, Apparence, et Suivi pour les admins, « à la place d'Assistant, c'est
  // important pour les admins ») ; à droite les outils de qui gère les accès. Les réglages retirés (fond, barre, halo,
  // points, surfaces, transparence, police, boutons, animations, page d'ouverture, menu, bulle, personnage) gardent
  // la valeur que chacun avait ; l'onglet Assistant est caché, prêt à revenir (HAKA_VISIBLE).
  const suiviOuvert = admin && !vueClient && !vueMandataire && !(user?.pages_fermees || []).includes("Monitoring");
  const sections = [
    ["profil", "Profil", true],
    ["agent", "Mes villes", vueMandataire],
    ["mails", "Mails et appels", admin && !vueClient],
    ["apparence", "Apparence", true],
    ["haka", "Assistant", HAKA_VISIBLE && !vueClient],
    ["habilitations", "Habilitations", vueMandataire],
    ["suivi", "Suivi", suiviOuvert],
  ].filter((x) => x[2]);
  const outils = [
    ["acces", "Accès de l'équipe", !vueClient && !!user?.gere_les_acces],
    // Les compétences de Haka (17 oct. 2026) : Jules seul les écrit et les publie.
    ["competences", "Compétences", !vueClient && !!user?.gere_les_acces],
    // L'import des fiches (22 nov. 2026, Jules) : remplir les fiches avant que l'équipe s'en serve.
    ["import", "Import des fiches", !vueClient && !vueMandataire && !!user?.gere_les_acces],
    // Les sources de la boîte à outils de Haka (18 oct. 2026, lot 1) : interrupteurs, poids, entrepôt.
    ["sources", "Sources", !vueClient && !vueMandataire && !!user?.gere_les_acces],
  ].filter((x) => x[2]);
  const navigate = useNavigate();
  const [sectionBrute, setSection] = useState(() => { try { const h = typeof window !== "undefined" ? window.location.hash.slice(1) : ""; return h || localStorage.getItem("compte.section") || "profil"; } catch { return "profil"; } });
  // Une section demandée par l'adresse (#mails, #apparence…, 25 nov. 2026 : le menu du profil en haut à droite y mène).
  useEffect(() => {
    const suivre = () => { const h = window.location.hash.slice(1); if (h) setSection(h); };
    window.addEventListener("hashchange", suivre);
    return () => window.removeEventListener("hashchange", suivre);
  }, []);
  const section = [...sections, ...outils].some(([k]) => k === sectionBrute) ? sectionBrute : "profil";
  // Suivi montre ses pages dans l'onglet, une ligne chacune (25 nov. 2026) ; avant, il ouvrait l'Usage tout de suite.
  const choisir = (k) => {
    setSection(k);
    try { localStorage.setItem("compte.section", k); } catch { /* navigation privée */ }
  };
  const theme = themeEffectif(prefs);
  const etatMot = !connecte ? "Sur cet appareil seulement" : etat === "enregistrement" ? "Enregistrement…" : etat === "erreur" ? "Pas enregistré : le serveur n'a pas répondu" : "Enregistré sur votre compte";

  return (
    // L'équipe et les mandataires (9 nov. 2026, Jules) : la largeur des autres pages, chaque bloc dans un cadre à 12 px, le fond de la page dedans.
    <div className={`mx-auto w-full px-5 ${large ? `max-w-[1500px] py-[22px] md:px-8 [&_section]:!rounded-[12px] [&_section]:!border [&_section]:!border-trait [&_section]:!bg-transparent [&_section]:!bg-none [&_section.k-grid]:before:!hidden [&_section.k-grid]:after:!hidden${sections.some(([k]) => k === section) ? "" : " md:[&_input:not([type=checkbox]):not([type=color]):not([type=range]):not([type=file])]:!h-8 md:[&_input]:!text-[13.5px]"}` : `py-8 md:px-6 md:py-10 ${large ? "max-w-[1100px]" : "max-w-[980px]"}`}`}>
      {large ? (
        <TitrePage titre="Paramètres" className="mb-3.5 md:!pr-[112px]" actions={<span className={`text-[13px] ${etat === "erreur" ? "text-alerte" : "text-ardoise"}`}>{etatMot}</span>} />
      ) : (
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="k-titre-page m-0 text-encre">Paramètres</h1>
          <p className="m-0 mt-2 max-w-[62ch] text-[14px] leading-[1.6] text-craie">Votre profil, puis vos réglages. Tout s'applique tout de suite, et vous suit d'un appareil à l'autre.</p>
        </div>
        <span className={`text-[12.5px] ${etat === "erreur" ? "text-alerte" : "text-brume"}`}>{etatMot}</span>
      </header>
      )}

      {/* Les sections en onglets (9 oct. 2026) : on va droit à la bonne, sans faire défiler toute la page. */}
      {/* Tout à droite, Modèles et Suivi (14 nov. 2026, Jules : « dans Paramètres, un onglet tout à droite pour Suivi, un
          autre pour Modèles ») : ils ouvrent leur page ; Intelligence et Automatismes aussi, pour qui les a. */}
      {large ? (
        // Les onglets en pastilles rondes séparées, comme Graphiques / Revente du simulateur (6 déc. 2026, Jules : « redesigne
        // la partie Feedback et Mon profil ») : la section ouverte sur `seg-on` ; à droite, les outils en pastilles nues.
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div role="tablist" aria-label="Sections du compte" className="flex flex-wrap items-center gap-1.5">
            {sections.map(([k, mot]) => (
              <button key={k} type="button" role="tab" aria-selected={section === k} onClick={() => choisir(k)} className="k-pastille-ronde k-pastille-ronde--texte">{mot}</button>
            ))}
          </div>
          {/* À droite, les outils de qui gère les accès : ses sections, puis Modèles, Intelligence, Automatismes et le mode
              téléphone (25 nov. 2026). */}
          {(outils.length > 0 || (admin && !vueClient && !vueMandataire && !!user?.gere_les_acces)) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {outils.map(([k, mot]) => (
                <button key={k} type="button" onClick={() => choisir(k)} aria-pressed={section === k}
                  className={`k-pastille-ronde k-pastille-ronde--texte ${section === k ? "" : OUTIL_NU}`}>{mot}</button>
              ))}
              {admin && !vueClient && !vueMandataire && !!user?.gere_les_acces && GROUPE_PARAMETRES.entrees.filter((e) => !["Personnalisation", "Monitoring"].includes(e.cle) && !masquesDe(user?.email).includes(e.cle) && !(user?.pages_fermees || []).includes(e.cle))
                .map((e) => (
                  <Link key={e.cle} to={createPageUrl(e.cle)} onMouseEnter={() => prechargerAuSurvol(e.cle)} onFocus={() => prechargerAuSurvol(e.cle)} className={`k-pastille-ronde k-pastille-ronde--texte ${OUTIL_NU}`}>{e.label}</Link>
                ))}
              {!!user?.gere_les_acces && !estApercuTelephone() && (
                <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("klocka:mode-telephone", { detail: { depart: createPageUrl("Dashboard") } }))} title="L'application comme sur un téléphone, depuis cet ordinateur"
                  className={`k-pastille-ronde k-pastille-ronde--texte max-md:hidden ${OUTIL_NU}`}>
                  Mode téléphone
                </button>
              )}
            </div>
          )}
        </div>
      ) : (
      <nav className="mb-6 flex max-w-full gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Sections du compte">
        {sections.map(([k, mot]) => (
          <button key={k} type="button" onClick={() => choisir(k)} aria-pressed={section === k} className="k-pastille-ronde k-pastille-ronde--texte flex-none">{mot}</button>
        ))}
      </nav>
      )}

      <div key={section} className="duration-300 animate-in fade-in-0">
      {/* Qui vous êtes : photo, nom, mot de passe ; pour un mandataire, ses documents. */}
      {/* Les sections de la personne dans une colonne de lecture (25 nov. 2026, refonte : « je ne l'aime pas ») ; les outils
          de qui gère les accès gardent toute la largeur. */}
      <div className={!sections.some(([k]) => k === section) ? "" : `mx-auto mt-6 flex w-full flex-col gap-8 ${section === "mails" || section === "profil" ? "max-w-[1200px]" : "max-w-[760px]"}`}>
      {section === "profil" && <ProfilCompte user={user} partie={vueMandataire ? "haut" : "tout"} />}

      {/* Jules seul : qui, parmi les admins, ouvre quelles pages. */}
      {section === "acces" && <AccesAdmins />}

      {/* Le mandataire : ses villes (6 nov. 2026, Jules), les mêmes que la pilule Villes de la Prospection. */}
      {section === "agent" && (
        <div id="agent" className="scroll-mt-6">
          <Groupe titre="Où vous prospectez" note="Vos clients qui cherchent dans ces villes s'affichent dans la Prospection. Une ville ajoutée se prépare en fond.">
            <div className="px-5 py-4"><ListeVilles vide="Aucune ville encore." /></div>
          </Groupe>
        </div>
      )}

      {section === "apparence" && (
        <>
          <Groupe titre="Thème" note="Il s'applique tout de suite et vous suit d'un appareil à l'autre.">
            <div className="p-4"><ChoixMode prefs={prefs} changer={changer} /></div>
          </Groupe>
          <Groupe titre="Couleurs">
            {/* Côté mandataire, l'accent est celui de K Partners : rien à choisir (31 oct. 2026, Jules). */}
            {!vueMandataire && <ChoixAccent prefs={prefs} changer={changer} theme={theme} />}
            {/* Le halo, réglé ici comme dans la carte du compte (25 nov. 2026). */}
            <Rangee titre="Halo" note="Une lueur douce derrière les pages, en mode sombre.">
              <Interrupteur actif={!!prefs.halo} onChange={(v) => changer({ halo: v })} label={prefs.halo ? "Retirer le halo" : "Mettre le halo"} />
            </Rangee>
            {/* Le cercle autour du pointeur (22 déc. 2026, Jules) : pour lui seul. */}
            {user?.gere_les_acces && (
              <Rangee titre="Cercle autour de la souris" note="Un cercle fin suit le pointeur, pour ne pas le perdre, surtout en visio.">
                <Interrupteur actif={prefs.point_souris !== false} onChange={(v) => changer({ point_souris: v })} label={prefs.point_souris !== false ? "Retirer le cercle" : "Mettre le cercle"} />
              </Rangee>
            )}
          </Groupe>
          {/* « Taille de l'interface » retirée (25 nov. 2026, Jules) : chacun garde la taille qu'il avait. */}
        </>
      )}

      {/* Mails : la boîte qui envoie, la signature (venue du Profil), puis les mails après un appel, repliés (25 nov. 2026). */}
      {section === "mails" && (
        <>
          {/* En premier : la notification « On t'appelle ? Touche ici » du portable et ses heures (20 et 21 déc. 2026). */}
          <HeuresAppels />
          {/* Sur deux colonnes (25 nov. 2026, Jules : « pas tout sur une seule colonne ») : la boîte et la signature côte à
              côte, puis les mails après un appel, la liste à gauche et l'éditeur à droite. */}
          <div className="grid items-start gap-8 lg:grid-cols-2">
            <Groupe nu titre="Boîte d'envoi" note="Les mails partent de la boîte cochée ; un clic sur une autre en fait celle par défaut.">
              <BoiteMail enLigne />
            </Groupe>
            <SignatureMails email={user?.email} />
          </div>
          {/* Les coordonnées par SMS après un appel (9 déc. 2026). */}
          <CoordonneesSms />
          <MesMails />
        </>
      )}
      {section === "suivi" && (
        <Groupe titre="Suivi de la plateforme" note="Réservé aux admins : les statistiques, l'usage, les appels, les réunions et les corrections de l'équipe.">
          {PAGES_SUIVI.map(([page, mot, note]) => (
            <Rangee key={page} titre={mot} note={note} onClick={() => navigate(createPageUrl(page))} />
          ))}
        </Groupe>
      )}
      {/* L'écran des clients en direct (10 déc. 2026, Jules : « l'admin peut cocher lui mettre une notification ou pas ;
          décochée de base, le client ne sait pas qu'on regarde ») : le choix de chaque admin, lu par server/ecran-direct.js. */}
      {section === "suivi" && (
        <Groupe titre="Écran des clients" note="« Voir son écran », depuis la notification du simulateur ou Suivi > Simulateur.">
          <Rangee titre="Prévenir le client quand je regarde son écran" note={prefs.prevenir_observation ? `Il voit « ${String(user?.full_name || "Vous").split(" ")[0]} regarde votre écran » en bas de sa page.` : "Décoché : le client ne voit rien."}>
            <Interrupteur actif={!!prefs.prevenir_observation} onChange={(v) => changer({ prevenir_observation: v })} label={prefs.prevenir_observation ? "Ne plus prévenir le client" : "Prévenir le client"} />
          </Rangee>
        </Groupe>
      )}
      {section === "import" && <ImportFiches />}
      {section === "habilitations" && <ProfilCompte user={user} partie="habilitations" />}
      </div>
      {section === "haka" && (
      <section className="rounded-[16px] border border-trait k-grid px-5 py-2 md:px-6">
        {/* Côté équipe, l'assistant a la tête de Klock (21 déc. 2026) : plus de personnage à choisir. */}
        {vueDe(user) !== "admin" && <>
        <Reglage titre="Personnage de l'assistant" note="Son portrait dans les chats.">
          <div className="flex flex-wrap items-center gap-3">
            {OPTIONS.personnage_haka.map(([v, mot]) => {
              const actif = prefs.personnage_haka === v;
              return (
                <button key={v} type="button" onClick={() => changer({ personnage_haka: v })} aria-pressed={actif} title={mot}
                  className={`flex flex-col items-center gap-1.5 rounded-[14px] border p-2.5 transition-colors ${actif ? "border-menthe bg-menthe/10" : "border-bord-doux hover:border-bord-vif"}`}
                  style={{ background: actif ? undefined : "transparent" }}>
                  <img src={PERSONNAGES_HAKA[v]} alt="" className="h-14 w-14 rounded-full object-cover" draggable={false} />
                  <span className="text-[12.5px] text-craie">{mot}</span>
                </button>
              );
            })}
            <button type="button" onClick={() => setPortraitsGrands(true)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-bord-doux px-3.5 text-[13px] text-craie transition-colors hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>
              <Maximize2 className="h-3.5 w-3.5" /> Voir en grand
            </button>
          </div>
        </Reglage>
        {/* Les portraits en grand (18 oct. 2026, Jules) : un clic en choisit un. */}
        <Dialog open={portraitsGrands} onOpenChange={setPortraitsGrands}>
          <DialogContent className="max-w-[880px]">
            <DialogHeader><DialogTitle>Personnage de l'assistant</DialogTitle></DialogHeader>
            <div className="grid grid-cols-3 gap-4 max-md:grid-cols-2">
              {OPTIONS.personnage_haka.map(([v, mot]) => {
                const actif = prefs.personnage_haka === v;
                return (
                  <button key={v} type="button" onClick={() => changer({ personnage_haka: v })} aria-pressed={actif}
                    className={`flex flex-col items-center gap-2 rounded-[16px] border p-3 transition-colors ${actif ? "border-menthe bg-menthe/10" : "border-bord-doux hover:border-bord-vif"}`}
                    style={{ background: actif ? undefined : "transparent" }}>
                    <img src={PERSONNAGES_HAKA[v]} alt={mot} className="aspect-square w-full rounded-full object-cover" draggable={false} />
                    <span className="inline-flex items-center gap-1.5 text-[13.5px] text-encre">{actif && <Check className="h-3.5 w-3.5 text-menthe" />}{mot}</span>
                  </button>
                );
              })}
            </div>
          </DialogContent>
        </Dialog>
        </>}
        <Reglage titre="Longueur des réponses" note="Pour vous seul. Plus c'est court, moins Klock coûte.">
          <Pilules valeur={prefs.haka_longueur} options={OPTIONS.haka_longueur} onChoisir={(v) => changer({ haka_longueur: v })} />
        </Reglage>
        <Reglage titre="Tableaux" note="Un petit tableau quand il dit les chiffres plus vite qu'une phrase, ou jamais.">
          <Pilules valeur={prefs.haka_tableaux} options={OPTIONS.haka_tableaux} onChoisir={(v) => changer({ haka_tableaux: v })} />
        </Reglage>
      </section>
      )}
      {section === "competences" && <Competences />}
      {section === "sources" && <Sources peutRegler={!!user?.gere_les_acces} />}
      </div>
    </div>
  );
}
