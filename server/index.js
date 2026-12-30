// Local backend replacing the Base44 cloud for the Klocka app.
// Serves the same API surface the frontend SDK shim expects:
//   /api/apps/public/...   app public settings (auth bootstrap)
//   /api/auth/...          current user / updateMe / logout
//   /api/entities/...      generic CRUD over all Base44 entities
//   /api/integrations/...  InvokeLLM, UploadFile, SendEmail, etc.
//   /api/functions/:name   ported Base44 backend functions
//   /uploads/...           locally stored uploaded files

import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { assetsCompresses, avecDepart, lecteurDePage } from './page-html.js';
import compression from 'compression';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { siteMiddleware, siteKpartnersMiddleware } from './site-public.js';

import { Records, Meta, infoStockage } from './db.js';
import { derniersIncidents, noterIncident } from './incidents.js';

// L'heure de ce processus-ci : « depuis quand tourne le serveur » répond à la
// moitié des questions qui commencent par « ça a planté vers ».
const demarreLe = new Date().toISOString();
import { mesurerRequetes } from './llm-couts.js';
import { gardePresentation } from './mode-presentation.js';
import { runSeedIfEmpty, ADMIN_EMAIL } from './seed.js';
import { restaurerSeedSiNecessaire } from './seed-donnees.js';
import { llmEnabled, llmStatus } from './llm.js';
import { sendEmail, listAccounts } from './email.js';
import { ensureMailTemplates } from './mail.js';
import { googleEnabled, googleStatus, buildAuthUrl, handleCallback, redirectUriPour } from './google-oauth.js';
import { createSession, sessionEmail, destroySession, purgeExpiredSessions, prolongerSession, incarnePar } from './sessions.js';
import {
  hacherMotDePasse,
  verifierMotDePasse,
  validerMotDePasse,
  tropDeTentatives,
  enregistrerEchec,
  reinitialiserTentatives,
  minutesDAttente,
} from './passwords.js';
import { callFunction } from './functions.js';
import { lireArticle } from './lecture.js';
import { journaliser, purgerAudit, lireAudit, resumeAudit } from './audit.js';
import { RETOUR_POPUP, authResultPage, popupConnectePage } from './pages-oauth.js';
import { monterPreanalyse } from './routes/preanalyse.js';
import { monterAnalysePieces } from './routes/analyse-pieces.js';
import { monterVisite3D } from './routes/visite-3d.js';
import { monterCopro3D } from './routes/copro-3d.js';
import { monterAssistant } from './routes/assistant.js';
import { monterSimulateurIA } from './routes/simulateur-ia.js';
import { monterVoix } from './routes/voix.js';
import { monterVisitesClients } from './routes/visites-clients.js';
import { monterMarche } from './routes/marche.js';
import { monterFormation } from './routes/formation.js';
import { monterEntites } from './routes/entites.js';
import { vueDuCompte, ecrireCompte, inviterFamille, listerFamilles, lier, delier, changerTitulaire } from './famille.js';
import { monterAlexis } from './routes/alexis.js';
import { monterCourriel } from './routes/courriel.js';
import { monterIntegrations } from './routes/integrations.js';
import { monterMonday } from './routes/monday.js';
import { monterAk } from './routes/ak.js';
import { monterHaka } from './routes/haka.js';
import { monterFiches } from './routes/fiches.js';
import { monterMemoire } from './routes/memoire.js';
import { monterOffres } from './routes/offres.js';
import { monterModeles } from './routes/modeles.js';
import { monterPresentations } from './routes/presentations.js';
import { monterEmailing } from './routes/emailing.js';
import { monterWhatsApp } from './routes/whatsapp.js';
import { apiFermee, pagesFermees, estSuperAdmin, admins as adminsAcces, poserAcces, mandataires as mandatairesAcces, poserAccesMandataire, PAGES_MANDATAIRE, TOUJOURS_OUVERTES, migrerPiliers, migrerDashboardEquipe, migrerMemoire } from './acces-pages.js';
import { monterProspection } from './routes/prospection.js';
import { monterMandataire } from './routes/mandataire.js';
import { monterVisites } from './routes/visites.js';
import { monterClientsEquipe } from './routes/clients-equipe.js';
import { monterFicheDossier } from './routes/fiche-dossier.js';
import { monterPortable } from './routes/portable.js';
import { monterFeedback } from './routes/feedback.js';
import { monterSecrets } from './routes/secrets.js';
import { monterPaulAI } from './routes/paul-ai.js';
import { monterMandataires } from './routes/mandataires.js';
import { monterVisio } from './routes/visio.js';
import { monterMessagesAK } from './routes/messages-ak.js';
import { monterCourbesClients } from './routes/clients-courbes.js';
import { monterMandatairePortes } from './routes/mandataire-portes.js';
import { monterAlx } from './routes/alx.js';
import { monterOffMarket, planifierVeilleOffMarket } from './routes/off-market.js';
import { jetonValide as jetonImpressionValide } from './presentation-pdf.js';
import { monterTesteur } from './routes/testeur.js';
import { monterSuiviChat } from './routes/suivi-chat.js';
import { monterSuiviCorrections } from './routes/suivi-corrections.js';
import { monterVisibiliteIa } from './routes/visibilite-ia.js';
import { monterLayer } from './routes/layer.js';
import { monterSemaine } from './routes/semaine.js';
import { monterSuiviTransactions } from './routes/suivi-transactions.js';
import { monterPartiesCachees } from './routes/parties-cachees.js';
import { monterPlancheVisio } from './routes/planche-visio.js';
import { monterPlancheChoix } from './routes/planche-choix.js';
import { monterObjectifs } from './routes/objectifs.js';
import { monterQuestionsAppels } from './routes/questions-appels.js';
import { monterAudience } from './routes/audience.js';
import { monterEquipe } from './routes/equipe.js';
import { amorcerBacASable } from './testeur/bac-a-sable.js';
import { monterKZoning } from './routes/kzoning.js';
import { monterKExpertise } from './routes/kexpertise.js';
import { monterKEstimation } from './routes/kestimation.js';
import { monterKValeurLocative } from './routes/kvaleurlocative.js';
import { monterSocle } from './routes/socle.js';
import { monterKFoncier } from './routes/kfoncier.js';
import { monterKPatrimoine } from './routes/kpatrimoine.js';
import { monterTokimo } from './routes/tokimo.js';
import { monterKProspective } from './routes/kprospective.js';
import { monterLeadMagnet } from './routes/leadmagnet.js';
import { monterKTransactions } from './routes/ktransactions.js';
import { monterKVacance } from './routes/kvacance.js';
import { monterKData } from './routes/kdata.js';
import { monterOutils } from './routes/outils.js';
import { monterReunions } from './routes/reunions.js';
import { suivreMemoire, resumerEtRepartir } from './memoire-routes.js';
import { noterRoute } from './temps-chargement.js';
import { pageKpartners, demandeDePage } from './pwa-kpartners.js';
import { espaceDeHote as espaceDeHoteKp } from './domaines.js';
// Le noyau partagé : qui parle, comment répondre, où se déposent les fichiers.
import {
  UPLOAD_DIR,
  PORT,
  APP_URL_PROD,
  EN_PRODUCTION,
  AUTH_DESACTIVEE,
  compteReel, currentUser,
  sansSecret,
  retirerChampsProteges,
  normEmail,
  urlPublique,
  ok,
  wrap,
  upload,
  compteAutorise,
} from './contexte.js';
import { suivreRequetes } from './priorite.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_ID = process.env.VITE_BASE44_APP_ID || 'klocka-local';

// Les données réelles chiffrées du dépôt d'abord (déploiement autoportant),
// le seed de démonstration ensuite — il ne joue que si rien n'a été restauré.
restaurerSeedSiNecessaire();
runSeedIfEmpty();

// Le mode découverte a vécu : les comptes qui y étaient redeviennent des
// clients ordinaires (étape 1 au moins), et le projet de démonstration s'en
// va. Une fois, puis plus jamais.
try {
  if (!Meta.get('migration_acces_v2')) {
    let n = 0;
    for (const u of Records.list('User')) {
      if (u.acces === 'decouverte') {
        Records.update('User', u.id, { acces: null, etape_actuelle: Math.max(1, u.etape_actuelle || 0) });
        n += 1;
      }
    }
    for (const p of Records.list('Project')) if (p.demo_vitrine) Records.delete('Project', p.id);
    Meta.set('migration_acces_v2', `${n} le ${new Date().toISOString()}`);
    if (n) console.log(`[acces] ${n} compte(s) découverte redevenu(s) client(s)`);
  }
} catch (e) {
  console.warn('[acces] migration :', e?.message || e);
}
// Les comptes importés jamais activés reviennent en attente d'activation
// (étape 0), comme avant : c'est de là qu'on les invite, et l'invitation les
// active. Ne touche qu'aux comptes que la migration découverte avait déplacés.
try {
  if (!Meta.get('migration_acces_v3')) {
    let n = 0;
    for (const u of Records.list('User')) {
      if (u.role !== 'admin' && u.inscription_via === 'import' && !u.mot_de_passe) {
        Records.update('User', u.id, { etape_actuelle: 0, inscrit_le: null, inscription_via: null, acces: null });
        n += 1;
      }
    }
    Meta.set('migration_acces_v3', `${n} le ${new Date().toISOString()}`);
    if (n) console.log(`[acces] ${n} compte(s) importé(s) remis en attente d'activation`);
  }
} catch (e) {
  console.warn('[acces] migration v3 :', e?.message || e);
}
// Les avis de valeur repartent du modèle actuel (1er nov. 2026, Jules) : effacés une fois, après une sauvegarde.
try {
  const { reinitialiserAvis } = await import('./reinit-avis.js');
  const r = reinitialiserAvis();
  if (r.effaces) console.log(`[avis] ${r.effaces} avis de valeur effacés, sauvegarde ${r.sauvegarde}`);
} catch (e) {
  console.warn('[avis] remise à zéro :', e?.message || e);
}
// Les ressources voyagent avec le code : sur une base neuve (déploiement sans
// disque persistant), elles se réimportent depuis server/ressources-seed.json.
try {
  const grainRessources = new URL('./ressources-seed.json', import.meta.url);
  if (Records.count('Resource') === 0 && fs.existsSync(grainRessources)) {
    const grains = JSON.parse(fs.readFileSync(grainRessources, 'utf-8'));
    for (const r of grains) Records.create('Resource', r);
    console.log(`[seed] ${grains.length} ressource(s) réimportée(s) — base neuve`);
  }
} catch (e) {
  console.warn('[seed] ressources :', e?.message || e);
}
ensureMailTemplates();
purgeExpiredSessions();
{
  // Le journal d'audit ne garde que six mois : passé ce délai il pèserait plus
  // que ce qu'il surveille.
  const purgees = purgerAudit();
  if (purgees) console.log(`[audit] ${purgees} entrée(s) au-delà de la rétention supprimée(s)`);
}


// AUTH_DESACTIVEE ouvre l'application en grand, avec les droits de l'admin et
// sans mot de passe. C'est une commodité de poste de travail. Sur une adresse
// publique en https, c'est la porte ouverte à toute la base : on refuse de
// démarrer plutôt que de servir cela. Le commentaire du .env.example le
// disait déjà ; rien ne l'empêchait.
if (AUTH_DESACTIVEE && EN_PRODUCTION) {
  console.error(
    "\n  ✖ AUTH_DESACTIVEE=true avec une APP_URL en https : refus de démarrer.\n" +
      "    Cette variable supprime toute authentification et donne les droits\n" +
      "    d'administrateur à n'importe quel visiteur. Elle n'a sa place qu'en\n" +
      `    développement local. Retirez-la de l'environnement de ${APP_URL_PROD}.\n`
  );
  process.exit(1);
}

const app = express();
// Les piliers devenus réglables (14 nov. 2026) : ouverts une fois à chaque admin, au démarrage.
try { migrerPiliers(); } catch (e) { console.warn(`[acces] ${e?.message || e}`); }
try { migrerDashboardEquipe(); } catch (e) { console.warn(`[acces] ${e?.message || e}`); }
try { migrerMemoire(); } catch (e) { console.warn(`[acces] ${e?.message || e}`); }
app.set('trust proxy', 1);
// En production, seule l'origine de l'application est admise ; les cookies de
// session restant SameSite, le CORS ouvert du dev ne doit pas suivre en prod.
// Les réponses partaient telles quelles : le premier chargement du tableau de
// bord pesait 3,2 Mo sur le réseau alors que le même contenu compressé en fait
// moins d'un. Cela vaut aussi pour l'API — une liste de projets est du JSON,
// c'est-à-dire du texte très répétitif.
app.use(compression());
// Les personnes d'abord : les tâches de fond attendent que les requêtes en cours soient servies (server/priorite.js).
app.use(suivreRequetes);
app.use(suivreMemoire);
app.use(EN_PRODUCTION ? cors({ origin: APP_URL_PROD, credentials: true }) : cors());
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // SAMEORIGIN et non DENY : la visionneuse de documents affiche les PDF de
  // /uploads dans une iframe de l'application elle-même.
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});
// Le site public : sous /klocka.immo/ partout, et à la racine de klocka.immo, dont les autres adresses
// partent vers la plateforme (site-public.js).
app.use(siteMiddleware(path.join(__dirname, '..', 'dist', 'klocka.immo')));
app.use(siteKpartnersMiddleware(path.join(__dirname, '..', 'dist', 'kpartners')));
// Le webhook de Resend se vérifie sur le corps brut : on le garde, pour lui seul.
app.use(express.json({ limit: '25mb', verify: (req, res, buf) => { if (req.url.startsWith('/api/emailing/webhook') || req.url.startsWith('/api/emailing/calendly') || req.url.startsWith('/api/typeform/webhook') || req.url.startsWith('/api/whatsapp/webhook')) req.corpsBrut = buf.toString('utf8'); } }));

// Le mode présentation d'un projet (8 déc. 2026) : rien de ce qu'on y fait ne s'enregistre (mode-presentation.js).
app.use('/api', gardePresentation(compteReel));

// Les pages fermées par Jules à un admin, ou à un mandataire (3 déc. 2026), ferment aussi leur API (acces-pages.js).
app.use('/api', (req, res, next) => {
  const u = currentUser(req);
  const page = u?.role === 'admin' || u?.role === 'mandataire' ? apiFermee(u, req.originalUrl) : null;
  if (page) return res.status(403).json({ error: `Accès réservé : la page ${page} ne vous est pas ouverte. Demandez à Jules.`, page_fermee: page });
  next();
});

