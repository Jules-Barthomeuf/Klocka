import React, { useEffect, useRef, useState, useMemo } from "react";
import { useUser } from "@/components/providers/UserProvider";
import { nouvelleSession, useSuiviSimulateur } from "@/lib/suivi-simulateur";
import BandeauObservation from "@/components/suivi/BandeauObservation";
import { titreSansAdresse } from "@/lib/titre-projet";
import { adresseAChercher } from "@/lib/adresse-projet";
import { EditionContext, ValeurEditable, ValeurForcee, TexteEditable, ChampsPersonnalises, useEdition, estMasque, BoutonMasquer, Bloc, nombreForce, COULEURS_DOC_PROJET } from "./EditionEnPlace";
import { rendementGlobalNetDuProjet } from "@/components/simulator/CalculFinancier";
import { useNavigate } from "react-router-dom";
import { createPageUrl } from "@/utils";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Download, X, ChevronLeft, ChevronRight, FileText, Eye, EyeOff, Sparkles, MapPin, Building2, Store, Users, FolderOpen, Calculator, Box } from "lucide-react";

// Une icône par onglet, au dessin des vues du simulateur (15 déc. 2026, Jules).
const ICONES_ONGLETS = { marche: MapPin, visite: Box, bien: Building2, locataire: Store, bail: FileText, copropriete: Users, documents_projet: FolderOpen, simulateur: Calculator };
import moment from "moment";
import "moment/locale/fr";
moment.locale("fr");
import { motion } from "framer-motion";
import { useCasesProjet, PanneauPiece, VueBail, BandesCases, TableauAG, dateFr } from "./CasesProjet";
import { DocumentsLecture } from "./DocumentsProjet";
import AssembleesGeneralesSection from "./AssembleesGeneralesSection";
import AssembleesDuDossier from "./AssembleesDuDossier";
import CoproImmeuble from "./CoproImmeuble";
import ImportCopro from "./ImportCopro";
import LocataireLiensSociaux from "./LocataireLiensSociaux";
import { J } from "@/design/jetons";
import MarcheProjet from "./MarcheProjet";
import VisiteProjet from "./VisiteProjet";
import StreetViewRue from "./StreetViewRue";
import { EnTeteOnglet, Carte, CarteNommee } from "./Cartes";
import { documentsParGroupe } from "@/lib/groupes-documents";
import BienProjet from "./BienProjet";
import LocataireProjet from "./LocataireProjet";
import { vueDe } from "@/lib/vue";
import { quotePartAffichee } from "../../../server/quote-part.js";

// Primitives partagées par les onglets, au registre de la maquette du 28 septembre (voir Cartes.jsx). Depuis le 29 déc.
// 2026 (Jules : « applique le même style de cartes partout »), comme dans Marché : le nom de chaque carte hors de la
// carte, en haut à gauche (CarteNommee), les cartes serrées, et plus de titre d'onglet au-dessus des cartes (la pastille
// de l'onglet ouvert le dit déjà).

// Le chapô (`right`) passe sous le titre : titre → sous-titre → chapô → chiffres.
function TabHeader({ title, subtitle = null, right = undefined }) {
  return (
    <div className="mb-5">
      <EnTeteOnglet titre={title} contexte={subtitle} className="" />
      {right && <div className="mt-5 max-md:mt-4 max-w-[880px]">{right}</div>}
    </div>
  );
}

