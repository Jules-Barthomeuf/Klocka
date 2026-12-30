// Le plateau (13 déc. 2026, Jules : « qui travaille sur quoi, en une phrase, avec un petit point qui clignote lentement :
// Maxime est en train d'analyser la data room de Lorient ; au centre Klocka, des lignes vers chacun ; seulement ceux qui
// sont actifs ; pareil pour les clients connectés cette semaine, avec un petit résumé ; une grosse map qu'on peut zoomer »).
//
// La matière, sans IA :
//   - le pouls du navigateur (src/lib/activite.js) : toutes les 45 s tant que l'onglet est visible, la page, son adresse et,
//     quand un écran la dit, l'activité en clair (« est en train de passer un appel avec … à Nancy »). Gardé en mémoire
//     seulement : un redémarrage l'efface, le pouls suivant le refait ;
//   - à défaut de pouls, la dernière page ouverte (VisitePage) de moins de dix minutes ;
//   - pour les clients : leurs pages des sept derniers jours, découpées en connexions (usage-sessions.js), et leurs
//     questions au simulateur et aux présentations.

import db, { Records } from './db.js';
import { decouperSessions } from './usage-sessions.js';
import { pageLisible, duree } from './fiche-dossier/activite-client.js';
import { chaleurDe, aTraiter, jourCle } from './ruche-calcul.js';

const bas = (e) => String(e || '').trim().toLowerCase();
const POULS_MS = 150000; // trois pouls manqués : parti
const PAGE_MS = 10 * 60000; // sans pouls, une page de moins de dix minutes
const SEMAINE_MS = 7 * 86400000;
const estTest = (email) => /@(test\.local|exemple\.(fr|test|com))$/.test(bas(email)) || /stress|essai/.test(bas(email).split('@')[0]);
const parametre = (url, nom) => { try { return new URL(url, 'https://x').searchParams.get(nom); } catch { return null; } };

const POULS = new Map(); // email → { page, url, activite, vu_ms, phrase, depuis_ms }

/** Le pouls d'une personne de l'équipe : où elle est, et ce qu'un écran dit qu'elle fait. */
export function noterPouls(user, { page = null, url = null, activite = null } = {}, t = Date.now()) {
  const email = bas(user?.email);
  if (!email || user?.role !== 'admin') return false;
  const avant = POULS.get(email);
  const x = { page: String(page || '').slice(0, 80) || null, url: String(url || '').slice(0, 400) || null, activite: String(activite || '').trim().slice(0, 160) || null, vu_ms: t };
  const cle = x.activite || `${x.page}|${x.url}`;
  POULS.set(email, { ...x, cle, depuis_ms: avant && avant.cle === cle ? avant.depuis_ms : t });
  return true;
}
export const _viderPouls = () => POULS.clear();

