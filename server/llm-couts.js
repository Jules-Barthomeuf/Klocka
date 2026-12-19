// Ce que coûte chaque geste.
//
// Le journal disait déjà combien de temps une demande avait pris ; il ne disait
// pas ce qu'elle avait consommé. Or l'extraction envoie des PDF entiers —
// parfois cent pages — et une facture ne se pilote pas à l'aveugle.
//
// La consommation est captée à la source, dans llm.js, puis attribuée à
// l'opération courante grâce à un contexte asynchrone : une demande à
// l'assistant peut déclencher six appels au modèle, ils comptent tous pour elle.

import { AsyncLocalStorage } from 'node:async_hooks';
import { Records } from './db.js';
import { ajouterDepense } from './budget-ia.js';

const contexte = new AsyncLocalStorage();

// Tarifs publics, en dollars par million de jetons. Une lecture de cache coûte
// un dixième d'une entrée neuve, une écriture un quart de plus.
// La lecture et l'écriture du cache, quand le tarif public s'écarte de la règle (12 oct. 2026 : un vingtième pour les 5.5).
const TARIFS = {
  'claude-opus-5-5': { entree: 4, sortie: 20, lecture: 0.2, ecriture: 5 },
  'claude-sonnet-5-5': { entree: 2, sortie: 10, lecture: 0.1, ecriture: 2.5 },
  'claude-opus-5': { entree: 5, sortie: 25 },
  'claude-opus-4-8': { entree: 5, sortie: 25 },
  'claude-sonnet-5': { entree: 2, sortie: 10 },
  // Haiku 5.5 (2 déc. 2026) : prix de la documentation pour une demande de moins de 100 000 jetons.
  'claude-haiku-5-5': { entree: 0.1, sortie: 0.5 },
  'claude-haiku-4-5': { entree: 1, sortie: 5 },
  'claude-fable-5': { entree: 10, sortie: 50 },
};

const PART_CACHE_LECTURE = 0.1;
const PART_CACHE_ECRITURE = 1.25;
// Une recherche web se paie en plus de ses jetons : 10 $ les 1 000 (tarifs publics, vérifiés le 3 déc. 2026).
// Le journal ne la comptait pas : le 18 novembre coûtait donc plus que les 410 € affichés.
const PRIX_RECHERCHE_WEB = 0.01;

// Le journal compte en dollars, les écrans affichent des euros. Un seul taux,
// ici, pour que la page des coûts et l'état de la plateforme disent le même
// prix.
export const EUR_PAR_USD = 0.92;
export const euros = (n, precis = false) => {
  if (n == null) return '—';
  const e = n * EUR_PAR_USD;
  if (e === 0) return '0 €';
  if (e < 0.01 || precis) return `${e.toFixed(e < 0.01 ? 4 : 3).replace('.', ',')} €`;
  return `${e.toFixed(2).replace('.', ',')} €`;
};

/** Coût en dollars d'un appel, ou null si le modèle n'a pas de tarif connu. */
export function coutDe(modele, u) {
  const t = TARIFS[modele];
  if (!t || !u) return null;
  const entree = (u.entree || 0) * t.entree;
  const lecture = (u.cache_lecture || 0) * (t.lecture ?? t.entree * PART_CACHE_LECTURE);
  // Une écriture gardée une heure coûte deux fois l'entrée (3 déc. 2026) : la facture la compte à part.
  const uneHeure = Math.min(u.cache_ecriture_1h || 0, u.cache_ecriture || 0);
  const ecriture = ((u.cache_ecriture || 0) - uneHeure) * (t.ecriture ?? t.entree * PART_CACHE_ECRITURE) + uneHeure * t.entree * 2;
  const sortie = (u.sortie || 0) * t.sortie;
  return (entree + lecture + ecriture + sortie) / 1_000_000 + (u.recherches || 0) * PRIX_RECHERCHE_WEB;
}

/**
 * Enregistre la consommation d'un appel. Appelé depuis llm.js.
 * Hors opération identifiée, la ligne est écrite telle quelle : mieux vaut une
 * consommation orpheline qu'une consommation invisible.
 */
export function enregistrerUsage(modele, usage) {
  if (!usage) return;
  // `cout_usd` (8 déc. 2026) : le prix déjà compté par l'appelant, pour un service hors des tarifs ci-dessus (Suivi > AEO).
  const cout = usage.cout_usd ?? coutDe(modele, usage);
  const courant = contexte.getStore();
  // Le compte du jour (budget-ia.js) : sans personne nommée, la dépense compte pour le fond.
  ajouterDepense((cout || 0) * EUR_PAR_USD, { fond: !courant?.par || !!courant?.fond });
  // La requête a déjà répondu et écrit sa ligne (3 déc. 2026) : ce qu'elle a lancé en tâche de fond (la préparation des
  // cartes d'appel, par exemple) se perdait. Il s'écrit maintenant à part, à son nom, suivi de « (suite) ».
  if (courant?.ferme) {
    ecrire({ operation: `${courant.libelle || 'requête'} (suite)`, modele, appels: 1, ...usage, cout: cout || 0, par: courant.par || null, duree_ms: null });
    return;
  }
  if (courant) {
    courant.appels += 1;
    courant.entree += usage.entree || 0;
    courant.sortie += usage.sortie || 0;
    courant.cache_lecture += usage.cache_lecture || 0;
    courant.cache_ecriture += usage.cache_ecriture || 0;
    courant.recherches += usage.recherches || 0;
    courant.cout += cout || 0;
    courant.modele = modele;
    return;
  }
  ecrire({ operation: 'hors contexte', modele, appels: 1, ...usage, cout: cout || 0, par: null, duree_ms: null });
}

/**
 * Exécute une opération en comptant ce qu'elle consomme.
 * @param {{operation: string, par?: string, sur?: string}} quoi
 */
export async function mesurer(quoi, fn) {
  // Sans personne nommée, la mesure hérite de celle de la requête qui l'a lancée.
  const parent = contexte.getStore();
  const par = quoi.par || parent?.par || null;
  // `fond` (3 déc. 2026) : une lecture attribuée à quelqu'un (sa boîte lue par la Mémoire) mais que personne n'attend
  // compte avec les tâches de fond.
  const compteur = { ...nouveauCompteur(), par, fond: !!(quoi.fond || parent?.fond) };
  const debut = Date.now();
  const resultat = await contexte.run(compteur, fn);
  if (compteur.appels) ecrire(ligneDe({ ...quoi, par }, compteur, Date.now() - debut));
  return { resultat, consommation: compteur };
}

const nouveauCompteur = () => ({ appels: 0, entree: 0, sortie: 0, cache_lecture: 0, cache_ecriture: 0, recherches: 0, cout: 0, modele: null });

/** La personne à qui l'appel en cours est attribué, ou null pour une tâche de fond. */
export const personneCourante = () => contexte.getStore()?.par || null;

const ligneDe = (quoi, c, duree_ms) => ({
  operation: quoi.operation,
  par: quoi.par || null,
  sur: quoi.sur || null,
  groupe: quoi.groupe || null,
  libelle: quoi.libelle || null,
  modele: c.modele,
  appels: c.appels,
  entree: c.entree,
  sortie: c.sortie,
  cache_lecture: c.cache_lecture,
  cache_ecriture: c.cache_ecriture,
  recherches: c.recherches,
  cout: c.cout,
  duree_ms,
});