// `zone` : où se rangent les chiffres ajoutés à la main dans cette bande (champs_personnalises, style « chiffre »).
function KpiStrip({ items, className = "", zone = null, project = null }) {
  const edition = useEdition();
  const enEdition = !!edition?.onChamp;
  const [menu, setMenu] = useState(false);
  const tous = project?.champs_personnalises || [];
  const ajoutes = zone ? tous.map((c, i) => ({ ...c, i })).filter((c) => c.zone === zone && c.style === "chiffre") : [];
  const list = [
    ...(items || []).filter(Boolean).filter((it) => !estMasque(edition, it.champ)),
    ...ajoutes.map((c) => ({ value: c.valeur || "—", label: c.label || "Titre", champ: `champs_personnalises.${c.i}.valeur`, champLabel: `champs_personnalises.${c.i}.label`, typeChamp: "text", ajoute: c.i })),
  ];
  // Ce qu'on a supprimé se remet, et un chiffre libre s'ajoute (30 oct. 2026, Jules : « comment on en rajoute une ? »).
  const masques = (items || []).filter(Boolean).filter((it) => estMasque(edition, it.champ));
  const remettre = (champ) => { edition.onChamp("champs_masques", (edition.masques || []).filter((m) => m !== champ), true); setMenu(false); };
  const ajouter = () => { edition.onChamp("champs_personnalises", [...tous, { id: `chiffre-${Date.now()}`, zone, style: "chiffre", label: "Titre", valeur: "" }], true); setMenu(false); };
  const retirer = (i) => edition.onChamp("champs_personnalises", tous.filter((_, k) => k !== i), true);
  const peutAjouter = enEdition && (zone || masques.length);
  if (!list.length && !peutAjouter) return null;
  return (
    <div className={`mb-5 ${className}`}>
      <Carte className="flex flex-wrap overflow-hidden">
        {list.map((it, i) => (
          <div key={it.champ || i} className={`flex-[1_1_200px] flex flex-col gap-2 p-4 ${i > 0 ? "border-l border-trait max-md:border-l-0 max-md:border-t" : ""}`}>
            <span className="text-[13px] text-ardoise flex items-center gap-1">
              {it.champLabel ? <ValeurEditable champ={it.champLabel} type="text">{it.label}</ValeurEditable> : it.label}
              {it.ajoute != null
                ? enEdition && <button type="button" onClick={() => retirer(it.ajoute)} aria-label="Supprimer de la page" title="Supprimer de la page" className="text-bord-vif hover:text-alerte transition-colors text-[12.5px] leading-none px-1 flex-shrink-0">×</button>
                : <BoutonMasquer champ={it.champ} />}
            </span>
            <span className={`text-[28px] max-md:text-[24px] font-medium tracking-[-0.02em] leading-tight whitespace-nowrap max-md:whitespace-normal ${it.accent ? "text-menthe" : "text-encre"}`} style={{ fontVariantNumeric: "tabular-nums" }}>
              <ValeurEditable champ={it.champ} type={it.typeChamp || "number"}>{it.value}</ValeurEditable>
            </span>
          </div>
        ))}
        {peutAjouter && (
          <div className={`relative flex flex-[0_0_auto] items-center p-4 ${list.length ? "border-l border-trait max-md:border-l-0 max-md:border-t" : ""}`}>
            <button type="button" onClick={() => setMenu((m) => !m)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-bord-doux px-3.5 text-[13px] text-ardoise transition-colors hover:border-bord-vif hover:text-encre" style={{ background: "transparent" }}>
              + Ajouter
            </button>
            {menu && (
              <div className="absolute right-4 top-[calc(100%-12px)] z-30 min-w-[220px] rounded-[12px] border border-bord-doux bg-surface-pleine p-1.5 shadow-[0_12px_32px_rgb(0_0_0/0.18)]">
                {masques.map((it) => (
                  <button key={it.champ} type="button" onClick={() => remettre(it.champ)} className="block w-full rounded-[8px] px-3 py-2 text-left text-[13.5px] text-craie hover:bg-relief hover:text-encre" style={{ background: "transparent" }}>{it.label}</button>
                ))}
                {zone && <button type="button" onClick={ajouter} className={`block w-full rounded-[8px] px-3 py-2 text-left text-[13.5px] text-craie hover:bg-relief hover:text-encre ${masques.length ? "border-t border-trait" : ""}`} style={{ background: "transparent" }}>Un chiffre libre</button>}
              </div>
            )}
          </div>
        )}
      </Carte>
    </div>
  );
}

// Tableau dans une carte : en-têtes gris, filets fins, chiffres alignés à droite.
function DataTable({ label, head, rows, align = undefined }) {
  if (!rows || rows.length === 0) return null;
  const cellAlign = (i) => (align?.[i] === "left" || (!align && i === 0) ? "text-left" : "text-right");
  return (
    <CarteNommee nom={label} className="mt-5">
      <div className="overflow-x-auto">
        <table className="w-full text-[14px]" style={{ fontVariantNumeric: "tabular-nums" }}>
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={i} className={`text-[13px] text-ardoise font-normal pb-2.5 whitespace-nowrap ${cellAlign(i)}`}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, ri) => (
              <tr key={ri} className="border-t border-trait">
                {r.map((c, ci) => {
                  const isObj = c !== null && typeof c === "object" && !React.isValidElement(c);
                  return (
                    <td key={ci} className={`py-3 align-top ${cellAlign(ci)} ${isObj && c.accent ? c.accent : ci === 0 ? "text-encre" : "text-craie"}`}>
                      {isObj ? c.value : c}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </CarteNommee>
  );
}

function EmptyTab({ text = "Aucune information dans cette partie" }) {
  return <Carte className="p-4"><p className="text-ardoise text-[14px] mb-0">{text}</p></Carte>;
}

// Une activité par tiret (26 nov. 2026, Jules : « vraiment sous forme de tiret, vraiment court ») : une ligne ou un
// point-virgule fait un tiret, le point final tombe.
function ListeTirets({ texte }) {
  const lignes = String(texte || "").split(/;|\n/).map((a) => a.trim().replace(/^[-–•]\s*/, "").replace(/\.$/, "")).filter(Boolean);
  return (
    <ul className="mb-0 list-none space-y-2 pl-0">
      {lignes.map((a, idx) => (
        <li key={idx} className="flex gap-2.5 text-[15px] leading-[1.5] text-craie"><span aria-hidden="true" className="text-ardoise">–</span><span>{a}</span></li>
      ))}
    </ul>
  );
}

function NotesBlock({ notes }) {
  if (!notes || notes.length === 0) return null;
  return (
    <CarteNommee nom="Notes" className="mt-5">
      <div className="flex flex-col">
        {notes.map((note, idx) => (
          <div key={idx} className={`py-3 ${idx > 0 ? "border-t border-trait" : "pt-0"}`}>
            {note.titre && <h4 className="text-encre text-[15px] font-medium mb-1.5">{note.titre}</h4>}
            <p className="text-[14px] text-craie leading-[1.75] whitespace-pre-wrap mb-0">{note.contenu}</p>
          </div>
        ))}
      </div>
    </CarteNommee>
  );
}

// Shared project display used by the client detail page and the public share page.
// `isAdmin` / `showAsClient` control admin-only bits; `isPublic` disables navigation to
// internal tools (simulator/comparator) for anonymous visitors.
// `apercuOnglet` : mode aperçu de l'éditeur admin — rend UNIQUEMENT le contenu
// de l'onglet demandé (marche, bien, locataire, bail, copropriete,
// documents_projet), sans hero, sans barre d'onglets ni rail IA.
// `modeEdition` + `onChamp` : éditeur admin — les chiffres deviennent des
// champs au clic, et le hero comme la synthèse financière sont masqués.
// `editeurDocuments` et `onPhotos` (éditeur seulement) : l'ajout de pièces dans
// l'onglet Documents, et le bouton Photos du hero ; le reste se modifie au clic.
// `ongletsCollants` : la rangée d'onglets reste en haut au défilement ; pas dans l'étape Projet d'un dossier (26 nov. 2026).
export default function ProjetContent({ project, isAdmin = false, showAsClient = true, isPublic = false, apercuOnglet = null, onOngletChange = null, sansBarreOnglets = false, panneauSimulateur = null, ongletsCollants = true, modeEdition = false, onChamp = null, ongletsSupplementaires = [], simulateurDansLaPage = false, ongletDemande = null, editeurDocuments = null, onPhotos = null, sources = null, onSource = null, elementChoisi = null, onElement = null, onIA = null, iaOuverte = false }) {
  const navigate = useNavigate();
  const [selectedImage, setSelectedImage] = useState(null);
  // Les adresses de photos qui ne répondent plus : un hébergeur disparu ne
  // doit pas condamner les suivantes.
  const [urlsMortes, setUrlsMortes] = useState(() => new Set());
  // Les photos qui répondent encore ; le compteur du hero les fait défiler.
  const photosVivantes = (project.photos || []).filter((u) => u && !urlsMortes.has(u));
  const [indexPhoto, setIndexPhoto] = useState(0);
  const photoMontree = photosVivantes.length ? photosVivantes[indexPhoto % photosVivantes.length] : null;
  const rueDisponible = !!(project.adresse_complete || (project.latitude && project.longitude));
  // Le hero montre la photo, ou l'une des deux vues : la carte Google, ou Street View.
  const [vue, setVue] = useState(null); // null | "maps" | "street"
  const streetView = vue === "street";
  const vueMaps = vue === "maps";
  const basculerVue = (v) => setVue((x) => (x === v ? null : v));
  // La pièce ouverte à droite quand on clique une case.
  const [piece, setPiece] = useState(null);
  const cases = useCasesProjet(project, isPublic);
  const avecAssemblees = !!cases?.assemblees?.length;
  const enPlace = cases?.locataire?.find((c) => c.id === "en_place");
  const [ongletChoisi, setOngletActif] = useState("marche");
  // Le panneau d'édition choisit la section : la page la suit.
  useEffect(() => { if (ongletDemande) setOngletActif(ongletDemande); }, [ongletDemande]);
  // Un onglet se masque en entier (16 nov. 2026, Jules) : « onglet:<id> » dans champs_masques. Masqué, il disparaît de la
  // barre du client ; dans l'éditeur il reste, pâle, avec « Afficher l'onglet ».
  const enEditionPage = !!(modeEdition && onChamp);
  const masquesOnglets = new Set((project?.champs_masques || []).filter((c) => String(c).startsWith("onglet:")).map((c) => c.slice(7)));
  // La visite virtuelle (28 déc. 2026, Jules : « un onglet Visite à droite de Marché ») : l'équipe la voit toujours (pour
  // déposer les photos et lancer) ; le client, une fois la visite faite. Pas sur le lien public : ses images sont réservées
  // aux personnes connectées.
  const equipeVisite = (isAdmin && !showAsClient && !isPublic) || enEditionPage;
  const avecVisite = equipeVisite || (!isPublic && !!project?.visite_3d?.visite);
  const ONGLETS_BASE = [
    { v: "marche", l: "Marché" }, ...(avecVisite ? [{ v: "visite", l: "Visite" }] : []), { v: "bien", l: "Bien" }, { v: "locataire", l: "Locataire" },
    { v: "bail", l: "Analyse du bail" }, { v: "copropriete", l: "Copropriété" }, { v: "documents_projet", l: "Documents" },
  ];
  const ongletsVisibles = ONGLETS_BASE.filter((o) => enEditionPage || !masquesOnglets.has(o.v));
  const premierVisible = ongletsVisibles[0]?.v || "marche";
  const ongletActif = apercuOnglet || (!enEditionPage && masquesOnglets.has(ongletChoisi) ? premierVisible : ongletChoisi);
  // Le suivi du client sur son projet (10 déc. 2026, Jules : « voir sur quel onglet il a passé le plus de temps ») : le
  // temps par onglet, la notification de l'équipe et « Voir son écran » (src/lib/suivi-simulateur.js). Les clients
  // seulement : ni l'équipe, ni les mandataires, ni l'éditeur, ni le lien public.
  const moi = useUser();
  const sessionSuivi = useRef(null);
  if (!sessionSuivi.current) sessionSuivi.current = nouvelleSession();
  const observe = useSuiviSimulateur({ actif: moi?.role === "user" && !isPublic && !modeEdition && !apercuOnglet, session: sessionSuivi.current, vue: ongletActif, projet: titreSansAdresse(project.titre, project.adresse_complete) || project.titre || null, projetId: project.id, lieu: "projet" });
  const basculerOnglet = (v) => {
    const liste = project?.champs_masques || [];
    const cle = `onglet:${v}`;
    onChamp("champs_masques", liste.includes(cle) ? liste.filter((c) => c !== cle) : [...liste, cle], true);
  };
  // Le simulateur complet : dans la page quand l'éditeur le fournit (les paramètres, puis le simulateur), sinon la page Simulateur.
  const ouvrirSimulateur = () => {
    if (simulateurDansLaPage && panneauSimulateur) { setOngletActif("simulateur"); onOngletChange?.("simulateur"); return; }
    navigate(`${createPageUrl("SimulateurRentabilite")}?projectId=${project.id}`);
  };

  const formatCurrency = (value) => {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    }).format(Math.round(value || 0));
  };

  // Calcul du prix de revient à partir des données du simulateur
  const prixBienNegocie = project.sim_prix_bien_negocie || 0;
  const tauxDroitsEnregistrement = project.sim_droits_enregistrement || 8;
  const tauxFeesKlocka = project.sim_fees_klocka || 8;
  const feesKlockaType = project.sim_fees_klocka_type || "pourcentage";
  const tauxIncentiveKlocka = project.sim_incentive_klocka || 20;
  const prixBienFAI = project.sim_prix_bien_fai || prixBienNegocie;
  const commissionAgentActive = project.sim_commission_agent_active || false;
  const commissionAgentInclusFAI = project.sim_commission_agent_inclus_fai ?? true;
  const tauxCommissionAgent = project.sim_commission_agent || 5;
  const commissionAgentType = project.sim_commission_agent_type || "pourcentage";
  const honorairesCA = commissionAgentActive ? (commissionAgentType === "fixe" ? tauxCommissionAgent : prixBienNegocie * (tauxCommissionAgent / 100)) : 0;
  const prixHorsDroits = commissionAgentInclusFAI ? (prixBienNegocie - honorairesCA) : prixBienNegocie;
  const droitsEnregistrement = prixHorsDroits * (tauxDroitsEnregistrement / 100);
  const feesKlocka = feesKlockaType === "fixe" ? tauxFeesKlocka : prixBienNegocie * (tauxFeesKlocka / 100);
  const incentiveKlocka = Math.max(0, (prixBienFAI > 0 ? prixBienFAI : prixBienNegocie) - prixBienNegocie) * (tauxIncentiveKlocka / 100);
  const totalFraisKlocka = feesKlocka + incentiveKlocka;
  const fraisDivers = (project.sim_frais_dossier_bancaire || 0) + (project.sim_cout_creation_societe || 0) + (project.sim_frais_courtage || 0);

  // Une valeur forcée dans l'éditeur l'emporte sur le calcul, et se
  // répercute sur ce qui en découle (rendement, prix au m²).
  const prixRevientCalcule = nombreForce(project, "prix_revient") ?? (prixBienNegocie > 0
    ? prixBienNegocie + droitsEnregistrement + totalFraisKlocka + fraisDivers + (commissionAgentInclusFAI ? 0 : honorairesCA)
    : project.sim_prix_revient && project.sim_prix_revient > 0 ? project.sim_prix_revient : project.prix_acquisition || 0);

  const loyerAnnuel = project.sim_loyer_initial_ht || project.loyer_annuel_ht || 0;

  // Le rendement global net, celui du simulateur : loyers nets de charges,
  // moyennés jusqu'à la revente, calculés ici avec le même moteur et les
  // paramètres du projet, pour qu'il suive la dernière saisie. Jamais le loyer
  // de la première année sur le prix de revient (6 oct. 2026, demande de
  // Jules). Une valeur forcée dans l'éditeur l'emporte ; le chiffre enregistré
  // par le simulateur ne sert qu'à défaut de prix ou de loyer.
  const rendementGlobalNet = useMemo(() => rendementGlobalNetDuProjet(project), [project]);
  const rendementLocatifNetCalcule = nombreForce(project, "rendement_net")
    ?? rendementGlobalNet
    ?? (project.sim_rendement_locatif_global_net > 0 ? project.sim_rendement_locatif_global_net : 0);

  // Clé Embed API extraite en variable d'environnement (VITE_GOOGLE_MAPS_API_KEY).
  const mapsKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || "";
  // L'adresse d'abord, avec la ville du projet : les coordonnées enregistrées
  // sont parfois le centre de la commune (l'Hôtel de Ville au lieu du local).
  const adresseCarte = adresseAChercher(project);
  const mapUrl = !mapsKey ? null :
    adresseCarte ?
    `https://www.google.com/maps/embed/v1/place?key=${mapsKey}&q=${encodeURIComponent(adresseCarte)}&zoom=15` :
    project.latitude && project.longitude ?
    `https://www.google.com/maps/embed/v1/place?key=${mapsKey}&q=${project.latitude},${project.longitude}&zoom=15` :
    null;

  const googleMapsLink = adresseCarte ?
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adresseCarte)}` :
    project.latitude && project.longitude ?
    `https://www.google.com/maps?q=${project.latitude},${project.longitude}` :
    null;

  // Valeurs dérivées consommées par les onglets éditoriaux
  const fmtNum = (v) => (v || v === 0 ? Number(v).toLocaleString('fr-FR') : '—');
  const fmtPct = (v, digits = 2) => (v == null ? '—' : `${Number(v).toFixed(digits).replace('.', ',')} %`);
  const surfaceRef = project.sim_surface > 0 ? project.sim_surface : project.surface_m2 || 0;
  const loyerM2 = surfaceRef > 0 && loyerAnnuel > 0 ? Math.round(loyerAnnuel / surfaceRef) : project.loyer_m2_an || 0;
  const prixM2Revient = surfaceRef > 0 && prixRevientCalcule > 0 ? Math.round(prixRevientCalcule / surfaceRef) : 0;
  const valeurLocativeSecteur = project.marche_baux_moyenne || project.marche_offre_moyenne || 0;
  const ecartValeurLocative = valeurLocativeSecteur > 0 && loyerM2 > 0
    ? ((loyerM2 - valeurLocativeSecteur) / valeurLocativeSecteur) * 100
    : null;
  const anneesRestantesBail = project.echeance_bail && moment(project.echeance_bail).isValid()
    ? Math.max(0, moment(project.echeance_bail).diff(moment(), 'years', true))
    : null;

  // Lien vers le simulateur public (accessible sans compte) — reprend les paramètres du projet
  const openPublicSimulator = () => {
    const simParams = {
      surface: project.sim_surface || 0,
      loyerInitialHTHC: project.sim_loyer_initial_ht || 0,
      loyerSoumisTVA: project.sim_loyer_soumis_tva || false,
      tauxTVA: project.sim_taux_tva || 20,
      chargesCoproRefacturables: project.sim_charges_refacturable !== false,
      chargesCopropriete: project.sim_charges_copropriete || 0,
      taxeFonciereRefacturable: project.sim_taxe_refacturable !== false,
      taxeFonciere: project.sim_taxe_fonciere || 0,
      gestionLocative: project.sim_gestion_locative || 0,
      comptabilite: project.sim_comptabilite || 600,
      chargesDiverses: project.sim_charges_diverses || 0,
      assurancePNE: project.sim_assurance_pne || 400,
      fraisDossierBancaire: project.sim_frais_dossier_bancaire || 1000,
      fraisCourtage: project.sim_frais_courtage || 0,
      coutCreationSociete: project.sim_cout_creation_societe || 1000,
      prixBienFAI: project.sim_prix_bien_fai || 0,
      prixBienNegocie: project.sim_prix_bien_negocie || 0,
      tauxCommissionAgent: project.sim_commission_agent || 5,
      commissionAgentType: project.sim_commission_agent_type || "pourcentage",
      commissionAgentInclusFAI: project.sim_commission_agent_inclus_fai ?? true,
      commissionAgentActive: project.sim_commission_agent_active || false,
      tauxDroitsEnregistrement: project.sim_droits_enregistrement || 8,
      tauxFeesKlocka: project.sim_fees_klocka || 8,
      feesKlockaType: project.sim_fees_klocka_type || "pourcentage",
      tauxIncentiveKlocka: project.sim_incentive_klocka || 20,
      apport: project.sim_apport || 0,
      dureeCredit: project.sim_duree_credit || 20,
      tauxInteret: project.sim_taux_interet || 3.7,
      tauxAssuranceCredit: project.sim_taux_assurance || 0.25,
      indexation: project.sim_indexation_loyers || 2,
      anneeRevente: project.sim_annee_revente || 20,
      tauxCommissionAgentRevente: project.sim_commission_agent_revente || 5,
      rendementBrutAcheteur: project.sim_rendement_capital || 6.5,
    };
    window.open(`${createPageUrl("SimulateurPublic")}?data=${encodeURIComponent(JSON.stringify(simParams))}`, '_blank');
  };

  // Contexte toujours fourni : les champs supprimés doivent disparaître pour
  // le client aussi. Seul `onChamp` distingue le mode édition.
  const contexteEdition = useMemo(
    () => ({
      onChamp: modeEdition && onChamp ? onChamp : null,
      valeurs: project,
      masques: project?.champs_masques || [],
      // Le mode Sources de l'éditeur (14 oct. 2026) : chaque chiffre dit d'où il vient au survol.
      sources: sources || null,
      surSource: onSource || null,
      // Le design des éléments (28 oct. 2026) : gardé sur le projet, appliqué pour tous ; le clic en Éditeur ouvre le panneau.
      styles: project?.styles || {},
      onChoisir: modeEdition && onChamp ? onElement : null,
      choisi: modeEdition ? elementChoisi : null,
    }),
    [modeEdition, onChamp, project, sources, onSource, elementChoisi, onElement]
  );

  return (
    <EditionContext.Provider value={contexteEdition}>
    <BandeauObservation noms={observe} />
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.4 }}
      // `overflow-x-clip` et non `hidden` : `hidden` crée un conteneur de
      // défilement qui neutralise le `sticky` du rail d'analyse.
      className="projet-editorial k-sobre font-projet min-h-screen text-encre overflow-x-clip" style={COULEURS_DOC_PROJET}>

      {/* Le carrousel en grand : toutes les photos, on avance à la main
          (flèches à l'écran ou du clavier), jamais tout seul. */}
      <Dialog open={!!selectedImage} onOpenChange={() => setSelectedImage(null)}>
        <DialogContent
          className="max-w-[100vw] max-h-[100vh] w-screen h-screen max-md:h-[100dvh] max-md:max-h-[100dvh] p-0 bg-black/90 border-none [&>button]:hidden"
          onKeyDown={(e) => {
            const liste = photosVivantes;
            const n = liste.indexOf(selectedImage);
            if (liste.length < 2 || n < 0) return;
            if (e.key === "ArrowRight") setSelectedImage(liste[(n + 1) % liste.length]);
            if (e.key === "ArrowLeft") setSelectedImage(liste[(n - 1 + liste.length) % liste.length]);
          }}
        >
          <div className="relative w-full h-full flex items-center justify-center">
            <button type="button" onClick={() => setSelectedImage(null)} aria-label="Fermer"
              className="absolute top-6 right-6 max-md:top-[max(12px,env(safe-area-inset-top))] max-md:right-3 z-10 grid h-11 w-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors">
              <X className="h-5 w-5" />
            </button>
            {photosVivantes.length > 1 && (
              <>
                <button type="button" aria-label="Photo précédente"
                  onClick={() => { const n = photosVivantes.indexOf(selectedImage); setSelectedImage(photosVivantes[(n - 1 + photosVivantes.length) % photosVivantes.length]); }}
                  className="absolute left-6 max-md:left-2 top-1/2 z-10 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors">
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button type="button" aria-label="Photo suivante"
                  onClick={() => { const n = photosVivantes.indexOf(selectedImage); setSelectedImage(photosVivantes[(n + 1) % photosVivantes.length]); }}
                  className="absolute right-6 max-md:right-2 top-1/2 z-10 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 transition-colors">
                  <ChevronRight className="h-6 w-6" />
                </button>
                <span className="absolute bottom-6 max-md:bottom-[max(16px,env(safe-area-inset-bottom))] left-1/2 z-10 -translate-x-1/2 rounded-full bg-white/10 px-3 py-1 text-[13px] text-white" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {photosVivantes.indexOf(selectedImage) + 1} / {photosVivantes.length}
                </span>
              </>
            )}
            {selectedImage && <img src={selectedImage} alt="Photo agrandie" className="max-w-[90vw] max-h-[86vh] object-contain rounded-[12px]" />}
          </div>
        </DialogContent>
      </Dialog>

      {/* Le hero (maquette du 28 septembre) : la photo dans une carte arrondie,
          des pilules en verre en haut, l'étape et le titre en bas à gauche, et
          une carte en verre pour les deux chiffres et le simulateur. Masqué en
          aperçu d'onglet seulement : l'éditeur montre la page entière. Retiré dans l'onglet Visite (28 déc. 2026, Jules :
          « on ne doit plus avoir tout ceci, juste en dessous ») : la barre des onglets et la visite, sans la photo. */}
      {!apercuOnglet && ongletActif !== "visite" && (
      <div className={sansBarreOnglets ? "" : "px-4 pt-4 max-md:px-3 max-md:pt-3"}>
      <div className="relative flex min-h-[440px] max-md:min-h-[380px] flex-col gap-8 max-md:gap-6 overflow-hidden rounded-[18px] bg-relief pt-5 pb-6 pl-10 pr-6 max-md:px-4 max-md:pb-4">
        {streetView ? (
          <StreetViewRue project={project} />
        ) : vueMaps && mapUrl ? (
          // Toute la carte, jusqu'en haut : les boutons flottent dessus, à droite,
          // et le retour aux projets s'efface pour laisser la fiche du lieu lisible.
          <iframe src={mapUrl} className="absolute inset-0 h-full w-full" style={{ border: 0 }} loading="lazy" referrerPolicy="no-referrer-when-downgrade" title="Carte Google du projet" allowFullScreen />
        ) : photoMontree ? (
          <img
            key={photoMontree}
            src={photoMontree}
            alt=""
            onError={() => setUrlsMortes((s) => new Set(s).add(photoMontree))}
            onClick={() => setSelectedImage(photoMontree)}
            className="absolute inset-0 h-full w-full cursor-pointer object-cover"
          />
        ) : mapUrl ? (
          <iframe src={mapUrl} className="absolute inset-0 w-full h-full" style={{ border: 0 }} loading="lazy" referrerPolicy="no-referrer-when-downgrade" title="Carte du projet" />
        ) : (
          // Sans photo ni carte, la trame est sombre dans les deux thèmes : le titre posé dessus reste blanc (30 oct. 2026).
          <div className="k-sur-photo absolute inset-0" style={{ background: "repeating-linear-gradient(135deg, rgb(var(--k-encre-rgb) / .05) 0 12px, rgb(var(--k-encre-rgb) / .02) 12px 24px), rgb(var(--k-surface-pleine-rgb))" }} />
        )}
        {/* En Street View comme sur la carte, ni voile ni habillage : la vue se manipule. */}
        {!vue && (
          <div className="absolute inset-0 pointer-events-none" style={{ background: "linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(0,0,0,0.6) 100%)" }} />
        )}

        <div className="pointer-events-none relative -ml-4 flex items-center justify-between gap-3 max-md:ml-0 max-md:items-start [&_button]:pointer-events-auto">
          {!modeEdition && !isPublic && !vueMaps ? (
            <button
              onClick={() => navigate(createPageUrl(isAdmin && !showAsClient ? "AdminProjets" : "MesProjets"))}
              className="k-verre-photo inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-[13px]"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Projets
            </button>
          ) : <span />}
          {/* Au téléphone, quatre pilules ne tiennent pas sur 300 px : elles
              passent à la ligne, calées à droite. */}
          <div className="flex gap-2 items-center max-md:flex-wrap max-md:justify-end max-md:min-w-0">
            {modeEdition && onPhotos && (
              <button onClick={onPhotos} className="k-verre-photo inline-flex h-8 items-center rounded-full px-3.5 text-[13px]">Photos</button>
            )}
            {mapUrl && (
              <button onClick={() => basculerVue("maps")} aria-pressed={vueMaps} className="k-verre-photo inline-flex h-8 items-center rounded-full px-3.5 text-[13px]">
                {vueMaps ? "Fermer la carte" : "Vue Maps"}
              </button>
            )}
            {mapsKey && rueDisponible && (
              <button onClick={() => basculerVue("street")} aria-pressed={streetView} className="k-verre-photo inline-flex h-8 items-center rounded-full px-3.5 text-[13px]">
                {streetView ? "Fermer Street View" : "Street View"}
              </button>
            )}
            {/* Le compteur fait avancer la photo du hero, à la main. */}
            {!vue && photosVivantes.length > 1 && (
              <button
                onClick={() => setIndexPhoto((i) => (i + 1) % photosVivantes.length)}
                aria-label="Photo suivante"
                className="k-verre-photo inline-flex h-8 items-center gap-1 rounded-full px-3.5 text-[13px]"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {(indexPhoto % photosVivantes.length) + 1} / {photosVivantes.length}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Habillage masqué en Street View pour laisser le panorama réactif :
            le titre à gauche, les deux chiffres à droite, à même la photo. Le champ du titre (une zone de texte) reçoit
            les clics lui aussi (14 déc. 2026, Jules : « modifier le titre en cliquant dessus, ça ne marche pas ») : sans
            lui, le clic passait à la photo et le champ se refermait aussitôt. */}
        <div className={`k-sur-photo pointer-events-none relative mt-auto flex flex-wrap items-end justify-between gap-x-10 gap-y-5 pb-2 pr-4 max-md:pr-0 [&_button]:pointer-events-auto [&_input]:pointer-events-auto [&_textarea]:pointer-events-auto ${vue ? "hidden" : ""}`} style={{ color: "white" }}>
          <div className="flex-[1_1_360px] min-w-0 max-w-[760px]">
            <h1 className="m-0 text-[40px] max-md:text-[28px] font-medium leading-[1.1] tracking-[-0.02em]" style={{ textWrap: "pretty", color: "white" }}>
              <ValeurEditable champ="titre" type="text">{titreSansAdresse(project.titre, project.adresse_complete)}</ValeurEditable>
            </h1>
            {/* L'adresse, modifiable sur place dans l'éditeur (la carte et le secteur en partent). */}
            {modeEdition && onChamp ? (
              <p className="m-0 mt-2 text-[15px] text-white/80">
                <ValeurEditable champ="adresse_complete" type="text" titre="Adresse du bien">{project.adresse_complete || "Ajouter l'adresse du bien"}</ValeurEditable>
              </p>
            ) : project.adresse_complete ? (
              // En présentation aussi, sous le titre (10 nov. 2026, Jules : « on doit bien voir l'adresse dessous »).
              <p className="m-0 mt-2 text-[15px] text-white/80">{project.adresse_complete}</p>
            ) : null}
          </div>
          <Bloc id="hero-chiffres" titre="Prix de revient et rendement">
          <div className="flex gap-12 max-md:gap-8" style={{ fontVariantNumeric: "tabular-nums" }}>
            <div className="flex flex-col gap-1.5">
              <span className="text-[40px] max-md:text-[26px] leading-[1.1] tracking-[-0.02em] whitespace-nowrap"><ValeurForcee cle="prix_revient">{prixRevientCalcule > 0 ? formatCurrency(prixRevientCalcule) : "—"}</ValeurForcee></span>
              <span className="text-[13px] text-white/75">Prix de revient</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[40px] max-md:text-[26px] leading-[1.1] tracking-[-0.02em] text-menthe whitespace-nowrap"><ValeurForcee cle="rendement_net">{rendementLocatifNetCalcule > 0 ? `${Number(rendementLocatifNetCalcule).toFixed(1).replace('.', ',')} %` : "—"}</ValeurForcee></span>
              <span className="text-[13px] text-white/75">Rendement net</span>
            </div>
          </div>
          </Bloc>
        </div>
      </div>
      </div>
      )}

      <div className={apercuOnglet
        ? "px-3 py-3"
        : sansBarreOnglets ? "pt-6 pb-[72px]" : "px-[clamp(20px,4vw,56px)] pt-7 pb-[72px] max-md:px-4"}>
        <div className="min-w-0">
        {/* Le bandeau de synthèse (prix, loyer, rendement, bail restant, verdict, Historique) retiré de sous les photos le
            28 déc. 2026 (Jules : « enlève ») ; BandeauSynthese.jsx gardé, plus monté. */}
        {/* La visite au-dessus de la barre des onglets (28 déc. 2026, Jules : « la barre des onglets sous la visite 3D ») :
            le titre et la scène ici, les surfaces et les photos de l'équipe sous la barre. */}
        {avecVisite && ongletActif === "visite" && !apercuOnglet && <div className="mb-2"><VisiteProjet project={project} equipe={equipeVisite} partie="haut" /></div>}
        <Tabs value={ongletActif} onValueChange={(v) => { setOngletActif(v); onOngletChange?.(v); }} className="w-full">
          {/* L'éditeur en écran scindé a ses onglets soulignés dans son en-tête (18 oct. 2026) : ici, seul le simulateur reste, sous la photo. */}
          {/* L'éditeur prend la même barre que le projet en ligne (14 nov. 2026, Jules : « dans la création de projet, je
              veux que la barre de navigation, ce soit celle-ci ») : les onglets en pilules, « Simulateur complet → » à droite,
              qui ouvre dans la page les paramètres et le simulateur (panneauSimulateur). L'onglet choisi et le bouton à la
              couleur système, blancs au survol (même jour, Jules : « que ça pète d'un coup, juste blanc »). */}
          {!apercuOnglet && (
          // La barre reste en haut au défilement, sans bande de fond : seules
          // les deux pilules, en verre, passent au-dessus du contenu.
          // Page publique : pas de barre du haut au téléphone, la barre colle en haut.
          // Au téléphone, une seule rangée : les onglets défilent, le
          // simulateur garde sa place à droite sous un nom court.
          <div className={`${ongletsCollants ? `sticky top-0 ${isPublic ? "" : "max-md:top-[var(--k-haut-mobile,3.5rem)]"}` : "relative"} z-30 -mx-2 mb-10 max-md:mb-7 flex flex-wrap max-md:flex-nowrap items-center justify-center gap-1.5 px-2 py-3`}>
          {/* Une barre autour de tous les menus (15 déc. 2026, Jules) : fond `ctl`, bord doux, en verre ; les pastilles
              dedans sans fond, celle de l'onglet ouvert en `seg-on` (.k-barre-pastilles, index.css). */}
          <div className="k-barre-pastilles inline-flex max-w-full max-md:min-w-0 items-center gap-1 rounded-full border border-bord-doux bg-ctl p-1 backdrop-blur-xl">
          {/* Au dessin des onglets du simulateur (5 déc. 2026, Jules : « la navigation dans le projet, dans le bon style ») :
              le `k-seg`, fond `ctl`, la pastille `seg-on` de l'onglet ouvert qui glisse d'un onglet à l'autre. */}
          {/* Les pastilles du simulateur (15 déc. 2026, Jules : « les menus du projet comme dans le simulateur, avec IA et
              tout ») : une pastille ronde par onglet, l'icône puis le nom, IA en tête en étincelles pleines. */}
          <TabsList className="h-auto max-w-full max-md:min-w-0 max-md:flex-shrink inline-flex items-center justify-start gap-1.5 overflow-x-auto rounded-none border-0 bg-transparent p-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" style={{ WebkitOverflowScrolling: 'touch' }}>
            {/* IA s'ouvre et se referme du même bouton, comme dans le simulateur (16 nov. 2026 : le chat du projet). */}
            {onIA && (
              <button type="button" onClick={onIA} aria-pressed={iaOuverte} title={iaOuverte ? "Fermer le chat" : "Ouvrir le chat"} className="k-pastille-ronde flex-none">
                <Sparkles strokeWidth={1.6} fill="currentColor" />IA
              </button>
            )}
            {[
              ...ongletsVisibles,
              // Onglets ajoutés par l'éditeur (simulateur…) : la barre les
              // affiche, leur contenu est rendu par le parent.
              ...ongletsSupplementaires.map((o) => ({ v: o.value, l: o.label })),
            ].map(({ v, l }) => {
              const Icone = ICONES_ONGLETS[v] || Calculator;
              return (
              // Au survol d'un onglet, en Éditeur, l'œil le masque ou le réaffiche pour le client (16 nov. 2026, Jules).
              <TabsTrigger key={v} value={v} title={masquesOnglets.has(v) ? "Onglet masqué pour le client" : undefined} className={`k-pastille-ronde group/onglet flex-none ${masquesOnglets.has(v) ? "[&>.k-nom]:line-through [&>.k-nom]:opacity-50 " : ""}h-[30px] gap-1.5 rounded-full !bg-transparent pb-0 pl-2.5 pr-3 pt-0 text-[14px] font-medium normal-case tracking-normal text-encre shadow-none hover:!bg-seg-on data-[state=active]:!bg-seg-on data-[state=active]:shadow-none after:hidden`}>
                <Icone strokeWidth={2.4} />
                <span className="k-nom">{l}</span>
                {enEditionPage && ONGLETS_BASE.some((o) => o.v === v) && (
                  <span role="button" tabIndex={-1} aria-label={masquesOnglets.has(v) ? `Afficher l'onglet ${l}` : `Masquer l'onglet ${l}`} title={masquesOnglets.has(v) ? "Afficher l'onglet pour le client" : "Masquer l'onglet pour le client"}
                    onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); basculerOnglet(v); }}
                    className="relative -mr-1.5 inline-grid h-5 w-5 place-items-center rounded-full hover:bg-encre/15">
                    {/* L'œil toujours visible, barré quand l'onglet est masqué (15 déc. 2026, Jules). */}
                    {masquesOnglets.has(v) ? <EyeOff className="!h-3 !w-3" /> : <Eye className="!h-3 !w-3" />}
                  </span>
                )}
              </TabsTrigger>
              );
            })}
          </TabsList>
          <div className="max-md:flex-shrink-0">
            <button
              onClick={isPublic ? openPublicSimulator : ouvrirSimulateur}
              aria-pressed={simulateurDansLaPage ? ongletActif === "simulateur" : undefined}
              className="k-pastille-ronde"
            >
              {/* Le simulateur en pastille, comme les onglets, la rangée centrée (15 déc. 2026, Jules). */}
              <Calculator strokeWidth={2.4} />Simulateur
            </button>
          </div>
          </div>
          </div>
          )}

          <TabsContent value="marche">
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4 }}>
              <MarcheProjet project={project} isPublic={isPublic} prixM2Revient={prixM2Revient} loyerM2={loyerM2} equipe={isAdmin && !showAsClient && !isPublic} />

              <Bloc id="marche-notes" titre="Notes du marché"><NotesBlock notes={[...(project.notes_secteur || []), ...(project.notes_marche || [])]} /></Bloc>

              {!project.ville_habitants_agglo && !project.ville_revenu_median && !project.adresse_complete
                && !project.marche_prix_m2_median && !project.marche_offre_moyenne && !project.marche_baux_moyenne
                && !project.notes_secteur?.length && !project.notes_marche?.length && !modeEdition && <EmptyTab />}
              {/* Les champs ajoutés dans l'ancien onglet Secteur vivent ici désormais. */}
              <ChampsPersonnalises zone="secteur" project={project} />
              <ChampsPersonnalises zone="marche" project={project} />
            </motion.div>
          </TabsContent>

          {avecVisite && (
            <TabsContent value="visite">
              <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4 }}>
                <VisiteProjet project={project} equipe={equipeVisite} partie={apercuOnglet ? "tout" : "bas"} />
              </motion.div>
            </TabsContent>
          )}

          <TabsContent value="bien">
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4 }}>
              <BienProjet project={project} isPublic={isPublic} />
            </motion.div>
          </TabsContent>

          <TabsContent value="locataire">
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4 }}>
              <LocataireProjet project={project} friseLue={cases?.frise} siren={cases?.siren_locataire} isPublic={isPublic}
                entre={<LocataireLiensSociaux partie="fiches" project={project} siren={cases?.siren_locataire} isPublic={isPublic} />}
                aDroite={<LocataireLiensSociaux project={project} siren={cases?.siren_locataire} isPublic={isPublic} />} />

              {project.bilans_locataire && project.bilans_locataire.length > 0 && (
                <Bloc id="locataire-bilans" titre="Santé financière"><DataTable
                  label="Santé financière — comptes déposés"
                  head={['Exercice', 'Document', '']}
                  align={['left', 'left', 'right']}
                  rows={[...project.bilans_locataire].sort((a, b) => (b.annee || '').localeCompare(a.annee || '')).map((bilan) => [
                    bilan.annee || '—',
                    { value: <a href={bilan.url} target="_blank" rel="noopener noreferrer" className="text-craie hover:text-menthe-clair transition-colors">{bilan.nom}</a> },
                    { value: <a href={bilan.url} target="_blank" rel="noopener noreferrer" className="text-menthe-clair text-[12.5px] hover:text-encre transition-colors">Télécharger</a> },
                  ])}
                /></Bloc>
              )}

              <Bloc id="locataire-notes" titre="Notes du locataire"><NotesBlock notes={project.notes_locataire} /></Bloc>

              {!project.nom_locataire && !project.activite_locataire && loyerAnnuel <= 0 && !project.echeance_bail
                && (!project.notes_locataire || project.notes_locataire.length === 0) && !modeEdition && <EmptyTab />}
              <ChampsPersonnalises zone="locataire" project={project} />
            </motion.div>
          </TabsContent>

          <TabsContent value="bail">
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4 }}>
              <VueBail cases={cases} project={project} onSource={setPiece} />
            </motion.div>
          </TabsContent>

          <TabsContent value="copropriete">
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4 }}>
              {/* L'immeuble en 3D et ses assemblées (29 déc. 2026, Jules). Des PV d'exemple ne se montrent qu'à l'équipe. */}
              {(project.copro_3d?.immeuble || project.copro_3d?.scene) && (!project.copro_3d.exemple || (!isPublic && (isAdmin || enEditionPage))) && (
                <Bloc id="copro-3d" titre="L'immeuble et ses assemblées"><CoproImmeuble copro={project.copro_3d} /></Bloc>
              )}


              {/* Avec les assemblées de l'Analyse, ni les points du PV ni les résolutions en texte : le tableau seul (26 nov. 2026,
                  Jules : « ne mets pas les points, ne mets pas synthèse, juste le tableau »). */}
              {!avecAssemblees && (modeEdition || (cases?.copropriete || []).some((c) => c.valeur)
                || Object.entries(project?.cases_forcees || {}).some(([cle, f]) => cle.startsWith("copropriete.") && f?.valeur)) && (
              <>
              <Bloc id="copro-pv" titre="PV d'assemblée générale">
              <CarteNommee nom="PV d'assemblée générale" className="mb-5">
                <TableauAG cases={cases?.copropriete} project={project} />
              </CarteNommee>
              </Bloc>
              {/* Les impayés ne sont pas une résolution : ils restent une case, dans leur propre bloc, qui se masque sans
                  masquer le PV, et l'inverse (22 déc. 2026, Nora, validé par Jules). */}
              {(modeEdition || (cases?.copropriete || []).some((c) => c.id === "impayes_copro" && c.valeur) || project?.cases_forcees?.["copropriete.impayes_copro"]?.valeur) && (
              <Bloc id="copro-impayes" titre="Impayés de la copropriété" className="mb-5">
                <BandesCases zone="copropriete" cases={(cases?.copropriete || []).filter((c) => c.id === "impayes_copro")} project={project} />
              </Bloc>
              )}
              </>
              )}

              <Bloc id="copro-chiffres" titre="Chiffres de la copropriété">
              <KpiStrip zone="copro-chiffres" project={project} items={[
                // En édition, chaque case est là même vide, pour être remplie (14 oct. 2026, Jules : « chaque chiffre modifiable »).
                (modeEdition || quotePartAffichee(project.quote_part_lot)) && { value: quotePartAffichee(project.quote_part_lot) || '—', label: 'Quote-part du lot', champ: 'quote_part_lot', typeChamp: 'text' },
                (modeEdition || project.charges_copropriete > 0) && { value: project.charges_copropriete > 0 ? `${fmtNum(project.charges_copropriete)} €` : '—', label: 'Charges annuelles', champ: 'charges_copropriete' },
                (modeEdition || project.provision_charges > 0) && { value: project.provision_charges > 0 ? `${fmtNum(project.provision_charges)} €` : '—', label: 'Provision pour charges', champ: 'provision_charges' },
                (modeEdition || project.taxe_fonciere_an > 0) && { value: project.taxe_fonciere_an > 0 ? `${fmtNum(project.taxe_fonciere_an)} €` : '—', label: 'Taxe foncière /an', accent: 'text-menthe', champ: 'taxe_fonciere_an' },
                (modeEdition || project.type_construction) && { value: project.type_construction || '—', label: 'Type de construction', champ: 'type_construction', typeChamp: 'text' },
              ]} />
              </Bloc>

              {(project.activites_autorisees || project.activites_interdites) && (
                <div className="grid md:grid-cols-2 gap-5 mb-5">
                  {project.activites_autorisees && (
                    <Bloc id="copro-autorisees" titre="Activités autorisées">
                    <CarteNommee nom="Activités autorisées" className="h-full">
                      <TexteEditable champ="activites_autorisees">
                      <ListeTirets texte={project.activites_autorisees} />
                      </TexteEditable>
                    </CarteNommee>
                    </Bloc>
                  )}
                  {project.activites_interdites && (
                    <Bloc id="copro-interdites" titre="Activités interdites">
                    <CarteNommee nom="Activités interdites" className="h-full">
                      <TexteEditable champ="activites_interdites">
                      <ListeTirets texte={project.activites_interdites} />
                      </TexteEditable>
                    </CarteNommee>
                    </Bloc>
                  )}
                </div>
              )}

              {project.synthese_assemblee_generale && project.synthese_assemblee_generale.trim() && (
                <Bloc id="copro-synthese" titre="Synthèse de l'assemblée générale">
                <CarteNommee nom="Synthèse de l'assemblée générale" className="mb-5">
                  <TexteEditable champ="synthese_assemblee_generale"><p className="text-[15px] leading-[1.8] text-craie whitespace-pre-wrap mb-0">{project.synthese_assemblee_generale}</p></TexteEditable>
                </CarteNommee>
                </Bloc>
              )}

              {!avecAssemblees && (project.resolutions_votees || project.resolutions_refusees) && (
                <div className="grid md:grid-cols-2 gap-5 mb-5">
                  {project.resolutions_votees && (
                    <Bloc id="copro-votees" titre="Résolutions votées">
                    <CarteNommee nom="Résolutions votées" className="h-full">
                      <TexteEditable champ="resolutions_votees"><p className="text-[15px] leading-[1.8] text-craie whitespace-pre-wrap mb-0">{project.resolutions_votees}</p></TexteEditable>
                    </CarteNommee>
                    </Bloc>
                  )}
                  {project.resolutions_refusees && (
                    <Bloc id="copro-refusees" titre="Résolutions non acceptées">
                    <CarteNommee nom="Résolutions non acceptées" className="h-full">
                      <TexteEditable champ="resolutions_refusees"><p className="text-[15px] leading-[1.8] text-craie whitespace-pre-wrap mb-0">{project.resolutions_refusees}</p></TexteEditable>
                    </CarteNommee>
                    </Bloc>
                  )}
                </div>
              )}

              {/* Les assemblées de l'Analyse (les PV d'AG lus, leurs résolutions gardées, leurs notes), à la place de la synthèse
                  des assemblées générales (26 nov. 2026, Jules) ; sans dossier lu, la synthèse écrite à la main d'avant. */}
              {cases?.assemblees?.length
                ? <Bloc id="copro-ag-analyse" titre="Assemblées générales"><AssembleesDuDossier assemblees={cases.assemblees} onSource={isPublic ? null : setPiece} apercu={!isPublic} dealId={project.deal_id || null} projectId={project.id} editable={enEditionPage} /></Bloc>
                : <Bloc id="copro-ag" titre="Assemblées générales"><AssembleesGeneralesSection project={project} isAdmin={isAdmin && !showAsClient} showAsClient={showAsClient} /></Bloc>}
              <Bloc id="copro-notes" titre="Notes de la copropriété"><NotesBlock notes={project.notes_libres} /></Bloc>

              {project.charges_copropriete <= 0 && !project.type_construction && project.taxe_fonciere_an <= 0
                && project.provision_charges <= 0 && !quotePartAffichee(project.quote_part_lot)
                && !project.activites_autorisees && !project.activites_interdites
                && !project.synthese_assemblee_generale && !avecAssemblees && !modeEdition && <EmptyTab />}
              <ChampsPersonnalises zone="copropriete" project={project} />
              {/* Les photos de l'extérieur, à part de celles de la visite (29 déc. 2026, Jules) : l'équipe seule. */}
              {equipeVisite && <ImportCopro project={project} />}
            </motion.div>
          </TabsContent>

          <TabsContent value="documents_projet">
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4 }}>
              {modeEdition && editeurDocuments}

              {/* En édition, la liste est celle de l'éditeur (avec le retrait) : elle ne se montre pas deux fois. */}
              {/* En vue client, plus de carte à points (26 nov. 2026, Jules) : les parties de l'éditeur, en lecture, les pièces en
                  vignettes qui s'ouvrent au clic (DocumentsProjet.jsx). */}
              {modeEdition && editeurDocuments ? null : project.fichiers_projet && project.fichiers_projet.length > 0 ? (
                <DocumentsLecture project={project} isPublic={isPublic} />
              ) : (
                <EmptyTab text="Aucun document disponible pour ce projet." />
              )}
              <ChampsPersonnalises zone="documents_projet" project={project} />
            </motion.div>
          </TabsContent>

          {/* Le Simulateur de l'éditeur, dans la page comme les autres onglets (9 nov. 2026, Jules). */}
          {ongletActif === "simulateur" && panneauSimulateur && (
            <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4 }}>
              <TabHeader title="Simulateur" />
              {panneauSimulateur}
            </motion.div>
          )}
        </Tabs>

        </div>

      </div>
    </motion.div>
    <PanneauPiece piece={piece} onFermer={() => setPiece(null)} />
    </EditionContext.Provider>
  );
}