// Ce que dit une page, quand aucun écran n'a dit mieux. `noms` : { dossier(id), projet(id), client(id) } → nom ou null.
const PAGES = {
  Analyse: (u, n) => {
    if (parametre(u, 'nouveau') === '1') return 'est en train de rentrer un dossier';
    const id = parametre(u, 'deal_id');
    const nom = id ? n.dossier(id) : null;
    return id ? `est en train d'analyser le dossier ${nom ? `« ${nom} »` : 'd\'un bien'}` : 'est en train de parcourir les dossiers';
  },
  AdminProjets: (u, n) => { const id = parametre(u, 'id'); const nom = id ? n.projet(id) : null; return id ? `est en train de préparer le projet ${nom ? `« ${nom} »` : 'd\'un client'}` : 'est en train de parcourir les projets'; },
  ProjetDetail: (u, n) => { const id = parametre(u, 'id'); const nom = id ? n.projet(id) : null; return `est en train de préparer le projet ${nom ? `« ${nom} »` : 'd\'un client'}`; },
  AdminClients: (u, n) => { const id = parametre(u, 'client'); const nom = id ? n.client(id) : null; return nom ? `est en train de gérer la relation client avec ${nom}` : 'est en train de suivre ses clients'; },
  CrmTwenty: (u) => {
    const t = parametre(u, 't') || '';
    if (/client/i.test(t)) return 'est en train de gérer la relation client dans le CRM';
    if (/agent|prospect/i.test(t)) return 'est en train de mettre ses agents à jour dans le CRM';
    return 'est en train de travailler dans le CRM';
  },
  Prospection: () => 'est en train de prospecter des agents',
  Relances: () => 'est en train de faire ses relances',
  Dashboard: () => "est en train de travailler avec l'assistant",
  SimulateurRentabilite: () => 'est en train de faire tourner le simulateur',
  SuiviTransactions: () => 'est en train de suivre les transactions',
  Statistiques: () => 'est en train de regarder les statistiques',
  DashboardEquipe: () => 'est en train de regarder le Dashboard',
  Objectifs: () => 'est en train de regarder ses objectifs',
  Emailing: () => 'est en train de préparer un emailing',
  Offres: () => 'est en train de préparer une offre',
  AdminPresentations: () => 'est en train de préparer une présentation',
  VisioEssai: () => 'est en train de préparer une visio',
  Formation: () => 'est en train de suivre une formation',
  Outils: () => 'est en train d\'utiliser les outils',
  KData: () => 'est en train de chercher des données de marché',
  Feedback: () => 'est en train de lire les retours',
};

/** Pure : la phrase d'une personne. Une activité dite par l'écran passe devant ce que dit la page. */
export function phraseDe({ page, url, activite } = {}, noms = { dossier: () => null, projet: () => null, client: () => null }) {
  if (activite) return activite;
  const f = PAGES[page];
  return f ? f(url, noms) : 'est en train de travailler sur Klocka';
}

// Ce qui ne dit rien de son travail, écarté du récit de la dernière connexion.
const SANS_INTERET = /^(travailler( sur Klocka)?|regarder le Dashboard|lire les retours)$/i;
const RECIT_MAX = 3; // les trois choses où la personne a passé le plus de temps
const LIENS_MAX = 3; // Jules, 13 déc. : « trois au maximum, par personne » (pas toute sa boîte)
const LIENS_MS = 86400000; // « aujourd'hui » : les dernières vingt-quatre heures
const EQUIPE_MS = 30 * 86400000; // au-delà d'un mois sans venir, la personne n'est plus sur le plateau

