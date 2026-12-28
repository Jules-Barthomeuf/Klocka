import PopupFicheRecue from "@/components/haka/PopupFicheRecue";
import { EN_APERCU } from "@/lib/apercu";
import { prechargerAuSurvol } from "@/lib/precharger";
import LogoKP from "@/components/mandataire/LogoKP";
import React, { Suspense, lazy, useState, useEffect, useRef } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useSuiviVisite } from "@/lib/suivi-visite";
import { useReponsesFeedback } from "@/lib/reponses-feedback";
import { PRESENTATION } from "@/lib/presentation";
import { ENTREES_DOSSIER, NOUVELLE_BARRE } from "@/lib/barre-dossier";
import { useEtatBarre } from "@/lib/barre-dossier-etat";
import BarreEtapesDossier, { LARGEUR_BARRE_REPLIEE, useEtapesRepliees } from "@/components/preanalyse/BarreEtapesDossier";
import { createPageUrl } from "@/utils";
import { base44 } from "@/api/base44Client";
import BottomTabs from "@/components/mobile/BottomTabs";
import {
  BookUser,
  Contact,
  LayoutDashboard,
  Gauge,
  Wrench,
  Workflow,
  LayoutTemplate,
  Magnet,
  Building2,
  Calculator,
  BookOpen,
  Users,
  LogOut,
  Brain,
  ClipboardCheck,
  Eye,
  MessageSquare,
  Lightbulb,
  UserPlus,
  Search,
  Sparkles,
  Activity,
  Presentation,
  Menu,
  X,
  ChevronLeft,
  ChevronDown,
  Globe,
  Mic, Compass, Smartphone, Lock, PhoneCall, Palette, Settings, Handshake, ShieldCheck, Folder, Phone, PanelLeft, MapPin, FileSignature, CircleUser, MessagesSquare, Mail, Radar, CalendarDays, Landmark, LibraryBig, ChartColumn, FileSpreadsheet, Archive, Gamepad2, GraduationCap, ListChecks, Target, TrendingUp } from "lucide-react";
import RechercheRapide from "@/components/RechercheRapide";
import ApercuTelephone, { estApercuTelephone } from "@/components/ApercuTelephone";
import { PAGES_KDATA } from "@/lib/kdata-modules";
import CadreOutils from "@/components/kdata/CadreOutils";
import { usePersonnalisation } from "@/components/providers/PersonnalisationProvider";
import { CLAIR, definirCadreDossier, definirEspace, themeEffectif } from "@/lib/personnalisation";
import { ENTREES_ADMIN, ENTREES_AUTRE, ENTREES_CLIENT, ENTREES_MANDATAIRE, GROUPE_PARAMETRES, groupeDe, masquesDe, menuAdmin, menuMandataire, repartir } from "@/lib/menu";
import { allerAuBonDomaine, apercuInitial, choisirApercu } from "@/lib/vue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { UserProvider, useUser } from "@/components/providers/UserProvider";
import VeilleAlx from "@/components/alx/VeilleAlx";
import AgentProjet from "@/components/projet/AgentProjet";
import QuestionsDuClone from "@/components/QuestionsDuClone";
import PointSouris from "@/components/PointSouris";
import BriefsRecus from "@/components/BriefsRecus";
import Pilote from "@/components/pilote/Pilote";
import CommandeVocale from "@/components/pilote/CommandeVocale";
import LecteurLevres from "@/components/pilote/LecteurLevres";
import Signature from "@/components/offres/Signature";
import FeedbackSurvol from "@/components/FeedbackSurvol";
import KlockDuCoin from "@/components/klock/KlockDuCoin";
import { useTelecommandeAppel } from "@/lib/telecommande-appel";
import RecordEquipe from "@/components/RecordEquipe";
import CarteRecevoirAppels from "@/components/RecevoirAppels";
import TourDuJour from "@/components/TourDuJour";
import RecapsRecus from "@/components/dashboard/RecapsRecus";
import PopupTransfert from "@/components/haka/PopupTransfert";
import { BoutonRappel } from "@/components/BoutonRappel";
// L'écran « Il me rappelle » emmène le mode appel, l'écran d'après l'appel et le chat (27 nov. 2026) : chargé après le
// premier affichage, il sortait de l'entrée du site près de 500 Ko. Un geste fait avant son arrivée l'attend.
const RappelEntrant = lazy(() => import("@/components/RappelEntrant"));
// L'appel du micro de l'assistant (2 déc. 2026) : la carte et la suite du mode appel, chargées après le premier affichage.
const AppelMicro = lazy(() => import("@/components/AppelMicro"));
import { BoutonTesteur } from "@/components/AgentTesteur";
import LogoKlocka from "@/components/marque/LogoKlocka";
import MenuProfil from "@/components/MenuProfil";
import NotificationsSimulateur from "@/components/NotificationsSimulateur";
import ReglageHalo, { reglageHaloOuvert } from "@/components/ReglageHalo";
import { BandeauEnTantQue } from "@/components/auth/EnTantQue";

const globalTooltipStyles = `
  [role="tooltip"],
  [data-state="delayed-open"],
  [data-radix-popper-content-wrapper] [role="tooltip"],
  .recharts-tooltip-wrapper {
    --tooltip-bg: rgb(var(--k-surface-pleine-rgb)) !important;
    --tooltip-text: rgb(var(--k-encre-rgb)) !important;
  }
  [role="tooltip"] {
    background-color: rgb(var(--k-surface-pleine-rgb)) !important;
    color: rgb(var(--k-encre-rgb)) !important;
    border: 1px solid var(--k-bord) !important;
  }
  [data-radix-popper-content-wrapper] {
    z-index: 50;
  }
  .recharts-tooltip-wrapper .recharts-default-tooltip {
    background-color: rgb(var(--k-surface-pleine-rgb)) !important;
    border: 1px solid var(--k-bord) !important;
    border-radius: 8px !important;
  }
  .recharts-tooltip-wrapper .recharts-default-tooltip .recharts-tooltip-label,
  .recharts-tooltip-wrapper .recharts-default-tooltip .recharts-tooltip-item,
  .recharts-tooltip-wrapper .recharts-default-tooltip .recharts-tooltip-item-name,
  .recharts-tooltip-wrapper .recharts-default-tooltip .recharts-tooltip-item-value {
    color: rgb(var(--k-encre-rgb)) !important;
  }
`;

/**
 * La bascule du thème. Klocka s'ouvre en sombre ; ce bouton passe au clair et
 * s'en souvient. Il ne touche qu'un attribut sur <html> : tout le reste suit
 * par les variables de couleur.
 */
/**
 * Un lien du rail. Au niveau du module, pas dans le rendu : un type stable,
 * React ne remonte plus chaque lien à chaque rendu, et les transitions de
 * survol et de page active jouent au lieu d'être coupées net.
 */
/** Une page fermée : on sait qu'elle existe, et à qui la demander. */
function AccesReserve() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-6 text-center">
      <span className="grid h-12 w-12 place-items-center rounded-full border border-trait text-ardoise"><Lock className="h-5 w-5" strokeWidth={1.7} /></span>
      <p className="m-0 text-[18px] text-encre">Accès réservé</p>
      <p className="m-0 max-w-[380px] text-[14px] text-ardoise">Cette page ne vous est pas ouverte pour l'instant. Demandez à Jules s'il vous la faut.</p>
    </div>
  );
}

function LienRail({ details, replie, empile = false, bulle = false, onNaviguer, e, cle = e.cle, to, icon, label = e.label, actif, badge = null, badgeColor, ferme = false }) {
  const d = details[cle] || {};
  const Icone = icon || d.icon;
  const ici = actif ?? d.actif;
  // Plus de pastilles dans la barre (5 déc. 2026, Jules : « enlève Assistant 1 et Dossiers 13, les petites pilules ») : les
  // compteurs restent calculés pour les pages, rien ne s'affiche sur les entrées.
  const pastille = null;
  void badge;
  if (!Icone) return null;
  // Une entrée externe (le CRM) : un vrai lien, dans un nouvel onglet.
  const Lien = d.href ? "a" : Link;
  const cible = d.href ? { href: d.href, target: "_blank", rel: "noopener noreferrer" } : { to: to || d.to };
  // La barre repliée de la page Projets (14 nov. 2026, Jules, sur une maquette) : l'icône dans un carré arrondi, son nom en
  // petit dessous ; l'entrée active a son carré éclairé et son nom en `encre`.
  if (empile) return (
    <Lien {...cible} onClick={onNaviguer} onMouseEnter={() => prechargerAuSurvol(cle)} onFocus={() => prechargerAuSurvol(cle)} data-actif={ici ? "1" : undefined}
      aria-label={ferme ? `${label}, accès réservé` : label}
      className={`group relative mx-auto flex w-[80px] flex-col items-center gap-0.5 transition-colors ${ici ? "text-encre" : "text-ardoise hover:text-encre"}`}>
      {/* Le rail de la refonte (4 déc. 2026) : l'icône dans un rond de 36 px, le libellé 12 px dessous, le compteur en
          pastille rouge de 16 px en haut à droite de l'icône. */}
      <span className={`relative grid h-9 w-9 place-items-center rounded-full transition-colors ${ici ? "bg-[var(--k-active-tile)]" : "group-hover:bg-[var(--k-active-tile)]"}`}>
        <Icone className="h-[17px] w-[17px]" strokeWidth={1.7} />
        {pastille ? <span className="absolute -right-1.5 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-badge px-1 text-[10px] font-semibold leading-none text-white tabular-nums">{pastille}</span> : null}
      </span>
      <span className={`max-w-[80px] truncate text-[12px] leading-[15px] ${ferme ? "opacity-60" : ""}`}>{label}</span>
    </Lien>
  );
  return (
    <Lien
      {...cible}
      onClick={onNaviguer}
      // Au survol, la page se télécharge déjà : le clic l'ouvre sans attendre (21 oct. 2026).
      onMouseEnter={() => prechargerAuSurvol(cle)}
      onFocus={() => prechargerAuSurvol(cle)}
      data-actif={ici ? "1" : undefined}
      title={ferme ? `${label} : accès réservé` : undefined}
      aria-label={ferme ? `${label}, accès réservé` : label}
      className={`group relative flex items-center rounded-[10px] transition-colors ${replie ? "mx-auto h-9 w-9 justify-center" : "h-9 gap-2.5 px-3"} ${ici ? "bg-rail-actif text-encre" : "text-ardoise hover:bg-rail-actif hover:text-encre"}`}
    >
      <Icone className="h-[17px] w-[17px] flex-none" strokeWidth={1.7} />
      {/* Le nom dans une bulle à droite, au survol de l'icône seule (barre du dossier, src/lib/barre-dossier.js). */}
      {replie && (
        <span role="tooltip" className="pointer-events-none absolute left-full top-1/2 z-50 ml-2 -translate-y-1/2 whitespace-nowrap rounded-[8px] bg-encre px-2.5 py-1 text-[12.5px] text-fond opacity-0 shadow-[0_18px_40px_rgb(0_0_0/0.18)] transition-opacity duration-150 group-hover:opacity-100">{label}</span>
      )}
      {!replie && <span className={`flex-1 truncate text-[15px] ${ferme ? "opacity-60" : ""}`}>{label}</span>}
      {/* Une page que Jules n'a pas ouverte à ce compte : un cadenas à droite du texte. */}
      {ferme && (replie ? <Lock className="absolute -right-0.5 -top-0.5 h-3 w-3 text-brume" strokeWidth={2} /> : <Lock className="h-3.5 w-3.5 flex-none text-brume" strokeWidth={1.8} />)}
      {pastille ? (
        replie
          ? <span className={`k-rail-pastille ${badgeColor || d.badgeColor || "bg-rail-actif text-craie"}`}>{pastille}</span>
          : <span className={`ml-auto rounded-full px-1.5 py-px text-[11px] font-medium tabular-nums ${badgeColor || d.badgeColor || "bg-rail-actif text-craie"}`}>{pastille}</span>
      ) : null}
    </Lien>
  );
}