// La dictée hors Chrome : le navigateur enregistre, le serveur transcrit.
// L'audio arrive en base64 (WAV mono 16 kHz, une minute tient en 2 Mo).
app.post('/api/dictee', wrap(async (req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Connexion requise' });
  // Les noms propres du secteur (communes, propriétaires, commerces)
  // reprennent leur orthographe après coup : le modèle ne les connaît pas.
  const { corrigerDictee, lexiqueDe, nomsProches } = await import('./dictee-lexique.js');
  const lexique = lexiqueDe(user);
  const audio = String(req.body?.audio || '');
  const { corrigerKlocka } = await import('./klocka-nom.js');
  // Sans audio, un texte : la dictée du navigateur. `rapide` (envoyée pendant qu'on parle, 28 nov. 2026) : les noms
  // seuls, sans appel au modèle, en quelques millisecondes ; sinon reponctuée, les noms proches donnés à la relecture.
  if (!audio && req.body?.texte) {
    const t = String(req.body.texte);
    if (req.body.rapide) return ok(res, { texte: corrigerKlocka(corrigerDictee(t, lexique)) });
    const { ponctuerDictee } = await import('./llm.js');
    const avant = corrigerDictee(t, lexique);
    return ok(res, { texte: corrigerKlocka(corrigerDictee(await ponctuerDictee(avant, { noms: nomsProches(t, lexique) }), lexique)) });
  }
  if (!audio) return res.status(400).json({ error: 'Aucun son reçu.' });
  const { transcrireAudio } = await import('./llm.js');
  const texte = await transcrireAudio({ buffer: Buffer.from(audio, 'base64'), mimetype: 'audio/wav', rapide: true });
  ok(res, { texte: corrigerDictee(texte, lexique) });
}));
// Chaque requête à l'API sait ce qu'elle a coûté en modèle, et à qui.
app.use(mesurerRequetes(compteReel));
// Les lectures lentes (2 nov. 2026, Jules : « aller plus vite au chargement dans K Partners ») : une ligne de journal par
// GET de l'API qui passe 1,5 s, avec le rôle, pour savoir quoi accélérer avant d'y toucher. Ni nom ni adresse : le
// chemin de la route, sans ses paramètres.
app.use('/api', (req, res, next) => {
  if (req.method !== 'GET') return next();
  const debut = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - debut;
    // Chaque lecture, pour Suivi > Usage : les routes les plus lentes depuis le démarrage (server/temps-chargement.js).
    // Sauf l'attente d'un ordre du portable (29 déc. 2026) : elle patiente 25 s exprès, ce n'est pas une lenteur.
    if (req.originalUrl.startsWith('/api/appel-distant/ordre')) return;
    noterRoute(`${req.baseUrl}${req.route?.path || req.path}`, ms);
    if (ms < 1500) return;
    let role = null;
    try { role = currentUser(req)?.role || null; } catch { /* sans session */ }
    console.warn(`[lent] ${ms} ms GET ${req.baseUrl}${req.route?.path || req.path} ${res.statusCode}${role ? ` (${role})` : ''}`);
  });
  next();
});
// Qui a fait quoi. Avant le service des fichiers déposés : un bail téléchargé
// est précisément ce qu'on veut pouvoir retracer, et les fichiers statiques ne
// traversent pas les middlewares montés après eux.
app.use(journaliser(compteReel));
// Les fichiers déposés (fiches, baux, photos) sont réservés aux personnes
// connectées : rien de tout cela n'est public.
app.use(
  '/uploads',
  (req, res, next) => {
    if (AUTH_DESACTIVEE || currentUser(req)) return next();
    // Le navigateur qui imprime une présentation bancaire en PDF : son jeton d'impression, deux minutes.
    if (req.get('x-klocka-impression') && jetonImpressionValide(req.get('x-klocka-impression'))) return next();
    res.status(401).json({ error: 'Not authenticated' });
  },
  express.static(UPLOAD_DIR)
);




// ---------------------------------------------------------------------------
// App public settings — consumed by AuthContext to bootstrap the app.
// ---------------------------------------------------------------------------
const reglagesPublics = (id) => ({ id: id || APP_ID, public_settings: { requiresAuth: false, name: 'Klocka' } });
app.get('/api/apps/public/prod/public-settings/by-id/:appId', (req, res) => {
  ok(res, reglagesPublics(req.params.appId));
});

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
// Le compte tel que l'application le lit ; aussi posé dans la page par departDe (29 déc. 2026).
// Dans une famille, chacun voit le dossier du titulaire sous son propre nom.
// Les pages fermées par Jules, et s'il est celui qui gère les accès.
const compteLu = async (user, req, pourLesDomaines = req) => ({ ...sansSecret(vueDuCompte(user)), pages_fermees: pagesFermees(user), gere_les_acces: estSuperAdmin(user), domaines: await domainesDe(pourLesDomaines), incarne_par: incarnePar(req) });
app.get('/api/auth/me', wrap(async (req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  // Chaque ouverture de l'application repousse l'échéance de la session.
  if (!AUTH_DESACTIVEE) prolongerSession(req, res);
  ok(res, await compteLu(user, req));
}));

/**
 * Les deux réponses que l'application attend avant de s'afficher, pour la page demandée (29 déc. 2026, Jules : « je veux
 * que ce soit hyper rapide »). Sans session, rien : les pages publiques et la connexion partent telles quelles. En cas
 * d'erreur, la page part sans, et l'application demande elle-même.
 */
async function departDe(req, res) {
  try {
    const user = currentUser(req);
    if (!user) return null;
    if (!AUTH_DESACTIVEE) prolongerSession(req, res);
    // Une page demandée n'a pas d'origine, et vient parfois d'un autre site : seul son hôte compte pour les domaines.
    const sans = { protocol: req.protocol, get: (h) => (/^(origin|referer)$/i.test(h) ? undefined : req.get(h)) };
    const compte = await compteLu(user, req, sans);
    return {
      '/api/auth/me': { status: 200, corps: compte },
      [`/api/apps/public/prod/public-settings/by-id/${APP_ID}`]: { status: 200, corps: reglagesPublics(APP_ID) },
    };
  } catch (e) {
    console.warn('[page] session non posée :', e?.message || e);
    return null;
  }
}


// « Se connecter en tant que » (3 déc. 2026, Jules : « je dois pouvoir me connecter sur chaque personne : un mandataire,
// ou un admin pour voir ce que voit Maxime »). Les super admins seuls. Une session de fenêtre au nom de la personne,
// rendue au navigateur qui l'ouvre dans un nouvel onglet : l'onglet de Jules garde son compte. Douze heures, jamais
// prolongée, sans cookie ; ni la dernière connexion de la personne ni son usage n'en sont touchés.
app.get('/api/auth/en-tant-que', wrap((req, res) => {
  const user = currentUser(req);
  if (!estSuperAdmin(user) || incarnePar(req)) return res.status(403).json({ error: 'Réservé à Jules.' });
  const ordre = { admin: 0, mandataire: 1 };
  const comptes = Records.list('User')
    .filter((u) => u.email && u.email.toLowerCase() !== user.email.toLowerCase())
    .map((u) => ({ email: u.email, nom: u.full_name || null, role: u.role || 'user', aussi_mandataire: !!u.aussi_mandataire, derniere_connexion: u.derniere_connexion || null }))
    .sort((a, b) => (ordre[a.role] ?? 2) - (ordre[b.role] ?? 2) || String(a.nom || a.email).localeCompare(String(b.nom || b.email), 'fr'));
  ok(res, { comptes });
}));
app.post('/api/auth/en-tant-que', wrap((req, res) => {
  const user = currentUser(req);
  if (!estSuperAdmin(user) || incarnePar(req)) return res.status(403).json({ error: 'Réservé à Jules.' });
  const cible = Records.findBy('User', 'email', String(req.body?.email || '').trim().toLowerCase());
  if (!cible) return res.status(404).json({ error: 'Compte introuvable.' });
  const jeton = createSession(res, cible.email, { sansCookie: true, incarnePar: user.email });
  console.log(`[auth] en tant que : ${user.email} ouvre ${cible.email} (${cible.role || 'user'})`);
  ok(res, { jeton_session: jeton, email: cible.email, role: cible.role || 'user' });
}));

// Les deux domaines (12 nov. 2026, Jules) : app.klocka.immo et app.kpartners.immo (server/domaines.js). `domaines` dit
// sur lequel on est et l'adresse de chacun ; le passage emmène la personne, connectée, sur l'autre.
async function domainesDe(req) {
  const D = await import('./domaines.js');
  // L'origine du navigateur d'abord : derrière le proxy de Vite (en local), l'hôte reçu est celui du serveur.
  let vu = null;
  try { vu = new URL(req.get('origin') || req.get('referer') || ''); } catch { /* pas d'origine */ }
  const hote = vu?.host || req.get('x-forwarded-host') || req.get('host') || '';
  const proto = vu ? vu.protocol.replace(':', '') : (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0];
  return { ici: D.espaceDeHote(hote), ...D.adressesDesEspaces(hote, proto) };
}
app.post('/api/auth/passage', wrap(async (req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  // Un onglet « en tant que » ne passe pas d'un domaine à l'autre : le passage pose un cookie de trois mois.
  if (incarnePar(req)) return res.status(409).json({ error: 'Pas de changement de domaine dans un onglet « en tant que ».' });
  const D = await import('./domaines.js');
  const vers = req.body?.vers === 'kpartners' ? 'kpartners' : 'klocka';
  const base = (await domainesDe(req))[vers];
  if (!base) return res.status(409).json({ error: "Ce domaine n'est pas encore branché." });
  const suite = D.suiteSure(req.body?.suite);
  ok(res, { url: `${base}/api/auth/passage/${D.creerPassage(user.email)}?suite=${encodeURIComponent(suite)}` });
}));
// Ouvert sans connexion, délibérément : c'est le jeton, d'usage unique et de soixante secondes, qui fait foi.
app.get('/api/auth/passage/:jeton', wrap(async (req, res) => {
  const D = await import('./domaines.js');
  const email = D.consommerPassage(req.params.jeton);
  const suite = D.suiteSure(req.query.suite);
  if (!email || !Records.findBy('User', 'email', email)) return res.redirect(302, '/');
  createSession(res, email);
  res.redirect(302, suite);
}));

// Les accès des admins, page par page : Jules seul.
app.get('/api/admin/acces-pages', wrap((req, res) => {
  const user = currentUser(req);
  if (!estSuperAdmin(user)) return res.status(403).json({ error: 'Seul Jules gère les accès.' });
  ok(res, { admins: adminsAcces(user), toujours_ouvertes: TOUJOURS_OUVERTES, mandataires: mandatairesAcces(), pages_mandataire: PAGES_MANDATAIRE });
}));
app.post('/api/admin/acces-pages', wrap((req, res) => {
  // Un mandataire : les pages qu'on lui ferme ; un admin : celles qu'on lui ouvre.
  const r = Array.isArray(req.body?.pages_fermees_mandataire)
    ? poserAccesMandataire(currentUser(req), req.body?.email, req.body.pages_fermees_mandataire)
    : poserAcces(currentUser(req), req.body?.email, req.body?.pages_ouvertes);
  if (!r.ok) return res.status(403).json({ error: r.error });
  ok(res, r);
}));

// Le portrait de la personne : son avatar partout dans l'application, et,
// pour un mandataire, la photo de la première page de ses avis de valeur.
app.post('/api/auth/photo', (req, res, next) => (currentUser(req) ? next() : res.status(401).json({ error: 'Not authenticated' })), upload.single('fichier'), wrap(async (req, res) => {
  const user = currentUser(req);
  if (!req.file) return res.status(400).json({ error: 'Aucun fichier reçu.' });
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(req.file.mimetype || '')) return res.status(400).json({ error: 'Une photo : JPEG, PNG ou WebP.' });
  const url = `/uploads/${req.file.filename}`;
  const maj = Records.update('User', user.id, { picture: url });
  // Un admin est aussi mandataire en « Vue Mandataire » : sa photo va sur sa fiche, pour ses avis.
  if (user.role === 'mandataire' || user.role === 'admin' || Records.list('FicheMandataire').some((f) => f.email === String(user.email).toLowerCase())) {
    const { poserFicheMandataire } = await import('./mandataire-espace.js');
    poserFicheMandataire(user.email, { photo_url: url }, user);
  }
  // La même photo dans Twenty, sur le membre de la même adresse (26 nov. 2026, Jules : « ça change partout ») ; en fond,
  // jamais bloquant (server/crm/photo-membre.js).
  import('./crm/photo-membre.js')
    .then(({ photoVersTwenty }) => photoVersTwenty(user.email, req.file.path, { mime: req.file.mimetype, nom: req.file.originalname || req.file.filename }))
    .then((r) => { if (r && !r.ok && r.raison !== 'hors de Render') console.warn(`[photo] Twenty : ${r.raison}`); })
    .catch((e) => console.warn(`[photo] Twenty : ${e?.message || e}`));
  ok(res, sansSecret(maj));
}));

app.post('/api/auth/updateMe', wrap((req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  // Sans ce filtre, n'importe qui pourrait s'attribuer le rôle admin.
  // Un membre d'une famille écrit dans le dossier du titulaire.
  const maj = ecrireCompte(user, retirerChampsProteges(req.body));
  // Une absence déclarée (ou un retour) : le relais des dossiers part tout de suite.
  if (req.body && 'absent_jusqu_au' in req.body && user.role === 'admin') {
    import('./fil-dossier.js').then(({ tourDesRelais }) => tourDesRelais()).catch((e) => console.warn('[fil] relais :', e?.message || e));
  }
  ok(res, sansSecret(maj));
}));

// Les préférences d'affichage d'un compte : ce que règle la page
// Personnalisation (thème, accent, police, menu...). Rien de secret, rien de
// protégé : on ne garde que les clés connues, à plat, bornées en taille.
// `halo_teinte` et `design` ajoutés le 6 déc. 2026 (Jules : « je mets Prusse, et le simulateur remet Basalte ») : sans
// eux, la couleur choisie ne restait que dans le navigateur, et chaque relecture du compte la remettait à Basalte.
// `prevenir_observation` (10 déc. 2026) : prévenir le client quand cet admin regarde son écran (server/ecran-direct.js).
// `point_souris` (22 déc. 2026, Jules) : le cercle qui suit la souris (src/components/PointSouris.jsx).
const CLES_PREFERENCES = new Set(['point_souris', 'halo_teinte', 'design', 'mode', 'accent', 'fond_sombre', 'fond_clair', 'halo', 'surfaces', 'police', 'boutons', 'taille', 'animations', 'accueil', 'barre', 'menu_masques', 'menu_ordre', 'menu_autre', 'assistant', 'grille', 'grille_intensite', 'cartes_opacite', 'points_actions', 'agent_testeur', 'barre_sombre', 'barre_clair', 'accent_perso', 'personnage_haka', 'haka_longueur', 'haka_tableaux', 'prevenir_observation', 'sim_commandes', 'sim_commandes_vu']);
// `sim_commandes` (23 déc. 2026, Jules) : les commandes du simulateur, { commande, explication } (src/lib/simulateur-commandes.js).
// `sim_commandes_vu` (28 déc. 2026, Jules) : l'admin a vu la carte qui explique les commandes à sa première visite.
app.post('/api/moi/preferences', wrap((req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  const b = req.body && typeof req.body === 'object' ? req.body : {};
  const preferences = {};
  for (const [k, v] of Object.entries(b)) {
    if (!CLES_PREFERENCES.has(k)) continue;
    if (k === 'sim_commandes') {
      if (Array.isArray(v)) preferences[k] = v.slice(0, 40).filter((c) => c && typeof c === 'object').map((c) => ({ commande: String(c.commande || '').slice(0, 16), explication: String(c.explication || '').slice(0, 200) }));
      continue;
    }
    if (Array.isArray(v)) preferences[k] = v.slice(0, 40).map((x) => String(x).slice(0, 60));
    else if (typeof v === 'string') preferences[k] = v.slice(0, 60);
    else if (typeof v === 'number' || typeof v === 'boolean') preferences[k] = v;
  }
  Records.update('User', user.id, { preferences });
  ok(res, { preferences });
}));