// Ce qu'une route consomme sans être mesurée explicitement est quand même
// attribué : à la personne connectée, à la route, avec la durée de la réponse.
// Une opération mesurée à l'intérieur écrit sa propre ligne, et la route n'en
// écrit pas une seconde : le compteur le plus proche gagne.
export function mesurerRequetes(lireUser) {
  return (req, res, next) => {
    if (!req.path.startsWith('/api/')) return next();
    const compteur = nouveauCompteur();
    // La personne est connue dès l'entrée : tout ce que la requête déclenche,
    // même en tâche de fond après la réponse, lui est attribué.
    try { compteur.par = lireUser(req)?.email || null; } catch { compteur.par = null; }
    const debut = Date.now();
    res.on('finish', () => {
      // Une route en expression régulière a un `path` qui n'est pas un texte : le chemin demandé le remplace.
      const route = typeof req.route?.path === 'string' ? req.route.path : req.path;
      compteur.ferme = true;
      compteur.libelle = libelleRoute(req.method, route);
      if (!compteur.appels) return;
      const par = compteur.par;
      ecrire(ligneDe({ operation: compteur.libelle, par, sur: req.params?.dealId || req.params?.id || null }, compteur, Date.now() - debut));
    });
    contexte.run(compteur, next);
  };
}

const LIBELLES_ROUTE = [
  // Le chemin d'une route Express garde ses paramètres (`/functions/:name`) :
  // sans les deux-points, la fonction générique restait « POST /api/... » et
  // tombait dans les opérations non rangées.
  [/\/functions\/:?(\w+)/, (m) => `fonction ${m[1]}`],
  [/\/marche\/question/, () => 'question de marché'],
  [/\/marche/, () => 'marché'],
  [/\/alx\/villes\/[^/]+\/commande/, () => 'commande ALX'],
  [/\/alx\/cibles\/[^/]+\/devanture/, () => 'devanture'],
  [/\/alx\/cibles\/[^/]+\/message/, () => 'message ALX'],
  [/\/alx/, () => 'ALX'],
  [/\/integrations\/invoke-llm/, () => 'modèle (direct)'],
  [/\/preanalyse\/dossiers\/[^/]+\/matrice/, () => 'matrice'],
  [/\/preanalyse\/dossiers\/[^/]+\/(extraction|extraire)/, () => 'extraction'],
  [/\/preanalyse\/dossiers\/[^/]+\/(conversation|question|converser)/, () => 'chat du dossier'],
  [/\/preanalyse\/dossiers\/[^/]+\/video/, () => 'vidéo'],
  [/\/preanalyse\/dossiers\/[^/]+\/presentation/, () => 'présentation'],
  [/\/preanalyse\/dossiers\/[^/]+\/mails?/, () => 'mail du dossier'],
  [/\/preanalyse\/dossiers\/[^/]+\/(redaction|redact|fiche)/, () => 'rédaction'],
  [/\/preanalyse/, () => 'pré-analyse'],
  [/\/prospection\/agents\/[^/]+\/appel/, () => 'appel de prospection'],
  [/\/mandataire/, () => 'mandataire'],
  [/\/assistant\/boite/, () => 'boîte'],
  [/\/assistant/, () => 'assistant'],
  [/\/mails/, () => 'mails'],
  [/\/monday/, () => 'monday'],
];
function libelleRoute(methode, route) {
  for (const [motif, l] of LIBELLES_ROUTE) { const m = route.match(motif); if (m) return l(m); }
  return `${methode} ${route}`;
}

// Au-delà, l'historique pèse sans rien apprendre de plus.
const PLAFOND = 10000;

function ecrire(ligne) {
  try {
    Records.create('CoutIA', { ...ligne, le: new Date().toISOString() });
    // Le compte dans l'index (27 nov. 2026) : chaque appel au modèle relisait les 10 000 lignes du journal.
    Records.elaguer('CoutIA', PLAFOND);
  } catch (e) {
    console.warn('[couts] ligne non écrite :', e?.message || e);
  }
}

/**
 * Synthèse des coûts sur une fenêtre : par opération, par personne, par jour,
 * et le journal ligne à ligne, du plus récent au plus ancien.
 */
export function syntheseCouts(jours = 30, { limite = 100, par = null } = {}) {
  const depuis = new Date(Date.now() - jours * 86400000).toISOString();
  const lignes = Records.list('CoutIA').filter((l) => (l.le || '') >= depuis);

  const cumuler = (map, cle, l) => {
    const e = map.get(cle) || { cle, requetes: 0, appels: 0, entree: 0, sortie: 0, cout: 0, duree_ms: 0 };
    e.requetes += 1;
    e.appels += l.appels || 0;
    e.entree += l.entree || 0;
    e.sortie += l.sortie || 0;
    e.cout += l.cout || 0;
    e.duree_ms += l.duree_ms || 0;
    map.set(cle, e);
  };
  const gestes = regrouper(lignes);
  const groupes = par ? gestes.filter((g) => (g.par || 'tâche de fond') === par) : gestes;
  const journal = groupes.slice(0, limite);
  // Par personne, on compte des gestes, pas des appels : une analyse = une requête.
  const gestesPar = new Map();
  for (const g of gestes) gestesPar.set(g.par || 'tâche de fond', (gestesPar.get(g.par || 'tâche de fond') || 0) + 1);

  const parOperation = new Map();
  const parPersonne = new Map();
  const parJour = new Map();
  for (const l of lignes) {
    cumuler(parOperation, l.operation || 'inconnue', l);
    cumuler(parPersonne, l.par || 'tâche de fond', l);
    cumuler(parJour, (l.le || '').slice(0, 10), l);
  }

  for (const [cle, e] of parPersonne) if (gestesPar.has(cle)) e.requetes = gestesPar.get(cle);
  const tri = (m) => [...m.values()].sort((a, b) => b.cout - a.cout);
  return {
    total: {
      appels: lignes.reduce((n, l) => n + (l.appels || 0), 0),
      entree: lignes.reduce((n, l) => n + (l.entree || 0), 0),
      sortie: lignes.reduce((n, l) => n + (l.sortie || 0), 0),
      cout: lignes.reduce((n, l) => n + (l.cout || 0), 0),
    },
    operations: tri(parOperation),
    personnes: tri(parPersonne),
    jours: [...parJour.values()].sort((a, b) => a.cle.localeCompare(b.cle)),
    journal,
    journal_total: groupes.length,
  };
}