function BasculeKData({ enKData, onChanger }) {
  return (
    <div className="flex flex-1 items-center justify-between gap-2">
      <span className={`text-[12.5px] transition-colors ${enKData ? "text-brume" : "font-medium text-encre"}`}>Klocka</span>
      <Switch checked={enKData} onCheckedChange={onChanger} className="flex-shrink-0" aria-label="Basculer entre Klocka et Outils" />
      <span className={`text-[12.5px] transition-colors ${enKData ? "font-medium text-encre" : "text-brume"}`}>Outils</span>
    </div>
  );
}

// Onglet Double Check masqué du menu. La page /AdminBrouillons reste en place et
// accessible par son URL : passez ce drapeau à true pour la remontrer.
const AFFICHER_DOUBLE_CHECK = false;

// Pages that are "child" pages (show back button on mobile)
const CHILD_PAGES = ['ProjetDetail', 'MonCompte', 'Questionnaire', 'Vision', 'SimulateurRentabilite', 'Comparateur', 'Ressources'];

function LayoutContent({ children, currentPageName }) {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useUser();
  // Ce que la personne a réglé dans Personnalisation : thème, halo, barre
  // latérale, entrées du menu.
  const { prefs } = usePersonnalisation();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  // La barre latérale est toujours repliée en rail d'icônes, sur toutes les pages (31 oct. 2026, Jules : « toujours
  // fermée, dès qu'on passe la souris dessus ça s'ouvre »). Plus de réglage ni de bouton pour la déplier.
  const sidebarCollapsed = true;
  // La recherche (⌘K) : projets et dossiers, de n'importe quelle page.
  const [rechercheOuverte, setRechercheOuverte] = useState(false);
  useEffect(() => {
    const clavier = (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setRechercheOuverte((v) => !v); } };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  }, []);
  // Repliée, la barre s'ouvre au survol (31 oct. 2026, Jules : « pas besoin de cliquer ») : par-dessus la page, sans la
  // décaler, et se replie quand la souris sort. Un court délai évite qu'elle s'ouvre en passant le long du bord.
  const [survolBarre, setSurvolBarre] = useState(false);
  const minuterieBarre = useRef(null);
  const survolerBarre = (oui) => {
    clearTimeout(minuterieBarre.current);
    minuterieBarre.current = setTimeout(() => setSurvolBarre(oui), oui ? 120 : 200);
  };
  useEffect(() => () => clearTimeout(minuterieBarre.current), []);
  const barreOuverteAuSurvol = sidebarCollapsed && survolBarre;
  // La page Projets (14 nov. 2026, Jules : « enlève la navbar, garde les icônes à gauche ; au survol, elle pousse la
  // partie de droite au lieu de passer dessus ») : la barre sans fond ni bord, ses icônes posées sur la page ; ouverte
  // au survol, le contenu se décale d'autant et se resserre.
  // Puis partout (14 nov. 2026, Jules : « applique la barre de navigation de Projets partout ailleurs »).
  const barreNue = true;
  // Ouverte ou repliée d'un clic sur le bouton du bas (maquette du 14 nov. 2026), plus au survol ; le choix se garde.
  const [nueOuverteGardee, setNueOuverte] = useState(() => { try { return localStorage.getItem("klocka.barre-nue.ouverte") === "1"; } catch { return false; } });
  const basculerNueGardee = () => setNueOuverte((o) => { try { localStorage.setItem("klocka.barre-nue.ouverte", o ? "0" : "1"); } catch { /* navigation privée */ } return !o; });
  // Dans un dossier ou le projet d'un dossier (nouvelle barre du 1er déc. 2026, src/lib/barre-dossier.js) : cinq icônes sur
  // 56 px, le nom au survol ; le bouton du bas l'ouvre pour ces pages seulement, sans changer le choix gardé des autres.
  // La page dit qu'elle est montée et sur quoi (src/lib/barre-dossier-etat.js) ; l'adresse dit qu'on y est encore.
  const etatBarre = useEtatBarre();
  const parametres = new URLSearchParams(location.search);
  const dossierCompact = NOUVELLE_BARRE && etatBarre.actif && (
    (currentPageName === "Analyse" && !!parametres.get("deal_id") && etatBarre.dealId === parametres.get("deal_id"))
    // Un projet ouvert depuis la liste n'a pas son id dans l'adresse : la page Projets dit elle-même qu'un projet de dossier est ouvert.
    || (currentPageName === "AdminProjets" && !!etatBarre.dealId && !!etatBarre.projetId && (!parametres.get("id") || etatBarre.projetId === parametres.get("id"))));
  const [compactOuvert, setCompactOuvert] = useState(false);
  const nueOuverte = dossierCompact ? compactOuvert : nueOuverteGardee;
  const basculerNue = dossierCompact ? () => setCompactOuvert((o) => !o) : basculerNueGardee;
  // La largeur de la barre, dite à la page : la bulle de l'assistant posée à
  // gauche (Personnalisation) se place à côté de la barre, pas dessus.
  // Dans un dossier, la barre garde ses noms, sur 88 px (maquette Pré-analyse, 4 déc. 2026, Jules) : plus le rail de 56 px.
  // Dans un dossier, le menu principal se replie en icônes seules, collé au bord gauche (5 déc. 2026, Jules : « quand on
  // rentre dans un dossier, la barre principale se collapse avec juste des icônes, le plus à gauche possible ») : 56 px,
  // le nom en bulle au survol ; le bouton du bas l'ouvre toujours.
  // Sur l'étape Simulateur, les icônes reprennent leur nom dessous (5 déc. 2026, Jules : « dans le simulateur, pas les
  // petites icônes, les icônes avec le texte dessous ; garde la ligne verticale »).
  const surSimulateur = etatBarre.vue === "analyse" && etatBarre.partie === "simulateur";
  // Le CRM aussi (7 déc. 2026, Jules, sur sa maquette) : les icônes seules, sans l'étoile.
  // La page Relances aussi (11 déc. 2026, Jules : « comme le simulateur, les icônes deviennent plus petites, plus d'espace »).
  const surCrm = currentPageName === "CrmTwenty" || currentPageName === "Relances" || currentPageName === "Prospection";
  const surRelation = currentPageName === "Prospection" || currentPageName === "Relances";
  // Prospection et Relances : le rail d'icônes seul, sans texte, comme le simulateur (19 déc. 2026, Jules).
  // Partout maintenant (27 déc. 2026, Jules : « pas les icônes avec le texte, les petites icônes sans le titre ») : le rail
  // de 56 px sur toutes les pages, le nom en bulle au survol.
  const railIcones = barreNue && !nueOuverte;
  const largeurRail = barreNue ? (nueOuverte ? "228px" : railIcones ? "56px" : "88px") : sidebarCollapsed ? "64px" : "228px";
  // Les étapes d'un dossier ouvert sont dans la page, sous son en-tête (même maquette) : la barre du dossier fixe ne reste
  // qu'au projet d'un dossier, où elle compte dans la navigation, 208 px de plus (24 + 184).
  const etapesDansLaPage = dossierCompact && currentPageName === "Analyse";
  // Repliées, les étapes ne gardent que la place de leur bouton : la page reprend le reste (15 déc. 2026, Jules).
  const etapesRepliees = useEtapesRepliees();
  const largeurBarre = dossierCompact && !etapesDansLaPage ? `calc(${largeurRail} + ${etapesRepliees ? LARGEUR_BARRE_REPLIEE : 208}px)` : largeurRail;
  useEffect(() => {
    document.documentElement.style.setProperty("--k-barre-largeur", largeurBarre);
    document.documentElement.style.setProperty("--k-rail-largeur", largeurRail);
    return () => { document.documentElement.style.removeProperty("--k-barre-largeur"); document.documentElement.style.removeProperty("--k-rail-largeur"); };
  }, [largeurBarre, largeurRail]);
  // La vue choisie par un admin : la sienne, celle d'un client, celle d'un mandataire.
  const [apercu, setApercu] = useState(apercuInitial);
  const [autreOpen, setAutreOpen] = useState(false);
  const isChildPage = CHILD_PAGES.includes(currentPageName);

  // Alexis : la page secrète se visite sans barre latérale — rien ne doit y mener.
  // PlancheDossier dessine sa propre barre, réduite aux icônes (1er déc. 2026, Jules).
  // Tokimo (5 déc. 2026, Jules) : la maquette Tokimo Admin dessine sa propre barre, comme une autre plateforme.
  const pagesWithoutNavbar = ['Questionnaire', 'Home', 'Alexis', 'PlancheDossier', 'AppelFenetre', 'Appeler', 'Enregistrer', 'Tokimo'];

  useEffect(() => { choisirApercu(apercu); }, [apercu]);
  // La vue mandataire est un aperçu : être mandataire se décide sur la page Équipe (10 oct. 2026), plus par ce menu.

  const isAdmin = user?.role === "admin";
  const [reglageHalo, setReglageHalo] = useState(false);
  useEffect(() => { if (reglageHaloOuvert(location.search)) setReglageHalo(true); }, [location.search]);
  // La dernière page avant le Feedback : Klock la joint à la remarque, et ne demande plus « C'est sur quelle page ? » (18 déc. 2026).
  useEffect(() => {
    if (/^\/(feedback|adminsuggestions)/i.test(location.pathname)) return;
    try { sessionStorage.setItem("klocka-page-avant-feedback", location.pathname + location.search); } catch { /* navigation privée */ }
  }, [location.pathname, location.search]);
  // Les pages que Jules n'a pas ouvertes à ce compte (acces-pages.js côté serveur).
  // Un mandataire aussi, depuis le 3 déc. 2026 : les pages que Jules lui a fermées dans Accès de l'équipe.
  const pagesFermees = isAdmin || user?.role === "mandataire" ? user?.pages_fermees || [] : [];
  // La page du CRM s'appelle CrmTwenty, son entrée du menu CRM : la garde suit l'entrée.
  const cleDeLaPage = currentPageName === "CrmTwenty" ? "CRM" : currentPageName;
  // L'Assistant caché à quelqu'un (14 nov. 2026) : c'est la page d'accueil ; on l'envoie sur sa première page ouverte au lieu
  // de « Accès réservé ».
  const accueilFerme = currentPageName === "Dashboard" && pagesFermees.includes("Dashboard");
  const premiereOuverte = (isAdmin ? ["AdminProjets", "Analyse", "Prospection", "SimulateurRentabilite", "KData"] : ["MandataireBiens", "MandataireProspection", "MandataireClients", "SimulateurRentabilite"]).find((p) => !pagesFermees.includes(p)) || "Personnalisation";
  const vue = isAdmin ? apercu : user?.role === "mandataire" ? "mandataire" : "client";
  // La visite d'un client (10 déc. 2026, Jules : Suivi > Clients) : pages, temps et écran, sans rien lui montrer. Jamais
  // l'équipe, un mandataire ou le mode présentation (le serveur les écarte aussi).
  useSuiviVisite(!!user && !isAdmin && user.role !== "mandataire" && !PRESENTATION);
  useReponsesFeedback(!!user && !PRESENTATION && !EN_APERCU);
  // Le bon domaine pour la vue (12 nov. 2026, Jules) : un mandataire, ou un admin en vue mandataire, sur
  // app.kpartners.immo ; le reste sur app.klocka.immo. Le passage garde la connexion et la page (server/domaines.js).
  // Tant que le domaine K Partners n'est pas branché, `domaines.kpartners` est vide et rien ne bouge.
  useEffect(() => { allerAuBonDomaine(user, vue, (...a) => base44.request(...a)); }, [user, vue]);
  // Plus de notifications à l'écran (15 nov. 2026, Jules : « supprime complètement les notifications et tout ça ») : ni
  // cloche, ni volet, ni cartes, ni nombre sur le hamburger, ni ligne « Notifications » au menu du téléphone.
  // La couleur d'accent suit l'espace : K Partners (pervenche) côté mandataire.
  useEffect(() => { definirEspace(vue); }, [vue]);
  // Ce qui relève de l'équipe (relances, dossiers, assistant, recherche) ne
  // suit que la vue admin : un admin qui regarde la vue mandataire ou client
  // voit exactement ce que voit un mandataire ou un client.
  const vueAdmin = vue === "admin";
  // La vue dite à la racine (30 oct. 2026, Jules) : dans le Mandataire, plus de jaune ; `ambre` et `jaune`
  // y prennent le sable des notes de l'IA de l'Analyse (`lu-ia`, index.css), fenêtres et menus compris.
  useEffect(() => {
    document.documentElement.dataset.vue = vue;
    return () => { delete document.documentElement.dataset.vue; };
  }, [vue]);
  // L'agent testeur : un outil de super admin, qu'il peut masquer dans Personnalisation (12 oct. 2026).
  // L'agent testeur retiré de l'écran le 16 oct. 2026 (Jules) : ni bouton, ni onglet dans le Suivi.
  const testeurVisible = false;
  // « Il me rappelle » (8 oct. 2026) : sur chaque page de l'équipe qui prospecte (Prospection ouverte).
  const rappelOuvert = vueAdmin && !pagesFermees.includes("Prospection");
  // Le bouton « Rappel » n'a rien à faire sur la page Analyse (16 oct. 2026, Jules) ; un rappel en cours y reste visible.
  // Plus d'icône Rappel nulle part (10 nov. 2026, Jules) ; l'écran d'appel et le bandeau « Rappel à terminer » restent.
  const boutonRappel = false;
  // Ce qui est en retard suit l'admin de page en page : sans ce compteur, un
  // rappel dû n'existe que si l'on retourne au tableau de bord.
  const { data: attend } = useQuery({
    queryKey: ["ce-qui-attend"],
    queryFn: () => base44.request("GET", "/api/assistant/attend"),
    enabled: vueAdmin && !EN_APERCU,
    refetchInterval: 60 * 1000,
    staleTime: 30 * 1000,
  });
  const enRetard = vueAdmin ? attend?.en_retard || 0 : 0;
  // Plus de pastilles ALX ni Intelligence (22 nov. 2026, Jules : « baisse le temps de chargement ») : ni l'une ni l'autre
  // n'est plus au menu, et leurs deux lectures (/api/alx/etat, /api/layer/etat, jusqu'à 10 s en ligne) partaient de
  // chaque page toutes les cinq minutes ; chaque page attendait leur réponse pour se dire chargée.
  // Haka (17 oct. 2026) : ce qui attend dans À valider ; l'entrée du menu n'existe que si Haka est allumé.
  const { data: haka } = useQuery({ queryKey: ["haka-compte"], queryFn: () => base44.request("GET", "/api/haka/propositions/compte"), enabled: vueAdmin && !EN_APERCU, refetchInterval: 60 * 1000, staleTime: 30 * 1000, retry: false });
  const hakaActif = !!haka?.actif;
  const hakaAValider = vueAdmin && hakaActif ? (haka?.moi || 0) + (haka?.commun || 0) : 0;
  // Les messages des mandataires qui attendent une réponse, et de l'autre
  // côté ceux de Klocka que le mandataire n'a pas lus.
  const { data: conversations } = useQuery({
    queryKey: ["k-conversations"],
    queryFn: () => base44.request("GET", "/api/mandataire/admin/conversations"),
    enabled: vueAdmin && !EN_APERCU,
    refetchInterval: 60 * 1000,
    staleTime: 20 * 1000,
  });
  const { data: dossiersMandataire } = useQuery({
    queryKey: ["m-dossiers"],
    queryFn: () => base44.request("GET", "/api/mandataire/dossiers"),
    enabled: vue === "mandataire" && !EN_APERCU,
    refetchInterval: 60 * 1000,
    staleTime: 20 * 1000,
  });
  const nonLusKlocka = vueAdmin ? conversations?.non_lus || 0 : 0;
  const nonLusMandataire = vue === "mandataire" ? (dossiersMandataire?.dossiers || []).reduce((n, d) => n + (d.fil_non_lus || 0), 0) : 0;
  // Tout ce qui n'est pas la vue admin cache l'arrière-boutique.
  const showClientView = vue !== "admin";
  // Dans le cadre d'aperçu de la page Dossiers (6 déc. 2026), ni barre ni éléments flottants.
  const hideNavbar = pagesWithoutNavbar.includes(currentPageName) || EN_APERCU;
  // Le portable pilote l'enregistrement d'un appel (20 déc. 2026, Jules) : chaque onglet de l'équipe sur ordinateur écoute
  // « Enregistrer » et « Terminer » (src/lib/telecommande-appel.js).
  // Sur ordinateur seulement (pointeur fin) : le portable ne peut pas enregistrer un appel téléphonique.
  const surOrdinateur = typeof window !== "undefined" && !window.matchMedia?.("(pointer: coarse)").matches;
  useTelecommandeAppel(vueAdmin && !hideNavbar && surOrdinateur && !PRESENTATION && !EN_APERCU);
  // Le halo : le fond de l'application, posé ici une fois derrière toutes
  // les pages, dont les surfaces sont du verre. La nav s'efface pour le
  // laisser passer, floutant ce qui défile derrière elle.
  //
  // Deux exceptions. L'atelier ALX garde son noir sur son accueil, qui fait
  // tenir ses cartes ; la carte d'un investisseur et la page d'une ville sont
  // des pages de travail comme les autres, et reçoivent le halo. La page ALX
  // de la prospection off-market a le même fond que Prospection. Le dashboard
  // admin le reçoit aussi (5 oct.) : sans lui, il restait sur la couleur de
  // base, les halos sauge du salut ne couvrant que le haut de la page.
  //
  // En clair, pas de halo du tout : le fond est blanc, sans dégradé. En
  // sombre, Personnalisation peut l'éteindre. La bascule du thème est dans la
  // barre latérale et dans la barre du haut de K-Data ; elle écrit la
  // préférence, qui suit le compte.
  const clair = themeEffectif(prefs) === CLAIR;
  // Un dossier ouvert (la Data Room, l'Analyse, toutes ses étapes) : jamais de halo (2 déc. 2026, Jules).
  const dossierOuvert = currentPageName === "Analyse" && !!new URLSearchParams(location.search).get("deal_id");
  // L'ancien halo (FondHalo) n'est plus posé nulle part : depuis le 14 déc. 2026 le mandataire a, comme l'équipe, celui du
  // design system (.k-halo-haut, refonte du 4 déc.).
  // Les cartes du dossier en pleines, pas en verre : le réglage du halo est coupé tant que le dossier est ouvert.
  // Dans l'aperçu de la page Dossiers, le halo et les couleurs choisis restent (6 déc. 2026, Jules : « dans l'aperçu, le
  // même thème, le halo bleu que j'ai mis ») : pas de cadre de dossier sans halo.
  useEffect(() => { definirCadreDossier(dossierOuvert && !EN_APERCU); }, [dossierOuvert]);

  // Les chemins se comparent sans la casse : « /Analyse » et « /analyse »
  // sont la même page, et le lien Dossiers pointe sur le premier.
  const isActivePage = (pageName) => {
    const pageUrl = createPageUrl(pageName).toLowerCase();
    const ici = location.pathname.toLowerCase();
    return ici === pageUrl || ici === pageUrl + '/';
  };

  const closeMobile = () => setIsMobileMenuOpen(false);
  // Le tiroir ouvert, la page derrière ne défile plus sous le doigt.
  useEffect(() => {
    if (!isMobileMenuOpen) return undefined;
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = avant; };
  }, [isMobileMenuOpen]);
  // Le clavier du téléphone : iOS ne réduit pas la page quand il sort, il la
  // recouvre. Sa hauteur, dite en variable, laisse le chat poser sa barre
  // juste au-dessus. Zéro au bureau, où rien ne la lit.
  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    if (!vv) return undefined;
    const mesurer = () => {
      // Un zoom au pincement réduit aussi la vue : ce n'est pas le clavier.
      const h = vv.scale > 1.01 ? 0 : Math.max(0, Math.round(window.innerHeight - vv.height));
      document.documentElement.style.setProperty("--k-clavier", `${h > 80 ? h : 0}px`);
    };
    mesurer();
    vv.addEventListener("resize", mesurer);
    return () => { vv.removeEventListener("resize", mesurer); document.documentElement.style.removeProperty("--k-clavier"); };
  }, []);

  // On est dans K-Data dès que la page ouverte est son tableau de bord ou
  // l'un de ses modules. Ce n'est pas un lien de plus dans le menu : c'est un
  // autre espace, qui échange la barre latérale de Klocka contre sa propre
  // barre du haut.
  const enKData = PAGES_KDATA.some((p) => isActivePage(p));
  // Une page K-Data ouverte dans un cadre — la fenêtre de lecture d'un
  // dossier — ne montre que l'analyse : ni barre du haut, ni déconnexion,
  // ni menu des applications, qui n'ont aucun sens dans une fenêtre qu'on
  // regarde puis qu'on ferme.
  // Le mode téléphone ouvre l'app dans un cadre : elle s'y affiche comme sur
  // un vrai téléphone, pas comme une page intégrée ailleurs.
  const dansUnCadre = typeof window !== "undefined" && window.self !== window.top;
  const enCadre = dansUnCadre && !estApercuTelephone();
  const [apercuTelephone, setApercuTelephone] = useState(false);
  // Paramètres › Affichage › Mode téléphone ouvre le cadre (24 oct. 2026).
  useEffect(() => {
    const ouvrir = (e) => setApercuTelephone(e?.detail?.depart || true);
    window.addEventListener("klocka:mode-telephone", ouvrir);
    return () => window.removeEventListener("klocka:mode-telephone", ouvrir);
  }, []);
  // Les Outils gardent la barre de navigation de Klocka (10 nov. 2026, Jules : K-Vacance le matin, tous les outils
  // l'après-midi, planche « Outils dans le cadre du CRM ») : plus de barre du haut à part. Dans la fenêtre d'un dossier,
  // un outil reste seul, sans barre.
  const modoKData = enKData && vueAdmin && !hideNavbar && enCadre;
  // Le cadre de /CRM autour de toutes les pages Outils, K-Vacance comprise (10 nov. 2026, Jules : « toutes les pages »
  // comme le tableau de bord).
  const cadreOutils = enKData && vueAdmin && !hideNavbar && !enCadre;


  // Ce que chaque entrée du menu dessine : son lien, son icône, sa pastille.
  // La liste et son ordre d'origine vivent dans src/lib/menu.js ; l'ordre
  // et les masques choisis dans Personnalisation s'appliquent au rendu.
  const DETAILS = {
    // « Dashboard » ouvre le Dashboard pour tous (16 oct. 2026, Jules : il ne renvoie plus aux Projets, qui ont leur entrée).
    Dashboard: { to: createPageUrl("Dashboard"), icon: LayoutDashboard, actif: isActivePage("Dashboard"), badge: enRetard || null, badgeColor: "bg-alerte text-white" },
    // Le Dashboard de l'équipe (12 déc. 2026) : quoi faire maintenant, les derniers clients.
    DashboardEquipe: { to: createPageUrl("DashboardEquipe"), icon: Gauge, actif: isActivePage("DashboardEquipe") },
    Semaine: { to: createPageUrl("Semaine"), icon: CalendarDays, actif: isActivePage("Semaine") },
    AdminProjets: { to: createPageUrl("AdminProjets"), icon: Building2, actif: isActivePage("AdminProjets") },
    AValider: { to: createPageUrl("AValider"), icon: ClipboardCheck, actif: isActivePage("AValider"), badge: hakaAValider || null, badgeColor: "bg-menthe text-sur-menthe" },
    Analyse: { to: "/Dossiers", icon: Folder, actif: isActivePage("Analyse") || isActivePage("AdminProjets") || isActivePage("ConversationsMandataires") || isActivePage("MandatsMandataires") || isActivePage("MemoireKlocka"), badge: nonLusKlocka || null, badgeColor: "bg-menthe text-sur-menthe" },
    // « Agents » reste allumé sur les Relances et le Tableau de bord (11 déc. 2026, Jules).
    // « Agents » ouvre Nouveaux (17 déc. 2026, Jules : le calendrier retiré, « à la place, juste le mailing ») ; Prospection
    // et Relances sont à côté, dans les titres. Depuis le 19 déc. 2026, Nouveaux caché, il ouvre la vue d'ensemble des Relances.
    Prospection: { to: createPageUrl("Relances"), icon: Phone, actif: isActivePage("Prospection") || isActivePage("Relances") },
    // Relances (10 déc. 2026, Jules) : la liste du jour, la vue Agents (A, B, C) et les mails des B et des C.
    Relances: { to: createPageUrl("Relances"), icon: ListChecks, actif: isActivePage("Relances") },
    OffMarket: { to: createPageUrl("OffMarket"), icon: Radar, actif: isActivePage("OffMarket") },
    Cerveau: { to: createPageUrl("Cerveau"), icon: Brain, actif: isActivePage("Cerveau") },
    ALX: { to: "/ALX", icon: Compass, actif: isActivePage("ALX") || isActivePage("ALXAtelier") || isActivePage("ALXVilles") || isActivePage("ALXCible") || isActivePage("ALXBilan") },
    // Suivi : l'usage de la plateforme et ce que coûte chaque geste, deux onglets d'une même page.
    SuiviActivite: { to: "/SuiviActivite", icon: ChartColumn, actif: isActivePage("SuiviActivite") },
    // Statistiques (20 nov. 2026, Jules) : les fiches reçues, global et par analyste.
    Objectifs: { to: createPageUrl("Objectifs"), icon: Target, actif: isActivePage("Objectifs") },
    Statistiques: { to: createPageUrl("Statistiques"), icon: ChartColumn, actif: isActivePage("Statistiques") },
    Jeux: { to: createPageUrl("Jeux"), icon: Gamepad2, actif: isActivePage("Jeux") },
    MandataireTableauDeBord: { to: createPageUrl("MandataireTableauDeBord"), icon: ChartColumn, actif: isActivePage("MandataireTableauDeBord") },
    Monitoring: { to: "/Statistiques", icon: Activity, actif: isActivePage("Monitoring") || isActivePage("Statistiques") || isActivePage("SuiviHaka") || isActivePage("CoutsIA") || isActivePage("SuiviAppels") || isActivePage("SuiviExtension") || isActivePage("SuiviMandataires") || isActivePage("SuiviTesteur") || isActivePage("SuiviChat") || isActivePage("SuiviReunion") || isActivePage("SuiviCorrections") || isActivePage("SuiviSimulateur") || isActivePage("SuiviAeo") },
    AdminSuggestions: { to: createPageUrl("AdminSuggestions"), icon: Lightbulb, actif: isActivePage("AdminSuggestions") },
    Feedback: { to: createPageUrl("Feedback"), icon: Lightbulb, actif: isActivePage("Feedback") },
    SimulateurRentabilite: { to: createPageUrl("SimulateurRentabilite"), icon: Calculator, actif: isActivePage("SimulateurRentabilite") },
    AdminClients: { to: createPageUrl("AdminClients"), icon: BookUser, actif: isActivePage("AdminClients") },
    // Le CRM (Twenty), dans Klocka depuis le 5 nov. 2026 : la page /CRM, plus d'onglet dehors.
    KData: { to: createPageUrl("Outils"), icon: Wrench, actif: enKData },
    CRM: { to: createPageUrl("CrmTwenty"), icon: Globe, actif: isActivePage("CrmTwenty") },
    AdminUtilisateurs: { to: createPageUrl("AdminUtilisateurs"), icon: Users, actif: isActivePage("AdminUtilisateurs") },
    Automatismes: { to: createPageUrl("Automatismes"), icon: Workflow, actif: isActivePage("Automatismes") },
    // Modèles (26 oct. 2026) : les documents de Klocka et de K Partners, remplis avec un exemple.
    AdminModeles: { to: createPageUrl("AdminModeles"), icon: LayoutTemplate, actif: isActivePage("AdminModeles") },
    AdminAccesCrm: { to: createPageUrl("AdminAccesCrm"), icon: Lock, actif: isActivePage("AdminAccesCrm") },
    SauvegardeMonday: { to: createPageUrl("SauvegardeMonday"), icon: Archive, actif: isActivePage("SauvegardeMonday") },
    Agents: { to: createPageUrl("Agents"), icon: Contact, actif: isActivePage("Agents") },
    // Offres : les lettres d'intention d'achat, rédigées au chat.
    Offres: { to: createPageUrl("Offres"), icon: FileSignature, actif: isActivePage("Offres") },
    AdminBanque: { to: createPageUrl("AdminBanque"), icon: Landmark, actif: isActivePage("AdminBanque") },
    // Tokimo (6 nov. 2026) : l'analyse des opérations présentées à Tokimo.
    Tokimo: { to: createPageUrl("Tokimo"), icon: FileSpreadsheet, actif: isActivePage("Tokimo") },
    // Emailing : les séquences des leads et les mails de la plateforme (Resend).
    Emailing: { to: createPageUrl("Emailing"), icon: Mail, actif: isActivePage("Emailing") },
    AdminPresentations: { to: "/Presentations", icon: Presentation, actif: isActivePage("AdminPresentations") },
    AdminLeadMagnets: { to: createPageUrl("AdminLeadMagnets"), icon: Magnet, actif: isActivePage("AdminLeadMagnets") },
    AdminRessources: { to: createPageUrl("AdminRessources"), icon: BookOpen, actif: isActivePage("AdminRessources") },
    AdminPortail: { to: createPageUrl("AdminPortail"), icon: UserPlus, actif: isActivePage("AdminPortail") },
    AdminEquipe: { to: createPageUrl("AdminEquipe"), icon: Users, actif: isActivePage("AdminEquipe") },
    AdminMandataires: { to: createPageUrl("AdminMandataires"), icon: MapPin, actif: isActivePage("AdminMandataires") },
    MandataireProspection: { to: createPageUrl("MandataireProspection"), icon: MapPin, actif: isActivePage("MandataireProspection") },
    MandataireClients: { to: createPageUrl("MandataireClients"), icon: Users, actif: isActivePage("MandataireClients") },
    MandataireDocuments: { to: createPageUrl("MandataireDocuments"), icon: LibraryBig, actif: isActivePage("MandataireDocuments") },
    MandataireBiens: { to: createPageUrl("MandataireBiens"), icon: Folder, actif: ["MandataireBiens", "MandataireEstimation", "MandataireMandat", "MandataireDossier", "MandataireMarche"].some(isActivePage), badge: nonLusMandataire || null, badgeColor: "bg-menthe text-sur-menthe" },
    MandataireEstimation: { to: createPageUrl("MandataireEstimation"), icon: Calculator, actif: isActivePage("MandataireEstimation") },
    MandataireMandat: { to: createPageUrl("MandataireMandat"), icon: FileSignature, actif: isActivePage("MandataireMandat") },
    MandataireDossier: { to: createPageUrl("MandataireDossier"), icon: Folder, actif: isActivePage("MandataireDossier"), badge: nonLusMandataire || null, badgeColor: "bg-menthe text-sur-menthe" },
    ConversationsMandataires: { to: createPageUrl("ConversationsMandataires"), icon: MessagesSquare, actif: isActivePage("ConversationsMandataires"), badge: nonLusKlocka || null, badgeColor: "bg-menthe text-sur-menthe" },
    MandataireMarche: { to: createPageUrl("MandataireMarche"), icon: Presentation, actif: isActivePage("MandataireMarche") },
    MandataireOffMarket: { to: createPageUrl("MandataireOffMarket"), icon: Radar, actif: isActivePage("MandataireOffMarket") },
    MandataireProjets: { to: createPageUrl("MandataireProjets"), icon: Building2, actif: isActivePage("MandataireProjets") },
    // Paramètres reste allumé sur toutes ses pages, ce qui était Administration compris (14 nov. 2026, Jules).
    Personnalisation: { to: createPageUrl("Personnalisation"), icon: user?.role === "admin" || user?.role === "mandataire" ? CircleUser : Palette, actif: isActivePage("Personnalisation") || (vue === "admin" && GROUPE_PARAMETRES.entrees.some((e) => isActivePage(e.cle) || (e.aussi || []).some(isActivePage))) },
    MesProjets: { to: createPageUrl("MesProjets"), icon: Building2, actif: isActivePage("MesProjets") },
    MesPresentations: { to: createPageUrl("MesPresentations"), icon: Presentation, actif: isActivePage("MesPresentations") },
    Vision: { to: createPageUrl("Vision"), icon: Eye, actif: isActivePage("Vision") },
    Ressources: { to: createPageUrl("Ressources"), icon: BookOpen, actif: isActivePage("Ressources") },
    Formation: { to: createPageUrl("Formation"), icon: GraduationCap, actif: isActivePage("Formation") },
    PlanPatrimoine: { to: createPageUrl("PlanPatrimoine"), icon: TrendingUp, actif: isActivePage("PlanPatrimoine") },
  };

  // La barre latérale (maquette du 28 septembre 2026) : la marque et le
  // repli ; Klocka | K-Data ; la vue ; les pages avec leur nom ; « Autre » ;
  // en bas le compte, l'autre compte, le thème, la déconnexion. Repliée,
  // elle devient un rail d'icônes. Sur mobile, la même chose dans un tiroir.
  const sidebarContent = (isMobile = false) => {
    const replie = barreNue && !isMobile ? !nueOuverte : sidebarCollapsed && !isMobile && !barreOuverteAuSurvol;
    const empile = barreNue && !isMobile && replie && !railIcones;
    const compact = dossierCompact && !isMobile;
    // Le menu principal et « Autre », tels que la personne les a rangés dans
    // Personnalisation (glisser-déposer d'un groupe à l'autre).
    // L'équipe (17 oct. 2026, Jules) : un menu fixe, avec ses groupes Relations et Administration, et Paramètres en bas.
    // Les mandataires (18 oct. 2026, Jules) : la même structure, leur menu à eux.
    const menuEquipe = (vue === "admin" && !showClientView) || vue === "mandataire";
    const { principal: tousLesLiens, autre: autresLiens } = vue === "mandataire" ? menuMandataire(prefs.menu_masques || [], { fermees: isAdmin ? [] : pagesFermees })
      : menuEquipe ? menuAdmin(prefs.menu_masques || [], { email: user?.email, gereAcces: !!user?.gere_les_acces, fermees: pagesFermees }) : repartir(
      vue === "mandataire" ? ENTREES_MANDATAIRE : showClientView ? ENTREES_CLIENT : ENTREES_ADMIN,
      showClientView ? [] : ENTREES_AUTRE,
      { ordre: prefs.menu_ordre, masques: (prefs.menu_masques || []).filter((c) => !(showClientView ? ENTREES_CLIENT : []).some((e) => e.fixe && e.cle === c)), menuAutre: prefs.menu_autre },
    );
    const entrees = compact ? ENTREES_DOSSIER : tousLesLiens;
    const autres = compact ? [] : autresLiens;
    const initiale = (user?.full_name || user?.email || "U").charAt(0).toUpperCase();
    const nomCourt = (() => {
      const mots = String(user?.full_name || "").trim().split(/\s+/).filter(Boolean);
      if (mots.length >= 2) return `${mots[0]} ${mots[mots.length - 1].charAt(0).toUpperCase()}.`;
      return mots[0] || user?.email?.split("@")[0] || "";
    })();
    // Au téléphone, 40 px : la taille d'un doigt.
    const bouton = "grid h-8 w-8 place-items-center rounded-[8px] text-ardoise transition-colors hover:bg-rail-actif hover:text-encre max-md:h-10 max-md:w-10";
    // Le mandataire aussi, sans bande (14 déc. 2026, Jules : le style de l'admin) : son logo K Partners prend la place de l'étoile.
    const sansBande = !isMobile && currentPageName !== "Emailing" && !cadreOutils;
    return (
      <div className="flex h-full flex-col">
        {/* La marque, et le repli. Côté équipe, sur ordinateur, plus de logo ni de bande : les icônes remontent (25 nov. 2026,
            Jules : « enlève le logo Klocka en haut à gauche », puis « remonte les icônes »). */}
        {!sansBande && <div className={`k-barre-marque flex h-[56px] flex-shrink-0 items-center ${replie ? "justify-center" : "gap-2.5 pl-4 pr-2.5"}`}>
          {currentPageName === "Emailing" || cadreOutils ? (
            // Dans l'Emailing et les Outils, la marque laisse la place au logo posé par la page au-dessus de la barre.
            <span aria-hidden="true" className="h-6" />
          ) : vue === "mandataire" ? (
            // Côté mandataire, le logo K Partners à la place de Klocka OS (25 oct. 2026, Jules).
            <Link to={createPageUrl("Dashboard")} onClick={isMobile ? closeMobile : undefined} className="flex items-center" title="K Partners">
              <LogoKP fond="theme" className={replie ? "text-[22px]" : "text-[26px]"} />
            </Link>
          ) : (
            // Plus de logo Klocka (25 nov. 2026, Jules) ; il reste dans le code (MarqueKlocka, LogoKlocka).
            <span aria-hidden="true" className="h-6" />
          )}
          {isMobile && (
            <Button variant="ghost" size="icon" onClick={closeMobile} className="ml-auto text-ardoise hover:text-encre">
              <X className="w-5 h-5" />
            </Button>
          )}
        </div>}

        {/* Plus de bascule Klocka | Outils (9 nov. 2026, Jules) : Outils est une entrée du menu. Avec elle, les lignes de la
            barre gardaient deux hauteurs, repliée et ouverte, et la souris tombait sur une autre page à l'ouverture. */}
        {/* « Nouveau chat » retiré de la barre le 17 oct. 2026 (Jules). */}

        {/* L'étoile de Klocka en haut de la barre, au-dessus de l'Assistant, côté équipe (29 nov. 2026, Jules : « mets le
            logo en haut, au-dessus de l'assistant, pour les admins »). Elle mène au Dashboard. */}
        {sansBande && vue === "admin" && !(surCrm && replie) && (
          <Link to={createPageUrl("Dashboard")} onClick={isMobile ? closeMobile : undefined} title="Klocka"
            className={`mt-4 flex flex-none ${empile || replie ? "justify-center" : "pl-4"}`}>
            {/* L'étoile seule, sans fond, 28 px (moins grande, 29 nov. 2026, Jules), à la couleur du texte (blanche en sombre, foncée en clair). */}
            <EtoileKlocka />
          </Link>
        )}
        {sansBande && vue === "mandataire" && !(surCrm && replie) && (
          <Link to={createPageUrl("Dashboard")} onClick={isMobile ? closeMobile : undefined} title="K Partners"
            className={`mt-4 flex flex-none ${empile || replie ? "justify-center" : "pl-4"}`}>
            <LogoKP fond="theme" className={replie || empile ? "text-[22px]" : "text-[26px]"} />
          </Link>
        )}

        {/* Les pages. Rail empilé : retrait intérieur plutôt que marge, sinon la liste qui défile rogne la pastille de la
            première entrée, qui dépasse de 4 px au-dessus de son rond (4 déc. 2026). */}
        <div className={`${empile ? "mt-5 pt-1.5" : sansBande ? "mt-4" : "mt-7"} flex-1 overflow-y-auto pb-4 ${empile ? "px-1" : "px-3"}`}>
          <div className={`flex flex-col ${empile ? "gap-4" : "gap-0.5"}`}>
            {entrees.map((e) => {
              // Un groupe (Relations, Administration) : une seule entrée, vers sa première page ; actif sur toutes ses pages.
              if (e.groupe) {
                const premiere = e.entrees[0];
                // Plus de projets récents sous « Administration » ni de biens récents sous « Biens » (31 oct. 2026, Jules).
                return <LienRail details={DETAILS} replie={replie} empile={empile} bulle={compact} onNaviguer={isMobile ? closeMobile : undefined} key={e.cle} e={e}
                  to={DETAILS[premiere.cle]?.to} icon={{ Relations: Handshake, Prospection: MapPin, Biens: Folder }[e.groupe] || ShieldCheck} actif={e.entrees.some((x) => DETAILS[x.cle]?.actif)}
                  badge={e.entrees.map((x) => DETAILS[x.cle]?.badge).find(Boolean) || null} badgeColor={e.entrees.map((x) => DETAILS[x.cle]?.badge && DETAILS[x.cle]?.badgeColor).find(Boolean)} />;
              }
              const lien = <LienRail details={DETAILS} replie={replie} empile={empile} bulle={compact} onNaviguer={isMobile ? closeMobile : undefined} key={e.cle} e={e} ferme={pagesFermees.includes(e.cle)} />;
              // Feedback : au survol, le panneau s'ouvre à côté du menu, sans quitter la page.
              return ["AdminSuggestions", "Feedback"].includes(e.cle) && !isMobile ? <FeedbackSurvol key={e.cle}>{lien}</FeedbackSurvol> : lien;
            })}
          </div>
          {(autres.length > 0 || (isAdmin && !showClientView && AFFICHER_DOUBLE_CHECK)) && (
            <div className="mt-4">
              <button
                type="button"
                onClick={() => setAutreOpen((v) => !v)}
                aria-expanded={autreOpen}
                aria-label="Autre" title="Autre"
                className={`flex items-center rounded-[10px] text-ardoise transition-colors hover:text-encre ${replie ? "mx-auto h-9 w-9 justify-center" : "h-9 gap-1.5 px-3 text-[15px]"}`}
                style={{ background: "transparent" }}
              >
                {!replie && <span>Autre</span>}
                <ChevronDown className={`h-4 w-4 transition-transform ${autreOpen ? "rotate-180" : ""}`} />
              </button>
              {autreOpen && (
                <div className="animate-in fade-in slide-in-from-top-1 duration-150 mt-0.5 flex flex-col gap-0.5">
                  {autres.map((e) => {
              const lien = <LienRail details={DETAILS} replie={replie} empile={empile} onNaviguer={isMobile ? closeMobile : undefined} key={e.cle} e={e} ferme={pagesFermees.includes(e.cle)} />;
              // Feedback : au survol, le panneau s'ouvre à côté du menu, sans quitter la page.
              return ["AdminSuggestions", "Feedback"].includes(e.cle) && !isMobile ? <FeedbackSurvol key={e.cle}>{lien}</FeedbackSurvol> : lien;
            })}
                  {AFFICHER_DOUBLE_CHECK && isAdmin && !showClientView && <LienRail details={DETAILS} replie={replie} empile={empile} onNaviguer={isMobile ? closeMobile : undefined} e={{ cle: "AdminBrouillons", label: "Double Check" }} to={createPageUrl("AdminBrouillons")} icon={ClipboardCheck} actif={isActivePage("AdminBrouillons")} />}
                </div>
              )}
            </div>
          )}
        </div>

        {/* La vue (18 oct. 2026, Jules) : au-dessus de Paramètres, avec son icône ; un clic passe à la vue suivante
            (Admin, Client, Mandataire), sans menu. Elle vivait en haut de la barre, sous le choix Klocka | Outils. */}
        {/* La barre repliée de la page Projets ne garde en bas que le bouton qui l'ouvre (14 nov. 2026, Jules, sur une
            capture) : la vue, Paramètres et la déconnexion sont dans la barre ouverte. */}
        {isAdmin && !empile && !compact && !(surCrm && replie && !isMobile) && (
          <div className={`flex-shrink-0 pb-0.5 ${replie ? "" : "px-3"}`}>
            {(() => {
              const vues = [["admin", "Admin"], ["client", "Client"], ["mandataire", "Mandataire"]];
              const i = Math.max(0, vues.findIndex(([k]) => k === apercu));
              const suivante = vues[(i + 1) % vues.length][0];
              return (
                <button type="button" onClick={() => { choisirApercu(suivante); setApercu(suivante); }}
                  aria-label={`Vue ${vues[i][1]} : passer à la vue ${vues[(i + 1) % vues.length][1]}`} title={`Vue ${vues[i][1]} · cliquer pour passer à ${vues[(i + 1) % vues.length][1]}`}
                  className={`relative flex w-full items-center rounded-[10px] text-ardoise transition-colors hover:bg-rail-actif hover:text-encre ${replie ? "mx-auto h-9 w-9 justify-center" : "h-9 gap-2.5 px-3"}`} style={{ background: "transparent" }}>
                  <Eye className="h-[17px] w-[17px] flex-none" strokeWidth={1.7} />
                  {!replie && <><span className="flex-1 truncate text-left text-[15px]">Vue</span><span className="text-[12.5px] text-brume">{vues[i][1]}</span></>}
                </button>
              );
            })()}
          </div>
        )}
        {/* Paramètres, en bas de la barre (17 oct. 2026, Jules) : l'ancien « Compte », avec le Suivi dedans. Retiré sur
            ordinateur le 25 nov. 2026 (Jules : « enlève le truc Paramètres en bas à gauche ») : la carte profil en haut à
            droite y mène ; il reste au téléphone, qui n'a pas cette carte. */}
        {menuEquipe && !empile && isMobile && (
          <div className={`flex-shrink-0 pb-2 ${replie ? "" : "px-3"}`}>
            <LienRail details={DETAILS} replie={replie} empile={empile} onNaviguer={isMobile ? closeMobile : undefined} e={{ cle: "Personnalisation", label: "Paramètres" }} icon={Settings} />
          </div>
        )}
        {/* Le compte. */}
        <div className={`mt-auto flex-shrink-0 ${empile ? "" : "border-t border-trait"} ${replie ? "flex flex-col items-center gap-1 py-3" : `flex items-center gap-2 py-3 ${isMobile ? "px-3" : "px-4"}`}`}>
          {/* « Assistant Klocka · Discuter » retiré du bas de la barre le 17 oct. 2026 (Jules). */}
          {/* Au bureau, la déconnexion reste sous la souris quand la barre s'ouvre (9 nov. 2026, Jules) ; à droite au téléphone. */}
          {isMobile && <span className="min-w-0 flex-1" />}
          {/* La roue des Paramètres, juste au-dessus du bouton qui ouvre la barre repliée (14 nov. 2026, Jules) ; ouverte, la
              barre montre « Paramètres » en entier, plus haut. */}
          {/* Retirée avec « Paramètres » le 25 nov. 2026 : la carte profil y mène. */}
          {empile && isMobile && (
            <Link to={DETAILS.Personnalisation?.to || createPageUrl("Personnalisation")} aria-label="Paramètres" title="Paramètres"
              className={`${bouton} ${DETAILS.Personnalisation?.actif ? "bg-rail-actif !text-encre" : ""}`}>
              <Settings className="h-4 w-4" strokeWidth={1.7} />
            </Link>
          )}
          {barreNue && !isMobile && (
            <button type="button" onClick={basculerNue} aria-expanded={nueOuverte} aria-label={nueOuverte ? "Replier la barre" : "Ouvrir la barre"} title={nueOuverte ? "Replier la barre" : "Ouvrir la barre"} className={bouton} style={{ background: "transparent" }}>
              <PanelLeft className="h-4 w-4" strokeWidth={1.7} />
            </button>
          )}
          {!empile && !((compact || surCrm) && replie && !isMobile) && (
            <button type="button" onClick={() => base44.auth.logout(window.location.origin + '/Connexion')} aria-label="Déconnexion" title="Déconnexion" className={bouton} style={{ background: "transparent" }}>
              <LogOut className="h-4 w-4" strokeWidth={1.7} />
            </button>
          )}
        </div>
      </div>
    );
  };

  // Ce qui occupe le haut et le bas de l'écran du téléphone, dit en variables :
  // main s'en écarte, et le chat (index.css, .k-chat-hauteur) cale sa barre
  // juste au-dessus. Au bureau, rien ne les lit.
  const ongletsMobile = !hideNavbar && showClientView;
  const assistantVisible = vueAdmin && !hideNavbar && !enKData && !["Dashboard", "Analyse"].includes(currentPageName);
  // Avec la barre du bas (client, mandataire), plus de barre du haut au téléphone (24 oct. 2026, Jules) : il ne reste que l'encoche.
  // Le mandataire garde une bande de 3 rem sous l'encoche, sans barre : le logo kp à gauche, la cloche à droite (25 oct. 2026, Jules).
  const hautMobile = hideNavbar || (modoKData && enCadre) ? "0px" : ongletsMobile ? (vue === "mandataire" ? "calc(3rem + env(safe-area-inset-top))" : "env(safe-area-inset-top)") : "calc(3.5rem + env(safe-area-inset-top))";
  const basMobile = hideNavbar || modoKData
    ? "0px"
    // Le mandataire n'a plus de barre du bas (27 oct. 2026, Jules) : le menu s'ouvre du hamburger, en haut à droite.
    : ongletsMobile && vue !== "mandataire"
      ? "calc(3.5rem + env(safe-area-inset-bottom))"
      : assistantVisible && currentPageName !== "Note"
        ? "calc(4.5rem + env(safe-area-inset-bottom))"
        : "env(safe-area-inset-bottom)";

  return (
    // `overflow-x-clip` plutôt que `hidden` : `hidden` créerait un conteneur de
    // défilement qui casserait les positions `sticky` des pages.
    <div className="min-h-screen flex w-full bg-fond relative overflow-x-clip" style={{ "--k-haut-mobile": hautMobile, "--k-bas-mobile": basMobile }}>
      <style>{globalTooltipStyles}</style>
      {/* Le halo doux en haut de l'écran (4 déc. 2026, refonte « tableau de bord ») : index.css, .k-halo-haut. */}
      {(!hideNavbar || EN_APERCU) && <div aria-hidden="true" className="k-halo-haut" />}
      {/* Le réglage du halo, à l'essai sur la vraie page (5 déc. 2026, Jules) : ?reglage-halo dans l'adresse, admins seuls. */}
      {isAdmin && !hideNavbar && reglageHalo && <ReglageHalo onFermer={() => setReglageHalo(false)} />}
      {/* L'onglet « Se connecter en tant que » (3 déc. 2026, Jules) : qui on regarde, et le retour à son compte. */}
      <BandeauEnTantQue user={user} />
      {/* Un client sur le simulateur, ses questions à l'IA (5 déc. 2026, Jules) : toute l'équipe est prévenue, en bas de l'écran. */}
      {isAdmin && !showClientView && !EN_APERCU && currentPageName !== "Tokimo" && <NotificationsSimulateur />}
      {/* Les questions du clone (18 déc. 2026, Jules) : pour Jules seul, le serveur ne rend rien aux autres. */}
      {isAdmin && !showClientView && !EN_APERCU && !PRESENTATION && <QuestionsDuClone />}
      {/* Le cercle autour du pointeur (22 déc. 2026, Jules) : Jules seul (super admin), éteint dans Paramètres > Apparence. */}
      {user?.gere_les_acces && prefs?.point_souris !== false && <PointSouris />}
      {/* Le brief avant une présentation, à celui qui vient d'assigner un projet à un client (19 déc. 2026, Jules). */}
      {isAdmin && !showClientView && !EN_APERCU && !PRESENTATION && <BriefsRecus />}
      {apercuTelephone && <ApercuTelephone departInitial={typeof apercuTelephone === "string" ? apercuTelephone : null} onFermer={() => setApercuTelephone(false)} />}

      {modoKData || EN_APERCU ? null : (
        <>
          {/* La barre du dossier (essai du 1er déc. 2026, src/lib/barre-dossier.js) : ici, et non dans les pages, pour rester
              en place du dossier au projet (« il faut que ce soit smooth »). */}
          {!hideNavbar && dossierCompact && !etapesDansLaPage && <BarreEtapesDossier vueParDefaut={currentPageName === "AdminProjets" ? "projet" : null} />}
          {/* La barre latérale de bureau ; repliée, un rail d'icônes. */}
          {!hideNavbar && (
            <aside
              data-zone="barre"
              className={`k-barre-laterale hidden md:flex fixed left-0 top-0 z-40 h-screen flex-col transition-[width] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${barreNue ? "k-barre-nue" : "k-points rounded-r-[24px] border-y border-r border-trait k-verre-barre before:rounded-r-[24px]"} ${barreNue ? (nueOuverte ? "w-[228px]" : railIcones ? "w-[56px]" : "w-[88px]") : sidebarCollapsed && !barreOuverteAuSurvol ? "w-[64px]" : "w-[228px]"} ${barreOuverteAuSurvol && !barreNue ? "k-verre-epais shadow-[0_20px_50px_rgb(0_0_0/0.28)]" : ""}`}
              style={{ paddingTop: "env(safe-area-inset-top)" }}
              onMouseEnter={sidebarCollapsed && !barreNue ? () => survolerBarre(true) : undefined}
              onMouseLeave={sidebarCollapsed && !barreNue ? () => survolerBarre(false) : undefined}
            >
              {sidebarContent(false)}
            </aside>
          )}

          {/* Mobile Top Bar : sa hauteur compte l'encoche, comme le haut de main. Seulement pour l'équipe : client et
              mandataire ont le menu dans la barre du bas (24 oct. 2026). */}
          {!hideNavbar && !ongletsMobile && (
            <div className="md:hidden fixed top-0 left-0 right-0 z-50 k-verre-barre border-b border-trait flex items-center justify-between gap-2 px-4" style={{ height: "var(--k-haut-mobile)", paddingTop: "env(safe-area-inset-top)" }}>
              {isChildPage ? (
                <Button variant="ghost" size="icon" onClick={() => navigate(-1)} className="text-encre -ml-2">
                  <ChevronLeft className="w-5 h-5" />
                </Button>
              ) : (
                <Link to={createPageUrl("Dashboard")} className="flex items-center">
                  {/* L'étoile seule, comme en haut de la barre sur ordinateur (21 déc. 2026, Jules : « c'est marqué Klocka, l'ancien truc »). */}
                  <EtoileKlocka />
                </Link>
              )}
              <div className="flex items-center gap-1">
                {testeurVisible && <BoutonTesteur compact vue={vue} />}
                {boutonRappel && <BoutonRappel compact />}
                {/* La recherche : ⌘K n'existe pas au téléphone. */}
                {vueAdmin && (
                  <Button variant="ghost" size="icon" onClick={() => setRechercheOuverte(true)} className="text-encre" aria-label="Rechercher" title="Rechercher">
                    <Search className="w-5 h-5" />
                  </Button>
                )}
                <Button variant="ghost" size="icon" onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)} className="text-encre" aria-label={isMobileMenuOpen ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={isMobileMenuOpen}>
                  {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </Button>
              </div>
            </div>
          )}

          {/* Mobile Sidebar Overlay */}
          {isMobileMenuOpen && !hideNavbar && (
            <>
              <div className="md:hidden fixed inset-0 bg-fond/60 z-40 animate-in fade-in duration-200" onClick={closeMobile} />
              <aside data-zone="barre" className="k-points md:hidden fixed top-0 left-0 h-[100dvh] w-[280px] max-w-[85vw] z-50 k-verre-barre k-verre-epais animate-in slide-in-from-left duration-200 ease-out" style={{ boxShadow: "inset -1px 0 0 rgb(var(--k-encre-rgb) / 0.08)", paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
                {sidebarContent(true)}
              </aside>
            </>
          )}
        </>
      )}

      {/* Main Content */}
      <main
        data-zone="fond"
        style={{ "--k-grid-marge": "0px" }}
        className={`k-points k-contenu relative z-10 flex-1 min-w-0 max-w-full max-md:overflow-x-clip ${
          modoKData ? "" : !hideNavbar ? (barreNue ? `${dossierCompact && !etapesDansLaPage ? (etapesRepliees ? (nueOuverte ? "md:pl-[300px]" : railIcones ? "md:pl-[128px]" : "md:pl-[160px]") : nueOuverte ? "md:pl-[436px]" : railIcones ? "md:pl-[264px]" : "md:pl-[296px]") : nueOuverte ? "md:pl-[228px]" : railIcones ? "md:pl-[56px]" : "md:pl-[88px]"} md:transition-[padding-left] md:duration-500 md:ease-[cubic-bezier(0.22,1,0.36,1)]` : sidebarCollapsed ? "md:pl-[64px] md:transition-[padding-left] md:duration-200" : "md:pl-[228px] md:transition-[padding-left] md:duration-200") : ""
        } ${
          modoKData
            ? (enCadre ? "" : "pt-[calc(3.5rem+env(safe-area-inset-top))]")
            : !hideNavbar
              ? "pt-[var(--k-haut-mobile)] md:pt-0 pb-[var(--k-bas-mobile)] md:pb-0"
              : ""
        }`}
      >
        {/* Entrée animée en CSS, sans animation de sortie : une sortie qui
            n'aboutit pas (framer-motion + layoutId) laissait l'écran noir. */}
        {/* `main` porte 56px de padding en haut sous la barre de K-Data : une
            hauteur minimale d'un écran plein y ajoutait 56px de vide en bas,
            sous les cartes qui, elles, tombent juste. */}
        <div key={`${location.pathname}|${vue}`} className={`animate-in fade-in slide-in-from-right-4 duration-300 ease-out ${modoKData ? (enCadre ? "min-h-[100dvh]" : "min-h-[calc(100dvh-3.5rem)]") : "min-h-screen"}`}>
          {/* Les pages d'un groupe du menu (Relations, Administration) : leurs onglets en tête, pour passer de l'une à l'autre. */}
          {/* Plus d'onglets de groupe pour Paramètres (14 nov. 2026, Jules) : Modèles et Suivi sont à droite de ses sections. */}
          {((vue === "admin" && !showClientView) || vue === "mandataire") && !hideNavbar && groupeDe(currentPageName, vue) && groupeDe(currentPageName, vue).cle !== "Parametres" && (
            <nav aria-label={groupeDe(currentPageName, vue).groupe} className="flex justify-center px-4 pt-4 max-md:pt-4">
              <div className="inline-flex gap-0.5">
                {groupeDe(currentPageName, vue).entrees.filter((x) => (!x.gereLesAcces || user?.gere_les_acces) && !pagesFermees.includes(x.cle) && (x.cle === currentPageName || !masquesDe(user?.email).includes(x.cle))).map((x) => {
                  const ici = currentPageName === x.cle || DETAILS[x.cle]?.actif;
                  return (
                    <Link key={x.cle} to={DETAILS[x.cle]?.to || createPageUrl(x.cle)} aria-current={ici ? "page" : undefined}
                      className={`inline-flex h-7 items-center rounded-full px-3 text-[13px] transition-colors max-md:h-10 ${ici ? "bg-rail-actif text-encre" : "text-craie hover:bg-relief hover:text-encre"}`}>
                      {x.label}
                    </Link>
                  );
                })}
              </div>
            </nav>
          )}
          {/* L'espace K Partners : chaque écran entre d'un fondu et d'une légère montée (1er nov. 2026, Jules). */}
          {vue === "mandataire"
            ? <div key={location.pathname} className="k-entree-page">{accueilFerme ? <Navigate to={createPageUrl(premiereOuverte)} replace /> : pagesFermees.includes(cleDeLaPage) ? <AccesReserve /> : children}</div>
            : pagesFermees.includes(cleDeLaPage) ? <AccesReserve /> : cadreOutils ? <CadreOutils page={currentPageName}>{children}</CadreOutils> : children}
        </div>
      </main>

      {/* Signaler quelque chose sans quitter la page : l'icône reste en haut à
          droite, le panneau s'ouvre dessous et la remarque part de là. */}

      {/* L'assistant suit l'admin de page en page, côté Klocka seulement :
          K-Data répond à une question de marché, pas à un dossier client. */}
      {/* La page Note est déjà l'assistant, en grand : pas de pilule en double. */}
      {/* La pilule flottante se tait sur le dashboard : le chat y est déjà. */}
      {/* La bulle ronde de l'assistant en bas à droite RETIRÉE le 20 déc. 2026 (Jules : « enlève le truc assistant, mets
          Klock à la place ») ; le composant reste dans components/AssistantFlottant.jsx. */}
      {/* Le petit Klock du coin (19 déc. 2026, Jules) : le Feedback sans quitter la page, aux admins sauf Paul ; pas sur la
          page Feedback, où Klock est déjà en grand. */}
      {vueAdmin && !hideNavbar && !PRESENTATION && !EN_APERCU && user?.email !== "paul.dz@klocka.immo" && !["AdminSuggestions", "Feedback"].includes(currentPageName) && (
        <KlockDuCoin />
      )}
      {/* Dès l'arrivée, sur n'importe quelle page de l'équipe (16 oct. 2026, Jules) : l'annonce d'AK, une fois ; puis « Quoi de neuf », une fois par jour. */}
      {/* « Quoi de neuf » n'est plus une fenêtre (18 oct. 2026, Jules) : les nouveautés arrivent dans le mail « Ma journée ». */}
      {/* Les messages d'AK, en bas à gauche (16 oct. 2026, Jules) : la fiche pré-analysée, et la discussion. */}
      {/* AK (sa tête en bas à gauche, ses messages) retiré de la barre et de l'écran le 17 oct. 2026 (Jules). */}

      {/* La recherche du rail, et ⌘K. */}
      {vueAdmin && <RechercheRapide ouvert={rechercheOuverte} onFermer={() => setRechercheOuverte(false)} />}
      {/* « Il me rappelle » : le bouton en haut à droite (dans la barre au téléphone), l'écran d'appel et le bandeau « Rappel à terminer ». */}
      {/* Le coin en haut à droite, sur ordinateur : ce qu'une page y pose (la pilule des boîtes du Dashboard, par `#k-haut-droite`), et l'icône Rappel, seule, dans la marge du coin, pour ne jamais couvrir le bouton d'un en-tête. */}
      {vueAdmin && !hideNavbar && !modoKData && (
        <>
          {/* Les pilules qu'une page pose dans le coin s'arrêtent à gauche de la photo de profil (25 nov. 2026). */}
          <div id="k-haut-droite" className={`k-flottant-haut fixed right-[76px] top-[22px] z-40 flex items-start gap-3 empty:hidden max-md:hidden`} />
          {/* L'agent testeur (10 oct. 2026), à gauche du rappel : un clic, et l'IA audite la page ouverte dans un bac à sable. */}
          {testeurVisible && <div className={`k-flottant-haut fixed ${boutonRappel ? "right-[60px]" : "right-3"} top-3 z-40 max-md:hidden`}><BoutonTesteur vue={vue} /></div>}
          {boutonRappel && <div className="k-flottant-haut fixed right-3 top-3 z-40 max-md:hidden"><BoutonRappel /></div>}
          {/* Une fiche commerciale arrivée : « je la rentre ? Oui / Non », en fenêtre, d'elle-même (20 oct. 2026, Jules). */}
          <PopupFicheRecue />
          {/* Le compte rendu d'un transfert à sourcing@ (23 nov. 2026, Jules) : un clic ouvre sa conversation, la croix le range dans À faire. */}
          <PopupTransfert />
          {/* Le record de l'équipe (22 nov. 2026, Jules) : aux admins, une fois par semaine à la première ouverture. */}
          <RecordEquipe />
          {/* Le tour du jour (13 déc. 2026, Jules) : ce qui est nouveau dans la plateforme, en slides, une fois par jour de
              nouveautés, aux admins (src/lib/tour-du-jour.js). */}
          <TourDuJour />
          {/* Garder le contact quitte l'arrivée (13 déc. 2026, Jules : « trop de pop-up ; uniquement dans le mode Relation ») :
              montée par la page Relances, mode Relation. */}
          {/* La fenêtre « présentations de la semaine » (6 / 8) RETIRÉE le 11 déc. 2026 (Jules : « enlève le truc 6/8 présentations ») ;
              composant gardé dans components/objectifs/Presentations.jsx. */}
          {/* Les récaps de la semaine reçus (27 nov. 2026, Jules) : à l'ouverture, à partir du lundi qui suit leur envoi. */}
          <RecapsRecus />
          {/* Le portable de l'équipe (9 déc. 2026) : « Recevoir les appels sur ce téléphone », dans Klocka installée sur le téléphone. */}
          <CarteRecevoirAppels />
        </>
      )}
      {/* La photo de profil en haut à droite, sur ordinateur (25 nov. 2026, Jules) : au survol, les Paramètres, la vue et la
          déconnexion (src/components/MenuProfil.jsx) ; depuis, une rangée en verre des entrées du Compte et « Voir plus ».
          Son haut sur celui de « À faire » et des pilules du coin (16 px). */}
      {(vueAdmin || vue === "mandataire") && !hideNavbar && !modoKData && (
        <div className="k-flottant-haut fixed right-4 top-4 z-40 max-md:hidden">
          {/* Le micro a quitté la carte (1er déc. 2026, Jules) : il est à gauche de Note, sur la page de l'assistant (ChoixEpingle). */}
          <MenuProfil user={user} vue={vue} onDeconnexion={() => base44.auth.logout(window.location.origin + '/Connexion')} />
        </div>
      )}
      {/* Au téléphone, le hamburger à droite de la cloche ouvre le menu (27 oct. 2026, Jules : plus d'onglets en bas). */}
      {vue === "mandataire" && !hideNavbar && (
        <button type="button" onClick={() => setIsMobileMenuOpen((o) => !o)} aria-label={isMobileMenuOpen ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={isMobileMenuOpen}
          className="fixed right-3 top-[calc(env(safe-area-inset-top)+0.3rem)] z-40 grid h-[38px] w-[38px] place-items-center rounded-full text-encre md:hidden" style={{ background: "transparent" }}>
          {isMobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      )}
      {/* Au téléphone, le logo K Partners en haut à gauche, en face de la cloche (25 oct. 2026, Jules), sur une barre
          comme celle du bas : fond transparent et flou, le logo et la cloche, rien d'autre. */}
      {vue === "mandataire" && !hideNavbar && (
        <div aria-hidden="true" className="fixed inset-x-0 top-0 z-[39] border-b border-trait k-verre-barre md:hidden" style={{ height: "calc(3rem + env(safe-area-inset-top))" }} />
      )}
      {vue === "mandataire" && !hideNavbar && (
        <Link to={createPageUrl("Dashboard")} title="K Partners" className="fixed left-4 top-[calc(env(safe-area-inset-top)+0.3rem)] z-40 flex h-[38px] items-center md:hidden">
          <LogoKP fond="theme" className="text-[24px]" />
        </Link>
      )}
      {rappelOuvert && !hideNavbar && <Suspense fallback={null}><RappelEntrant /></Suspense>}
      {vueAdmin && !hideNavbar && <Suspense fallback={null}><AppelMicro /></Suspense>}
      {/* Plus de fenêtre « Klocka arrive sur vos téléphones » (8 nov. 2026, Jules) : on arrive direct sur la plateforme. */}
      {/* Plus d'accueil « Où cherche votre agent » (6 nov. 2026, Jules) : ses villes se posent dans la Prospection. */}

      {/* Barre d'onglets mobile */}
      {!hideNavbar && showClientView && vue !== "mandataire" && <BottomTabs vue={vue} onMenu={() => setIsMobileMenuOpen((o) => !o)} menuOuvert={isMobileMenuOpen} />}
    </div>
  );
}

/** L'étoile de Klocka, à la couleur du texte. */
const EtoileKlocka = () => (
  <svg viewBox="226 226 572 572" className="h-7 w-7 select-none text-encre" role="img" aria-label="Klocka">
    <polygon points="512.0,228.0 530.0,468.6 618.1,405.9 555.4,494.0 796.0,512.0 555.4,530.0 618.1,618.1 530.0,555.4 512.0,796.0 494.0,555.4 405.9,618.1 468.6,530.0 228.0,512.0 468.6,494.0 405.9,405.9 494.0,468.6" fill="currentColor" />
  </svg>
);

export default function Layout(props) {
  return (
    <UserProvider>
      <LayoutContent {...props} />
      {/* Ni la veille ni l'agent dans un aperçu (18 déc. 2026) : le cadre de droite des Dossiers et des Projets relançait
          toutes les lectures de la plateforme une seconde fois. */}
      {!EN_APERCU && <VeilleAlx />}
      {/* L'agent qui rentre un projet, en bas à gauche de toutes les pages (13 nov. 2026, Jules). */}
      {!EN_APERCU && <AgentProjet />}
      {/* L'assistant qui travaille à l'écran, sous les yeux de la personne (7 déc. 2026, Jules). */}
      <Pilote />
      {/* Option maintenue, on parle : la page ou le projet s'ouvre (16 déc. 2026, Jules). */}
      <CommandeVocale />
      <LecteurLevres />
      {/* « Envoyer à Yousign » : qui signe, puis l'extension prépare (8 déc. 2026, Jules). */}
      <Signature />
    </UserProvider>
  );
}