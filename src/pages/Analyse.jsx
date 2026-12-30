import Pages from "@/components/ui/Pages";
import { AnimatePresence, motion } from "framer-motion";
import { Depliant, PanneauSources } from "@/components/haka/ReglagesDemande";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { base44 } from "@/api/base44Client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { createPageUrl } from "@/utils";
import MenuProfil from "@/components/MenuProfil";
import { BoutonMicro, BoutonNotes, CLASSE_ICONE } from "@/components/socle/BoutonsEnTete";
import useDupliquerDossier from "@/components/preanalyse/useDupliquerDossier";
import { createPortal } from "react-dom";
import { FileSignature, ArrowLeft, Loader2, Plus, MoreHorizontal, Pencil, ImagePlus, ImageOff, Archive, RotateCcw, Trash2, X, UserRound, Folder, Search, SlidersHorizontal, ChevronDown, MessagesSquare, ArrowRight, PanelLeftClose, PanelLeftOpen, Library, Copy } from "lucide-react";
import { toast } from "@/components/ui/avis";
import { adressePorte, differe } from "@/lib/differe";
import { useAncienne } from "@/lib/liste-ancienne";
import { usePageUtilisable } from "@/lib/page-utilisable";
import { auCalme } from "@/lib/precharger";
import { PoigneeEditeur, useLargeurChat } from "@/components/editeur/Editeur";
import { useFermerAuClicAilleurs } from "@/components/preanalyse/GrilleCriteres";
import { Conversation, Resume } from "@/components/conversations/EspaceConversations";
import { PointNouveau } from "@/components/conversations/DossiersMandataire";
import DecisionMandataire from "@/components/mandataire/DecisionMandataire";
import { useUser } from "@/components/providers/UserProvider";
import { usePersonnalisation } from "@/components/providers/PersonnalisationProvider";
import { CLAIR, themeEffectif } from "@/lib/personnalisation";
import PenseeIA from "@/components/PenseeIA";
import Chargement from "@/components/ui/Chargement";
import { estEcarte, etapeEnCours } from "@/lib/dossiers-architecture";
import { useLettres } from "@/components/preanalyse/ArchitectureDossier";
import TitreDossiersProjets, { LIGNE_DOSSIERS } from "@/components/preanalyse/TitreDossiersProjets";
import CarteChiffresDossier, { ListeDossiers } from "@/components/preanalyse/CarteChiffresDossier";
import ChoixVue from "@/components/socle/ChoixVue";
import DossiersApercu from "@/components/preanalyse/DossiersApercu";
import { EN_APERCU } from "@/lib/apercu";
import { GROUPES, TRIS, compterGroupes, groupeDe, trier } from "@/lib/liste-dossiers";
import { dossiersDemo } from "@/lib/dossiers-demo";
import { ajouterAuBrouillon, champsEnAttente, dossierAvecBrouillon } from "@/lib/brouillon-fiche";
import { VERRE } from "@/lib/verre";
import BarreEtapesDossier from "@/components/preanalyse/BarreEtapesDossier";
import { NOUVELLE_BARRE } from "@/lib/barre-dossier";
import { useEtatBarre } from "@/lib/barre-dossier-etat";

// L'éditeur arrive après la liste (29 déc. 2026, src/lib/differe.jsx), ou avec elle si l'adresse ouvre un dossier.
const DOSSIER_DEMANDE = { urgent: adressePorte("deal_id", "nouveau") };
const WorkflowDeal = differe(() => import("@/components/preanalyse/WorkflowDeal"), DOSSIER_DEMANDE);
const ChatDashboard = differe(() => import("@/components/dashboard/ChatDashboard"), DOSSIER_DEMANDE);

// Dossiers (architecture du 17 oct. 2026) : la liste en trois blocs de cartes,
// À traiter (à toi d'agir, en attente d'un tiers), Pipeline (Tri, Qualification,
// Commercialisation, Transaction) et Écartés (par l'équipe) ; le dossier ouvert suit
// une frise de huit étapes. Les règles sont dans src/lib/dossiers-architecture.js.
// « Nouveau dossier » démarre à la réception ; ?deal_id= rouvre un dossier en cours.

// Les admins proposés à la création d'un dossier.
const ADMINS = ["Jules", "Maxime", "Paul", "Coralie", "Nora"];