// Une analyse lancée d'un clic, c'est un geste : vingt lectures de documents
// étalées sur un quart d'heure font une ligne, qu'on ouvre pour le détail.
// Les lignes portent un groupe explicite quand l'opération le sait ; sinon,
// la même opération par la même personne, sans trou de plus de dix minutes,
// forme un groupe.
const TROU_MAX_MS = 10 * 60000;
function regrouper(lignes) {
  const chrono = [...lignes].sort((a, b) => String(a.le || '').localeCompare(String(b.le || '')));
  const ouverts = new Map(); // clé → groupe en cours
  const tous = [];
  for (const l of chrono) {
    const t = Date.parse(l.le || '') || 0;
    const debutLigne = t - (l.duree_ms || 0);
    const cle = l.groupe || `${l.operation || 'inconnue'}|${l.par || ''}`;
    let g = ouverts.get(cle);
    if (g && !l.groupe && debutLigne - g.fin_ms > TROU_MAX_MS) g = null;
    if (!g) {
      g = { id: l.id, groupe: l.groupe || null, operation: l.operation || 'inconnue', par: l.par || null, modele: l.modele || null,
        debut_ms: debutLigne, fin_ms: t, appels: 0, entree: 0, sortie: 0, cache_lecture: 0, cout: 0, lignes: [], sur: new Set() };
      ouverts.set(cle, g); tous.push(g);
    }
    g.debut_ms = Math.min(g.debut_ms, debutLigne);
    g.fin_ms = Math.max(g.fin_ms, t);
    g.appels += l.appels || 0; g.entree += l.entree || 0; g.sortie += l.sortie || 0; g.cache_lecture += l.cache_lecture || 0; g.cout += l.cout || 0;
    if (l.modele) g.modele = l.modele;
    if (l.sur) g.sur.add(l.sur);
    g.lignes.push({ id: l.id, le: l.le, libelle: l.libelle || null, sur: l.sur || null, modele: l.modele || null, appels: l.appels || 0,
      entree: l.entree || 0, sortie: l.sortie || 0, cout: l.cout || 0, duree_ms: l.duree_ms ?? null });
  }
  return tous
    .sort((a, b) => b.fin_ms - a.fin_ms)
    .map((g) => ({
      id: g.id, groupe: g.groupe, operation: g.operation, par: g.par, modele: g.modele,
      debut: new Date(g.debut_ms).toISOString(), fin: new Date(g.fin_ms).toISOString(),
      // La durée d'un geste isolé est celle de sa requête ; celle d'une série va du premier au dernier appel.
      duree_ms: g.lignes.length === 1 ? g.lignes[0].duree_ms : g.fin_ms - g.debut_ms,
      appels: g.appels, entree: g.entree, sortie: g.sortie, cache_lecture: g.cache_lecture, cout: g.cout,
      sur: [...g.sur], etapes: g.lignes.length, lignes: g.lignes.sort((a, b) => String(a.le).localeCompare(String(b.le))),
    }));
}

// ---------------------------------------------------------------------------
// Ce que coûte un geste, et non une opération technique.
//
// Le journal parle en noms de code — « matrice », « grille Bail », « hors
// contexte ». Personne ne travaille en ces termes : on lit une pièce, on
// rédige un mail, on pose une question. Cette vue traduit, et surtout ramène
// chaque coût à SON unité. « Matrice : 25 € » ne dit rien ; « lire une pièce :
// 0,35 € » dit tout, parce qu'on sait combien de pièces on dépose par semaine.
// ---------------------------------------------------------------------------