/** Pure : « est en train d'analyser le dossier X » → « analyser le dossier X ». */
export const enInfinitif = (phrase) => String(phrase || '').replace(/^est en train (de |d')/, '').trim() || null;

const PARTICIPES = { parcourir: 'parcouru', suivre: 'suivi', mettre: 'mis', faire: 'fait', lire: 'lu' };
/** Pure : « analyser le dossier X » → « analysé le dossier X » (le participe du premier verbe). */
export const auParticipe = (inf) => String(inf || '').replace(/^(\S+)/, (v) => PARTICIPES[v] || v.replace(/er$/, 'é'));

/** Pure : le récit d'une connexion, « a analysé le dossier X, prospecté des agents et suivi les transactions ». */
export function recitDe(choses) {
  const l = choses.map(auParticipe).filter(Boolean);
  if (!l.length) return 'a ouvert Klocka';
  return `a ${l.length === 1 ? l[0] : `${l.slice(0, -1).join(', ')} et ${l.at(-1)}`}`;
}

// Ce sur quoi l'équipe travaille, pour la relier aux projets que regardent les clients : un projet (même clé que
// pageLisible) ou un dossier analysé.
function sujetDe({ page, url }, noms) {
  if (page === 'ProjetDetail' || page === 'AdminProjets') {
    const id = parametre(url, 'id');
    return id ? { genre: 'dossier', cle: id, nom: noms.projet(id) || 'un projet', lien: `/Projets?id=${id}` } : null;
  }
  if (page === 'Analyse') {
    const id = parametre(url, 'deal_id');
    return id ? { genre: 'analyse', cle: `deal:${id}`, nom: noms.dossier(id) || 'un dossier', lien: `/Dossiers?deal_id=${id}` } : null;
  }
  return null;
}

const nomDeLExpediteur = (de) => String(de || '').replace(/<[^>]*>/, '').replace(/"/g, '').trim() || String(de || '').replace(/[<>]/g, '').trim() || "Quelqu'un";

/**
 * Pure : le plateau de l'équipe. `personnes` : [{ email, prenom, photo }] ; `pages` : leurs VisitePage (un mois) ; `appels` :
 * leurs appels validés [{ par, le, agent }] ; `mails` : les mails retenus par la veille [{ compte, de, objet, date }] ;
 * `pouls` : Map email → pouls. Pour chacun : en ligne, ce qu'il fait ; sinon, ce qu'il a fait à sa dernière connexion
 * (13 déc. 2026, Jules : « pas ces deux jours ; s'il s'est connecté vendredi, Coralie a analysé un dossier ») ; et
 * jusqu'à trois activités liées à lui aujourd'hui (« Nicolas Lardeux a envoyé un mail à Coralie »).
 */
export function equipeDuPlateau({ personnes, pages = [], appels = [], mails = [], pouls = new Map(), noms, t = Date.now() }) {
  const siennes = new Map();
  for (const p of pages) {
    const e = bas(p.par);
    if (!siennes.has(e)) siennes.set(e, []);
    siennes.get(e).push(p);
  }
  const l = [];
  for (const p of personnes) {
    const ses = siennes.get(p.email) || [];
    const po = pouls.get(p.email);
    const pg = ses.reduce((a, v) => (!a || String(v.le) > String(a.le) ? v : a), null);
    let x = null;
    if (po && t - po.vu_ms < POULS_MS) x = { page: po.page, url: po.url, activite: po.activite, depuis_ms: po.depuis_ms, vu_ms: po.vu_ms };
    else if (pg && t - Date.parse(pg.le) < PAGE_MS && !(po && po.vu_ms > Date.parse(pg.le))) x = { page: pg.page, url: pg.url, activite: null, depuis_ms: Date.parse(pg.le), vu_ms: Date.parse(pg.le) };
    let derniere = null;
    if (!x) {
      const sessions = decouperSessions(ses);
      const s = sessions.at(-1);
      if (!s || t - Date.parse(s.fin) > EQUIPE_MS) continue;
      // Ce qu'il a fait : ses pages dites en clair, le temps passé sur chacune additionné, les trois plus longues.
      const parChose = new Map();
      for (const v of s.pages) {
        const inf = enInfinitif(phraseDe(v, noms));
        if (!inf || SANS_INTERET.test(inf)) continue;
        parChose.set(inf, (parChose.get(inf) || 0) + (v.duree_ms || 0));
      }
      const sesAppels = appels.filter((a) => bas(a.par) === p.email && a.le >= s.debut && Date.parse(a.le) <= Date.parse(s.fin) + 5 * 60000);
      const choses = [...parChose.entries()].sort((a, b) => b[1] - a[1]).map(([inf]) => inf);
      if (sesAppels.length) choses.unshift(sesAppels.length === 1 ? `appeler ${sesAppels[0].agent || 'un agent'}` : `appeler ${sesAppels.length} agents`);
      derniere = { le: s.debut, duree: duree(s.duree_ms), recit: recitDe(choses.slice(0, RECIT_MAX)) };
    }
    // Pour la Ruche (13 déc. 2026) : les jours où il est venu cette semaine, et les projets ou dossiers sur lesquels il a
    // passé du temps (une ligne vers chacun dans la vue « Sur quoi »).
    const semaine = ses.filter((v) => t - Date.parse(v.le) < SEMAINE_MS);
    const jours = [...new Set([...semaine.map((v) => jourCle(v.le)), ...(x ? [jourCle(t)] : [])])].sort();
    const parSujet = new Map();
    for (const s of decouperSessions(semaine)) for (const v of s.pages) {
      const sujet = sujetDe(v, noms);
      if (!sujet) continue;
      const y = parSujet.get(sujet.cle) || { ...sujet, temps_ms: 0 };
      y.temps_ms += v.duree_ms || 0;
      parSujet.set(sujet.cle, y);
    }
    const sur = [...parSujet.values()].filter((y) => y.temps_ms >= 30000).sort((a, b) => b.temps_ms - a.temps_ms).slice(0, 3);
    const liens = mails
      .filter((m) => bas(m.compte) === p.email && !m.interne && t - Date.parse(m.date) < LIENS_MS)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, LIENS_MAX)
      .map((m) => ({ le: m.date, qui: nomDeLExpediteur(m.de), texte: `a envoyé un mail à ${p.prenom}`, sujet: String(m.objet || '').trim().slice(0, 90) || null }));
    l.push({
      email: p.email, prenom: p.prenom, photo: p.photo || null, en_ligne: !!x,
      phrase: x ? phraseDe(x, noms) : derniere.recit, en_appel: !!x?.activite && /appel/.test(x.activite),
      depuis: x ? duree(Math.max(0, t - x.depuis_ms)) : null, derniere, liens,
      vu_le: x ? new Date(x.vu_ms).toISOString() : derniere.le, jours, sur,
    });
  }
  return l.sort((a, b) => (b.en_ligne - a.en_ligne) || (a.en_ligne ? a.prenom.localeCompare(b.prenom, 'fr') : String(b.derniere.le).localeCompare(String(a.derniere.le))));
}

const OUTILS_EN_PLUS = { Comparateur: 'le comparateur', MesProjets: 'ses projets', ProjetDetail: null };

/** Pure : les clients venus en sept jours, chacun en une phrase de résumé. */
export function clientsDeLaSemaine({ pages = [], questions = new Map(), noms = new Map(), projets = new Map(), presents = new Set(), t = Date.now() }) {
  const parClient = new Map();
  for (const p of pages) {
    const e = bas(p.par);
    if (!parClient.has(e)) parClient.set(e, []);
    parClient.get(e).push(p);
  }
  const l = [];
  for (const [email, siennes] of parClient) {
    const sessions = decouperSessions(siennes);
    if (!sessions.length) continue;
    const temps = sessions.reduce((a, s) => a + s.duree_ms, 0);
    const parQuoi = new Map();
    for (const s of sessions) for (const p of s.pages) {
      const q = pageLisible(p.page, p.url, projets) || (OUTILS_EN_PLUS[p.page] ? { genre: 'outil', cle: OUTILS_EN_PLUS[p.page], nom: OUTILS_EN_PLUS[p.page] } : null);
      if (!q) continue;
      const x = parQuoi.get(q.cle) || { ...q, temps: 0 };
      x.temps += p.duree_ms || 0;
      parQuoi.set(q.cle, x);
    }
    const tries = [...parQuoi.values()].filter((x) => x.temps >= 10000).sort((a, b) => b.temps - a.temps);
    const vus = tries.slice(0, 3)
      .map((x) => `${x.genre === 'dossier' ? `le projet « ${x.nom} »` : x.nom} (${duree(x.temps)})`);
    const nq = questions.get(email) || 0;
    const derniere = sessions.at(-1).fin;
    const enCeMoment = presents.has(email) || t - Date.parse(derniere) < 3 * 60000;
    const n = sessions.length;
    const resume = [`${n} connexion${n > 1 ? 's' : ''}, ${duree(temps)} en tout`, vus.length ? `surtout ${vus.join(', ')}` : null, nq ? `${nq} question${nq > 1 ? 's' : ''} posée${nq > 1 ? 's' : ''} à l'IA` : null].filter(Boolean).join(' · ');
    // Pour la Ruche (13 déc. 2026) : les mêmes chiffres en champs, sa chaleur, pourquoi il ressort et quoi faire.
    const x = {
      email, nom: noms.get(email) || email, en_ce_moment: enCeMoment, derniere, resume,
      connexions: n, temps_ms: temps, questions: nq, jours: [...new Set(sessions.map((s) => jourCle(s.debut)))].sort(),
      vus: tries.slice(0, 6).map((v) => ({ genre: v.genre, cle: v.cle, nom: v.nom, lien: v.lien || null, temps_ms: v.temps })),
    };
    x.chaleur = chaleurDe(x);
    l.push({ ...x, ...aTraiter(x) });
  }
  return l.sort((a, b) => (b.en_ce_moment - a.en_ce_moment) || String(b.derniere).localeCompare(String(a.derniere)));
}

/** Le plateau en direct, pour le Dashboard. */
// Le plateau gardé 15 secondes (13 déc. 2026, Jules : « améliore les performances ») : chaque Dashboard ouvert le relit
// toutes les 20 s, et il relit un mois de pages vues, les projets, les appels et les conversations des clients ; une
// seule lecture sert toute l'équipe. Un plateau demandé à une autre heure (tests) n'est jamais gardé.
const GARDE_PLATEAU_MS = 15_000;
let plateauGarde = null;
export async function plateauEnDirect({ maintenant = Date.now() } = {}) {
  if (Math.abs(maintenant - Date.now()) > 5000) return calculerPlateau({ maintenant });
  if (plateauGarde && Date.now() - plateauGarde.le < GARDE_PLATEAU_MS) return plateauGarde.p;
  // Servi tout de suite s'il a moins de cinq minutes, recalculé en fond (18 déc. 2026, Jules, par son clone : « la vue
  // d'ensemble charge lentement » : il se recalculait, 0,7 s, à presque chaque ouverture).
  const ancien = plateauGarde?.pret && Date.now() - plateauGarde.le < 5 * 60_000 ? plateauGarde.pret : null;
  const p = calculerPlateau({ maintenant });
  const garde = { le: Date.now(), p, pret: ancien };
  plateauGarde = garde;
  p.then((v) => { garde.pret = v; }, () => { if (plateauGarde === garde) plateauGarde = ancien ? { le: 0, p: Promise.resolve(ancien), pret: ancien } : null; });
  return ancien || p;
}

async function calculerPlateau({ maintenant = Date.now() } = {}) {
  let photoDe = () => null;
  try { photoDe = (await import('./prospection/agent-ia.js')).photoDe; } catch { /* l'initiale */ }
  const users = Records.list('User');
  // Le prénom de la liste de l'équipe d'abord (« Guillaud Coralie » dans son compte), sinon le premier mot du nom.
  const { equipe: listeEquipe } = await import('./fiche-dossier/modele.js');
  const prenoms = new Map(listeEquipe().map((p) => [p.email, p.prenom]));
  const prenomDe = (u) => prenoms.get(bas(u.email)) || String(u.full_name || '').trim().split(/\s+/)[0] || bas(u.email).split('@')[0].split(/[._-]/)[0].replace(/^./, (c) => c.toUpperCase());
  // L'équipe : tout compte admin, sauf les comptes d'essai. Jules : « Jules, Maxime, Nora, Paul, Coralie, Hugo, Ruti ».
  const personnes = users.filter((u) => u.role === 'admin' && u.email && !estTest(u.email)).map((u) => ({ email: bas(u.email), prenom: prenomDe(u), photo: photoDe(u) }));
  const depuis = new Date(maintenant - SEMAINE_MS).toISOString();
  const unMois = new Date(maintenant - EQUIPE_MS).toISOString();
  const pagesDuMois = db.prepare("SELECT data FROM records WHERE entity = 'VisitePage' AND created_date >= ?").all(unMois).map((r) => JSON.parse(r.data));
  const pagesRecentes = pagesDuMois.filter((p) => String(p.le) >= depuis);
  const equipeEmails = new Set(personnes.map((p) => p.email));
  const deals = new Map();
  const projetsTitres = new Map(Records.champs('Project', ['titre', 'adresse_complete']).map((p) => [p.id, p.titre || p.adresse_complete || null]));
  const noms = {
    dossier: (id) => { if (!deals.size) for (const d of Records.champs('Deal', ['deal_id', 'nom'])) deals.set(d.deal_id || d.id, d.nom || null); return deals.get(id) || null; },
    projet: (id) => projetsTitres.get(id) || null,
    client: (id) => { const d = Records.get('DemandeClient', id); return d?.client_nom || null; },
  };
  const appels = Records.list('AppelAgent').filter((a) => !a.essai && a.etat === 'valide' && String(a.le || '') >= unMois);
  // Les mails retenus par la veille seulement (rattachés à un dossier, un agent, un client), jamais toute la boîte.
  const hier = new Date(maintenant - LIENS_MS).toISOString();
  const mails = db.prepare("SELECT data FROM records WHERE entity = 'MailRecu' AND json_extract(data, '$.date') >= ?").all(hier).map((r) => JSON.parse(r.data));
  // Une carte par prénom (13 déc. 2026) : Jules a plusieurs comptes ; la liste est déjà triée (en ligne, puis le plus
  // récent), on garde la première.
  const vusPrenoms = new Set();
  const equipe = equipeDuPlateau({ personnes, pages: pagesDuMois.filter((p) => equipeEmails.has(bas(p.par))), appels, mails, pouls: POULS, noms, t: maintenant })
    .filter((p) => { const k = bas(p.prenom); if (vusPrenoms.has(k)) return false; vusPrenoms.add(k); return true; });

  const roles = new Map(users.map((u) => [bas(u.email), u]));
  const estClient = (email) => { const u = roles.get(email); return !!u && u.role !== 'admin' && u.role !== 'mandataire' && !/@klocka\.immo$/.test(email) && !estTest(email); };
  const pagesClients = pagesRecentes.filter((p) => estClient(bas(p.par)));
  const questions = new Map();
  const compter = (e, n) => { const k = bas(e); if (k && n) questions.set(k, (questions.get(k) || 0) + n); };
  // Seules les fiches écrites depuis une semaine peuvent porter un message de la semaine (29 déc. 2026) : lues par l'index,
  // sans décoder toutes les conversations à chaque calcul du plateau.
  const ecritesDepuis = (entite) => db.prepare('SELECT data, updated_date FROM records WHERE entity = ? AND updated_date >= ?').all(entite, depuis).map((r) => ({ ...JSON.parse(r.data), updated_date: r.updated_date }));
  for (const s of ecritesDepuis('SessionSimulateur')) compter(s.par, (s.messages || []).filter((m) => String(m.le || '') >= depuis).length);
  for (const c of ecritesDepuis('ConversationClient')) compter(c.par, (c.messages || []).filter((m) => m?.role === 'user' && String(m.le || m.date || c.maj_le || '') >= depuis).length);
  const presents = new Set();
  try { for (const v of (await import('./visites-clients.js')).visites({ limite: 200 })) if (v.en_ce_moment) presents.add(bas(v.par)); } catch { /* sans visites */ }
  const nomsClients = new Map(users.map((u) => [bas(u.email), String(u.full_name || '').trim() || bas(u.email)]));
  const clients = clientsDeLaSemaine({ pages: pagesClients, questions, noms: nomsClients, projets: projetsTitres, presents, t: maintenant });
  // Sa fiche du CRM et son téléphone, quand une demande porte son adresse (« Fiche », « Préparer le WhatsApp »).
  if (clients.length) {
    const demandes = new Map(Records.list('DemandeClient').filter((d) => d.client_email).map((d) => [bas(d.client_email), d]));
    for (const c of clients) { const d = demandes.get(c.email); if (d) { c.fiche_cle = `client:${d.id}`; c.telephone = d.telephone || null; } }
  }
  return { ok: true, maintenant: new Date(maintenant).toISOString(), equipe, clients };
}