export default function Analyse() {
  const queryClient = useQueryClient();
  const [params, setParams] = useSearchParams();
  const dealId = params.get("deal_id");
  useEffect(() => auCalme(() => { WorkflowDeal.precharger(); ChatDashboard.precharger(); }), []);
  const nouveau = params.get("nouveau") === "1";
  // La recherche et le filtre par étape, au-dessus des cartes.
  const [recherche, setRecherche] = useState("");
  // Une fiche glissée n'importe où sur la liste : elle est analysée, et le dossier s'ouvre.
  const [survol, setSurvol] = useState(false);
  const [large, setLarge] = useState(false);
  // Un dossier ouvert (17 oct. 2026, Jules) : la barre latérale s'efface, AK à gauche, le dossier à droite, à toutes les étapes.
  const ecranLarge = useEcranLarge();
  const [vueDossier, setVueDossier] = useState(null);
  const [chatOuvert, setChatOuvert] = useState(false);
  const analyserFiche = useMutation({
    mutationFn: (fichier) => { const form = new FormData(); form.append("fichier", fichier); return base44.request("POST", "/api/preanalyse/analyser", { body: form, isForm: true }); },
    onSuccess: (d) => { toast.success("Fiche analysée"); rafraichirListes(); montrerDeal(d.deal_id); },
    onError: (e) => toast.error(e?.message || "Analyse impossible"),
  });
  const utilisateur = useUser();
  const moi = utilisateur?.email || "";
  // Création d'un dossier nommé : nom + responsables, avant toute analyse.
  const [creationOuverte, setCreationOuverte] = useState(false);
  const [similaires, setSimilaires] = useState(null); // les dossiers au nom proche de celui qu'on crée
  const [nomDossier, setNomDossier] = useState("");
  const [adminsChoisis, setAdminsChoisis] = useState([]);
  const [menuCarte, setMenuCarte] = useState(null); // deal_id du menu ⋯ ouvert
  const [posMenu, setPosMenu] = useState(null); // position du bouton ⋯ ouvert (le menu est posé en fixe sur la page)
  // Changer les responsables d'un dossier : le dossier visé et la sélection en cours.
  const [proprio, setProprio] = useState(null); // { deal_id, titre, choix: [] }

  const [dossier, setDossier] = useState(null);

  // 20 dossiers par page (30 oct. 2026, Jules) : le serveur trie, filtre et ne renvoie que la page ; la recherche part
  // au serveur un quart de seconde après la dernière touche, et ramène à la première page.
  const [page, setPage] = useState(1);
  const [cherche, setCherche] = useState("");
  // Le segmented, le tri et la vue de la refonte (4 déc. 2026) : le groupe et le tri partent au serveur, la vue reste ici.
  const [groupe, setGroupe] = useState("tous");
  const [tri, setTri] = useState(() => { try { return localStorage.getItem("klocka-dossiers-tri") || "activite"; } catch { return "activite"; } });
  // La vue : « apercu » (la liste et l'aperçu côte à côte, par défaut depuis le 6 déc. 2026), « cartes » ou « liste ».
  const [vue, setVue] = useState(() => { try { const v = localStorage.getItem("klocka-dossiers-vue2"); return ["apercu", "cartes", "liste"].includes(v) ? v : "apercu"; } catch { return "apercu"; } });
  const vueListe = vue === "liste";
  const choisirGroupe = (g) => { setGroupe(g); setPage(1); };
  const choisirTri = (t) => { setTri(t); setPage(1); try { localStorage.setItem("klocka-dossiers-tri", t); } catch { /* stockage refusé */ } };
  const choisirVue = (v) => { setVue(v); if (v === "apercu") choisirGroupe("tous"); try { localStorage.setItem("klocka-dossiers-vue2", v); } catch { /* stockage refusé */ } };
  useEffect(() => {
    const t = setTimeout(() => { setCherche(recherche.trim()); setPage(1); }, 250);
    return () => clearTimeout(t);
  }, [recherche]);
  const { data: pipeline, isLoading, dataUpdatedAt: listeLueLe } = useQuery({
    queryKey: ["preanalyse-pipeline", "page", page, cherche, groupe, tri],
    queryFn: () => base44.request("GET", `/api/preanalyse/pipeline?page=${page}&q=${encodeURIComponent(cherche)}&groupe=${groupe}&tri=${tri}`),
    placeholderData: (avant) => avant,
    refetchOnWindowFocus: true,
  });

  // Dans le cadre d'aperçu (6 déc. 2026) : le dossier dessiné, la page Dossiers est prévenue ; elle ne montre l'aperçu
  // qu'une fois prêt, et garde le précédent jusque-là (pas d'écran de chargement au survol).
  const dossierPret = EN_APERCU && !!dealId && dossier?.deal_id === dealId;
  useEffect(() => {
    if (!dossierPret) return undefined;
    const t = setTimeout(() => window.parent?.postMessage({ klocka: "apercu-pret", deal_id: dealId }, window.location.origin), 250);
    return () => clearTimeout(t);
  }, [dossierPret, dealId]);

  // Un dossier ouvert entre dans « Dossiers récents », sous Projets dans la barre (17 oct. 2026).
  useEffect(() => {
    if (!dealId || EN_APERCU) return;
    // La liste aussi (15 déc. 2026, Jules : « le tri par dernière activité ne marche pas ») : elle reste montée sous le
    // dossier ouvert, et sans cette relecture le dossier n'y remontait qu'au prochain retour sur l'onglet.
    base44.request("POST", `/api/preanalyse/dossiers/${dealId}/ouvert`, { body: {} }).then(() => {
      queryClient.invalidateQueries({ queryKey: ["dossiers-recents"] });
      queryClient.invalidateQueries({ queryKey: ["preanalyse-pipeline", "page"] });
    }).catch(() => {});
  }, [dealId, queryClient]);

  const montrerDeal = (id) => {
    if (String(id || "").startsWith("demo-")) { toast("Dossier fictif du mode démo", { description: "Il n'existe pas en base : il sert à voir le rendu de la page." }); return; }
    const suivant = new URLSearchParams(params);
    suivant.delete("nouveau");
    if (id) suivant.set("deal_id", id);
    else suivant.delete("deal_id");
    setParams(suivant);
  };

  const fermerCreation = () => { setCreationOuverte(false); setSimilaires(null); };
  const creerDossier = useMutation({
    mutationFn: ({ quandMeme = false, nom = null } = {}) =>
      base44.request("POST", "/api/preanalyse/dossiers", {
        body: { nom: (nom ?? nomDossier).trim(), responsables: adminsChoisis, verifier: !quandMeme },
      }),
    onSuccess: (d) => {
      // Un dossier au nom proche existe déjà (7 déc. 2026, Jules) : rien n'est créé, la fenêtre le dit.
      if (d.similaires) { setSimilaires(d.similaires); return; }
      setSimilaires(null);
      setCreationOuverte(false);
      setNomDossier("");
      setAdminsChoisis([]);
      rafraichirListes();
      montrerDeal(d.deal_id);
    },
    onError: (e) => toast.error(e?.message || "Création impossible"),
  });

  // « Crée un dossier pour… » dit à la voix (16 déc. 2026, CommandeVocale) : ?creer=nom crée le dossier tout de suite, le
  // contrôle des noms proches compris ; sans nom, la fenêtre s'ouvre sur la case du nom.
  const creerDit = params.get("creer");
  useEffect(() => {
    if (creerDit === null) return;
    const suivant = new URLSearchParams(params);
    suivant.delete("creer");
    setParams(suivant, { replace: true });
    const nom = creerDit.trim();
    setNomDossier(nom);
    setSimilaires(null);
    setCreationOuverte(true);
    if (nom) creerDossier.mutate({ nom });
  }, [creerDit]);

  const renommer = useMutation({
    mutationFn: ({ id, nom }) => base44.request("POST", `/api/preanalyse/dossiers/${id}/renommer`, { body: { nom } }),
    onSuccess: (_, { id, nom }) => { dansLaListe(id, { titre: nom }); rafraichirListes(); toast.success("Dossier renommé"); },
    onError: (e) => toast.error(e?.message || "Renommage impossible"),
  });

  // La photo d'un dossier, choisie à la main par le menu ⋯ (26 nov. 2026, Jules) : un seul champ de fichier pour la page,
  // le menu se refermant avant que le fichier soit choisi.
  const champPhoto = useRef(null);
  const photoPour = useRef(null);
  const changerPhoto = useMutation({
    mutationFn: ({ id, fichier }) => { const f = new FormData(); f.append("fichier", fichier); return base44.request("POST", `/api/preanalyse/dossiers/${id}/photo`, { body: f, isForm: true }); },
    onSuccess: () => { rafraichirListes(); toast.success("Photo du dossier changée"); },
    onError: (e) => toast.error(e?.message || "La photo n'a pas pu être changée"),
  });
  const photoAuto = useMutation({
    mutationFn: (id) => base44.request("DELETE", `/api/preanalyse/dossiers/${id}/photo`),
    onSuccess: () => { rafraichirListes(); toast.success("Photo automatique rétablie"); },
    onError: (e) => toast.error(e?.message || "Impossible pour l'instant"),
  });

  const revenirEtape1 = useMutation({
    mutationFn: (id) => base44.request("POST", `/api/preanalyse/dossiers/${id}/revenir`, { body: { etape: 1 } }),
    onSuccess: () => { rafraichirListes(); toast.success("Dossier ramené à l'étape 1"); },
    onError: (e) => toast.error(e?.message || "Retour impossible"),
  });

  const changerResponsables = useMutation({
    mutationFn: ({ id, responsables }) => base44.request("POST", `/api/preanalyse/dossiers/${id}/responsables`, { body: { responsables } }),
    onSuccess: (r, { id }) => { dansLaListe(id, { responsables: r.responsables }); rafraichirListes(); setProprio(null); toast.success(`Responsable${r.responsables.length > 1 ? "s" : ""} : ${r.responsables.join(", ")}`); },
    onError: (e) => toast.error(e?.message || "Changement impossible"),
  });

  const dupliquer = useDupliquerDossier();

  const abandonner = useMutation({
    mutationFn: (id) => base44.request("POST", `/api/preanalyse/dossiers/${id}/abandonner`),
    onSuccess: (_, id) => { dansLaListe(id, { statut: "abandonne" }); rafraichirListes(); toast.success("Dossier abandonné"); },
    onError: (e) => toast.error(e?.message || "Abandon impossible"),
  });

  const supprimer = useMutation({
    mutationFn: (id) => base44.request("DELETE", `/api/preanalyse/dossiers/${id}`),
    onSuccess: (_, id) => {
      dansLaListe(id, null);
      rafraichirListes();
      queryClient.invalidateQueries({ queryKey: ["dossiers"] });
      queryClient.invalidateQueries({ queryKey: ["fiches-commerciales"] });
      queryClient.invalidateQueries({ queryKey: ["k-conversations"] });
      toast.success("Dossier supprimé");
    },
    onError: (e) => toast.error(e?.message || "Suppression impossible"),
  });

  const survolerDossier = (id) => String(id).startsWith("demo-") ? undefined : queryClient.prefetchQuery({ queryKey: ["dossier-survole", id], queryFn: () => lireDossier(id), staleTime: 20_000 }).catch(() => {});

  const rafraichirListes = () => {
    queryClient.invalidateQueries({ queryKey: ["preanalyse-pipeline"] });
  };

  // Le dossier lu dès le survol de sa carte (15 nov. 2026, Jules : « ça prend trop de temps pour charger un dossier ») :
  // au clic, la lecture faite il y a moins de 20 s sert une fois, puis s'oublie ; sinon il se lit comme avant.
  const ouvrirDossier = useMutation({
    mutationFn: async (id) => {
      const cle = ["dossier-survole", id];
      const etat = queryClient.getQueryState(cle);
      // Une lecture partie au survol et pas encore revenue : on l'attend plutôt que d'en lancer une seconde.
      const lu = etat?.fetchStatus === "fetching" ? await queryClient.fetchQuery({ queryKey: cle, queryFn: () => lireDossier(id) }).catch(() => null)
        : etat?.status === "success" && Date.now() - etat.dataUpdatedAt < 20_000 ? queryClient.getQueryData(cle) : null;
      queryClient.removeQueries({ queryKey: cle, exact: true });
      return lu || lireDossier(id);
    },
    onSuccess: (d) => setDossier(d),
    onError: (e) => toast.error(e?.message || "Dossier introuvable"),
  });

  // Charge le dossier désigné par l'URL (liste, boîte de réception, lien).
  useEffect(() => {
    if (dealId && dossier?.deal_id !== dealId && !ouvrirDossier.isPending) {
      ouvrirDossier.mutate(dealId);
    }
    if (!dealId && !nouveau && dossier) setDossier(null);
  }, [dealId, nouveau]);

  const recharger = () => {
    if (dealId) ouvrirDossier.mutate(dealId);
    rafraichirListes();
    // Les tableaux et la Data Room aussi (10 nov. 2026, Jules) : une case écrite par le chat restait cachée derrière le cache.
    if (dealId) for (const k of ["analyse-pieces", "depots", "bien-analyse", "versions-dossier"]) queryClient.invalidateQueries({ queryKey: [k, dealId] });
  };

  // Le brouillon de la fiche (19 oct. 2026, Jules) : chaque champ modifié s'y ajoute et s'affiche tout de suite ;
  // la pré-analyse ne se refait qu'au clic sur OK, une fois pour tous les champs (un appel au modèle, pas un par champ).
  const [brouillons, setBrouillons] = useState({});
  useEffect(() => { setBrouillons({}); }, [dealId]);
  const enAttente = champsEnAttente(brouillons);
  const dossierVu = useMemo(() => dossierAvecBrouillon(dossier, brouillons), [dossier, brouillons]);
  const validerBrouillon = async () => {
    const lots = Object.entries(brouillons).filter(([, saisie]) => Object.keys(saisie).length);
    try {
      for (const [index, saisie] of lots) await majLot.mutateAsync({ index: Number(index), saisie });
      setBrouillons({});
    } catch { /* le toast d'erreur le dit ; le brouillon reste, à renvoyer */ }
  };

  const majLot = useMutation({
    mutationFn: ({ index, saisie }) =>
      base44.request("POST", `/api/preanalyse/dossiers/${dealId}/lots/${index}`, { body: saisie }),
    // Le recalcul se voit tout de suite : un toast qui attend, puis le verdict.
    onMutate: () => { toast.loading("Recalcul en cours…", { id: "recalcul", description: "Verdict, rendements et simulateur se mettent à jour." }); },
    onSuccess: (r, vars) => {
      const idx = r?.lot?.index ?? vars.index;
      setDossier((d) => {
        if (!d) return d;
        const lots = [...d.lots];
        lots[idx] = { ...lots[idx], ...r.lot, index: idx };
        return { ...d, lots, ...(r?.nom ? { nom: r.nom, titre: r.nom } : {}) };
      });
      const relance = r?.lot?.marche_relance && Date.now() - Date.parse(r.lot.marche_relance.le) < 60000;
      toast.success("Préanalyse recalculée", { id: "recalcul", description: relance ? "Nouvelle adresse : la lecture de marché (valeur locative, loyers, ventes…) se refait, quelques minutes." : undefined });
    },
    onError: (e) => toast.error(e?.message || "Recalcul impossible", { id: "recalcul", description: undefined }),
  });

  const enWorkflow = dealId || nouveau;
  const ancienne = useAncienne(listeLueLe);
  usePageUtilisable(!enWorkflow && !!pipeline);
  // La liste porte l'avatar dans sa ligne d'en-tête (maquette du 4 déc. 2026) : celui du Layout se cache le temps de la page.
  useEffect(() => {
    if (enWorkflow) return undefined;
    document.documentElement.classList.add("k-avatar-page");
    return () => document.documentElement.classList.remove("k-avatar-page");
  }, [enWorkflow]);
  // Un dossier venu d'un mandataire s'ouvre sur sa conversation ; l'analyse est
  // une autre page (`vue=analyse`), d'où l'on revient à la conversation.
  const { data: conversationsK } = useQuery({ queryKey: ["k-conversations"], queryFn: () => base44.request("GET", "/api/mandataire/admin/conversations"), refetchInterval: 20_000 });
  const conversationDuDeal = dealId ? (conversationsK?.conversations || []).find((x) => x.deal_id === dealId) || null : null;
  const vueConversation = !!conversationDuDeal && params.get("vue") !== "analyse";
  const changerVue = (v) => { const suivant = new URLSearchParams(params); if (v === "analyse") suivant.set("vue", "analyse"); else suivant.delete("vue"); setParams(suivant); };

  // Le mode démo (/Dossiers?demo=1, 4 déc. 2026) : des dossiers fictifs à la place des vrais, filtrés, comptés et triés
  // ici avec les mêmes règles que le serveur. Rien n'est lu ni écrit en base.
  const demo = params.get("demo") === "1";
  const listeDemo = useMemo(() => {
    if (!demo) return null;
    const t = cherche.toLowerCase();
    const cherches = dossiersDemo().filter((d) => !t || `${d.titre} ${d.lots[0].ville} ${d.lots[0].adresse} ${d.responsables.join(" ")}`.toLowerCase().includes(t));
    const gardes = trier(groupe === "tous" ? cherches : cherches.filter((d) => groupeDe(d) === groupe), tri);
    return { dossiers: gardes, groupes: compterGroupes(cherches), total: gardes.length, nb_dossiers: 12, par_page: 20 };
  }, [demo, cherche, groupe, tri]);
  const source = listeDemo || pipeline;
  const nbDossiers = source?.nb_dossiers ?? 0;
  // Tous les dossiers, en une seule liste, du plus récemment modifié au plus ancien (18 oct. 2026, Jules).
  // La page reçue est déjà filtrée et triée par le serveur.
  const tous = source?.dossiers || [];
  // En vue aperçu, plus de pages (6 déc. 2026, Jules : « le tableau infini, qui charge au fur et à mesure ») : les pages
  // déjà lues s'ajoutent les unes aux autres ; la suivante se demande quand on approche du bas de la liste.
  const [cumul, setCumul] = useState([]);
  useEffect(() => {
    if (!source?.dossiers) return;
    const n = source.page || 1;
    setCumul((c) => (n <= 1 ? source.dossiers : [...c, ...source.dossiers.filter((d) => !c.some((x) => x.deal_id === d.deal_id))]));
  }, [source]);
  // Un geste du ⋯ se voit tout de suite, même sur une ligne d'une page déjà lue, que la relecture ne reprend pas ;
  // `maj` null : le dossier sort de la liste.
  const dansLaListe = (id, maj) => setCumul((c) => (maj ? c.map((d) => (d.deal_id === id ? { ...d, ...maj } : d)) : c.filter((d) => d.deal_id !== id)));
  // La page ne défile plus en vue aperçu (6 déc. 2026, Jules : « on peut scroller dans la page, ça ne sert à rien ») :
  // la liste défile dans sa moitié, l'aperçu tient la sienne.
  const pageFixe = vue === "apercu" && !dealId;
  useEffect(() => {
    if (!pageFixe) return undefined;
    const racine = document.documentElement;
    const avant = racine.style.overflow;
    racine.style.overflow = "hidden";
    return () => { racine.style.overflow = avant; };
  }, [pageFixe]);
  const encoreDesDossiers = (source?.page || 1) * (source?.par_page || 20) < (source?.total || 0);
  const pageSuivante = () => { if (encoreDesDossiers && !isLoading) setPage((p) => Math.max(p, (source?.page || 1) + 1)); };
  // Les trois derniers ouverts (modifiés) en cartes, les autres en lignes dans l'ordre choisi.
  const ouvrirResponsables = (d) => {
    const actuels = (d.responsables?.length ? d.responsables : [String(d.responsable || "").split("@")[0]]).map((x) => ADMINS.find((a) => a.toLowerCase() === String(x).split(/[.\s]/)[0].toLowerCase()) || x).filter(Boolean);
    setProprio({ deal_id: d.deal_id, titre: d.titre, choix: actuels });
  };
  const qui = (d) => (d.responsables?.length ? d.responsables.join(", ") : (d.responsable || "—").split("@")[0]);
  // Le menu ⋯ d'un dossier : renommer, revenir à l'étape 1, abandonner. Un
  // clic ailleurs (ou Échap) le referme, comme les autres menus de la page.
  const MenuDossier = ({ d, bouton, place }) => {
    const ouvert = menuCarte === d.deal_id;
    const zone = useFermerAuClicAilleurs(ouvert, () => setMenuCarte(null));
    // Le menu est posé sur la page (portail, position fixe) : aucune carte voisine ni aucun cadre ne le recouvre ni ne le coupe (19 oct. 2026, Jules).
    const r = ouvert ? posMenu : null;
    return (
    <div ref={zone} className="contents">
    <button
      onClick={(e) => { e.stopPropagation(); const b = e.currentTarget.getBoundingClientRect(); setPosMenu({ top: b.top, bottom: b.bottom, right: b.right }); setMenuCarte(ouvert ? null : d.deal_id); }}
      className={`${bouton} text-ardoise hover:text-encre transition-colors`}
      aria-label="Actions" title="Actions" style={{ background: "transparent" }}
    >
      <MoreHorizontal className="w-4 h-4" />
    </button>
    {ouvert && r && createPortal(
      <div onMouseDown={(e) => e.stopPropagation()} style={{ position: "fixed", ...(r.bottom + 320 > window.innerHeight ? { bottom: Math.max(8, window.innerHeight - r.top + 6) } : { top: r.bottom + 6 }), right: Math.max(8, window.innerWidth - r.right) }} className="z-[1000] min-w-[200px] rounded-interne border border-card-border bg-panel-solid p-1.5 shadow-[0_18px_40px_rgb(0_0_0/0.3)] [&>button]:rounded-[12px] [&>button]:text-[13px]">
        <button
          onClick={() => {
            setMenuCarte(null);
            const nom = window.prompt("Nouveau nom du dossier :", d.titre || "");
            if (nom?.trim()) renommer.mutate({ id: d.deal_id, nom: nom.trim() });
          }}
          className="flex items-center gap-2.5 w-full px-3.5 py-2 text-[12.5px] text-craie hover:bg-encre/[0.06] transition-colors"
        >
          <Pencil className="w-3.5 h-3.5" /> Renommer
        </button>
        <button
          onClick={() => {
            setMenuCarte(null);
            ouvrirResponsables(d);
          }}
          className="flex items-center gap-2.5 w-full px-3.5 py-2 text-[12.5px] text-craie hover:bg-encre/[0.06] transition-colors"
        >
          <UserRound className="w-3.5 h-3.5" /> Changer le responsable
        </button>
        <button
          onClick={() => { setMenuCarte(null); photoPour.current = d.deal_id; champPhoto.current?.click(); }}
          className="flex items-center gap-2.5 w-full px-3.5 py-2 text-[12.5px] text-craie hover:bg-encre/[0.06] transition-colors"
        >
          <ImagePlus className="w-3.5 h-3.5" /> Changer la photo
        </button>
        <button
          onClick={() => { setMenuCarte(null); dupliquer.mutate(d.deal_id); }}
          disabled={dupliquer.isPending}
          className="flex items-center gap-2.5 w-full px-3.5 py-2 text-[12.5px] text-craie hover:bg-encre/[0.06] transition-colors disabled:opacity-40"
        >
          <Copy className="w-3.5 h-3.5" /> Dupliquer
        </button>
        {d.photo_choisie && (
          <button
            onClick={() => { setMenuCarte(null); photoAuto.mutate(d.deal_id); }}
            className="flex items-center gap-2.5 w-full px-3.5 py-2 text-[12.5px] text-craie hover:bg-encre/[0.06] transition-colors"
          >
            <ImageOff className="w-3.5 h-3.5" /> Photo automatique
          </button>
        )}
        {(d.etape_max || 1) > 1 && (
          <button
            onClick={() => {
              setMenuCarte(null);
              if (window.confirm(`Ramener « ${d.titre} » à l'étape 1 ? Les documents et analyses sont conservés.`)) revenirEtape1.mutate(d.deal_id);
            }}
            className="flex items-center gap-2.5 w-full px-3.5 py-2 text-[12.5px] text-craie hover:bg-encre/[0.06] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Revenir à l'étape 1
          </button>
        )}
        {d.statut !== "abandonne" && d.statut !== "projet_cree" && (
          <button
            onClick={() => {
              setMenuCarte(null);
              if (window.confirm(`Abandonner « ${d.titre} » ? Le dossier restera consultable.`)) abandonner.mutate(d.deal_id);
            }}
            className="flex items-center gap-2.5 w-full px-3.5 py-2 text-[12.5px] text-alerte hover:bg-alerte/[0.08] transition-colors"
          >
            <Archive className="w-3.5 h-3.5" /> Abandonner
          </button>
        )}
        {d.statut !== "projet_cree" && (
          <button
            onClick={() => {
              setMenuCarte(null);
              if (window.confirm(d.origine === "mandataire" ? `Supprimer définitivement « ${d.titre} » ? Il disparaît avec ses pièces, le dossier du mandataire et toute sa conversation. Le mandataire ne le verra plus.` : `Supprimer définitivement « ${d.titre} » ? Il disparaît avec ses pièces, et sa fiche ne compte plus comme importée.`)) supprimer.mutate(d.deal_id);
            }}
            className="flex items-center gap-2.5 w-full px-3.5 py-2 text-[12.5px] text-alerte hover:bg-alerte/[0.08] transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" /> Supprimer
          </button>
        )}
      </div>,
      document.body
    )}
    </div>
    );
  };

  // Plus de Mode IA / Normal (29 oct. 2026, Jules : « juste enlève les modes ») : le dossier est toujours en vue
  // normale. Seule l'Offre, éditeur de la lettre, garde son chat à gauche (28 oct. 2026).
  // Le chat à gauche, l'analyse à droite (2 nov. 2026, Jules : « on arrive, le chat est ouvert ») : à toutes les étapes.
  // Il se réduit en une fine colonne et se rouvre, sans jamais disparaître (même jour : « pas une croix où on ne peut
  // plus voir le chat ») ; la conversation reste. L'Offre garde toujours le sien en grand.
  // En aperçu (le cadre de la page Dossiers), le chat est replié : on voit le dossier seul.
  const [chatReduit, setChatReduit] = useState(EN_APERCU);
  const [ongletAnalyse, setOngletAnalyse] = useState(null);
  // Chaque dossier s'ouvre chat ouvert, sauf sur sa Pré-analyse (5 nov. 2026, Jules : « lorsqu'on ouvre une fiche de
  // préanalyse, le chat de gauche doit être fermé de base ») : la première étape montrée décide, puis on choisit.
  // Le chat attend replié que le dossier dise sa première étape (pas d'ouverture puis de fermeture à l'écran).
  const ouverture = useRef(null);
  useEffect(() => { ouverture.current = dealId; setChatReduit(true); }, [dealId]);
  const surVue = (v) => {
    setVueDossier(v);
    if (!v || ouverture.current !== dealId) return;
    ouverture.current = null;
    // On arrive sur un dossier sans l'assistant, à toutes les étapes (12 nov. 2026, Jules : « on ne le voit pas
    // directement ; on peut l'ouvrir mais on n'est pas obligé ») : il reste replié jusqu'au clic sur son icône.
    setChatReduit(true);
  };
  const modeIA = true;
  const reduit = chatReduit && vueDossier !== "offre";
  // Fermer et ouvrir le panneau du chat, à gauche de la maison (2 nov. 2026, Jules : « enlève l'icône IA et mets l'icône
  // pour fermer et ouvrir le panneau à gauche de maison ») : un seul bouton, toujours au même endroit ; fermé, le chat
  // ne laisse plus de colonne, la conversation reste montée.
  const IconePanneau = chatReduit ? PanelLeftOpen : PanelLeftClose;
  const basculePanneau = (
    <button type="button" onClick={() => setChatReduit((r) => !r)} aria-label={chatReduit ? "Ouvrir l'assistant" : "Fermer l'assistant"} title={chatReduit ? "Ouvrir l'assistant" : "Fermer l'assistant"}
      className="grid h-9 w-9 flex-none place-items-center rounded-full text-ardoise transition-colors hover:bg-rail-actif hover:text-encre" style={{ background: "transparent" }}><IconePanneau className="h-4 w-4" /></button>
  );
  // Les réglages du chat du dossier, comme sur la page Haka (18 oct. 2026, Jules) : sources « Auto » ou choisies.
  // Ni Répondre ni Produire dans ce petit chat : l'assistant choisit selon la demande (Jules, le même jour).
  const [sourcesChat, setSourcesChat] = useState([]);
  const [sourcesOuvert, setSourcesOuvert] = useState(false);
  const reglagesChat = useMemo(() => ({
    sources: sourcesChat, sortie: null, sourcesOuvert,
    onOuvrirSources: () => setSourcesOuvert((o) => !o), competence: null, eteintes: [], choisirCompetence: () => {},
    // Pendant une conversation, le chat pose ce panneau juste au-dessus de la saisie (18 oct. 2026, Jules) : le fil remonte, la barre du haut ne bouge pas.
    panneau: <PanneauSources sources={sourcesChat} onChange={setSourcesChat} />,
  }), [sourcesChat, sourcesOuvert]);
  // Le fond du cadre du dossier : celui que chacun a choisi, comme sur les autres pages (Layout) : le halo seulement
  // s'il l'a gardé, en sombre ; sinon la couleur de fond choisie, noir pur, anthracite… (12 nov. 2026, Jules).
  const { prefs } = usePersonnalisation();
  const avecHalo = !!prefs?.halo && themeEffectif(prefs) !== CLAIR;
  const glisse = useRef(false);
  // À l'étape Offre, le chat commence la lettre (26 nov. 2026, Jules : « pas une question sur ce dossier : des questions
  // pour compléter la LOI ») : ce qui manque d'abord, l'acheteur et le prix ; une lettre déjà remplie, ce qu'on y change.
  const lettresDossier = useLettres(vueDossier === "offre" ? dealId : null);
  const ouvertureOffre = (() => {
    if (vueDossier !== "offre" || lettresDossier.isLoading) return null;
    const l = (lettresDossier.data || [])[0];
    if (!l?.acquereur && !l?.prix) return "Préparons la lettre d'intention. Qui est l'acheteur, et à quel prix ?";
    if (!l.acquereur) return "Qui est l'acheteur ?";
    if (!l.prix) return `À quel prix est l'offre de ${l.acquereur} ?`;
    return "La lettre d'intention est à droite. Que veux-tu y changer ?";
  })();
  // La bande du haut (titre, icônes, flèches) part avec la page à l'étape Projet seulement (26 nov. 2026, Jules : « quand
  // on descend, KFC Lyon descend aussi ; dès qu'on scrolle, on ne doit plus le voir ») : elle remonte d'autant que le
  // projet défile. Partout ailleurs, elle reste en haut et seul le tableau défile dessous (même jour, Jules, sur le Bail :
  // « lorsqu'on scrolle, on doit voir le haut avec KFC Lyon, les flèches et le menu ; seul le tableau disparaît »).
  const bandeRef = useRef(null);
  const remettreBande = () => { const h = bandeRef.current; if (h) { h.style.transform = ""; h.style.opacity = ""; h.style.pointerEvents = ""; } };
  useEffect(remettreBande, [vueDossier, dealId]);
  const suivreDefilement = (e) => {
    const h = bandeRef.current;
    if (!h) return;
    if (vueDossier !== "projet") {
      if (h.style.transform) remettreBande();
      // La bande est posée par-dessus la page (k-cadre-l) : le contenu qui défile s'efface sous elle au lieu de passer
      // derrière le titre et les flèches ; au repos, rien n'est masqué.
      const el = e.currentTarget;
      // Une coupe nette au bas de la bande, plus de fondu (2 déc. 2026, Jules : « la séparation avec la bande du haut, je ne
      // veux pas que ce soit flou ; délimite bien ») : rien du contenu ne passe sous les 80 px de la bande.
      const masque = el.scrollTop > 0 ? "linear-gradient(to bottom, transparent 0, transparent 80px, #000 80px)" : "";
      if (el.style.maskImage !== masque) { el.style.maskImage = masque; el.style.webkitMaskImage = masque; }
      return;
    }
    const y = Math.min(e.currentTarget.scrollTop, 80);
    h.style.transform = y ? `translateY(${-y}px)` : "";
    h.style.opacity = y ? String(Math.max(0, 1 - y / 60)) : "";
    h.style.pointerEvents = y > 40 ? "none" : "";
  };
  // Le nom du dossier au centre du dossier pour de bon (1er déc. 2026, Jules : « le titre, par exemple Kawe Quimper, pas
  // du tout bien aligné ; il faut vraiment qu'il soit au centre de la page ») : posé par-dessus la bande, centré sur la
  // colonne du dossier, avec de chaque côté la place du plus large des deux bords (icônes à gauche, gestes à droite).
  const gaucheRef = useRef(null);
  const droiteRef = useRef(null);
  const [bords, setBords] = useState({ g: 0, d: 0 });
  useEffect(() => {
    const g = gaucheRef.current;
    const d = droiteRef.current;
    if (!g || !d || typeof ResizeObserver === "undefined") return undefined;
    const mesurer = () => setBords((x) => (x.g === g.offsetWidth && x.d === d.offsetWidth ? x : { g: g.offsetWidth, d: d.offsetWidth }));
    const ro = new ResizeObserver(mesurer);
    ro.observe(g); ro.observe(d);
    mesurer();
    return () => ro.disconnect();
  });
  const scinde = ecranLarge && !!dealId && !vueConversation && modeIA;
  // Les étapes du dossier, posées dans la page sous l'en-tête (maquette Pré-analyse, 4 déc. 2026) : dès que le dossier
  // ouvert les a dites (src/lib/barre-dossier-etat.js), comme le Layout, qui ne les dessine plus sur cette page.
  const etatBarre = useEtatBarre();
  const etapesDansLaPage = NOUVELLE_BARRE && etatBarre.actif && etatBarre.dealId === dealId && !vueConversation;
  // L'Offre sans la barre des étapes (5 déc. 2026, Jules : « on arrive, on voit juste à gauche le chat et à droite
  // l'offre ; un rond en haut à gauche de l'Offre qu'on peut ouvrir ») : la barre s'ouvre en carte flottante sous le rond.
  const etapesEnRond = etapesDansLaPage && vueDossier === "offre";
  const [etapesOffre, setEtapesOffre] = useState(false);
  useEffect(() => { if (!etapesEnRond) setEtapesOffre(false); }, [etapesEnRond]);
  useEffect(() => {
    if (!etapesOffre) return undefined;
    const k = (e) => { if (e.key === "Escape") setEtapesOffre(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [etapesOffre]);
  // La largeur du chat, celle de l'Éditeur (components/editeur) : la ligne se tire, un double-clic la remet.
  const poignee = useLargeurChat("klocka.dossiers.largeur-chat");
  const { largeur: largeurChat, tire } = poignee;
  // L'Offre est le canevas de l'Éditeur (28 oct. 2026, Jules) : la lettre et sa barre sur toute la hauteur, sans marges.
  const enEditeur = scinde && vueDossier === "offre";
  useEffect(() => {
    if (!scinde) return undefined;
    const fin = setTimeout(() => { glisse.current = false; }, 900);
    // Sans « k-sobre » : le fond « Halo » reste, le même que sur Projets (18 oct. 2026, Jules).
    // Sans « k-sans-barre » : la barre de navigation reste à gauche du chat, repliée en rail (18 oct. 2026, Jules).
    // Plus de « k-cadre-dossier » (26 nov. 2026, Jules : « comme dans la page Assistant ») : la barre garde son dessin.
    document.documentElement.classList.add("k-sans-defilement", "k-sans-ak");
    window.scrollTo(0, 0);
    return () => { clearTimeout(fin); document.documentElement.classList.remove("k-sans-defilement", "k-sans-ak"); };
  }, [scinde]);

  // Le tri et le choix de la vue, posés dans la ligne des filtres, ou au-dessus de la liste en vue aperçu (6 déc. 2026).
  const triControle = (
    <label className="relative flex h-9 items-center gap-1 rounded-full bg-ctl pl-4 pr-1.5 text-[14px] text-ardoise">
      Trier par
      <select value={tri} onChange={(e) => choisirTri(e.target.value)} aria-label="Trier par"
        className="h-[30px] cursor-pointer appearance-none rounded-full border-0 bg-transparent pl-2.5 pr-7 text-[14px] text-encre outline-none [&>option]:bg-panel-solid">
        {TRIS.map(([v, mot]) => <option key={v} value={v}>{mot}</option>)}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 h-4 w-4 text-encre" />
    </label>
  );
  const vuesControle = <ChoixVue vue={vue} onChoisir={choisirVue} />;
  // Le dossier s'affiche ici avec sa propre ligne de titre (le retour y est).
  const dossierOuvertIci = !vueConversation && !(nouveau && !dealId) && dossier?.deal_id === dealId && !!dealId;
  // Le contenu d'un dossier ouvert : à droite du chat sur grand écran, seul au téléphone.
  const contenuDossier = (
    <div className={`mx-auto ${large ? "max-w-none" : "max-w-[1500px]"}`}>
      {/* md:pr-14 : la marge du bouton Rappel, fixé dans le coin. Dans l'Éditeur, la barre du document suffit. */}
      {/* Le dossier ouvert porte « Tous les dossiers » sur la ligne de son nom (29 oct. 2026, Jules) ; ici, seulement ailleurs. */}
      <div className={`${enEditeur || (dossierOuvertIci && !conversationDuDeal) ? "hidden" : ""} mb-4 flex items-center justify-between gap-3 md:pr-14`}>
        {!dossierOuvertIci ? (
        <button
          onClick={() => montrerDeal(null)}
          className="text-ardoise hover:text-encre text-xs flex flex-none items-center gap-1.5 transition-colors max-md:min-h-[36px]"
        >
          <ArrowLeft className="w-3.5 h-3.5" /> Tous les dossiers
        </button>
        ) : <span />}
        {conversationDuDeal && (vueConversation ? (
          <button type="button" onClick={() => changerVue("analyse")}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-menthe px-5 text-[14px] text-sur-menthe hover:bg-menthe-survol">
            Voir l'analyse <ArrowRight className="h-4 w-4" />
          </button>
        ) : (
          <button type="button" onClick={() => changerVue(null)}
            className="inline-flex h-9 min-w-0 items-center gap-2.5 rounded-full border border-bord-doux px-4 text-[13.5px] text-craie hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>
            <MessagesSquare className="h-4 w-4 flex-none" /> <span className="truncate"><span className="max-md:hidden">Revenir à la conversation · </span>{conversationDuDeal.mandataire_nom}</span> <PointNouveau n={conversationDuDeal.non_lus} />
          </button>
        ))}
      </div>
      {vueConversation ? (
        <div className="flex h-[calc(100dvh-150px)] min-h-[560px] overflow-hidden rounded-[16px] border border-bord-doux bg-rail max-lg:h-auto max-lg:flex-col">
          <Conversation key={conversationDuDeal.id} c={conversationDuDeal} cote="klocka" />
          <Resume c={conversationDuDeal} cote="klocka" onAnalyse={() => changerVue("analyse")} />
        </div>
      ) : nouveau && !dealId ? (
        <WorkflowDeal
          dossier={null}
          onAnalyse={(d) => {
            setDossier(d);
            montrerDeal(d.deal_id);
            rafraichirListes();
          }}
        />
      ) : dossier?.deal_id === dealId ? (
        <>
        {/* Plus de carte derrière le dossier (2 nov. 2026, Jules : « enlève la card derrière toute la partie analyse ») : il est
            posé sur le fond de la page, comme les autres pages. Remplace la carte du 29 oct. */}
        {/* Les étapes du dossier dans la page, à gauche, sous l'en-tête (maquette Pré-analyse, 4 déc. 2026, Jules) ; la
            barre du Layout ne les porte plus ici. */}
        <div className={etapesDansLaPage && !etapesEnRond ? "flex items-start gap-8" : ""}>
        {etapesDansLaPage && !etapesEnRond && <BarreEtapesDossier dansLaPage />}
        <div className="min-w-0 flex-1">
        <WorkflowDeal
          dossier={dossierVu}
          enCours={majLot.isPending}
          onSaisie={(index, saisie) => setBrouillons((b) => ajouterAuBrouillon(b, index, saisie))}
          onRefresh={recharger}
          onLargeur={setLarge}
          onVue={surVue}
          onGrille={setOngletAnalyse}
          assistantAGauche={scinde}
          // L'onglet IA bascule le chat (16 nov. 2026, Jules : « recliquer sur IA le ferme »).
          onBasculerAssistant={ecranLarge ? () => setChatReduit((r) => !r) : null} assistantOuvert={!chatReduit}
          onOuvrirAssistant={ecranLarge ? (texte) => { setChatReduit(false); if (texte) setTimeout(() => window.dispatchEvent(new CustomEvent("klocka:lancer", { detail: { texte } })), 400); } : null}
          onRetour={() => montrerDeal(null)}
          avantRetour={scinde && vueDossier !== "offre" ? basculePanneau : null}
        />
        </div>
        </div>
        {enAttente > 0 && createPortal(
          <div role="status" className="k-entree fixed bottom-6 left-1/2 z-[45] flex -translate-x-1/2 items-center gap-3 rounded-full border border-bord-doux bg-surface-pleine py-2 pl-5 pr-2 shadow-[0_18px_40px_rgb(0_0_0/0.22)] max-md:bottom-4 max-md:w-[calc(100vw-2rem)] max-md:justify-between">
            <span className="text-[13.5px] text-craie">{enAttente} champ{enAttente > 1 ? "s" : ""} modifié{enAttente > 1 ? "s" : ""}</span>
            <button type="button" onClick={() => setBrouillons({})} disabled={majLot.isPending} className="h-9 rounded-full px-3.5 text-[13.5px] text-ardoise transition-colors hover:text-encre disabled:opacity-40" style={{ background: "transparent" }}>Annuler</button>
            <button type="button" onClick={validerBrouillon} disabled={majLot.isPending} className="inline-flex h-9 items-center gap-2 rounded-full bg-menthe px-4 text-[13.5px] text-sur-menthe transition-colors hover:bg-menthe-survol disabled:opacity-60">
              {majLot.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />} OK, refaire la pré-analyse
            </button>
          </div>,
          document.body,
        )}
        </>
      ) : (
        // L'ouverture d'un dossier : l'animation Klocka, en grand au milieu (29 oct. 2026, Jules).
        <div className="k-entree flex min-h-[60vh] items-center justify-center" role="status">
          <Chargement taille="grand" titre="Ouverture du dossier" etats={["Les pièces et les grilles", "Les étapes du dossier", "J'affiche"]} />
        </div>
      )}
    </div>
  );

  if (scinde) {
    return (
      // Le cadre des Outils autour du dossier (12 nov. 2026, Jules : « la navbar remonte jusqu'en haut comme dans les
      // Outils ; à la place de la recherche, le titre du dossier, Projet et les deux icônes ; en haut à droite, retour
      // arrière et avant »). La bande du haut, de la couleur de la barre, ne fait qu'un bloc avec elle (k-cadre-dossier) ;
      // WorkflowDeal y pose son titre et ses gestes (#bande-dossier-titre, #bande-dossier-droite). Le fond de chacun,
      // halo compris, reste dans le cadre.
      // La bande en verre (13 nov. 2026, Jules) : `k-cadre-l` (index.css) la pose par-dessus le dossier et le chat, qui
      // montent dessous et s'en écartent de 48 px eux-mêmes ; le filet et le coin rond sont dessinés par le cadre.
      // Plus de cadre (26 nov. 2026, Jules : « comme dans la page Assistant : le fond va sur toute la page, les menus à
      // gauche, c'est tout ») : ni bande en verre, ni filet en L, ni coin rond ; le titre et les gestes restent en haut,
      // posés sur le fond de la page (`k-cadre-sans-l`, index.css).
      <div className="k-cadre-l k-cadre-sans-l flex h-[100dvh] flex-col overflow-hidden text-encre">
      {/* 80 px de haut (26 nov. 2026, Jules) : les icônes et le titre au milieu, à 40 px, la hauteur de l'icône Assistant de la barre. */}
      {/* Une seule ligne (26 nov. 2026, Jules, capture : le titre passait sous « Ranger les documents dans le Drive ») : les
          icônes au bord gauche du dossier, le titre au milieu de la place qui reste, coupé par « … » s'il est trop long,
          les gestes et les flèches à droite. */}
      {/* La bande ne prend les clics que sur ce qu'elle porte : la barre du chat, dessous à gauche, reste cliquable. */}
      <header ref={bandeRef} className="k-entete pointer-events-none relative flex h-20 flex-none items-center gap-4 pr-[88px] [&>*]:pointer-events-auto"
        style={{ paddingLeft: (reduit ? 0 : largeurChat) + (etapesDansLaPage && !etapesEnRond ? 20 : 32), transition: tire ? undefined : "padding-left 520ms cubic-bezier(0.22, 1, 0.36, 1)" }}>
        {/* Les deux icônes (assistant, tous les dossiers) au-dessus du panneau des parties : le bord gauche du dossier. */}
        {etapesEnRond && (
          <div className="relative flex-none">
            <button type="button" onClick={() => setEtapesOffre((o) => !o)} aria-expanded={etapesOffre} aria-label={etapesOffre ? "Fermer les étapes du dossier" : "Ouvrir les étapes du dossier"}
              title={etapesOffre ? "Fermer les étapes" : "Les étapes du dossier"} className={`k-btn k-btn--verre k-btn--rond text-encre ${etapesOffre ? "!bg-ctl" : ""}`}>
              <PanelLeftOpen className="h-[18px] w-[18px]" strokeWidth={1.7} />
            </button>
            <AnimatePresence>
              {etapesOffre && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setEtapesOffre(false)} aria-hidden />
                  <motion.div initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }}
                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} style={{ transformOrigin: "top left" }}
                    className="absolute left-0 top-[calc(100%+8px)] z-50 max-h-[calc(100dvh-110px)]" onClick={(e) => { if (e.target.closest("button, a")) setTimeout(() => setEtapesOffre(false), 120); }}>
                    <BarreEtapesDossier flottante onFermer={() => setEtapesOffre(false)} />
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        )}
        {/* Dans l'Offre, page étroite (l'extension ouverte à côté, 7 déc. 2026) : le nom s'efface, les boutons tiennent. */}
        <div ref={gaucheRef} id="bande-dossier-gauche" className={`flex flex-none items-center gap-1 ${etapesEnRond ? "max-[1360px]:hidden" : ""}`} />
        <span aria-hidden className="flex-1" />
        {/* Les flèches au bord droit des tableaux (12 nov. 2026, Jules) : la marge du dossier (32 px) et celle de la colonne des étapes (56 px). */}
        <div ref={droiteRef} id="bande-dossier-droite" className="flex flex-none items-center gap-2" />
        {/* Le titre, centré sur la colonne du dossier : de chaque côté, la place du plus large des deux bords. */}
        {/* Transparent aux clics par son style (2 déc. 2026, Jules : « je n'arrive pas à cliquer sur le bouton ») : la règle
            de la bande qui rend ses enfants cliquables l'emportait sur la classe, et ce calque couvrait les gestes de droite. */}
        <div className="absolute inset-y-0 right-0 flex items-center justify-center"
          style={{ pointerEvents: "none", left: reduit ? 0 : largeurChat, paddingInline: Math.max(32 + bords.g, 88 + bords.d) + 16, transition: tire ? undefined : "left 520ms cubic-bezier(0.22, 1, 0.36, 1)" }}>
          <div id="bande-dossier-titre" className="flex min-w-0 max-w-full items-center justify-center gap-1.5" style={{ pointerEvents: "auto" }} />
        </div>
      </header>
      <div className={`k-page-presentation k-dossier-ia k-crm-contenu relative grid min-h-0 flex-1 overflow-hidden ${glisse.current ? "" : "duration-500 ease-out animate-in fade-in-0"} ${tire ? "select-none" : ""}`} style={{ gridTemplateColumns: `${reduit ? 0 : largeurChat}px minmax(0,1fr)`, transition: tire ? undefined : "grid-template-columns 520ms cubic-bezier(0.22, 1, 0.36, 1)", transform: "translateZ(0)" }}>
        {/* Le halo n'est plus redessiné dans ce cadre (15 nov. 2026, Jules : « le fond doit aussi passer derrière la nav
            barre ») : calé sur le cadre, il était décalé de la largeur de la barre par rapport à celui de la page, posé sur
            tout l'écran par le Layout ; c'est celui-là qui passe derrière la barre, la bande et le dossier, d'un seul tenant.
            Sans halo, le fond uni choisi reste peint ici. */}
        {/* Plus de fond uni peint ici (26 nov. 2026) : retenu par le cadre, il s'arrêtait au bord de la barre et couvrait le
            grain de la page ; sans cadre, le fond de la page passe partout, comme sur l'Assistant. */}
        {/* À gauche, AK sur ce dossier, le design de Présentations : la question au centre, le chat en bas. */}
        {/* La barre du chat (« Tous les dossiers », « Historique ») sur la ligne de la bande, à 40 px (26 nov. 2026, Jules). */}
        <motion.div className="k-colonne-chat relative z-10 flex h-full min-h-0 min-w-0 flex-col overflow-hidden pt-3"
          initial={glisse.current ? { opacity: 0, x: -40 } : { opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.5, delay: glisse.current ? 0.45 : 0, ease: [0.22, 1, 0.36, 1] }}>
          {/* Ouvrir le chat (2 nov. 2026, Jules : « pas du haut en bas, juste que ça apparaisse de droite à gauche, plus
              smooth ») : le contenu garde sa largeur pendant que la colonne s'ouvre (le texte ne se replie plus ligne après
              ligne) et glisse de la droite vers sa place en fondu ; fermé, il reste monté, caché. */}
          <motion.div className="flex min-h-0 flex-1 flex-col px-5" style={{ width: largeurChat, minWidth: largeurChat }}
            initial={false} animate={reduit ? { opacity: 0, x: 28 } : { opacity: 1, x: 0 }}
            transition={reduit ? { duration: 0.2, ease: "easeOut" } : { duration: 0.6, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            aria-hidden={reduit} inert={reduit ? "" : undefined}>
          {!chatOuvert && (
            <div className="flex min-h-0 flex-1 flex-col justify-center gap-6 overflow-y-auto py-6">
              <h1 className="m-0 text-center font-normal leading-[1.15] tracking-[-0.02em] text-encre" style={{ fontSize: "clamp(22px, 2.1vw, 28px)" }}>Une question sur ce dossier ?</h1>
              {/* Plus de cartes de compétences ici : la question et la saisie suffisent (18 oct. 2026, Jules). */}
            </div>
          )}
          <div className={chatOuvert ? "min-h-0 w-full flex-1" : "w-full flex-none pb-5"}>
            {!chatOuvert && <Depliant ouvert={sourcesOuvert}><div className="pb-4"><PanneauSources sources={sourcesChat} onChange={setSourcesChat} /></div></Depliant>}
            <ChatDashboard key={dealId} espace="dossier" onConversation={setChatOuvert} barreApercu={chatOuvert} reglages={reglagesChat}
              ouverture={ouvertureOffre}
              retour={{ libelle: "Tous les dossiers", onClick: () => montrerDeal(null) }}
              contexte={{ deal_id: dealId, etape: vueDossier, ...(vueDossier !== "offre" ? { onglet: vueDossier === "analyse" ? ongletAnalyse : vueDossier === "documents" ? "data_room" : null } : {}) }}
              onReponse={() => { recharger(); rafraichirListes(); if (vueDossier === "offre") { queryClient.invalidateQueries({ queryKey: ["offres"] }); queryClient.invalidateQueries({ queryKey: ["offre"] }); } }} />
          </div>
          </motion.div>
        </motion.div>
        {/* Le dossier comme en mode normal, à droite, séparé du chat par une fine ligne : plus de carte posée sur la page (18 oct. 2026, Jules). */}
        <motion.div className={`relative z-10 h-full min-h-0 min-w-0 ${enEditeur ? "overflow-hidden pt-20" : `overflow-y-auto pb-8 pr-8 ${etapesDansLaPage ? "pl-5 pt-[92px]" : `pl-8 ${vueDossier === "analyse" ? "pt-12" : "pt-[72px]"}`}`}`}
          onScroll={suivreDefilement}
          initial={glisse.current ? { x: -largeurChat } : { opacity: 0 }} animate={{ x: 0, opacity: 1 }}
          transition={{ duration: glisse.current ? 0.7 : 0.5, ease: [0.65, 0, 0.35, 1] }}>
          {contenuDossier}
        </motion.div>
        {/* La ligne entre le chat et le dossier, celle de l'Éditeur : on la tire pour régler la largeur. */}
        {!reduit && <PoigneeEditeur {...poignee} />}
      </div>
      </div>
    );
  }

  const vuePage = (
    <div className="relative min-h-screen w-full max-w-full overflow-x-hidden text-encre">
      {/* Plus de lumière propre dans le coin : le fond « Halo » commun suffit (18 oct. 2026). */}
      <div
        key={`${dealId || (nouveau ? "nouveau" : "accueil")}-${modeIA ? "ia" : "normal"}`}
        // À l'Analyse d'un dossier, le panneau des parties part du haut de l'écran (12 nov. 2026, Jules).
        className={`px-5 py-6 md:px-10 md:py-9 ${enWorkflow ? "" : "md:!pb-16 md:!pt-5"} ${enWorkflow && vueDossier === "analyse" ? "lg:!pt-0" : ""} animate-in fade-in slide-in-from-bottom-4 duration-700 ease-out`}
      >
        {enWorkflow ? (
          contenuDossier
        ) : (
          <div className={`relative mx-auto ${vue === "apercu" ? "max-w-[1720px]" : "max-w-[1240px]"}`}
            onDragOver={(e) => { if (e.dataTransfer?.types?.includes("Files")) { e.preventDefault(); setSurvol(true); } }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setSurvol(false); }}
            onDrop={(e) => { e.preventDefault(); setSurvol(false); const f = e.dataTransfer?.files?.[0]; if (f && !analyserFiche.isPending) analyserFiche.mutate(f); }}>
            {survol && (
              <div className="pointer-events-none fixed inset-4 z-40 grid place-items-center rounded-[24px] border-2 border-dashed border-menthe bg-fond/80 text-[18px] text-encre backdrop-blur-sm duration-200 animate-in fade-in-0 md:left-[calc(var(--k-barre-largeur,0px)+16px)]">
                Lâche la fiche pour l'ajouter
              </div>
            )}
            {/* L'en-tête de la maquette Dossiers (4 déc. 2026, Jules, Klocka-page-dossiers.html) : Dossiers et Projets en DM Sans
                30 ; à droite la recherche en verre, Mémoire, « Nouveau dossier » en blanc, Mandats (gardé : sa seule entrée),
                le micro (dicter une note) et Notes ; l'avatar est celui du Layout. */}
            <header className={`k-entete k-entree flex flex-wrap items-center gap-2.5 ${LIGNE_DOSSIERS}`}>
              <TitreDossiersProjets actif="Analyse" />
              <label className="flex h-11 min-w-[220px] flex-[0_1_380px] items-center gap-2.5 rounded-full bg-panel px-[18px] text-ardoise shadow-[inset_0_0_0_1px_var(--k-bord-doux)] backdrop-blur-[18px] max-md:min-w-0 max-md:flex-1">
                <Search className="h-[17px] w-[17px] flex-none" strokeWidth={1.8} />
                <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Adresse, agent, ville" aria-label="Rechercher un dossier"
                  className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[15px] text-encre outline-none placeholder:text-brume max-md:text-[16px]" />
              </label>
              <LienMemoire />
              <button type="button" data-pilote="nouveau-dossier" onClick={() => setCreationOuverte(true)} className="k-btn k-btn--principal !pl-3.5 !text-[14px] !font-medium max-md:hidden"><Plus className="h-[17px] w-[17px]" strokeWidth={2} />Nouveau dossier</button>
              <button type="button" data-pilote="nouveau-dossier" onClick={() => setCreationOuverte(true)} aria-label="Nouveau dossier" title="Nouveau dossier" className="k-btn k-btn--principal k-btn--rond md:hidden"><Plus className="h-[17px] w-[17px]" strokeWidth={2} /></button>
              <LienMandats />
              <BoutonMicro />
              <BoutonNotes />
              {/* L'avatar dans la ligne d'en-tête, comme la maquette ; celui du coin de l'écran est masqué sur cette page. Ses
                  48 px dépassent par le haut (-4 px) pour que son bas s'aligne sur celui des boutons de 44 px (4 déc. 2026,
                  Jules : « le bas de la photo de profil doit s'aligner avec les petits boutons, la barre de recherche »). */}
              <span className="-mt-1 flex max-md:hidden"><MenuProfil user={utilisateur} vue="admin" onDeconnexion={() => base44.auth.logout(window.location.origin + "/Connexion")} /></span>
            </header>
            {/* La fiche en cours d'analyse : l'orbe d'AK et un reflet qui passe sur la phrase (19 oct. 2026). */}
            {analyserFiche.isPending && (
              <p className="k-entree m-0 mt-4 inline-flex items-center gap-2.5 text-[13px]" role="status">
                <PenseeIA etat="working" taille={22} />
                <span className="k-scintille">Klock analyse la fiche…</span>
              </p>
            )}

            {/* Tous les dossiers, 72 px sous l'en-tête : le titre (DM Sans 22), le segmented des étapes, le tri, la vue. */}
            {/* Hors vue aperçu : le titre, le filtre des étapes, le tri, la vue. En vue aperçu (6 déc. 2026, Jules : « Trier par
                à la place de Tous les dossiers, les trois vues à la place de Trier par ») : le tri et la vue au-dessus de la liste. */}
            {vue !== "apercu" && (
            <div className="k-entree mt-[72px] flex flex-wrap items-center gap-2.5 max-md:mt-10">
              <h2 className="m-0 mr-auto font-titre text-[22px] font-medium leading-7 tracking-[-0.01em] text-encre">Tous les dossiers</h2>
              <div className="k-seg k-seg--36 max-w-full overflow-x-auto" role="radiogroup" aria-label="Filtrer par étape">
                {[["tous", "Tous"], ...GROUPES.map((g) => [g.id, g.label])].map(([id, mot]) => (
                  <button key={id} type="button" role="radio" aria-checked={groupe === id} aria-pressed={groupe === id} onClick={() => choisirGroupe(id)}>
                    {mot}<span className="k-seg-compte">{source?.groupes?.[id] ?? ""}</span>
                  </button>
                ))}
              </div>
              {triControle}
              {vuesControle}
            </div>
            )}

            {isLoading && !demo ? (
              <div className="k-entree flex justify-center py-16">
                <PenseeIA etat="searching" taille={40} />
              </div>
            ) : !tous.length ? (
              <div className="mt-4 rounded-carte border border-card-border bg-panel px-6 py-10 text-center text-[15px] text-ardoise">
                {nbDossiers === 0 ? "Aucun dossier. Créez le premier avec « Nouveau dossier »." : "Aucun dossier ne correspond à ta recherche."}
              </div>
            ) : vue === "apercu" ? (
              <div data-ancien={ancienne || undefined} className="k-entree mt-10 max-md:mt-6">
                <DossiersApercu menu={(d) => (d.demo ? null : <MenuDossier d={d} bouton="grid h-8 w-8 place-items-center rounded-full hover:bg-ctl" />)} dossiers={cumul.length ? cumul : tous} onFin={pageSuivante} pied={<div className="pt-6"><QuestionsMandataires /></div>} photos={source?.photos_equipe} entete={<div className="mb-3 flex items-center justify-between gap-2.5">{triControle}{vuesControle}</div>} onOuvrir={(d) => montrerDeal(d.deal_id)} onSurvol={(d) => survolerDossier(d.deal_id)} />
              </div>
            ) : vueListe ? (
              <div data-ancien={ancienne || undefined} className="k-entree mt-4">
                <ListeDossiers menu={(d) => (d.demo ? null : <MenuDossier d={d} bouton="grid h-8 w-8 place-items-center rounded-full hover:bg-ctl" />)} dossiers={tous} onOuvrir={(d) => montrerDeal(d.deal_id)} onSurvol={(d) => survolerDossier(d.deal_id)} />
              </div>
            ) : (
              // Les cartes de la maquette : 270 px au moins, 16 px entre elles, chacune à sa hauteur.
              <div data-ancien={ancienne || undefined} className="k-serie mt-4 grid items-start gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))" }}>
                {tous.map((d) => <CarteChiffresDossier key={d.deal_id} d={d} onOuvrir={() => montrerDeal(d.deal_id)} onSurvol={() => survolerDossier(d.deal_id)}
                  menu={d.demo ? null : <MenuDossier d={d} bouton="grid h-8 w-8 place-items-center rounded-full bg-panel-solid/80 hover:bg-ctl" />} />)}
              </div>
            )}
            {!isLoading && vue !== "apercu" && <Pages page={page} total={source?.total || 0} parPage={source?.par_page || 20} onPage={setPage} />}
            {/* Les mandataires qui écrivent sur un bien pas encore transféré : sous la liste, replié. */}
            {vue !== "apercu" && <QuestionsMandataires />}
          </div>
        )}

        {/* Changer les responsables d'un dossier */}
        <input ref={champPhoto} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; const id = photoPour.current; e.target.value = ""; if (f && id) changerPhoto.mutate({ id, fichier: f }); }} />
        {proprio && (
          <div className="animate-in fade-in duration-200 fixed inset-0 z-[60] flex items-center justify-center bg-fond/60 px-4 backdrop-blur-sm" onClick={() => setProprio(null)}>
            <div className="w-full max-w-md max-h-[calc(100dvh-32px)] overflow-y-auto rounded-[18px] border border-trait bg-surface-pleine p-6 max-md:p-5 shadow-[0_24px_60px_rgb(0_0_0/0.18)]" onClick={(e) => e.stopPropagation()}>
              <div className="mb-1 flex items-center justify-between">
                <h3 className="m-0 text-[17px] font-medium text-encre">Qui s'occupe du dossier ?</h3>
                <button onClick={() => setProprio(null)} className="text-ardoise hover:text-encre" aria-label="Fermer" style={{ background: "transparent" }}><X className="h-5 w-5" /></button>
              </div>
              <p className="m-0 mb-4 truncate text-[13px] text-ardoise">{proprio.titre}</p>
              <div className="mb-5 flex flex-wrap gap-2">
                {[...new Set([...ADMINS, ...proprio.choix])].map((a) => {
                  const actif = proprio.choix.includes(a);
                  return (
                    <button key={a} type="button"
                      onClick={() => setProprio((p) => ({ ...p, choix: actif ? p.choix.filter((x) => x !== a) : [...p.choix, a] }))}
                      className={`rounded-full border px-3.5 py-1.5 text-[13px] transition-colors ${actif ? "border-menthe bg-menthe/[0.12] text-encre" : "border-bord text-ardoise hover:border-bord-vif hover:text-encre"}`}
                      style={actif ? undefined : { background: "transparent" }}>
                      {a}
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-end gap-2.5">
                <button onClick={() => setProprio(null)} className="rounded-full border border-bord px-4 py-2 text-[13.5px] text-craie hover:border-bord-vif" style={{ background: "transparent" }}>Annuler</button>
                <button onClick={() => changerResponsables.mutate({ id: proprio.deal_id, responsables: proprio.choix })} disabled={!proprio.choix.length || changerResponsables.isPending}
                  className="inline-flex items-center gap-2 rounded-full bg-menthe px-5 py-2 text-[13.5px] text-sur-menthe hover:bg-menthe-survol disabled:opacity-50">
                  {changerResponsables.isPending && <Loader2 className="h-4 w-4 animate-spin" />}Enregistrer
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Nouveau dossier : nom + responsables */}
        {creationOuverte && (
          <div className="animate-in fade-in duration-200 fixed inset-0 z-[60] flex items-center justify-center bg-black/70 px-4" onClick={fermerCreation}>
            <div className="w-full max-w-md max-h-[calc(100dvh-32px)] overflow-y-auto bg-surface border border-trait rounded-lg p-6 max-md:p-5" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between mb-4">
                <h3 className="m-0 text-[18px] font-medium">Nouveau dossier</h3>
                <button onClick={fermerCreation} aria-label="Fermer" title="Fermer" className="text-ardoise hover:text-encre transition-colors"><X className="w-5 h-5" /></button>
              </div>

              <label className="block text-[11px] tracking-[0.14em] uppercase text-ardoise mb-1.5">Nom du dossier</label>
              <input
                autoFocus
                data-pilote="nom-dossier"
                value={nomDossier}
                onChange={(e) => { setNomDossier(e.target.value); setSimilaires(null); }}
                onKeyDown={(e) => { if (e.key === "Enter" && nomDossier.trim() && !similaires && !creerDossier.isPending) creerDossier.mutate({}); }}
                placeholder="Ex. : Boulangerie — Marseille République"
                className="w-full bg-surface border border-trait focus:border-menthe rounded-md px-3.5 py-2.5 text-[13.5px] text-encre outline-none placeholder:text-bord-vif transition-colors mb-4 max-md:text-[16px]"
              />

              <label className="block text-[11px] tracking-[0.14em] uppercase text-ardoise mb-1.5">Admins responsables</label>
              <div className="flex flex-wrap gap-2 mb-5">
                {ADMINS.map((a) => {
                  const actif = adminsChoisis.includes(a);
                  return (
                    <button
                      key={a}
                      data-admin={a}
                      onClick={() => setAdminsChoisis((l) => (actif ? l.filter((x) => x !== a) : [...l, a]))}
                      className={`px-3.5 py-1.5 rounded-full text-[12.5px] border transition-colors
                        ${actif ? "bg-menthe/[0.15] border-menthe text-menthe-clair" : "border-bord text-ardoise hover:text-encre hover:border-bord-vif"}`}
                    >
                      {a}
                    </button>
                  );
                })}
              </div>

              {similaires && (
                <div role="alert" data-pilote="similaires" className="mb-5 rounded-[16px] bg-encre/[0.05] p-3.5 duration-200 animate-in fade-in-0">
                  <p className="m-0 text-[14px] text-encre">Vous avez déjà {similaires.length > 1 ? "des dossiers" : "un dossier"} avec un nom similaire</p>
                  <div className="mt-2 flex flex-col gap-1">
                    {similaires.map((d) => (
                      <button key={d.deal_id} type="button" onClick={() => { fermerCreation(); montrerDeal(d.deal_id); }} title="Ouvrir ce dossier"
                        className="flex min-w-0 items-center justify-between gap-3 rounded-[10px] px-2.5 py-1.5 text-left text-[13.5px] text-craie transition-colors hover:bg-ctl hover:text-encre" style={{ background: "transparent" }}>
                        <span className="truncate">{d.titre}</span><span className="flex-none text-ardoise">Ouvrir</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2.5">
                <button onClick={fermerCreation}
                  className="bg-transparent border border-encre/[0.14] text-craie rounded-md px-4 py-2.5 text-[13.5px] font-semibold hover:bg-encre/[0.06] transition-colors">
                  Annuler
                </button>
                <button
                  data-pilote="creer-dossier"
                  onClick={() => creerDossier.mutate({ quandMeme: !!similaires })}
                  disabled={!nomDossier.trim() || creerDossier.isPending}
                  className="inline-flex items-center gap-2 bg-menthe text-sur-menthe rounded-full px-5 py-2.5 text-[13.5px] font-semibold disabled:opacity-50 hover:bg-menthe-survol transition-colors"
                >
                  {creerDossier.isPending ? <><Loader2 className="w-4 h-4 animate-spin" />Création…</> : similaires ? "Le créer quand même" : "Créer le dossier"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
  // La liste des Dossiers sans bande du haut (14 nov. 2026, Jules : « quand on voit tous les dossiers, la navbar comme
  // dans Projet, juste à gauche ») : le cadre en L ne vaut que pour un dossier ouvert.
  return vuePage;
}

const lireDossier = (id) => base44.request("GET", `/api/preanalyse/dossiers/${id}`);

// Mandats et Mémoire en petites icônes rondes (14 nov. 2026, Jules : « juste une petite icône, très sobre ») : le
// nom au survol, le point des messages non lus des mandataires gardé sur Mandats. Ronds en verre de 44 px depuis la
// refonte (4 déc. 2026) ; CLASSE_ICONE et les boutons Micro et Notes sont partagés avec Projets (socle/BoutonsEnTete).

/** La Mémoire Klocka (30 oct. 2026) : les fiches des biens gardées, à côté des Mandats. */
function LienMemoire() {
  return (
    <Link to="/Memoire" className={CLASSE_ICONE} aria-label="Mémoire" title="Mémoire">
      <Library className="h-[18px] w-[18px]" strokeWidth={1.8} />
    </Link>
  );
}

/** Les mandats reçus des mandataires (27 oct. 2026) : la page Mandats, avec ce qui attend Klocka. */
function LienMandats() {
  const { data } = useQuery({ queryKey: ["k-mandats"], queryFn: () => base44.request("GET", "/api/mandataire/admin/mandats"), refetchInterval: 60_000 });
  const nonLus = data?.non_lus || 0;
  // Hors maquette : le bouton ne paraît que lorsqu'un mandat attend Klocka (4 déc. 2026) ; sinon la page Mandats reste à
  // son adresse (/Mandats).
  if (!nonLus) return null;
  return (
    <Link to="/Mandats" className={CLASSE_ICONE} aria-label="Mandats" title="Mandats">
      <FileSignature className="h-[18px] w-[18px]" strokeWidth={1.7} />
      {nonLus > 0 && <span className="absolute -right-0.5 -top-0.5"><PointNouveau n={nonLus} /></span>}
    </Link>
  );
}

/**
 * Les mandataires qui écrivent à propos d'un bien pas encore transféré : il
 * n'a pas d'analyse, seulement sa conversation. Repliées par défaut : un
 * libellé discret, avec le nombre de non-lus, les ouvre.
 */
function QuestionsMandataires() {
  const { data } = useQuery({ queryKey: ["k-conversations"], queryFn: () => base44.request("GET", "/api/mandataire/admin/conversations"), refetchInterval: 20_000 });
  const [ouvert, setOuvert] = useState(false);
  const sansDossier = (data?.conversations || []).filter((c) => !c.deal_id);
  if (!sansDossier.length) return null;
  const nonLus = sansDossier.reduce((s, c) => s + (c.non_lus || 0), 0);
  const quand = (iso) => {
    if (!iso) return "";
    const t = new Date(iso);
    const hier = new Date(Date.now() - 86400000);
    if (t.toDateString() === new Date().toDateString()) return t.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    if (t.toDateString() === hier.toDateString()) return "hier";
    return t.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  };
  const initiales = (n = "") => String(n).split(/[\s.@]+/).filter(Boolean).map((x) => x[0]).join("").slice(0, 2).toUpperCase() || "?";
  return (
    <div className="pt-6">
      <button type="button" onClick={() => setOuvert((v) => !v)} aria-expanded={ouvert}
        className="inline-flex items-center gap-2 border-0 bg-transparent p-0 text-[13px] text-ardoise transition-colors hover:text-encre">
        {ouvert ? "Masquer les dossiers mandataires" : `Voir les dossiers mandataires (${sansDossier.length})`}
        {!ouvert && nonLus > 0 && <PointNouveau n={nonLus} />}
      </button>
      {ouvert && (
      <div className="k-serie k-serie-leve mt-3 grid grid-cols-1 gap-[18px] sm:grid-cols-2 lg:grid-cols-3">
        {sansDossier.map((c) => (
          <Link key={c.id} to={`/Conversations?dossier=${c.id}`}
            className={`${VERRE} flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:border-bord-vif`}>
            <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-relief text-[12px] font-semibold text-craie">{initiales(c.mandataire_nom)}</span>
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex justify-between gap-2"><span className="truncate text-[15px] font-medium text-encre">{String(c.bien).replace(/\s*\(.*?\)\s*/g, " ").trim()}</span><span className="flex-none text-[12px] text-brume">{quand(c.activite)}</span></span>
              <span className="truncate text-[13px] text-ardoise">{c.mandataire_nom}{c.dernier?.texte ? ` · ${c.dernier.texte}` : ""}</span>
            </span>
            {c.non_lus > 0 ? <PointNouveau n={c.non_lus} /> : <span className="h-2 w-2 flex-none" />}
          </Link>
        ))}
      </div>
      )}
    </div>
  );
}


/** Un écran assez large pour le chat et le dossier côte à côte. */
function useEcranLarge() {
  const requete = "(min-width: 1024px)";
  const [large, setLarge] = useState(() => typeof window !== "undefined" && window.matchMedia(requete).matches);
  useEffect(() => {
    const m = window.matchMedia(requete);
    const changer = () => setLarge(m.matches);
    m.addEventListener("change", changer);
    return () => m.removeEventListener("change", changer);
  }, []);
  return large;
}