// Changer son mot de passe une fois connecté.
app.post('/api/auth/changer-mot-de-passe', wrap(async (req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  const { ancien, nouveau } = req.body || {};

  if (user.mot_de_passe && !(await verifierMotDePasse(ancien, user.mot_de_passe))) {
    return res.status(401).json({ error: 'Mot de passe actuel incorrect.' });
  }
  const controle = validerMotDePasse(nouveau);
  if (!controle.valide) return res.status(400).json({ error: controle.erreur });

  Records.update('User', user.id, {
    mot_de_passe: await hacherMotDePasse(nouveau),
    mot_de_passe_defini_le: new Date().toISOString(),
  });
  ok(res, { success: true });
}));

// --- Connexion par email + mot de passe ------------------------------------
//
// Parcours en deux temps : on saisit son email, l'app reconnaît le compte, puis
// on saisit son mot de passe — ou on le choisit s'il s'agit de la première
// connexion. Seuls les emails déjà présents en base peuvent se connecter :
// personne ne crée de compte librement.

const ipDe = (req) => (req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();

// Même amorçage que la connexion Google : l'adresse admin déclarée dans .env
// (et la toute première personne d'une base vierge) est toujours reconnue,
// même si son compte n'existe pas encore — il sera créé au moment où elle
// définit son mot de passe. Sans cela, une installation neuve refuse tout le
// monde, y compris l'admin.
const amorcagePossible = (email) =>
  Records.count('User') === 0 || email === normEmail(ADMIN_EMAIL);

app.post('/api/auth/verifier-email', wrap(async (req, res) => {
  const email = normEmail(req.body?.email);
  if (!email) return res.status(400).json({ error: 'Adresse manquante' });

  const user = Records.findBy('User', 'email', email);
  if (!user) {
    if (amorcagePossible(email)) {
      return ok(res, { connu: true, email, prenom: null, role: 'admin', mot_de_passe_defini: false });
    }
    // Inconnue : les comptes se créent sur invitation.
    return ok(res, { connu: false });
  }
  ok(res, {
    connu: true,
    email: user.email,
    prenom: (user.full_name || '').split(' ')[0] || null,
    role: user.role || 'user',
    // Première connexion : le mot de passe reste à définir.
    mot_de_passe_defini: !!user.mot_de_passe,
  });
}));

app.post('/api/auth/definir-mot-de-passe', wrap(async (req, res) => {
  const email = normEmail(req.body?.email);
  const { mot_de_passe } = req.body || {};
  let user = Records.findBy('User', 'email', email);

  if (!user && amorcagePossible(email)) {
    user = Records.create('User', { email, role: 'admin', etape_actuelle: 0 });
    console.log(`[auth] amorçage : compte admin créé pour ${email}`);
  }
  if (!user) return res.status(404).json({ error: 'Compte inconnu.' });
  if (user.mot_de_passe) {
    return res.status(409).json({ error: 'Un mot de passe existe déjà pour ce compte. Connectez-vous.' });
  }

  // Le lien d'accès est le même pour tous : la personne saisit son adresse et
  // choisit son mot de passe. Un compte qui a reçu un lien nominatif garde sa
  // preuve par jeton ; les autres entrent par l'adresse.
  if (user.invitation_jeton) {
    const { jeton } = req.body || {};
    const expire = user.invitation_expire_le && new Date(user.invitation_expire_le) < new Date();
    if (!jeton || jeton !== user.invitation_jeton) {
      return res.status(403).json({ error: "Ce compte a reçu un lien d'invitation : ouvrez-le pour choisir votre mot de passe." });
    }
    if (expire) return res.status(410).json({ error: "Ce lien d'invitation a expiré. Demandez-en un nouveau à votre interlocuteur." });
  }

  const controle = validerMotDePasse(mot_de_passe);
  if (!controle.valide) return res.status(400).json({ error: controle.erreur });

  Records.update('User', user.id, {
    mot_de_passe: await hacherMotDePasse(mot_de_passe),
    mot_de_passe_defini_le: new Date().toISOString(),
    invitation_jeton: null,
    invitation_expire_le: null,
  });

  const fenetre = !!req.body?.fenetre;
  const jeton = createSession(res, email, { sansCookie: fenetre });
  console.log(`[auth] mot de passe défini et connexion : ${email} (${user.role || 'user'})`);
  ok(res, { success: true, email, role: user.role || 'user', ...(fenetre ? { jeton_session: jeton } : {}) });
}));

// Le lien d'invitation : ce qu'il ouvre, avant tout mot de passe.
app.get('/api/auth/invitation/:jeton', wrap((req, res) => {
  // « commun » : le lien unique, sans nom — la personne saisit son adresse.
  if (req.params.jeton === 'commun') return ok(res, { valide: true, commun: true });
  const user = Records.filter('User', { invitation_jeton: req.params.jeton })[0];
  if (!user) return ok(res, { valide: false, raison: 'inconnu' });
  if (user.mot_de_passe) return ok(res, { valide: false, raison: 'deja_actif', email: user.email });
  if (user.invitation_expire_le && new Date(user.invitation_expire_le) < new Date()) {
    return ok(res, { valide: false, raison: 'expire' });
  }
  ok(res, {
    valide: true,
    email: user.email,
    prenom: (user.full_name || '').split(' ')[0] || null,
  });
}));

// Le mail d'accès : court, le lien sous « Créer mon espace », une signature
// au prénom, le logo. Le même pour tous. En HTML pour que le lien soit un
// lien ; en texte pour les boîtes qui ne lisent que ça.
function mailAcces(prenom, lien, admin, base = '') {
  const signature = admin?.full_name?.split(' ')[0] || admin?.full_name || 'Klocka';
  const logo = base ? `${base}/icones/icone-192.png` : null;
  const esc = (t) => String(t || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const body = `Bonjour${prenom ? ` ${prenom}` : ''},

Tu peux dès à présent accéder à ton espace Klocka via le lien suivant : ${lien}

Au plaisir de t'accompagner !

${signature}`;
  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.7;color:#111">
<p>Bonjour${prenom ? ` ${esc(prenom)}` : ''},</p>
<p>Tu peux dès à présent accéder à ton espace Klocka via le lien suivant : <a href="${esc(lien)}" style="color:#1a56db;text-decoration:underline">Créer mon espace</a></p>
<p>Au plaisir de t'accompagner !</p>
<p>${esc(signature)}</p>
${logo ? `<p style="margin-top:18px"><img src="${esc(logo)}" alt="Klocka" width="48" height="48" style="border-radius:10px"></p>` : ''}
</div>`;
  return { body, html };
}

const OBJET_ACCES = 'Klocka — Créez votre profil';

// Le mail d'accès part par Resend (notifications-klocka.com), avec le modèle
// « Invitation d'un client » que l'équipe retouche dans Emailing ; la réponse
// revient à l'admin qui invite. Si Resend refuse (domaine pas encore vérifié,
// clé absente), il part comme avant depuis la boîte Gmail de l'admin.
async function envoyerAcces({ to, prenom, lien, admin, base }) {
  try {
    const { envoyerPlateforme } = await import('./emailing/index.js');
    const signature = admin?.full_name?.split(' ')[0] || admin?.full_name || 'Klocka';
    const r = await envoyerPlateforme('invitation_client', { a: to, vars: { prenom, lien, expediteur: signature }, repondreA: admin?.email || null, testeur: admin?.email || null });
    if (r.ok) return { success: true, simulated: !!r.simule, via: 'resend', redirige: r.redirige || null };
    // Une adresse en bounce ou en plainte n'est servie par aucune voie.
    if (r.bloque) return { success: false, simulated: false, error: r.error };
    console.warn(`[emailing] invitation par Resend refusée (${r.error}) : envoi par Gmail`);
  } catch (e) {
    console.warn(`[emailing] invitation : ${e?.message || e}`);
  }
  // Le repli Gmail suit le même garde-fou : hors Render, l'invitation va à
  // l'admin qui invite, jamais au client.
  const { destinataireGarde } = await import('./emailing/envoi.js');
  const garde = destinataireGarde(to, admin?.email);
  if (!garde) return { success: true, simulated: true };
  return sendEmail({ owner: admin.email, to: garde.a, subject: `${garde.objetPrefixe}${OBJET_ACCES}`, ...mailAcces(prenom, lien, admin, base) });
}


// Inviter un client : le compte est créé par l'équipe, la personne reçoit un
// lien et n'a qu'à choisir son mot de passe. Le compte entre directement à
// l'étape 1 — la salle d'attente n'a de sens que pour une inscription sauvage.
app.post('/api/admin/clients/inviter', wrap(async (req, res) => {
  const admin = currentUser(req);
  if (admin?.role !== 'admin') return res.status(403).json({ error: 'Réservé aux administrateurs.' });
  const { creerInvitation } = await import('./clients-invitation.js');
  const r = creerInvitation({ email: req.body?.email, full_name: req.body?.full_name, admin, base: urlPublique(req) });
  if (!r.ok) return res.status(r.error?.includes('invalide') ? 400 : 409).json({ error: r.error });
  if (r.promu) {
    console.log(`[auth] compte découverte passé client : ${r.user.email} par ${admin.email}`);
    return ok(res, { email: r.user.email, user_id: r.user.id, promu: true, lien: null, envoye: false, simule: false, erreur_envoi: null });
  }

  const prenom = (r.user.full_name || '').split(' ')[0];
  let envoi = null;
  if (req.body?.envoyer) {
    envoi = await envoyerAcces({ to: r.user.email, prenom, lien: r.lien, admin, base: urlPublique(req) });
  }
  console.log(`[auth] invitation : ${r.user.email} par ${admin.email}${envoi ? (envoi.simulated ? ' (mail simulé)' : ' (mail envoyé)') : ''}`);
  ok(res, {
    email: r.user.email,
    user_id: r.user.id,
    lien: r.lien,
    expire_le: r.expire_le,
    envoye: !!(envoi && envoi.success && !envoi.simulated),
    simule: !!envoi?.simulated,
    erreur_envoi: envoi && !envoi.success && !envoi.simulated ? envoi.error || 'Envoi impossible' : null,
  });
}));

// Les familles : plusieurs comptes, chacun son mot de passe, un seul dossier
// (celui du titulaire). Voir server/famille.js.
const reserveAdmin = (req, res) => {
  const admin = currentUser(req);
  if (admin?.role !== 'admin') {
    res.status(403).json({ error: 'Réservé aux administrateurs.' });
    return null;
  }
  return admin;
};

app.get('/api/admin/familles', wrap((req, res) => {
  if (!reserveAdmin(req, res)) return;
  ok(res, listerFamilles());
}));

// Inviter une famille d'un coup : chaque ligne reçoit son propre lien, la
// première est le titulaire.
app.post('/api/admin/familles/inviter', wrap(async (req, res) => {
  const admin = reserveAdmin(req, res);
  if (!admin) return;
  const base = urlPublique(req);
  const r = inviterFamille({ membres: req.body?.membres, admin, base });
  if (!r.ok) return res.status(400).json({ error: r.error });
  for (const m of r.resultats) {
    if (!m.lien || !req.body?.envoyer) continue;
    const envoi = await envoyerAcces({ to: m.email, prenom: (m.full_name || '').split(' ')[0], lien: m.lien, admin, base });
    m.envoye = !!(envoi?.success && !envoi.simulated);
    m.simule = !!envoi?.simulated;
    m.erreur_envoi = envoi && !envoi.success && !envoi.simulated ? envoi.error || 'Envoi impossible' : null;
  }
  console.log(`[auth] famille invitée : ${r.resultats.map((m) => m.email).join(', ')} par ${admin.email}`);
  ok(res, { resultats: r.resultats });
}));

// Former une famille de comptes existants, ou en ajouter un à une famille.
app.post('/api/admin/familles/lier', wrap((req, res) => {
  if (!reserveAdmin(req, res)) return;
  const r = lier(req.body?.titulaire_id, Array.isArray(req.body?.membre_ids) ? req.body.membre_ids : []);
  if (!r.ok) return res.status(400).json({ error: r.error });
  ok(res, { ok: true });
}));

app.post('/api/admin/familles/delier', wrap((req, res) => {
  if (!reserveAdmin(req, res)) return;
  const r = delier(req.body?.user_id);
  if (!r.ok) return res.status(400).json({ error: r.error });
  ok(res, { ok: true });
}));

app.post('/api/admin/familles/titulaire', wrap((req, res) => {
  if (!reserveAdmin(req, res)) return;
  const r = changerTitulaire(req.body?.user_id);
  if (!r.ok) return res.status(400).json({ error: r.error });
  ok(res, { ok: true });
}));

// Le lien d'accès, le même pour tous : on le transmet tel quel.
app.get('/api/admin/clients/lien-acces', wrap((req, res) => {
  const admin = currentUser(req);
  if (admin?.role !== 'admin') return res.status(403).json({ error: 'Réservé aux administrateurs.' });
  ok(res, { lien: `${urlPublique(req)}/Bienvenue`, mail: mailAcces('', `${urlPublique(req)}/Bienvenue`, admin, urlPublique(req)).body });
}));

// Tous les comptes sans mot de passe reçoivent leur lien, d'un coup : c'est
// ainsi que les clients importés entrent — ils cliquent, choisissent leur mot
// de passe, et tout ce qui les attend (étape, projets) est là.
app.post('/api/admin/clients/inviter-tous', wrap(async (req, res) => {
  const admin = currentUser(req);
  if (admin?.role !== 'admin') return res.status(403).json({ error: 'Réservé aux administrateurs.' });
  const { creerInvitation } = await import('./clients-invitation.js');
  const base = urlPublique(req);
  const envoyer = !!req.body?.envoyer;
  const cibles = Records.list('User').filter((u) => u.role !== 'admin' && !u.mot_de_passe && u.email);
  const liens = [];
  let envoyes = 0;
  const lienCommun = `${base}/Bienvenue`;
  for (const u of cibles) {
    const r = creerInvitation({ email: u.email, admin, base });
    if (!r.ok) continue;
    // Le même lien pour tout le monde : c'est l'adresse qui identifie.
    r.lien = lienCommun;
    let mail = null;
    if (envoyer) {
      const prenom = (r.user.full_name || '').split(' ')[0];
      mail = await envoyerAcces({ to: r.user.email, prenom, lien: r.lien, admin, base });
      if (mail?.success && !mail.simulated) envoyes += 1;
    }
    liens.push({ email: r.user.email, nom: r.user.full_name || null, lien: r.lien, envoye: !!(mail?.success && !mail.simulated) });
  }
  console.log(`[auth] liens d'invitation : ${liens.length} compte(s), ${envoyes} mail(s) envoyé(s), par ${admin.email}`);
  ok(res, { total: liens.length, envoyes, liens });
}));