// `parAppel` : le coût se ramène à un appel au modèle (une pièce lue, un mail
// jugé). Sinon il se ramène au geste entier, quel que soit le nombre d'appels
// qu'il a fallu.
const ACTIONS = [
  { cle: 'resume_client', libelle: 'Résumer un client pour l\'équipe', unite: 'par résumé', parAppel: true, operations: ['resume_client'], ou: 'Suivi > Clients : à l\'ouverture d\'un client qui a bougé depuis, ou « Refaire » (2 centimes au plus)' },
  { cle: 'visibilite_ia', libelle: 'Mesurer la visibilité de Klocka dans les réponses d\'une IA', unite: 'par question', parAppel: true, operations: ['visibilité IA'], ou: 'Suivi > AEO : « Mesurer », au clic seulement' },
  { cle: 'lecture_piece', libelle: 'Lire une pièce du dossier', unite: 'par document', parAppel: true, operations: ['matrice', 'lecture des pièces'], ou: "Étape Analyse, à l'arrivée d'une pièce ou sur « Relancer l'analyse »" },
  { cle: 'extraction', libelle: 'Extraire un document déposé', unite: 'par document', parAppel: true, operations: ['extraction'], ou: 'Au dépôt dans l’espace du dossier' },
  { cle: 'relances_mail', libelle: 'Préparer des relances par mail', unite: 'par lot', parAppel: false, operations: ['relances par mail'], ou: 'Relances, onglet Par mail : « Préparer les mails »' },
  { cle: 'courrier_off_market', libelle: 'Rédiger un courrier off-market', unite: 'par courrier', parAppel: true, operations: ['courrier off-market'], ou: 'Off-market : « Préparer le courrier » depuis une fiche, une liste ou la table des propriétaires' },
  { cle: 'zones_commerciales', libelle: 'Trouver les zones commerçantes d\'une ville', unite: 'par ville', parAppel: false, operations: ['zones commerciales'], ou: 'Off-market, mode Simple : une fois par ville, à la première ouverture' },
  { cle: 'jugement_zone', libelle: 'Lire le pourquoi d\'un jugement Zone', unite: 'par jugement', parAppel: true, operations: ['jugement zone'], ou: 'Off-market, mode Simple : « Intéressant » ou « Pas intéressant » sur un point, avec son explication (équipe)' },
  { cle: 'revue_rue', libelle: 'Noter une rue sur Street View', unite: 'par point', parAppel: true, operations: ['revue de rue'], ou: 'Off-market, mode Simple : « Noter la rue » dans la fiche d\'un point (équipe)' },
  { cle: 'agent_testeur', libelle: 'Auditer une page avec l\'agent testeur', unite: 'par audit', parAppel: false, operations: ['agent testeur'], ou: 'Le bouton Testeur en haut à droite (équipe) ; le rapport dans Suivi > Agent testeur' },
  { cle: 'recap_matin', libelle: 'Faire le récap du matin', unite: 'par récap', parAppel: false, operations: ['récap du matin'], ou: 'Chaque matin à 5 h 30, depuis le Mac de Jules (npm run recap)' },
  { cle: 'semaine_equipe', libelle: 'Écrire un résumé de retour ou de passation', unite: 'par résumé', parAppel: true, operations: ['semaine equipe'], ou: 'Page Semaine : le premier jour après une absence (retour), et le premier jour d\'une absence (pour ceux qui restent) ; une fois par période' },
  { cle: 'questions_appels', libelle: 'AK pose ses questions sur un appel', unite: 'par appel', parAppel: true, operations: ['questions appels'], ou: 'Le Dashboard de l\'analyste : un appel corrigé, non validé, validé sans appel ou validé trop lentement (une fois par appel)' },
  { cle: 'synthese_questions_appels', libelle: 'Synthèse des retours des analystes', unite: 'par synthèse', parAppel: false, operations: ['synthese questions appels'], ou: 'Suivi > Appels > Retours : « Faire la synthèse » (Jules)' },
  { cle: 'fiche_contact', libelle: 'Lire la relation avec un agent ou une agence', unite: 'par lecture', parAppel: true, operations: ['fiche contact'], ou: 'Prospection : la fiche d\'un agent ou d\'une agence, à l\'ouverture quand un échange nouveau est arrivé (au plus une fois par heure)' },
  { cle: 'haka_ambiant', libelle: 'Assistant Klocka : lire un mail reçu', unite: 'par mail', parAppel: true, operations: ['haka lit un mail'], ou: 'La veille des boîtes, l\'Assistant Klocka ambiant (HAKA_AMBIANT) : chaque mail retenu hors fiche, une lecture courte, puis une question oui / non', fond: true },
  { cle: 'haka_fiche', libelle: 'Assistant Klocka : traiter une fiche reçue', unite: 'par fiche', parAppel: false, operations: ['haka'], ou: 'La veille des boîtes, compétence « fiche reçue » : dossier, pré-analyse, doublons, mail prêt dans À valider', fond: true },
  { cle: 'preanalyse', libelle: 'Analyser une fiche commerciale', unite: 'par fiche', parAppel: false, operations: ['pré-analyse'], ou: 'Étape Pré-analyse, ou fiche collée dans un chat' },
  // La Mémoire Klocka (30 oct. 2026) : le lecteur des boîtes lit chaque fiche une fois, les faits seulement.
  { cle: 'memoire_fiche', libelle: 'Lire une fiche pour la Mémoire', unite: 'par fiche', parAppel: true, operations: ['mémoire : fiche'], ou: 'Page Mémoire : une boîte autorisée se lit en entier, et la veille pour une fiche restée sans dossier', fond: true },
  { cle: 'grille', libelle: 'Mettre en forme une grille', unite: 'par grille', parAppel: false, prefixe: 'grille ', ou: 'Onglets Bail, Quittances, Copropriété, Diagnostics' },
  { cle: 'lecture_piece', libelle: 'Lire une pièce rangée', unite: 'par pièce', parAppel: false, operations: ["lecture d'une pièce"], ou: 'Analyse, onglet Pièces : une pièce déposée ou rangée dans un emplacement, ou relue (pièce ou case)' },
  { cle: 'rentrer_projet', libelle: 'Rentrer un projet', unite: 'par projet', parAppel: false, operations: ['rentrer le projet'], ou: '« Créer le projet » depuis la Pré-analyse ou l\'Analyse : l\'agent relit la fiche du bien et remplit les cases vides' },
  { cle: 'nommer_piece', libelle: 'Proposer le nom d\'une pièce', unite: 'par pièce', parAppel: false, operations: ['nommer une pièce'], ou: 'Data Room, « Ranger dans le Drive » : les deux premières pages de chaque pièce, à ce clic seulement' },
  { cle: 'resume_piece', libelle: "Résumer une pièce sans grille, avec son tableau", unite: 'par pièce', parAppel: false, operations: ["résumé d'une pièce"], ou: "Analyse, onglet Autres, et « Analyser » dans la Data Room : une pièce qu'aucune grille ne lit (type ajouté, Sans type, plans)" },
  { cle: 'tableau_type_libre', libelle: "Bâtir le tableau commun d'un type de pièce sans grille", unite: 'par type', parAppel: false, operations: ["tableau d'un type de pièce"], ou: "Analyse, onglet d'un type sans grille (permis, plans…) : dès que ses pièces sont lues, une fois pour toutes leurs lignes" },
  { cle: 'classer_import_drive', libelle: "Proposer la case et le nom d'un fichier du Drive", unite: 'par fichier', parAppel: false, operations: ['classer une pièce du Drive'], ou: "Data Room, « Importer depuis Google Drive », et une data room transférée à sourcing@ « dans le Drive » : les deux premières pages de chaque fichier (une photo sans lecture)" },
  { cle: 'question_piece', libelle: 'Poser une question sur une pièce', unite: 'par question', parAppel: false, operations: ['question sur une pièce'], ou: "Analyse : la question libre sous la pièce ouverte à droite d'une grille" },
  { cle: 'question', libelle: 'Poser une question sur les pièces', unite: 'par question', parAppel: false, operations: ['chat du dossier'], ou: 'Chat du dossier, étape Analyse' },
  { cle: 'assistant', libelle: "Demander quelque chose à l'assistant", unite: 'par demande', parAppel: false, operations: ['assistant'], ou: 'Bulle flottante et page Note' },
  { cle: 'ak', libelle: 'Demander quelque chose à AK', unite: 'par demande', parAppel: false, operations: ['ak'], ou: 'Google Chat, en mentionnant AK' },
  { cle: 'ak_epreuve', libelle: 'Éprouver AK', unite: 'par essai', parAppel: false, operations: ['ak-epreuve', 'ak-essai'], ou: 'npm run ak:epreuves' },
  { cle: 'appel_prospection', libelle: 'Analyser un appel de prospection', unite: 'par appel', parAppel: false, operations: ['appel de prospection', 'POST /api/prospection/agents/:id/appel'], ou: 'Prospection, après un appel à un agent' },
  { cle: 'retour_appel', libelle: "Le retour d'AK sur un appel", unite: 'par demande', parAppel: false, operations: ['retour appel'], ou: "Prospection et Rappel, dans le chat d'après l'appel, sur demande" },
  { cle: 'resume_agence', libelle: "Résumer une agence avant l'appel", unite: 'par agence', parAppel: false, operations: ['résumé agence'], ou: "Prospection, carte d'appel (gardé tant que l'agence ne change pas)" },
  { cle: 'reprise_relance', libelle: 'Préparer une relance', unite: 'par relance', parAppel: false, operations: ['reprise de relance'], ou: "Mode appel, une relance du jour : le dernier échange résumé et la façon de reprendre (gardé tant que rien ne change)" },
  { cle: 'resume_fiche_points', libelle: 'Résumer une fiche en points', unite: 'par fiche', parAppel: false, operations: ['résumé de fiche en points'], ou: 'Planche de la fiche : le résumé IA en trois ou quatre points (gardé tant que la fiche ne change pas)' },
  { cle: 'site_agence', libelle: "Lire le site d'une agence (et le trouver s'il manque)", unite: 'par agence', parAppel: false, operations: ["lecture du site d'une agence", "site d'une agence (recherche web)"], ou: "Prospection, carte d'appel (une fois par agence, relu tous les 60 jours ; la recherche du site, une seule fois)" },
  { cle: 'assistant_appel',libelle: "Parler à l'assistant après un appel", unite: 'par demande', parAppel: false, operations: ['assistant appel'], ou: 'Prospection et Rappel, à gauche des actions proposées' },
  { cle: 'mandataire', libelle: "Demander quelque chose à l'assistant (mandataire)", unite: 'par demande', parAppel: false, operations: ['mandataire'], ou: 'Dashboard de l’espace mandataire' },
  { cle: 'mail', libelle: 'Rédiger un mail', unite: 'par mail', parAppel: false, operations: ['mail du dossier', 'mails', 'rédaction'], ou: 'Étape Mail, décision Oui/Non, relance' },
  // Le chat de l'Assistant Klocka passe par /api/assistant/boite (3 déc. 2026 : l'ancien libellé, « Trier ce qu'on colle
  // dans la boîte », faisait croire à un tri ; c'est chaque message du chat, offres et présentations bancaires comprises).
  { cle: 'boite', libelle: 'Demander quelque chose à l\'Assistant Klocka', unite: 'par message', parAppel: false, operations: ['boîte', 'boîte : tri'], ou: 'Chat du tableau de bord, éditeurs de l\'offre et de la présentation bancaire' },
  { cle: 'assistant_extension', libelle: "Demander quelque chose à l'assistant de l'extension", unite: 'par demande', parAppel: false, operations: ["assistant de l'extension"], ou: 'Extension Klocka, la saisie du chat : le moteur du chat de la plateforme, la conversation ou le mail ouvert en contexte' },
  { cle: 'prospection_extension', libelle: "Regarder un site en mode Prospection", unite: 'par page', parAppel: false, operations: ["prospection par l'extension"], ou: "Extension Klocka, mode Prospection : une page qui parle d'immobilier commercial, lue une fois par le petit modèle ; les autres pages ne coûtent rien" },
  { cle: 'page_mandataires', libelle: 'Analyser une page de mandataires', unite: 'par page', parAppel: false, operations: ['page de mandataires'], ou: "Extension Klocka, mode Mandataires : « Analyser la page » sur une recherche d'annonces (Leboncoin, IAD, SAFTI, Capifrance) ; le petit modèle relève chaque annonce et son mandataire, au clic seulement ; le classement se fait sans IA" },
  { cle: 'page_annonces', libelle: "Analyser une page d'annonces (nouveaux agents)", unite: 'par page', parAppel: false, operations: ["page d'annonces"], ou: "Extension Klocka, mode Annonces : « Analyser » sur une page de résultats ; le petit modèle relève chaque annonce et qui la publie, au clic seulement ; la comparaison avec la base et le mail se font sans IA" },
  { cle: 'page_extension', libelle: "Lire une annonce ou le site d'une agence", unite: 'par page', parAppel: false, operations: ["page lue par l'extension"], ou: "Extension Klocka, les raccourcis de l'accueil sur un site : le petit modèle relève le bien ou l'agent, le reste se fait sans IA" },
  { cle: 'reponse_extension', libelle: 'Écrire une réponse depuis l’extension', unite: 'par réponse', parAppel: false, operations: ["répondre depuis l'extension"], ou: 'Extension Klocka, dans Gmail ou WhatsApp Web : « Écrire la réponse » pose un brouillon dans la case de réponse' },
  { cle: 'reecrire_relance', libelle: 'Réécrire un mail de relance', unite: 'par réécriture', parAppel: false, operations: ['réécrire un mail de relance'], ou: "Relances > Fiches promises : on dit ce qu'on veut changer sous le mail, Haiku le réécrit sur place, au clic seulement (accord de Jules du 19 déc. 2026)" },
  { cle: 'fiche_dossier', libelle: 'Ranger une note sur les fiches', unite: 'par note', parAppel: false, operations: ['ranger une note'], ou: "Page de l'assistant : une note liée à un bien, un agent ou un client, lue avant le OK" },
  { cle: 'recap_semaine', libelle: 'Mettre en forme un récap de semaine', unite: 'par mise en forme', parAppel: true, operations: ['mettre en forme un récap de semaine'], ou: "Page de l'assistant, mode Récap : le vocal de la semaine mis en forme, et chaque correction demandée" },
  { cle: 'fiche_dossier_enregistrement', libelle: 'Lire un enregistrement (rendez-vous, appel)', unite: 'par lecture', parAppel: false, operations: ['ranger un enregistrement'], ou: "Page de l'assistant, mode Enregistrement : relu à chaque fin de sujet pendant la conversation, puis à la fin" },
  { cle: 'fiche_dossier_sujet', libelle: "Repérer la fin d'un sujet pendant un enregistrement", unite: 'par lecture', parAppel: false, operations: ['suivre un enregistrement'], ou: "Page de l'assistant, mode Enregistrement : à chaque pause ou question, un modèle rapide dit si un point vient de se clore" },
  { cle: 'note_appel', libelle: 'Transformer une note d’appel en fiche', unite: 'par note', parAppel: false, operations: ["note d'appel"], ou: 'Chat du tableau de bord, dictée' },
  { cle: 'visio_suivi', libelle: 'Suivre le questionnaire pendant une visio', unite: 'par relecture', parAppel: true, operations: ['suivre une visio'], ou: "Extension Klocka, mode visio (Meet, Teams) : un modèle rapide relit ce qui s'est dit, toutes les quatre secondes au plus, et coche les questions" },
  { cle: 'visio_fiche', libelle: "Préparer la fiche de sortie d'une visio", unite: 'par visio', parAppel: false, operations: ['fiche de sortie visio'], ou: 'Extension Klocka, mode visio : « Terminer et valider » relit toute la visio, prépare la fiche, le mail de suite et la relance' },
  { cle: 'voix_champ', libelle: 'Comprendre une phrase dite à la voix', unite: 'par phrase', parAppel: true, operations: ['voix comprendre', 'voix champ'], ou: "Commande à la voix (Option) : une phrase que le code n'explique pas seul (valeur en lettres, deux ordres, correction), Haiku rend les actions, le code les vérifie ; jusqu'à 4 tours si une page s'ouvre" },
  { cle: 'piece_jointe_scan', libelle: 'Lire une pièce jointe scannée (extension)', unite: 'par pièce', parAppel: true, operations: ['lire une pièce jointe scannée'], ou: "Extension Klocka, Gmail : un PDF scanné ou une photo jointe au mail ouvert, transcrite une fois pour l'assistant (le texte d'un PDF ordinaire se lit sans modèle)" },
  { cle: 'visio_essai', libelle: "Le client simulé d'un essai de visio", unite: 'par réplique', parAppel: true, operations: ['client simulé (essai visio)'], ou: "Page Essai de visio : le prospect ou le client joué par le modèle répond à ce qui vient d'être dit" },
  { cle: 'visio_chat', libelle: "Le chat d'après une visio", unite: 'par message', parAppel: true, operations: ['chat après une visio'], ou: "Extension Klocka, mode visio : ce que Paul écrit ou dicte après la visio change les actions et la fiche avant le OK" },
  { cle: 'client', libelle: 'Créer un client depuis un appel', unite: 'par compte rendu', parAppel: false, operations: ['découverte client'], ou: 'Chat du tableau de bord' },
  { cle: 'veille', libelle: 'Juger un mail entrant', unite: 'par mail douteux', parAppel: true, operations: ['veille des boîtes', 'veille de la boîte', 'releve'], ou: 'Veille automatique des boîtes', fond: true },
  { cle: 'engagement', libelle: 'Relever une promesse dans un mail', unite: 'par mail', parAppel: false, operations: ['engagements'], ou: 'Veille automatique', fond: true },
  { cle: 'annonce', libelle: 'Retrouver l’annonce en ligne', unite: 'par bien', parAppel: false, operations: ['annonce'], ou: 'À l’analyse, en arrière-plan', fond: true },
  { cle: 'marche', libelle: 'Faire le point de marché', unite: 'par ville', parAppel: false, operations: ['contexte marché', 'marché'], ou: 'À l’analyse, en arrière-plan', fond: true },
  { cle: 'question_marche', libelle: 'Poser une question sur le marché', unite: 'par question', parAppel: false, operations: ['question de marché'], ou: 'Chat de l’onglet Marché' },
  { cle: 'alx', libelle: 'Prospecter avec ALX', unite: 'par commande', parAppel: false, operations: ['commande ALX', 'ALX'], ou: 'Chat d’une ville, onglets Rues et Commerces' },
  { cle: 'devanture', libelle: 'Lire une devanture', unite: 'par commerce', parAppel: false, operations: ['devanture'], ou: 'Fiche d’un commerce, photo Street View' },
  { cle: 'message_alx', libelle: 'Écrire au propriétaire', unite: 'par message', parAppel: false, operations: ['message ALX'], ou: 'Fiche d’un commerce, onglet Messages' },
  { cle: 'rappel', libelle: 'Préparer un rappel', unite: 'par rappel', parAppel: false, operations: ['rappel'], ou: 'Relances automatiques', fond: true },
  { cle: 'fonction', libelle: 'Exécuter une fonction', unite: 'par appel', parAppel: false, prefixe: 'fonction ', ou: 'Écrans qui appellent une fonction serveur' },
  { cle: 'presentation', libelle: 'Générer une présentation', unite: 'par dossier', parAppel: false, operations: ['présentation', 'vidéo'], ou: 'Étape Présentation' },
  { cle: 'avis', libelle: 'Écrire un prompt de correction', unite: 'par pouce', parAppel: false, operations: ['avis sur une réponse'], ou: 'Sous une réponse de l’IA' },
  { cle: 'direct', libelle: 'Appel direct au modèle', unite: 'par appel', parAppel: false, operations: ['modèle (direct)'], ou: 'Écrans qui appellent le modèle sans passer par un geste nommé' },
  // Les opérations restées « non rangées » jusqu'au 3 déc. 2026, nommées pour le détail d'un jour de la page Coûts IA.
  { cle: 'noms_equipe', libelle: "Retrouver les noms complets de l'équipe d'une agence", unite: 'par agence', parAppel: false, operations: ["noms de l'équipe (recherche web)", 'GET /api/prospection/mode-appel/agences/:id/equipe (suite)'], ou: "Prospection, carte d'appel : Apollo masque les noms de famille, une recherche web les retrouve (l'agence ouverte et les trois suivantes de la file)" },
  { cle: 'photos_equipe', libelle: "Chercher les photos de l'équipe sur le web", unite: 'par agence', parAppel: false, operations: ["photos de l'équipe (recherche web)", 'tête trouvée sur Google Images'], ou: "Prospection, carte d'appel : un visage pour chaque collaborateur, cherché sur le web puis vérifié" },
  { cle: 'page_personne', libelle: 'Chercher la page web de la personne appelée', unite: 'par personne', parAppel: false, operations: ['page de la personne (recherche web)', 'GET /api/prospection/agents/:id/page'], ou: "Prospection : dès qu'un nom est dit pendant l'appel, sa fiche de conseiller ou son profil, montré après l'appel" },
  { cle: 'pages_equipe', libelle: "Lire la page équipe d'une agence", unite: 'par agence', parAppel: true, operations: ['pages équipe'], ou: "Prospection, carte d'appel : les noms, postes et numéros lus sur le site de l'agence" },
  { cle: 'lecture_appel', libelle: 'Lire un appel et proposer la suite', unite: 'par appel', parAppel: false, operations: ['POST /api/prospection/mode-appel/pre-lecture', 'POST /api/prospection/mode-appel/issue', 'POST /api/prospection/mode-appel/etiqueter', 'POST /api/prospection/mode-appel/personne', 'POST /api/prospection/rappels/:id/analyser', 'appel de prospection'], ou: "Prospection : en raccrochant, l'IA lit la transcription, donne l'issue et prépare les actions (une lecture d'avance, une à la fin)" },
  { cle: 'presse', libelle: "Chercher la presse sur un dossier", unite: 'par dossier', parAppel: false, operations: ['presse du dossier'], ou: 'Projet, onglet Marché : les articles sur le locataire et le quartier, par recherche web' },
  { cle: 'liens_locataire', libelle: 'Trouver les liens du locataire', unite: 'par dossier', parAppel: false, operations: ['liens du locataire'], ou: 'Projet : le site, les avis et les pages publiques du locataire, par recherche web' },
  { cle: 'street_view', libelle: 'Lire le passage devant le bien sur Street View', unite: 'par bien', parAppel: true, operations: ['lire le passage sur Street View'], ou: 'Projet, Emplacement : les images Street View lues pour juger le passage' },
  { cle: 'fil_dossier', libelle: "Répondre dans le fil d'un dossier", unite: 'par message', parAppel: false, operations: ['fil dossier'], ou: 'Le fil mandataire ↔ analyste d\'un bien' },
  { cle: 'cerveau', libelle: 'Ranger un fait dans le Cerveau', unite: 'par fait', parAppel: false, operations: ['cerveau'], ou: 'Page Cerveau : un fait lu, rangé, puis validé par Jules' },
  { cle: 'contexte_vente', libelle: 'Écrire le contexte de la vente', unite: 'par projet', parAppel: false, operations: ['contexte de la vente'], ou: 'Projet : pourquoi le bien est en vente, en quelques lignes' },
  { cle: 'note_outil', libelle: "Noter un résultat d'outil", unite: 'par note', parAppel: false, operations: ["note de l'IA d'un outil"], ou: 'Outils (K-Data) : la note IA posée sur un résultat' },
  { cle: 'chat_extension', libelle: "Le chat de l'extension", unite: 'par message', parAppel: false, operations: ["chat de l'extension"], ou: "Extension Klocka : le petit chat d'une conversation ou d'un mail ouvert" },
  { cle: 'non_attribue', libelle: 'Non attribué', unite: 'par appel', parAppel: false, operations: ['hors contexte', 'inconnue'], ou: "Un appel au modèle qu'aucune mesure n'a nommé : avant le 3 déc. 2026, surtout la préparation des cartes d'appel (noms et photos de l'équipe par recherche web)", fond: true },
];

