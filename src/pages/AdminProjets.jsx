import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import LienPublic from "@/components/projet/LienPublic";
import { Onglets } from "@/components/ui/kit";
import { Depliant, PanneauSources } from "@/components/haka/ReglagesDemande";
import { createPageUrl } from "@/utils";
import { presenter } from "@/lib/presentation";
import { useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { base44 } from "@/api/base44Client";
import { useQuery, useMutation, useQueryClient, useInfiniteQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Map as MapIcon, Search, Building2, Plus, Upload, X, CheckCircle2, MoreHorizontal, Sparkles, Loader2, FileText, Brain, GripVertical, FolderSearch, Eye, Pencil, Archive, Undo2, ArrowLeft, ArrowRight, Undo2 as Annuler, Redo2, History, UserPlus, Save, ChevronDown, Presentation } from "lucide-react";
import { toast } from "@/components/ui/avis";
import AdminProjectCard from "../components/admin/AdminProjectCard";
import ClientsCorrespondants from "../components/admin/ClientsCorrespondants";
import { DialogueAssignerClient } from "../components/admin/AssignationProjets";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { motion, AnimatePresence } from "framer-motion";
import CasesPanneau from "../components/admin/CasesPanneau";
import AnalyseBailPanneau from "../components/admin/AnalyseBailPanneau";
import DatesBailPanneau from "../components/admin/DatesBailPanneau";
import GaleriePhotos from "../components/admin/GaleriePhotos";
import { parametresDuProjet, champsDuSimulateur } from "../components/admin/ProjectSimulatorPreview";
import { VERRE } from "@/lib/verre";
import BoutonMonday from "@/components/BoutonMonday";
import { COULEURS_DOC_PROJET } from "../components/projet/EditionEnPlace";
import { GroupePanneau, ModesEditeur, PanneauEditeur, ReglagesDesign } from "@/components/editeur/Editeur";
import { adressePorte, differe } from "@/lib/differe";
import { useAncienne } from "@/lib/liste-ancienne";
import { usePageUtilisable } from "@/lib/page-utilisable";
import { auCalme } from "@/lib/precharger";
import FicheSource from "@/components/presentations/FicheSource";
import { useFermerAuClicAilleurs } from "@/components/preanalyse/GrilleCriteres";

import { FField, FInput, FTextarea } from "../components/admin/FormField";

import { travauxDuProjet, travauxParDefautListe } from "@/components/simulator/CalculFinancier";
import TitreDossiersProjets, { LIGNE_DOSSIERS } from "@/components/preanalyse/TitreDossiersProjets";
import ChoixVue from "@/components/socle/ChoixVue";
import ProjetsApercu from "@/components/projet/ProjetsApercu";
import MenuProfil from "@/components/MenuProfil";
import { BoutonMicro, BoutonNotes } from "@/components/socle/BoutonsEnTete";
import { BoutonProjetsAssignes } from "@/components/admin/ProjetsAssignes";
import { useUser } from "@/components/providers/UserProvider";
import { MenuEtapesDroite } from "@/components/preanalyse/EtapesDossier";
import { GROUPES_ANALYSE_PAR_DEFAUT, NOUVELLE_BARRE } from "@/lib/barre-dossier";
import { entrerBarre, etatBarre, gestesBarre, publierBarre, quitterBarre } from "@/lib/barre-dossier-etat";
import { ETAPES_MENU } from "@/lib/dossiers-architecture";
import { ETAPES_PROJET, statutLabels } from "@/components/projet/CarteProjet";
import Chargement from "@/components/ui/Chargement";

// L'éditeur arrive après la liste (29 déc. 2026, src/lib/differe.jsx), ou avec elle si l'adresse ouvre un projet.
const PROJET_DEMANDE = { urgent: adressePorte("id", "action") };
const ProjetContent = differe(() => import("../components/projet/ProjetContent"), PROJET_DEMANDE);
const ChatDashboard = differe(() => import("@/components/dashboard/ChatDashboard"), PROJET_DEMANDE);
const SimulateurDossier = differe(() => import("@/components/preanalyse/SimulateurDossier"));
const ProjectFormSimulateurTab = differe(() => import("../components/admin/ProjectFormSimulateurTab"));
const ProjectFormMarcheTab = differe(() => import("../components/admin/ProjectFormMarcheTab"));
const ProjectFormDocumentsTab = differe(() => import("../components/admin/ProjectFormDocumentsTab"));
const ProjectFormImagesTab = differe(() => import("../components/admin/ProjectFormImagesTab"));
const ProjectFormLocataireTab = differe(() => import("../components/admin/ProjectFormLocataireTab"));
const ProjectFormInfoTab = differe(() => import("../components/admin/ProjectFormInfoTab"));
const ProjectFormGeneralTab = differe(() => import("../components/admin/ProjectFormGeneralTab"));
const ProjectFormCoproTab = differe(() => import("../components/admin/ProjectFormCoproTab"));
const ShadowEditorDialog = differe(() => import("../components/admin/ShadowEditorDialog"));
const EDITEURS = [ShadowEditorDialog, ProjetContent, ChatDashboard, SimulateurDossier, ProjectFormSimulateurTab, ProjectFormMarcheTab, ProjectFormDocumentsTab, ProjectFormImagesTab, ProjectFormLocataireTab, ProjectFormInfoTab, ProjectFormGeneralTab, ProjectFormCoproTab];
// Au téléphone (moins de 768 px), l'éditeur s'ouvre en plein écran.
const REQUETE_TELEPHONE = "(max-width: 767px)";
// Les réglages de la page, qui ne viennent pas du dossier : les toucher ne fige aucune case.
const PAS_A_LA_MAIN = new Set(["champs_masques", "champs_personnalises", "champs_a_la_main", "cases_forcees", "valeurs_forcees"]);
function useTelephone() {
  const [oui, setOui] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(REQUETE_TELEPHONE).matches);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const m = window.matchMedia(REQUETE_TELEPHONE);
    const suivre = () => setOui(m.matches);
    m.addEventListener?.("change", suivre);
    return () => m.removeEventListener?.("change", suivre);
  }, []);
  return oui;
}

/** Le nom des onglets de la page, tels qu'AK doit les entendre. */
const ONGLETS_ECRAN = { marche: "Marché", bien: "Bien", locataire: "Locataire", bail: "Analyse du bail", copropriete: "Copropriété", documents_projet: "Documents", simulateur: "Simulateur", images: "Photos" };

/** Un écran assez large pour le chat et le projet côte à côte (comme Présentations). */
function useEcranLarge() {
  const requete = "(min-width: 1024px)";
  const [large, setLarge] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(requete).matches);
  useEffect(() => {
    const m = window.matchMedia(requete);
    const changer = () => setLarge(m.matches);
    m.addEventListener("change", changer);
    return () => m.removeEventListener("change", changer);
  }, []);
  return large;
}

