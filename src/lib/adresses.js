// Les adresses des pages, en français : /Connexion plutôt que /Home.
//
// Le nom interne d'une page (Home, Dashboard, AdminProjets…) ne change pas :
// le code, le menu, les réglages enregistrés et le suivi d'usage le lisent.
// Seule l'adresse affichée dans le navigateur est traduite, ici et nulle part
// ailleurs. L'ancienne adresse reste ouverte et renvoie vers la nouvelle :
// un favori, un lien déjà envoyé par mail ou par AK continue de marcher.

export const ADRESSES = {
  Home: "Connexion",
  Dashboard: "TableauDeBord",
  // Le Dashboard de l'équipe (12 déc. 2026) : d'abord /Aujourdhui, /Dashboard étant l'ancienne adresse de l'Assistant ;
  // /Dashboard depuis le 13 déc. 2026 (Jules : « je veux que ce soit /dashboard »). /Aujourdhui y renvoie, l'Assistant
  // garde /TableauDeBord.
  DashboardEquipe: "Dashboard",
  AdminProjets: "Projets",
  MesProjets: "MesProjets",
  MesPresentations: "MesPresentations",
  ProjetDetail: "Projet",
  ProjetPublic: "ProjetPublic",
  Analyse: "Dossiers",
  Prospection: "Prospection",
  Relances: "Relances",
  OffMarket: "OffMarket",
  Outils: "Outils",
  Cerveau: "Intelligence",
  SuiviTesteur: "SuiviTesteur",
  SuiviChat: "SuiviChat",
  SuiviHaka: "SuiviHaka",
  Automatismes: "Automatismes",
  AValider: "AValider",
  SuiviReunion: "SuiviReunion",
  SuiviCorrections: "SuiviCorrections",
  SuiviSimulateur: "SuiviSimulateur",
  SuiviAeo: "SuiviAeo",
  Statistiques: "Statistiques",
  Levres: "Levres",
  Jeux: "Jeux",
  // Les textes de l'équipe, sans auteur (21 déc. 2026, Jules).
  Secrets: "Secrets",
  // Les notes libres de chacun (21 déc. 2026, Jules).
  Notes: "Notes",
  // La page Semaine s'appelle Agenda depuis le 16 oct. 2026 (Jules) ; /Semaine y mène.
  Semaine: "Agenda",
  ImpressionPresentation: "ImpressionPresentation",
  ImpressionAvis: "ImpressionAvis",
  DepotVendeur: "DepotVendeur",
  // Le jeton suit dans le chemin : /data-room/:jeton (7 nov. 2026).
  DataRoomAcquereur: "data-room",
  ImpressionTeaser: "ImpressionTeaser",
  ImpressionLoi: "ImpressionLoi",
  ALX: "ALX",
  ALXAtelier: "ALXAtelier",
  ALXVilles: "ALXVilles",
  ALXCible: "ALXCible",
  ALXBilan: "ALXBilan",
  ALXEntrainement: "ALXEntrainement",
  Monitoring: "Suivi",
  CoutsIA: "CoutsIA",
  SuiviAppels: "SuiviAppels",
  SuiviMandataires: "SuiviMandataires",
  SuiviActivite: "SuiviActivite",
  MandataireTableauDeBord: "MonTableauDeBord",
  AdminSuggestions: "Feedback",
  Feedback: "MonFeedback",
  SimulateurRentabilite: "Simulateur",
  SimulateurPublic: "SimulateurPublic",
  TableauProjection: "Projection",
  Comparateur: "Comparateur",
  AdminClients: "Clients",
  AdminUtilisateurs: "Utilisateurs",
  AdminModeles: "Modeles",
  AdminAccesCrm: "AccesCRM",
  Agents: "Agents",
  Offres: "Offres",
  Emailing: "Emailing",
  AdminPresentations: "Presentations",
  AdminLeadMagnets: "LeadMagnets",
  AdminRessources: "GestionRessources",
  Ressources: "Ressources",
  // Le plan patrimoine du client (13 déc. 2026, Jules).
  PlanPatrimoine: "Patrimoine",
  // Se former (5 déc. 2026, Jules) : les exercices des clients.
  Formation: "SeFormer",
  AdminPortail: "Portails",
  AdminMandataires: "Mandataires",
  AdminEquipe: "Equipe",
  MandataireProspection: "MandataireProspection",
  MandataireClients: "MandataireClients",
  MandataireDocuments: "Bibliotheque",
  MandataireEstimation: "EstimationMandataire",
  MandataireMandat: "MandatMandataire",
  MandataireDossier: "DossierMandataire",
  MandataireBiens: "Biens",
  MandataireMarche: "MiseEnMarche",
  MandataireOffMarket: "MandataireOffMarket",
  MandataireProjets: "ProjetsMandataire",
  ConversationsMandataires: "Conversations",
  // Les mandats reçus des mandataires, côté Klocka (27 oct. 2026).
  MandatsMandataires: "Mandats",
  MemoireKlocka: "Memoire",
  // Twenty CRM dans Klocka (5 nov. 2026).
  CrmTwenty: "CRM",
  // Déclarée pour que /tokimo, en minuscules, soit reconnue aussi : sans elle, la barre de Klocka revenait (7 déc. 2026).
  Tokimo: "Tokimo",
  Portail: "Portail",
  Portail2Fois: "PortailDeuxFois",
  AdminBrouillons: "Verification",
  AdminBanque: "GestionBancaire",
  Banque: "DossierBancaire",
  AdminSignup: "Inscription",
  Personnalisation: "Personnalisation",
  BaseDonneesMarche: "DonneesMarche",
  Famille: "Famille",
  Familles: "Familles",
  MonCompte: "MonCompte",
  Questionnaire: "Questionnaire",
  Vision: "Vision",
  FeuilleDeRoute: "FeuilleDeRoute",
  QuizInvestisseur: "QuizInvestisseur",
  Formulaire: "Formulaire",
  // La page publique de l'offre (30 oct. 2026, Jules).
  NotreOffre: "NotreOffre",
  VisionRetraite: "VisionRetraite",
  OutilInvestisseur: "OutilInvestisseur",
  Alexis: "Alexis",
  Bienvenue: "Bienvenue",
  Installer: "Installer",
  KData: "KData",
  KZoning: "KZoning",
  KExpertise: "KExpertise",
  KEstimation: "Estimation",
  ValeurLocative: "ValeurLocative",
  KFoncier: "KFoncier",
  KPatrimoine: "KPatrimoine",
  KProspective: "KProspective",
  KTransactions: "KTransactions",
  KVacance: "KVacance",
};