/**
 * Les leviers sur la dépense, et où chacun en est.
 *
 * Ils vivaient écrits en dur dans la page ; l'état de la plateforme
 * (server/etat-plateforme.js) en a besoin aussi, et deux listes qui divergent
 * valent moins qu'une. `effet` peut porter deux jalons résolus sur les
 * chiffres de la période : {{mediane:cle}} et {{part_cache}}.
 *
 * `etat` : 'pose' (c'est fait), 'regler' (un réglage attend), 'decider' (une
 * décision attend, elle coûte autre chose que de l'argent).
 */
export const LEVIERS = [
  {
    cle: 'postgres_worker',
    etat: 'decider',
    titre: 'Postgres et un worker séparé pour l\'Assistant Klocka',
    effet: 'la veille et les tâches de l\'Assistant Klocka hors du processus web',
    ou: 'Quand haka_taches dépasse ~200 tâches par jour, ou qu\'un redémarrage interrompt des pas externes chaque semaine',
    texte: 'Un seul processus Render porte le web, la veille et les tâches de l\'Assistant Klocka ; chaque push le redémarre une minute (le disque /var/data est attaché à ce seul service). Le jour où le volume l\'exige : Postgres et un worker à part, la file « À valider » reste la même.',
  },
  {
    cle: 'cache',
    etat: 'pose',
    titre: 'Le cache des pièces',
    effet: 'une relecture à un dixième du prix',
    ou: 'Posé le 9 septembre · une heure de rétention',
    texte: 'Une pièce déjà envoyée au modèle revient dix fois moins cher pendant une heure. Vous en êtes à {{part_cache}} de jetons servis par le cache sur cette période.',
    // Tant que le cache est jeune, les lectures d'avant pèsent dans la moyenne.
    sous_le_seuil: "Vous en êtes à {{part_cache}} de jetons servis par le cache sur cette période : les lectures d'avant la mise en place pèsent encore dans la moyenne, le chiffre montera de lui-même.",
  },
  {
    cle: 'pdf_texte',
    etat: 'pose',
    titre: 'Le texte du PDF plutôt que ses images',
    effet: '279 574 → 91 061 jetons',
    ou: "Repli automatique sur les images pour un scan · KLOCKA_PDF_NATIF=1 rétablit l'ancien",
    texte: 'Un PDF envoyé tel quel fait rendre chacune de ses pages en image. Sur un bail de 119 pages, sa seule couche texte pèse trois fois moins, pour des valeurs extraites identiques et des citations qui gardent leur page.',
  },
  {
    cle: 'pas_de_relecture',
    etat: 'pose',
    titre: 'Ne pas relire une pièce inchangée',
    effet: '{{mediane:lecture_piece}} économisés par relecture évitée',
    effet_defaut: 'une lecture entière économisée',
    ou: 'Empreinte : la pièce, les questions posées, la version du gabarit',
    texte: 'Revenir sur un dossier ne relance plus rien. Seuls les deux boutons « Relancer l\'analyse » forcent une relecture.',
  },
  {
    cle: 'devis',
    etat: 'pose',
    titre: 'Le prix annoncé avant de relire',
    effet: "le devis s'affiche, puis attend",
    ou: 'Bouton « Relancer l\'analyse », en tête de chaque grille',
    texte: "Les jetons sont comptés par l'API avant l'envoi, ce comptage ne coûte rien. Vous voyez le prix, vous confirmez ou vous annulez.",
  },
  {
    cle: 'mail_ecarte',
    etat: 'pose',
    titre: "Un mail écarté n'est plus rejugé",
    effet: '536 appels sur 516 passages, avant',
    ou: 'Décision gardée avec sa raison',
    texte: 'Le tri des boîtes ne mémorisait que les mails retenus. Un mail refusé repassait donc devant le modèle toutes les cinq minutes, indéfiniment.',
  },
  {
    cle: 'espacement_veille',
    etat: 'pose',
    titre: "La veille toutes les quinze minutes",
    effet: '{{mediane:veille}} par mail douteux',
    effet_defaut: 'quelques centimes par passage',
    ou: `Posé le 18 octobre · MAIL_VEILLE_MINUTES ${process.env.MAIL_VEILLE_MINUTES || 15}`,
    texte: "Le 18 octobre, Jules demande de limiter ce qu'on ne déclenche pas : la veille passe de cinq à quinze minutes par défaut (un mail reçu à 9 h 02 entre à 9 h 15). Le même jour, une fiche analysée sans clic (veille, l'Assistant Klocka) ne lance plus le point de marché par recherche web, et l'annonce en ligne ne se cherche plus que quand quelqu'un pousse le bien dans Twenty CRM.",
  },
  {
    cle: 'recherches_bornees',
    etat: 'pose',
    titre: 'Deux recherches web par appel, gardées un mois, sans plafond',
    effet: 'deux recherches au plus par appel, sur Haiku 5.5, la même question resservie trente jours',
    ou: `Posé le 3 décembre · server/llm.js · RECHERCHE_WEB_MAX ${process.env.RECHERCHE_WEB_MAX || 2} · RECHERCHE_WEB_GARDE_JOURS ${process.env.RECHERCHE_WEB_GARDE_JOURS ?? 30}`,
    texte: "Le 3 décembre, après les 410 € du 18 novembre (les listes Apollo, deux mille recherches web sans limite), Jules fixe le matin 15 € par jour pour toute l'application, puis retire le plafond l'après-midi : « je ne veux pas de plafond, on va limiter au fur et à mesure avec ce qu'on fait ». Restent les recherches web comptées (un centime chacune), deux par appel au plus, sur Haiku 5.5, et une même question resservie pendant un mois. La limite du workspace dans la Console Anthropic est le seul filet.",
  },
  {
    cle: 'differe',
    etat: 'decider',
    titre: 'Le traitement différé',
    effet: 'moitié prix sur tout',
    ou: 'Concerne la lecture des pièces et la veille, jamais le chat',
    texte: "L'API propose un mode différé à moitié prix, cache compris. La contrepartie est un délai qui peut aller jusqu'à vingt-quatre heures au lieu d'une minute. La lecture des pièces tourne déjà en tâche de fond et vous prévient quand elle est finie : c'est le profil qui s'y prête. Le choix vous revient, il change un délai.",
  },
  {
    cle: 'chat_court',
    etat: 'pose',
    titre: 'Des réponses courtes, une réflexion moyenne',
    effet: 'Moins de jetons de sortie par demande au chat (réflexion comprise)',
    ou: `Posé le 18 octobre · consigne d'AK (un ou deux paragraphes au plus) · AK_EFFORT ${process.env.AK_EFFORT || 'medium'}`,
    texte: "Le 18 octobre, Jules demande de baisser les crédits le plus possible : le chat répond en un ou deux paragraphes au plus (un petit tableau quand il dit les chiffres plus vite), sans longue liste ni calcul détaillé sauf demande, et sa réflexion passe de « high » à « medium » (elle se paie au prix de la sortie). Le coût par demande d'AK se lira ici avant et après.",
  },
  {
    cle: 'modele_moins_cher',
    etat: 'pose',
    titre: 'Sonnet pour lire et parler, Haiku 5.5 pour le reste',
    effet: 'Sonnet 5.5 pour la lecture des pièces, l\'analyse et les chats ; Haiku 5.5 (MODELE_LEGER, server/modeles.js) pour les recherches web, le Cerveau, la Mémoire et les tâches mécaniques (3 décembre)',
    ou: `Posé le 24 septembre, revu les 12 et 13 octobre · ANTHROPIC_MODEL ${process.env.ANTHROPIC_MODEL || 'claude-sonnet-5'} · AK_MODELE ${process.env.AK_MODELE || 'le même'}`,
    texte: "Le 24 septembre, tout est passé sur Sonnet 5 : Opus 5 consommait trop. Le 12 octobre, Jules met le chat (AK et le chat des mandataires) sur Opus 5.5, à 4 $ et 20 $ le million de jetons, pour le rapprocher de Claude ; le reste passe sur Sonnet 5.5, au prix de Sonnet 5. Estimé sur septembre : environ 2 € de plus par mois pour le chat d'AK, un peu plus avec les mandataires. C'est ici que se lira l'écart réel. Le 13 octobre, Jules repasse le chat sur Sonnet, en Sonnet 5.5 (AK_MODELE=claude-sonnet-5-5, sur Render aussi). Le 3 décembre (Jules : « que l'application marche avec 10 $ par jour, en gardant toutes les fonctionnalités »), la facture faisait 46 $ par jour, dont 13 $ de recherches web et 22 $ d'entrée Sonnet : toutes les recherches passent sur Haiku 5.5 (2 par appel, réponses gardées 30 jours), le Cerveau, la lecture des boîtes par la Mémoire et les tâches mécaniques aussi, l'effort « low » devient la règle hors lecture de pièce, et le plafond de 15 € coupe sur la facture.",
  },
];

