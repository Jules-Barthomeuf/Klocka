// L'activité d'un client sur la plateforme, dans sa fiche (27 nov. 2026, Jules : « s'il s'est connecté, on le voit dans
// l'historique, et dans le résumé ; que ça nous serve à montrer que ce client est actif : il a regardé tel dossier pendant
// tant, il a regardé le simulateur »).
//
// La matière existe déjà : chaque page ouverte par un compte (VisitePage) et le battement du navigateur (VisiteSession),
// découpés en sessions par usage-sessions.js (le temps sur une page va jusqu'à la suivante). Ici :
//   - le compte du client : son adresse dans Twenty (eMail.primaryEmail de clientsListe), sinon un compte client au même
//     nom, un seul ; gardé sur la fiche (compte_email), relu chaque jour s'il manque ;
//   - « Sur la plateforme », sous le résumé : actif ou non, la dernière connexion, le temps sur 30 jours, les dossiers et
//     les outils regardés, avec leur temps ;
//   - l'historique : une ligne par connexion terminée, datée, écrite une fois (EntreeDossier.session_cle). Rien d'autre
//     n'est touché sur la fiche.

import { Records } from '../db.js';
import { decouperSessions } from '../usage-sessions.js';
import { projetsLegers } from '../lectures-legeres.js';

