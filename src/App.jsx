import './App.css'
import { lazy, Suspense, useEffect, useState } from 'react'
import { appliquerPrefs, lirePrefs } from '@/lib/personnalisation'
import { adresseDe, pageDeChemin } from '@/lib/adresses'
import { createPageUrl } from '@/utils'
import BarriereErreur from '@/components/BarriereErreur'
import { Toaster as AvisToaster } from "@/components/ui/avis"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import VisualEditAgent from '@/lib/VisualEditAgent'
import NavigationTracker from '@/lib/NavigationTracker'
import { pagesConfig } from './pages.config'
import { BrowserRouter as Router, Route, Routes, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { EN_APERCU, direPret } from '@/lib/apercu';
import BandeauPresentation from '@/components/BandeauPresentation';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
const AdminPortail = lazy(() => import('@/pages/AdminPortail'));

const AdminBrouillons = lazy(() => import('@/pages/AdminBrouillons'));
// La Gestion bancaire retirée (25 nov. 2026, Jules : « enlève cette page, je veux aller sur Présentation bancaire ») : son
// adresse renvoie aux Présentations bancaires ; le fichier de la page reste, débranché.
const AdminBanque = () => <VersAdresse page="AdminPresentations" />;
const Banque = lazy(() => import('@/pages/Banque'));

const Portail = lazy(() => import('@/pages/Portail'));
const Bienvenue = lazy(() => import('@/pages/Bienvenue'));
const Installer = lazy(() => import('@/pages/Installer'));
const Alexis = lazy(() => import('@/pages/Alexis'));

// Ce qu'un client peut ouvrir : son parcours, ses projets, ses outils. Tout le
// reste appartient à l'équipe.
const PAGES_CLIENT = new Set([
  'Home', 'Dashboard', 'Questionnaire', 'MesProjets', 'ProjetDetail',
  'SimulateurRentabilite', 'TableauProjection', 'Ressources', 'Vision', 'Comparateur',
  'MonCompte', 'Feedback', 'Famille', 'Familles', 'Personnalisation', 'MesPresentations', 'Formation',
  // 'PlanPatrimoine' : caché aux clients pour l'instant (16 déc. 2026, Jules).
]);
// Les pages d'un mandataire dont le nom ne commence pas par « Mandataire » : le CRM, dans Klocka depuis le 5 nov. 2026
// (3 déc. 2026, Jules : « il clique sur Twenty et ça le laisse sur l'assistant ») ; le serveur lui donne les droits de K Partners.
const PAGES_MANDATAIRE_EN_PLUS = new Set(['CrmTwenty']);
const Portail2Fois = lazy(() => import('@/pages/Portail2Fois'));
const SimulateurPublic = lazy(() => import('@/pages/SimulateurPublic'));
const ProjetPublic = lazy(() => import('@/pages/ProjetPublic'));
const FeuilleDeRoute = lazy(() => import('@/pages/FeuilleDeRoute'));
const QuizInvestisseur = lazy(() => import('@/pages/QuizInvestisseur'));
const Formulaire = lazy(() => import('@/pages/Formulaire'));
const NotreOffre = lazy(() => import('@/pages/NotreOffre'));
const VisionRetraite = lazy(() => import('@/pages/VisionRetraite'));
const OutilInvestisseur = lazy(() => import('@/pages/OutilInvestisseur'));
const Analyse = lazy(() => import('@/pages/Analyse'));
const Monitoring = lazy(() => import('@/pages/Monitoring'));
const CoutsIA = lazy(() => import('@/pages/CoutsIA'));
const SuiviAppels = lazy(() => import('@/pages/SuiviAppels'));
const SuiviExtension = lazy(() => import('@/pages/SuiviExtension'));
const VisioEssai = lazy(() => import('@/pages/VisioEssai'));
const SuiviMandataires = lazy(() => import('@/pages/SuiviMandataires'));
const SuiviActivite = lazy(() => import('@/pages/SuiviActivite'));
const MandataireTableauDeBord = lazy(() => import('@/pages/MandataireTableauDeBord'));
const SuiviTesteur = lazy(() => import('@/pages/SuiviTesteur'));
const ImpressionPresentation = lazy(() => import('@/pages/ImpressionPresentation'));
const ImpressionAvis = lazy(() => import('@/pages/ImpressionAvis'));
const DepotVendeur = lazy(() => import('@/pages/DepotVendeur'));
const SignerBon = lazy(() => import('@/pages/SignerBon'));
const DataRoomAcquereur = lazy(() => import('@/pages/DataRoomAcquereur'));
const ImpressionTeaser = lazy(() => import('@/pages/ImpressionTeaser'));
const ImpressionLoi = lazy(() => import('@/pages/ImpressionLoi'));
const SuiviChat = lazy(() => import('@/pages/SuiviChat'));
// Haka (17 oct. 2026) : la file À valider, et son Suivi.
const AValider = lazy(() => import('@/pages/AValider'));
const SuiviHaka = lazy(() => import('@/pages/SuiviHaka'));
const Automatismes = lazy(() => import('@/pages/Automatismes'));
// Modèles (26 oct. 2026) : les documents de Klocka et de K Partners, dans Administration.
const AdminModeles = lazy(() => import('@/pages/AdminModeles'));
const AdminAccesCrm = lazy(() => import('@/pages/AdminAccesCrm'));
const SauvegardeMonday = lazy(() => import('@/pages/SauvegardeMonday'));
const SuiviReunion = lazy(() => import('@/pages/SuiviReunion'));
// Suivi > Corrections (13 nov. 2026, Jules) : ce que l'équipe corrige sur les projets rentrés, et ce qu'on en apprend.
const SuiviCorrections = lazy(() => import('@/pages/SuiviCorrections'));
const SuiviSimulateur = lazy(() => import('@/pages/SuiviSimulateur'));
const SuiviAeo = lazy(() => import('@/pages/SuiviAeo'));
const Statistiques = lazy(() => import('@/pages/Statistiques'));
// La lecture sur les lèvres (18 déc. 2026, Jules) : apprendre ses mots et les essayer ; hors du menu.
const Levres = lazy(() => import('@/pages/Levres'));
// La planche de la carte des transactions (24 nov. 2026), pour l'équipe, hors menu.
const PlancheCarte = lazy(() => import('@/pages/PlancheCarte'));
const PlancheVacance = lazy(() => import('@/pages/PlancheVacance'));
const PlancheRichesse = lazy(() => import('@/pages/PlancheRichesse'));
const PlancheCashFlow = lazy(() => import('@/pages/PlancheCashFlow'));
const PlancheTableau = lazy(() => import('@/pages/PlancheTableau'));
const PlancheCartes = lazy(() => import('@/pages/PlancheCartes'));
const PlancheVisio = lazy(() => import('@/pages/PlancheVisio'));
const PlancheRecoupement = lazy(() => import('@/pages/PlancheRecoupement'));
const PlancheRelances = lazy(() => import('@/pages/PlancheRelances'));
const PlancheRelancesUne = lazy(() => import('@/pages/PlancheRelancesUne'));
const PlancheRelation = lazy(() => import('@/pages/PlancheRelation'));
const PlancheRelationLayout = lazy(() => import('@/pages/PlancheRelationLayout'));
const PlancheOngletsRelation = lazy(() => import('@/pages/PlancheOngletsRelation'));
const PlancheVueRelances = lazy(() => import('@/pages/PlancheVueRelances'));
const PlancheMailRelance = lazy(() => import('@/pages/PlancheMailRelance'));
const PlancheSuivis = lazy(() => import('@/pages/PlancheSuivis'));
const PlancheClients = lazy(() => import('@/pages/PlancheClients'));
const PlancheFicheClient = lazy(() => import('@/pages/PlancheFicheClient'));
const PlancheFondFiche = lazy(() => import('@/pages/PlancheFondFiche'));
const PlancheMomentsForts = lazy(() => import('@/pages/PlancheMomentsForts'));
const Brief = lazy(() => import('@/pages/Brief'));
const LimitesKlock = lazy(() => import('@/pages/LimitesKlock'));
const PlancheTransactions = lazy(() => import('@/pages/PlancheTransactions'));
const PlanchePriorites = lazy(() => import('@/pages/PlanchePriorites'));
const PlancheEntonnoir = lazy(() => import('@/pages/PlancheEntonnoir'));
const PlancheSuiviPieces = lazy(() => import('@/pages/PlancheSuiviPieces'));
const PlancheDataRoom = lazy(() => import('@/pages/PlancheDataRoom'));
const PlancheAutres = lazy(() => import('@/pages/PlancheAutres'));
const PlancheFiche = lazy(() => import('@/pages/PlancheFiche'));
const PlancheCalendrier = lazy(() => import('@/pages/PlancheCalendrier'));
const PlancheDossier = lazy(() => import('@/pages/PlancheDossier'));
const PlancheProjet = lazy(() => import('@/pages/PlancheProjet'));
const PrototypeProjet = lazy(() => import('@/pages/PrototypeProjet'));
const PlancheChoix = lazy(() => import('@/pages/PlancheChoix'));
const PlancheContexteClient = lazy(() => import('@/pages/PlancheContexteClient'));
const AppelFenetre = lazy(() => import('@/pages/AppelFenetre'));
const Appeler = lazy(() => import('@/pages/Appeler'));
const Enregistrer = lazy(() => import('@/pages/Enregistrer'));
const ProspectionMandataires = lazy(() => import('@/pages/ProspectionMandataires'));
const Jeux = lazy(() => import('@/pages/Jeux'));
const Secrets = lazy(() => import('@/pages/Secrets'));
const Notes = lazy(() => import('@/pages/Notes'));
// Se former, l'espace de formation des clients (5 déc. 2026, Jules).
const Formation = lazy(() => import('@/pages/Formation'));
// Le plan patrimoine du client (13 déc. 2026, Jules) : ses projets à venir, année par année, sur 20 à 30 ans.
const PlanPatrimoine = lazy(() => import('@/pages/PlanPatrimoine'));
const Semaine = lazy(() => import('@/pages/Semaine'));
// Productivité (28 nov. 2026, Jules) : sa journée, ses pauses et le temps qui reste avant la prochaine.
const DashboardEquipe = lazy(() => import('@/pages/DashboardEquipe'));
const AdminModeleZone = lazy(() => import('@/pages/AdminModeleZone'));
const AdminPresentations = lazy(() => import('@/pages/AdminPresentations'));
import { useCurrentUser } from '@/components/hooks/useCurrentUser';
import { ENTREES_CLIENT, MENU_ADMIN, MENU_MANDATAIRE } from '@/lib/menu';
import { prechargerEnFond } from '@/lib/precharger';
import { PersonnalisationProvider, usePersonnalisation } from '@/components/providers/PersonnalisationProvider';
import EcranChargement from "@/components/ui/EcranChargement";
import { noterArrivee } from "@/lib/arrivee-page";
import { LiensInternes } from "@/lib/aller";

const { Pages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

// Le temps qu'une page arrive. Même signe que les autres attentes de
// l'application : on ne change pas de vocabulaire selon ce qu'on attend.
// Entre deux pages, la même animation que partout (16 oct. 2026, Jules : « harmonise »).
// Depuis le 14 nov. 2026 (Jules) : l'écran noir avec « Klocka » et sa bande de lumière, à la place de l'animation de la marque.
const EnChargement = () => <EcranChargement plein />;

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <>{children}</>;

// L'attente d'une page, dans la page seulement (21 oct. 2026, Jules : « naviguer est super lent ») : la barre et le
// cadre restent, et rien ne s'affiche les 300 premières millisecondes, pour ne pas faire clignoter un chargement court.
// Tout l'écran, barre comprise (14 nov. 2026, Jules : « l'écran noir doit être sur tout l'écran »).
const PageEnChargement = () => <EcranChargement plein delai={300} />;

// Le cadre (barre latérale, cloche, fenêtres) monté une fois pour toutes les pages : il ne se reconstruit plus à
// chaque clic, et ses requêtes ne repartent plus. La page change dans l'Outlet ; on remonte en haut à chaque page.
const CadrePersistant = () => {
  const location = useLocation();
  const page = pageDeChemin(location.pathname) || mainPageKey;
  useEffect(() => { window.scrollTo(0, 0); noterArrivee(); }, [location.pathname]);
  // Les pages du menu se téléchargent en fond, une fois l'application ouverte : le premier clic n'attend plus.
  const { data: moi } = useCurrentUser();
  useEffect(() => {
    if (!moi?.role) return undefined;
    const menu = moi.role === 'mandataire' ? MENU_MANDATAIRE : moi.role === 'admin' ? MENU_ADMIN : [...ENTREES_CLIENT, { cle: 'ProjetDetail' }];
    return prechargerEnFond(menu.flatMap((x) => [x.cle, ...(x.entrees || []).flatMap((e) => [e.cle, ...(e.aussi || [])])]));
  }, [moi?.role]);
  return (
    <LayoutWrapper currentPageName={page}>
      <LiensInternes publique={estPublique} />
      <Suspense fallback={<PageEnChargement />}><Outlet /></Suspense>
    </LayoutWrapper>
  );
};

// La page d'ouverture : celle que la personne a choisie dans Personnalisation,
// sinon la page principale. Elle ne vaut que pour la racine : un lien direct
// vers une page reste un lien direct.
const PageDOuverture = () => {
  const { prefs } = usePersonnalisation();
  // Une page d'ouverture qui n'existe plus (Fiches, Import de projets, Validations, retirées le 14 oct. 2026) est ignorée.
  if (prefs.accueil && prefs.accueil !== mainPageKey && (Pages[prefs.accueil] || PAGES_MANUELLES[prefs.accueil])) return <Navigate to={createPageUrl(prefs.accueil)} replace />;
  return <MainPage />;
};

// Une ancienne adresse (/Preanalyse, /Aujourdhui…) renvoie à la nouvelle, en
// gardant la suite (?deal_id=, #session=) : les liens déjà envoyés marchent.
const VersAdresse = ({ page }) => {
  const location = useLocation();
  return <Navigate to={`${createPageUrl(page)}${location.search}${location.hash}`} replace />;
};

// Les routes d'une page : son adresse française, et son ancien nom qui y
// renvoie quand les deux diffèrent (voir src/lib/adresses.js).
const routesDe = (page, element) => {
  const routes = [<Route key={page} path={`/${adresseDe(page)}`} element={element} />];
  // L'ancien nom ne renvoie que s'il n'est pas devenu l'adresse d'une autre page : /Dashboard est celle du Dashboard de
  // l'équipe depuis le 13 déc. 2026, plus l'ancienne de l'Assistant.
  if (page.toLowerCase() !== adresseDe(page).toLowerCase() && pageDeChemin(`/${page}`) === page) routes.push(<Route key={`${page}-ancienne`} path={`/${page}`} element={<VersAdresse page={page} />} />);
  return routes;
};

// Les pages publiques : liens de paiement, projets partagés, invitations.
const PAGES_PUBLIQUES = {
  Bienvenue: <Bienvenue />,
  Installer: <Installer />,
  Portail: <Portail />,
  Portail2Fois: <Portail2Fois />,
  SimulateurPublic: <SimulateurPublic />,
  ProjetPublic: <ProjetPublic />,
  FeuilleDeRoute: <FeuilleDeRoute />,
  QuizInvestisseur: <QuizInvestisseur />,
  // Les formulaires des lead magnets et des webinaires (8 nov. 2026, Jules).
  Formulaire: <Formulaire />,
  // L'offre Klocka, publique (30 oct. 2026, Jules).
  NotreOffre: <NotreOffre />,
  VisionRetraite: <VisionRetraite />,
  OutilInvestisseur: <OutilInvestisseur />,
  // Ouverte par le navigateur du serveur pour tirer le PDF d'une présentation (12 oct. 2026).
  ImpressionPresentation: <ImpressionPresentation />,
  ImpressionAvis: <ImpressionAvis />,
  DepotVendeur: <DepotVendeur />,
  // Le bon de visite signé à distance par le visiteur (7 nov. 2026).
  SignerBon: <SignerBon />,
  // La data room ouverte à un acquéreur par son lien (7 nov. 2026) : /data-room/:jeton.
  DataRoomAcquereur: <DataRoomAcquereur />,
  ImpressionTeaser: <ImpressionTeaser />,
  ImpressionLoi: <ImpressionLoi />,
};

// Les pages déclarées à la main, hors de pages.config.
const PAGES_MANUELLES = { DashboardEquipe, Automatismes, AdminModeles, AdminAccesCrm, SauvegardeMonday, AdminPortail, AdminBrouillons, AdminBanque, Banque, Analyse, Monitoring, CoutsIA, SuiviAppels, SuiviExtension, VisioEssai, SuiviMandataires, SuiviActivite, MandataireTableauDeBord, SuiviTesteur, SuiviChat, AValider, SuiviHaka, SuiviReunion, SuiviCorrections, SuiviSimulateur, SuiviAeo, Statistiques, PlancheCarte, PlancheVacance, PlancheRichesse, PlancheCashFlow, PlancheTableau, PlancheCartes, PlancheVisio, PlancheRecoupement, PlancheRelances, PlancheRelancesUne, PlancheRelation, PlancheRelationLayout, PlancheOngletsRelation, PlancheVueRelances, PlancheMailRelance, PlancheSuivis, PlancheClients, PlancheFicheClient, PlancheFondFiche, PlancheMomentsForts, PlancheTransactions, PlanchePriorites, PlancheEntonnoir, PlancheSuiviPieces, PlancheDataRoom, PlancheAutres, PlancheFiche, PlancheCalendrier, PlancheDossier, PlancheProjet, PrototypeProjet, PlancheChoix, PlancheContexteClient, AppelFenetre, Appeler, Enregistrer, ProspectionMandataires, Jeux, Secrets, Notes, Formation, PlanPatrimoine, Semaine, Alexis, AdminPresentations, AdminModeleZone, Levres, Brief, LimitesKlock };

const estPublique = (chemin) => { const p = pageDeChemin(chemin); return !p || p === 'Home' || !!PAGES_PUBLIQUES[p]; };

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, isAuthenticated, navigateToLogin, checkAppState } = useAuth();
  const { data: currentUser, isLoading: isLoadingUser } = useCurrentUser();
  const location = useLocation();
  // La connexion garde le style par défaut, les autres pages ceux de la
  // personne : à chaque page, on réapplique (appliquerPrefs sait laquelle).
  useEffect(() => { appliquerPrefs(lirePrefs()); }, [location.pathname]);

  // Le nom interne de la page ouverte, que l'adresse soit la française ou l'ancienne.
  const pageOuverte = pageDeChemin(location.pathname);
  const isHomePage = pageOuverte === '' || pageOuverte === 'Home';

  // Public pages accessible sans authentification (paiement, liens publics)
  if (PAGES_PUBLIQUES[pageOuverte]) {
    return (
      <Suspense fallback={<EnChargement />}>
      <Routes>
        {Object.entries(PAGES_PUBLIQUES).flatMap(([page, element]) => routesDe(page, element))}
        <Route path="/data-room/:jeton" element={<DataRoomAcquereur />} />
      </Routes>
      </Suspense>
    );
  }

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <EcranChargement plein />
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      if (!isHomePage) {
        return <Navigate to={createPageUrl('Home')} replace />;
      }
    } else if (authError.type === 'serveur_injoignable') {
      // Le serveur n'a pas répondu : la session est peut-être intacte. On ne
      // renvoie personne à la connexion — on attend, et on réessaie.
      return (
        <div className="fixed inset-0 flex items-center justify-center bg-fond px-6">
          <div className="max-w-sm text-center">
            <div className="w-10 h-0.5 bg-menthe mx-auto mb-8 rounded-full" />
            <h1 className="m-0 text-[24px] font-light tracking-[-.02em] text-encre">Le serveur ne répond pas</h1>
            <p className="m-0 mt-4 text-[13.5px] leading-[1.7] text-ardoise">
              Il démarre peut-être. Votre session est conservée : réessayez dans un instant.
            </p>
            <button
              onClick={() => checkAppState()}
              className="mt-8 px-5 py-2.5 border border-menthe/50 text-[11px] tracking-[.16em] uppercase text-menthe hover:bg-menthe/[0.08] transition-colors"
            >
              Réessayer
            </button>
          </div>
        </div>
      );
    }
  }

  // Un client ne voit que l'espace client. Les pages d'équipe ne s'ouvrent
  // pas en tapant leur adresse : le serveur refuse déjà leurs données, mais
  // une coquille vide en dit encore trop. Seuls les admins ont le choix de vue.
  if (isAuthenticated && !isLoadingUser && currentUser && currentUser.role !== 'admin') {
    // La garde lit le nom interne : l'adresse française et l'ancienne mènent au même.
    const autorisee =
      pageOuverte === '' ||
      PAGES_CLIENT.has(pageOuverte) ||
      (currentUser.role === 'mandataire' && (pageOuverte.toLowerCase().startsWith('mandataire') || PAGES_MANDATAIRE_EN_PLUS.has(pageOuverte)));
    if (!autorisee) return <Navigate to={createPageUrl('Dashboard')} replace />;
  }

  // Render the main app
  return (
    <Suspense fallback={<EnChargement />}>
    <Routes>
      <Route element={<CadrePersistant />}>
        <Route path="/" element={<PageDOuverture />} />
        {Object.entries(Pages).flatMap(([page, Page]) => routesDe(page, <Page />))}
        {Object.entries(PAGES_MANUELLES).flatMap(([page, Page]) => routesDe(page, <Page />))}
      </Route>
      {Object.entries(PAGES_PUBLIQUES).flatMap(([page, element]) => routesDe(page, element))}
      {/* Préanalyse est devenue Dossiers. */}
      <Route path="/Preanalyse" element={<VersAdresse page="Analyse" />} />
      <Route path="/Aujourdhui" element={<VersAdresse page="DashboardEquipe" />} />
      {/* Le Suivi des transactions, supprimé le 13 déc. 2026 (Jules) : son kanban et ses fiches sont sur le Dashboard. */}
      <Route path="/SuiviTransactions" element={<VersAdresse page="DashboardEquipe" />} />
      {/* Tapée à la main, avec ou sans accent, au singulier : la page des présentations. */}
      {["/presentation", "/présentation", "/présentations"].map((p) => <Route key={p} path={p} element={<VersAdresse page="AdminPresentations" />} />)}

      <Route path="*" element={<PageNotFound />} />
    </Routes>
    </Suspense>
  );
};