export default function AdminProjets() {
  const navigate = useNavigate();
  const [isDialogOpen, setIsDialogOpen] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('action') === 'create';
  });
  const [editingProject, setEditingProject] = useState(null);
  const [activeTab, setActiveTab] = useState("marche");
  // Aperçu « page projet » — rafraîchi sur Entrée, Enregistrer ou fermeture du panneau.
  const [apercuProjet, setApercuProjet] = useState(null);
  // Onglet courant de la page projet, à gauche.
  // Assigner un client sans ouvrir le panneau : le bouton vit dans la barre.
  const [assignerOuvert, setAssignerOuvert] = useState(false);
  // L'éditeur se fait sur la page elle-même ; le panneau des champs ne s'ouvre qu'à la demande.
  const [champsOuverts, setChampsOuverts] = useState(false);
  // L'éditeur avec AK (14 oct. 2026, Jules) : le chat à gauche, le projet à droite, comme les présentations.
  // Trois modes : Édition (retouches au clic), Lecture (la page du client), Sources (d'où vient chaque chiffre).
  const [vueProjet, setVueProjet] = useState("edition");
  // L'élément cliqué en Éditeur (28 oct. 2026) : le panneau de droite s'ouvre sur lui, avec Design.
  const [elementChoisi, setElementChoisi] = useState(null);
  // Le volet de mise en forme ne s'ouvre plus à chaque saisie (30 oct. 2026, Jules) : un petit bouton « Aa » le demande.
  const [formeOuverte, setFormeOuverte] = useState(false);
  useEffect(() => { if (!elementChoisi) setFormeOuverte(false); }, [elementChoisi]);
  const [travailAK, setTravailAK] = useState({ enCours: false, etapes: [] });
  const [sourcesProjet, setSourcesProjet] = useState(null);
  const [survolSource, setSurvolSource] = useState(null);
  const zoneApercu = useRef(null);
  const dernierEnvoye = useRef(null);
  // Un geste qui vaut validation (masquer, afficher, Entrée) part tout de suite, sans la seconde d'attente (26 nov. 2026,
  // Jules : « je masque plein de trucs, ça n'enregistre pas ») : quitter la page juste après ne le perd plus.
  const envoiImmediat = useRef(false);
  const avantAK = useRef(null);
  const formDataVif = useRef(null);
  const [largeurChat, setLargeurChat] = useState(() => { try { return Number(localStorage.getItem("klocka.projets.largeur-chat")) || 420; } catch { return 420; } });
  const [tireChat, setTireChat] = useState(false);
  const ecranLarge = useEcranLarge();
  const telephone = useTelephone();
  // Éditeur ouvert au téléphone : la page derrière ne défile plus.
  useEffect(() => {
    if (!telephone || !isDialogOpen) return undefined;
    const avant = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = avant; };
  }, [telephone, isDialogOpen]);
  const [photosOuvertes, setPhotosOuvertes] = useState(false);
  // Les photos se réorganisent dans la fenêtre, puis s'enregistrent d'un clic (14 oct. 2026, Jules).
  const [photosBrouillon, setPhotosBrouillon] = useState([]);
  // Le menu à neuf points (assigner, les champs, les versions) et l'historique des versions.
  const [menuProjet, setMenuProjet] = useState(false);
  const zoneMenuProjet = useFermerAuClicAilleurs(menuProjet, () => setMenuProjet(false));
  const [versionsOuvertes, setVersionsOuvertes] = useState(false);
  const [versions, setVersions] = useState(null);
  const [enregistrement, setEnregistrement] = useState(false);
  // Le panneau des champs du simulateur, au-dessus du simulateur de l'éditeur : fermé à l'arrivée, tout se modifie une
  // fois ouvert (13 nov. 2026, Jules : « on arrive et c'est fermé, dès qu'on ouvre on peut modifier tout »).
  const [parametresOuverts, setParametresOuverts] = useState(false);
  const [ongletPage, setOngletPage] = useState("marche");
  // Historique des modifications faites sur la page, pour le retour en arrière.
  const [historique, setHistorique] = useState([]);
  // Ce qu'on a annulé et qu'on peut refaire. Toute modification neuve la vide :
  // on ne refait pas un futur qui n'existe plus.
  const [refaits, setRefaits] = useState([]);
  // Assistant de création de champs personnalisés (prompt libre).
  const [assistantPrompt, setAssistantPrompt] = useState("");
  const [assistantEnCours, setAssistantEnCours] = useState(false);
  // Suivi de l'enregistrement, affiché dans la barre d'actions.
  const [enregistreLe, setEnregistreLe] = useState(null);
  const [modifieDepuis, setModifieDepuis] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  // Le sélecteur de la maquette Projets (4 déc. 2026) : Tous, Avec clients, Sans client, Archivés ; et le tri.
  const [vueProjets, setVueProjets] = useState("tous");
  const [triProjets, setTriProjets] = useState("recents");
  // L'affichage, comme dans Dossiers (7 déc. 2026, Jules) : les cartes et l'aperçu, les cartes en grille, ou la liste.
  const [affichage, setAffichage] = useState(() => { try { const v = localStorage.getItem("klocka-projets-vue"); return ["apercu", "cartes", "liste"].includes(v) ? v : "apercu"; } catch { return "apercu"; } });
  const choisirAffichage = (v) => { setAffichage(v); try { localStorage.setItem("klocka-projets-vue", v); } catch { /* stockage refusé */ } };
  // Les filtres par étape (8 nov. 2026, Jules).
  const [etapeVue, setEtapeVue] = useState("tous");
  const [voirCarte, setVoirCarte] = useState(false);
  const [csvData, setCsvData] = useState("");
  const [showCsvImport, setShowCsvImport] = useState(false);
  const [shadowDialogOpen, setShadowDialogOpen] = useState(false);
  const [shadowProject, setShadowProject] = useState(null);
  const [showAdminPicker, setShowAdminPicker] = useState(false);

  const [travauxList, setTravauxList] = useState(travauxParDefautListe);
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [aiPromptData, setAiPromptData] = useState({ ville: "", adresse: "", commerce: "" });
  const [aiFullText, setAiFullText] = useState("");
  const [aiDocuments, setAiDocuments] = useState([]);
  const [isUploadingAiDocs, setIsUploadingAiDocs] = useState(false);
  const [isSearchingDrive, setIsSearchingDrive] = useState(false);
  const [driveSearchAddress, setDriveSearchAddress] = useState("");
  const [clientSearchInDialog, setClientSearchInDialog] = useState("");

  const [formData, setFormData] = useState({
    titre: "",
    client_email: "",
    client_emails: [],
    prix_acquisition: 0,
    rendement_locatif: 0,
    adresse_complete: "",
    statut: "prospect",
    suivi_message_envoye: false,
    suivi_retour_client: null,
    latitude: null,
    longitude: null,
    documents: [],
    ville_secteur_champ1: "",
    ville_secteur_champ2: "",
    ville_secteur_champ3: "",
    // Les cinq chiffres de la bande du haut, et les paragraphes sous eux.
    ville_habitants: null,
    ville_habitants_agglo: null,
    ville_evolution_pop: null,
    ville_revenu_median: null,
    ville_chomage: null,
    ville_prix_m2: null,
    ville_points: [],
    secteur_points: [],
    description_ville: "",
    description_secteur: "",
    bien_champ1: "",
    bien_champ2: "",
    bien_champ3: "",
    description_bien: "",
    nom_locataire: "",
    activite_locataire: "",
    locataire_depuis: "",
    loyer_annuel_ht: 0,
    echeance_bail: "",
    bail_date_debut: "",
    bail_date_echeance: "",
    statut_bail: "en_cours",
    vente_fonds_commerce: false,
    montant_vente_fonds_commerce: 0,
    date_vente_fonds_commerce: "",
    loyer_m2_an: 0,
    analyse_bail: "",
    quote_part_lot: 0,
    charges_copropriete: 0,
    activites_autorisees: "",
    activites_interdites: "",
    type_construction: "",
    taxe_fonciere_an: 0,
    photos: [],
    surface_m2: 0,
    synthese_assemblee_generale: "",
    resolutions_votees: "",
    resolutions_refusees: "",
    assemblees_generales: [],
    notes_libres: [],
    notes_secteur: [],
    notes_bien: [],
    notes_locataire: [],
    notes_marche: [],
    notes_diagnostique: [],
    bail_admin_fields: [],
    swot_liens: [],
    swot_data: null,
    
    dpe_note: "",
    dpe_consommation: 0,
    ges_note: "",
    ges_emission: 0,
    
    marche_quartier_nom: "",
    marche_prix_m2_median: 0,
    marche_prix_m2_bas: 0,
    marche_prix_m2_haut: 0,
    marche_evolution_1an: 0,
    marche_evolution_5ans: 0,
    marche_offre_bas: 0,
    marche_offre_moyenne: 0,
    marche_offre_haut: 0,
    marche_baux_bas: 0,
    marche_baux_moyenne: 0,
    marche_baux_haut: 0,
    marche_secteurs: [],

    sim_commission_agent_inclus_fai: true,
    sim_surface: 0,
    sim_loyer_initial_ht: 0,
    sim_loyer_soumis_tva: false,
    sim_charges_copropriete: 0,
    sim_charges_refacturable: true,
    sim_taxe_fonciere: 0,
    sim_taxe_refacturable: true,
    sim_taux_tva: 20,
    sim_etage: 0,
    sim_type_detention: "",

    sim_prix_bien_fai: 0,
    sim_prix_bien_negocie: 0,
    sim_prix_hors_droits: 0,
    sim_commission_agent_active: false,
    sim_commission_agent: 5,
    sim_commission_agent_type: "pourcentage",
    sim_droits_enregistrement: 8,
    sim_fees_klocka: 8,
    sim_fees_klocka_type: "pourcentage",
    sim_incentive_klocka: 20,
    sim_total_frais_klocka: 0,
    sim_frais_dossier_bancaire: 1000,
    sim_cout_creation_societe: 1000,
    sim_frais_courtage: 0,
    sim_frais_divers_acquisition: 2000,
    sim_prix_revient: 0,

    sim_montant_credit: 0,
    sim_duree_credit: 20,
    sim_taux_interet: 3.9,
    sim_taux_assurance: 0.25,
    sim_apport: 0,
    sim_total_financement: 0,

    sim_type_revente: "",
    sim_surface_revente: 0,
    sim_annee_revente: 20,
    sim_loyer_ht_revente: 0,
    sim_valeur_net_comptable: 0,
    sim_prix_vente_fai: 0,
    sim_commission_agent_revente: 0,
    sim_prix_vente_net: 0,

    sim_rendement_locatif_global_net: 0,
    sim_rendement_capital: 0,
    sim_rendement_global: 0,
    sim_cashflow_cumule: 0,
    sim_marge_brute_revente: 0,
    sim_creation_richesse_brute: 0,
    sim_creation_richesse_nette: 0,
    sim_multiple_fonds_propres: 0,
    sim_rendement_brut_fonds_propres: 0,
    sim_rendement_net_fonds_propres: 0,

    sim_indexation_loyers: 2,
    sim_fichier_excel: "",
    sim_lien_google_sheets: "",
    sim_fichier_pdf: "",
    presentation_google_slides: "",
    
    sim_annee_revalorisation: null,
    sim_loyer_revalorise: 0,
    sim_loyer_revalorise_tva: false,
    sim_vacance_locative: 0,
    sim_annee_renegociation: null,
    sim_taux_renegocie: 0,
    sim_ira_mois: 0,
    sim_comptabilite: 600,
    sim_assurance_pne: 400,
    sim_gestion_locative: 0,
    sim_charges_diverses: 0,
    sim_travaux_annee1: null,
    sim_travaux_montant1: 0,
    sim_travaux_annee2: null,
    sim_travaux_montant2: 0,
    sim_travaux_annee3: null,
    sim_travaux_montant3: 0,
    sim_travaux_annee4: null,
    sim_travaux_montant4: 0,
    sim_travaux_annee5: null,
    sim_travaux_montant5: 0,
  });
  // Ce qu'on change à la main dans les champs s'enregistre (21 oct. 2026, Jules : « quand on modifie une information,
  // ça ne s'enregistre pas ») : l'envoi automatique ne partait qu'après un événement de saisie, que les menus, les
  // interrupteurs, les cases et les dates n'émettent pas. Les formulaires reçoivent ces deux setters, qui le disent.
  formDataVif.current = formData;
  const setFormDataSaisi = useCallback((u) => { setFormData(u); setModifieDepuis(true); }, []);
  const setTravauxListSaisi = useCallback((u) => { setTravauxList(u); setModifieDepuis(true); }, []);

  const queryClient = useQueryClient();
  useEffect(() => auCalme(() => { for (const c of EDITEURS) c.precharger(); }), []);

  // Pas d'initialData : un tableau vide ferait passer le chargement (et toute
  // erreur réseau) pour « aucun projet », sans indice ni recours.
  // 20 projets à la fois, le plus récent d'abord (30 oct. 2026, Jules) : le serveur filtre et ne renvoie que ceux-là ; les
  // suivants arrivent au fil du défilement (7 déc. 2026). La recherche part un quart de seconde après la dernière touche.
  const [chercheProjets, setChercheProjets] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setChercheProjets(searchTerm.trim()), 250);
    return () => clearTimeout(t);
  }, [searchTerm]);
  // L'avatar dans la ligne d'en-tête de la liste, comme Dossiers : celui du coin de l'écran est masqué (pas dans l'éditeur).
  useEffect(() => {
    if (isDialogOpen) return undefined;
    document.documentElement.classList.add("k-avatar-page");
    return () => document.documentElement.classList.remove("k-avatar-page");
  }, [isDialogOpen]);
  const utilisateur = useUser();
  const { data: pagesDeProjets, isLoading: chargementProjets, isError: erreurProjets, refetch: rechargerProjets, fetchNextPage, hasNextPage, isFetchingNextPage, dataUpdatedAt: listeLueLe } = useInfiniteQuery({
    queryKey: ['all-projects', 'pages', chercheProjets, vueProjets, triProjets, statusFilter],
    queryFn: ({ pageParam }) => base44.request("GET", `/api/projets/page?page=${pageParam}&q=${encodeURIComponent(chercheProjets)}&vue=${vueProjets}&tri=${triProjets}&statut=${encodeURIComponent(statusFilter)}`),
    initialPageParam: 1,
    getNextPageParam: (p) => (p.page * p.par_page < p.total ? p.page + 1 : undefined),
    placeholderData: (avant) => avant,
  });
  const pageDeProjets = pagesDeProjets?.pages?.[0];
  const ancienne = useAncienne(listeLueLe);
  usePageUtilisable(!isDialogOpen && !!pageDeProjets && !new URLSearchParams(window.location.search).get('id'));
  // Un projet créé entre deux lectures décale les pages : jamais deux fois le même.
  const projects = useMemo(() => [...new Map((pagesDeProjets?.pages || []).flatMap((p) => p.projets || []).map((p) => [p.id, p])).values()], [pagesDeProjets]);

  // À qui chaque projet pourrait correspondre, d'après les investisseurs tenus
  // dans Monday. Un seul appel pour toute la page.
  const {
    data: correspondances,
    isLoading: chargementCorrespondances,
    isError: erreurCorrespondances,
  } = useQuery({
    queryKey: ["projets-clients"],
    queryFn: () => base44.request("GET", "/api/monday/projets/clients"),
    staleTime: 5 * 60 * 1000,
  });

  const { data: users = [] } = useQuery({
    queryKey: ['all-users'],
    queryFn: () => base44.entities.User.list(),
    initialData: []
  });

  const { data: shadowProjects = [] } = useQuery({
    queryKey: ['shadow-projects'],
    queryFn: () => base44.entities.ShadowProject.list(),
    initialData: []
  });

  // ?id=<projectId> ouvre directement l'éditeur sur ce projet (utilisé par le
  // bouton « Créer le projet » de la préanalyse). Attend que la liste et les
  // utilisateurs soient chargés pour que handleEdit remplisse tout.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const idDemande = params.get('id');
    if (!idDemande || editingProject || !pageDeProjets || ancienne || !users.length) return;
    // Le projet demandé n'est pas forcément sur la page affichée : on le lit seul.
    const projet = projects.find((p) => p.id === idDemande);
    if (projet) handleEdit(projet);
    else base44.entities.Project.get(idDemande).then((p) => { if (p) handleEdit(p); }).catch(() => {});
  }, [projects, users, ancienne]);  

  const getShadowForProject = (projectId) => shadowProjects.find(s => s.project_id === projectId);

  const [shadowInitialTab, setShadowInitialTab] = useState(null);
  const [shadowInitialViewMode, setShadowInitialViewMode] = useState(null);

  const handleShadow = (project) => {
    setShadowInitialTab(null);
    setShadowInitialViewMode(null);
    setShadowProject(project);
    setShadowDialogOpen(true);
  };

  const handleShadowWithNav = (project, tab, viewMode) => {
    setShadowInitialTab(tab);
    setShadowInitialViewMode(viewMode);
    setShadowProject(project);
    setShadowDialogOpen(true);
  };

  const createProjectMutation = useMutation({
    mutationFn: (data) => base44.entities.Project.create(data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['all-projects'] }); },
    onError: (error) => { console.error("Erreur création projet:", error); }
  });

  const updateProjectMutation = useMutation({
    mutationFn: ({ id, data }) => base44.entities.Project.update(id, data),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['all-projects'] }); },
    onError: (error) => { console.error("Erreur mise à jour projet:", error); }
  });

  const deleteProjectMutation = useMutation({
    mutationFn: (id) => base44.entities.Project.delete(id),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ['all-projects'] }); }
  });

  const resetForm = () => {
    setTravauxList(travauxParDefautListe());
    setAiPromptData({ ville: "", adresse: "", commerce: "" });
    setAiFullText("");
    setAiDocuments([]);
    
    const adminEmails = users.filter(u => u.role === "admin").map(u => u.email);
    
    setFormData({
      titre: "", admin_principal: "", client_email: "", client_emails: adminEmails, prix_acquisition: 0, rendement_locatif: 0,
      adresse_complete: "", statut: "prospect", suivi_message_envoye: false, suivi_retour_client: null,
      latitude: null, longitude: null, documents: [],
      ville_secteur_champ1: "", ville_secteur_champ2: "", ville_secteur_champ3: "",
      ville_habitants: null, ville_habitants_agglo: null, ville_evolution_pop: null, ville_revenu_median: null,
      ville_chomage: null, ville_prix_m2: null, ville_points: [], secteur_points: [],
      description_ville: "", description_secteur: "",
      env_data: {},
      bien_champ1: "", bien_champ2: "", bien_champ3: "", description_bien: "",
      nom_locataire: "", activite_locataire: "", locataire_depuis: "",
      loyer_annuel_ht: 0, echeance_bail: "", bail_date_debut: "", bail_date_echeance: "", loyer_m2_an: 0, analyse_bail: "",
      quote_part_lot: 0, charges_copropriete: 0, activites_autorisees: "", activites_interdites: "",
      type_construction: "", taxe_fonciere_an: 0, photos: [], surface_m2: 0,
      synthese_assemblee_generale: "", provision_charges: 0,
      sim_surface: 0, sim_loyer_initial_ht: 0, sim_loyer_soumis_tva: false,
      sim_charges_copropriete: 0, sim_charges_refacturable: true,
      sim_taxe_fonciere: 0, sim_taxe_refacturable: true, sim_taux_tva: 20,
      sim_etage: 0, sim_type_detention: "",
      sim_prix_bien_fai: 0, sim_prix_bien_negocie: 0, sim_prix_hors_droits: 0,
      sim_commission_agent: 5, sim_commission_agent_type: "pourcentage",
      sim_droits_enregistrement: 8, sim_fees_klocka: 8, sim_incentive_klocka: 20,
      sim_total_frais_klocka: 0, sim_frais_dossier_bancaire: 1000,
      sim_cout_creation_societe: 1000, sim_frais_courtage: 0, sim_frais_divers_acquisition: 2000,
      sim_prix_revient: 0, sim_montant_credit: 0, sim_duree_credit: 20,
      sim_taux_interet: 3.9, sim_taux_assurance: 0.25, sim_apport: 0, sim_total_financement: 0,
      sim_type_revente: "", sim_surface_revente: 0, sim_annee_revente: 20,
      sim_loyer_ht_revente: 0, sim_valeur_net_comptable: 0, sim_prix_vente_fai: 0,
      sim_commission_agent_revente: 0, sim_prix_vente_net: 0,
      sim_rendement_locatif_global_net: 0, sim_rendement_capital: 0,
      sim_rendement_global: 0, sim_cashflow_cumule: 0, sim_marge_brute_revente: 0,
      sim_creation_richesse_brute: 0, sim_creation_richesse_nette: 0,
      sim_multiple_fonds_propres: 0, sim_rendement_brut_fonds_propres: 0,
      sim_rendement_net_fonds_propres: 0, sim_indexation_loyers: 2,
      sim_fichier_excel: "", sim_lien_google_sheets: "", sim_fichier_pdf: "",
      presentation_google_slides: "",
    });
    setActiveTab("informations");
    setEditingProject(null);
    setCsvData("");
    setShowCsvImport(false);
  };

  // Dupliquer (30 nov. 2026, Jules : « ça ne marche pas lorsqu'on duplique ») : la copie s'enregistrait seulement au
  // bouton d'un formulaire sans identifiant, que l'éditeur ne sait plus enregistrer. Le serveur la crée tout de suite
  // (fichiers recopiés, sans journal ni vérification, server/duplication.js), puis elle s'ouvre comme tout projet.
  const handleDuplicate = async (project) => {
    try {
      const r = await base44.request("POST", `/api/projets/${project.id}/dupliquer`);
      queryClient.invalidateQueries({ queryKey: ["all-projects"] });
      toast.success(`Projet dupliqué : ${r.projet.titre}`);
      handleEdit(r.projet);
    } catch (e) {
      toast.error(e?.message || "Duplication impossible");
    }
  };

  // Une liste gardée sur l'appareil et pas encore relue (29 déc. 2026) : le geste part du projet tel qu'il est au serveur,
  // jamais d'une copie ancienne, qui écraserait ce qui a changé depuis.
  const aJour = (faire) => async (project) => {
    if (!ancienne) return faire(project);
    const p = await base44.entities.Project.get(project.id).catch(() => null);
    return p ? faire(p) : toast.error("Projet introuvable, ou connexion perdue");
  };

  const handleEdit = (project) => {
    setEditingProject(project);
    setApercuProjet(null);
    // Les travaux par défaut (années 10 et 20) pour un projet qui n'en a jamais enregistré (30 oct. 2026, Jules).
    setTravauxList(travauxDuProjet(project));
    
    const adminEmails = users.filter(u => u.role === "admin").map(u => u.email);
    const updatedClientEmails = Array.from(new Set([...(project.client_emails || []), ...adminEmails]));
    
    setFormData({
      titre: project.titre || "", admin_principal: project.admin_principal || "", client_email: project.client_email || "",
      client_emails: updatedClientEmails, prix_acquisition: project.prix_acquisition || 0,
      rendement_locatif: project.rendement_locatif || 0, adresse_complete: project.adresse_complete || "",
      statut: project.statut || "prospect",
      suivi_message_envoye: !!project.suivi_message_envoye,
      suivi_retour_client: project.suivi_retour_client || null,
      latitude: project.latitude || null,
      longitude: project.longitude || null, documents: project.documents || [],
      ville_secteur_champ1: project.ville_secteur_champ1 || "", ville_secteur_champ2: project.ville_secteur_champ2 || "",
      ville_secteur_champ3: project.ville_secteur_champ3 || "",
      ville_habitants: project.ville_habitants ?? null, ville_habitants_agglo: project.ville_habitants_agglo ?? null, ville_evolution_pop: project.ville_evolution_pop ?? null,
      ville_revenu_median: project.ville_revenu_median ?? null, ville_chomage: project.ville_chomage ?? null,
      ville_prix_m2: project.ville_prix_m2 ?? null,
      ville_points: project.ville_points || [], secteur_points: project.secteur_points || [],
      description_ville: project.description_ville || "",
      description_secteur: project.description_secteur || "", bien_champ1: project.bien_champ1 || "",
      bien_champ2: project.bien_champ2 || "", bien_champ3: project.bien_champ3 || "",
      description_bien: project.description_bien || "", nom_locataire: project.nom_locataire || "",
      activite_locataire: project.activite_locataire || "", locataire_depuis: project.locataire_depuis || "",
      loyer_annuel_ht: project.loyer_annuel_ht || 0, echeance_bail: project.echeance_bail || "",
      bail_date_debut: project.bail_date_debut || "", bail_date_echeance: project.bail_date_echeance || "",
      bail_duree_ferme_ans: project.bail_duree_ferme_ans ?? null,
      statut_bail: project.statut_bail || "en_cours", vente_fonds_commerce: project.vente_fonds_commerce || false,
      montant_vente_fonds_commerce: project.montant_vente_fonds_commerce || 0,
      date_vente_fonds_commerce: project.date_vente_fonds_commerce || "",
      loyer_m2_an: project.loyer_m2_an || 0, analyse_bail: project.analyse_bail || "",
      quote_part_lot: project.quote_part_lot || 0, charges_copropriete: project.charges_copropriete || 0,
      activites_autorisees: project.activites_autorisees || "", activites_interdites: project.activites_interdites || "",
      type_construction: project.type_construction || "", taxe_fonciere_an: project.taxe_fonciere_an || 0,
      photos: project.photos || [], surface_m2: project.surface_m2 || 0,
      synthese_assemblee_generale: project.synthese_assemblee_generale || "",
      provision_charges: project.provision_charges || 0,
      resolutions_votees: project.resolutions_votees || "", resolutions_refusees: project.resolutions_refusees || "",
      assemblees_generales: project.assemblees_generales || [], notes_libres: project.notes_libres || [],
      notes_secteur: project.notes_secteur || [], notes_bien: project.notes_bien || [],
      notes_locataire: project.notes_locataire || [], notes_marche: project.notes_marche || [],
      notes_diagnostique: project.notes_diagnostique || [], bail_admin_fields: project.bail_admin_fields || [],
      cases_forcees: project.cases_forcees || {},
      // Ce que la page porte en propre : sans eux, le premier enregistrement
      // les remettait à zéro.
      champs_personnalises: project.champs_personnalises || [],
      champs_masques: project.champs_masques || [],
      frise_perso: project.frise_perso || null,
      chrono_perso: project.chrono_perso || null,
      valeurs_forcees: project.valeurs_forcees || {},
      styles: project.styles || {},
      bail_analyse: project.bail_analyse || {},
      profil_locataire: project.profil_locataire || "",
      detenu_depuis: project.detenu_depuis || "",
      derniere_vente_annee: project.derniere_vente_annee || "",
      derniere_vente_prix: project.derniere_vente_prix || "",
      surface_detail: project.surface_detail || "",
      marche_rue_prix_m2: project.marche_rue_prix_m2 || "",
      marche_residentiel_loyer_m2_mois: project.marche_residentiel_loyer_m2_mois || "",
      marche_commercial_prix_m2: project.marche_commercial_prix_m2 || "",
      marche_loyer_autour: project.marche_loyer_autour || "",
      fichiers_projet: project.fichiers_projet || [],
      // Les parties de l'onglet Documents (24 nov. 2026) : absentes, celles par défaut (src/lib/groupes-documents.js).
      ...(Array.isArray(project.groupes_documents) ? { groupes_documents: project.groupes_documents } : {}),
      docs_checklist: project.docs_checklist || {},

      swot_liens: project.swot_liens || [], swot_data: project.swot_data || null,
      env_data: project.env_data || {},
      dpe_note: project.dpe_note || "", dpe_consommation: project.dpe_consommation || 0,
      ges_note: project.ges_note || "", ges_emission: project.ges_emission || 0,
      marche_quartier_nom: project.marche_quartier_nom || "",
      marche_prix_m2_median: project.marche_prix_m2_median || 0,
      marche_prix_m2_bas: project.marche_prix_m2_bas || 0, marche_prix_m2_haut: project.marche_prix_m2_haut || 0,
      marche_evolution_1an: project.marche_evolution_1an || 0, marche_evolution_5ans: project.marche_evolution_5ans || 0,
      marche_offre_bas: project.marche_offre_bas || 0, marche_offre_moyenne: project.marche_offre_moyenne || 0,
      marche_offre_haut: project.marche_offre_haut || 0, marche_baux_bas: project.marche_baux_bas || 0,
      marche_baux_moyenne: project.marche_baux_moyenne || 0, marche_baux_haut: project.marche_baux_haut || 0,
      marche_secteurs: project.marche_secteurs || [],
      sim_mode_prix_net_vendeur: project.sim_mode_prix_net_vendeur ?? false,
      sim_prix_net_vendeur: project.sim_prix_net_vendeur || 0,
      sim_honoraires_agent_mode: project.sim_honoraires_agent_mode || "pct_ttc",
      sim_honoraires_agent_montant: project.sim_honoraires_agent_montant || 0,
      sim_commission_agent_inclus_fai: project.sim_commission_agent_inclus_fai ?? true,
      sim_surface: project.sim_surface || 0, sim_loyer_initial_ht: project.sim_loyer_initial_ht || 0,
      sim_loyer_soumis_tva: project.sim_loyer_soumis_tva ?? false,
      sim_charges_copropriete: project.sim_charges_copropriete || 0,
      sim_charges_refacturable: project.sim_charges_refacturable ?? true,
      sim_taxe_fonciere: project.sim_taxe_fonciere || 0,
      sim_taxe_refacturable: project.sim_taxe_refacturable ?? true,
      sim_taux_tva: project.sim_taux_tva ?? 20, sim_etage: project.sim_etage || 0,
      sim_type_detention: project.sim_type_detention || "",
      sim_prix_bien_fai: project.sim_prix_bien_fai || 0, sim_prix_bien_negocie: project.sim_prix_bien_negocie || 0,
      sim_prix_hors_droits: project.sim_prix_hors_droits || 0,
      sim_no_fees_klocka: project.sim_no_fees_klocka ?? false,
      sim_commission_agent_active: project.sim_commission_agent_active ?? false,
      sim_commission_agent: project.sim_commission_agent ?? 5,
      sim_commission_agent_type: project.sim_commission_agent_type || "pourcentage",
      sim_droits_enregistrement: project.sim_droits_enregistrement ?? 8,
      sim_fees_klocka: project.sim_fees_klocka ?? 8,
      sim_fees_klocka_type: project.sim_fees_klocka_type || "pourcentage",
      sim_incentive_klocka: project.sim_incentive_klocka ?? 20,
      sim_total_frais_klocka: project.sim_total_frais_klocka || 0,
      sim_frais_dossier_bancaire: project.sim_frais_dossier_bancaire || 0,
      sim_cout_creation_societe: project.sim_cout_creation_societe || 0,
      sim_frais_courtage: project.sim_frais_courtage || 0,
      sim_frais_divers_acquisition: project.sim_frais_divers_acquisition ?? 2000,
      sim_prix_revient: project.sim_prix_revient || 0,
      sim_montant_credit: project.sim_montant_credit || 0, sim_duree_credit: project.sim_duree_credit ?? 20,
      sim_taux_interet: project.sim_taux_interet ?? 3.9, sim_taux_assurance: project.sim_taux_assurance ?? 0.25,
      sim_pret_in_fine: project.sim_pret_in_fine ?? false,
      sim_apport: project.sim_apport || 0, sim_total_financement: project.sim_total_financement || 0,
      sim_type_revente: project.sim_type_revente || "", sim_surface_revente: project.sim_surface_revente || 0,
      sim_annee_revente: project.sim_annee_revente ?? 20, sim_loyer_ht_revente: project.sim_loyer_ht_revente || 0,
      sim_valeur_net_comptable: project.sim_valeur_net_comptable || 0,
      sim_prix_vente_fai: project.sim_prix_vente_fai || 0,
      sim_commission_agent_revente: project.sim_commission_agent_revente || 0,
      sim_prix_vente_net: project.sim_prix_vente_net || 0,
      sim_rendement_locatif_global_net: project.sim_rendement_locatif_global_net || 0,
      sim_rendement_capital: project.sim_rendement_capital || 0,
      sim_rendement_global: project.sim_rendement_global || 0,
      sim_cashflow_cumule: project.sim_cashflow_cumule || 0,
      sim_marge_brute_revente: project.sim_marge_brute_revente || 0,
      sim_creation_richesse_brute: project.sim_creation_richesse_brute || 0,
      sim_creation_richesse_nette: project.sim_creation_richesse_nette || 0,
      sim_multiple_fonds_propres: project.sim_multiple_fonds_propres || 0,
      sim_rendement_brut_fonds_propres: project.sim_rendement_brut_fonds_propres || 0,
      sim_rendement_net_fonds_propres: project.sim_rendement_net_fonds_propres || 0,
      sim_indexation_loyers: project.sim_indexation_loyers ?? 2,
      sim_fichier_excel: project.sim_fichier_excel || "", sim_lien_google_sheets: project.sim_lien_google_sheets || "",
      sim_fichier_pdf: project.sim_fichier_pdf || "", presentation_google_slides: project.presentation_google_slides || "",
      sim_annee_revalorisation: project.sim_annee_revalorisation || null,
      sim_loyer_revalorise: project.sim_loyer_revalorise || 0,
      sim_loyer_revalorise_tva: project.sim_loyer_revalorise_tva || false,
      sim_vacance_locative: project.sim_vacance_locative || 0,
      sim_annee_renegociation: project.sim_annee_renegociation || null,
      sim_taux_renegocie: project.sim_taux_renegocie || 0, sim_ira_mois: project.sim_ira_mois || 0,
      sim_comptabilite: project.sim_comptabilite || 600, sim_assurance_pne: project.sim_assurance_pne || 400,
      sim_gestion_locative: project.sim_gestion_locative || 0, sim_charges_diverses: project.sim_charges_diverses || 0,
    });
    setIsDialogOpen(true);
  };

  const handleDelete = async (projectId) => {
    if (window.confirm("Êtes-vous sûr de vouloir supprimer ce projet ? Cette action est irréversible.")) {
      await deleteProjectMutation.mutateAsync(projectId);
    }
  };

  const handleArchive = async (project) => {
    await updateProjectMutation.mutateAsync({ id: project.id, data: { archived: !project.archived } });
    toast.success(project.archived ? "Projet désarchivé" : "Projet archivé");
  };

  const [newPhotoUrl, setNewPhotoUrl] = useState("");
  const [newDocUrl, setNewDocUrl] = useState("");

  const convertGoogleDriveUrl = (url) => {
    const driveMatch = url.match(/\/d\/([a-zA-Z0-9_-]+)/);
    if (driveMatch) return `https://drive.google.com/thumbnail?id=${driveMatch[1]}&sz=w2000`;
    return url;
  };

  const handlePhotoDragEnd = (result) => {
    if (!result.destination) return;
    const items = Array.from(formData.photos);
    const [reorderedItem] = items.splice(result.source.index, 1);
    items.splice(result.destination.index, 0, reorderedItem);
    setFormData({ ...formData, photos: items });
  };

  const handleCsvImport = () => {
    try {
      const lines = csvData.trim().split('\n');
      if (lines.length < 2) throw new Error("CSV data must contain at least a header and one row of values.");
      const headers = lines[0].split(',').map(h => h.trim());
      const values = lines[1].split(',').map(v => v.trim());
      const mapping = {
        'surface': 'sim_surface', 'loyer_initial_ht': 'sim_loyer_initial_ht',
        'loyer_soumis_tva': 'sim_loyer_soumis_tva', 'charges_copropriete': 'sim_charges_copropriete',
        'charges_refacturable': 'sim_charges_refacturable', 'taxe_fonciere': 'sim_taxe_fonciere',
        'taxe_refacturable': 'sim_taxe_refacturable', 'taux_tva': 'sim_taux_tva', 'etage': 'sim_etage',
        'type_detention': 'sim_type_detention', 'prix_bien_fai': 'sim_prix_bien_fai',
        'prix_bien_negocie': 'sim_prix_bien_negocie', 'prix_hors_droits': 'sim_prix_hors_droits',
        'commission_agent': 'sim_commission_agent', 'droits_enregistrement': 'sim_droits_enregistrement',
        'fees_klocka': 'sim_fees_klocka', 'incentive_klocka': 'sim_incentive_klocka',
        'total_frais_klocka': 'sim_total_frais_klocka', 'frais_dossier_bancaire': 'sim_frais_dossier_bancaire',
        'cout_creation_societe': 'sim_cout_creation_societe', 'frais_courtage': 'sim_frais_courtage',
        'frais_divers_acquisition': 'sim_frais_divers_acquisition', 'prix_revient': 'sim_prix_revient',
        'montant_credit': 'sim_montant_credit', 'duree_credit': 'sim_duree_credit',
        'taux_interet': 'sim_taux_interet', 'taux_assurance': 'sim_taux_assurance',
        'apport': 'sim_apport', 'total_financement': 'sim_total_financement',
        'type_revente': 'sim_type_revente', 'surface_revente': 'sim_surface_revente',
        'annee_revente': 'sim_annee_revente', 'loyer_ht_revente': 'sim_loyer_ht_revente',
        'valeur_net_comptable': 'sim_valeur_net_comptable', 'prix_vente_fai': 'sim_prix_vente_fai',
        'commission_agent_revente': 'sim_commission_agent_revente', 'prix_vente_net': 'sim_prix_vente_net',
        'rendement_locatif_global_net': 'sim_rendement_locatif_global_net', 'rendement_capital': 'sim_rendement_capital',
        'rendement_global': 'sim_rendement_global', 'cashflow_cumule': 'sim_cashflow_cumule',
        'marge_brute_revente': 'sim_marge_brute_revente', 'creation_richesse_brute': 'sim_creation_richesse_brute',
        'creation_richesse_nette': 'sim_creation_richesse_nette', 'multiple_fonds_propres': 'sim_multiple_fonds_propres',
        'rendement_brut_fonds_propres': 'sim_rendement_brut_fonds_propres',
        'rendement_net_fonds_propres': 'sim_rendement_net_fonds_propres',
        'indexation_loyers': 'sim_indexation_loyers', 'fichier_excel': 'sim_fichier_excel',
        'lien_google_sheets': 'sim_lien_google_sheets', 'fichier_pdf': 'sim_fichier_pdf',
      };
      const newData = { ...formData };
      headers.forEach((header, index) => {
        const fieldName = mapping[header.toLowerCase()];
        if (fieldName && values[index] !== undefined && values[index] !== '') {
          const value = values[index];
          if (['sim_loyer_soumis_tva', 'sim_charges_refacturable', 'sim_taxe_refacturable'].includes(fieldName)) {
            newData[fieldName] = value.toLowerCase() === 'oui' || value.toLowerCase() === 'true' || value === '1';
          } else if (!isNaN(parseFloat(value)) && typeof formData[fieldName] === 'number') {
            newData[fieldName] = parseFloat(value);
          } else {
            newData[fieldName] = value;
          }
        }
      });
      setFormData(newData);
      setCsvData("");
      setShowCsvImport(false);
      alert("Données CSV importées avec succès !");
    } catch (error) {
      alert("Erreur lors de l'import CSV. Vérifiez le format: " + error.message);
    }
  };

  const [newAiDocUrl, setNewAiDocUrl] = useState("");

  const handleSearchGoogleDrive = async () => {
    if (!driveSearchAddress.trim()) { alert("Veuillez entrer une adresse"); return; }
    setIsSearchingDrive(true);
    try {
      const searchUrl = `https://drive.google.com/drive/search?q=${encodeURIComponent(driveSearchAddress)}`;
      window.open(searchUrl, '_blank');
      alert("Google Drive s'est ouvert. Copiez l'ID du dossier et collez-le ci-dessous.");
      const folderId = prompt("Collez l'ID du dossier Google Drive ici :");
      if (folderId) {
        const { importFromGoogleDrive } = await import("@/functions/importFromGoogleDrive");
        const response = await importFromGoogleDrive({ folderId });
        if (response.data.files && response.data.files.length > 0) {
          const fileUrls = response.data.files.map(f => f.url);
          setAiDocuments([...aiDocuments, ...fileUrls]);
          setFormData({ ...formData, adresse_complete: driveSearchAddress, documents: [...formData.documents, ...fileUrls] });
          alert(`${response.data.count} fichier(s) importé(s) !`);
        } else { alert("Aucun fichier trouvé."); }
      }
    } catch (error) {
      alert("Erreur import Google Drive: " + error.message);
    } finally { setIsSearchingDrive(false); }
  };

  const handleFullAIGeneration = async () => {
    if (!aiFullText && aiDocuments.length === 0) { alert("Veuillez coller du texte ou importer des documents"); return; }
    setIsGeneratingAI(true);
    try {
      const prompt = `Tu es un expert en immobilier commercial. Analyse les informations et extrait les données pour remplir un projet immobilier.\n\nINFORMATIONS:\n${aiFullText}\n\nExtrait les informations disponibles et retourne un JSON (mets null si non disponible):\n\nINFORMATIONS GÉNÉRALES:\n- titre, adresse_complete\n\nSECTEUR ET BIEN:\n- ville_secteur_champ1/2/3, description_ville (5-6 lignes), description_secteur (5-6 lignes)\n- bien_champ1/2/3, description_bien (5-6 lignes)\n\nLOCATAIRE:\n- nom_locataire, activite_locataire, locataire_depuis (YYYY-MM-DD), echeance_bail (YYYY-MM-DD)\n- analyse_bail (structurée avec sections numérotées)\n\nCOPROPRIÉTÉ:\n- quote_part_lot, activites_autorisees, activites_interdites, type_construction, synthese_assemblee_generale\n\nDONNÉES FINANCIÈRES:\n- sim_surface, sim_prix_bien_fai, sim_prix_bien_negocie, sim_loyer_initial_ht\n- sim_charges_copropriete, sim_taxe_fonciere, sim_loyer_soumis_tva, sim_charges_refacturable, sim_taxe_refacturable\n\nMARCHÉ IMMOBILIER:\n- marche_quartier_nom, marche_prix_m2_median/bas/haut, marche_evolution_1an/5ans\n- marche_offre_bas/moyenne/haut, marche_baux_bas/moyenne/haut\n\nDIAGNOSTIQUES:\n- dpe_note (A-G), dpe_consommation, ges_note (A-G), ges_emission\n\nRéponds UNIQUEMENT avec le JSON.`;
      const llmParams = {
        prompt,
        response_json_schema: {
          type: "object",
          properties: {
            titre: { type: "string" }, adresse_complete: { type: "string" },
            ville_secteur_champ1: { type: "string" }, ville_secteur_champ2: { type: "string" }, ville_secteur_champ3: { type: "string" },
            description_ville: { type: "string" }, description_secteur: { type: "string" },
            bien_champ1: { type: "string" }, bien_champ2: { type: "string" }, bien_champ3: { type: "string" },
            description_bien: { type: "string" }, nom_locataire: { type: "string" }, activite_locataire: { type: "string" },
            locataire_depuis: { type: "string" }, echeance_bail: { type: "string" }, analyse_bail: { type: "string" },
            quote_part_lot: { type: "string" }, activites_autorisees: { type: "string" }, activites_interdites: { type: "string" },
            type_construction: { type: "string" }, synthese_assemblee_generale: { type: "string" },
            sim_surface: { type: "number" }, sim_prix_bien_fai: { type: "number" }, sim_prix_bien_negocie: { type: "number" },
            sim_loyer_initial_ht: { type: "number" }, sim_charges_copropriete: { type: "number" }, sim_taxe_fonciere: { type: "number" },
            sim_loyer_soumis_tva: { type: "boolean" }, sim_charges_refacturable: { type: "boolean" }, sim_taxe_refacturable: { type: "boolean" },
            marche_quartier_nom: { type: "string" }, marche_prix_m2_median: { type: "number" },
            marche_prix_m2_bas: { type: "number" }, marche_prix_m2_haut: { type: "number" },
            marche_evolution_1an: { type: "number" }, marche_evolution_5ans: { type: "number" },
            marche_offre_bas: { type: "number" }, marche_offre_moyenne: { type: "number" }, marche_offre_haut: { type: "number" },
            marche_baux_bas: { type: "number" }, marche_baux_moyenne: { type: "number" }, marche_baux_haut: { type: "number" },
            dpe_note: { type: "string" }, dpe_consommation: { type: "number" }, ges_note: { type: "string" }, ges_emission: { type: "number" }
          }
        }
      };
      if (aiDocuments.length > 0) llmParams.file_urls = aiDocuments;
      const result = await base44.integrations.Core.InvokeLLM(llmParams);
      const updated = { ...formData };
      Object.keys(result).forEach(key => {
        if (result[key] !== null && result[key] !== undefined) {
          if (typeof result[key] === 'boolean') updated[key] = result[key];
          else if (result[key]) updated[key] = result[key];
        }
      });
      setFormData(updated);
      setActiveTab("informations");
      alert("Données extraites avec succès !");
    } catch (error) {
      alert(`Erreur lors de l'extraction : ${error.message || error}`);
    } finally { setIsGeneratingAI(false); }
  };

  // Transforme le formulaire en enregistrement Projet — partagé entre
  // l'enregistrement et l'aperçu « page projet » du volet gauche.
  const construireDonnees = (currentFormData) => {
      // Construire travauxData : tableau indexé par année (1..20)
      const travauxByAnnee = {};
      travauxList.forEach(t => {
        const a = parseInt(t.annee);
        if (a >= 1 && a <= 20 && t.montant) travauxByAnnee[a] = parseFloat(t.montant);
      });
      const travauxData = {};
      for (let i = 1; i <= 20; i++) {
        travauxData[`sim_travaux_annee${i}`] = travauxByAnnee[i] ? i : null;
        travauxData[`sim_travaux_montant${i}`] = travauxByAnnee[i] || 0;
      }

      const adminEmails = users.filter(u => u.role === "admin").map(u => u.email);
      const updatedClientEmails = Array.from(new Set([...(currentFormData.client_emails || []), ...adminEmails]));

      // Nettoyer les champs qui peuvent contenir des références circulaires
      const cleanFormData = {
        ...currentFormData,
        swot_data: currentFormData.swot_data ? JSON.parse(JSON.stringify(currentFormData.swot_data)) : null,
        env_data: currentFormData.env_data ? JSON.parse(JSON.stringify(currentFormData.env_data)) : {},
        docs_checklist: currentFormData.docs_checklist ? JSON.parse(JSON.stringify(currentFormData.docs_checklist)) : {},
        bilans_locataire: (currentFormData.bilans_locataire || []).map(b => ({ nom: b.nom, url: b.url, annee: b.annee })),
        liens_locataire: (currentFormData.liens_locataire || []).map(l => ({ type: l.type, url: l.url, label: l.label })),
        swot_liens: (currentFormData.swot_liens || []).map(s => ({ url: s.url, label: s.label })),
        secteur_transports: (currentFormData.secteur_transports || []).map(t => ({ ligne: t.ligne, type: t.type, distance_metres: t.distance_metres, temps_marche_min: t.temps_marche_min })),
        champs_personnalises: (currentFormData.champs_personnalises || []).map(c => ({ id: c.id, label: c.label, valeur: c.valeur, zone: c.zone, style: c.style || 'ligne', info: c.info || '', detail: c.detail || '' })),
        cases_forcees: JSON.parse(JSON.stringify(currentFormData.cases_forcees || {})),
        valeurs_forcees: { ...(currentFormData.valeurs_forcees || {}) },
        champs_masques: [...(currentFormData.champs_masques || [])],
      };
      const data = {
        ...cleanFormData, ...travauxData,
        client_emails: updatedClientEmails,
        prix_acquisition: parseFloat(currentFormData.prix_acquisition) || 0,
        rendement_locatif: parseFloat(currentFormData.rendement_locatif) || 0,
        surface_m2: parseFloat(currentFormData.surface_m2) || 0,
        loyer_annuel_ht: parseFloat(currentFormData.loyer_annuel_ht) || 0,
        loyer_m2_an: parseFloat(currentFormData.loyer_m2_an) || 0,
        // Texte libre (1er déc. 2026, Jules) : « 97/1000 » se garde tel quel ; une valeur ancienne reste un nombre.
        quote_part_lot: typeof currentFormData.quote_part_lot === 'number' ? currentFormData.quote_part_lot : String(currentFormData.quote_part_lot ?? '').trim(),
        charges_copropriete: parseFloat(currentFormData.charges_copropriete) || 0,
        taxe_fonciere_an: parseFloat(currentFormData.taxe_fonciere_an) || 0,
        provision_charges: parseFloat(currentFormData.provision_charges) || 0,
        latitude: parseFloat(currentFormData.latitude) || null,
        longitude: parseFloat(currentFormData.longitude) || null,
        sim_surface: parseFloat(currentFormData.sim_surface) || 0,
        sim_loyer_initial_ht: parseFloat(currentFormData.sim_loyer_initial_ht) || 0,
        sim_charges_copropriete: parseFloat(currentFormData.sim_charges_copropriete) || 0,
        sim_taxe_fonciere: parseFloat(currentFormData.sim_taxe_fonciere) || 0,
        sim_taux_tva: parseFloat(currentFormData.sim_taux_tva) || 20,
        sim_etage: parseInt(currentFormData.sim_etage) || 0,
        sim_prix_bien_fai: parseFloat(currentFormData.sim_prix_bien_fai) || 0,
        sim_prix_bien_negocie: parseFloat(currentFormData.sim_prix_bien_negocie) || 0,
        sim_prix_hors_droits: parseFloat(currentFormData.sim_prix_hors_droits) || 0,
        sim_commission_agent: parseFloat(currentFormData.sim_commission_agent) || 5,
        sim_droits_enregistrement: parseFloat(currentFormData.sim_droits_enregistrement) || 8,
        sim_no_fees_klocka: currentFormData.sim_no_fees_klocka ?? false,
        sim_fees_klocka: currentFormData.sim_no_fees_klocka ? 0 : (parseFloat(currentFormData.sim_fees_klocka) ?? 8),
        sim_incentive_klocka: currentFormData.sim_no_fees_klocka ? 0 : (parseFloat(currentFormData.sim_incentive_klocka) || 0),
        sim_total_frais_klocka: parseFloat(currentFormData.sim_total_frais_klocka) || 0,
        sim_frais_dossier_bancaire: parseFloat(currentFormData.sim_frais_dossier_bancaire) || 0,
        sim_cout_creation_societe: parseFloat(currentFormData.sim_cout_creation_societe) || 0,
        sim_frais_courtage: parseFloat(currentFormData.sim_frais_courtage) || 0,
        sim_frais_divers_acquisition: parseFloat(currentFormData.sim_frais_divers_acquisition) || 2000,
        sim_prix_revient: parseFloat(currentFormData.sim_prix_revient) || 0,
        sim_montant_credit: parseFloat(currentFormData.sim_montant_credit) || 0,
        sim_duree_credit: parseInt(currentFormData.sim_duree_credit) || 20,
        sim_taux_interet: parseFloat(currentFormData.sim_taux_interet) || 3.9,
        sim_taux_assurance: parseFloat(currentFormData.sim_taux_assurance) || 0.25,
        sim_apport: parseFloat(currentFormData.sim_apport) || 0,
        sim_total_financement: parseFloat(currentFormData.sim_total_financement) || 0,
        sim_type_revente: currentFormData.sim_type_revente,
        sim_surface_revente: parseFloat(currentFormData.sim_surface_revente) || 0,
        sim_annee_revente: parseInt(currentFormData.sim_annee_revente) || 20,
        sim_loyer_ht_revente: parseFloat(currentFormData.sim_loyer_ht_revente) || 0,
        sim_valeur_net_comptable: parseFloat(currentFormData.sim_valeur_net_comptable) || 0,
        sim_prix_vente_fai: parseFloat(currentFormData.sim_prix_vente_fai) || 0,
        sim_commission_agent_revente: parseFloat(currentFormData.sim_commission_agent_revente) || 5,
        sim_prix_vente_net: parseFloat(currentFormData.sim_prix_vente_net) || 0,
        sim_rendement_locatif_global_net: parseFloat(currentFormData.sim_rendement_locatif_global_net) || 0,
        sim_rendement_capital: parseFloat(currentFormData.sim_rendement_capital) || 6.5,
        sim_rendement_global: parseFloat(currentFormData.sim_rendement_global) || 0,
        sim_cashflow_cumule: parseFloat(currentFormData.sim_cashflow_cumule) || 0,
        sim_marge_brute_revente: parseFloat(currentFormData.sim_marge_brute_revente) || 0,
        sim_creation_richesse_brute: parseFloat(currentFormData.sim_creation_richesse_brute) || 0,
        sim_creation_richesse_nette: parseFloat(currentFormData.sim_creation_richesse_nette) || 0,
        sim_multiple_fonds_propres: parseFloat(currentFormData.sim_multiple_fonds_propres) || 0,
        sim_rendement_brut_fonds_propres: parseFloat(currentFormData.sim_rendement_brut_fonds_propres) || 0,
        sim_rendement_net_fonds_propres: parseFloat(currentFormData.sim_rendement_net_fonds_propres) || 0,
        sim_indexation_loyers: parseFloat(currentFormData.sim_indexation_loyers) || 2,
        sim_annee_revalorisation: currentFormData.sim_annee_revalorisation ? parseInt(currentFormData.sim_annee_revalorisation) : null,
        sim_loyer_revalorise: parseFloat(currentFormData.sim_loyer_revalorise) || 0,
        sim_loyer_revalorise_tva: currentFormData.sim_loyer_revalorise_tva || false,
        sim_vacance_locative: parseFloat(currentFormData.sim_vacance_locative) || 0,
        sim_annee_renegociation: currentFormData.sim_annee_renegociation ? parseInt(currentFormData.sim_annee_renegociation) : null,
        sim_taux_renegocie: parseFloat(currentFormData.sim_taux_renegocie) || 0,
        sim_ira_mois: parseInt(currentFormData.sim_ira_mois) || 0,
        sim_comptabilite: parseFloat(currentFormData.sim_comptabilite) || 600,
        sim_assurance_pne: parseFloat(currentFormData.sim_assurance_pne) || 400,
        sim_gestion_locative: parseFloat(currentFormData.sim_gestion_locative) || 0,
        sim_charges_diverses: parseFloat(currentFormData.sim_charges_diverses) || 0,
        statut_bail: currentFormData.statut_bail || "en_cours",
        vente_fonds_commerce: currentFormData.vente_fonds_commerce || false,
        montant_vente_fonds_commerce: parseFloat(currentFormData.montant_vente_fonds_commerce) || 0,
        date_vente_fonds_commerce: currentFormData.date_vente_fonds_commerce || "",
        marche_quartier_nom: currentFormData.marche_quartier_nom || "",
        marche_prix_m2_median: parseFloat(currentFormData.marche_prix_m2_median) || 0,
        marche_prix_m2_bas: parseFloat(currentFormData.marche_prix_m2_bas) || 0,
        marche_prix_m2_haut: parseFloat(currentFormData.marche_prix_m2_haut) || 0,
        marche_evolution_1an: parseFloat(currentFormData.marche_evolution_1an) || 0,
        marche_evolution_5ans: parseFloat(currentFormData.marche_evolution_5ans) || 0,
        marche_offre_bas: parseFloat(currentFormData.marche_offre_bas) || 0,
        marche_offre_moyenne: parseFloat(currentFormData.marche_offre_moyenne) || 0,
        marche_offre_haut: parseFloat(currentFormData.marche_offre_haut) || 0,
        marche_baux_bas: parseFloat(currentFormData.marche_baux_bas) || 0,
        marche_baux_moyenne: parseFloat(currentFormData.marche_baux_moyenne) || 0,
        marche_baux_haut: parseFloat(currentFormData.marche_baux_haut) || 0,
      };
      return data;
  };

  // Les champs de droite suivent l'onglet de gauche, dès l'ouverture : on
  // regarde une partie de la page, on a ses champs sous la main.
  const FORM_PAR_ONGLET = {
    bien: "informations", marche: "marche", locataire: "locataire",
    bail: "bail", copropriete: "copropriete",
    documents_projet: "docs_projet", simulateur: "simulateur", images: "images",
  };
  const PAGE_PAR_FORM = {
    general: "marche", marche: "marche", informations: "bien",
    locataire: "locataire", bail: "bail", copropriete: "copropriete",
    docs_projet: "documents_projet", images: "images", simulateur: "simulateur",
  };
  // Vrai le temps d'un aller : le clic vient du panneau de droite, la page de
  // gauche ne doit pas le lui renvoyer.
  const clicDroite = useRef(false);
  useEffect(() => {
    if (!isDialogOpen) return;
    if (clicDroite.current) { clicDroite.current = false; return; }
    const f = FORM_PAR_ONGLET[ongletPage];
    if (f) setActiveTab(f);
  }, [ongletPage, isDialogOpen]);

  // Ce qu'on tape à droite se voit à gauche dans la foulée : l'aperçu suit le
  // formulaire, avec un temps de latence court pour ne pas recalculer à chaque
  // touche. Entrée reste possible mais n'est plus nécessaire. Les champs de
  // date et les zones de texte n'avaient pas d'autre chemin vers la page.
  useEffect(() => {
    if (!isDialogOpen || !modifieDepuis) return undefined;
    const t = setTimeout(() => rafraichirApercu(formData), 150);
    return () => clearTimeout(t);
  }, [formData, isDialogOpen, modifieDepuis]);

  // Pendant l'édition, la bulle « Un problème ? » est masquée (voir index.css).
  useEffect(() => {
    if (isDialogOpen) document.body.dataset.editeurProjet = "1";
    else delete document.body.dataset.editeurProjet;
    return () => { delete document.body.dataset.editeurProjet; };
  }, [isDialogOpen]);

  // Un chiffre modifié directement sur la page : on met à jour le formulaire
  // et on rafraîchit la page dans la foulée, sans passer par le panneau.
  // Écrit une valeur par chemin pointé (« bail_admin_fields.2.value »), en
  // recopiant chaque niveau traversé pour ne jamais muter l'état en place.
  const ecrireChemin = (racine, chemin, valeur) => {
    const cles = Array.isArray(chemin) ? chemin : String(chemin).split(".");
    const copie = Array.isArray(racine) ? [...racine] : { ...racine };
    let courant = copie;
    for (let i = 0; i < cles.length - 1; i++) {
      const suivant = courant[cles[i]];
      courant[cles[i]] = Array.isArray(suivant) ? [...suivant] : { ...(suivant || {}) };
      courant = courant[cles[i]];
    }
    courant[cles[cles.length - 1]] = valeur;
    return copie;
  };

  const modifierChamp = (champ, valeur, enregistrer = false) => {
    setHistorique((h) => [...h.slice(-29), formData]); // 30 pas conservés
    setRefaits([]);
    setModifieDepuis(true);
    // Un champ que le formulaire ne charge pas (bail_analyse, detenu_depuis…)
    // part de ce que le projet porte : écrire une clé ne doit pas effacer ses
    // voisines.
    const racine = Array.isArray(champ) ? champ[0] : String(champ).split(".")[0];
    const depart = formData[racine] === undefined && editingProject?.[racine] !== undefined
      ? { ...formData, [racine]: editingProject[racine] } : formData;
    let suivant = ecrireChemin(depart, champ, valeur);
    // L'échéance est une seule date, rangée sous deux noms : la frise lit
    // l'un, la page Locataire l'autre.
    if (champ === "echeance_bail" || champ === "bail_date_echeance") {
      suivant = { ...suivant, echeance_bail: valeur, bail_date_echeance: valeur };
    }
    // Le loyer au m² est un ratio : le saisir revient à fixer le loyer annuel.
    if (champ === "loyer_m2_an") {
      const surface = parseFloat(suivant.sim_surface) || parseFloat(suivant.surface_m2) || 0;
      const parM2 = parseFloat(valeur) || 0;
      if (surface > 0 && parM2 > 0) suivant = { ...suivant, sim_loyer_initial_ht: Math.round(parM2 * surface) };
    }
    // Une case modifiée à la main ne suit plus le dossier (10 nov. 2026, Jules) : la Pré-analyse et l'Analyse ne l'écrasent pas.
    if (!PAS_A_LA_MAIN.has(racine)) {
      const touchees = [racine, ...(racine === "echeance_bail" || racine === "bail_date_echeance" ? ["echeance_bail", "bail_date_echeance"] : []), ...(racine === "loyer_m2_an" ? ["sim_loyer_initial_ht"] : [])];
      const deja = suivant.champs_a_la_main ?? editingProject?.champs_a_la_main ?? [];
      suivant = { ...suivant, champs_a_la_main: [...new Set([...deja, ...touchees])] };
    }
    setFormData(suivant);
    try {
      setApercuProjet({ ...(editingProject || {}), ...construireDonnees(suivant), id: editingProject?.id || "apercu" });
    } catch { /* valeur incomplète : la page garde son état précédent */ }
    // Entrée vaut validation : on enregistre avec la valeur explicite, sans
    // attendre que l'état du formulaire soit propagé.
    // Un projet existant s'enregistre seul, champ par champ (voir l'effet plus bas).
    if (enregistrer && !editingProject) handleSubmit({}, { source: suivant, discret: true });
    if (enregistrer && editingProject) envoiImmediat.current = true;
  };

  // `source` explicite : après un enregistrement, `formData` de la fermeture est
  // encore l'ancien état — s'y fier ferait réapparaître la valeur précédente.
  // Retour en arrière : on restaure l'état précédent et on l'enregistre, pour
  // que la page et la base disent la même chose.
  const annulerDerniereModification = () => {
    if (!historique.length) return;
    const precedent = historique[historique.length - 1];
    setHistorique((h) => h.slice(0, -1));
    setRefaits((r) => [...r.slice(-29), formData]);
    setFormData(precedent);
    rafraichirApercu(precedent);
    if (editingProject) setModifieDepuis(true);
  };

  // Revenir sur une annulation : l'état repart dans l'historique, pour pouvoir
  // faire l'aller-retour autant de fois qu'on veut.
  const refaireDerniereModification = () => {
    if (!refaits.length) return;
    const suivant = refaits[refaits.length - 1];
    setRefaits((r) => r.slice(0, -1));
    setHistorique((h) => [...h.slice(-29), formData]);
    setFormData(suivant);
    rafraichirApercu(suivant);
    if (editingProject) setModifieDepuis(true);
  };

  // L'assistant traduit une demande en langage naturel (« ajoute Hauteur sous
  // plafond dans l'onglet Bien, comme les chiffres du haut ») en champs
  // personnalisés, placés dans l'onglet demandé et dans le style demandé.
  const ZONES_ASSISTANT = "marche, bien, locataire, bail, copropriete, documents_projet";
  const lancerAssistant = async () => {
    if (!assistantPrompt.trim()) return;
    setAssistantEnCours(true);
    try {
      const reponse = await base44.integrations.Core.InvokeLLM({
        prompt: `Tu ajoutes des champs personnalisés à une fiche de projet immobilier commercial.\n\n` +
          `Demande : « ${assistantPrompt.trim()} »\n\n` +
          `Projet : ${formData.titre || "sans titre"}${formData.adresse_complete ? ` — ${formData.adresse_complete}` : ""}.\n\n` +
          `Renvoie la liste des champs à créer. « zone » est l'onglet de destination parmi : ${ZONES_ASSISTANT}. ` +
          `« label » est le libellé affiché, « valeur » la valeur si la demande en précise une (sinon chaîne vide). ` +
          `« style » vaut "chiffre" quand la demande évoque une présentation en grands chiffres ` +
          `(« comme les chiffres du haut », « en indicateurs », « en KPI »), sinon "ligne". ` +
          `N'invente aucune donnée chiffrée sur le bien : laisse « valeur » vide si elle n'est pas dans la demande.`,
        response_json_schema: {
          type: "object",
          properties: {
            champs: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  label: { type: "string" },
                  valeur: { type: "string" },
                  zone: { type: "string" },
                  style: { type: "string" },
                },
                required: ["label", "zone"],
              },
            },
          },
          required: ["champs"],
        },
      });
      const nouveaux = (reponse?.champs || [])
        .filter((c) => c?.label)
        .map((c, i) => ({
          id: `cp_${Date.now()}_${i}`,
          label: String(c.label),
          valeur: String(c.valeur || ""),
          zone: ZONES_ASSISTANT.includes(c.zone) ? c.zone : ongletPage,
          style: c.style === "chiffre" ? "chiffre" : "ligne",
        }));
      if (!nouveaux.length) {
        toast.error("Aucun champ n'a pu être créé à partir de cette demande.");
        return;
      }
      setHistorique((h) => [...h.slice(-29), formData]);
      const liste = [...(formData.champs_personnalises || []), ...nouveaux];
      const suivant = { ...formData, champs_personnalises: liste };
      setFormData(suivant);
      rafraichirApercu(suivant);
      if (editingProject) handleSubmit({}, { source: suivant, discret: true });
      toast.success(`${nouveaux.length} champ${nouveaux.length > 1 ? "s" : ""} ajouté${nouveaux.length > 1 ? "s" : ""}`);
      setAssistantPrompt("");
    } catch (e) {
      toast.error(e?.message || "L'assistant n'a pas pu répondre");
    } finally {
      setAssistantEnCours(false);
    }
  };

  const rafraichirApercu = (source) => {
    const donnees = source || formData;
    try {
      setApercuProjet({ ...(editingProject || {}), ...construireDonnees(donnees), id: editingProject?.id || "apercu" });
    } catch { /* formulaire incomplet : on garde l'aperçu précédent */ }
  };

  // L'éditeur avec AK (14 oct. 2026, Jules) : chaque retouche d'un projet existant
  // s'enregistre seule, une seconde après, et n'envoie que les champs qui ont
  // changé. Le projet entier n'est plus renvoyé : ce qu'AK vient d'écrire reste.
  const scindeProjet = ecranLarge && !telephone && isDialogOpen && !!editingProject?.id;
  // Envoie ce qui a changé depuis le dernier envoi. Rend false si l'envoi a échoué.
  const envoyerRef = useRef(null);
  envoyerRef.current = async () => {
    const id = editingProject?.id;
    if (!id || !formData.titre) return false;
    let donnees;
    try { donnees = construireDonnees(formData); } catch { return false; }
    const avant = dernierEnvoye.current?.id === id ? dernierEnvoye.current.valeurs || {} : {};
    const champs = {};
    for (const [k, v] of Object.entries(donnees)) {
      if (["id", "created_date", "updated_date", "created_by", "sources_champs", "journal_champs"].includes(k)) continue;
      if (JSON.stringify(v ?? null) !== JSON.stringify(avant[k] ?? null)) champs[k] = v ?? null;
    }
    if (!Object.keys(champs).length) { setModifieDepuis(false); return true; }
    try {
      const r = await base44.request("PATCH", `/api/projets/${id}/champs`, { body: { champs, editeur: true } });
      dernierEnvoye.current = { id, valeurs: { ...avant, ...JSON.parse(JSON.stringify(champs)) } };
      setEditingProject((p) => (p?.id === id ? { ...p, ...champs, sources_champs: r?.projet?.sources_champs ?? p.sources_champs } : p));
      setModifieDepuis(false);
      setEnregistreLe(new Date());
      queryClient.invalidateQueries({ queryKey: ["all-projects"] });
      return true;
    } catch (e) {
      toast.error("La retouche n'a pas été enregistrée", { description: e?.message || "Réessayez dans un instant." });
      return false;
    }
  };
  useEffect(() => {
    const id = editingProject?.id;
    if (!isDialogOpen || !id) return undefined;
    let donnees;
    try { donnees = construireDonnees(formData); } catch { return undefined; }
    if (dernierEnvoye.current?.id !== id) { dernierEnvoye.current = { id, valeurs: JSON.parse(JSON.stringify(donnees)) }; return undefined; }
    if (!modifieDepuis || !formData.titre) return undefined;
    const t = setTimeout(() => { envoyerRef.current?.(); }, envoiImmediat.current ? 0 : 900);
    envoiImmediat.current = false;
    return () => clearTimeout(t);
  }, [formData, travauxList, modifieDepuis, isDialogOpen, editingProject?.id]);
  // Ce qui attend encore part quand on quitte l'éditeur (autre page, onglet fermé, rechargement) : avant, la retouche
  // de la dernière seconde se perdait.
  const attendEnvoi = useRef(false);
  attendEnvoi.current = modifieDepuis;
  useEffect(() => {
    const partir = () => { if (attendEnvoi.current) envoyerRef.current?.(); };
    window.addEventListener("pagehide", partir);
    return () => { window.removeEventListener("pagehide", partir); partir(); };
  }, []);

  // Le bouton Enregistrer : ce qui attend part tout de suite, puis une version de la fiche entière se pose.
  const enregistrerVersion = async () => {
    const id = editingProject?.id;
    if (!id || enregistrement) return;
    setEnregistrement(true);
    try {
      if (!(await envoyerRef.current?.())) return;
      await base44.request("POST", `/api/projets/${id}/versions`, { body: {} });
      setVersions(null);
      toast.success("Version enregistrée", { duration: 1800 });
    } catch (e) {
      toast.error("La version n'a pas été enregistrée", { description: e?.message || "" });
    } finally {
      setEnregistrement(false);
    }
  };
  const ouvrirVersions = async () => {
    setMenuProjet(false);
    setVersionsOuvertes(true);
    try { setVersions((await base44.request("GET", `/api/projets/${editingProject.id}/versions`)).versions || []); } catch { setVersions([]); }
  };
  const restaurer = async (v) => {
    try {
      await envoyerRef.current?.();
      const r = await base44.request("POST", `/api/projets/${editingProject.id}/versions/${v.id}/restaurer`, { body: {} });
      if (!r?.projet) return;
      // La fiche entière change : le formulaire repart de la version, et le prochain envoi aussi.
      dernierEnvoye.current = null;
      setHistorique([]);
      setRefaits([]);
      handleEdit(r.projet);
      setVersionsOuvertes(false);
      setVersions(null);
      queryClient.invalidateQueries({ queryKey: ["all-projects"] });
      toast.success("Version restaurée", { description: "L'état d'avant est gardé dans l'historique, en « Avant restauration »." });
    } catch (e) {
      toast.error("Restauration impossible", { description: e?.message || "" });
    }
  };

  // Pendant qu'AK travaille, la page reste libre : on continue de remplir, l'enregistrement n'envoie que ce qu'on change
  // (9 nov. 2026, Jules). Le projet tel qu'il l'a trouvé est gardé, pour qu'Annuler (⌘Z) revienne sur son geste, et lui seul.
  useEffect(() => {
    if (travailAK.enCours) { if (!avantAK.current) avantAK.current = formData; return undefined; }
    const t = setTimeout(() => { avantAK.current = null; }, 900);
    return () => clearTimeout(t);
  }, [travailAK.enCours]);

  // La réponse d'AK : les champs qu'il a écrits reviennent du serveur dans le formulaire et la page.
  const surReponseAK = useCallback(async (r) => {
    const faits = (r?.actions || []).flatMap((a) => a?.resultat?.faits || []);
    // Les photos ajoutées par AK (« va chercher des photos », photos jointes) reviennent aussi dans l'onglet Images
    // (13 nov. 2026, Jules : elles entraient dans le projet sans apparaître dans l'éditeur).
    const photos = (r?.actions || []).some((a) => Number(a?.resultat?.photos_ajoutees) > 0);
    const id = editingProject?.id;
    if ((!faits.length && !photos) || !id) return;
    const racines = new Set(faits.map((f) => String(f.champ).split(".")[0]));
    if (photos) racines.add("photos");
    if (racines.has("echeance_bail") || racines.has("bail_date_echeance")) { racines.add("echeance_bail"); racines.add("bail_date_echeance"); }
    if (racines.has("loyer_m2_an")) racines.add("sim_loyer_initial_ht");
    try {
      const { projet, sources } = await base44.request("GET", `/api/projets/${id}/sources`);
      if (!projet) return;
      const maj = Object.fromEntries([...racines].map((k) => [k, projet[k] ?? null]));
      // L'état d'avant : ce qu'on a saisi entre-temps reste, seuls les champs touchés par AK reprennent leur valeur d'origine
      // (le formulaire ne les porte pas tous).
      const origine = avantAK.current || formDataVif.current;
      const avant = { ...formDataVif.current, ...Object.fromEntries([...racines].map((k) => [k, k in origine ? origine[k] : editingProject?.[k] ?? null])) };
      setHistorique((h) => [...h.slice(-29), avant]);
      setRefaits([]);
      setFormData((f) => ({ ...f, ...maj }));
      setEditingProject((p) => (p?.id === id ? { ...p, ...maj, sources_champs: projet.sources_champs } : p));
      setApercuProjet((a) => ({ ...(a || editingProject || {}), ...maj, sources_champs: projet.sources_champs }));
      if (dernierEnvoye.current?.id === id) dernierEnvoye.current = { id, valeurs: { ...dernierEnvoye.current.valeurs, ...JSON.parse(JSON.stringify(maj)) } };
      setSourcesProjet(sources || null);
      setEnregistreLe(new Date());
      queryClient.invalidateQueries({ queryKey: ["all-projects"] });
    } catch (e) {
      toast.error("Le projet n'a pas pu être relu après AK", { description: e?.message || "" });
    }
  }, [editingProject, queryClient]);

  // Le mode Sources : d'où vient chaque chiffre, relu après chaque enregistrement.
  useEffect(() => {
    const id = editingProject?.id;
    if (vueProjet !== "sources" || !id) return undefined;
    let vivant = true;
    base44.request("GET", `/api/projets/${id}/sources`).then((r) => { if (vivant) setSourcesProjet(r?.sources || {}); }).catch(() => { /* la page reste lisible sans ses sources */ });
    return () => { vivant = false; };
  }, [vueProjet, editingProject?.id, enregistreLe]);
  useEffect(() => { setSurvolSource(null); }, [vueProjet, ongletPage, champsOuverts]);
  // La barre du dossier (essai du 1er déc. 2026, src/lib/barre-dossier.js) : ouvert sur un projet à l'essai, on lui dit
  // qu'on est au Projet ; la Pré-analyse et l'Analyse sont faites.
  const barreProjet = NOUVELLE_BARRE && isDialogOpen && !!editingProject?.id && !!editingProject?.deal_id;
  // Fermer l'éditeur (retour à la liste) ôte la barre aussitôt ; quitter la page pour le dossier la laisse au dossier, qui
  // la reprend sans qu'elle disparaisse (quitterBarre). Sur la liste, sans projet demandé, il n'y en a pas.
  const pageProjetsMontee = useRef(true);
  useEffect(() => () => { pageProjetsMontee.current = false; }, []);
  useEffect(() => {
    if (!barreProjet) {
      if (!new URLSearchParams(window.location.search).get("id")) publierBarre({ actif: false });
      return undefined;
    }
    const rang = ETAPES_MENU.findIndex((x) => x.id === "projet");
    // Les parties de l'Analyse restent celles du dossier quand on en vient ; sinon (ou celles d'un autre dossier), la liste
    // habituelle, pour qu'elles se voient aussi au Projet (2 déc. 2026, Jules).
    const avant = etatBarre();
    const siennes = avant.dealId === editingProject.deal_id && avant.groupes.some((g) => g.length);
    entrerBarre({ dealId: editingProject.deal_id, projetId: editingProject.id, vue: "projet", faites: ETAPES_MENU.slice(0, rang).map((e) => e.id), occupe: false, ...(siennes ? {} : { groupes: GROUPES_ANALYSE_PAR_DEFAUT, partie: null }) });
    return () => (pageProjetsMontee.current ? publierBarre({ actif: false }) : quitterBarre());
  }, [barreProjet, editingProject?.id, editingProject?.deal_id]);
  useEffect(() => { setElementChoisi(null); }, [vueProjet, ongletPage, champsOuverts, editingProject?.id]);
  // Ce que l'écran montre au moment où l'on parle à AK (14 oct. 2026) : le texte de la page tel qu'affiché
  // (les calculs du simulateur et de la frise compris), le dernier élément cliqué, la saisie pas encore enregistrée.
  const designeEcran = useRef(null);
  const lireEcranRef = useRef(null);
  lireEcranRef.current = () => {
    const id = editingProject?.id;
    let nonEnregistre = null;
    if (id && modifieDepuis && dernierEnvoye.current?.id === id) {
      try {
        const donnees = construireDonnees(formData);
        const avant = dernierEnvoye.current.valeurs || {};
        nonEnregistre = Object.fromEntries(Object.entries(donnees).filter(([k, v]) => k !== "sources_champs" && JSON.stringify(v ?? null) !== JSON.stringify(avant[k] ?? null)));
      } catch { nonEnregistre = null; }
    }
    const onglet = ONGLETS_ECRAN[ongletPage] || ongletPage;
    return { onglet, mode: vueProjet, texte: zoneApercu.current?.innerText || "", designe: designeEcran.current, non_enregistre: nonEnregistre };
  };
  const lireEcran = useCallback(() => lireEcranRef.current?.(), []);
  const noterDesigne = useCallback((e) => {
    const el = e.target instanceof Element ? e.target.closest("[data-champ], [data-source], button, td, li, p, h2, h3, [class*='k-carte']") : null;
    if (!el) return;
    const champ = el.closest("[data-champ]")?.getAttribute("data-champ") || null;
    const texte = (el.innerText || "").trim().slice(0, 300);
    if (texte) designeEcran.current = { texte, champ: champ && champ !== texte ? champ : null };
  }, []);

  const surSourceProjet = useCallback((s) => {
    setSurvolSource({ ...s, ancre: s.el.getBoundingClientRect(), cadre: zoneApercu.current?.getBoundingClientRect() });
  }, []);

  // ⌘Z et ⇧⌘Z hors d'un champ de saisie : la page et les gestes d'AK.
  useEffect(() => {
    if (!isDialogOpen) return undefined;
    const clavier = (e) => {
      // ⌘S : Enregistrer, comme le bouton (une version se pose).
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s" && editingProject?.id) { e.preventDefault(); enregistrerVersion(); return; }
      const el = document.activeElement;
      if (el?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el?.tagName)) return;
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      e.preventDefault();
      if (e.shiftKey) refaireDerniereModification(); else annulerDerniereModification();
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  });

  // Le chat à gauche, le projet à droite. Comme le mode IA d'un dossier (18 oct. 2026, Jules) : la barre de
  // navigation reste à gauche, repliée en rail (Layout), et le fond Halo reste ; la page ne défile pas.
  useEffect(() => {
    if (!scindeProjet) return undefined;
    document.documentElement.classList.add("k-sans-defilement", "k-sans-ak");
    window.dispatchEvent(new CustomEvent("klocka:replier-barre", { detail: { replier: true } }));
    window.scrollTo(0, 0);
    return () => {
      document.documentElement.classList.remove("k-sans-defilement", "k-sans-ak");
      window.dispatchEvent(new CustomEvent("klocka:replier-barre", { detail: { replier: false } }));
    };
  }, [scindeProjet]);
  // Les réglages du chat, ceux du mode IA d'un dossier : sources « Auto » ou choisies, panneau au-dessus de la saisie.
  const [chatOuvert, setChatOuvert] = useState(false);
  // Le chat replié à l'arrivée (13 nov. 2026, Jules, après une collègue qui le poussait au bord à chaque projet) : comme
  // l'Analyse depuis le 12 nov., le projet prend toute la largeur ; l'icône en tête de la barre le rouvre, la
  // conversation reste montée. Un point menthe sur l'icône quand l'assistant a des questions sur le projet rentré.
  const [chatReduit, setChatReduit] = useState(true);
  // L'entrée IA de la barre au Projet aussi (2 déc. 2026, Jules : « dans la partie Projet, garde IA dans la barre de nav ») :
  // elle ouvre et ferme l'assistant du projet, à gauche, comme dans le dossier.
  useEffect(() => {
    if (barreProjet) publierBarre({ ia: scindeProjet, iaOuverte: scindeProjet && !chatReduit });
  }, [barreProjet, scindeProjet, chatReduit]);
  const [sourcesChat, setSourcesChat] = useState([]);
  const [sourcesOuvert, setSourcesOuvert] = useState(false);
  const reglagesChat = useMemo(() => ({
    sources: sourcesChat, sortie: null, sourcesOuvert,
    onOuvrirSources: () => setSourcesOuvert((o) => !o), competence: null, eteintes: [], choisirCompetence: () => {},
    panneau: <PanneauSources sources={sourcesChat} onChange={setSourcesChat} />,
  }), [sourcesChat, sourcesOuvert]);
  const CLE_LARGEUR = "klocka.projets.largeur-chat";
  const bornerChat = (l) => Math.round(Math.min(Math.max(l, 300), Math.max(320, (typeof window !== "undefined" ? window.innerWidth : 1600) - 560)));
  const tirerChat = (e) => {
    e.preventDefault();
    setTireChat(true);
    let derniere = largeurChat;
    const bouger = (ev) => { derniere = bornerChat(ev.clientX); setLargeurChat(derniere); };
    const lacher = () => {
      setTireChat(false);
      try { localStorage.setItem(CLE_LARGEUR, String(derniere)); } catch { /* navigation privée */ }
      window.removeEventListener("pointermove", bouger);
      window.removeEventListener("pointerup", lacher);
    };
    window.addEventListener("pointermove", bouger);
    window.addEventListener("pointerup", lacher);
  };

  // Les photos et les pièces ajoutées depuis la page (bouton Photos, onglet
  // Documents) : la page les montre tout de suite, sans attendre l'enregistrement.
  useEffect(() => {
    if (isDialogOpen && editingProject) rafraichirApercu(formData);
    // Seules ces trois listes déclenchent ; le reste passe par modifierChamp.
  }, [formData.photos, formData.fichiers_projet, formData.groupes_documents, formData.docs_checklist]);

  // `source` : instantané complet du formulaire. Les modifications faites sur la
  // page passent le leur, sinon on fusionnerait sur un état déjà périmé et
  // l'enregistrement repartirait avec l'ancienne valeur.
  // `discret` : pas de notification (édition sur place, assistant, annulation).
  const handleSubmit = async (overrides = {}, { source = null, discret = false } = {}) => {
    const currentFormData = source || { ...formData, ...overrides };
    if (!currentFormData.titre) {
      toast.error("Veuillez remplir au minimum le titre du projet");
      return;
    }
    if (!currentFormData.admin_principal && !editingProject) {
      setShowAdminPicker(true);
      return;
    }

    try {
      const data = construireDonnees(currentFormData);


      if (editingProject) {
        const maj = await updateProjectMutation.mutateAsync({ id: editingProject.id, data });
        dernierEnvoye.current = { id: editingProject.id, valeurs: JSON.parse(JSON.stringify(data)) };
        setEditingProject({ ...editingProject, ...data, ...(maj || {}) });
        if (!discret) toast.success("Projet enregistré", { duration: 1800 });
      } else {
        const newProject = await createProjectMutation.mutateAsync(data);
        if (!discret) toast.success("Projet créé", { duration: 1800 });
        setEditingProject(newProject);
      }

      // Plus de mail « Un nouveau projet vous a été attribué » (5 oct. 2026) : le client le voit dans son espace.
      setFormData(currentFormData);
      rafraichirApercu(currentFormData);
      setEnregistreLe(new Date());
      setModifieDepuis(false);

    } catch (error) {
      toast.error("Erreur lors de l'enregistrement", { description: error.message || "Une erreur est survenue" });
    }
  };

  // Les onglets du panneau, dans l'ordre de la page projet : on regarde une
  // partie à gauche, on trouve ses champs à la même place à droite.
  const editorTabs = [
    { value: "general", label: "Général" },
    { value: "marche", label: "Marché" },
    { value: "informations", label: "Bien" },
    { value: "locataire", label: "Locataire" },
    { value: "bail", label: "Analyse du bail" },
    { value: "copropriete", label: "Copropriété" },
    { value: "docs_projet", label: "Documents" },
    { value: "images", label: "Images" },
    { value: "simulateur", label: "Simulateur" },
  ];
  // Onglets de la page projet, dans l'ordre de la barre.
  const ONGLETS_PAGE = [
    { value: "marche", label: "Marché" },
    { value: "bien", label: "Bien" }, { value: "locataire", label: "Locataire" },
    { value: "bail", label: "Analyse du bail" }, { value: "copropriete", label: "Copropriété" },
    { value: "documents_projet", label: "Documents" },
  ];
  // Un projet qu'on vient de créer montre déjà sa page, cartes vides, à
  // remplir au clic : plus de phrase d'attente à la place de l'aperçu.
  const projetVierge = () => {
    try { return { ...construireDonnees(formData), id: "apercu" }; } catch { return null; }
  };
  const projetAffiche = apercuProjet || editingProject || projetVierge();

  if (isDialogOpen) {
    const goToProjectsList = () => { envoyerRef.current?.(); setIsDialogOpen(false); resetForm(); navigate(createPageUrl("AdminProjets")); };
    // Le mode présentation (8 déc. 2026, Jules) : la dernière retouche part d'abord, puis l'onglet devient celui d'un client.
    const lancerPresentation = async () => {
      const id = editingProject?.id;
      if (!id || (modifieDepuis && !(await envoyerRef.current?.()))) return;
      presenter(id, `${createPageUrl("ProjetDetail")}?id=${id}`, `${createPageUrl("AdminProjets")}?id=${id}`);
    };
    const isSaving = createProjectMutation.isPending || updateProjectMutation.isPending;
    // Le dossier de pré-analyse dont ce projet est issu, s'il y en a un.
    const dossierLie = editingProject?.deal_id || formData.deal_id || null;
    const BOUTON = "inline-flex items-center gap-2 rounded-full border border-trait bg-surface-pleine px-4 py-2 text-[13.5px] text-encre hover:border-bord-vif transition-colors max-md:px-3 max-md:py-1.5 max-md:text-[13px]";
    const FLECHE = "inline-flex items-center justify-center w-9 h-9 rounded-full border border-bord-doux text-craie hover:text-encre hover:border-bord-vif transition-colors disabled:opacity-30 disabled:cursor-not-allowed";
    const statutAuto = !editingProject ? null
      : modifieDepuis ? "Enregistrement…"
        : travailAK.enCours ? "L'assistant travaille, la page reste libre"
        : enregistreLe ? `Enregistré automatiquement à ${enregistreLe.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`
          : "Enregistré automatiquement";
    // 44 px, la hauteur de la recherche des en-têtes (5 déc. 2026, Jules).
    const ICONE = "k-btn k-btn--verre k-btn--rond text-encre disabled:opacity-30";
    const changerOnglet = (o) => { setOngletPage(o); const f = FORM_PAR_ONGLET[o]; if (f) setActiveTab(f); };
    // Le modèle de la page éditeur (28 oct. 2026, Jules) : en écran scindé, la barre du haut du document est celle de
    // tous les éditeurs (BarreEditeur) : le nom et l'état d'enregistrement, puis Éditeur / Lecture / Sources, puis
    // Annuler, Rétablir, l'aperçu client, Enregistrer et « … ». Dessous, dans la page qui défile, le lien retour et
    // les onglets soulignés.
    // Sur la ligne de « Voir comme un client », à la hauteur de ses pilules, 32 px (29 déc. 2026, Jules).
    const actionsProjet = (
      <div className="flex flex-none items-center gap-1.5 [&_.k-btn]:!h-8 [&_.k-btn]:!w-8 [&_.k-btn]:!p-0">
        <button type="button" onClick={annulerDerniereModification} disabled={!historique.length} aria-label="Annuler" title="Annuler (⌘Z), une retouche d'AK comprise" className={ICONE}><Annuler className="h-4 w-4" /></button>
        <button type="button" onClick={refaireDerniereModification} disabled={!refaits.length} aria-label="Rétablir" title="Rétablir (⇧⌘Z)" className={ICONE}><Redo2 className="h-4 w-4" /></button>
        {/* L'œil a laissé sa place à « Voir comme un client », à droite de « Tous les projets » (26 nov. 2026, Jules). */}
        {/* Le lien public, qui s'ouvre sans connexion : le créer, le copier, le couper (25 nov. 2026, Jules). */}
        <LienPublic projectId={editingProject.id} />
        {/* Plus de bouton Enregistrer (11 nov. 2026, Jules : « à quoi ça sert s'il est enregistré automatiquement ») : le projet
            s'enregistre seul, l'état le dit ; garder une version passe dans le « … ». */}
        <div ref={zoneMenuProjet} className="relative">
          <button type="button" onClick={() => setMenuProjet((x) => !x)} aria-expanded={menuProjet} aria-label="Plus d'actions" title="Les versions, le dossier"
            className="k-btn k-btn--verre k-btn--rond text-encre">
            <MoreHorizontal className="h-4 w-4" />
          </button>
          {menuProjet && (
            <div className="absolute right-0 top-[calc(100%+6px)] z-30 min-w-[230px] rounded-[14px] border border-trait bg-surface-pleine py-1.5 shadow-[0_18px_40px_rgb(0_0_0/0.14)]">
              {[
                [Save, enregistrement ? "Version en cours…" : "Garder une version", () => { setMenuProjet(false); enregistrerVersion(); }],
                [History, "Historique des versions", ouvrirVersions],
                ...(dossierLie ? [[FolderSearch, "Ouvrir le dossier", () => { setMenuProjet(false); navigate(`${createPageUrl("Analyse")}?deal_id=${dossierLie}`); }]] : []),
              ].map(([Icone, mot, faire]) => (
                <button key={mot} type="button" onClick={faire} className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-[13px] text-encre hover:bg-encre/[0.04]" style={{ background: "transparent" }}>
                  <Icone className="h-3.5 w-3.5 text-ardoise" />{mot}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
    const ongletsProjet = (className) => (
      <Onglets taille="page" className={className} items={ONGLETS_PAGE.map((o) => ({ cle: o.value, titre: o.label }))}
        valeur={ongletPage === "images" ? null : ongletPage} onChange={changerOnglet} />
    );
    const pageAvecOnglets = ongletPage !== "images" && !!projetAffiche;
    const barreProjet = (
      <div>
        {/* Le retour reste ici : la barre du chat n'apparaît qu'une fois la conversation lancée. À droite, sur la même ligne,
            « Voir comme un client » (26 nov. 2026, Jules) : un clic bascule la page en lecture, sans nouvelle fenêtre ;
            Cmd (ou Ctrl) + clic l'ouvre dans un nouvel onglet ; en lecture, « Revenir à l'édition ». En pilule, un peu en retrait
            du bord droit (Jules, même jour). */}
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={goToProjectsList} className="flex flex-none items-center gap-1.5 text-xs text-ardoise transition-colors hover:text-encre max-md:min-h-[36px]" style={{ background: "transparent" }}>
            <ArrowLeft className="h-3.5 w-3.5" /> Tous les projets
          </button>
          {editingProject?.id && (
          <div className="mr-10 flex flex-none items-center gap-2 max-md:mr-0">
          {/* « Assigner à un client », à gauche de « Voir comme un client » (26 nov. 2026, Jules) : il a quitté le « … ». */}
          {vueProjet !== "lecture" && (
            <button type="button" onClick={() => setAssignerOuvert(true)} className="inline-flex h-8 flex-none items-center gap-1.5 rounded-full border border-trait px-3.5 text-[13px] text-craie transition-colors hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>
              <UserPlus className="h-3.5 w-3.5" /> Assigner à un client
            </button>
          )}
          {vueProjet === "lecture" ? (
            <button type="button" onClick={() => setVueProjet("edition")} className="inline-flex h-8 flex-none items-center gap-1.5 rounded-full border border-trait px-3.5 text-[13px] text-craie no-underline transition-colors hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>
              <Pencil className="h-3.5 w-3.5" /> Revenir à l'édition
            </button>
          ) : (
            <a href={`${createPageUrl("ProjetDetail")}?id=${editingProject.id}`} target="_blank" rel="noopener noreferrer"
              onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) return; e.preventDefault(); setVueProjet("lecture"); }}
              title="Voir la page telle que le client la verra (Cmd + clic : dans un nouvel onglet)"
              className="inline-flex h-8 flex-none items-center gap-1.5 rounded-full border border-trait px-3.5 text-[13px] text-craie no-underline transition-colors hover:border-bord-vif hover:text-encre">
              <Eye className="h-3.5 w-3.5" /> Voir comme un client
            </a>
          )}
          <button type="button" onClick={lancerPresentation} title="L'application telle qu'un client la voit, avec ce seul projet"
            className="inline-flex h-8 flex-none items-center gap-1.5 rounded-full border border-trait px-3.5 text-[13px] text-craie transition-colors hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>
            <Presentation className="h-3.5 w-3.5" /> Mode présentation
          </button>
          {actionsProjet}
          </div>
          )}
        </div>
        {/* Sur la page du projet, les onglets passent sous « Simulateur complet » (30 oct. 2026, Jules) ; ailleurs
            (photos), ils restent ici. */}
        {!pageAvecOnglets && ongletsProjet("mt-5")}
        {/* Plus de bloc « Modifié pour le client, différent de l'analyse » (30 nov. 2026, Jules : « ne mets pas ce truc »). */}
      </div>
    );
    // Le panneau de l'élément cliqué en Éditeur : son design, gardé sur le projet (styles[nom du champ]).
    const surStyleElement = (cible, st) => {
      const tous = { ...(formData.styles || editingProject?.styles || {}) };
      if (st) tous[cible] = st; else delete tous[cible];
      modifierChamp("styles", tous, true);
    };
    const tailleElement = (cible) => {
      const el = typeof document !== "undefined" ? zoneApercu.current?.querySelector(`[data-champ="${CSS.escape(cible)}"]`) : null;
      return el ? Math.round(parseFloat(getComputedStyle(el).fontSize) * 0.75 * 2) / 2 : null;
    };
    const peutMettreEnForme = vueProjet === "edition" && elementChoisi && !champsOuverts && !telephone;
    const panneauElement = peutMettreEnForme && formeOuverte ? (
      <PanneauEditeur key={elementChoisi.cible} titre={elementChoisi.texte || "Élément"}
        sousTitre={elementChoisi.genre === "texte" ? "Texte de la page" : "Valeur de la page"} onFermer={() => setFormeOuverte(false)}>
        <p className="m-0 mb-4 text-[12.5px] leading-[1.5] text-ardoise">La valeur se modifie sur la page. Le design s'applique partout où la page la montre, pour le client aussi.</p>
        <GroupePanneau titre="Design">
          <div style={COULEURS_DOC_PROJET}>
            <ReglagesDesign style={(formData.styles || {})[elementChoisi.cible]} taille={tailleElement(elementChoisi.cible)} onStyle={(st) => surStyleElement(elementChoisi.cible, st)} />
          </div>
        </GroupePanneau>
      </PanneauEditeur>
    ) : null;
    const editeur = (
      <div className={`${telephone || scindeProjet ? "h-full" : "h-screen"} flex flex-col text-encre overflow-hidden`}>
        {/* Le titre du projet, puis les actions : au-dessus des deux colonnes. En écran scindé, la barre des éditeurs. */}
        {/* En écran scindé, plus de barre du haut (le nom du projet, l'assistant) : la page commence à la ligne de « Tous les
            projets » (29 déc. 2026, Jules : « enlève toute la ligne au-dessus »). L'assistant s'ouvre depuis la page (onIA). */}
        {scindeProjet ? null : (
        <div className="flex-shrink-0 px-8 max-md:px-4 pt-6 max-md:pt-3 pb-4 max-md:pb-3 border-b border-trait">
          <div className="flex items-start gap-5 max-md:gap-3">
            <h1
              className="flex-1 min-w-0 m-0 text-[26px] max-md:text-[22px] font-normal tracking-[-.02em] leading-[1.15] text-encre"
              style={{ textWrap: "pretty" }}
            >
              {formData.titre || "Nouveau projet"}
            </h1>
            {editingProject?.id && (
              <button
                onClick={() => window.open(`${createPageUrl("ProjetDetail")}?id=${editingProject.id}`, "_blank")}
                aria-label="Ouvrir la page telle que le client la verra" title="Ouvrir la page telle que le client la verra"
                className="flex-shrink-0 w-[34px] h-[34px] rounded-full border border-trait bg-surface-pleine text-ardoise hover:text-encre hover:border-bord-vif transition-colors inline-flex items-center justify-center"
              >
                <Eye className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="mt-4 max-md:mt-3 flex flex-wrap items-center gap-2">
            <button onClick={goToProjectsList} className={BOUTON}>Retour aux projets</button>
            {dossierLie && (
              <button onClick={() => navigate(`${createPageUrl("Analyse")}?deal_id=${dossierLie}`)} className={BOUTON}>
                Retour au dossier
              </button>
            )}
            <button onClick={() => setAssignerOuvert(true)} className={BOUTON}>Assigner à un client</button>
            {editingProject?.id && <button onClick={lancerPresentation} className={BOUTON}>Mode présentation</button>}
            {/* Au téléphone, une seule colonne à la fois : ce bouton passe de la page aux champs. */}
            <button onClick={() => setChampsOuverts((x) => !x)} aria-pressed={champsOuverts} className={BOUTON}>
              <span className="max-md:hidden">{champsOuverts ? "Masquer les champs" : "Tous les champs"}</span>
              <span className="md:hidden">{champsOuverts ? "Voir la page" : "Les champs"}</span>
            </button>
            {!editingProject && <button
              onClick={() => handleSubmit()}
              disabled={!formData.titre || isSaving}
              className="inline-flex items-center gap-2 rounded-full px-5 py-2 text-[13.5px] text-sur-menthe bg-menthe hover:bg-menthe-survol transition-colors disabled:opacity-40 disabled:cursor-not-allowed max-md:px-4 max-md:py-1.5 max-md:text-[13px]"
            >
              {isSaving ? <><Loader2 className="w-4 h-4 animate-spin" />Enregistrement…</> : "Enregistrer"}
            </button>}

            <div className="ml-auto flex items-center gap-2">
              {editingProject?.id && <ModesEditeur mode={vueProjet} onMode={setVueProjet} />}
              <span className="text-[11px] max-lg:hidden" title="État de l'enregistrement">
                {statutAuto
                  ? <span className="text-brume">{statutAuto}</span>
                  : modifieDepuis
                  ? <span className="text-menthe">Modifications non enregistrées</span>
                  : enregistreLe
                    ? <span className="text-brume">Enregistré à {enregistreLe.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}</span>
                    : null}
              </span>
              <button
                onClick={annulerDerniereModification}
                disabled={!historique.length}
                aria-label={historique.length ? "Revenir à l'état précédent" : "Rien à annuler"} title={historique.length ? "Revenir à l'état précédent" : "Rien à annuler"}
                className={FLECHE}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
              <button
                onClick={refaireDerniereModification}
                disabled={!refaits.length}
                aria-label={refaits.length ? "Refaire ce qui vient d'être annulé" : "Rien à refaire"} title={refaits.length ? "Refaire ce qui vient d'être annulé" : "Rien à refaire"}
                className={FLECHE}
              >
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
        )}

        <DialogueAssignerClient
          ouvert={assignerOuvert}
          onClose={() => setAssignerOuvert(false)}
          users={users}
          formData={formData}
          onValider={(champs) => {
            // Enregistré tout de suite : c'est handleSubmit qui prévient les
            // nouveaux assignés, comme depuis le panneau.
            setFormData((f) => ({ ...f, ...champs }));
            handleSubmit(champs);
          }}
        />

        {/* Deux colonnes : à gauche la page telle que le client la verra, à
            droite les champs. Les valeurs restent éditables au clic à gauche. */}
        <div className={`flex-1 min-h-0 grid ${champsOuverts ? "grid-cols-[minmax(0,1.6fr)_minmax(300px,0.9fr)] max-md:grid-rows-[minmax(0,1fr)]" : "grid-cols-1"} max-lg:grid-cols-1 max-lg:overflow-y-auto overscroll-contain`}>
        {/* Le document, puis à sa droite le panneau de l'élément choisi (mode Éditeur). */}
        <div className={`flex min-h-0 min-w-0 ${champsOuverts ? "max-md:hidden" : ""}`}>
        <div ref={zoneApercu} onPointerDownCapture={noterDesigne} className="relative min-h-0 min-w-0 flex-1">
        <div className="h-full min-h-0 overflow-y-auto max-lg:overflow-visible" onScroll={() => survolSource && setSurvolSource(null)}>
          {/* Le même écart sous la ligne de la barre et au-dessus de la photo (26 nov. 2026, Jules : « égal entre la petite
              ligne et la photo »). */}
          {/* Remontée (26 nov. 2026, Jules : « trop d'espace entre le titre et Tous les projets, l'image ») : la ligne colle au
              haut de la zone qui défile, 26 px sous le titre ; plus haut, la zone coupait le haut des boutons
              (« Revenir à l'édition », même jour). */}
          {/* 20 px entre la ligne et la photo (1er déc. 2026, Jules : « trop collé à l'image, toute cette ligne »). */}
          {scindeProjet && <div className="px-8 pb-5 pt-5">{barreProjet}</div>}
          {ongletPage === "images" ? (
            <GaleriePhotos photos={formData.photos || []} />
          ) : projetAffiche ? (
            <div className={scindeProjet ? "px-8" : ""}>
            <ProjetContent
              // Les onglets partent avec la page au défilement (26 nov. 2026, Jules) : l'éditeur est l'étape Projet du dossier.
              ongletsCollants={false}
              sansBarreOnglets={scindeProjet}
              project={projetAffiche}
              isAdmin={false}
              showAsClient
              ongletDemande={ongletPage}
              onOngletChange={(o) => { setOngletPage(o); const f = FORM_PAR_ONGLET[o]; if (f) setActiveTab(f); }}
              modeEdition={vueProjet === "edition"}
              onChamp={vueProjet === "edition" ? modifierChamp : null}
              sources={vueProjet === "sources" ? sourcesProjet || {} : null}
              onSource={vueProjet === "sources" ? surSourceProjet : null}
              elementChoisi={elementChoisi?.cible || null}
              onElement={setElementChoisi}
              // Plus d'onglet Simulateur : le bouton « Simulateur complet » l'ouvre dans la page (14 nov. 2026, Jules).
              simulateurDansLaPage
              panneauSimulateur={
                // Le même simulateur que la Pré-analyse et la page Simulateur (11 nov. 2026, Jules : « tous les simulateurs
                // pareils ; plus de simulateur public ») : ses chiffres viennent des champs du projet et y retournent, une
                // seconde après la dernière retouche ; le projet s'enregistre ensuite seul, comme le reste.
                // Au-dessus, le panneau de tous les champs du simulateur (13 nov. 2026, Jules : « un panneau où on modifie
                // vraiment tous les champs, puis Enregistrer ; dans le projet, le simulateur montre nos paramètres ») :
                // les deux écrivent dans les mêmes champs du projet, l'un suit l'autre.
                <div className="space-y-4">
                  <section className={`${VERRE} overflow-hidden`}>
                    <div className="flex min-h-[52px] flex-wrap items-center justify-between gap-3 border-b border-trait px-4 py-2">
                      <button type="button" onClick={() => setParametresOuverts((o) => !o)} className="inline-flex items-center gap-2 text-[16px] text-encre" style={{ background: "transparent" }}>
                        <ChevronDown className={`h-4 w-4 text-brume transition-transform ${parametresOuverts ? "" : "-rotate-90"}`} />Paramètres du simulateur
                      </button>
                      <button type="button" onClick={() => (editingProject ? enregistrerVersion() : handleSubmit())} disabled={editingProject ? enregistrement : (!formData.titre || isSaving)}
                        className="inline-flex h-9 items-center gap-2 rounded-full bg-menthe px-4 text-[13px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-40">
                        {(editingProject ? enregistrement : isSaving) && <Loader2 className="h-3.5 w-3.5 animate-spin" />}Enregistrer
                      </button>
                    </div>
                    {parametresOuverts && <div className="p-4"><ProjectFormSimulateurTab colonnes formData={formData} setFormData={setFormDataSaisi} travauxList={travauxList} setTravauxList={setTravauxListSaisi} /></div>}
                  </section>
                  <SimulateurDossier reglagesOuverts parametres={parametresDuProjet(formData, travauxList)}
                    onChange={(corps) => { const { champs, travaux } = champsDuSimulateur(corps); setFormDataSaisi((f) => ({ ...f, ...champs })); if (travaux) setTravauxListSaisi(travaux); }} />
                </div>
              }
              onPhotos={() => { setPhotosBrouillon([...(formData.photos || [])]); setPhotosOuvertes(true); }}
              onIA={scindeProjet ? () => setChatReduit((r) => !r) : null} iaOuverte={!chatReduit}
              editeurDocuments={!champsOuverts && vueProjet === "edition" && (
                // Sans cadre autour (11 nov. 2026, Jules) : la zone de dépôt a le sien.
                <ProjectFormDocumentsTab formData={formData} setFormData={setFormDataSaisi} />
              )}
            />
            </div>
          ) : (
            <div className="flex items-center justify-center h-full">
              <p className="text-brume text-sm max-w-sm text-center px-6">
                Renseignez le projet à droite, puis appuyez sur Entrée ou Enregistrer : la page telle que le client la verra apparaîtra ici.
              </p>
            </div>
          )}
        </div>
        {vueProjet === "sources" && survolSource?.source && survolSource.cadre && (
          <FicheSource source={survolSource.source} ancre={survolSource.ancre} cadre={survolSource.cadre} />
        )}
        {peutMettreEnForme && !formeOuverte && (
          <button type="button" onClick={() => setFormeOuverte(true)} title={`Mettre en forme « ${elementChoisi.texte || "l'élément"} »`}
            className="absolute bottom-5 right-5 z-30 inline-flex h-9 items-center gap-2 rounded-full border border-bord-doux bg-surface-pleine px-3.5 text-[13px] text-craie shadow-[0_8px_24px_rgb(0_0_0/0.18)] transition-colors hover:border-bord-vif hover:text-encre">
            <span className="font-serif text-[15px] leading-none">Aa</span> Mettre en forme
          </button>
        )}
        </div>
        {panneauElement}
        </div>

        {/* Les photos, depuis le bouton du hero. */}
        <Dialog open={photosOuvertes} onOpenChange={setPhotosOuvertes}>
          <DialogContent className="flex max-h-[86vh] max-w-[860px] flex-col border-bord-vif bg-fond">
            <DialogHeader>
              <DialogTitle>Photos du projet</DialogTitle>
              <p className="m-0 text-[13px] text-ardoise">Glissez une photo pour la déplacer : la première est celle du haut de la page.</p>
            </DialogHeader>
            <div className="k-sobre min-h-0 flex-1 overflow-y-auto">
              <ProjectFormImagesTab formData={{ photos: photosBrouillon }}
                setFormData={(x) => setPhotosBrouillon((b) => (typeof x === "function" ? x({ photos: b }) : x).photos || [])} />
            </div>
            <div className="flex flex-none items-center justify-end gap-2 border-t border-trait pt-4">
              <button type="button" onClick={() => setPhotosOuvertes(false)} className="inline-flex h-9 items-center rounded-full border border-bord-doux px-4 text-[13px] text-craie hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>Annuler</button>
              <button type="button" onClick={() => { modifierChamp("photos", photosBrouillon, true); setPhotosOuvertes(false); toast.success("Photos enregistrées", { duration: 1800 }); }}
                disabled={JSON.stringify(photosBrouillon) === JSON.stringify(formData.photos || [])}
                className="inline-flex h-9 items-center rounded-full bg-menthe px-4 text-[13px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-40">Enregistrer</button>
            </div>
          </DialogContent>
        </Dialog>

        {/* L'historique des versions : chaque Enregistrer en pose une ; une restauration garde l'état qu'elle remplace. */}
        <Dialog open={versionsOuvertes} onOpenChange={setVersionsOuvertes}>
          <DialogContent className="flex max-h-[80vh] max-w-[560px] flex-col border-bord-vif bg-fond">
            <DialogHeader>
              <DialogTitle>Historique des versions</DialogTitle>
              <p className="m-0 text-[13px] text-ardoise">Une version se pose à chaque clic sur Enregistrer. Entre deux, l'éditeur enregistre seul, champ par champ.</p>
            </DialogHeader>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {versions == null ? (
                <Chargement />
              ) : !versions.length ? (
                <p className="m-0 py-10 text-center text-[13.5px] text-brume">Aucune version encore : cliquez sur Enregistrer pour en poser une.</p>
              ) : (
                <div className="border-y border-trait">
                  {versions.map((v) => (
                    <div key={v.id} className="flex items-center gap-4 border-t border-trait py-3 first:border-t-0">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14px] text-encre">{new Date(v.le).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}</span>
                        <span className="mt-0.5 block truncate text-[12.5px] text-ardoise">{[v.nom, v.par ? String(v.par).split("@")[0] : null].filter(Boolean).join(" · ")}</span>
                      </span>
                      <button type="button" onClick={() => { if (window.confirm("Remettre le projet dans cet état ? L'état actuel reste dans l'historique.")) restaurer(v); }}
                        className="inline-flex h-8 flex-none items-center rounded-full border border-bord-doux px-3 text-[12.5px] text-craie hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>Restaurer</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>

        {champsOuverts && <aside
          className="k-sobre min-h-0 flex flex-col border-l border-trait max-lg:border-l-0 max-lg:border-t max-lg:min-h-[60vh] max-md:min-h-0 max-md:border-t-0"
          onInput={() => setModifieDepuis(true)}
          onKeyDown={(e) => { if (e.key === "Enter" && e.target?.tagName !== "TEXTAREA" && e.target?.tagName !== "BUTTON") rafraichirApercu(formData); }}
        >
          {/* À côté du chat, le panneau monte jusqu'en haut de l'écran : ses onglets laissent la place de la cloche et de
              l'icône d'appel, fixées en haut à droite (21 oct. 2026, Jules : elles les recouvraient). */}
          <div className={`flex gap-1.5 px-[18px] pt-4 pb-2.5 overflow-x-auto flex-shrink-0 max-md:px-4 max-md:pt-3 ${scindeProjet ? "md:mr-[124px]" : ""}`}>
            {editorTabs.map((t) => (
              <button key={t.value} onClick={() => { clicDroite.current = true; setActiveTab(t.value); const p = PAGE_PAR_FORM[t.value]; if (p) setOngletPage(p); }}
                className={`flex-shrink-0 px-3.5 py-1.5 rounded-full text-[13px] whitespace-nowrap transition-colors border ${activeTab === t.value ? "bg-encre text-fond border-encre" : "bg-surface-pleine text-craie border-trait hover:text-encre hover:border-bord-vif"}`}>
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-shrink-0 px-[18px] pb-3 flex flex-col gap-3">
            <p className="m-0 mt-1 text-[15px] text-encre">
              {editorTabs.find((t) => t.value === activeTab)?.label || "Modifier"}
            </p>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-[18px] pb-4 max-md:px-4">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              {/* « IA » et « Images » n'ont plus de pastille : les onglets du
                  panneau suivent ceux de la page projet. Leur contenu reste, le
                  jour où on leur redonnera une porte d'entrée. */}
              <TabsContent value="general" className="space-y-3 mt-0">
                <ProjectFormGeneralTab formData={formData} setFormData={setFormDataSaisi} users={users} />
              </TabsContent>

              <TabsContent value="ai-extract" className="space-y-6 mt-0">
                <div className="p-6 bg-surface rounded-none border border-trait">
                  <div className="flex items-center gap-3 mb-4">
                    <div className="w-12 h-12 bg-encre/[0.05] rounded-md flex items-center justify-center">
                      <Brain className="w-6 h-6 text-ardoise" />
                    </div>
                    <div>
                      <h3 className="text-xl text-encre font-light">Création assistée par IA</h3>
                      <p className="text-encre/30 text-sm">Collez du texte ou importez des documents pour remplir automatiquement</p>
                    </div>
                  </div>
                  <div className="space-y-4">
                    <FField label="Importer depuis Google Drive">
                      <div className="flex gap-2">
                        <FInput value={driveSearchAddress} onChange={(e) => setDriveSearchAddress(e.target.value)} placeholder="Ex: 123 rue de la Paix, Paris" className="flex-1" />
                        <Button onClick={handleSearchGoogleDrive} disabled={isSearchingDrive || !driveSearchAddress.trim()} className="bg-encre/[0.06] border border-bord-doux hover:bg-encre/[0.1] text-encre flex-shrink-0">
                          {isSearchingDrive ? <Loader2 className="w-4 h-4 animate-spin" /> : <><FolderSearch className="w-4 h-4 mr-2" />Chercher</>}
                        </Button>
                      </div>
                    </FField>
                    <FField label="Collez ici les informations du projet">
                      <FTextarea value={aiFullText} onChange={(e) => setAiFullText(e.target.value)} rows={10} placeholder="Collez ici le texte du bail, les informations de l'annonce, etc." className="min-h-[200px]" />
                    </FField>
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <FField className="flex-1">
                          <FInput value={newAiDocUrl} onChange={(e) => setNewAiDocUrl(e.target.value)} placeholder="Ou ajoutez une URL de document : https://exemple.com/document.pdf" />
                        </FField>
                        <Button onClick={() => { if (newAiDocUrl.trim()) { setAiDocuments([...aiDocuments, convertGoogleDriveUrl(newAiDocUrl.trim())]); setNewAiDocUrl(""); } }} className="bg-encre/[0.06] border border-bord-doux hover:bg-encre/[0.1] h-[52px] flex-shrink-0"><Plus className="w-4 h-4" /></Button>
                      </div>
                      {aiDocuments.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-2">
                          {aiDocuments.map((url, idx) => (
                            <div key={idx} className="flex items-center gap-2 bg-encre/[0.03] text-encre/60 px-3 py-1.5 rounded-lg text-sm border border-trait">
                              <FileText className="w-4 h-4" /><span>Document {idx + 1}</span>
                              <button onClick={() => setAiDocuments(aiDocuments.filter((_, i) => i !== idx))} className="text-red-400 hover:text-red-300"><X className="w-3 h-3" /></button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                    <button onClick={handleFullAIGeneration} disabled={isGeneratingAI || (!aiFullText && aiDocuments.length === 0)} className="w-full h-12 bg-encre/[0.06] border border-bord-doux hover:bg-encre/[0.1] text-encre rounded-md transition-all text-sm font-medium disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2">
                      {isGeneratingAI ? <><Loader2 className="w-4 h-4 animate-spin" />Analyse en cours...</> : <><Sparkles className="w-4 h-4 text-ardoise" />Extraire les informations avec l'IA</>}
                    </button>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="informations"><motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}><ProjectFormInfoTab formData={formData} setFormData={setFormDataSaisi} users={users} /></motion.div></TabsContent>

              <TabsContent value="locataire"><motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}><ProjectFormLocataireTab formData={formData} setFormData={setFormDataSaisi} /></motion.div></TabsContent>
              <TabsContent value="bail"><motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}><div className="mt-6"><DatesBailPanneau formData={formData} setFormData={setFormDataSaisi} /><div className="mt-5"><CasesPanneau zone="bail" formData={formData} setFormData={setFormDataSaisi} projetId={editingProject?.id} /></div><AnalyseBailPanneau formData={formData} setFormData={setFormDataSaisi} projetId={editingProject?.id} /></div></motion.div></TabsContent>
              <TabsContent value="copropriete"><motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}><ProjectFormCoproTab formData={formData} setFormData={setFormDataSaisi} projetId={editingProject?.id} /></motion.div></TabsContent>
              <TabsContent value="marche"><motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}><ProjectFormMarcheTab formData={formData} setFormData={setFormDataSaisi} projetId={editingProject?.id} /></motion.div></TabsContent>
              <TabsContent value="docs_projet"><motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}><ProjectFormDocumentsTab formData={formData} setFormData={setFormDataSaisi} /></motion.div></TabsContent>
              <TabsContent value="images"><motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}><ProjectFormImagesTab formData={formData} setFormData={setFormDataSaisi} /></motion.div></TabsContent>
              <TabsContent value="simulateur"><motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}><SimulateurDossier reglagesOuverts compact parametres={parametresDuProjet(formData, travauxList)} onChange={(corps) => { const { champs, travaux } = champsDuSimulateur(corps); setFormDataSaisi((f) => ({ ...f, ...champs })); if (travaux) setTravauxListSaisi(travaux); }} /></motion.div></TabsContent>
            </Tabs>
          </div>
          <div className={`px-[18px] py-2.5 border-t border-trait flex-shrink-0 text-center ${scindeProjet ? "md:pr-[84px]" : ""}`}>
            <span className="text-[12.5px] text-brume">{editingProject ? "La page suit ce que vous tapez ; chaque champ s'enregistre seul." : "La page de gauche suit ce que vous tapez ; rien n'est enregistré avant Enregistrer."}</span>
          </div>
        </aside>}
        </div>
      </div>
    );
    // Au téléphone : plein écran posé sur body, hors du conteneur animé de la
    // page. Il reste au niveau des fenêtres (z-50) pour que celles qu'il ouvre
    // (assigner, photos) passent devant lui, montées après dans le DOM.
    if (telephone) {
      return createPortal(
        <div className="fixed inset-0 z-50 flex flex-col bg-fond pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">{editeur}</div>,
        document.body,
      );
    }
    // Les étapes du dossier, à droite, comme dans l'Analyse (26 nov. 2026, Jules : « dans la modification du projet, la
    // barre de navigation comme dans l'analyse, avec Pré-analyse, Analyse, Projet ») : Projet est l'étape ouverte ; une
    // autre rouvre le dossier sur elle (l'étape et la vue que le dossier relit en arrivant).
    const dealDuProjet = editingProject?.deal_id || null;
    const allerAEtape = (id) => {
      if (id === "projet" || !dealDuProjet) return;
      envoyerRef.current?.();
      // Au format que le dossier relit ({ vue, le }), daté de maintenant pour passer devant la dernière vue de l'équipe,
      // qui est « projet » : écrite en simple texte, elle était ignorée et le dossier renvoyait au projet (1er déc. 2026,
      // Jules : « dès que je clique sur Analyse, je ne peux pas y aller »). `vue=analyse` : un dossier de mandataire
      // s'ouvrirait sinon sur sa conversation.
      try { sessionStorage.setItem(`klocka_vue_${dealDuProjet}`, JSON.stringify({ vue: id, le: new Date().toISOString() })); } catch { /* sans mémoire : le dossier s'ouvre sur son étape */ }
      navigate(`/Dossiers?deal_id=${encodeURIComponent(dealDuProjet)}&vue=analyse`);
    };
    // Une partie de l'Analyse cliquée au Projet : le dossier s'ouvre sur l'Analyse, à cette partie (l'onglet que le dossier
    // relit en arrivant, klocka_grille_analyse). Une analyse K s'ouvre depuis le dossier.
    const allerAPartie = (cle) => {
      if (!cle.startsWith("kdata:")) { try { localStorage.setItem("klocka_grille_analyse", cle); } catch { /* sans mémoire : l'Analyse s'ouvre sur son onglet */ } }
      allerAEtape("analyse");
    };
    // La nouvelle barre du dossier, à l'essai (1er déc. 2026, src/lib/barre-dossier.js) : les étapes à gauche de l'éditeur,
    // comme dans la Pré-analyse et l'Analyse ; le menu de droite ne reste que sur un écran étroit.
    const barreDossier = NOUVELLE_BARRE && !!dealDuProjet;
    const etapeFaite = (id) => ETAPES_MENU.findIndex((x) => x.id === id) < ETAPES_MENU.findIndex((x) => x.id === "projet");
    const etapesDossier = dealDuProjet ? (
      // Le projet existe : la Pré-analyse et l'Analyse sont faites (26 nov. 2026).
      <div className={barreDossier ? "md:hidden" : "contents"}>
        <MenuEtapesDroite items={ETAPES_MENU.map((e) => ({ cle: e.id, titre: e.label, n: e.n, faite: etapeFaite(e.id) }))} valeur="projet" onChange={allerAEtape} />
      </div>
    ) : null;
    // La barre est dessinée par le Layout, qui reste monté du dossier au projet (BarreEtapesDossier) : on lui dit qu'on est
    // au Projet, et ce qu'un clic sur une autre étape doit faire. Elle garde les parties de l'Analyse du dossier.
    // Les gestes se posent ici, sans rendu ; l'étape, elle, est dite par l'effet du haut de la page (barreProjet).
    if (barreDossier) Object.assign(gestesBarre, { onAller: allerAEtape, onPartie: allerAPartie, onIA: scindeProjet ? () => setChatReduit((r) => !r) : null });
    const avecBarre = (contenu) => contenu;
    if (scindeProjet) {
      return (
        <div className={`k-page-presentation k-dossier-ia relative grid h-[100dvh] w-full overflow-hidden text-encre ${tireChat ? "select-none" : ""}`}
          style={{ gridTemplateColumns: `${chatReduit ? 0 : largeurChat}px minmax(0,1fr)`, transition: tireChat ? undefined : "grid-template-columns 520ms cubic-bezier(0.22, 1, 0.36, 1)" }}>
          {/* À gauche, la colonne du mode IA d'un dossier (18 oct. 2026, Jules) : la question au centre, la saisie en bas
              avec « + », les sources et l'historique ; la barre du haut n'apparaît qu'une fois la conversation lancée.
              Repliée, elle reste montée (la conversation est gardée) mais ne se voit ni ne se touche. */}
          <div className={`k-colonne-chat flex h-[100dvh] min-h-0 min-w-0 flex-col overflow-hidden px-5 transition-opacity duration-200 ${chatReduit ? "pointer-events-none opacity-0" : "opacity-100"}`}
            aria-hidden={chatReduit} inert={chatReduit ? "" : undefined}>
            {!chatOuvert && (
              <div className="flex min-h-0 flex-1 flex-col justify-center gap-6 overflow-y-auto py-6">
                <h1 className="k-balayage m-0 text-center font-normal leading-[1.15] tracking-[-0.02em] text-encre" style={{ fontSize: "clamp(22px, 2.1vw, 28px)" }}>Par où commence-t-on ?</h1>
              </div>
            )}
            <div className={chatOuvert ? "min-h-0 w-full flex-1" : "w-full flex-none pb-5"}>
              {!chatOuvert && <Depliant ouvert={sourcesOuvert}><div className="pb-4"><PanneauSources sources={sourcesChat} onChange={setSourcesChat} /></div></Depliant>}
              <ChatDashboard key={editingProject.id} espace="projet" onReponse={surReponseAK} onTravail={setTravailAK}
                onConversation={setChatOuvert} barreApercu={chatOuvert} reglages={reglagesChat}
                contexte={{ projet_id: editingProject.id }} lireEcran={lireEcran}
                // Un projet rentré depuis un dossier : le chat s'ouvre sur ce qui lui manque (30 oct. 2026, Jules).
                ouverture={editingProject.questions_ouverture || null}
                onOuverture={() => base44.entities.Project.update(editingProject.id, { questions_ouverture: null }).catch(() => {})}
                retour={{ libelle: "Tous les projets", onClick: () => { envoyerRef.current?.(); setIsDialogOpen(false); resetForm(); navigate(createPageUrl("AdminProjets")); } }} />
            </div>
          </div>
          {/* Le projet, un écran dans l'écran : une carte posée sur le fond, à côté du chat. */}
          {/* Le projet posé sur le fond, comme un dossier : un simple filet le sépare du chat (18 oct. 2026, maquette de Jules). */}
          <div className={`h-[100dvh] min-h-0 min-w-0 ${chatReduit ? "" : "border-l border-trait"}`}>{avecBarre(editeur)}</div>
          {!chatReduit && <div role="separator" aria-orientation="vertical" aria-label="Largeur du chat" title="Tirer pour élargir ou réduire le chat ; double-clic pour revenir"
            onPointerDown={tirerChat} onDoubleClick={() => { setLargeurChat(420); try { localStorage.removeItem(CLE_LARGEUR); } catch { /* rien */ } }}
            className="group absolute inset-y-0 z-20 flex w-3 cursor-col-resize justify-center" style={{ left: largeurChat - 6 }}>
            <span className={`my-auto h-10 w-[3px] rounded-full transition-colors ${tireChat ? "bg-menthe" : "bg-transparent group-hover:bg-bord-vif"}`} />
          </div>}
          {etapesDossier}
        </div>
      );
    }
    return <>{avecBarre(editeur)}{etapesDossier}</>;
  }

  // --- Rendu de la liste : filtres appliqués une seule fois, réutilisés par le
  // bandeau de chiffres et par la grille.
  // La page reçue est déjà filtrée par le serveur (recherche, statut, archivés).
  const projetsVisibles = etapeVue === "tous" ? projects : projects.filter((p) => (p.statut || "prospect") === etapeVue);
  const groupesProjets = pageDeProjets?.groupes || {};
  const aucunProjet = !pageDeProjets?.nb_projets;
  // Un choix au-dessus des cartes, en pilule : le filtre, le tri.
  const menuListe = (nom, valeur, choisir, options) => (
    <label className={`relative flex h-9 min-w-0 items-center rounded-full bg-ctl ${affichage === "apercu" ? "flex-1" : ""}`}>
      <select value={valeur} onChange={(e) => choisir(e.target.value)} aria-label={nom}
        className="h-9 w-full min-w-0 cursor-pointer appearance-none truncate rounded-full border-0 bg-transparent pl-3.5 pr-8 text-[14px] text-encre outline-none max-md:text-[16px] [&>option]:bg-panel-solid">
        {options.map(([v, mot]) => <option key={v} value={v}>{mot}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-encre" />
    </label>
  );

  return (
    // La page à la maquette Projets (4 déc. 2026, Jules, Klocka-page-projets.html), les marges et l'en-tête de Dossiers ; en
    // deux parties depuis le 7 déc. 2026 (ProjetsApercu) : les cartes à gauche, l'aperçu du projet survolé à droite.
    <div className="relative px-5 pt-6 text-encre md:px-10 md:pt-5">
      <div className="relative mx-auto max-w-[1720px]">
        <header className={`k-entete k-entree flex flex-wrap items-center gap-2.5 ${LIGNE_DOSSIERS}`}>
          <TitreDossiersProjets actif="AdminProjets" />
          <label className="flex h-11 min-w-[220px] flex-[0_1_380px] items-center gap-2.5 rounded-full bg-panel px-[18px] text-ardoise shadow-[inset_0_0_0_1px_var(--k-bord-doux)] backdrop-blur-[18px] max-md:min-w-0 max-md:flex-1">
            <Search className="h-[17px] w-[17px] flex-none" strokeWidth={1.8} />
            <input type="search" value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} placeholder="Rechercher un projet" aria-label="Rechercher un projet"
              className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
          </label>
          <button type="button" onClick={() => { resetForm(); setIsDialogOpen(true); }} className="k-btn k-btn--principal min-w-[156px] !pl-4 !text-[14px] !font-medium max-md:hidden"><Plus className="h-[17px] w-[17px]" strokeWidth={2} />Nouveau projet</button>
          <button type="button" onClick={() => { resetForm(); setIsDialogOpen(true); }} aria-label="Nouveau projet" title="Nouveau projet" className="k-btn k-btn--principal k-btn--rond md:hidden"><Plus className="h-[17px] w-[17px]" strokeWidth={2} /></button>
          <BoutonMicro />
          <BoutonNotes />
          <BoutonProjetsAssignes onOuvrir={(id) => { const p = projects.find((x) => x.id === id); if (p) aJour(handleEdit)(p); else base44.entities.Project.get(id).then((x) => { if (x) handleEdit(x); }).catch(() => {}); }} />
          <span className="-mt-1 flex max-md:hidden"><MenuProfil user={utilisateur} vue="admin" onDeconnexion={() => base44.auth.logout(window.location.origin + "/Connexion")} /></span>
        </header>

        <div data-ancien={ancienne || undefined} className="k-entree mt-10 max-md:mt-6">
          <ProjetsApercu ancienne={ancienne} vue={affichage} projets={projetsVisibles} onFin={() => { if (hasNextPage && !isFetchingNextPage) fetchNextPage(); }}
            entete={(
              <div className={`mb-3 flex items-center gap-2 ${affichage === "apercu" ? "" : "mb-4"}`}>
                {menuListe("Afficher", vueProjets, setVueProjets, [["tous", "Tous"], ["avec", "Avec clients"], ["sans", "Sans client"], ["archives", "Archivés"]].map(([id, mot]) => [id, groupesProjets[id] != null ? `${mot} · ${groupesProjets[id]}` : mot]))}
                {menuListe("Trier les projets", triProjets, setTriProjets, [["recents", "Récents"], ["rendement", "Rendement"], ["prix", "Prix"], ["clients", "Clients possibles"]])}
                {affichage !== "apercu" && <span className="flex-1" />}
                <ChoixVue vue={affichage} onChoisir={choisirAffichage} />
              </div>
            )}
            carte={(project, { ligne = false } = {}) => (
              <AdminProjectCard ligne={ligne} project={project} onEdit={aJour(handleEdit)} onDuplicate={handleDuplicate} onDelete={handleDelete} onArchive={aJour(handleArchive)} onShadow={aJour(handleShadow)} onShadowWithNav={handleShadowWithNav} shadowRecord={getShadowForProject(project.id)} complement={<ClientsCorrespondants
                clients={correspondances?.par_projet?.[project.id]}
                chargement={chargementCorrespondances}
                configure={correspondances?.configure}
                erreur={erreurCorrespondances}
              />} />
            )}
            pied={isFetchingNextPage ? <div className="flex justify-center py-6"><div className="h-5 w-5 animate-spin rounded-full border-2 border-menthe/30 border-t-menthe" /></div> : null}
            vide={<>
          {erreurProjets && (
            <div className="col-span-full border-t border-encre/[0.35] pt-10 pb-16 text-center">
              <Building2 className="w-8 h-8 text-encre/15 mx-auto mb-5" />
              <h2 className="text-[24px] font-light text-encre mb-2">Chargement impossible</h2>
              <p className="text-ardoise text-sm mb-6">
                Les projets n'ont pas pu être récupérés. Vérifiez votre connexion, puis réessayez.
              </p>
              <button onClick={() => rechargerProjets()}
                className="text-[11px] tracking-[0.16em] uppercase text-menthe-clair hover:text-encre transition-colors">
                Réessayer
              </button>
            </div>
          )}

          {chargementProjets && !erreurProjets && (
            <div className="col-span-full pt-16 pb-16 flex justify-center">
              <div className="w-6 h-6 border-2 border-menthe/30 border-t-menthe rounded-full animate-spin" />
            </div>
          )}

          {!chargementProjets && !erreurProjets && projetsVisibles.length === 0 && (
            <div className="col-span-full border-t border-encre/[0.35] pt-10 pb-16 text-center">
              <Building2 className="w-8 h-8 text-encre/15 mx-auto mb-5" />
              <h2 className="text-[24px] font-light text-encre mb-2">
                {aucunProjet ? "Aucun projet" : "Aucun projet ne correspond"}
              </h2>
              <p className="text-ardoise text-sm mb-6">
                {aucunProjet
                  ? "Créez le premier dossier pour commencer."
                  : "Élargissez la recherche ou changez de filtre."}
              </p>
              {aucunProjet ? (
                <button onClick={() => { resetForm(); setIsDialogOpen(true); }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-[11px] tracking-[0.16em] uppercase border border-bord-doux text-encre hover:bg-encre/[0.08] transition-colors">
                  <Plus className="w-4 h-4" /> Créer un projet
                </button>
              ) : (
                <button onClick={() => { setSearchTerm(""); setStatusFilter("all"); setVueProjets("tous"); }}
                  className="text-[11px] tracking-[0.16em] uppercase text-menthe-clair hover:text-encre transition-colors">
                  Réinitialiser les filtres
                </button>
              )}
            </div>
          )}
            </>} />
        </div>

        {/* Shadow Editor Dialog */}
        {shadowProject && <ShadowEditorDialog
          open={shadowDialogOpen}
          onOpenChange={setShadowDialogOpen}
          project={shadowProject}
          shadowRecord={shadowProject ? getShadowForProject(shadowProject.id) : null}
          users={users}
          initialTab={shadowInitialTab}
          initialViewMode={shadowInitialViewMode}
        />}
      </div>
    </div>
  );
}