/** L'adresse française d'une page, sans la barre : « Dashboard » → « TableauDeBord ». */
export const adresseDe = (page) => ADRESSES[page] || String(page || "").replace(/ /g, "-");

// L'adresse, ou l'ancien nom, en minuscules → le nom interne.
const PAR_ADRESSE = new Map();
// Les adresses d'abord, les anciens noms ensuite et seulement s'ils sont
// libres : « Feedback » est l'adresse de la page admin (AdminSuggestions),
// l'ancien nom de la page client ne doit pas la recouvrir.
for (const [page, adresse] of Object.entries(ADRESSES)) {
  PAR_ADRESSE.set(adresse.toLowerCase(), page);
}
for (const page of Object.keys(ADRESSES)) {
  if (!PAR_ADRESSE.has(page.toLowerCase())) PAR_ADRESSE.set(page.toLowerCase(), page);
}
// L'ancienne préanalyse est devenue les dossiers.
PAR_ADRESSE.set("preanalyse", "Analyse");
// La première adresse du Dashboard de l'équipe (12 déc. 2026).
PAR_ADRESSE.set("aujourdhui", "DashboardEquipe");
PAR_ADRESSE.set("note", "Notes");
// Le Suivi des transactions, supprimé le 13 déc. 2026 : ses liens mènent au Dashboard.
PAR_ADRESSE.set("suivitransactions", "DashboardEquipe");

/**
 * Le nom interne de la page d'un chemin : « /TableauDeBord » rend « Dashboard »,
 * « /Dashboard » rend « DashboardEquipe » (13 déc. 2026). La racine rend « » ; un segment inconnu est
 * rendu tel quel.
 */
export function pageDeChemin(chemin) {
  const segment = String(chemin || "").replace(/^\/+/, "").split(/[/?#]/)[0];
  if (!segment) return "";
  return PAR_ADRESSE.get(segment.toLowerCase()) || segment;
}

/** Ce chemin est-il celui d'une page de l'application, sans rien derrière (« /Projets », pas « /attente.html ») ? */
export const estUnePage = (chemin) => PAR_ADRESSE.has(String(chemin || "").replace(/^\/+|\/+$/g, "").toLowerCase());