// Le chat du tableau de bord, mode Client : le compte rendu d'un appel de
// découverte devient une fiche Monday, un compte Klocka et un lien. Deux
// temps — lire, puis créer — pour que l'admin relise entre les deux.
app.post('/api/admin/clients/decouverte/extraire', wrap(async (req, res) => {
  const admin = currentUser(req);
  if (admin?.role !== 'admin') return res.status(403).json({ error: 'Réservé aux administrateurs.' });
  const texte = String(req.body?.texte || '').trim();
  if (texte.length < 40) return res.status(400).json({ error: 'Collez le compte rendu de l\'appel — il est trop court pour être lu.' });
  const { extraireClient } = await import('./clients-decouverte.js');
  ok(res, { champs: await extraireClient(texte, { par: admin }) });
}));

app.post('/api/admin/clients/decouverte/creer', wrap(async (req, res) => {
  const admin = currentUser(req);
  if (admin?.role !== 'admin') return res.status(403).json({ error: 'Réservé aux administrateurs.' });
  const champs = req.body?.champs || {};
  if (!champs.prenom && !champs.nom && !champs.email) return res.status(400).json({ error: 'Il faut au moins un nom ou une adresse.' });
  const { creerClientDepuisDecouverte } = await import('./clients-decouverte.js');
  ok(res, await creerClientDepuisDecouverte(champs, { admin, base: urlPublique(req) }));
}));

app.post('/api/auth/connexion', wrap(async (req, res) => {
  const email = normEmail(req.body?.email);
  const { mot_de_passe } = req.body || {};
  const ip = ipDe(req);

  if (tropDeTentatives(email, ip)) {
    return res.status(429).json({
      error: `Trop de tentatives. Réessayez dans ${minutesDAttente} minutes.`,
    });
  }

  const user = Records.findBy('User', 'email', email);
  const ok_ = user?.mot_de_passe ? await verifierMotDePasse(mot_de_passe, user.mot_de_passe) : false;

  if (!ok_) {
    enregistrerEchec(email, ip);
    // Message unique : ne pas indiquer si c'est l'email ou le mot de passe qui
    // est faux à ce stade du parcours.
    return res.status(401).json({ error: 'Adresse ou mot de passe incorrect.' });
  }

  reinitialiserTentatives(email, ip);
  // `fenetre` : session propre à la fenêtre, rendue dans la réponse au lieu
  // du cookie — pour ouvrir deux comptes côte à côte sur le même navigateur.
  const fenetre = !!req.body?.fenetre;
  const jeton = createSession(res, email, { sansCookie: fenetre });
  Records.update('User', user.id, { derniere_connexion: new Date().toISOString() });
  console.log(`[auth] connexion : ${email} (${user.role || 'user'})${fenetre ? ' — session de fenêtre' : ''}`);
  ok(res, { success: true, email, role: user.role || 'user', ...(fenetre ? { jeton_session: jeton } : {}) });
}));

app.post('/api/auth/logout', (req, res) => {
  destroySession(req, res);
  ok(res, { success: true });
});
app.get('/api/auth/isAuthenticated', (req, res) => ok(res, { authenticated: !!currentUser(req) }));

// --- Connexion Google : identité seule (nom, adresse, photo). Le rattachement
// --- d'une boîte est un autre parcours, réservé aux admins — voir plus bas.

app.get('/api/auth/google/login', (req, res) => {
  if (!googleEnabled) {
    return authResultPage(res, {
      ok: false,
      title: 'Connexion Google non configurée',
      detail:
        "GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET sont absents du fichier .env. Consultez la section « Connexion » du README.",
    });
  }
  const url = buildAuthUrl({ returnTo: req.query.returnTo || '/TableauDeBord', req, fenetre: req.query.fenetre === '1' });
  // Journalisé à chaque tentative : c'est la seule façon de savoir ce que Google
  // reçoit réellement, et donc de diagnostiquer un redirect_uri_mismatch.
  console.log(`[auth] tentative depuis host=${req.headers.host} proto=${req.headers['x-forwarded-proto'] || req.protocol}`);
  console.log(`[auth]   redirect_uri envoyée : ${new URL(url).searchParams.get('redirect_uri')}`);
  console.log(`[auth]   client_id            : ${new URL(url).searchParams.get('client_id')}`);
  res.redirect(url);
});

// Un analyste connecte SON agenda (lecture des événements) : depuis sa page
// Compte, une fois connecté. Son identité ne change pas au retour.
app.get('/api/auth/google/agenda', (req, res) => {
  const user = currentUser(req);
  if (!user) return res.redirect('/Connexion');
  if (user.role !== 'admin') return res.status(403).send('Réservé à l\u2019équipe Klocka.');
  if (!googleEnabled) return authResultPage(res, { ok: false, title: 'Connexion Google non configurée', detail: 'GOOGLE_CLIENT_ID et GOOGLE_CLIENT_SECRET manquent.' });
  res.redirect(buildAuthUrl({ returnTo: '/Personnalisation?agenda=1', req, agenda: true }));
});
app.get('/api/auth/agenda/etat', wrap(async (req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  const compte = Records.filter('AgendaAnalyste', { owner_email: String(user.email).toLowerCase() })[0] || null;
  const { absenceDe, ANALYSTES } = await import('./fil-dossier.js');
  ok(res, {
    analyste: ANALYSTES.some((a) => a.email === String(user.email).toLowerCase()),
    agenda: compte ? { email: compte.email, connecte_le: compte.connecte_le } : null,
    absent_jusqu_au: user.absent_jusqu_au || null,
    absence: await absenceDe(user.email),
  });
}));
app.post('/api/auth/agenda/deconnecter', wrap(async (req, res) => {
  const user = currentUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  for (const a of Records.filter('AgendaAnalyste', { owner_email: String(user.email).toLowerCase() })) Records.delete('AgendaAnalyste', a.id);
  ok(res, { ok: true });
}));

// Diagnostic : renvoie l'URI exacte à déclarer chez Google pour l'adresse
// depuis laquelle vous consultez l'app. Sert à régler les redirect_uri_mismatch.
app.get('/api/auth/google/redirect-uri', (req, res) =>
  ok(res, { redirect_uri: redirectUriPour(req), configuree_dans_env: googleStatus().redirect_uri })
);

app.get('/api/auth/google/callback', wrap(async (req, res) => {
  const { code, state, error } = req.query;
  if (error) {
    return authResultPage(res, {
      ok: false,
      title: 'Connexion refusée',
      detail: `Google a renvoyé : ${error}. Vous n'avez pas été connecté.`,
    });
  }

  // Une session déjà ouverte signifie « rattacher une boîte », pas « se
  // connecter » : son identité ne doit pas changer en cours de route.
  const sessionAvant = sessionEmail(req);

  let profile;
  try {
    profile = await handleCallback({ code, state, owner: sessionAvant || undefined });
  } catch (e) {
    console.error('[auth] connexion Google échouée:', e?.message || e);
    return authResultPage(res, { ok: false, title: 'Connexion impossible', detail: String(e?.message || e) });
  }

  // Un agenda d'analyste : rangé, et retour à la page Compte. La session ne
  // change pas, même si l'adresse Google diffère de celle du compte.
  if (profile.agenda) {
    if (!sessionAvant) return authResultPage(res, { ok: false, title: 'Connectez-vous d\u2019abord', detail: 'L\u2019agenda se connecte depuis votre page Compte, une fois connecté à Klocka.' });
    return res.redirect(`${profile.returnTo || '/Personnalisation'}${profile.agenda_connecte ? '' : '&refus=1'}`);
  }

  // Une session déjà ouverte = rattachement d'une boîte d'envoi. L'adresse
  // Gmail rattachée n'a alors pas à être un compte Klocka.
  const rattachement = !!sessionAvant;

  const emailGoogle = normEmail(profile.email);
  let user = Records.filter('User', { email: emailGoogle })[0];
  if (!user && !rattachement) {
    // Même règle que la connexion par mot de passe : aucun compte ne se crée
    // librement. Seuls l'amorçage (toute première personne) et l'adresse
    // administrateur déclarée entrent sans avoir été enregistrés au préalable.
    const amorcage = Records.count('User') === 0 || emailGoogle === normEmail(ADMIN_EMAIL);
    if (!amorcage) {
      console.log(`[auth] refusé, adresse sans invitation : ${emailGoogle}`);
      return authResultPage(res, {
        ok: false,
        title: 'Adresse non reconnue',
        detail: `${profile.email} n'a pas d'accès Klocka. Les comptes se créent sur invitation : rapprochez-vous de votre conseiller, il vous enverra votre lien.`,
      });
    }
    if (!user) {
      user = Records.create('User', {
        email: emailGoogle,
        full_name: profile.name,
        picture: profile.picture,
        role: 'admin',
        etape_actuelle: 0,
      });
      console.log(`[auth] nouveau compte : ${profile.email} (${user.role})`);
    }
  } else if (user && (!user.full_name || !user.picture)) {
    user = Records.update('User', user.id, { full_name: user.full_name || profile.name, picture: profile.picture });
  }

  if (profile.returnTo === RETOUR_POPUP) {
    // Rattachement d'une boîte d'envoi : on ne crée une session que si
    // personne n'était connecté (cas d'une première connexion en popup).
    if (!sessionAvant) createSession(res, profile.email);
    console.log(`[auth] boîte rattachée : ${profile.email} (envoi ${profile.peut_envoyer ? 'autorisé' : 'REFUSÉ'})`);
    if (!profile.peut_envoyer) {
      return authResultPage(res, {
        ok: false,
        title: "Autorisation d'envoi refusée",
        detail:
          "Vous n'avez pas accordé l'autorisation d'envoyer des mails : la boîte ne peut pas servir d'expéditeur. Réessayez en cochant la case demandée par Google.",
      });
    }
    // La boîte vient d'être autorisée : on la relève tout de suite, sans
    // attendre le prochain passage de la veille ni un clic de plus. Se
    // connecter une fois doit suffire.
    if (profile.peut_lire) {
      // La boîte est aussi surveillée par Gmail : un mail arrivé la fait relever aussitôt (server/gmail-push.js).
      import('./gmail-push.js').then((P) => (P.actif() ? P.surveiller(profile.email) : null)).catch((e) => console.warn('[gmail push] surveillance :', e?.message || e));
      import('./deal/veille-mails.js')
        .then(({ relever }) => relever())
        .then((r) => console.log(`[veille] relève immédiate après connexion : ${r?.nouveaux || 0} mail(s)`))
        .catch((e) => console.warn('[veille] relève après connexion impossible :', e?.message || e));
    }
    return popupConnectePage(res, profile);
  }

  if (profile.fenetre) {
    // Session de fenêtre : le jeton voyage dans le fragment (jamais envoyé au
    // serveur), la page le range dans sa fenêtre et efface l'adresse.
    const jeton = createSession(res, profile.email, { sansCookie: true });
    return res.redirect(`${profile.returnTo || '/TableauDeBord'}#session=${jeton}`);
  }
  createSession(res, profile.email);
  console.log(`[auth] connecté : ${profile.email}`);
  res.redirect(profile.returnTo || '/TableauDeBord');
}));

// ---------------------------------------------------------------------------
// Garde d'authentification
//
// Dès que la connexion Google est configurée, l'API de données exige une
// session : verrouiller l'interface sans verrouiller l'API ne protégerait rien.
// Restent ouvertes les routes du parcours de connexion et celles que les pages
// publiques (lien de projet partagé) appellent.
// ---------------------------------------------------------------------------
const PUBLIC_FUNCTIONS = new Set(['getPublicProject']);

app.use((req, res, next) => {
  // L'authentification est TOUJOURS exigée sur l'API métier. Seule la variable
  // AUTH_DESACTIVEE (dev local uniquement) l'assouplit — jamais l'absence de
  // configuration Google, qui n'a rien à voir avec l'identité.
  if (AUTH_DESACTIVEE) return next();
  // Toute famille de routes métier doit figurer ici. Les surfaces ajoutées
  // après coup — assistant, monday, journal, monitoring — répondaient sans la
  // moindre authentification, alors que l'assistant écrit dans Monday, crée des
  // dossiers Drive et envoie des mails.
  //
  // Les routes de marché — marche, equimmox, figaro — étaient dans le
  // même cas : l'état d'une recherche et son journal portent l'adresse du bien,
  // ses loyers et le nom du dossier. Leurs seuls appelants sont l'écran
  // d'équipe, déjà réservé aux administrateurs : exiger une connexion ne
  // retire rien à personne.
  if (
    !/^\/api\/(entities|integrations|functions|preanalyse|alexis|mails|admin|assistant|haka|socle|monday|journal|monitoring|marche|equimmox|figaro|projets|projects|alx|kzoning|kexpertise|kestimation|kvaleurlocative|kfoncier|kprospective|leadmagnets|ktransactions|kvacance|kdata|mandataire|notifications)\b/.test(
      req.path
    )
  ) {
    return next();
  }
  if (req.path.startsWith('/api/functions/')) {
    const name = req.path.split('/')[3];
    if (PUBLIC_FUNCTIONS.has(name)) return next();
  }
  if (currentUser(req)) return next();
  res.status(401).json({ error: 'Not authenticated' });
});

// Arrière-boutique : les dossiers, l'assistant, Monday et le suivi ne
// concernent que l'équipe. Sans ce filtre, un compte client — il y en a
// soixante-quinze — pouvait lire les verdicts, les prix et les adresses des
// agents, et déclencher des actions en son nom.
// Un onglet « en tant que » ne laisse aucune trace d'usage au nom de la personne (pages ouvertes, temps de chargement,
// enregistrements d'écran) : les chiffres de Maxime restent ceux de Maxime.
app.use('/api/journal', (req, res, next) => (req.method === 'POST' && incarnePar(req) ? ok(res, { consigne: false }) : next()));