/** Les jalons d'un levier, remplis avec les chiffres de la période. */
export function resoudreLevier(levier, { actions = [], part_cache = 0 } = {}) {
  const medianeDe = (cle) => actions.find((a) => a.cle === cle)?.mediane ?? null;
  const jalons = (texte) =>
    String(texte || '')
      .replace(/\{\{part_cache\}\}/g, `${Math.round((part_cache || 0) * 100)} %`)
      .replace(/\{\{mediane:([a-z_]+)\}\}/g, (_, cle) => {
        const m = medianeDe(cle);
        return m == null ? '—' : `${(m * EUR_PAR_USD).toFixed(2).replace('.', ',')} €`;
      });
  const manquant = /\{\{mediane:([a-z_]+)\}\}/.test(levier.effet || '') && medianeDe((levier.effet.match(/\{\{mediane:([a-z_]+)\}\}/) || [])[1]) == null;
  const texte = levier.sous_le_seuil && (part_cache || 0) < 0.05 ? levier.sous_le_seuil : levier.texte;
  return {
    cle: levier.cle,
    etat: levier.etat,
    titre: levier.titre,
    effet: manquant && levier.effet_defaut ? levier.effet_defaut : jalons(levier.effet),
    ou: levier.ou,
    texte: jalons(texte),
  };
}