const JOUR = 86400000;
const PAUSE = 30 * 60 * 1000;
const bas = (t) => String(t || '').trim().toLowerCase();
const norm = (t) => bas(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const estEquipe = (u) => !u || u.role === 'admin' || u.role === 'mandataire' || /@klocka\.immo$/.test(bas(u.email));

/** Pure : « 1 h 10 », « 12 min », « 40 s ». */
export function duree(ms) {
  const s = Math.round((ms || 0) / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`;
}

const parametre = (url, nom) => { try { return new URL(url, 'https://x').searchParams.get(nom); } catch { return null; } };

// Les pages d'un client, dites comme on les dit. Sans nom ici : la page compte dans le temps, pas dans la liste.
const OUTILS = {
  SimulateurRentabilite: 'le simulateur', SimulateurPublic: 'le simulateur', MesProjets: 'ses projets', MesPresentations: 'les présentations',
  Vision: 'Vision', Ressources: 'les ressources', Offres: 'son offre', KEstimation: "l'estimation",
};

/**
 * Pure : ce qu'une page ouverte dit. `{ genre: 'dossier', cle, nom, lien }`, `{ genre: 'outil', nom }`, ou null (l'accueil,
 * les réglages). `projets` : id → titre.
 */
export function pageLisible(page, url, projets = new Map()) {
  if (page === 'ProjetDetail' || ((page === 'AdminProjets' || page === 'MesProjets') && parametre(url, 'id'))) {
    const id = parametre(url, 'id');
    if (id) return { genre: 'dossier', cle: id, nom: projets.get(id) || 'un dossier', lien: `/Projets?id=${id}` };
  }
  if (OUTILS[page]) return { genre: 'outil', cle: OUTILS[page], nom: OUTILS[page] };
  return null;
}

/** Pure : une connexion en une ligne d'historique : « Connecté 12 min : KFC Lyon (8 min), le simulateur (3 min) ». */
export function ligneDeSession(s, projets = new Map()) {
  const parQuoi = new Map();
  for (const p of s.pages) {
    const q = pageLisible(p.page, p.url, projets);
    if (!q) continue;
    const x = parQuoi.get(q.cle) || { ...q, temps: 0 };
    x.temps += p.duree_ms || 0;
    parQuoi.set(q.cle, x);
  }
  const vus = [...parQuoi.values()].filter((x) => x.temps >= 10000).sort((a, b) => b.temps - a.temps);
  const quoi = vus.slice(0, 4).map((x) => `${x.genre === 'dossier' ? `le dossier « ${x.nom} »` : x.nom} (${duree(x.temps)})`);
  return `Connecté ${duree(s.duree_ms)} sur la plateforme${quoi.length ? ` : ${quoi.join(', ')}${vus.length > 4 ? '…' : ''}` : ''}`;
}

/** Pure : le bilan de l'activité, sur 30 jours. */
export function bilan(sessions, projets = new Map(), { maintenant = new Date() } = {}) {
  const t = maintenant.getTime();
  if (!sessions.length) return { statut: 'jamais', phrase: "Son compte existe, il ne s'est jamais connecté.", sessions_30j: 0, temps_30j_ms: 0, derniere: null, regardes: [] };
  const derniere = sessions.reduce((a, s) => (s.fin > a ? s.fin : a), sessions[0].fin);
  const recentes = sessions.filter((s) => t - Date.parse(s.debut) <= 30 * JOUR);
  const temps = recentes.reduce((a, s) => a + s.duree_ms, 0);
  const parQuoi = new Map();
  for (const s of recentes) for (const p of s.pages) {
    const q = pageLisible(p.page, p.url, projets);
    if (!q) continue;
    const x = parQuoi.get(q.cle) || { ...q, temps_ms: 0, vues: 0, dernier: null };
    x.temps_ms += p.duree_ms || 0;
    x.vues += 1;
    if (!x.dernier || p.le > x.dernier) x.dernier = p.le;
    parQuoi.set(q.cle, x);
  }
  const regardes = [...parQuoi.values()].filter((x) => x.temps_ms >= 10000).sort((a, b) => b.temps_ms - a.temps_ms).slice(0, 8)
    .map(({ genre, nom, lien = null, temps_ms, vues, dernier }) => ({ genre, nom, lien, temps_ms, temps: duree(temps_ms), vues, dernier }));
  const jours = Math.floor((t - Date.parse(derniere)) / JOUR);
  const statut = jours <= 7 ? 'actif' : jours <= 30 ? 'tiede' : 'inactif';
  const quand = jours === 0 ? "aujourd'hui" : jours === 1 ? 'hier' : `il y a ${jours} jours`;
  const morceaux = [`Dernière connexion ${quand}`];
  if (recentes.length) morceaux.push(`${recentes.length} connexion${recentes.length > 1 ? 's' : ''} en 30 jours, ${duree(temps)} en tout`);
  const phrase = `${{ actif: 'Actif', tiede: 'Moins actif', inactif: 'Inactif' }[statut]} : ${morceaux.join(' ; ')}.${regardes.length ? ` Il a surtout regardé ${regardes.slice(0, 3).map((x) => `${x.genre === 'dossier' ? `« ${x.nom} »` : x.nom} (${x.temps})`).join(', ')}.` : ''}`;
  return { statut, phrase, sessions_30j: recentes.length, temps_30j_ms: temps, temps_30j: duree(temps), derniere, regardes };
}

/** Les pages et battements d'un compte, lus par une requête (pas toute la table). */
function traces(email) {
  const e = bas(email);
  // Par l'index tenu en mémoire (Records.idsParChamp, 18 déc. 2026) : plus de lecture de toute la table à chaque fiche.
  // Même forme qu'avant (les données seules, sans les colonnes), dans l'ordre d'écriture.
  const lignes = (entite) => {
    const ids = Records.idsParChamp(entite, 'par', e);
    const rang = new Map(ids.map((id, i) => [id, i]));
    return Records.parIds(entite, ids).sort((a, b) => rang.get(a.id) - rang.get(b.id))
      .map(({ id, created_date, updated_date, created_by, ...data }) => data);
  };
  return { pages: lignes('VisitePage'), battements: lignes('VisiteSession') };
}

const titresDesProjets = () => new Map(projetsLegers().map((p) => [p.id, p.titre || p.adresse_complete || 'un dossier']));

/**
 * Le compte d'un client, pour sa fiche : l'adresse gardée, sinon celle de Twenty, sinon un compte client au même nom.
 * Garde ce qu'il trouve sur la fiche ; relit au plus une fois par jour quand il ne trouve rien.
 */
export async function compteDuClient(f, { twenty = true, maintenant = new Date() } = {}) {
  if (!f || f.genre !== 'client') return null;
  const parMail = (m) => { const u = m ? Records.findBy('User', 'email', bas(m)) || Records.list('User').find((x) => bas(x.email) === bas(m)) : null; return u && !estEquipe(u) ? u : null; };
  if (f.compte_email) return parMail(f.compte_email);
  if (f.compte_cherche_le && maintenant.getTime() - Date.parse(f.compte_cherche_le) < JOUR) return null;
  let u = null;
  let par = null;
  const twentyId = String(f.cle || '').startsWith('twenty:clients:') ? f.cle.slice('twenty:clients:'.length) : null;
  if (twentyId && twenty && !process.env.NODE_TEST_CONTEXT) {
    try {
      const { lire, twentyConfigure } = await import('../twenty.js');
      if (twentyConfigure()) {
        const t = await lire('clientsListe', twentyId);
        for (const m of [t?.eMail?.primaryEmail, ...(t?.eMail?.additionalEmails || [])].filter(Boolean)) { u = parMail(m); if (u) { par = 'twenty'; break; } }
      }
    } catch { /* Twenty absent : le nom prend le relais */ }
  }
  if (!u && f.nom) {
    const n = norm(f.nom);
    const memes = Records.list('User').filter((x) => !estEquipe(x) && n && norm(x.full_name) === n);
    if (memes.length === 1) { [u] = memes; par = 'nom'; }
  }
  Records.update('FicheDossier', f.id, u ? { compte_email: bas(u.email), compte_lie_par: par } : { compte_cherche_le: maintenant.toISOString() });
  return u;
}

/**
 * L'activité d'un client pour sa fiche, et ses connexions terminées dans l'historique. Rend null sans compte.
 */
export async function activiteDuClient(f, { maintenant = new Date(), twenty = true } = {}) {
  const u = await compteDuClient(f, { twenty, maintenant });
  if (!u) return null;
  const { pages, battements } = traces(u.email);
  const sessions = decouperSessions(pages, battements);
  const projets = titresDesProjets();
  // Son compte créé sur la plateforme (27 nov. 2026, Jules : « quand ils ont été rentrés »), une ligne datée, une fois.
  const kc = `compte:${bas(u.email)}`;
  if (u.created_date && !Records.findBy('EntreeDossier', 'session_cle', kc)) {
    Records.create('EntreeDossier', { fiche_cle: f.cle, genre: 'evenement', texte: 'Compte créé sur la plateforme', raison: null, note_id: null, par: null, le: u.created_date, ordre: 0, source: 'plateforme', session_cle: kc });
  }
  // Les connexions terminées (plus de 30 minutes sans page) entrent dans l'historique, une fois chacune.
  const finies = sessions.filter((s) => maintenant.getTime() - Date.parse(s.fin) > PAUSE).slice(-60);
  for (const s of finies) {
    const k = `${bas(u.email)}|${s.debut}`;
    if (Records.findBy('EntreeDossier', 'session_cle', k)) continue;
    Records.create('EntreeDossier', { fiche_cle: f.cle, genre: 'evenement', texte: ligneDeSession(s, projets), raison: null, note_id: null, par: null, le: s.debut, ordre: 0, source: 'plateforme', session_cle: k });
  }
  return { compte: bas(u.email), lie_par: Records.get('FicheDossier', f.id)?.compte_lie_par || null, ...bilan(sessions, projets, { maintenant }), presentes: projetsPresentes(u.email, sessions, projets) };
}

// ---------------------------------------------------------------------------
// Les projets présentés (27 nov. 2026, Jules : « regarde dans les projets qui est assigné à quoi : on voit à qui on a
// présenté chaque projet »). Un projet assigné à un compte (Project.client_email, client_emails) lui a été présenté ;
// ses visites disent s'il l'a ouvert, quand la première fois, et combien de temps il y est resté.
// ---------------------------------------------------------------------------

const assignes = (p) => [p.client_email, ...(p.client_emails || [])].map(bas).filter(Boolean);

/** Les projets assignés à ce compte, avec ce qu'il en a regardé. */
export function projetsPresentes(email, sessions = null, projets = null) {
  const e = bas(email);
  // Cherchés dans les projets en quelques champs, puis relus entiers (18 déc. 2026) : LOWER(data) LIKE mettait en
  // minuscules tous les projets entiers à chaque fiche ouverte.
  const lignes = projetsLegers().filter((p) => assignes(p).includes(e) && !p.archived)
    .map((p) => Records.get('Project', p.id)).filter(Boolean).map(({ created_date, updated_date, created_by, ...p }) => p);
  if (!lignes.length) return [];
  const s = sessions || decouperSessions(...Object.values(traces(e)));
  const vues = new Map();
  for (const x of s) for (const pg of x.pages) {
    const q = pageLisible(pg.page, pg.url, projets || new Map());
    if (q?.genre !== 'dossier') continue;
    const v = vues.get(q.cle) || { temps_ms: 0, premiere: null, derniere: null };
    v.temps_ms += pg.duree_ms || 0;
    if (!v.premiere || pg.le < v.premiere) v.premiere = pg.le;
    if (!v.derniere || pg.le > v.derniere) v.derniere = pg.le;
    vues.set(q.cle, v);
  }
  return lignes.map((p) => {
    const v = vues.get(p.id);
    return { id: p.id, nom: p.titre || p.adresse_complete || 'Projet', lien: `/Projets?id=${p.id}`, deal_id: p.deal_id || null, ouvert: !!v, premiere: v?.premiere || null, derniere: v?.derniere || null, temps: v ? duree(v.temps_ms) : null, temps_ms: v?.temps_ms || 0 };
  }).sort((a, b) => String(b.derniere || '').localeCompare(String(a.derniere || '')) || a.nom.localeCompare(b.nom));
}

/** À qui un bien a été présenté : les comptes assignés à ses projets, s'ils l'ont ouvert, et leur fiche. */
export function presenteA(cle) {
  const c = String(cle || '');
  const projets = c.startsWith('deal:') ? Records.filter('Project', { deal_id: c.slice(5) }) : c.startsWith('projet:') ? [Records.get('Project', c.slice(7))].filter(Boolean) : [];
  const emails = [...new Set(projets.flatMap(assignes))];
  if (!emails.length) return [];
  const ids = new Set(projets.map((p) => p.id));
  return emails.map((e) => {
    const u = Records.findBy('User', 'email', e) || Records.list('User').find((x) => bas(x.email) === e);
    if (u && estEquipe(u)) return null;
    const { pages, battements } = traces(e);
    let temps = 0; let premiere = null; let derniere = null;
    for (const x of decouperSessions(pages, battements)) for (const pg of x.pages) {
      const id = parametre(pg.url, 'id');
      if (!id || !ids.has(id) || !['ProjetDetail', 'AdminProjets', 'MesProjets'].includes(pg.page)) continue;
      temps += pg.duree_ms || 0;
      if (!premiere || pg.le < premiere) premiere = pg.le;
      if (!derniere || pg.le > derniere) derniere = pg.le;
    }
    const f = Records.findBy('FicheDossier', 'compte_email', e);
    return { email: e, nom: u?.full_name || f?.nom || e, fiche: f?.cle || null, ouvert: !!premiere, premiere, derniere, temps: premiere ? duree(temps) : null };
  }).filter(Boolean).sort((a, b) => String(b.derniere || '').localeCompare(String(a.derniere || '')));
}

// ---------------------------------------------------------------------------
// Ses interactions avec un projet présenté (18 déc. 2026, Jules : « on clique sur un projet présenté : ce qu'il a dit en
// visio, puis ses interactions sur la plateforme et un petit résumé »). Ses visites de la page du projet et du simulateur
// ouvert sur ce projet (?projectId=), connexion par connexion, et une phrase écrite par le code, sans IA.
// ---------------------------------------------------------------------------

const jourCourt = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Paris' });

/** Pure : le petit résumé des visites ({ le, temps_ms, simulateur_ms }), du plus récent au plus ancien. */
export function resumeInteractions(visites, { compte = true, maintenant = new Date() } = {}) {
  if (!compte) return 'Pas de compte sur la plateforme : aucune interaction possible.';
  if (!visites.length) return "Jamais ouvert sur la plateforme : il n'a pas regardé ce projet.";
  const total = visites.reduce((t, v) => t + v.temps_ms + v.simulateur_ms, 0);
  const simu = visites.reduce((t, v) => t + v.simulateur_ms, 0);
  const premiere = visites.at(-1).le, derniere = visites[0].le;
  const jours = Math.floor((maintenant.getTime() - Date.parse(derniere)) / JOUR);
  const quand = jours <= 0 ? "aujourd'hui" : jours === 1 ? 'hier' : `il y a ${jours} jours`;
  const fois = visites.length === 1 ? `Ouvert une fois, le ${jourCourt(premiere)}` : `Ouvert ${visites.length} fois entre le ${jourCourt(premiere)} et le ${jourCourt(derniere)}`;
  const simuMot = simu >= 10000 ? `, dont ${duree(simu)} sur le simulateur` : ', sans passer par le simulateur';
  return `${fois}, ${duree(total)} en tout${simuMot}. Dernière visite ${quand}.`;
}

/** Les interactions des comptes `emails` avec le projet `projetId`. */
export function interactionsSurLeProjet(emails, projetId) {
  const id = String(projetId || '');
  const comptes = [...new Set((emails || []).map(bas).filter(Boolean))].filter((e) => { const u = Records.findBy('User', 'email', e); return u && !estEquipe(u); });
  const visites = [];
  for (const e of comptes) {
    const { pages, battements } = traces(e);
    for (const s of decouperSessions(pages, battements)) {
      let temps = 0, simu = 0, premiere = null;
      for (const pg of s.pages) {
        const surProjet = pageLisible(pg.page, pg.url)?.genre === 'dossier' && parametre(pg.url, 'id') === id;
        const surSimu = /^Simulateur/.test(pg.page || '') && parametre(pg.url, 'projectId') === id;
        if (!surProjet && !surSimu) continue;
        if (surProjet) temps += pg.duree_ms || 0; else simu += pg.duree_ms || 0;
        if (!premiere || pg.le < premiere) premiere = pg.le;
      }
      if (premiere) visites.push({ le: premiere, temps_ms: temps, simulateur_ms: simu, temps: duree(temps + simu), simulateur: simu >= 10000 ? duree(simu) : null });
    }
  }
  visites.sort((a, b) => String(b.le).localeCompare(String(a.le)));
  return { compte: comptes.length > 0, visites, resume: resumeInteractions(visites, { compte: comptes.length > 0 }) };
}