const PREFIXES_EQUIPE = /^\/api\/(preanalyse|alexis|mails|assistant|haka|socle|monday|monitoring|alx|marche|kzoning|kexpertise|kestimation|kvaleurlocative|kfoncier|kprospective|leadmagnets|ktransactions|kvacance|kdata)\b/;

app.use((req, res, next) => {
  if (AUTH_DESACTIVEE) return next();
  if (!PREFIXES_EQUIPE.test(req.path)) return next();
  // Déclarer sa propre visite reste ouvert à tous : c'est ce que fait un client
  // en naviguant.
  if (req.path.startsWith('/api/journal/')) return next();
  if (currentUser(req)?.role === 'admin') return next();
  // K-Prospective s'ouvre aux mandataires (onglet de leur Prospection,
  // 5 oct. 2026) : chacun n'y voit que ses propres prospections.
  if (/^\/api\/kprospective\b/.test(req.path) && currentUser(req)?.role === 'mandataire') return next();
  res.status(403).json({ error: "Réservé à l'équipe Klocka." });
});


// Les chutes du serveur et ses redémarrages : de quoi expliquer, après coup,
// une erreur 502 dans l'interface.
app.get('/api/monitoring/incidents', wrap((req, res) => {
  if (currentUser(req)?.role !== 'admin') return res.status(403).json({ error: "Réservé à l'équipe Klocka." });
  ok(res, { incidents: derniersIncidents({ limite: Math.min(200, Number(req.query.limite) || 50) }), depuis: demarreLe });
}));

// Le journal d'audit, lisible par l'équipe. Il ne se journalise pas lui-même.
app.get('/api/monitoring/audit', wrap((req, res) => {
  if (currentUser(req)?.role !== 'admin') return res.status(403).json({ error: "Réservé à l'équipe Klocka." });
  const jours = Math.min(180, Math.max(1, Number(req.query.jours) || 30));
  ok(res, {
    jours,
    par_personne: resumeAudit({ depuisJours: jours }),
    entrees: lireAudit({ depuisJours: jours, limite: Number(req.query.limite) || 200, email: req.query.email || null }),
  });
}));

// ---------------------------------------------------------------------------
// Administration
// ---------------------------------------------------------------------------



// Import de projets depuis un export JSON (page Import de projets) : un
// export Base44 de l'entité Project, { projects: [...] } ou un tableau brut.
// Idempotent : les projets dont l'id existe déjà sont mis à jour.
app.post('/api/admin/import-projets', wrap(async (req, res) => {
  const user = currentUser(req);
  if (user?.role !== 'admin') return res.status(403).json({ error: 'Réservé aux administrateurs.' });
  const { importerProjets } = await import('./projets-import.js');
  const corps = req.body || {};
  const liste = Array.isArray(corps.projets) ? corps.projets
    : Array.isArray(corps.projets?.projects) ? corps.projets.projects
    : corps.projets;
  const r = importerProjets(liste, { par: user.email });
  if (r.error) return res.status(400).json(r);
  console.log(`[admin] import projets par ${user.email} : ${r.crees} créés, ${r.maj} mis à jour, ${r.invalides} invalides`);
  ok(res, r);
}));

// Présentation de financement d'un projet (page Présentations) : PPTX généré
// depuis les données du projet, converti en Google Slides quand un compte
// Drive est fourni. Le PPTX reste téléchargeable dans tous les cas.
app.post('/api/admin/projets/:id/presentation', wrap(async (req, res) => {
  const user = currentUser(req);
  if (user?.role !== 'admin') return res.status(403).json({ error: 'Réservé aux administrateurs.' });
  const projet = Records.get('Project', req.params.id);
  if (!projet) return res.status(404).json({ error: 'Projet introuvable' });

  // Six photos choisies dans la page : sommaire, ville, quartier, local ×2,
  // conditions. Celle des conditions est mémorisée : c'est toujours la même
  // d'un dossier à l'autre.
  const photos = { ...(req.body?.photos || {}) };
  const reglages = Records.filter('AppSettings', { setting_key: 'global' })[0];
  if (photos.conditions && reglages && photos.conditions !== reglages.presentation_conditions_photo) {
    Records.update('AppSettings', reglages.id, { presentation_conditions_photo: photos.conditions });
  }
  if (!photos.conditions) photos.conditions = reglages?.presentation_conditions_photo || null;

  const { genererPresentationProjet } = await import('./presentation-projet.js');
  const buffer = await genererPresentationProjet(projet, photos);

  const nomFichier = `presentation-projet-${String(projet.id).replace(/[^a-zA-Z0-9_-]/g, '_')}.pptx`;
  const dossierPres = path.join(UPLOAD_DIR, 'presentations');
  fs.mkdirSync(dossierPres, { recursive: true });
  fs.writeFileSync(path.join(dossierPres, nomFichier), buffer);
  const pptx_url = `/uploads/presentations/${nomFichier}`;

  const { compte } = req.body || {};
  let slides_url = null;
  let erreur_slides = null;
  if (compte) {
    if (!compteAutorise(req, compte)) return res.status(403).json({ error: 'Ce compte ne vous appartient pas.' });
    try {
      const { uploaderEnSlides } = await import('./google-drive.js');
      const r = await uploaderEnSlides(compte, {
        nom: `Projet de financement — ${projet.titre || projet.adresse_complete || projet.id}`,
        buffer,
      });
      slides_url = r.slides_url;
    } catch (e) {
      erreur_slides = e?.message || String(e);
      console.error('[presentation projet] conversion Slides impossible :', erreur_slides);
    }
  }

  Records.update('Project', projet.id, {
    presentation_google_slides: slides_url || projet.presentation_google_slides || '',
    presentation_pptx_url: pptx_url,
    presentation_generee_le: new Date().toISOString(),
  });
  ok(res, { slides_url, pptx_url, erreur_slides });
}));














// ---------------------------------------------------------------------------
// Connexion Google (envoi de mails)
// ---------------------------------------------------------------------------





// ---------------------------------------------------------------------------
// Boîte de réception (relève Gmail, sur action utilisateur — pas de polling)
// ---------------------------------------------------------------------------



















































































