// Le cadre d'aperçu de la page Dossiers change de dossier sans redémarrer (6 déc. 2026, Jules : « c'est très lent au
// survol ») : la page lui dit quel dossier montrer, il y va comme un clic dans l'application, et se dit prêt.
function PiloteApercu() {
  const naviguer = useNavigate();
  useEffect(() => {
    const recu = (e) => {
      if (e.origin !== window.location.origin || e.data?.klocka !== "apercu-aller" || !e.data.deal_id) return;
      // Un projet (page Projets, 7 déc. 2026) se dit prêt lui-même, une fois lu (ProjetDetail).
      if (e.data.projet) {
        // La page Projets a déjà lu ce projet : le cadre le dessine sans le redemander au serveur.
        if (e.data.donnees) queryClientInstance.setQueryData(['project', e.data.deal_id], e.data.donnees);
        naviguer(`${createPageUrl("ProjetDetail")}?id=${encodeURIComponent(e.data.deal_id)}&apercu=1`);
        return;
      }
      naviguer(`/Dossiers?deal_id=${encodeURIComponent(e.data.deal_id)}&apercu=1`);
      direPret(e.data.deal_id, 700);
    };
    window.addEventListener("message", recu);
    // Réveillé d'avance par la page Projets (`veille`, 18 déc. 2026) : il dit qu'il écoute, la page lui envoie le projet.
    if (window.parent !== window && new URLSearchParams(window.location.search).has("veille")) window.parent.postMessage({ klocka: "apercu-veille" }, window.location.origin);
    return () => window.removeEventListener("message", recu);
  }, [naviguer]);
  return null;
}

function App() {

  return (
    <BarriereErreur>
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <NavigationTracker />
          {EN_APERCU && <PiloteApercu />}
          <PersonnalisationProvider>
            <AuthenticatedApp />
          </PersonnalisationProvider>
        </Router>
        <AvisToaster />
        <BandeauPresentation />
        <VisualEditAgent />
      </QueryClientProvider>
    </AuthProvider>
    </BarriereErreur>
  )
}

export default App