const actionDe = (operation) => {
  const brut = String(operation || 'inconnue');
  // Ce qu'une requête a lancé après sa réponse (« … (suite) ») se range avec elle, sauf règle propre.
  const op = ACTIONS.some((a) => (a.operations || []).includes(brut)) ? brut : brut.replace(/ \(suite\)$/, '');
  const cherche = (nom) => {
    for (const a of ACTIONS) {
      if (a.prefixe && nom.startsWith(a.prefixe)) return a;
      if ((a.operations || []).includes(nom)) return a;
    }
    return null;
  };
  const trouve = cherche(op);
  if (trouve) return trouve;
  // Les lignes écrites avant qu'une route ait un nom sont restées « POST
  // /api/... ». On leur applique les libellés d'aujourd'hui : le passé se
  // range tout seul au lieu de peupler « non classé » pour toujours.
  const brute = op.match(/^([A-Z]+)\s(\/\S+)$/);
  return brute ? cherche(libelleRoute(brute[1], brute[2])) : null;
};

/** La médiane : une moyenne se fait emporter par un dossier hors norme. */
function mediane(valeurs) {
  if (!valeurs.length) return 0;
  const v = [...valeurs].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Coût par geste sur une fenêtre, plus de quoi juger les leviers.
 * @param {number} jours
 */
/**
 * Les plus gros postes d'un jour (UTC, comme la facture Anthropic), pour le détail de « Jour par jour » de la page
 * Coûts IA (3 déc. 2026, Jules : « cliquer sur chaque ligne et voir les 5 plus gros postes, avec une ligne qui décrit
 * clairement ce que c'est »). En dollars, au tarif public ; seulement ce que CE serveur a mesuré.
 */
export function postesDuJour(jour, n = 5) {
  const j = String(jour || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(j)) return { jour: j, total: 0, postes: [] };
  const lignes = Records.champs('CoutIA', ['le', 'operation', 'cout', 'appels', 'par']).filter((l) => String(l.le || '').startsWith(j));
  const par = new Map();
  for (const l of lignes) {
    const a = actionDe(l.operation);
    const cle = a?.cle || `op:${l.operation}`;
    const e = par.get(cle) || { cle, libelle: a?.libelle || l.operation || 'Inconnu', description: a?.ou || "Pas encore décrit (à nommer dans server/llm-couts.js)", unite: a?.unite || 'par appel', fond: !!a?.fond, cout: 0, fois: 0, personnes: new Map() };
    e.cout += Number(l.cout) || 0;
    e.fois += a?.parAppel ? Math.max(1, Number(l.appels) || 1) : 1;
    const qui = l.par || 'tâche de fond';
    e.personnes.set(qui, (e.personnes.get(qui) || 0) + (Number(l.cout) || 0));
    par.set(cle, e);
  }
  const tous = [...par.values()].sort((a, b) => b.cout - a.cout);
  const total = tous.reduce((s, e) => s + e.cout, 0);
  const postes = tous.slice(0, n).map((e) => ({
    cle: e.cle, libelle: e.libelle, description: e.description, unite: e.unite, fond: e.fond, cout: e.cout, fois: e.fois,
    part: total ? e.cout / total : 0,
    surtout: [...e.personnes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null,
  }));
  return { jour: j, total, postes, reste: tous.slice(n).reduce((s, e) => s + e.cout, 0) };
}

export function coutsParAction(jours = 30) {
  const depuis = new Date(Date.now() - jours * 86400000).toISOString();
  const lignes = Records.list('CoutIA').filter((l) => (l.le || '') >= depuis);

  const par = new Map();
  const inconnues = new Map();
  for (const l of lignes) {
    const a = actionDe(l.operation);
    if (!a) {
      inconnues.set(l.operation || 'inconnue', (inconnues.get(l.operation || 'inconnue') || 0) + (l.cout || 0));
      continue;
    }
    const e = par.get(a.cle) || { ...a, operations: undefined, prefixe: undefined, unites: 0, gestes: 0, cout: 0, entree: 0, sortie: 0, cache_lecture: 0, cache_ecriture: 0, duree_ms: 0, echantillon: [] };
    const unites = a.parAppel ? Math.max(1, l.appels || 1) : 1;
    e.unites += unites;
    e.gestes += 1;
    e.cout += l.cout || 0;
    e.entree += l.entree || 0;
    e.sortie += l.sortie || 0;
    e.cache_lecture += l.cache_lecture || 0;
    e.cache_ecriture += l.cache_ecriture || 0;
    e.duree_ms += l.duree_ms || 0;
    e.echantillon.push((l.cout || 0) / unites);
    par.set(a.cle, e);
  }

  const actions = [...par.values()]
    .map((e) => ({
      cle: e.cle,
      libelle: e.libelle,
      unite: e.unite,
      ou: e.ou,
      fond: !!e.fond,
      unites: e.unites,
      gestes: e.gestes,
      cout: e.cout,
      moyenne: e.unites ? e.cout / e.unites : 0,
      mediane: mediane(e.echantillon),
      maxi: e.echantillon.length ? Math.max(...e.echantillon) : 0,
      jetons: e.entree + e.sortie + e.cache_lecture + e.cache_ecriture,
      part_cache: e.entree + e.cache_lecture > 0 ? e.cache_lecture / (e.entree + e.cache_lecture) : 0,
      duree_moyenne_ms: e.gestes ? e.duree_ms / e.gestes : 0,
    }))
    .sort((a, b) => b.cout - a.cout);

  const total = actions.reduce((n, a) => n + a.cout, 0);
  const fond = actions.filter((a) => a.fond).reduce((n, a) => n + a.cout, 0);
  const entree = lignes.reduce((n, l) => n + (l.entree || 0), 0);
  const cacheLu = lignes.reduce((n, l) => n + (l.cache_lecture || 0), 0);

  return {
    jours,
    total,
    depuis,
    fond,
    part_fond: total ? fond / total : 0,
    part_cache: entree + cacheLu > 0 ? cacheLu / (entree + cacheLu) : 0,
    actions,
    // Une opération qu'aucun geste ne réclame : à ranger, plutôt qu'à cacher.
    non_classees: [...inconnues.entries()].map(([operation, cout]) => ({ operation, cout })).sort((a, b) => b.cout - a.cout),
    leviers: LEVIERS.map((l) => resoudreLevier(l, {
      actions,
      part_cache: entree + cacheLu > 0 ? cacheLu / (entree + cacheLu) : 0,
    })),
  };
}
