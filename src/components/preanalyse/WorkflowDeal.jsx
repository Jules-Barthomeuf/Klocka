import React, { useEffect, useRef, useState } from "react";
import { EN_APERCU } from "@/lib/apercu";
import { ApercuGeorisques } from "@/components/projet/LocataireLiensSociaux";
import { AnimatePresence, motion } from "framer-motion";
import { createPortal } from "react-dom";
import { X as IconeFermer, Home, Calculator, FileText } from "lucide-react";
import { boutonFicheSource } from "@/components/preanalyse/FicheSource";
import PanneauAssistant, { BarreAssistant } from "@/components/preanalyse/PanneauAssistant";
import { base44 } from "@/api/base44Client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ArrowRight, Briefcase, Check, Clock, Download, ExternalLink, Eye, Film, FlaskConical, FolderCheck,
  Archive, ChevronDown, ChevronLeft, ChevronRight, Loader2, Lock, Mail, Send, Sparkles, Trash2, Upload, RefreshCw } from "lucide-react";
import { toast } from "@/components/ui/avis";
import {
  Bandeau, CarteLot, DialogMailIntention, JournalSuivi, OutilsDuDossier, sansVerdict,
} from "@/components/preanalyse/DealResultat";
import SectionDocumentsDeal from "@/components/preanalyse/SectionDocumentsDeal";
import ChatDossier from "./ChatDossier";
import { GABARITS } from "./gabaritsMail";
import PenseeIA from "@/components/PenseeIA";
import { demanderNotifications, prevenir } from "@/lib/notifications";
import GrilleCriteres, { prechargerGrilles } from "@/components/preanalyse/GrilleCriteres";
import { FlechesVersions, GrillesPieces, NoteDeLaPartie, useAnalysePieces } from "@/components/preanalyse/AnalysePieces";
import Sommaire from "@/components/preanalyse/Sommaire";
import Recoupement from "@/components/preanalyse/Recoupement";
import ReglagesAnalyse from "@/components/preanalyse/ReglagesAnalyse";
import VideoFilmee from "@/components/preanalyse/VideoFilmee";
import DepotsDossier, { ActionsDataRoom } from "@/components/preanalyse/DepotsDossier";
import AutresPieces, { useAutres } from "@/components/preanalyse/AutresPieces";
import ApercuProjetPlateforme from "@/components/preanalyse/ApercuProjetPlateforme";
import { useLancerAgentProjet } from "@/components/projet/AgentProjet";
import EtapeProjet from "@/components/preanalyse/EtapeProjet";
import PanneauSource from "@/components/preanalyse/PanneauSource";
import ValeurLocativeMarche from "@/components/preanalyse/ValeurLocativeMarche";
import AnalyseLoyerEquimmox from "@/components/preanalyse/AnalyseLoyerEquimmox";
import TransactionsFonds from "@/components/preanalyse/TransactionsFonds";
import MarcheResidentielFigaro from "@/components/preanalyse/MarcheResidentielFigaro";
import JournalQuestion from "@/components/preanalyse/JournalQuestion";
import { adresseDe } from "@/components/preanalyse/marche-reel";
import TracabiliteMarche from "@/components/preanalyse/TracabiliteMarche";
import SimulateurDossier from "@/components/preanalyse/SimulateurDossier";
import { contexteDuLot } from "@/lib/contexte-ia-simulateur";

// Les parties de l'analyse : une par famille de pièces.
// Une partie par famille de pièces ; chaque tableau d'une partie a son cadre.
// Le bien et le simulateur ouvrent la série, à gauche du bail.
// Le module d'analyse (spec du 17 oct. 2026) : Synthèse en tête, le Simulateur après le Marché (il consomme tous les
// onglets précédents), l'Historique à la fin.
// Les étapes du menu (ETAPES_MENU) vivent dans src/lib/dossiers-architecture.js : la carte de la liste les lit aussi.

/** L'adresse du bien d'un dossier, en une ligne, ou null. */
const adresseDuDossier = (d) => {
  const a = d?.lots?.[0]?.lot?.adresse;
  const v = a && !a.absent ? a.valeur : null;
  return v ? [v.rue, [v.code_postal, v.ville].filter(Boolean).join(" ")].filter(Boolean).join(", ") || null : null;
};

const GRILLES_ANALYSE = [
// L'analyse pièce par pièce (29 oct. 2026, Jules) : les pièces se rangent dans la Data Room, une zone par type ;
// Bail, Quittances, Copropriété et Diagnostics lisent les grilles case par case (AnalysePieces.jsx), plus la matrice.
  // La Data Room aussi dans l'Analyse, en premier onglet (29 oct. 2026, Jules) : y déposer une pièce reçue après coup.
  // Le Sommaire en tête de toutes les parties (28 déc. 2026, Jules : « le sommaire en haut de tous ») : l'avis général,
  // où en est l'analyse, le Recoupement, les points d'attention, les pièces attendues ; sans IA (Sommaire.jsx).
  { id: "sommaire", titre: "Sommaire", grilles: null },
  { id: "data_room", titre: "Data room", grilles: null },
  // L'onglet Synthèse retiré (29 oct. 2026, Jules).
  // L'onglet Bien retiré (29 oct. 2026, Jules).
  { id: "bail", titre: "Bail", grilles: null, parPiece: true },
  { id: "quittances", titre: "Quittances", grilles: null, parPiece: true },
  { id: "copropriete", titre: "Copropriété", grilles: null, parPiece: true },
  { id: "diagnostics", titre: "Diagnostics", grilles: null, parPiece: true },
  // Les pièces qu'aucune grille ne lit, chacune son résumé et son tableau (1er déc. 2026, Jules ; AutresPieces.jsx).
  { id: "autres", titre: "Autres", grilles: null, piece: true },
  // Le Recoupement après les pièces (28 déc. 2026, Jules, après /avis-produit) : on confronte les pièces une fois lues
  // (Recoupement.jsx) ; le Sommaire n'en garde que le compte et les bloquants.
  { id: "recoupement", titre: "Recoupement", grilles: null },
  // Ce que les pièces ne disent pas (11 nov. 2026, Jules : « un seul onglet Marché ») : locataire, loyer, prix,
  // emplacement, ville, lancés seuls à la création du dossier (analyse/ControlesHorsDocuments.jsx).
  // La fiche du bien de la Pré-analyse, modifiable ici, avant le Marché qui la lit (13 nov. 2026, Jules).
  { id: "fiche", titre: "Bien et contexte", grilles: null },
  { id: "marche", titre: "Marché", grilles: null },
  // Ce que la presse dit du commerce (30 nov. 2026, Jules) : des liens, rien d'autre (analyse/PresseDossier.jsx).
  { id: "presse", titre: "Presse", grilles: null },
  { id: "simulateur", titre: "Simulateur", grilles: null },
];
import { Tiroir } from "@/components/preanalyse/MatriceDossier";
import RechercheDossiers from "@/components/socle/RechercheDossiers";
import { BoutonMicro, BoutonNotes } from "@/components/socle/BoutonsEnTete";
import { Onglets } from "@/components/ui/kit";
import MarcheAnalyse from "@/components/outils/MarcheAnalyse";
import FicheAnalyse from "@/components/analyse/FicheAnalyse";
import PresseDossier from "@/components/analyse/PresseDossier";
import useDupliquerDossier from "@/components/preanalyse/useDupliquerDossier";
import { useOutilsDossier, pastilleMarche, lireVu } from "@/components/analyse/ControlesHorsDocuments";
import { MenuEtapesDroite } from "@/components/preanalyse/EtapesDossier";
import { NOUVELLE_BARRE } from "@/lib/barre-dossier";
import { entrerBarre, gestesBarre, quitterBarre } from "@/lib/barre-dossier-etat";
import { ColonneDroite, FriseDossier, MenuActionsDossier, PORTE, VueClients, VueOffre, VueReception, vueDeLaPorte } from "@/components/preanalyse/ArchitectureDossier";
import { ETAPES_MENU, FRISE, etapeAuto, etapeFaite, etapeFrise } from "@/lib/dossiers-architecture";
import { useAValiderDossier } from "@/components/haka/PanneauAValiderDossier";

// Une analyse K-Data rangée dans l'affaire se lit ici, dans une fenêtre qui
// montre l'outil sur l'adresse, tel quel. On la regarde, on la ferme : la
// modifier se fait dans K-Data, pas depuis le dossier.
function FenetreAnalyseKData({ analyse, onFermer }) {
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onFermer]);
  return createPortal(
    <div className="animate-in fade-in duration-200 fixed inset-0 z-[600] flex flex-col bg-fond/90 p-3 backdrop-blur-sm sm:p-6 max-md:pt-[max(12px,env(safe-area-inset-top))] max-md:pb-[max(12px,env(safe-area-inset-bottom))]" onClick={onFermer}>
      <div className="mx-auto flex h-full w-full max-w-[1400px] flex-col overflow-hidden rounded-[18px] max-md:rounded-[14px] border border-bord bg-fond shadow-[0_30px_80px_rgba(0,0,0,.6)]" onClick={(e) => e.stopPropagation()}>
        <div className="flex flex-shrink-0 items-center justify-between gap-4 border-b border-trait px-4 py-2.5">
          <p className="m-0 min-w-0 truncate text-[13px] text-encre">
            <span className="font-medium">{analyse.nom_outil}</span>
            <span className="text-ardoise"> · {analyse.libelle || analyse.adresse}</span>
            {analyse.resume && <span className="text-brume"> · {analyse.resume}</span>}
          </p>
          <button onClick={onFermer} title="Fermer" aria-label="Fermer" className="flex h-8 w-8 max-md:h-10 max-md:w-10 flex-shrink-0 items-center justify-center rounded-full border border-bord text-ardoise hover:text-encre">
            <IconeFermer className="h-4 w-4" />
          </button>
        </div>
        <iframe title={`${analyse.nom_outil} · ${analyse.libelle || analyse.adresse}`} src={analyse.lien} className="block h-full w-full flex-1 border-0 bg-fond" />
      </div>
    </div>,
    document.body,
  );
}
import { EncartConnexionGmail, useConnexionGmail } from "@/components/mails/ConnexionGmail";

// Workflow d'un deal en cinq étapes, sur une seule page :
//
//   1. Mail        — écrire à l'agent pendant l'appel… ou passer l'étape
//   2. Pré-analyse — la fiche décortiquée, décision Oui / Non à la fin
//   3. Documents   — analyse de tous les documents (dépôt, extraction, Drive, synthèse)
//   4. Plateforme  — entrée dans la plateforme (projet pré-rempli), puis le teaser vidéo
//   5. Présentation — dossier banque
//
// Le workflow existe avant même le deal : sans dossier, seules les étapes 1 et
// 2 sont ouvertes ; l'analyse (étape 2) crée le deal et déroule la suite.

// Miroir de server/deal/etapes.js — le déblocage (etape_max) vient du serveur.
const ETAPES = [
  { n: 1, id: "mail", label: "Mail", sub: "agent" },
  { n: 2, id: "preanalyse", label: "Pré-analyse", sub: "fiche du bien" },
  { n: 3, id: "analyse", label: "Analyse", sub: "documents et décision" },
  { n: 4, id: "plateforme", label: "Plateforme", sub: "création du projet, puis vidéo" },
  { n: 5, id: "presentation", label: "Présentation", sub: "dossier banque" },
];

/** Les étapes d'un dossier : un dossier venu d'un mandataire K Partners commence par lui, pas par un mail. */
// L'étape Mail retirée de l'écran le 16 oct. 2026 (Jules) : un dossier s'ouvre sur la pré-analyse.
const etapesDu = () => ETAPES.filter((e) => e.n !== 1);

/**
 * Supprimer le dossier pour de bon, après confirmation : il disparaît avec ses
 * pièces et sa fiche ne compte plus comme importée. Retour à la liste ensuite.
 */
function useSupprimerDossier(dossier) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  return () => {
    if (!dossier?.deal_id) return;
    if (!window.confirm(`Supprimer définitivement « ${dossier.nom || "ce dossier"} » ? Il disparaît avec ses pièces, et sa fiche ne compte plus comme importée.`)) return;
    base44
      .request("DELETE", `/api/preanalyse/dossiers/${dossier.deal_id}`)
      .then(() => {
        toast.success("Dossier supprimé");
        ["preanalyse-pipeline", "dossiers", "fiches-commerciales"].forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
        navigate("/Dossiers");
      })
      .catch((e) => toast.error(e?.message || "Suppression impossible"));
  };
}

/**
 * L'étape en cours, en haut à droite, qui s'ouvre au survol sur les autres :
 * on change d'étape depuis là, sans barre d'onglets au-dessus de la page.
 * « Abandonner » ferme la liste, à part.
 */