// ---------------------------------------------------------------------------
// Sauvegarde de la base
//
// Le module existait et l'écran appelait, mais aucune route ne les reliait :
// « Télécharger » renvoyait la page d'accueil, « Restaurer » échouait. Chez un
// hébergeur sans disque persistant, c'est la seule protection contre la perte
// totale au prochain déploiement.
// ---------------------------------------------------------------------------
app.get('/api/admin/sauvegarde', wrap(async (req, res) => {
  if (currentUser(req)?.role !== 'admin') return res.status(403).json({ error: 'Réservé aux administrateurs.' });
  const { exporterTout } = await import('./sauvegarde.js');
  const jour = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="klocka-${jour}.json"`);
  res.send(JSON.stringify(exporterTout()));
}));

app.post('/api/admin/sauvegarde', upload.single('fichier'), wrap(async (req, res) => {
  if (currentUser(req)?.role !== 'admin') return res.status(403).json({ error: 'Réservé aux administrateurs.' });
  if (!req.file) return res.status(400).json({ error: 'Aucun fichier reçu.' });
  const { restaurerTout } = await import('./sauvegarde.js');
  let dump;
  try {
    dump = JSON.parse(fs.readFileSync(req.file.path, 'utf-8'));
  } catch {
    return res.status(400).json({ error: "Ce fichier n'est pas lisible." });
  } finally {
    // Le dépôt ne sert qu'à lire : il ne reste pas sur le disque.
    try { fs.unlinkSync(req.file.path); } catch { /* déjà parti */ }
  }
  ok(res, restaurerTout(dump));
}));

// ---------------------------------------------------------------------------
// Functions
// ---------------------------------------------------------------------------
app.post('/api/functions/:name', wrap(async (req, res) => {
  const user = currentUser(req);
  // `base` porte l'adresse publique telle que le navigateur la voit : les mails
  // partis d'ici contiennent des liens cliquables, même sans APP_URL.
  ok(res, await callFunction(req.params.name, req.body || {}, { user, base: urlPublique(req) }));
}));

// ---------------------------------------------------------------------------
// App logs (no-op sink)
// ---------------------------------------------------------------------------
app.post('/api/logs', (req, res) => ok(res, { success: true }));

// ---------------------------------------------------------------------------
// Lecture intégrée d'un article public (fiches « Aller plus loin »)
// ---------------------------------------------------------------------------
app.get('/api/lecture', wrap(async (req, res) => {
  try {
    ok(res, await lireArticle(String(req.query.url || '')));
  } catch (e) {
    res.status(e.statut || 500).json({ error: e.message });
  }
}));

// L'état du service, lisible depuis n'importe quel navigateur : c'est ce qu'on
// ouvre quand « ça ne marche pas » sur l'hébergeur, avant toute hypothèse.
// Une base créée il y a quelques minutes sur un service en ligne depuis des
// semaines dit tout : le disque est éphémère.
app.get('/api/health', (req, res) => {
  const stockage = infoStockage();
  const surRender = !!process.env.RENDER;
  // Le diagnostic dit quoi faire, pas seulement ce qui va mal.
  const diagnostic = !surRender
    ? null
    : !stockage.declare
      ? "Aucun disque déclaré : dans Render, Disks → Add Disk (Mount Path /var/data), puis Environment → KLOCKA_DATA_DIR=/var/data."
      : !stockage.monte
        ? `KLOCKA_DATA_DIR vaut « ${stockage.chemin} » mais ce chemin n'est pas un disque monté : le Mount Path du Disk doit être exactement le même (redéployez après l'avoir attaché).`
        : 'Disque monté : la base survit aux déploiements.';
  ok(res, {
    status: 'ok',
    version: process.env.RENDER_GIT_COMMIT?.slice(0, 7) || null,
    en_ligne_depuis_s: Math.round(process.uptime()),
    base: {
      creee_le: Meta.get('base_creee_le') || null,
      persistante: stockage.declare && stockage.monte,
      declaree: stockage.declare,
      disque_monte: stockage.monte,
      point_de_montage: stockage.point_de_montage,
      emplacement: stockage.chemin,
      taille_ko: stockage.taille_base_ko,
      diagnostic,
      utilisateurs: Records.count('User'),
      dossiers: Records.count('Deal'),
      projets: Records.count('Project'),
      sessions: Records.count('Session'),
    },
    hebergeur: process.env.RENDER ? 'render' : null,
    ia: llmStatus().label,
    google: googleEnabled,
    comptes_google: listAccounts().length,
  });
});

// ---------------------------------------------------------------------------
// Frontend — servi par le même serveur, pour n'avoir qu'un seul port à ouvrir.
// Présent uniquement après `npm run build` (le mode dev utilise Vite).
// ---------------------------------------------------------------------------
monterPreanalyse(app);
monterAnalysePieces(app);
monterVisite3D(app);
monterCopro3D(app);

monterAssistant(app);
monterSimulateurIA(app);
monterVoix(app);
monterVisitesClients(app);

monterMarche(app);
monterFormation(app);

monterEntites(app);

monterAlexis(app);

monterCourriel(app);

monterIntegrations(app);

monterMonday(app);
monterAk(app);
// Haka (17 oct. 2026) : la file « À valider » et ses tâches ; rien d'actif sans HAKA_FILE.
monterHaka(app);
monterFiches(app);
// La Mémoire Klocka (30 oct. 2026) : les biens gardés, le lecteur des boîtes.
monterMemoire(app);
monterOffres(app);
monterModeles(app);
monterPresentations(app);
monterEmailing(app);
monterWhatsApp(app);
monterProspection(app);
monterMandataire(app);
monterVisites(app);
monterClientsEquipe(app);
monterFicheDossier(app);
monterPortable(app);
monterFeedback(app);
monterSecrets(app);
monterPaulAI(app);
monterMandataires(app);
monterVisio(app);
monterMessagesAK(app);
monterCourbesClients(app);
monterMandatairePortes(app);
monterAlx(app);
// Off-market (10 oct. 2026) : l'équipe et les mandataires, le rôle décide de l'espace.
monterOffMarket(app);
planifierVeilleOffMarket();
// L'agent testeur (10 oct. 2026) : un audit par page, dans un bac à sable ; ici, le compte testeur si on EST le bac à sable.
monterTesteur(app);
monterSuiviChat(app);
monterSuiviCorrections(app);
monterVisibiliteIa(app);
monterLayer(app);
// La page Semaine (16 oct. 2026) : présences, passation, résumé de retour ; le tour du matin sur Render.
monterSemaine(app);
monterSuiviTransactions(app);
monterPartiesCachees(app);
monterPlancheVisio(app);
monterPlancheChoix(app);
monterObjectifs(app);
// AK surveille le journal des appels et pose des questions (16 oct. 2026) ; un tour toutes les cinq minutes sur Render.
monterQuestionsAppels(app);
import('./prospection/questions-appels.js').then((m) => m.planifier()).catch((e) => console.error('[questions-appels] :', e.message));
import('./equipe-semaine.js').then((m) => m.planifier()).catch((e) => console.error('[semaine] :', e.message));
// Les clients d'essai de la Prospection (24 oct. 2026) : posés une fois, jamais effacés.
import('./mandataire-demandes-essai.js').then((m) => { const n = m.semerClientsTest(); if (n) console.log(`[test] ${n} client(s) de test posé(s)`); }).catch((e) => console.error('[test] :', e.message));
// Les villes des secteurs attribués se lisent si elles ne le sont pas (24 oct. 2026), une à la fois, une minute après le démarrage.
import('./villes-secteur.js').then((m) => m.planifier()).catch((e) => console.error('[villes du secteur] :', e.message));
// Le matin des mandataires (24 oct. 2026) : une notification par jour ouvré, à 8 h, sur Render.
import('./mandataire-matin.js').then((m) => m.planifier()).catch((e) => console.error('[matin] :', e.message));
// La préparation des rendez-vous du lendemain, mise à jour et notifiée à 18 h (26 oct. 2026).
import('./preparation-rdv.js').then((m) => m.planifier()).catch((e) => console.error('[preparation] :', e.message));
import('./visites-acquereur.js').then((m) => m.planifier()).catch((e) => console.error('[visites] :', e.message));
import('./dossier-vente.js').then((m) => m.planifier()).catch((e) => console.error('[dossier de vente] :', e.message));
// La facture Anthropic lue d'avance (13 déc. 2026, Jules : « améliore les performances ») : la page Coûts IA s'ouvre sans
// l'attendre. L'API de la facture est gratuite ; une minute après le démarrage, pour ne pas peser sur lui.
if (!process.env.NODE_TEST_CONTEXT) setTimeout(() => import('./couts-anthropic.js').then((m) => m.prechaufferFacture()).catch(() => {}), 60_000).unref?.();
// Lu d'avance après le démarrage (18 déc. 2026, Jules : « Lecture des clients, des agents, des projets : beaucoup trop
// long ») : la liste des clients de Twenty, et l'index des visites par personne (fiche d'un client) ; sans cela, la
// première personne à ouvrir après un déploiement attendait ces lectures.
if (!process.env.NODE_TEST_CONTEXT) {
  setTimeout(() => import('./dashboard-equipe.js').then((m) => m.prechaufferClients()).catch(() => {}), 8_000).unref?.();
  // La vue d'ensemble du Dashboard prête avant la première ouverture (18 déc. 2026) : les deals de Twenty et le plateau.
  setTimeout(() => Promise.all([import('./suivi-transactions.js').then((m) => m.suiviTransactions()), import('./plateau.js').then((m) => m.plateauEnDirect())]).catch(() => {}), 12_000).unref?.();
  setTimeout(() => { try { for (const e of ['VisitePage', 'VisiteSession']) Records.idsParChamp(e, 'par', ''); } catch { /* lu à la première fiche */ } }, 90_000).unref?.();
}
// Les gels du serveur et leur coupable, au journal (« [gel] »), sur Render (22 nov. 2026).
import('./gel.js').then((m) => m.demarrerGels()).catch((e) => console.error('[gel] :', e.message));
// La Mémoire Klocka (30 oct. 2026) : le lecteur des boîtes autorisées reprend au démarrage ce qu'il n'a pas fini.
import('./memoire/scraper.js').then((m) => m.planifier()).catch((e) => console.error('[mémoire] :', e.message));
// Les fiches venues d'un mail datées du jour où il est arrivé, pas de celui où l'agent l'avait écrit (18 nov. 2026).
if (!process.env.NODE_TEST_CONTEXT) import('./memoire/memoire.js').then((m) => { const n = m.recalerDatesRecues(); if (n) console.log(`[mémoire] ${n} fiche(s) redatée(s) du jour de leur arrivée`); }).catch((e) => console.warn('[mémoire] dates :', e?.message || e));
// Le Layer (15 oct. 2026) : la file de ses tâches repart au démarrage, et les sources restées en attente d'extraction avec elle.
// Haka (17 oct. 2026) : ses tâches reprennent au démarrage ; un pas externe surpris en cours devient incertain, jamais rejoué.
import('./haka/drapeaux.js').then(async (D) => { if (!D.FILE) return; await import('./haka/declencheurs.js'); (await import('./haka/competences/relances-matin.js')).planifier(); const r = await (await import('./haka/taches.js')).reprendre(); if (r.reprises || r.incertaines) console.log(`[haka] ${r.reprises} tâche(s) reprise(s), ${r.incertaines} incertaine(s)`); }).catch((e) => console.error('[haka] reprise :', e.message));
import('./layer.js').then(async (L) => { const T = await import('./layer-taches.js'); T.reprendre(); const n = L.reprendreExtractions(); if (n) console.log(`[layer] ${n} source(s) remise(s) en file d'extraction`); (await import('./layer-cycle.js')).planifier(); const R = await import('./layer-recherche.js'); const x = R.rattraper(); if (x.fts || x.embeddings_en_file) console.log(`[layer] index rattrapé : ${x.fts} fait(s) en plein texte, ${x.embeddings_en_file} embedding(s) en file`); }).catch((e) => console.error('[layer] reprise :', e.message));
monterAudience(app);
amorcerBacASable();
// L'équipe (10 oct. 2026) : admins et mandataires, à part des clients.
monterEquipe(app);
monterKZoning(app);
monterKExpertise(app);
monterKEstimation(app);
monterKValeurLocative(app);
// Le socle de la boîte à outils de Haka (18 oct. 2026, lot 1) : sources, interrupteur, local, entrepôt.
monterSocle(app);
import('./socle/entrepot.js').then((m) => m.planifierImports()).catch((e) => console.error('[entrepot] :', e.message));
// La collecte d'annonces des sites d'agences (lot 3) : éteinte tant que BOITE_OUTILS, la source « annonces » et ANNONCES_COLLECTE=1 ne sont pas réunis.
import('./annonces/collecte.js').then((m) => m.planifierCollecte()).catch((e) => console.error('[annonces] :', e.message));
monterKFoncier(app);
monterKPatrimoine(app);
monterTokimo(app);
monterKProspective(app);
monterLeadMagnet(app);
monterKTransactions(app);
monterKVacance(app);
monterKData(app);
// Outils (13 oct. 2026) : Vacance, les signaux publics autour d'une adresse ; les communes chargées se rafraîchissent la nuit.
monterOutils(app);
// Suivi > Réunion (14 oct. 2026) : une réunion enregistrée, transcrite au fil de l'eau, qui nourrit l'Intelligence.
monterReunions(app);
import('./outils/vacance.js').then((m) => m.planifier()).catch((e) => console.error('[vacance] module absent :', e.message));

// L'état de la plateforme, écrit dans docs/etat-plateforme.md : une session de
// travail le lit et connaît l'usage réel au lieu de repartir de zéro.
import('./etat-plateforme.js')
  .then((m) => m.tenirAJour())
  .catch((e) => console.error('[état] module absent :', e.message));

// Les messages d'AK (16 oct. 2026, Jules) : son premier message, une fois, à chaque super admin.
import('./ak-messages.js')
  .then((m) => m.accueillir())
  .catch((e) => console.error('[messages AK] :', e.message));

// Les notes d'appel du chat d'avant le 16 oct. : leur appel inscrit au carnet des agents, une fois.
import('./deal/appels.js')
  .then((m) => m.rattraperNotesAuCarnet())
  .then((r) => { if (r?.inscrites) console.log(`[notes d'appel] ${r.inscrites} inscrite(s) au carnet`); })
  .catch((e) => console.error("[notes d'appel] :", e.message));

// Le coach (tutos et quiz « Pour progresser ») retiré le 17 oct. 2026 (Jules) : plus de quiz le matin, plus de route ; server/coaching.js reste, déconnecté.

// Le mail des nouveautés (16 oct. 2026, Jules) : chaque matin vers 8 h, à l'équipe, s'il y a du nouveau (Render seulement).
import('./nouveautes-mail.js')
  .then((m) => m.planifier())
  .catch((e) => console.error('[nouveautés] module absent :', e.message));

// Les règles de la prospection contrôlées chaque nuit, et leur mail de 7 h : coupés le 16 oct. 2026 (Jules).
// Le contrôle reste dans server/prospection/controles.js (planifier) ; le rebrancher ici le relance.

// Le score « Zone » de l'Off-market Simple, réentraîné chaque nuit à 3 h (Render seulement).
import('./off-market/zone/modele.js')
  .then((m) => m.planifier())
  .catch((e) => console.error('[zone] module absent :', e.message));

const DIST_DIR = path.join(__dirname, '..', 'dist');
if (fs.existsSync(DIST_DIR)) {
  // La page, avec les fichiers de l'adresse demandée annoncés d'avance (server/page-html.js).
  const pageDe = lecteurDePage(DIST_DIR);
  // Sur app.kpartners.immo, la page porte le nom, l'icône et le manifeste de K Partners (server/pwa-kpartners.js) :
  // avant express.static, qui servirait sinon l'index.html de Klocka sur « / ». Lu à chaque fois : il change à chaque
  // construction et pèse quelques kilo-octets.
  app.use(async (req, res, next) => {
    if (!demandeDePage(req.method, req.path) || espaceDeHoteKp(req.headers.host) !== 'kpartners') return next();
    try {
      const html = avecDepart(pageKpartners(pageDe(req.path)), await departDe(req, res));
      res.setHeader('Cache-Control', 'private, no-cache');
      res.type('html').send(html);
    } catch { next(); }
  });
  // « / » avant express.static, qui servirait index.html sans la session.
  app.get('/', async (req, res, next) => {
    try {
      const html = avecDepart(pageDe('/'), await departDe(req, res));
      res.setHeader('Cache-Control', 'private, no-cache');
      res.type('html').send(html);
    } catch { next(); }
  });
  app.use(assetsCompresses(DIST_DIR));
  // Les fichiers d'`assets` portent une empreinte dans leur nom : un contenu
  // modifié change de nom. Ils peuvent donc être gardés sans limite par le
  // navigateur — c'est ce qui fait qu'une deuxième visite ne retélécharge rien.
  // index.html, lui, ne doit jamais être gardé : c'est lui qui désigne les
  // empreintes du moment.
  app.use(
    express.static(DIST_DIR, {
      setHeaders: (res, chemin) => {
        // Seul dist/assets porte des empreintes : le site vitrine (dist/kpartners/assets) n'en a pas.
        if (chemin.startsWith(path.join(DIST_DIR, 'assets') + path.sep)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (chemin.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-cache');
        }
      },
    })
  );
  // SPA fallback: any non-API route is handled by React Router.
  app.get('*', async (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) return next();
    let html;
    try { html = avecDepart(pageDe(req.path), await departDe(req, res)); } catch (e) { return next(e); }
    res.setHeader('Cache-Control', 'private, no-cache');
    res.type('html').send(html);
  });
}

// Le préchauffage vidéo (navigateur Remotion + bundle webpack) n'est plus lancé au démarrage (22 oct. 2026) : le
// « Teaser client » a quitté l'écran le 21 oct., et le bundle gardait des centaines de mégaoctets pour rien sur un
// serveur tué plusieurs fois par jour faute de mémoire. Le premier rendu, s'il revient, le construit.

// La mémoire, écrite dans le journal (22 oct. 2026, Jules : « 502 Bad Gateway tout le temps ») : celle de tout le
// conteneur (Node, Chromium, processus enfants) comme Render la compte, et celle de Node. Toutes les heures, et toutes
// les dix minutes au-dessus de 1,4 Go : un prochain arrêt pour mémoire dira ce qui tournait.
// Le 30 oct. 2026 (quatre arrêts le matin) : Node montait à 1,9 Go pour un tas de 50 à 200 Mo, la mémoire native prise
// par un pic n'était jamais rendue. « npm start » lance donc Node avec MALLOC_ARENA_MAX=2 (glibc garde moins de réserves
// qu'il ne rend pas) et un tas plafonné à 1 200 Mo (le ramasse-miettes travaille avant que le conteneur touche 2 Go).
if (EN_PRODUCTION) {
  const lireConteneur = () => {
    for (const f of ['/sys/fs/cgroup/memory.current', '/sys/fs/cgroup/memory/memory.usage_in_bytes']) {
      try { return Number(fs.readFileSync(f, 'utf8').trim()) || null; } catch { /* pas ce cgroup */ }
    }
    return null;
  };
  let dernier = 0;
  setInterval(() => {
    const m = process.memoryUsage();
    const c = lireConteneur();
    const haut = (c || m.rss) > 1.4e9;
    if (!haut && Date.now() - dernier < 3600_000) return;
    dernier = Date.now();
    const mo = (n) => `${Math.round(n / 1e6)} Mo`;
    // Les routes qui ont fait monter Node depuis le relevé d'avant (30 oct. 2026) : un pic dit enfin son origine.
    const routes = resumerEtRepartir();
    console.log(`[memoire] conteneur ${c ? mo(c) : '?'} · Node ${mo(m.rss)} (tas ${mo(m.heapUsed)}/${mo(m.heapTotal)}, hors tas ${mo(m.external)})${haut ? ' · HAUT' : ''}${routes ? ` · ${routes}` : ''}`);
  }, 10 * 60_000).unref();
}

// Extractions interrompus par un arrêt du serveur : on les reprend, sinon
// leurs pièces resteraient marquées « en cours » sans que rien n'avance.
import('./deal/file-extraction.js').then(({ reprendreEnAttente }) => {
  const n = reprendreEnAttente(UPLOAD_DIR);
  if (n) console.log(`  ▸ ${n} extraction(s) repris après redémarrage`);
}).catch((e) => console.warn(`[démarrage] extractions en attente : ${e?.message || e}`));
import('./deal/analyse-pieces.js').then(({ reprendreEnAttente }) => {
  const n = reprendreEnAttente(UPLOAD_DIR);
  if (n) console.log(`  ▸ ${n} lecture(s) de pièce reprise(s) après redémarrage`);
}).catch((e) => console.warn(`[démarrage] lectures de pièces en attente : ${e?.message || e}`));
import('./deal/lecture-libre.js').then(({ reprendreLibres }) => {
  const n = reprendreLibres(UPLOAD_DIR);
  if (n) console.log(`  ▸ ${n} résumé(s) de pièce repris après redémarrage`);
}).catch((e) => console.warn(`[démarrage] résumés de pièces en attente : ${e?.message || e}`));

// La base retient sa date de naissance : c'est elle qu'on lit dans /api/health
// pour savoir si l'hébergeur l'a effacée.
if (!Meta.get('base_creee_le')) Meta.set('base_creee_le', new Date().toISOString());

// Sur Render sans disque, tout est perdu au prochain déploiement : le dire au
// démarrage, en clair, avant que ce soit arrivé.
if (process.env.RENDER && !(process.env.KLOCKA_DATA_DIR || '').trim()) {
  console.warn(
    '\n  ⚠  BASE ÉPHÉMÈRE : ce service tourne sur Render sans KLOCKA_DATA_DIR.\n' +
      '     Comptes, sessions, dossiers et clients seront effacés au prochain déploiement.\n' +
      '     Attachez un disque (ex. /var/data) et déclarez KLOCKA_DATA_DIR=/var/data.\n'
  );
}

// Les demandes déjà envoyées avant l'existence du registre des engagements
// entrent au registre rétroactivement — EmailLog garde tout, rien n'est perdu.
import('./deal/engagements.js').then(({ rattraperDepuisEmailLog }) => {
  rattraperDepuisEmailLog();
}).catch((e) => console.warn(`[démarrage] registre des engagements : ${e?.message || e}`));

// Agents des dossiers → fiches CRM, dès le démarrage.
import('./deal/crm-sync.js').then(({ synchroniserAgents }) => {
  const { crees, completes } = synchroniserAgents();
  if (crees || completes) console.log(`  ▸ CRM : ${crees} agent(s) créé(s), ${completes} complété(s)`);
}).catch((e) => console.warn(`[démarrage] synchronisation CRM : ${e?.message || e}`));

// Veille des boîtes mail : relève périodique et rattachement des réponses aux
// dossiers. Sans portée de lecture Gmail accordée, elle ne démarre pas.
import('./deal/veille-mails.js').then(({ demarrerVeille }) => {
  const active = demarrerVeille();
  console.log(
    active
      ? `  ▸ Veille des boîtes mail active (toutes les ${process.env.MAIL_VEILLE_MINUTES || 15} min, les boîtes communes toutes les ${process.env.MAIL_COMMUNES_SECONDES || 15} s)`
      : '  ▸ Veille des boîtes mail inactive (GOOGLE_GMAIL_READ absent)'
  );
}).catch((e) => console.warn(`[démarrage] veille des boîtes mail : ${e?.message || e}`));

// AK dans Google Chat : le compte de l'équipe relit le groupe et répond
// quand on le mentionne. Sans GOOGLE_CHAT=true, il ne démarre pas.
// Les tâches de fond lancées depuis l'application : leur fin s'annonce par
// une notification, même sans compte Google Chat.
setInterval(() => {
  import('./ak/veille.js').then(({ avancerTachesApp }) => avancerTachesApp()).catch((e) => console.warn('[ak app] tâches :', e?.message || e));
}, 30_000).unref?.();

// L'emailing passe ses données à la v2 au démarrage (une fois, sans perte).
import('./emailing/schema.js').then(({ migrer }) => {
  const b = migrer();
  if (!b.deja) console.log(`[emailing] migration v2 : ${b.contacts} contact(s), ${b.listes} liste(s), ${b.sequences} séquence(s), ${b.envois} envoi(s), ${b.templates} template(s)`);
}).catch((e) => console.warn(`[démarrage] migration emailing : ${e?.message || e}`));

// Un résumé pour chaque agent appelé, par Haiku, une seule fois et en ligne seulement (17 déc. 2026, Jules : accord pour
// moins de 1 $ ; plafond à 1,5 $ ; server/fiche-dossier/resumes-agents.js). Marqué fait dans Meta : jamais relancé.
if (process.env.RENDER) {
  import('./fiche-dossier/resumes-agents.js').then((m) => m.lancerUneFois()).catch((e) => console.warn('[resumes-agents]', e?.message || e));
  // La lecture complète des rendez-vous déjà importés (17 déc. 2026, Jules ; plafond 3 $ ; server/visio/rendez-vous-contexte.js).
  import('./visio/rendez-vous-contexte.js').then((m) => { m.lancerRattrapageUneFois(); m.lancerRelienceUneFois(); m.lancerLectureDesReliesUneFois(); }).catch((e) => console.warn('[rendez-vous]', e?.message || e));
  import('./visio/moments-forts.js').then((m) => m.lancerLectureDeTousUneFois()).catch((e) => console.warn('[moments forts]', e?.message || e));
}

// La file de l'emailing : chaque minute, les réponses reçues sortent leurs
// auteurs des séquences qui le demandent, puis les étapes de séquence et les
// campagnes dont l'heure est venue partent par Resend. Sur Render seulement,
// sauf EMAILING_AUTO=true ; et même alors, le garde-fou d'envoi.js empêche
// tout envoi chez un vrai contact hors Render.
if (process.env.RENDER || process.env.EMAILING_AUTO === 'true') {
  let fileEnCours = false;
  setInterval(async () => {
    if (fileEnCours) return;
    fileEnCours = true;
    try {
      const M = await import('./emailing/index.js');
      const C = await import('./emailing/campagnes.js');
      const N = await import('./emailing/newsletters.js');
      const sorties = await M.reponsesRecues();
      const s = await M.tourEmailing();
      // Les newsletters d'abord : un mail prêt dont l'heure est venue devient une campagne, envoyée dans la foulée.
      // Les listes tirées de Monday se relisent une fois par jour, avant que les newsletters partent.
      await (await import('./emailing/listes-monday.js')).tourMonday().catch((e) => console.warn('[emailing] listes Twenty CRM :', e?.message || e));
      const nl = await N.tourNewsletters();
      const c = await C.tourCampagnes();
      // Le module (8 nov. 2026) : les faits, les parcours, puis la file des automatisations.
      await (await import('./emailing/moteur.js')).tour();
      if (sorties || s?.envoyes || c?.envoyes || nl?.lances || nl?.alertes) console.log(`[emailing] ${nl?.lances || 0} mail(s) de newsletter lancé(s), ${nl?.alertes || 0} alerte(s), ${s?.envoyes || 0} email(s) de séquence, ${c?.envoyes || 0} de campagne, ${sorties} sortie(s) sur réponse`);
    } catch (e) {
      console.warn('[emailing]', e?.message || e);
    } finally {
      fileEnCours = false;
    }
  }, 60_000).unref?.();
}

// Les liens de fiches de mandataires donnés par Jules (23 oct. 2026) : rangés dans la liste de leur ville au démarrage.
if (!process.env.NODE_TEST_CONTEXT) {
  setTimeout(() => import('./prospection/agent-ia.js')
    .then((m) => { for (const b of m.importerAnnuairesFournis()) if (!b.deja) console.log('[mandataires]', JSON.stringify(b).slice(0, 300)); })
    .catch((e) => console.warn('[mandataires]', e?.message || e)), 20_000).unref?.();
}

// Gmail pousse les mails arrivés (17 nov. 2026, Jules) : chaque boîte lisible est surveillée au démarrage puis chaque
// jour (la surveillance dure sept jours). Sans GMAIL_PUSH_SUJET et GMAIL_PUSH_JETON, rien ne part (server/gmail-push.js).
if (process.env.RENDER && !process.env.NODE_TEST_CONTEXT) {
  const surveiller = () => import('./gmail-push.js').then((P) => P.surveillerToutes()).catch((e) => console.warn('[gmail push] :', e?.message || e));
  setTimeout(surveiller, 90_000).unref?.();
  setInterval(surveiller, 24 * 3600_000).unref?.();
}

// Les annonces de commerce d'Equimmox dans la Mémoire (17 nov. 2026, Jules : « commence avec une ville ») : les villes de
// MEMOIRE_EQUIMMOX_VILLES, un export Equimmox par ville et par jour, sur Render (server/memoire/equimmox.js).
if (process.env.RENDER && !process.env.NODE_TEST_CONTEXT && String(process.env.MEMOIRE_EQUIMMOX_VILLES || '').trim()) {
  const importer = () => import('./memoire/equimmox.js').then((m) => m.importerLesVilles()).catch((e) => console.warn('[mémoire] Equimmox :', e?.message || e));
  setTimeout(importer, 6 * 60_000).unref?.();
  setInterval(importer, 6 * 3600_000).unref?.();
}

// Les prix écrits hors taxe (27 nov. 2026, Jules : « FAI hors taxe : le signaler et recalculer ») : les dossiers déjà lus
// sur le prix HT se recalculent une fois sur le TTC, deux minutes après le démarrage (server/deal/prix.js).
if (!process.env.NODE_TEST_CONTEXT) {
  setTimeout(() => Promise.all([import('./deal/prix.js'), import('./deal/index.js')])
    .then(([P, D]) => P.recalculerPrixHorsTaxe({ Records, reevaluerLot: D.reevaluerLot }))
    .catch((e) => console.warn('[prix HT] :', e?.message || e)), 2 * 60_000).unref?.();
}

// La reprise des transferts du 16 nov. (17 nov. 2026, Jules : « 7 mails avec 8 fiches », 2 traitées) : une fois, trois
// minutes après le démarrage, sur Render ; les fiches transférées sans consigne vont en Mémoire (haka/competences/transfert.js).
if (process.env.RENDER && !process.env.NODE_TEST_CONTEXT) {
  // D'abord les mails de l'équipe écartés à tort sur sourcing@, relus aussitôt ; puis la reprise des fiches.
  setTimeout(() => import('./deal/veille-mails.js').then(async (V) => { if (await V.reexaminerEcartesCommuns()) await V.relever(); }).catch((e) => console.warn('[veille] réexamen :', e?.message || e)), 60_000).unref?.();
  setTimeout(() => import('./haka/competences/transfert.js').then((m) => m.reprendreTransferts()).catch((e) => console.warn('[transfert] reprise :', e?.message || e)), 3 * 60_000).unref?.();
  // Les transferts bloqués sur la question du côté, invisible depuis le retrait de la cloche (18 nov. 2026, Jules) : ils repartent.
  setTimeout(() => import('./haka/competences/transfert.js').then((m) => m.debloquerCotes()).catch((e) => console.warn('[transfert] côtés :', e?.message || e)), 4 * 60_000).unref?.();
  // « Remplace la liste Grenoble par Grenoble 2 » (18 nov. 2026, Jules) : la liste préparée sur le poste (personnes Apollo,
  // collaborateurs, numéros et photos des sites) remplace celle de Grenoble, une fois ; appels, carnet et relances gardés.
  // Nice de même, puis toutes les villes de prospection (18 nov. 2026, Jules : « les agents déjà appelés dans cette liste,
  // pas de doublons » ; « fais pareil pour toutes les autres villes ») : chaque fichier de server/prospection/donnees,
  // l'un après l'autre, une fois par ville.
  setTimeout(() => import('./prospection/remplacer-liste.js').then((m) => m.remplacerToutes()).catch((e) => console.warn('[liste] remplacements :', e?.message || e)), 2 * 60_000).unref?.();
  // Toutes les fiches de la Mémoire (hors annonces Equimmox) reposées une fois dans Propriétés Klocka (18 nov. 2026, Jules).
  setTimeout(() => import('./memoire/twenty.js').then((m) => m.reposerKlocka()).catch((e) => console.warn('[mémoire] Propriétés Klocka :', e?.message || e)), 6 * 60_000).unref?.();
  // La sauvegarde de Monday dans la plateforme (25 nov. 2026, Jules : « fais le maximum ») : une fois, huit minutes après le
  // démarrage, tant qu'aucune n'a été faite sur ce serveur et que Monday se lit encore ; ensuite, le bouton de la page.
  setTimeout(() => import('./crm/sauvegarde-monday.js').then((m) => {
    if (m.etatSauvegarde()?.fin || m.listeSauvegarde().tableaux.length || !m.mondayLisible()) return;
    const r = m.lancerSauvegarde();
    console.log(`[monday-sauvegarde] lancée au démarrage : ${r.ok ? 'oui' : r.error}`);
  }).catch((e) => console.warn('[monday-sauvegarde] démarrage :', e?.message || e)), 8 * 60_000).unref?.();
}

// Ce qui remplit le disque (24 nov. 2026, Jules : « database or disk is full » ; « qu'est-ce qui remplit le disque ? ») :
// 45 s après le démarrage puis toutes les six heures, une ligne « [disque] » au journal ; rien n'est écrit sur le disque.
if (!process.env.NODE_TEST_CONTEXT && !process.env.KLOCKA_BAC_A_SABLE) {
  const disque = () => import('./disque.js').then(async (m) => {
    const { DATA_DIR, CHEMIN_UPLOADS } = await import('./db.js');
    console.log(m.ligneDuDisque(await m.mesurerDisque([DATA_DIR, CHEMIN_UPLOADS])));
  }).catch((e) => console.warn('[disque] :', e?.message || e));
  setTimeout(disque, 45_000).unref?.();
  setInterval(disque, 6 * 3600_000).unref?.();
}

// Le record de fiches reçues, compté dans la Mémoire (24 nov. 2026, Jules : « chaque dimanche, ça calcule si le record a
// été battu ») : deux minutes après le démarrage (la dernière semaine finie, si elle n'est pas vérifiée), puis chaque
// heure ; il ne compte vraiment que le dimanche soir à partir de 22 h et une fois par semaine (server/memoire/record-memoire.js).
if (!process.env.NODE_TEST_CONTEXT && !process.env.KLOCKA_BAC_A_SABLE) {
  const record = () => import('./memoire/record-memoire.js').then((m) => m.verifierRecord()).catch((e) => console.warn('[record] :', e?.message || e));
  setTimeout(record, 2 * 60_000).unref?.();
  setInterval(record, 3600_000).unref?.();
}

// Le compte rendu des transferts traités avant qu'il existe, ou pendant un redémarrage (23 nov. 2026, Jules : « il faut
// que ça fasse le truc pour le dernier mail ») : une minute après le démarrage, les 48 dernières heures.
if (!process.env.NODE_TEST_CONTEXT && !process.env.KLOCKA_BAC_A_SABLE) {
  setTimeout(() => import('./haka/compte-rendu-transfert.js').then((m) => { const n = m.rattraperComptesRendus(); if (n) console.log(`[transfert] ${n} compte(s) rendu(s) rattrapé(s)`); })
    .catch((e) => console.warn('[transfert] rattrapage des comptes rendus :', e?.message || e)), 60_000).unref?.();
}

// Le nom de Twenty fait foi sur les fiches des agents et des clients (23 nov. 2026, Jules) : posé sur tous ceux que le
// CRM rattache, cinq minutes après le démarrage puis chaque jour. Twenty est lu, jamais écrit ; un clic dans le CRM le
// remet à jour entre deux passages.
if (!process.env.NODE_TEST_CONTEXT && !process.env.KLOCKA_BAC_A_SABLE) {
  const nommer = () => import('./twenty.js').then((T) => (T.twentyConfigure() ? import('./crm/klocka.js').then((m) => m.nommerDepuisTwenty()) : null))
    .then((r) => { if (r && (r.agents || r.clients)) console.log(`[crm] noms de Twenty posés : ${r.agents} agent(s), ${r.clients} client(s)`); })
    .catch((e) => console.warn('[crm] noms de Twenty :', e?.message || e));
  setTimeout(nommer, 5 * 60_000).unref?.();
  setInterval(nommer, 24 * 3600_000).unref?.();
  // Une seule fiche par chose (25 nov. 2026, Jules : « une fiche pour Rachel, la même dans l'assistant et le CRM ») :
  // les fiches nées sous une autre clé (sa demande, sa ligne du CRM, le projet d'un dossier) rejoignent la bonne.
  setTimeout(() => import('./fiche-dossier/une-cle.js').then((m) => { const f = m.fondreTout(); if (f.length) console.log(`[fiches] ${f.length} clé(s) fondue(s) dans leur fiche : ${f.map(([a, b]) => `${a} → ${b}`).join(', ')}`); })
    .catch((e) => console.warn('[fiches] une seule fiche par chose :', e?.message || e)), 90_000).unref?.();
}

// Le tableau Agences de Twenty (16 nov. 2026, Jules : « il n'y a que Nice et Rennes alors qu'on en a fait beaucoup
// plus ») : les listes de la Prospection vivent dans la base du serveur en ligne ; il y pose les villes nouvelles (une
// vue chacune) et leurs agences, quatre minutes après le démarrage puis toutes les demi-heures. Sur Render seulement :
// une copie locale n'écrit pas dans Twenty d'elle-même. AGENCES_TWENTY=0 le coupe.
if (process.env.RENDER && !process.env.NODE_TEST_CONTEXT && process.env.AGENCES_TWENTY !== '0') {
  const poserAgences = () => import('./crm/agences-twenty.js').then((m) => m.entretenir()).catch((e) => console.warn('[agences]', e?.message || e));
  setTimeout(poserAgences, 4 * 60_000).unref?.();
  setInterval(poserAgences, 30 * 60_000).unref?.();
}

// La carte (22 oct. 2026) : préparée deux minutes après le démarrage, puis toutes les 30 minutes ; la première
// géolocalisation des villes prend une minute, personne ne l'attend devant l'écran.
if (!process.env.NODE_TEST_CONTEXT && !process.env.KLOCKA_BAC_A_SABLE) {
  const preparerCarte = () => import('./carte.js').then(({ carte }) => carte({ frais: true })).catch((e) => console.warn('[carte]', e?.message || e));
  setTimeout(preparerCarte, 2 * 60_000).unref?.();
  setInterval(preparerCarte, 30 * 60_000).unref?.();
}

// La prospection des mandataires (3 nov. 2026) : clients et carte de chaque secteur calculés avant la première
// ouverture, une minute après le démarrage, puis toutes les cinq minutes pour un secteur nouveau ou redessiné.
if (!process.env.NODE_TEST_CONTEXT && !process.env.KLOCKA_BAC_A_SABLE) {
  const preparerProspection = () => import('./mandataire-prospecter.js').then(({ preparerLesSecteurs }) => preparerLesSecteurs())
    .then((n) => n && console.log(`[prospection] ${n} secteur(s) prêt(s)`)).catch((e) => console.warn('[prospection]', e?.message || e));
  setTimeout(preparerProspection, 60_000).unref?.();
  setInterval(preparerProspection, 5 * 60_000).unref?.();
}

// La relecture de l'annuaire (3 nov. 2026, Jules : « pas la nuit, lance-le directement ») : deux minutes après le
// démarrage, par lots, sous les limites de l'API ; reprise tous les quarts d'heure si elle a été coupée, jusqu'à la fin
// (server/annuaire-relecture.js). RELECTURE_ANNUAIRE=0 la coupe.
if (!process.env.NODE_TEST_CONTEXT && !process.env.KLOCKA_BAC_A_SABLE) {
  const relire = () => import('./annuaire-relecture.js').then(async (R) => {
    const r = await R.relire();
    if (r.relus || r.erreurs) console.log(`[annuaire] ${r.relus} relus, ${r.erreurs} en erreur`);
  }).catch((e) => console.warn('[annuaire]', e?.message || e));
  setTimeout(relire, 2 * 60_000).unref?.();
  setInterval(relire, 15 * 60_000).unref?.();
}

// La date d'ouverture des commerces (3 nov. 2026, Jules) : le stock en base tout de suite, le stock national de l'INSEE
// lu en flux une fois par mois (server/ouverture-commerces.js), dans un processus à part et à basse priorité : lu dans
// celui du serveur, il ralentissait les fiches de tout le monde. OUVERTURES_COMMERCES=0 la coupe.
if (!process.env.NODE_TEST_CONTEXT && !process.env.KLOCKA_BAC_A_SABLE && process.env.OUVERTURES_COMMERCES !== '0') {
  let lecteur = null;
  const dater = async () => {
    if (lecteur) return;
    const { spawn } = await import('child_process');
    const script = path.join(__dirname, 'ouverture-commerces.js');
    lecteur = spawn(process.platform === 'win32' ? process.execPath : 'nice', process.platform === 'win32' ? [script] : ['-n', '15', process.execPath, script], { cwd: path.join(__dirname, '..'), env: process.env, stdio: ['ignore', 'inherit', 'inherit'] });
    lecteur.on('exit', () => { lecteur = null; });
    lecteur.on('error', (e) => { console.warn('[ouvertures]', e?.message || e); lecteur = null; });
  };
  setTimeout(dater, 3 * 60_000).unref?.();
  setInterval(dater, 24 * 3600_000).unref?.();
}

// Les bureaux vides (3 nov. 2026, Jules) : le stock SIRENE des départements des secteurs, une fois par mois, puis les
// sociétés parties à une autre adresse (server/bureaux-vides.js) ; à part et à basse priorité. BUREAUX_VIDES=0 le coupe.
if (!process.env.NODE_TEST_CONTEXT && !process.env.KLOCKA_BAC_A_SABLE && process.env.BUREAUX_VIDES !== '0') {
  let lecteur = null;
  const chercher = async () => {
    if (lecteur) return;
    const { spawn } = await import('child_process');
    const script = path.join(__dirname, 'bureaux-vides.js');
    lecteur = spawn(process.platform === 'win32' ? process.execPath : 'nice', process.platform === 'win32' ? [script] : ['-n', '15', process.execPath, script], { cwd: path.join(__dirname, '..'), env: process.env, stdio: ['ignore', 'inherit', 'inherit'] });
    lecteur.on('exit', () => { lecteur = null; });
    lecteur.on('error', (e) => { console.warn('[bureaux-vides]', e?.message || e); lecteur = null; });
  };
  setTimeout(chercher, 6 * 60_000).unref?.();
  setInterval(chercher, 24 * 3600_000).unref?.();
}

// L'entretien du disque (22 oct. 2026) : copies du bac à sable oubliées, recherches DVF périmées, journaux trop
// gros, journal d'écriture de SQLite. Rien que l'application relise. Cinq minutes après le démarrage, puis chaque jour.
if (!process.env.NODE_TEST_CONTEXT && !process.env.KLOCKA_BAC_A_SABLE) {
  const entretien = () => import('./entretien-disque.js').then(async ({ entretenir }) => {
    const b = entretenir({ recherches: await Records.champsParLots('DvfRecherche', ['cle', 'le']) });
    if (b.libere || b.lignes.length) console.log(`[entretien] ${(b.libere / 1e6).toFixed(0)} Mo libérés · ${b.lignes.join(' · ')}`);
  }).catch((e) => console.warn('[entretien]', e?.message || e));
  setTimeout(entretien, 5 * 60_000).unref?.();
  setInterval(entretien, 24 * 3600_000).unref?.();
}

// « On t'appelle ? Touche ici » (20 déc. 2026, Jules) : chaque minute, au début des heures de bureau de chacun, la
// notification part une fois par jour sur ses portables (server/enregistrer-appel.js). Sur Render seulement : en local, les
// portables reliés sont ceux de la vraie équipe.
if (process.env.RENDER && !process.env.NODE_TEST_CONTEXT && !process.env.KLOCKA_BAC_A_SABLE) {
  setInterval(() => {
    import('./enregistrer-appel.js').then((m) => m.tour()).then((n) => n && console.log(`[appel] ${n} notification(s) « Un appel ? » envoyée(s)`))
      .catch((e) => console.warn('[appel] notification des heures :', e?.message || e));
  }, 60_000).unref?.();
}

// La veille mandataire : ALX parcourt le secteur, les propriétaires et leurs
// numéros se cherchent à l'avance, la liste du jour se pose chaque matin.
setInterval(() => {
  import('./mandataire-veille.js').then(({ tourDeVeille }) => tourDeVeille()).catch((e) => console.warn('[veille mandataire]', e?.message || e));
}, 5 * 60_000).unref?.();
setTimeout(() => {
  import('./mandataire-veille.js').then(({ tourDeVeille }) => tourDeVeille()).catch((e) => console.warn('[veille mandataire]', e?.message || e));
}, 45_000).unref?.();

// Le relais des analystes : chaque heure, un dossier mandataire dont
// l'analyste est absent (agenda ou absence déclarée) passe à un présent, et
// revient à son titulaire à son retour. RELAIS_ANALYSTES=0 pour couper.
if (process.env.RELAIS_ANALYSTES !== '0') {
  setInterval(() => {
    import('./fil-dossier.js').then(({ tourDesRelais }) => tourDesRelais()).then((n) => n && console.log(`[fil] ${n} relais`)).catch((e) => console.warn('[fil] relais :', e?.message || e));
  }, 60 * 60_000).unref?.();
}

import('./ak/veille.js').then(({ demarrerVeille }) => {
  const active = demarrerVeille();
  console.log(active ? `  ▸ AK suit Google Chat (toutes les ${process.env.AK_INTERVALLE_S || 15} s)` : '  ▸ AK inactif (GOOGLE_CHAT absent)');
}).catch((e) => console.warn(`[démarrage] AK : ${e?.message || e}`));

// La prospection : les appels faits dans Monday comptés, les relances calées,
// les nouveaux agents ajoutés la nuit. Sur Render seulement, sauf
// PROSPECTION_AUTO=true : deux serveurs écriraient deux fois dans Monday.
import('./prospection/index.js').then(({ demarrerProspection }) => {
  const active = demarrerProspection();
  console.log(active ? `  ▸ Prospection suivie (toutes les ${process.env.PROSPECTION_MINUTES || 10} min)` : '  ▸ Prospection : suivi automatique inactif ici');
}).catch((e) => console.warn(`[démarrage] prospection : ${e?.message || e}`));

// L'agent IA de la prospection : une ville coupée par un redémarrage se dit interrompue.
// Les réparations une minute après le démarrage, et par petits morceaux (13 déc. 2026) : le serveur répond d'abord à ceux
// qui attendent.
import('./prospection/agent-ia.js').then(({ reprendre }) => reprendre({ attendre: process.env.NODE_TEST_CONTEXT ? 0 : 60_000 })).catch((e) => console.warn(`[démarrage] agent IA prospection : ${e?.message || e}`));
// La panne de l'accès Google (12-16 nov. 2026) : les mails restés prêts sont écartés, une fois, au démarrage.
if (!process.env.NODE_TEST_CONTEXT) import('./prospection/mails.js').then(({ ecarterMailsDeLaPanne }) => { const n = ecarterMailsDeLaPanne(); if (n) console.log(`[mails] ${n} mail(s) de la panne Google écarté(s)`); }).catch((e) => console.warn('[mails] panne Google :', e?.message || e));
// Le mode appel : une écriture Monday ratée reste orange sur le reçu et se
// réessaie toute seule, chaque minute, jusqu'à ce que la ligne relue soit juste.
setInterval(() => {
  import('./prospection/mode-appel.js').then(({ reessayerAttentes }) => reessayerAttentes()).catch((e) => console.warn(`[mode appel] relance Twenty CRM : ${e?.message || e}`));
}, 60_000).unref?.();

// Lectures de marché restées incomplètes : on avait promis d'y revenir, un
// redémarrage n'annule pas la promesse.
import('./marche/replanification.js').then(({ reprendreLesPromesses }) => {
  const n = reprendreLesPromesses();
  if (n) console.log(`  ▸ ${n} lecture(s) de marché à reprendre`);
}).catch((e) => console.warn(`[démarrage] reprise des lectures de marché : ${e?.message || e}`));

// Dernier filet. Une erreur asynchrone qui n'a trouvé personne pour la
// rattraper — une page Playwright qui meurt, une réponse Google inattendue —
// arrête le processus sous Node : l'application entière tombe pour un incident
// qui ne concernait qu'un dossier. On la journalise et on reste debout.
// Une exception non rattrapée, elle, laisse le processus dans un état incertain :
// on la journalise aussi, mais on rend la main à l'hébergeur, qui redémarrera.
// Les deux sont écrits dans server/data/incidents.log : un 502 dans
// l'interface pendant que le serveur redémarre n'est explicable que si la
// chute a laissé une trace ailleurs que dans un terminal refermé.
process.on('unhandledRejection', (raison) => {
  console.error('[rejet non traité]', raison instanceof Error ? raison.stack : raison);
  noterIncident('rejet', raison);
});
process.on('uncaughtException', (e) => {
  console.error('[exception non rattrapée]', e?.stack || e);
  noterIncident('exception', e);
  process.exit(1);
});

// Les erreurs qui échappent aux routes (12 oct. 2026) : un message lisible en JSON au lieu de la page HTML d'Express.
// Un fichier trop lourd ou trop nombreux (multer) se dit tel quel.
app.use((err, req, res, next) => {
  if (res.headersSent) return;
  const multer = { LIMIT_FILE_SIZE: 'Fichier trop lourd : 50 Mo au plus.', LIMIT_FILE_COUNT: 'Trop de fichiers à la fois : 20 au plus.', LIMIT_UNEXPECTED_FILE: 'Pièce jointe inattendue pour cette action.' };
  if (err?.code && multer[err.code]) return res.status(413).json({ error: multer[err.code] });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Envoi trop volumineux.' });
  console.error('[serveur] erreur non rattrapée :', req.method, req.originalUrl, err?.stack || err);
  res.status(err?.status || 500).json({ error: err?.expose ? err.message : `Erreur du serveur : ${String(err?.message || err).slice(0, 200)}` });
});

// La transcription en temps réel pendant l'appel (15 nov. 2026) : un WebSocket sur le même serveur.
const serveurHttp = app.listen(PORT, () => {
  // Un démarrage est un incident comme un autre : c'est lui qui date les
  // redémarrages, et donc les 502 qu'ils ont provoqués.
  noterIncident('demarrage', `Klocka démarre sur le port ${PORT}`);
  // Les acquéreurs des biens en vente partent dans Twenty (8 nov. 2026, server/crm-acquereurs.js) : relus toutes les 20 s.
  import('./crm-acquereurs.js').then((m) => m.demarrerRattrapage({ toutesLes: 20000 })).catch((e) => console.warn(`[crm] acquéreurs : ${e?.message || e}`));
  // Le schéma du CRM lu dès le démarrage (15 nov. 2026) : le premier qui ouvre le CRM n'attend pas Twenty.
  if (process.env.NODE_ENV !== 'test') import('./crm/ecran.js').then((m) => m.prechaufferSchema()).catch((e) => console.warn(`[crm] préchauffage : ${e?.message || e}`));
  const url = process.env.APP_URL || `http://localhost:${PORT}`;
  const accounts = listAccounts();
  console.log(`\n  ▸ Klocka : ${url}\n`);
  console.log(`    Interface  : ${fs.existsSync(DIST_DIR) ? 'servie sur ce port' : 'absente — lancez `npm run build`'}`);
  console.log(`    IA         : ${llmEnabled ? llmStatus().label : 'désactivée — ajoutez ANTHROPIC_API_KEY dans .env'}`);
  const g = googleStatus();
  console.log(
    `    Connexion Google : ${googleEnabled ? `prête${g.gmail_send ? ' (+ envoi de mails)' : ''}` : 'non configurée — ajoutez GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET dans .env'}`
  );
  if (googleEnabled) {
    // Première cause d'échec de connexion : une URI enregistrée chez Google qui
    // diffère de celle envoyée. On l'affiche telle quelle, à copier-coller.
    console.log(`    URI de redirection à déclarer chez Google (au caractère près) :`);
    console.log(`      ${g.redirect_uri}`);
  }
  console.log(
    `    Expéditeurs : ${accounts.length ? accounts.map((a) => a.email).join(', ') : 'aucun — connectez un compte depuis le dashboard'}\n`
  );
});
import('./ecoute-temps-reel.js').then((m) => m.brancherEcoute(serveurHttp)).catch((e) => console.warn(`[écoute] relais temps réel non branché : ${e?.message || e}`));