function MenuEtapes({ etape, debloquee, dossier, deblocageEnCours, onEtape, onPasser, onAbandonner, onSupprimer, abandonne, apercu }) {
  const [ouvert, setOuvert] = useState(false);
  const ETAPES = etapesDu(dossier);
  const courante = ETAPES.find((e) => e.n === etape) || ETAPES[0];
  const fermer = () => setOuvert(false);
  return (
    // Au doigt, pas de survol : un toucher émettait l'entrée puis le clic, et le
    // menu se refermait aussitôt ouvert. Seule la souris ouvre au survol.
    <div className="relative flex-shrink-0" onPointerEnter={(e) => { if (e.pointerType === "mouse") setOuvert(true); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") fermer(); }}>
      <button
        type="button"
        onClick={() => setOuvert((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={ouvert}
        className="flex items-center gap-2 rounded-md border border-transparent px-3 py-2 text-[13.5px] text-encre transition-colors hover:border-trait"
        style={{ background: "transparent" }}
      >
        <span className="text-[11px] tabular-nums text-ardoise">{String(ETAPES.indexOf(courante) + 1).padStart(2, "0")}</span>
        <span className="font-semibold">{courante.label}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-ardoise transition-transform ${ouvert ? "rotate-180" : ""}`} />
      </button>
      {ouvert && (
        <div role="menu" className="absolute right-0 top-full z-30 min-w-[300px] max-md:min-w-[min(300px,calc(100vw-40px))] pt-1.5">
          <div className="flex flex-col rounded-lg border border-trait bg-surface py-1.5 shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
            {ETAPES.map((e) => {
              const accessible = e.n <= debloquee;
              const active = etape === e.n;
              return (
                <button
                  key={e.id}
                  role="menuitem"
                  onClick={() => { fermer(); if (accessible) onEtape(e.n); else if (dossier && !deblocageEnCours) onPasser(e.n); }}
                  disabled={!accessible && !dossier}
                  aria-label={accessible ? e.sub : dossier ? "Ouvrir cette étape — les précédentes seront validées" : "Analysez d'abord la fiche"} title={accessible ? e.sub : dossier ? "Ouvrir cette étape — les précédentes seront validées" : "Analysez d'abord la fiche"}
                  className={`flex w-full items-baseline gap-3 px-3.5 py-2 text-left text-[13.5px] transition-colors hover:bg-encre/[0.06]
                    ${active ? "text-encre font-semibold" : accessible ? "text-craie" : "text-brume"}`}
                  style={{ background: "transparent" }}
                >
                  <span className="w-5 text-[11px] tabular-nums text-ardoise">{String(ETAPES.indexOf(e) + 1).padStart(2, "0")}</span>
                  <span className="flex-1">{e.label}</span>
                  <span className="whitespace-nowrap text-[11px] text-ardoise">{e.sub}</span>
                </button>
              );
            })}
            {dossier && !apercu && (
              <>
                <div className="my-1.5 border-t border-trait" />
                <button
                  role="menuitem"
                  onClick={() => { fermer(); onAbandonner(); }}
                  disabled={abandonne || dossier.statut === "projet_cree"}
                  aria-label="Classer le dossier sans suite : il reste consultable, il n'avance plus" title="Classer le dossier sans suite : il reste consultable, il n'avance plus"
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[12.5px] text-red-300 transition-colors hover:bg-red-500/[0.08] disabled:opacity-40"
                  style={{ background: "transparent" }}
                >
                  <Archive className="h-3.5 w-3.5" /> Abandonner
                </button>
                <button
                  role="menuitem"
                  onClick={() => { fermer(); onSupprimer(); }}
                  disabled={dossier.statut === "projet_cree"}
                  aria-label="Supprimer définitivement : le dossier disparaît et sa fiche ne compte plus comme importée" title="Supprimer définitivement : le dossier disparaît et sa fiche ne compte plus comme importée"
                  className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[12.5px] text-red-300 transition-colors hover:bg-red-500/[0.08] disabled:opacity-40"
                  style={{ background: "transparent" }}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Supprimer
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// En-tête numéroté d'une étape : « 01 · Titre » + description, comme la maquette.
/**
 * Le nom du dossier, modifiable d'un clic : Entrée enregistre, Échap annule,
 * cliquer ailleurs enregistre aussi. Un nom vide n'est pas accepté.
 */
function TitreDossier({ dossier, apercu, onRefresh, compact = false }) {
  const affiche = dossier.titre || dossier.nom || dossier.lots?.[0]?.synthese?.titre || dossier.source?.nom_fichier || "Sans nom";
  const [edition, setEdition] = useState(false);
  const [valeur, setValeur] = useState(affiche);
  const renommer = useMutation({
    mutationFn: (nom) => base44.request("POST", `/api/preanalyse/dossiers/${dossier.deal_id}/renommer`, { body: { nom } }),
    onSuccess: () => { setEdition(false); onRefresh?.(); },
    onError: (e) => toast.error(e?.message || "Renommage impossible"),
  });
  // `compact` : dans la bande du haut du dossier ; même corps partout depuis le 26 nov. 2026 (24 px).
  // Le titre de la bande au corps des titres de page (26 nov. 2026, Jules : « KFC Lyon, je veux que ce soit plus grand »).
  const classe = "m-0 min-w-0 font-normal leading-[1.2] tracking-[-0.01em] text-encre text-[24px]";
  const valider = () => {
    const nom = valeur.replace(/\s+/g, " ").trim();
    if (!nom || nom === affiche) { setEdition(false); setValeur(affiche); return; }
    renommer.mutate(nom);
  };
  if (edition) {
    // Renommer sans que rien ne bouge (12 nov. 2026, Jules : « ça reste au milieu, même taille, on modifie juste les
    // lettres ») : ni trait, ni fond, ni texte sélectionné ; le champ prend la largeur exacte du texte, grâce au double
    // invisible posé dans la même case de la grille.
    return (
      <span className={`${classe} inline-grid max-w-full`}>
        <span aria-hidden="true" className="invisible col-start-1 row-start-1 whitespace-pre">{valeur || " "}</span>
        <input
          autoFocus
          size={1}
          value={valeur}
          disabled={renommer.isPending}
          onChange={(e) => setValeur(e.target.value)}
          onFocus={(e) => { const n = e.target.value.length; e.target.setSelectionRange(n, n); }}
          onBlur={valider}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") { setValeur(affiche); setEdition(false); }
          }}
          aria-label="Nom du dossier"
          className="col-start-1 row-start-1 w-full min-w-0 border-0 bg-transparent p-0 text-center outline-none [font:inherit] [letter-spacing:inherit] [color:inherit]"
        />
      </span>
    );
  }
  return (
    <h1
      className={`${classe} truncate ${apercu ? "" : "cursor-text"}`}
      title={apercu ? undefined : "Cliquer pour renommer"}
      onClick={apercu ? undefined : () => { setValeur(affiche); setEdition(true); }}
    >
      {/* Le balayage du titre de la page Assistant (11 nov. 2026, Jules). */}
      <span className="k-balayage">{affiche}</span>
    </h1>
  );
}

export function TitreEtape({ n, titre, description = undefined }) {
  return (
    <div className="mb-6">
      <div className="flex items-baseline gap-3.5 mb-1.5">
        {n != null && <div className="text-xs text-ardoise tabular-nums">{String(n).padStart(2, "0")}</div>}
        <h2 className="m-0 text-[24px] font-medium text-encre max-md:text-[20px]">{titre}</h2>
      </div>
      {description && <p className="m-0 text-[13.5px] text-ardoise leading-[1.65]">{description}</p>}
    </div>
  );
}

// La dernière étape réellement faite : c'est là qu'on arrive quand rien n'a
// été gardé. Présentation si elle a été générée, Plateforme si le projet
// existe, Analyse dès qu'il y a des pièces, Pré-analyse dès qu'il y a un lot.
function etapeCompletee(dossier) {
  if (!dossier) return 1;
  if (dossier.lots?.[0]?.presentation) return 5;
  if (dossier.projet_id) return 4;
  if ((dossier.documents_espace || []).length) return 3;
  if (dossier.lots?.length) return 2;
  return 1;
}

// Les étapes du menu qu'une ouverture reprend (la même liste que la route /vue du serveur).
const VUES_PARTAGEES = new Set(["preanalyse", "analyse", "video", "projet", "offre", "bancaire"]);

// Étape la plus avancée déverrouillée selon le statut.
// L'étape atteinte vient du serveur (etape_max, débloquée explicitement).
function etapeDebloquee(dossier) {
  // Sans dossier (dépôt direct d'une fiche), mail et pré-analyse sont ouvertes.
  if (!dossier) return 2;
  // Un dossier créé nommé commence à l'étape 1 : le mail à l'agent est la
  // première chose à faire, avant même d'avoir une fiche à analyser.
  // Un dossier qui a son projet a fait son Analyse (14 déc. 2026, Jules : « je suis dans le projet, je clique sur Marché, ça
  // change de page puis ça revient sur le projet ») : sans cela, un dossier resté à l'étape 2 refusait l'Analyse demandée
  // depuis le projet, retombait sur son étape automatique, le Projet, et y renvoyait.
  return Math.min(ETAPES.length, Math.max(1, Number(dossier.etape_max) || 1, dossier.projet_id ? PORTE.analyse : 1));
}

/**
 * @param dossier   deal complet, ou null pour un nouveau deal
 * @param onAnalyse (dossier) => void — appelé quand l'analyse crée le deal
 * @param onSaisie  (lotIndex, saisie) => void
 * @param enCours   bool — réévaluation en cours
 * @param onRefresh () => void
 * @param apercu    bool — mode aperçu : les cinq étapes sont ouvertes et
 *                  aucune action n'est exécutée (voir dossierDemo.js)
 */

export default function WorkflowDeal({ dossier, onAnalyse = undefined, onSaisie, enCours, onRefresh, apercu = false, onLargeur = undefined, onVue = undefined, etroit = false, enCarte = false, onFermer = undefined, actionsBarre = null, onRetour = null, avantRetour = null, onGrille = null, assistantAGauche = false, onOuvrirAssistant = null, onBasculerAssistant = null, assistantOuvert = false }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // Les onglets de l'analyse se chargent à l'ouverture du dossier, pas au clic : ni « Lecture… » ni attente (18 oct. 2026).
  useEffect(() => {
    const id = dossier?.deal_id;
    if (!id || apercu) return;
    prechargerGrilles(queryClient, id, GRILLES_ANALYSE.flatMap((g) => (g.grilles || []).map((x) => x.id)));
    queryClient.prefetchQuery({ queryKey: ["marche-journal", id, 0], queryFn: () => base44.request("GET", `/api/marche/journal?deal_id=${encodeURIComponent(id)}&index=0`) }).catch(() => {});
  }, [dossier?.deal_id, apercu, queryClient]);
  const abandonne = dossier?.statut === "abandonne";
  // La nouvelle barre du dossier, à l'essai sur quelques dossiers (1er déc. 2026, src/lib/barre-dossier.js) : les étapes
  // et les parties de l'Analyse à gauche, plus de menu des étapes à droite, la fiche du bien en tête de la Pré-analyse.
  const barreDossier = NOUVELLE_BARRE && !!dossier && !apercu && !enCarte;
  const supprimer = useSupprimerDossier(dossier);
  const dupliquer = useDupliquerDossier();
  // En aperçu, tout est déverrouillé pour parcourir les écrans librement.
  const debloquee = apercu ? ETAPES.length : etapeDebloquee(dossier);
  // L'étape ouverte en arrivant (1er déc. 2026, Jules : « ça doit ouvrir à l'étape dernièrement consultée par les
  // personnes de l'équipe ») : la dernière regardée, par soi ou par un collègue (`derniere_vue` du serveur, ou celle de
  // cette session si elle est plus récente : le passage du mode IA au mode normal reconstruit ce composant) ; sans
  // elle, celle où en est le dossier (etapeAuto, 26 nov. 2026).
  const cleVue = dossier?.deal_id && !apercu ? `klocka_vue_${dossier.deal_id}` : null;
  const vueDeDepart = () => {
    let g = null;
    try { g = cleVue ? JSON.parse(sessionStorage.getItem(cleVue) || "null") : null; } catch { g = null; }
    const equipe = dossier?.derniere_vue || null;
    // Une étape demandée à l'instant par un clic (la barre du projet l'écrit juste avant d'ouvrir le dossier) passe devant la
    // dernière vue de l'équipe, même si l'horloge du serveur avance un peu sur celle de l'ordinateur.
    const toutJuste = g?.vue && Date.now() - Date.parse(g.le || 0) < 15000 ? g.vue : null;
    const recente = toutJuste || [g, equipe].filter((x) => x?.vue).sort((a, b) => String(b.le || "").localeCompare(String(a.le || "")))[0]?.vue;
    for (const id of [recente, dossier ? etapeAuto(dossier) : null]) if (id && PORTE[id] && PORTE[id] <= debloquee) return id;
    return vueDeLaPorte(Math.max(2, Math.min(debloquee, etapeCompletee(dossier))), dossier);
  };
  const [etape, setEtapeBrut] = useState(() => (apercu ? 2 : PORTE[vueDeDepart()] || 2));
  const setEtape = (n) => setEtapeBrut(n);
  const [vue, setVueBrut] = useState(() => (apercu ? vueDeLaPorte(2, dossier) : vueDeDepart()));
  // `partager` : l'étape regardée est dite au serveur, pour la prochaine ouverture de quiconque dans l'équipe.
  const retenirVue = (v, partager = true) => {
    // Regarder un dossier dans l'aperçu de la page Dossiers ne change pas sa dernière page vue (6 déc. 2026).
    if (EN_APERCU) return;
    const le = new Date().toISOString();
    try { if (cleVue) sessionStorage.setItem(cleVue, JSON.stringify({ vue: v, le })); } catch { /* sans mémoire */ }
    if (partager && cleVue && VUES_PARTAGEES.has(v)) base44.request("POST", `/api/preanalyse/dossiers/${dossier.deal_id}/vue`, { body: { vue: v } }).catch(() => {});
  };
  const setVue = (v, partager = true) => { setVueBrut(v); retenirVue(v, partager); };
  useEffect(() => { if (dossier && PORTE[vue] !== etape) setVue(vueDeLaPorte(etape, dossier)); }, [etape]);
  useEffect(() => { onVue?.(dossier ? vue : null); }, [vue, dossier?.deal_id]);
  // Sans dossier (dépôt direct d'une fiche) l'étape se lit sur la porte ; avec un dossier, sur la frise.
  const montre = (id) => (dossier ? vue === id : PORTE[id] === etape);
  const [preuveGrille, setPreuveGrille] = useState(null);
  const [assistant, setAssistant] = useState(false);
  // Un onglet par type de pièce sans grille (1er déc. 2026, Jules : « des onglets qui se rajoutent, par exemple
  // permis de construire »), à la place de l'onglet Autres.
  const autresPieces = useAutres(dossier?.deal_id, { enabled: !!dossier?.deal_id && !apercu });
  const zonesLibres = autresPieces.data?.zones || [];
  const grillesVues = GRILLES_ANALYSE.flatMap((g) => (g.id === "autres" ? zonesLibres.map((z) => ({ id: `libre:${z.id}`, titre: z.titre, grilles: null, piece: true })) : [g]));
  const [grilleAnalyse, setGrilleAnalyse] = useState(() => { try { const g = new URLSearchParams(window.location.search).get("partie") || localStorage.getItem("klocka_grille_analyse"); return g && !["synthese", "historique", "bien", "notes"].includes(g) ? g : "data_room"; } catch { return "data_room"; } });
  // Un onglet de tableaux des pièces (Bail, Diagnostics…) : chaque tableau porte son nom, l'onglet n'a pas de titre.
  const ongletDeTableaux = !!GRILLES_ANALYSE.find((g) => g.id === grilleAnalyse)?.parPiece;
  // La Data Room n'est plus une étape du menu (29 oct. 2026, Jules) : c'est le premier onglet de l'Analyse. Ce qui
  // ouvrait l'étape (la porte d'un dossier qui attend ses pièces, la vue gardée de la session) ouvre cet onglet.
  const dataRoomOuverte = vue === "documents" || (vue === "analyse" && grilleAnalyse === "data_room");
  useEffect(() => {
    if (!dossier) return;
    if (vue === "documents") { setVue("analyse"); setGrilleAnalyse("data_room"); }
    else if (vue === "reception") setVue("preanalyse");
    // L'ancienne étape Plateforme est l'étape Projet (26 nov. 2026).
    else if (vue === "plateforme") setVue("projet");
    else if (vue === "clients") setVue("analyse");
  }, [vue, dossier?.deal_id]);
  // Chaque onglet dit dans son titre combien de signalements y restent à traiter.
  const analysePieces = useAnalysePieces(dossier?.deal_id, { enabled: !apercu });
  // Seuls les onglets des pièces comptent leurs cases à voir (29 oct. 2026) : Marché et Simulateur ne lisent plus
  // le compte de l'ancienne Synthèse, que plus rien n'affiche.
  const reste = (id) => (GRILLES_ANALYSE.find((g) => g.id === id)?.parPiece || id === "recoupement" ? analysePieces.data?.a_voir?.[id] || 0 : 0);
  // La pastille de l'onglet Marché : un signal, un résultat arrivé depuis la dernière visite, ou des outils qui tournent.
  const outilsDossier = useOutilsDossier(apercu ? null : dossier?.deal_id, 0);
  const pastille = pastilleMarche(outilsDossier.data, dossier?.deal_id ? lireVu(dossier.deal_id) : null);
  useEffect(() => { try { localStorage.setItem("klocka_grille_analyse", grilleAnalyse); } catch { /* sans mémoire */ } }, [grilleAnalyse]);
  // L'ancien onglet Autres mène au premier type ; un type que ce dossier n'a pas ramène à la Data Room.
  useEffect(() => {
    if (!autresPieces.data) return;
    if (grilleAnalyse === "autres") setGrilleAnalyse(zonesLibres[0] ? `libre:${zonesLibres[0].id}` : "data_room");
    else if (grilleAnalyse.startsWith("libre:") && !zonesLibres.some((z) => `libre:${z.id}` === grilleAnalyse)) setGrilleAnalyse("data_room");
  }, [grilleAnalyse, autresPieces.data]);
  // L'onglet ouvert remonte au chat de gauche : « ce loyer » parle de ce qu'on regarde (2 nov. 2026).
  useEffect(() => { onGrille?.(grilleAnalyse); }, [grilleAnalyse, onGrille]);
  // Rien dans la colonne de droite (l'Analyse sans fil de mandataire) : ce qui est à gauche prend toute la largeur (17 oct. 2026, Jules).
  // Depuis le 18 oct. 2026, la colonne ne porte que l'emplacement (Pré-analyse) et la Data Room (son étape).
  const colonneVide = !!dossier && !["preanalyse", "documents"].includes(vue) && !(dossier.dossier_mandataire_id && !apercu);
  // L'Offre est un Éditeur (28 oct. 2026, Jules) : la lettre prend toute la largeur.
  // La Data Room n'est plus que ses zones de dépôt (29 oct. 2026, Jules) : rien à côté.
  const pleineLargeur = !!dossier && ((vue === "analyse" && grilleAnalyse === "simulateur") || vue === "offre" || vue === "documents" || colonneVide);
  // Haka (17 oct. 2026) : ce qui attend dans À valider pour ce dossier, en pastille dans la barre.
  const aValider = useAValiderDossier(dossier?.deal_id && !apercu ? dossier.deal_id : null);
  // La page entière s'élargit avec le simulateur (17 oct. 2026, Jules) : plus de plafond de largeur.
  const pageLarge = pleineLargeur || (!!dossier && vue === "preanalyse");
  useEffect(() => { onLargeur?.(pageLarge); return () => onLargeur?.(false); }, [pageLarge]);
  // L'onglet Marché de l'étape Analyse : le seul endroit où le chat du haut
  // change de nature.
  const surMarche = montre("analyse") && grilleAnalyse === "marche";
  // Les analyses K-Data rangées dans cette affaire : un onglet chacune, à
  // droite du marché, qui s'ouvre en fenêtre de lecture.
  const { data: kdata } = useQuery({
    queryKey: ["kdata-analyses", dossier?.deal_id],
    queryFn: () => base44.request("GET", `/api/kdata/analyses?deal_id=${encodeURIComponent(dossier.deal_id)}`),
    enabled: !!dossier?.deal_id && !apercu,
  });
  // Pas de page Valeur locative dans l'Analyse (25 nov. 2026, Jules : « enlève Valeur locative, on ne doit pas avoir cette page »).
  const analysesKData = (kdata?.analyses || []).filter((a) => a.lien && !/valeur locative/i.test(a.nom_outil || ""));
  const [analyseKData, setAnalyseKData] = useState(null);
  // Deux analyses du même outil dans la même affaire se distinguent par un rang.
  const ongletsKData = analysesKData.map((a, i, tous) => {
    const memes = tous.filter((x) => x.nom_outil === a.nom_outil);
    const rang = memes.length > 1 ? ` · ${memes.indexOf(a) + 1}` : "";
    return { cle: `kdata:${a.id}`, titre: `${a.nom_outil}${rang}` };
  });
  // Le titre d'une partie : la pastille du Marché, ou le nombre de cases à voir d'une pièce.
  const titreOnglet = (g) => (g.id === "marche" && pastille && grilleAnalyse !== "marche"
    ? <span className="inline-flex items-center gap-1.5">{g.titre}<span className={`h-2 w-2 rounded-full ${pastille === "alerte" ? "bg-alerte" : pastille === "en_cours" ? "animate-pulse bg-brume" : "bg-menthe"}`} aria-label={pastille === "alerte" ? "Un signal est sorti" : pastille === "en_cours" ? "En cours" : "Nouveau résultat"} /></span>
    : reste(g.id) ? <span className="inline-flex items-center gap-1.5">{g.titre}<span className="rounded-full bg-menthe/15 px-1.5 text-[11px] tabular-nums text-menthe">{reste(g.id)}</span></span> : g.titre);
  const choisirOnglet = (cle) => (cle.startsWith("kdata:") ? setAnalyseKData(analysesKData.find((a) => `kdata:${a.id}` === cle) || null) : setGrilleAnalyse(cle));
  const [deblocageEnCours, setDeblocageEnCours] = useState(false);
  // Documents cochés dans l'étape Analyse, soumis au chat.
  const [documentsCoches, setDocumentsCoches] = useState([]);
  const [ongletAnalyse, setOngletAnalyse] = useState("dossier");
  // Étape Mail : brouillon rédigé depuis le chat du haut.
  const [brouillonMail, setBrouillonMail] = useState(null);
  // Étape Pré-analyse : le chat lance l'analyse (texte collé ou fichier).
  // Arrêter la pré-analyse : le contrôleur vit le temps d'une requête.
  const arretAnalyse = useRef(null);
  const analyserFiche = useMutation({
    mutationFn: async ({ fichier, texte }) => {
      arretAnalyse.current = new AbortController();
      const form = new FormData();
      if (fichier) form.append("fichier", fichier);
      if (texte) form.append("texte", texte);
      // Un dossier nommé existe déjà : l'analyse le remplit au lieu d'en créer un.
      if (dossier?.deal_id) form.append("deal_id", dossier.deal_id);
      return base44.request("POST", "/api/preanalyse/analyser", { body: form, isForm: true, signal: arretAnalyse.current.signal });
    },
    onSuccess: (d, { fichier, texte }) => {
      toast.success(d.multi_lots ? `${d.lots.length} lots analysés` : "Fiche analysée");
      // Avec la nouvelle barre, la fiche pré-analysée se range aussi dans la case « Fiche du bien » de la Data Room
      // (1er déc. 2026, Jules : « cette fiche, il faut que je la retrouve dans la Data Room »). Un texte collé y devient
      // un fichier texte. Sans effet sur l'analyse : si le rangement échoue, on le dit seulement.
      const idDossier = d?.deal_id || dossier?.deal_id;
      if (NOUVELLE_BARRE && idDossier && (fichier || texte?.trim())) {
        const piece = fichier || new File([texte], "Fiche du bien (texte collé).txt", { type: "text/plain" });
        const form = new FormData();
        form.append("fichiers", piece);
        form.append("noms", piece.name);
        base44.request("POST", `/api/preanalyse/dossiers/${idDossier}/analyse-pieces/emplacements/fiche`, { body: form, isForm: true })
          .then(() => { queryClient.invalidateQueries({ queryKey: ["depots", idDossier] }); onRefresh?.(); })
          .catch(() => toast.error("La fiche n'a pas pu se ranger dans la Data Room"));
      }
      onAnalyse?.(d);
      onRefresh?.();
    },
    onError: (e) => e?.name === "AbortError" ? null : toast.error(e?.message || "Analyse impossible"),
  });

  // Étape Analyse : extraire les documents cochés, sans prompt.
  const extraire = useMutation({
    mutationFn: () =>
      base44.request("POST", `/api/preanalyse/dossiers/${dossier.deal_id}/espace/extraire`, {
        body: { documents: documentsCoches },
      }),
    onSuccess: (tables) => {
      const total = (tables || []).reduce((n, t) => n + (t.lignes?.length || 0), 0);
      toast.success(`${tables.length} document${tables.length > 1 ? "s" : ""} extrait${tables.length > 1 ? "s" : ""} — ${total} donnée${total > 1 ? "s" : ""}`);
      onRefresh?.();
    },
    onError: (e) => toast.error(e?.message || "Extraction impossible"),
  });

  const composerMail = useMutation({
    mutationFn: (prompt) => base44.functions.invoke("composeMail", { prompt }),
    onSuccess: (r) => {
      if (!r?.success) return toast.error(r?.error || "Composition impossible");
      setBrouillonMail({
        to: (r.draft.to || []).join(", "),
        subject: r.draft.subject || "",
        body: r.draft.body || "",
      });
      if (r.warnings?.length) toast.warning(r.warnings[0]);
    },
    onError: (e) => toast.error(e?.message || "Composition impossible"),
  });

  // La pastille de l'analyse en bas à gauche, cliquée alors que ce dossier est déjà ouvert : on va à l'Analyse.
  useEffect(() => {
    if (!dossier?.deal_id || apercu) return undefined;
    const aller = (e) => {
      if (e.detail?.deal_id !== dossier.deal_id) return;
      setEtapeBrut(PORTE.analyse); setVue("analyse");
      if (e.detail.onglet) setGrilleAnalyse(e.detail.onglet);
    };
    window.addEventListener("klocka:aller-analyse", aller);
    return () => window.removeEventListener("klocka:aller-analyse", aller);
  }, [dossier?.deal_id, apercu]);

  // Changer de dossier : son étape de départ (26 nov. 2026).
  const premierDossier = useRef(dossier?.deal_id);
  useEffect(() => {
    if (apercu || premierDossier.current === dossier?.deal_id) return;
    premierDossier.current = dossier?.deal_id;
    const id = vueDeDepart();
    setEtapeBrut(PORTE[id] || 2);
    setVueBrut(id);
  }, [dossier?.deal_id]);

  // Aller à une étape non atteinte la débloque — et valide automatiquement
  // toutes les précédentes (etape_max = cible, côté serveur).
  const passerVersEtape = async (cible) => {
    if (!dossier || apercu) return;
    setDeblocageEnCours(true);
    try {
      const r = await base44.request("POST", `/api/preanalyse/dossiers/${dossier.deal_id}/etape-suivante`, {
        body: cible ? { etape: cible } : {},
      });
      setEtape(cible || r.etape_max);
      onRefresh?.();
      return true;
    } catch (e) {
      toast.error(e?.message || "Passage à l'étape impossible");
      // Les informations du bien manquent (30 oct. 2026, Jules) : on ouvre la Data Room, où se remplit la fiche du bien.
      if (e?.status === 409 || e?.data?.manquants) { setVue("analyse"); setGrilleAnalyse("data_room"); }
      return false;
    } finally {
      setDeblocageEnCours(false);
    }
  };
  const passerEtapeSuivante = () => passerVersEtape(null);
  // Un clic sur la frise : une étape pas encore atteinte débloque les précédentes.
  // Plus de validation à la main (26 nov. 2026, Jules : « personne ne le fait ») : les étapes d'avant celle où en est le
  // dossier s'allument d'elles-mêmes (etapeFaite).
  const faite = (id) => !!dossier && etapeFaite(dossier, id);
  // L'étape Projet d'un dossier qui a son projet, c'est l'éditeur du projet (26 nov. 2026, Jules : « lorsqu'on clique sur
  // Projet, on arrive sur la page d'un vrai projet, on peut modifier directement ») ; il porte le même menu d'étapes.
  const ouvrirLeProjet = () => navigate(`/Projets?id=${encodeURIComponent(dossier.projet_id)}`);
  useEffect(() => {
    // Le projet vient d'être créé depuis l'étape : on y entre ; le retour arrière ramène à l'Analyse.
    // Sans le dire à l'équipe : le Projet reste l'étape regardée en dernier.
    if (vue === "projet" && dossier?.projet_id && !apercu) { setVue("analyse", false); ouvrirLeProjet(); }
  }, [vue, dossier?.projet_id]);
  const allerA = async (id) => {
    if (id === "projet" && dossier?.projet_id && !apercu) { retenirVue("projet"); ouvrirLeProjet(); return; }
    const porte = PORTE[id];
    if (dossier && !apercu && porte > debloquee) {
      if (!(await passerVersEtape(porte))) return;
    } else setEtape(porte);
    setVue(id);
  };

  // La nouvelle barre du dossier est dessinée par le Layout, qui reste monté d'une page à l'autre (BarreEtapesDossier) :
  // on lui dit où l'on est quand cela change, et on lui laisse les gestes à jour.
  const groupesBarre = barreDossier ? [
    grillesVues.filter((g) => g.id !== "simulateur").map((g) => ({
      cle: g.id, titre: g.titre, compte: reste(g.id) || 0,
      point: g.id === "marche" && pastille && grilleAnalyse !== "marche" ? (pastille === "alerte" || pastille === "en_cours" ? pastille : "nouveau") : null,
    })),
    grillesVues.filter((g) => g.id === "simulateur").map((g) => ({ cle: g.id, titre: g.titre })),
    ongletsKData.map((k) => ({ cle: k.cle, titre: k.titre })),
  ] : null;
  const faitesBarre = barreDossier ? ETAPES_MENU.filter((e) => faite(e.id)).map((e) => e.id) : null;
  useEffect(() => {
    if (!barreDossier) return;
    Object.assign(gestesBarre, { onAller: allerA, onPartie: (cle) => { if (vue !== "analyse") allerA("analyse"); choisirOnglet(cle); }, onIA: onOuvrirAssistant ? () => (onBasculerAssistant ? onBasculerAssistant() : onOuvrirAssistant()) : null });
  });
  const cleBarre = JSON.stringify([groupesBarre, faitesBarre]);
  useEffect(() => {
    if (!barreDossier) return;
    entrerBarre({ dealId: dossier.deal_id, projetId: dossier.projet_id || null, vue, faites: faitesBarre, groupes: groupesBarre, partie: grilleAnalyse, occupe: deblocageEnCours, ia: !!onOuvrirAssistant, iaOuverte: !!assistantOuvert });
  }, [barreDossier, dossier?.deal_id, dossier?.projet_id, vue, grilleAnalyse, deblocageEnCours, assistantOuvert, cleBarre]);
  useEffect(() => (barreDossier ? () => quitterBarre() : undefined), [barreDossier]);

  const lot = dossier?.lots?.[0];
  const aRelancer =
    dossier?.statut === "documents_demandes" &&
    dossier.relance_prevue_le &&
    new Date(dossier.relance_prevue_le) <= new Date();
  // À l'Analyse, dès 1024 px, le titre du dossier et ses petites icônes montent en tête du panneau des parties
  // (12 nov. 2026, Jules) ; l'en-tête centré ne reste que pour les autres étapes et le téléphone.
  const enPanneau = !!dossier && !enCarte && vue === "analyse";
  // La bande du haut de la page (Analyse.jsx, écran scindé) : le titre et les gestes y montent ; sans elle, ils restent ici.
  const [bande, setBande] = useState(null);
  useEffect(() => {
    const g = document.getElementById("bande-dossier-gauche");
    const t = document.getElementById("bande-dossier-titre");
    const d = document.getElementById("bande-dossier-droite");
    setBande(g && t && d && !enCarte ? { g, t, d } : null);
  }, [dossier?.deal_id, enCarte]);
  const iconesTitre = dossier && (
      <span className="flex items-center gap-1">
        {avantRetour}
        {onRetour && (
          <button type="button" onClick={onRetour} aria-label="Tous les dossiers" title="Tous les dossiers"
            className="grid h-9 w-9 place-items-center rounded-full text-ardoise transition-colors hover:bg-rail-actif hover:text-encre" style={{ background: "transparent" }}>
            <Home className="h-4 w-4" />
          </button>
        )}
      </span>
  );
  // En haut, le nom de l'étape et non celui du dossier (2 déc. 2026, Jules : « dans un dossier, on a le nom de l'étape en
  // haut, pas le nom du dossier ») : Pré-analyse, Analyse (« Data Room » sur son onglet), Vidéo, Projet, Offre…
  // Dans l'Analyse, la bande du haut porte le nom de l'onglet ouvert, pas « Analyse » (2 déc. 2026, Jules : « si on va dans
  // un onglet, en haut on voit le titre de l'onglet ; enlève le titre en haut à gauche dans la page »).
  const nomOnglet = vue === "analyse" ? (grillesVues.find((g) => g.id === grilleAnalyse)?.titre || ongletsKData.find((k) => k.cle === grilleAnalyse)?.titre || null) : null;
  const nomVue = (ETAPES_MENU.find((e) => e.id === vue) || FRISE.find((e) => e.id === vue))?.label || null;
  const nomEtape = dataRoomOuverte ? "Data room" : nomOnglet || nomVue;
  // Le fil en haut à gauche commence par l'étape, plus par le dossier (23 déc. 2026, Jules : « au lieu de nom du projet >
  // Bail, je veux Analyse > ») : « Analyse › Bail », « Analyse › Data room » ; une étape sans onglet garde son nom seul.
  const tete = nomVue && nomEtape && nomVue !== nomEtape ? nomVue : null;
  const titreSeul = dossier && (
    <>
      {nomEtape
        ? <h1 className="m-0 min-w-0 truncate text-[24px] font-normal leading-[1.2] tracking-[-0.01em] text-encre">{nomEtape}</h1>
        : <TitreDossier dossier={dossier} apercu={apercu} onRefresh={onRefresh} compact={!!bande} />}
      {aRelancer && (
        <Badge className="bg-red-500/15 text-red-300 border-red-500/30 flex items-center gap-1 flex-shrink-0">
          <Clock className="w-3 h-3" /> À relancer
        </Badge>
      )}
    </>
  );
  // L'en-tête de la maquette Pré-analyse (4 déc. 2026, Jules, 01 Pre-analyse.html), à toutes les étapes : « ‹ Dossiers » en
  // pilule de verre, puis le fil « KFC · Lyon 2e › Pré-analyse » à la taille du titre de page, le dossier en `ardoise`,
  // l'étape en `encre`. Les gestes restent à droite.
  const filDossier = dossier && nomEtape && (
    // Le nom de l'étape seul (5 déc. 2026, Jules : « j'aime pas KFC · Lyon 2e › Pré-analyse ; juste comme Tableau de bord en
    // haut à gauche ») : plus de pilule « Dossiers » ni de fil ; le dossier se quitte par Dossiers dans la barre.
    // Le bouton qui ferme la barre des étapes passe sous le titre, à gauche (14 déc. 2026, Jules : « sous le titre, pas à
    // droite, dans l'analyse, la préanalyse et partout ») : la même place à toutes les étapes du dossier.
    <span className="flex min-w-0 flex-col items-start gap-1.5">
    <span className="flex min-w-0 items-center gap-2.5">
      {/* Le nom du dossier en tête, atténué, puis un chevron et la page (5 déc. 2026, Jules : « le titre du dossier en gris, un
          peu plus atténué, un petit triangle, puis le nom de la page ») ; même place, même taille. */}
      <h1 className="k-titre-page m-0 flex min-w-0 flex-none items-center gap-2 text-encre">
        {/* Un léger dégradé, du haut vers le bas (5 déc. 2026, Jules) : chaque mot s'éclaircit en descendant. */}
        {tete && <>
          {/* Blanc, sans dégradé (23 déc. 2026, Jules : « sans effet et blanc »). */}
          <span className="min-w-0 max-w-[30vw] truncate text-encre">{tete}</span>
          <ChevronRight aria-hidden className="h-5 w-5 flex-none text-encre" strokeWidth={1.8} />
        </>}
        {/* Rien après le chevron (23 déc. 2026, Jules : « pas de texte après > ») : la partie se lit dans la barre des étapes. */}
        {!tete && <span className="min-w-0 truncate text-encre">{nomEtape}</span>}
      </h1>
      {aRelancer && (
        <Badge className="bg-red-500/15 text-red-300 border-red-500/30 flex flex-none items-center gap-1">
          <Clock className="w-3 h-3" /> À relancer
        </Badge>
      )}
    </span>
    </span>
  );
  // Les gestes de la Pré-analyse, en haut à droite (même maquette) : la fiche et la calculatrice s'ouvrent dans la carte
  // du lot (CarteLot, « klocka:outil-preanalyse ») ; « Valider la pré-analyse » mène à l'Analyse, qu'il débloque au besoin.
  const outilPreanalyse = (outil) => window.dispatchEvent(new CustomEvent("klocka:outil-preanalyse", { detail: { outil, deal_id: dossier?.deal_id } }));
  // Voir la fiche et Calculatrice aussi sur la Data room (maquette du 4 déc. 2026), à gauche d'« Importer depuis Google Drive ».
  // Les parties lues pièce par pièce (Bail, Quittances…) ont les mêmes outils en tête (maquette « Bail », 5 déc. 2026,
  // Jules) ; « Valider le bail » passe à la partie suivante, comme « Valider la pré-analyse » ouvre l'Analyse.
  const partiePiece = vue === "analyse" && GRILLES_ANALYSE.find((g) => g.id === grilleAnalyse)?.parPiece;
  // Dans l'Analyse (Data room, Bail, Quittances, Copropriété, Diagnostics, Marché, Presse, Simulateur ; pas Bien / contexte),
  // la recherche de dossiers, le micro et Notes à la place de Voir la fiche et Calculatrice (5 déc. 2026, Jules : « comme
  // dans le mode appel »). La Pré-analyse garde la fiche et la calculatrice ; Bien / contexte ne change pas.
  const rechercheEnTete = dossier && (dataRoomOuverte || (vue === "analyse" && grilleAnalyse !== "fiche"));
  const outilsPreanalyse = dossier && rechercheEnTete ? (
    <>
      <RechercheDossiers />
      {/* Réglages des tableaux à la place de « Valider le bail », « Valider les quittances »… (16 déc. 2026, Jules) : l'ordre
          des colonnes, celles qu'on masque, le style du tableau, la densité. */}
      {/* Partout où il y a des tableaux (28 déc. 2026, Jules : « mettre le truc Réglages partout ») : pièces, autres pièces,
          Sommaire ; et dans Bien et contexte et la Pré-analyse ci-dessous. Un seul réglage pour tous. */}
      {(partiePiece || grilleAnalyse.startsWith("libre:") || grilleAnalyse === "sommaire" || grilleAnalyse === "recoupement") && vue === "analyse" && <ReglagesAnalyse />}
      <BoutonMicro />
      <BoutonNotes />
    </>
  ) : dossier && lot && (vue === "preanalyse" || (vue === "analyse" && grilleAnalyse === "fiche")) && (
    // Sans icône (6 déc. 2026, Jules : « enlève l'icône de Voir la fiche et de Calculatrice ») ; dans Bien et contexte aussi,
    // dans la barre du haut au lieu de la page, du même dessin (même jour : « à gauche des flèches retour et avancer »).
    <>
      <ReglagesAnalyse />
      {boutonFicheSource(dossier) && (
        <button type="button" onClick={() => outilPreanalyse("fiche")} className="k-btn k-btn--verre !px-4 !text-[14px] !font-medium">
          Voir la fiche
        </button>
      )}
      <button type="button" onClick={() => outilPreanalyse("calculatrice")} className="k-btn k-btn--verre !px-4 !text-[14px] !font-medium">
        Calculatrice
      </button>
      {!apercu && vue === "preanalyse" && (
        <button type="button" onClick={() => allerA("analyse")} disabled={deblocageEnCours} className="k-btn k-btn--principal !text-[14px] !font-medium">
          {deblocageEnCours && <Loader2 className="h-4 w-4 animate-spin" />}Valider la pré-analyse
        </button>
      )}
    </>
  );
  // Plus de « Créer le projet / Voir le projet » à côté du titre (26 nov. 2026, Jules) : le Projet est une étape du dossier.
  const blocTitre = dossier && <>{iconesTitre}{titreSeul}</>;

  return (
    // À l'étape Offre, l'Éditeur prend toute la hauteur : pas d'espace au-dessus de lui.
    <div className={enCarte ? "space-y-5 px-6 pb-10" : dossier && vue === "offre" ? "" : "space-y-5"}>
      {apercu && (
        <div className="rounded-md border border-sky-500/25 bg-sky-500/[0.07] px-4 py-3 flex items-start gap-2 text-sm text-sky-200/90">
          <Eye className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
          <span>
            Mode aperçu — dossier fictif, toutes les étapes sont ouvertes pour visiter les écrans.
            Aucune action n'est exécutée et rien n'est enregistré.
          </span>
        </div>
      )}

      {dossier?.test && !apercu && <BandeauTest dossier={dossier} />}

      {abandonne && !apercu && (
        <Bandeau
          type="alerte"
          items={["Dossier abandonné et archivé. Les étapes restent consultables, les actions sont désactivées."]}
        />
      )}

      {/* À côté du chat (17 oct. 2026, Jules) : le dossier dans une carte, avec la barre du haut de l'éditeur de présentation. */}
      {dossier && enCarte && (
        <div className="k-barre-apercu sticky top-0 z-20 -mx-6 flex h-14 items-center gap-3 border-b border-trait bg-rail px-5 md:pr-[120px]">
          <div className="flex min-w-0 flex-1 items-baseline gap-3">
            <span className="truncate text-[14.5px] text-encre">{dossier.titre || dossier.nom || dossier.lots?.[0]?.synthese?.titre || "Dossier"}</span>
            <span className="flex-none truncate text-[12.5px] text-ardoise">{(FRISE.find((e) => e.id === vue) || {}).label}{aRelancer ? " · à relancer" : ""}{abandonne ? " · abandonné" : ""}</span>
          </div>
          {aValider.length > 0 && (
            <button type="button" onClick={() => document.getElementById("a-valider-dossier")?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="inline-flex h-8 flex-none items-center gap-1.5 rounded-full bg-menthe px-3 text-[12.5px] text-sur-menthe hover:bg-menthe-survol">
              {aValider.length} à valider
            </button>
          )}
          {(vue === "documents" || (vue === "analyse" && grilleAnalyse === "data_room")) && !apercu && <ActionsDataRoom dossier={dossier} onRefresh={onRefresh} onAnalyse={(onglet) => { allerA("analyse"); if (onglet || grilleAnalyse === "data_room") setGrilleAnalyse(onglet || "bail"); }} />}
          {actionsBarre}
          {!apercu && <MenuActionsDossier dossier={dossier} abandonne={abandonne} onSupprimer={supprimer} onDupliquer={dossier?.deal_id && !dupliquer.isPending ? () => dupliquer.mutate(dossier.deal_id) : null}
            onAbandonner={() => {
              if (!window.confirm("Abandonner ce dossier ? Il restera consultable.")) return;
              base44
                .request("POST", `/api/preanalyse/dossiers/${dossier.deal_id}/abandonner`)
                .then(() => { toast.success("Dossier abandonné"); onRefresh?.(); })
                .catch((e) => toast.error(e?.message || "Abandon impossible"));
            }} />}
          {onFermer && (
            <button type="button" onClick={onFermer} aria-label="Fermer le dossier" title="Tous les dossiers"
              className="ml-1 grid h-9 w-9 flex-none place-items-center rounded-full text-ardoise hover:bg-relief hover:text-encre" style={{ background: "transparent" }}>
              <IconeFermer className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
      {/* En-tête du dossier : le nom, puis la frise des huit étapes. */}
      {dossier && (
        <>
          {/* À l'étape Offre, la lettre seule : ni le nom du dossier, ni le choix du mode (28 oct. 2026, Jules). */}
          {/* Une seule ligne (29 oct. 2026, Jules) : « Tous les dossiers » à gauche, le nom au milieu, les gestes à droite. */}
          {/* Le titre et ses petites icônes au centre (11 nov. 2026, Jules) ; la colonne de gauche, vide, équilibre celle des gestes. */}
          {/* Avec la nouvelle barre, ni la maison ni l'assistant en haut (1er déc. 2026, Jules) : le menu en icônes mène aux
              dossiers, l'entrée IA de la barre ouvre l'assistant. */}
          {bande && !barreDossier && createPortal(iconesTitre, bande.g)}
          {bande && barreDossier && filDossier && createPortal(filDossier, bande.g)}
          {bande && !(barreDossier && filDossier) && createPortal(<span className="flex min-w-0 items-center gap-1.5">{titreSeul}</span>, bande.t)}
          {bande && createPortal(<>
            {outilsPreanalyse}
            {(vue === "documents" || (vue === "analyse" && grilleAnalyse === "data_room")) && !apercu && <ActionsDataRoom dossier={dossier} onRefresh={onRefresh} onAnalyse={(onglet) => { allerA("analyse"); if (onglet || grilleAnalyse === "data_room") setGrilleAnalyse(onglet || "bail"); }} />}
            {!dataRoomOuverte && actionsBarre}
            {vue === "analyse" && !apercu && !dataRoomOuverte && <FlechesVersions dealId={dossier.deal_id} />}
          </>, bande.d)}
          {!apercu && <OutilsDuDossier dossier={dossier} />}
          {!enCarte && !bande && vue !== "offre" && <div className={`grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 md:pr-[112px] max-md:grid-cols-[1fr_auto] max-md:gap-3 ${enPanneau ? "lg:hidden" : ""}`}>
            <div className="max-md:hidden" aria-hidden />
            <div className="flex min-w-0 flex-wrap items-center justify-center gap-2.5 text-center max-md:col-span-2 max-md:row-start-2 max-md:justify-start">
              {/* Le bouton du panneau du chat, à gauche de la maison (2 nov. 2026, Jules) ; le projet à droite du titre (30 oct.). */}
              {barreDossier ? titreSeul : blocTitre}
            </div>
            {/* k-actions-dossier : en mode IA, le « … » se range sous la cloche (index.css), même taille, même colonne. */}
            <div className="k-actions-dossier flex flex-none flex-wrap items-center justify-end gap-2">
            {/* La Data Room : ses deux gestes à gauche du « ⋯ » (29 oct. 2026, Jules). */}
            {(vue === "documents" || (vue === "analyse" && grilleAnalyse === "data_room")) && !apercu && <ActionsDataRoom dossier={dossier} onRefresh={onRefresh} onAnalyse={(onglet) => { allerA("analyse"); if (onglet || grilleAnalyse === "data_room") setGrilleAnalyse(onglet || "bail"); }} />}
            {/* Annuler / rétablir : sur la ligne des onglets de l'Analyse, plus dans l'en-tête (11 nov. 2026, Jules). */}
            {/* Sur l'onglet Data Room, ni Mode IA / Normal ni « ⋯ » (29 oct. 2026, Jules), comme à l'étape Data Room. */}
            {!dataRoomOuverte && actionsBarre}
            {outilsPreanalyse}
            {/* Plus de « ⋯ » à droite (30 oct. 2026, Jules) : abandonner et supprimer restent dans le « ⋯ » de la liste. */}
            </div>
          </div>}
          {/* Les étapes passent dans le menu de droite (18 oct. 2026, Jules) ; au téléphone, la frise reste en haut. */}
          <div className="md:hidden"><FriseDossier vue={vue} etapes={ETAPES_MENU} estFaite={(e) => faite(e.id)} onAller={allerA} occupe={deblocageEnCours} /></div>
        </>
      )}

      {/* Sans dossier encore, l'étape se choisit au même endroit, en haut à droite. */}
      {!dossier && (
        <div className="mb-6 flex justify-end">
          <MenuEtapes etape={etape} debloquee={debloquee} dossier={null} deblocageEnCours={deblocageEnCours} onEtape={setEtape} onPasser={passerVersEtape} abandonne={false} apercu={apercu} onAbandonner={() => {}} />
        </div>
      )}
      {dossier && vue !== "offre" && <div className={`mb-6 ${enPanneau || barreDossier ? "lg:hidden" : ""}`} />}

      {/* Le simulateur prend toute la largeur (17 oct. 2026, Jules) : la colonne de droite s'efface. */}
      {/* À côté du chat (écran scindé), la colonne de droite ne se met à côté qu'à partir de 1700 px ; avant, elle passe dessous. */}
      {/* À l'Analyse, l'en-tête est caché : aucun écart au-dessus du panneau, qui part du haut (12 nov. 2026, Jules). */}
      <div className={enPanneau || barreDossier ? "lg:!mt-0" : undefined}>
      <div>
      {/* La Pré-analyse en pleine largeur (11 nov. 2026, Jules) : la colonne de droite (À valider, fil) passe dessous. */}
      <div className={dossier && !pleineLargeur ? `grid items-start gap-4 ${vue === "preanalyse" ? "" : etroit ? "min-[1700px]:grid-cols-[minmax(0,1fr)_400px]" : "lg:grid-cols-[minmax(0,1fr)_400px]"}` : ""}>
      <div className="min-w-0 space-y-5">
      {/* Le chat du haut retiré de la pré-analyse et de l'analyse (16 oct. 2026, Jules) ; à l'étape Analyse, ses documents restent. */}
      {/* La Data Room : une zone de dépôt par type de pièce, rien d'autre (29 oct. 2026, Jules). */}
      {dossier && vue === "documents" && <DepotsDossier dossier={dossier} apercu={apercu} onRefresh={onRefresh} />}

      {/* Contenu de l'étape courante */}
      <div key={dossier ? vue : etape} className="animate-in fade-in slide-in-from-bottom-2 duration-500 ease-out space-y-5">
        {!dossier && etape === 1 && <EtapeMail dossier={dossier} onSuivant={() => setEtape(2)} apercu={apercu} brouillon={brouillonMail} onBrouillon={setBrouillonMail} />}
        {/* La Pré-analyse s'ouvre sur la fiche du bien : la case de la Data Room, la même pièce des deux côtés. */}
        {montre("preanalyse") && (
          <EtapePreanalyse
            dossier={dossier}
            onAnalyserFichier={(fichier) => analyserFiche.mutate({ fichier })}
            onAnalyserTexte={(texte) => analyserFiche.mutate({ texte })}
            analyseEnCours={analyserFiche.isPending}
            onArreterAnalyse={() => arretAnalyse.current?.abort()}
            onSaisie={onSaisie}
            enCours={enCours}
            onRefresh={onRefresh}
            apercu={apercu}
          />
        )}
        {/* Plus de carte « Source » sous la fiche (16 déc. 2026, Jules : « pas besoin, la source est à droite de l'avis de
            l'analyste ») ; la fiche reste dans la Data Room, case Fiche du bien. */}
        {montre("analyse") && (
          <div id="tables-analyse" className="pt-6 lg:pt-0">
            {/* Les parties du dossier dans un panneau à gauche (12 nov. 2026, Jules, planche « Analyse ») : Les pièces, puis
                Hors pièces, puis les analyses K rangées dans l'affaire. Sous 1024 px, les onglets d'avant. */}
            <div className="mb-5 lg:hidden">
              <Onglets items={[...grillesVues.map((g) => ({ cle: g.id, titre: titreOnglet(g) })), ...ongletsKData]} valeur={grilleAnalyse} onChange={choisirOnglet} taille="page" />
            </div>
            {/* lg:pr-14 : la colonne des étapes, posée à droite de l'écran, ne recouvre pas les tableaux. */}
            {/* Un trait sépare le panneau du contenu, sur toute la hauteur (12 nov. 2026, Jules). */}
            {/* Le panneau ne remonte plus en bas de page (12 nov. 2026, Jules : « il faut que ça reste stable ») : collant, il
                ne sort pas de cette rangée ; elle descend donc jusqu'au bout du défilement, par-dessus les 32 px du bas de
                la page (py-8 d'Analyse.jsx), rendus au contenu. Pas sous le Simulateur : sa décision suit. */}
            <div className={`flex items-stretch gap-8 ${barreDossier ? "" : "lg:pr-14"} ${grilleAnalyse !== "simulateur" ? "lg:-mb-8" : ""}`}>
            <div className={`k-parties-dossier hidden w-[184px] flex-none border-r border-trait pr-3 ${barreDossier ? "" : "lg:block"}`}>
            {/* Dans l'écran scindé, le panneau prend la hauteur visible : « Voir le projet » se pose en bas (12 nov. 2026, Jules). */}
            <nav aria-label="Parties du dossier" className={`sticky top-0 flex flex-col pt-7 ${bande ? "h-[calc(100dvh-48px)] pb-6" : ""}`}>
              {!bande && <div className="mb-5 flex flex-wrap items-center gap-1.5">{blocTitre}</div>}
              {[["Les pièces", grillesVues.filter((g) => g.id === "data_room" || g.parPiece || g.piece)], ["Hors pièces", grillesVues.filter((g) => g.id !== "data_room" && !g.parPiece && !g.piece)], ["Analyses K", ongletsKData]].filter(([, l]) => l.length).map(([groupe, liste], i) => (
                <React.Fragment key={groupe}>
                  {/* Les menus seuls, sans « LES PIÈCES » ni « HORS PIÈCES » (12 nov. 2026, Jules) : un écart entre les groupes. */}
                  {i > 0 && <span aria-hidden="true" className="block h-4" />}
                  {liste.map((g) => {
                    const cle = g.cle || g.id;
                    const ici = grilleAnalyse === cle;
                    return (
                      <button key={cle} type="button" onClick={() => choisirOnglet(cle)} aria-current={ici ? "page" : undefined}
                        className={`flex h-9 w-full items-center rounded-[8px] px-2.5 text-left text-[14px] transition-colors ${ici ? "bg-rail-actif text-encre" : "text-craie hover:bg-relief hover:text-encre"}`} style={ici ? undefined : { background: "transparent" }}>
                        <span className="min-w-0 flex-1 truncate">{g.id ? titreOnglet(g) : g.titre}</span>
                      </button>
                    );
                  })}
                </React.Fragment>
              ))}
              {/* L'onglet IA (16 nov. 2026, Jules : « un onglet IA qui ouvre le chat ») : l'assistant du dossier s'ouvre à gauche. */}
              {onOuvrirAssistant && (
                <>
                  <span aria-hidden="true" className="block h-4" />
                  <button type="button" onClick={() => (onBasculerAssistant ? onBasculerAssistant() : onOuvrirAssistant())} aria-pressed={assistantOuvert}
                    title={assistantOuvert ? "Fermer l'assistant" : "Ouvrir l'assistant"}
                    className={`flex h-9 w-full items-center gap-2 rounded-[8px] px-2.5 text-left text-[14px] transition-colors ${assistantOuvert ? "bg-rail-actif text-encre" : "text-craie hover:bg-relief hover:text-encre"}`} style={assistantOuvert ? undefined : { background: "transparent" }}>
                    <Sparkles className="h-4 w-4 flex-none text-menthe" strokeWidth={1.8} /><span className="min-w-0 flex-1 truncate">IA</span>
                  </button>
                </>
              )}
            </nav>
            </div>
            <div className={`min-h-[100dvh] min-w-0 flex-1 space-y-5 ${barreDossier ? "" : "pt-7"} ${grilleAnalyse !== "simulateur" ? "lg:pb-8" : ""}`}>
            {/* Le Marché n'a pas de titre : ses blocs portent chacun le leur, à la même taille (12 nov. 2026, Jules). Dans
                l'écran scindé, la ligne resterait vide : elle disparaît, le premier bloc monte. */}
            {/* La Data Room : le titre centré, les gestes à droite (1er déc. 2026, Jules : « le titre reste centré au milieu »). */}
            {/* La Data Room porte son nom en haut, à la place de celui du dossier (2 déc. 2026) : pas de second titre ici. */}
            {/* Plus de titre d'onglet au-dessus des tableaux des pièces, chacun porte le sien (2 déc. 2026, Jules : « enlève
                Diagnostics en haut »). */}
            {/* Plus aucun titre d'onglet dans la page : la bande du haut le porte (2 déc. 2026, Jules). Sans bande, la ligne
                garde ses gestes. */}
            <div className={`flex min-h-9 items-center justify-between gap-3 ${bande ? "lg:hidden" : ""}`}>
              {/* Aligné sur le bord droit des tableaux (12 nov. 2026, Jules) : sans k-actions-dossier, qui décale de 16 px. */}
              <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
                {/* L'en-tête centré caché, ses gestes viennent ici : ceux de la Data Room, Mode IA / Normal, les versions. */}
                {!bande && <span className="hidden items-center gap-2 lg:flex">
                  {grilleAnalyse === "data_room" && !apercu && <ActionsDataRoom dossier={dossier} onRefresh={onRefresh} onAnalyse={(onglet) => setGrilleAnalyse(onglet || "bail")} />}
                  {!dataRoomOuverte && actionsBarre}
                </span>}
                {!apercu && !bande && <FlechesVersions dealId={dossier.deal_id} />}
              </span>
            </div>
            {analyseKData && <FenetreAnalyseKData analyse={analyseKData} onFermer={() => setAnalyseKData(null)} />}
            {/* Changer d'onglet : le contenu entre en fondu en montant un peu (18 oct. 2026). */}
            <motion.div key={grilleAnalyse} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }} className={`space-y-5 ${bande ? "lg:!mt-0" : ""}`}>
            {GRILLES_ANALYSE.find((g) => g.id === grilleAnalyse)?.parPiece && <GrillesPieces dossier={dossier} onglet={grilleAnalyse} apercu={apercu} />}
            {/* Géorisques sur l'adresse du bien, dans les diagnostics (26 nov. 2026, Jules). */}
            {grilleAnalyse === "diagnostics" && adresseDuDossier(dossier) && <div className="mt-6 max-w-[520px]"><ApercuGeorisques adresse={adresseDuDossier(dossier)} /></div>}
            {/* La section Vendeur est retirée de l'Analyse (30 oct. 2026, Jules). */}
            {grilleAnalyse === "sommaire" && <Sommaire dossier={dossier} apercu={apercu} onAller={setGrilleAnalyse} />}
            {grilleAnalyse === "recoupement" && <Recoupement dossier={dossier} apercu={apercu} />}
            {grilleAnalyse === "data_room" && <DepotsDossier dossier={dossier} apercu={apercu} onRefresh={onRefresh} />}
            {grilleAnalyse.startsWith("libre:") && <AutresPieces key={grilleAnalyse} dossier={dossier} zone={grilleAnalyse.slice(6)} apercu={apercu} />}
            {/* L'ancien Marché (adresse, verdict de prix, journal des lectures) cède la place aux outils (11 nov. 2026). */}
            {grilleAnalyse === "fiche" && <FicheAnalyse dossier={dossier} onSaisie={onSaisie} onRefresh={onRefresh} enCours={enCours} apercu={apercu} />}
            {/* Note de l'analyste et Sources en tête du Marché, comme les Diagnostics (28 déc. 2026, Jules) : la source est la fiche
                du bien, que les outils du marché lisent. */}
            {grilleAnalyse === "marche" && dossier?.deal_id && !apercu && (
              <NoteDeLaPartie dossier={dossier} partie="marche"
                pieces={(analysePieces.data?.emplacements || []).filter((e) => e.id === "fiche").flatMap((e) => e.documents).map((d) => ({ id: d.id, nom: d.nom, titre: d.titre, url: d.url, mime: d.mime }))}
                videSources="Pas de fiche du bien dans la Data Room" />
            )}
            {grilleAnalyse === "marche" && dossier?.deal_id && <MarcheAnalyse dealId={dossier.deal_id} index={0} apercu={apercu} />}
            {grilleAnalyse === "presse" && dossier?.deal_id && <PresseDossier dealId={dossier.deal_id} apercu={apercu} />}
            {/* L'onglet Historique retiré (29 oct. 2026, Jules). */}
            {grilleAnalyse === "simulateur" && (
              // Toujours là (29 oct. 2026, Jules) : les chiffres du dossier s'il en a, sinon vide ; ce qu'on tape s'enregistre seul.
              <SimulateurDossier contexteIA={contexteDuLot(dossier?.lots?.[0])} parametres={dossier?.lots?.[0]?.simulateur || {}} depuisAnalyse={analysePieces.data?.simulateur} dealId={apercu ? null : dossier?.deal_id} lotIndex={0} onEnregistre={onRefresh} />
            )}
            {GRILLES_ANALYSE.filter((g) => g.id === grilleAnalyse && g.grilles).map((g) => (
              <GrilleCriteres key={g.id} grilles={g.grilles} dossier={dossier} apercu={apercu} onPreuve={(p) => setPreuveGrille(p)} />
            ))}
            </motion.div>
            {preuveGrille && (
              // Sur la page entière, au-dessus de la photo de profil ; un clic à côté le ferme (26 nov. 2026, PanneauSource).
              // Fermé par un clic sur une autre preuve : seule celle-ci se ferme, la nouvelle s'ouvre.
              <PanneauSource key={`${preuveGrille.document_id}:${preuveGrille.page}:${preuveGrille.citation}`} onFermer={() => { const p = preuveGrille; setPreuveGrille((x) => (x === p ? null : x)); }}
                className="overflow-y-auto overscroll-contain p-4 max-md:p-3 max-md:pt-[max(12px,env(safe-area-inset-top))]">
                {(fermer) => <Tiroir cellule={{ page: preuveGrille.page, citation: preuveGrille.citation }} ligne={{ document_id: preuveGrille.document_id, document_nom: preuveGrille.document_nom, document_url: preuveGrille.document_url }} onFermer={fermer} dealId={dossier?.deal_id || null} />}
              </PanneauSource>
            )}
            </div>
            </div>
          </div>
        )}
        {dossier && vue === "video" && (
          <div className="space-y-2.5 pt-4">
            <p className="m-0 text-[14px] text-encre">Vidéo</p>
            <VideoFilmee dealId={dossier.deal_id} apercu={apercu} />
          </div>
        )}
        {dossier && vue === "projet" && <EtapeProjet dossier={dossier} onRefresh={onRefresh} apercu={apercu} />}
        {dossier && vue === "reception" && <VueReception dossier={dossier} />}
        {dossier && vue === "clients" && <VueClients dossier={dossier} />}
        {dossier && vue === "offre" && <VueOffre dossier={dossier} apercu={apercu} />}
        {montre("plateforme") && <EtapePlateforme dossier={dossier} onRefresh={onRefresh} apercu={apercu} />}
        {montre("bancaire") && <EtapePresentation dossier={dossier} onRefresh={onRefresh} apercu={apercu} />}
      </div>
      {/* « Action suivante » retirée de toutes les étapes le 17 oct. 2026 (Jules) ; la frise suffit. */}
      </div>
      {dossier && !pleineLargeur && <ColonneDroite dossier={dossier} apercu={apercu} onAller={allerA} vue={vue} onRefresh={onRefresh} />}
      </div>
      </div>
      {dossier && (
        // Avec la nouvelle barre, le menu de droite ne sert plus qu'aux écrans étroits, où la barre est cachée.
        <div className={barreDossier ? "md:hidden" : "contents"}>
          <MenuEtapesDroite items={ETAPES_MENU.map((e) => ({ cle: e.id, titre: e.label, n: e.n, faite: faite(e.id) }))} valeur={vue} onChange={allerA} occupe={deblocageEnCours} />
        </div>
      )}
      </div>
      {/* Le simulateur de la pré-analyse passe sous les deux colonnes : toute la largeur, la colonne de droite comprise. */}
      {dossier && vue === "preanalyse" && lot?.simulateur && (
        <section id="dossier-simulateur" className="mt-8 scroll-mt-5">
          {/* Son titre, comme « Résumé » (maquette Pré-analyse, 4 déc. 2026). */}
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 className="m-0 font-titre text-[22px] font-medium leading-7 tracking-[-0.01em] text-encre">Simulateur</h2>
            <span className="text-[14px] text-ardoise">Calculé à partir de la fiche</span>
          </div>
          <SimulateurDossier contexteIA={contexteDuLot(lot)} parametres={lot.simulateur} dealId={dossier.deal_id} lotIndex={lot.index ?? 0} onEnregistre={onRefresh} />
        </section>
      )}
      {/* Le chat à gauche sur ordinateur (Analyse.jsx) ; fermé, ou au téléphone, la barre du bas l'appelle. */}
      {dossier && !apercu && vue !== "offre" && !assistantAGauche && <div className="h-24" aria-hidden />}
      {dossier && !apercu && vue !== "offre" && !assistantAGauche && !assistant && <BarreAssistant onOuvrir={(texte) => {
        if (onOuvrirAssistant) { onOuvrirAssistant(texte); return; }
        setAssistant(true); setTimeout(() => window.dispatchEvent(texte ? new CustomEvent("klocka:lancer", { detail: { texte } }) : new CustomEvent("klocka:assistant")), 60);
      }} />}
      {dossier && !apercu && vue !== "offre" && !assistantAGauche && !onOuvrirAssistant && (
        <PanneauAssistant ouvert={assistant} onFermer={() => setAssistant(false)} dealId={dossier.deal_id} etape={vue}
          onglet={vue === "analyse" ? grilleAnalyse : vue === "documents" ? "data_room" : null}
          sur={vue === "analyse" ? GRILLES_ANALYSE.find((g) => g.id === grilleAnalyse)?.titre || null : (FRISE.find((e) => e.id === vue) || {}).label || null}
          onReponse={onRefresh} />
      )}

    </div>
  );
}

// Bandeau du mode test : le cycle est réel (statuts, journal, décisions) mais
// aucun appel API ne part — mails simulés, documents fictifs, marché intact.
function BandeauTest({ dossier }) {
  const navigate = useNavigate();
  const supprimer = useMutation({
    mutationFn: () => base44.request("DELETE", `/api/preanalyse/dossiers/${dossier.deal_id}`),
    onSuccess: () => {
      toast.success("Deal de test supprimé");
      navigate("/Dossiers");
    },
    onError: (e) => toast.error(e?.message || "Suppression impossible"),
  });

  return (
    <div className="rounded-md border border-menthe/25 bg-menthe/[0.06] px-4 py-3 flex flex-wrap items-center gap-2 text-sm text-amber-200/90">
      <FlaskConical className="w-3.5 h-3.5 flex-shrink-0" />
      <span className="flex-1 min-w-56">
        Mode test — chaque bouton agit réellement (statuts, journal, projet), mais aucun appel API
        ne part : mails simulés, documents fictifs, base marché non alimentée.
      </span>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => supprimer.mutate()}
        disabled={supprimer.isPending}
        className="text-amber-200/80 hover:text-encre hover:bg-encre/5 flex-shrink-0"
      >
        {supprimer.isPending ? (
          <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
        ) : (
          <Trash2 className="w-3.5 h-3.5 mr-1.5" />
        )}
        Supprimer le deal de test
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Étape 1 — Mail : écrire à l'agent pendant l'appel… ou passer
// ---------------------------------------------------------------------------

// Gabarits de l'étape 1 : chacun pré-écrit l'instruction de composition, à
// compléter avec l'adresse du bien et le nom de l'agent.

function EtapeMail({ dossier, onSuivant, apercu, brouillon: brouillonExterne, onBrouillon }) {
  const [brouillonLocal, setBrouillonLocal] = useState(null);
  // Le brouillon vient du chat du haut quand il est piloté de là.
  const brouillon = brouillonExterne !== undefined ? brouillonExterne : brouillonLocal;
  const setBrouillon = onBrouillon || setBrouillonLocal;
  const [expediteur, setExpediteur] = useState(() => localStorage.getItem("klocka:dernier-expediteur") || "");

  const { data: statutMail } = useQuery({
    queryKey: ["mail-status"],
    queryFn: () => base44.functions.invoke("getMailStatus", {}),
    enabled: !apercu,
  });
  const comptes = statutMail?.accounts || [];

  const envoyer = useMutation({
    mutationFn: (depuis) =>
      base44.functions.invoke("sendMail", {
        from: depuis || expediteur || undefined,
        to: brouillon.to,
        subject: brouillon.subject,
        body: brouillon.body,
        ...(dossier ? { deal_id: dossier.deal_id } : {}),
      }),
    onSuccess: (r) => {
      if (r?.success || r?.simulated) {
        toast.success(r?.simulated ? "Envoi simulé (aucun compte connecté)" : "Mail envoyé");
        setBrouillon(null);
        onSuivant?.();
      } else toast.error(r?.error || "Envoi impossible");
    },
  });

  // Sans boîte connectée, « Envoyer » ouvre d'abord la connexion Gmail : le
  // brouillon reste à l'écran et part dès que la boîte est rattachée.
  const { connecter, enCours: connexionEnCours } = useConnexionGmail((email) => {
    setExpediteur(email);
    localStorage.setItem("klocka:dernier-expediteur", email);
    envoyer.mutate(email);
  });
  const sansCompte = comptes.length === 0;
  const googleConfigure = statutMail?.google?.enabled !== false;
  // Deal de test : envoi simulé côté serveur, aucune boîte requise.
  const test = !!dossier?.test;

  // L'étape n'est « derrière nous » que si elle a été franchie : fiche reçue
  // par mail, mail déjà envoyé, ou dossier avancé au-delà de l'étape 1. Un
  // dossier tout juste créé reste sur l'écran de composition.
  const mailEnvoye = (dossier?.suivi || []).some((s) => s.type === "mail" || s.intention === "mail_agent");
  const etapeFranchie = !!dossier && (!!dossier.source_mail || mailEnvoye || (Number(dossier.etape_max) || 1) > 1);
  // Le chat du haut rédige : ici on ne montre plus que le brouillon obtenu.
  if (onBrouillon && !brouillon && !etapeFranchie) {
    return (
      <div className="bg-surface border border-trait rounded-md px-5 py-8 text-center">
        <p className="m-0 text-[13.5px] text-ardoise">
          Décrivez le mail dans le chat ci-dessus, ou choisissez un gabarit, puis générez le brouillon.
        </p>
      </div>
    );
  }

  if (dossier && !apercu && etapeFranchie) {
    return (
      <div className="k-verre px-6 py-5">
        <div className="flex items-center gap-[18px] max-md:flex-wrap">
          <span className="w-10 h-10 rounded-full bg-relief border border-bord-vif text-encre flex items-center justify-center flex-shrink-0">
            {dossier.source_mail ? <Mail className="w-4 h-4" /> : <Check className="w-4 h-4" strokeWidth={2.2} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="m-0 text-encre text-[15px] font-semibold">
              {dossier.source_mail ? "Fiche reçue par mail" : "Étape passée"}
            </p>
            <p className="m-0 text-ardoise text-[13.5px] mt-[3px] leading-relaxed">
              {dossier.source_mail
                ? `${dossier.source_mail.de || ""} — « ${dossier.source_mail.objet || ""} » le ${dossier.source_mail.date ? new Date(dossier.source_mail.date).toLocaleString("fr-FR") : "?"}`
                : `La fiche « ${dossier.source?.nom_fichier || "texte collé"} » a été déposée directement, sans échange de mail préalable dans la plateforme.`}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <TitreEtape
        n={1}
        titre="Mail à l'agent"
        description="À écrire pendant l'appel, depuis le chat en haut de page. Le brouillon apparaît ici, prêt à relire et à envoyer depuis votre Gmail — ou passez si vous avez déjà la fiche."
      />
      {!brouillon ? (
        <div className="k-verre px-6 py-10 text-center">
          <p className="m-0 text-[13.5px] text-ardoise">
            Rédigez le mail dans le chat en haut de page — un gabarit pour partir vite, puis générez.
          </p>
          <Button
            variant="ghost"
            onClick={onSuivant}
            className="text-ardoise hover:text-encre hover:bg-encre/5 mt-3"
          >
            Passer — j'ai déjà la fiche
          </Button>
        </div>
      ) : (
        <div className="k-verre overflow-hidden">
          {/* Expéditeur : la ligne d'identité du message */}
          {comptes.length > 0 ? (
            <div className="flex items-center gap-3 px-5 py-3 border-b border-relief">
              <span className="text-[11px] tracking-[0.14em] uppercase text-brume w-[74px] max-md:w-[52px] flex-shrink-0">De</span>
              <select
                value={expediteur || comptes[0]?.id}
                onChange={(e) => {
                  setExpediteur(e.target.value);
                  localStorage.setItem("klocka:dernier-expediteur", e.target.value);
                }}
                className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[13.5px] text-encre cursor-pointer max-md:text-[16px]"
              >
                {comptes.map((c) => (
                  <option key={c.id} value={c.id} className="bg-surface">{c.label}</option>
                ))}
              </select>
            </div>
          ) : (
            !apercu && (
              <div className="px-5 py-4 border-b border-relief">
                <EncartConnexionGmail
                  googleConfigure={googleConfigure}
                  onConnecte={(email) => {
                    setExpediteur(email);
                    localStorage.setItem("klocka:dernier-expediteur", email);
                  }}
                />
              </div>
            )
          )}

          {/* Destinataire et objet, sur filets fins */}
          <div className="flex items-center gap-3 px-5 py-3 border-b border-relief">
            <label htmlFor="mail-to" className="text-[11px] tracking-[0.14em] uppercase text-brume w-[74px] max-md:w-[52px] flex-shrink-0">À</label>
            <input
              id="mail-to"
              value={brouillon.to}
              onChange={(e) => setBrouillon({ ...brouillon, to: e.target.value })}
              placeholder="agent@agence.fr"
              className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[13.5px] text-encre placeholder:text-bord-vif max-md:text-[16px]"
            />
          </div>
          <div className="flex items-center gap-3 px-5 py-3 border-b border-relief">
            <label htmlFor="mail-objet" className="text-[11px] tracking-[0.14em] uppercase text-brume w-[74px] max-md:w-[52px] flex-shrink-0">Objet</label>
            <input
              id="mail-objet"
              value={brouillon.subject}
              onChange={(e) => setBrouillon({ ...brouillon, subject: e.target.value })}
              placeholder="Objet du message"
              className="flex-1 min-w-0 bg-transparent border-0 outline-none text-[13.5px] text-encre placeholder:text-bord-vif max-md:text-[16px]"
            />
          </div>

          {/* Corps : la zone d'écriture, sans cadre dans le cadre */}
          <textarea
            value={brouillon.body}
            onChange={(e) => setBrouillon({ ...brouillon, body: e.target.value })}
            rows={14}
            placeholder="Corps du message"
            className="w-full bg-transparent border-0 outline-none resize-y px-5 py-4 text-[13.5px] leading-[1.75] text-craie placeholder:text-bord-vif max-md:text-[16px]"
          />

          {/* Actions */}
          <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-t border-relief bg-surface">
            <button
              onClick={() => setBrouillon(null)}
              className="text-[12.5px] text-ardoise hover:text-encre transition-colors"
            >
              Reprendre
            </button>
            <div className="flex-1" />
            <button
              onClick={onSuivant}
              className="text-[12.5px] text-ardoise hover:text-encre transition-colors px-2"
            >
              Passer sans envoyer
            </button>
            <Button
              onClick={() => (sansCompte && googleConfigure && !test ? connecter() : envoyer.mutate())}
              disabled={
                apercu ||
                !brouillon.to.trim() ||
                !brouillon.subject.trim() ||
                envoyer.isPending ||
                connexionEnCours
              }
              className="bg-menthe hover:bg-menthe-survol text-sur-menthe font-medium h-9 text-[12.5px] rounded-full"
            >
              {(envoyer.isPending || connexionEnCours) && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {test ? "Envoyer (simulé)" : sansCompte && googleConfigure ? "Connecter Gmail et envoyer" : "Envoyer via Gmail"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Étape 2 — Pré-analyse : dépôt (nouveau deal) ou résultat, décision Oui/Non
// ---------------------------------------------------------------------------

/**
 * Pure : le dossier en court dans le fil de l'en-tête (« KFC · Lyon 2e ») : le locataire lu sur la fiche, sinon le début
 * du nom du dossier ; la ville, avec l'arrondissement à Paris, Lyon et Marseille.
 */
export function nomCourtDossier(dossier) {
  const val = (x) => (x && typeof x === "object" && "valeur" in x ? x.valeur : x);
  const l = dossier?.lots?.[0]?.lot || {};
  const nom = String(dossier?.nom || dossier?.titre || "").trim();
  const locataire = String(val(l.locataire_nom) || "").trim() || nom.split(/\s+[-–—·]\s+/)[0];
  const a = val(l.adresse);
  let ville = a && typeof a === "object" ? String(a.ville || "").trim() : "";
  const cp = a && typeof a === "object" ? String(a.code_postal || "") : "";
  const m = cp.match(/^(75|69|13)0(\d{2})$/);
  const nomVille = m && { 75: "Paris", 69: "Lyon", 13: "Marseille" }[m[1]];
  const arr = m ? Number(m[2]) : 0;
  if (nomVille && arr >= 1 && arr <= 20 && (!ville || ville.toLowerCase().startsWith(nomVille.toLowerCase()))) ville = `${nomVille} ${arr}${arr === 1 ? "er" : "e"}`;
  if (!ville) ville = nom.split(/\s+[-–—·]\s+/)[1] || "";
  return [locataire, ville].filter(Boolean).join(" · ") || nom || "Dossier";
}

function EtapePreanalyse({ dossier, onSaisie, enCours, onRefresh, apercu, onAnalyserFichier, onAnalyserTexte, onArreterAnalyse = null, analyseEnCours = false }) {
  // Le titre « 01 Pré-analyse » ne reste que sans dossier : la frise le dit déjà (17 oct. 2026, Jules).
  const titre = dossier ? null : <TitreEtape n={1} titre="Pré-analyse" />;

  // --- Nouveau dossier, ou coquille nommée sans analyse : la fiche entre ici.
  if (!dossier || !dossier.lots?.length)
    return (
      <>
        {titre}
        {dossier?.documents_espace?.length > 0 ? (
          <PreanalyseDepuisDocuments dossier={dossier} onRefresh={onRefresh} apercu={apercu} />
        ) : (
          <DepotFiche onFichier={onAnalyserFichier} onTexte={onAnalyserTexte} onArreter={onArreterAnalyse} enCours={analyseEnCours} apercu={apercu} />
        )}
      </>
    );

  // --- Deal existant : résultat + décision ---------------------------------
  // Les blocs du résultat entrent l'un après l'autre (19 oct. 2026) : à la fin d'une analyse, le verdict se pose.
  return (
    <div className="k-serie space-y-5">
      {titre}
      {dossier.source?.avertissements?.length > 0 && (
        <Bandeau type="info" items={dossier.source.avertissements} />
      )}
      {dossier.profils_configures === 0 && (
        <Bandeau
          type="alerte"
          items={[
            "Aucun profil d'acquéreur n'est encore défini dans server/deal/data/rules.json : le moteur applique les knock-outs et contrôle les données clés, mais ne peut pas conclure à un GO ferme.",
          ]}
        />
      )}
      {dossier.multi_lots && (
        <Bandeau type="info" items={[`Cette fiche décrit ${dossier.lots.length} lots, analysés séparément.`]} />
      )}
      {dossier.lots.map((lot) => (
        <CarteLot
          key={lot.index}
          outilsEnHaut
          apresModes={null}
          sansSimulateur
          lot={lot}
          dossier={dossier}
          onSaisie={(saisie) => onSaisie?.(lot.index, saisie)}
          onRefresh={onRefresh}
          enCours={enCours}
          apercu={apercu}
        />
      ))}

      {/* Les boutons Abandonner / Poursuivre retirés le 17 oct. 2026 (Jules). */}
    </div>
  );
}

// L'attente d'une fiche : l'orbe du chat, et ce que Klocka fait, étape après
// étape. Une analyse prend une à deux minutes ; trois points qui sautent ne
// disaient pas que le travail avançait.
const ETAPES_LECTURE = [
  "Je lis la fiche…",
  "J'extrais l'adresse, la surface et le loyer…",
  "Je vérifie chaque citation dans le texte…",
  "J'applique les règles Klocka…",
  "Je prépare le verdict et le simulateur…",
];

function AttenteAnalyse() {
  const [etape, setEtape] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setEtape((e) => Math.min(e + 1, ETAPES_LECTURE.length - 1)), 8000);
    return () => clearInterval(t);
  }, []);
  return (
    <div data-pilote="analyse-en-cours" className="mt-6 py-4 flex flex-col items-center gap-3" role="status" aria-live="polite">
      <PenseeIA etat={etape === 0 ? "searching" : "working"} taille={64} />
      {/* Chaque étape remplace la précédente en montant ; un reflet passe dessus tant qu'elle dure (19 oct. 2026). */}
      <p key={etape} className="k-entree m-0 text-[13.5px] text-center"><span className="k-scintille">{ETAPES_LECTURE[etape]}</span></p>
      <div className="flex gap-1.5" aria-hidden>
        {ETAPES_LECTURE.map((_, k) => (
          <span key={k} className={`h-1 rounded-full transition-all duration-500 ${k <= etape ? "w-5 bg-menthe" : "w-2 bg-bord"}`} />
        ))}
      </div>
    </div>
  );
}

// La fiche entre par ici ou par le chat : la même analyse, le même bouton
// d'arrêt. Un fichier glissé sur la zone part tout de suite ; un texte collé
// attend « Analyser ».
function DepotFiche({ onFichier, onTexte, onArreter = null, enCours = false, apercu = false }) {
  const inputFichier = useRef(null);
  const [texte, setTexte] = useState("");
  const [survol, setSurvol] = useState(false);
  const inerte = enCours || apercu;

  const choisir = (f) => { if (f && !inerte) onFichier(f); };

  // Le style des écrans du dossier (2 déc. 2026, Jules : « redesign la page Pré-analyse quand on n'a pas importé de
  // fichier ») : le titre centré, les titres des cartes au-dessus, des cartes pleines sans bord, le bouton en pervenche.
  if (enCours) return (
    <div className="k-carte-fond rounded-[16px] p-6 animate-in fade-in duration-300">
      <AttenteAnalyse />
      {onArreter && (
        <div className="flex justify-center">
          <button type="button" onClick={onArreter} className="text-[12.5px] text-ardoise hover:text-encre transition-colors" style={{ background: "transparent" }}>Arrêter l'analyse</button>
        </div>
      )}
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-8 pt-6">
      <div className="flex flex-col items-center gap-2 text-center">
        <h2 className="m-0 text-[24px] font-normal leading-[1.2] tracking-[-0.01em] text-encre">Déposez la fiche du bien</h2>
        <p className="m-0 max-w-[560px] text-[14px] leading-[1.55] text-ardoise">La pré-analyse la lit, en tire l'adresse, la surface, le loyer et le prix, puis donne un premier verdict et le simulateur.</p>
      </div>
      <div className="grid gap-x-4 gap-y-6 md:grid-cols-2">
        <section className="flex flex-col gap-2.5">
          <h3 className="m-0 px-1 text-[17px] font-medium text-encre">Un fichier</h3>
          <button
            type="button"
            data-pilote="deposer-fiche"
            onClick={() => inputFichier.current?.click()}
            onDragOver={(e) => { e.preventDefault(); if (!inerte) setSurvol(true); }}
            onDragLeave={() => setSurvol(false)}
            onDrop={(e) => { e.preventDefault(); setSurvol(false); choisir(e.dataTransfer.files?.[0]); }}
            disabled={inerte}
            className={`k-verre flex min-h-[240px] flex-col items-center justify-center gap-3 rounded-[16px] px-6 text-center transition-[box-shadow,opacity] duration-300 disabled:opacity-50 ${survol ? "ring-2 ring-pervenche/60" : "hover:opacity-95"}`}
          >
            <span className={`grid h-12 w-12 place-items-center rounded-full transition-colors duration-300 ${survol ? "bg-pervenche text-sur-pervenche" : "bg-barre text-ardoise"}`}><Upload className="h-5 w-5" /></span>
            <span className="text-[15px] text-encre">{survol ? "Lâchez la fiche ici" : "Déposez la fiche commerciale"}</span>
            <span className="text-[13px] text-brume">ou cliquez pour la choisir · PDF, image, Word, .eml</span>
          </button>
          <input
            ref={inputFichier}
            type="file"
            data-pilote="fichier-fiche"
            accept=".pdf,.doc,.docx,.rtf,.jpg,.jpeg,.png,.webp,.eml,.txt,.md,.csv"
            onChange={(e) => { choisir(e.target.files?.[0]); e.target.value = ""; }}
            className="hidden"
          />
        </section>
        <section className="flex flex-col gap-2.5">
          <h3 className="m-0 px-1 text-[17px] font-medium text-encre">Ou un texte</h3>
          <div className="k-verre flex min-h-[240px] flex-col rounded-[16px] p-4">
            <Textarea
              data-pilote="texte-fiche"
              value={texte}
              onChange={(e) => setTexte(e.target.value)}
              disabled={inerte}
              placeholder="Collez ici le texte du mail ou de l'annonce."
              className="min-h-[140px] flex-1 resize-none border-0 bg-transparent p-1 text-[14.5px] leading-[1.6] text-encre placeholder:text-brume focus-visible:ring-0"
            />
            <div className="flex justify-end pt-3">
              <button type="button" data-pilote="analyser-texte" onClick={() => onTexte(texte.trim())} disabled={!texte.trim() || inerte}
                className="inline-flex h-10 items-center gap-2 rounded-full bg-pervenche px-5 text-[14px] font-medium text-sur-pervenche transition-opacity hover:opacity-90 disabled:opacity-50">
                Analyser
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Bloc de décision Oui / Non — partagé par les étapes 2 et 4
// ---------------------------------------------------------------------------


// ---------------------------------------------------------------------------
// Étape 3 — Documents : attente, relance, dépôt, extraction, Drive, synthèse
// ---------------------------------------------------------------------------

function EtapeDocuments({ dossier, onRefresh, apercu }) {
  const [dialogIntention, setDialogIntention] = useState(null);
  const statut = dossier?.statut || "analyse";
  const aRelancer =
    statut === "documents_demandes" &&
    dossier.relance_prevue_le &&
    new Date(dossier.relance_prevue_le) <= new Date();
  // En aperçu, le bandeau d'attente est montré même si le deal fictif est déjà
  // extrait : il fait partie des écrans de l'étape.
  const montrerAttente = apercu || statut === "documents_demandes";

  const changerStatut = useMutation({
    mutationFn: ({ statut: nouveau, note }) =>
      base44.request("POST", `/api/preanalyse/dossiers/${dossier.deal_id}/statut`, {
        body: { statut: nouveau, note },
      }),
    onSuccess: () => onRefresh?.(),
    onError: (e) => toast.error(e?.message || "Changement de statut impossible"),
  });

  return (
    <>
      <TitreEtape
        n={2}
        titre="Documents"
        description="Baux, PV d'AG, diagnostics : dépôt, classement dans le Drive d'équipe, extraction case par case avec page source, puis synthèse des points à vérifier."
      />
      {montrerAttente && (
        <div
          className={`rounded-md border px-5 py-4 flex flex-wrap items-center gap-3 ${
            aRelancer ? "border-red-500/25 bg-red-500/[0.06]" : "border-sky-500/25 bg-sky-500/[0.06]"
          }`}
        >
          <Clock className={`w-4 h-4 flex-shrink-0 ${aRelancer ? "text-red-300" : "text-sky-300"}`} />
          <p className={`text-sm flex-1 min-w-40 ${aRelancer ? "text-red-200/90" : "text-sky-200/90"}`}>
            {aRelancer
              ? "Les documents se font attendre : relancez l'agent."
              : dossier.relance_prevue_le
                ? `En attente des documents de l'agent — relance proposée le ${new Date(dossier.relance_prevue_le).toLocaleDateString("fr-FR")}.`
                : "En attente des documents de l'agent — une relance est proposée après quelques jours."}
          </p>
          <Button
            size="sm"
            onClick={() => !apercu && setDialogIntention("relance")}
            disabled={apercu}
            className={
              aRelancer
                ? "bg-red-500/20 hover:bg-red-500/30 text-red-200 border-0"
                : "bg-encre/5 hover:bg-encre/10 text-craie border-0"
            }
          >
            <Send className="w-3.5 h-3.5 mr-1.5" /> Relancer l'agent
          </Button>
          <Button
            size="sm"
            onClick={() => changerStatut.mutate({ statut: "documents_recus", note: "Documents reçus" })}
            disabled={apercu || changerStatut.isPending}
            className="bg-encre/[0.06] hover:bg-encre/[0.1] text-craie border-0"
          >
            <FolderCheck className="w-3.5 h-3.5 mr-1.5" /> Documents reçus
          </Button>
        </div>
      )}

      {/* Analyse de tous les documents : dépôt, extraction, Drive, synthèse. */}
      <SectionDocumentsDeal dossier={dossier} onRefresh={onRefresh} apercu={apercu} />

      {dialogIntention && (
        <DialogMailIntention
          dossier={dossier}
          intention={dialogIntention}
          onClose={() => setDialogIntention(null)}
          onDone={() => {
            setDialogIntention(null);
            onRefresh?.();
          }}
        />
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Étape 6 — Présentation bancaire : PPTX généré depuis le dossier, converti
// en Google Slides (modifiable) quand un compte Drive est connecté.
// ---------------------------------------------------------------------------

function EtapePresentation({ dossier, onRefresh, apercu }) {
  const pres = dossier?.lots?.[0]?.presentation;

  const { data: statutMail } = useQuery({
    queryKey: ["mail-status"],
    queryFn: () => base44.functions.invoke("getMailStatus", {}),
    enabled: !apercu,
  });
  const compteDrive = (statutMail?.accounts || []).find((c) => c.peut_drive)?.id || null;

  const generer = useMutation({
    mutationFn: () =>
      base44.request("POST", `/api/preanalyse/dossiers/${dossier.deal_id}/lots/0/presentation`, {
        body: { compte: compteDrive },
      }),
    onSuccess: (r) => {
      if (r.slides_url) {
        toast.success("Présentation générée — ouverture dans Google Slides");
        window.open(r.slides_url, "_blank", "noopener");
      } else if (r.erreur_slides) {
        toast.error(`PPTX généré, mais conversion Slides impossible : ${r.erreur_slides}`);
      } else {
        toast.success("Présentation générée (PPTX)");
      }
      onRefresh?.();
    },
    onError: (e) => toast.error(e?.message || "Génération impossible"),
  });

  return (
    <>
      <p className="m-0 mb-2.5 pt-4 text-[14px] text-encre">Dossier bancaire</p>
      {/* Tout tient sur une ligne (9 nov. 2026, Jules). */}
      <div className="space-y-3 k-verre px-3.5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="m-0 text-[14.5px] text-encre">Présentation bancaire</p>
            <p className="m-0 text-[13px] text-ardoise">
              {pres?.genere_le
                ? `Dernière génération le ${new Date(pres.genere_le).toLocaleDateString("fr-FR")} à ${new Date(pres.genere_le).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}.`
                : "Construite depuis le dossier, modifiable ensuite dans Google Slides."}
            </p>
          </div>
          <Button
            onClick={() => generer.mutate()}
            disabled={generer.isPending || apercu}
            className="h-8 rounded-full bg-menthe px-3.5 text-[13.5px] font-normal text-sur-menthe hover:bg-menthe-survol max-md:h-10"
            title={apercu ? "Indisponible en mode aperçu" : undefined}
          >
            {generer.isPending ? (
              <><PenseeIA etat="composing" taille={20} clair className="mr-2" /> Génération…</>
            ) : (
              pres ? "Regénérer" : "Générer la présentation"
            )}
          </Button>
        </div>

        {pres && (
          <div className="flex flex-wrap items-center gap-4 pt-1">
            {pres.slides_url && (
              <a href={pres.slides_url} target="_blank" rel="noopener noreferrer">
                <Button className="h-9 text-xs bg-encre/[0.06] border border-bord-doux hover:bg-encre/[0.1] text-encre">
                  <ExternalLink className="w-3.5 h-3.5 mr-2" />
                  Ouvrir dans Google Slides
                </Button>
              </a>
            )}
            {pres.pptx_url && (
              <a
                href={pres.pptx_url}
                download
                className="inline-flex items-center gap-2 text-xs text-ardoise hover:text-encre transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Télécharger le PPTX
              </a>
            )}
          </div>
        )}

        {!apercu && !compteDrive && (
          <p className="text-ardoise text-xs">
            Aucun compte Google Drive connecté : la présentation restera un PPTX à télécharger. Connectez un
            compte depuis le dashboard (accès Drive) pour obtenir directement un lien Google Slides modifiable.
          </p>
        )}
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Teaser client (~20 s) — rendu par Remotion côté serveur.
// La vidéo n'expose que les faits (bien, chiffres, bail, ville), jamais le
// verdict ni les réserves : elle est faite pour être envoyée au client.
// ---------------------------------------------------------------------------

function BlocVideoPresentation({ dossier, apercu }) {
  const dealId = dossier?.deal_id;

  const { data: statut, refetch } = useQuery({
    queryKey: ["video-deal", dealId],
    queryFn: () => base44.request("GET", `/api/preanalyse/dossiers/${dealId}/lots/0/video`),
    enabled: !apercu && !!dealId,
    refetchInterval: (query) => (query.state.data?.etat === "en_cours" ? 3000 : false),
  });

  const lancer = useMutation({
    mutationFn: () => base44.request("POST", `/api/preanalyse/dossiers/${dealId}/lots/0/video`),
    onSuccess: () => {
      toast.success("Rendu lancé — environ une à deux minutes");
      refetch();
    },
    onError: (e) => toast.error(e?.message || "Lancement impossible"),
  });

  const etat = apercu ? "aucune" : statut?.etat || "aucune";
  const enCours = etat === "en_cours" || lancer.isPending;
  const progression = Math.round((statut?.progression || 0) * 100);

  return (
    <div className="bg-surface border border-trait rounded-md px-5 py-4 space-y-3">
      <div className="flex items-center justify-between gap-4 max-md:flex-wrap">
        <div className="flex items-center gap-3">
          <Film className="w-4 h-4 text-ardoise" />
          <div>
            <p className="text-encre text-sm">Teaser client</p>
            <p className="text-ardoise text-xs">
              Vingt secondes : la devanture du bien, les quatre chiffres qui décident, l'appel — à envoyer au client.
            </p>
          </div>
        </div>
        <Button
          onClick={() => lancer.mutate()}
          disabled={enCours || apercu}
          variant="outline"
          className="h-9 text-xs border-bord bg-transparent text-ardoise hover:border-bord-vif hover:text-encre shrink-0"
          title={apercu ? "Indisponible en mode aperçu" : undefined}
        >
          {enCours ? (
            <><PenseeIA etat="shaping" taille={20} className="mr-2" />Rendu {progression}%</>
          ) : (
            <><Film className="w-3.5 h-3.5 mr-2" />{etat === "pret" ? "Regénérer" : "Générer la vidéo"}</>
          )}
        </Button>
      </div>

      {enCours && (
        <div className="h-1 rounded bg-relief overflow-hidden">
          <div
            className="h-full bg-menthe transition-all duration-500 rounded-full"
            style={{ width: `${Math.max(progression, 3)}%` }}
          />
        </div>
      )}

      {etat === "erreur" && (
        <p className="text-alerte text-xs">Le rendu a échoué : {statut?.erreur || "erreur inconnue"}</p>
      )}

      {(statut?.avertissements || []).map((a) => (
        <p key={a} className="m-0 text-[12.5px] leading-[1.6] text-ambre border-l-2 border-ambre/50 pl-3">{a}</p>
      ))}

      {etat === "pret" && statut?.url && (
        <div className="space-y-3">
          <video
            key={statut.url}
            controls
            preload="metadata"
            src={statut.url}
            className="w-full rounded-md border border-trait"
          />
          <a
            href={statut.url}
            download={`presentation-${dealId}.mp4`}
            className="inline-flex items-center gap-2 text-xs text-ardoise hover:text-encre transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Télécharger le MP4
          </a>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Étape 4 — Plateforme : entrée du deal dans la plateforme (projet pré-rempli), puis la vidéo
// ---------------------------------------------------------------------------

// « Créer le projet / Voir le projet » (BoutonProjet) retiré le 26 nov. 2026 : le Projet est une étape du dossier (EtapeProjet).

function EtapePlateforme({ dossier, onRefresh, apercu }) {
  const navigate = useNavigate();
  const statut = dossier?.statut || "analyse";

  // Documents importés mais pas encore extraits : le serveur les analyse
  // avant de créer le projet — l'entrée en plateforme ne dépend plus de l'étape 3.
  const documents = dossier?.documents_espace || [];
  const analyses = dossier?.extractions || [];
  const aAnalyser = documents.length > 0 && analyses.length === 0;

  // Le même agent que le bouton du dossier (13 nov. 2026).
  const agent = useLancerAgentProjet(dossier, { onFini: onRefresh });
  const creerProjet = { mutate: agent.lancer, isPending: agent.enCours };

  const titre = (
    <TitreEtape n={3} titre="Plateforme" />
  );

  // Le projet existe : le deal est dans la plateforme, quel que soit le statut
  // écrit sur le dossier. Se fier au seul statut faisait reproposer la création
  // d'un projet déjà créé, qui échouait ensuite.
  if (dossier.projet_id) {
    return (
      <>
      {titre}
      <ApercuProjetPlateforme projetId={dossier.projet_id} />
      {/* Le « Teaser client » (vidéo de vingt secondes) est retiré de l'étape Plateforme (21 oct. 2026, Jules) ; BlocVideoPresentation reste dans ce fichier. */}
      </>
    );
  }

  return (
    <>
    {titre}
    <div className="bg-surface border border-trait rounded-md p-6 text-center">
      <span className="w-10 h-10 rounded-md bg-encre/[0.05] text-ardoise flex items-center justify-center mx-auto mb-3">
        <Briefcase className="w-5 h-5" />
      </span>
      <p className="text-encre text-sm font-medium mb-1">Entrer le deal dans la plateforme</p>
      <Button
        onClick={() => creerProjet.mutate()}
        disabled={apercu || creerProjet.isPending}
        className="bg-menthe hover:bg-menthe-survol text-sur-menthe rounded-full"
      >
        {creerProjet.isPending ? (
          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
        ) : (
          <Briefcase className="w-4 h-4 mr-2" />
        )}
        {aAnalyser ? "Analyser les documents et créer le projet" : "Créer le projet pré-rempli"}
      </Button>
      {aAnalyser ? (
        <p className="text-brume text-[11px] mt-3">
          {documents.length} document{documents.length > 1 ? "s" : ""} pas encore extrait
          {documents.length > 1 ? "s" : ""} : ils le seront à la création, ce qui peut prendre une minute.
        </p>
      ) : analyses.length > 0 ? null : (
        <p className="text-brume text-[11px] mt-3">
          Aucun document au dossier : le projet part des seules données de la pré-analyse.
        </p>
      )}
    </div>
    </>
  );
}

// Le dossier a ses pièces mais pas de teaser : la fiche se compose depuis les
// documents, puis passe dans la pré-analyse habituelle.
function PreanalyseDepuisDocuments({ dossier, onRefresh, apercu }) {
  const dealId = dossier.deal_id;
  const nb = dossier.documents_espace.length;
  const { data: etat } = useQuery({
    queryKey: ["preanalyse-documents", dealId],
    queryFn: () => base44.request("GET", `/api/preanalyse/dossiers/${dealId}/preanalyse-documents`),
    refetchInterval: (q) => (q.state.data?.etat === "en_cours" ? 3000 : false),
  });
  const lancer = useMutation({
    mutationFn: () => base44.request("POST", `/api/preanalyse/dossiers/${dealId}/preanalyse-documents`, { body: {} }),
    onSuccess: () => { demanderNotifications(); toast.success("Pré-analyse lancée depuis les pièces du dossier", { description: "Vous serez prévenu quand elle sera terminée." }); },
    onError: (e) => toast.error(e?.message || "Lancement impossible"),
  });
  const queryClient = useQueryClient();
  useEffect(() => {
    if (etat?.etat === "pret") {
      onRefresh?.();
      queryClient.invalidateQueries({ queryKey: ["carte", dealId] });
      prevenir("Pré-analyse terminée", dossier.titre || dossier.nom || "Le dossier est prêt", `/Dossiers?deal_id=${dealId}`);
    }
  }, [etat?.etat]);
  const enCours = etat?.etat === "en_cours" || lancer.isPending;

  return (
    <div className="k-verre px-6 py-8">
      <p className="m-0 text-[11px] tracking-[.18em] uppercase text-ardoise">Pas de teaser, mais {nb} pièce{nb > 1 ? "s" : ""} dans le dossier</p>
      <p className="m-0 mt-2 text-[15px] leading-[1.65] text-craie max-w-[720px]">
        La fiche se compose depuis les documents — adresse, surface, locataire, bail, loyer, charges — puis passe dans la pré-analyse habituelle : mêmes critères, même verdict. Le prix de vente, absent des pièces, restera à renseigner.
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-4">
        {enCours ? (
          <span className="k-entree inline-flex items-center gap-2 text-[12.5px] text-ardoise" role="status">
            <PenseeIA etat="searching" taille={20} />
            <span className="k-scintille">{etat?.phase === "analyse" ? "Fiche composée, pré-analyse en cours…" : etat?.total ? `Lecture des pièces ${etat.fait}/${etat.total} — ${etat.document || ""}` : "Lecture des pièces…"}</span>
          </span>
        ) : (
          <button onClick={() => lancer.mutate()} disabled={apercu} className="inline-flex items-center gap-2 px-5 py-2.5 rounded-[10px] bg-menthe rounded-full text-sur-menthe text-[12.5px] font-semibold hover:bg-menthe-survol disabled:opacity-40">
            Pré-analyser à partir des {nb} pièce{nb > 1 ? "s" : ""}
          </button>
        )}
        {etat?.etat === "erreur" && <span className="text-[12.5px] text-alerte">{etat.erreur}</span>}
        <span className="text-[12.5px] text-brume">Ou collez le teaser de l'agent dans le chat : il sera analysé dans ce dossier.</span>
      </div>
    </div>
  );
}
