// Les visites des clients sur toute la plateforme (10 déc. 2026, Jules : « dans Suivi, voir le détail des pages
// consultées, ce qu'il a vu, presque voir son écran pendant qu'il était connecté ; le client ne doit pas le savoir »).
//
// Une visite par onglet ouvert (reprise si l'onglet revient dans les 30 minutes) : qui, les pages dans l'ordre avec le
// temps actif passé sur chacune, et l'écran décrit par rrweb (la page elle-même, rejouée, pas une vidéo ; les mots de
// passe masqués), envoyé par morceaux compressés toutes les 10 secondes. Seuls les clients sont suivis : ni l'équipe,
// ni les mandataires, ni une session « en tant que », ni le mode présentation (la route les écarte). Aucun appel au
// modèle ici. Rien n'est affiché au client. Gardé 90 jours, puis effacé.

import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { Records, DATA_DIR } from './db.js';

const ENTITE = 'VisiteClient';
const DOSSIER = path.join(DATA_DIR, 'visites');
export const GARDE_JOURS = 90;
const TAILLE_MAX_VISITE = 40 * 1024 * 1024;
const TAILLE_MAX_MORCEAU = 8 * 1024 * 1024;
const ECART_MAX_S = 30;
const PRESENT_MS = 45000;
const RETOUR_MS = 30 * 60000;

// L'arrivée d'un client, sur le portable de l'équipe (11 déc. 2026). Le 13 déc. 2026 (Jules : « ça me met "Appeler
// undefined" ; je veux le nom du client, "Loïc Grange regarde un projet, regarde son écran", on clique et on voit ») :
// la notification attend 20 secondes pour dire ce qu'il regarde, et un tap ouvre la Ruche sur lui, son écran ouvert.
const ATTENTE_NOTIF_MS = 20000;
const adresses = new Map(); // visite → dernière adresse complète (pour le projet ouvert)

const parametre = (chemin, cle) => { try { return new URL(String(chemin || ''), 'http://x').searchParams.get(cle); } catch { return null; } };

/** Pure : le titre de la notification, selon la page où il est. `nomProjet(id)` : le titre d'un projet, ou null. */
export function titreArrivee(nom, chemin, nomProjet = () => null) {
  const page = nomDePage(chemin);
  if (page === 'ProjetDetail' || page === 'AdminProjets' || page === 'Projet') {
    const id = parametre(chemin, 'id');
    const titre = id ? nomProjet(id) : null;
    return titre ? `${nom} regarde « ${titre} »` : `${nom} regarde un projet`;
  }
  if (page === 'SimulateurRentabilite') return `${nom} est sur le simulateur`;
  if (page === 'Comparateur') return `${nom} compare ses projets`;
  if (page === 'MesProjets') return `${nom} regarde ses projets`;
  return `${nom} est sur Klocka`;
}

/** Pure : où mène un tap sur la notification : la Ruche, le client choisi, son écran ouvert. */
export const lienArrivee = (email) => `/Dashboard?vue=ruche&client=${encodeURIComponent(String(email || '').toLowerCase())}&ecran=1`;

function prevenirLEquipe(user, visiteId) {
  const nom = String(user.full_name || '').trim() || user.email;
  const t = setTimeout(() => {
    const v = Records.get(ENTITE, visiteId);
    const chemin = adresses.get(visiteId) || (v?.pages?.length ? v.pages[v.pages.length - 1].page : '');
    const nomProjet = (id) => { const x = Records.get('Project', id); return x?.titre || x?.adresse_complete || null; };
    import('./portable.js')
      .then((P) => P.notifierEquipe({ titre: titreArrivee(nom, chemin, nomProjet), corps: 'Regardez son écran · touchez pour le voir', url: lienArrivee(user.email) }))
      .catch((e) => console.warn('[visites] notification', e?.message || e));
  }, ATTENTE_NOTIF_MS);
  t.unref?.();
}

const maintenant = () => new Date().toISOString();
const cleVisite = (v) => (v ? String(v).replace(/[^a-zA-Z0-9-]/g, '').slice(0, 80) : null);
const dossierDe = (id) => path.join(DOSSIER, String(id).replace(/[^a-zA-Z0-9-]/g, ''));

/** Pure : un compte suivi ? Un client seulement (ni l'équipe ni un mandataire). */
export function estClientSuivi(user) {
  return !!user && user.role !== 'admin' && user.role !== 'mandataire' && !!user.email;
}

/** Pure : une adresse de page lisible (« /SimulateurRentabilite?projet=… » → « SimulateurRentabilite »). */
export function nomDePage(chemin) {
  const p = String(chemin || '').split(/[?#]/)[0].replace(/^\/+|\/+$/g, '');
  return p ? decodeURIComponent(p).slice(0, 80) : 'Dashboard';
}

function trouver(visite) {
  const v = cleVisite(visite);
  return v ? Records.findBy(ENTITE, 'visite', v) : null;
}

const derniers = new Map(); // visite → dernier pouls actif (ms)

function ouvrir(user, visite) {
  const v = cleVisite(visite);
  if (!estClientSuivi(user) || !v) return null;
  const deja = trouver(v);
  if (deja) return deja.par === String(user.email).toLowerCase() ? deja : null;
  const le = maintenant();
  const par = String(user.email).toLowerCase();
  // Le client arrive (11 déc. 2026, Jules : « une notification sur le téléphone ») : seulement s'il n'était pas là depuis
  // une demi-heure, pour ne pas sonner à chaque onglet ou rechargement.
  const derniere = Records.filter(ENTITE, { par }).reduce((m, x) => Math.max(m, Date.parse(x.vu_le || 0) || 0), 0);
  const cree = Records.create(ENTITE, { visite: v, par, nom: user.full_name || user.email, debut: le, vu_le: le, actif_s: 0, pages: [], segments: 0, taille: 0, evenements: 0 });
  if (Date.now() - derniere > RETOUR_MS) prevenirLEquipe(user, cree.id);
  return cree;
}

/** Le client arrive sur une page. */
export function noterPage(user, { visite, page } = {}) {
  const v = ouvrir(user, visite);
  if (!v) return null;
  if (page) { adresses.set(v.id, String(page).slice(0, 300)); if (adresses.size > 500) adresses.delete(adresses.keys().next().value); }
  const nom = nomDePage(page);
  const pages = v.pages || [];
  if (pages.length && pages[pages.length - 1].page === nom) return v;
  return Records.update(ENTITE, v.id, { vu_le: maintenant(), pages: [...pages, { page: nom, le: maintenant(), actif_s: 0 }].slice(-300) });
}

/** Le pouls de l'onglet (toutes les 15 s, page visible) : le temps actif va à la page ouverte. */
export function pouls(user, { visite, actif = true } = {}) {
  const v = ouvrir(user, visite);
  if (!v) return null;
  const t = Date.now();
  const patch = { vu_le: maintenant() };
  if (actif) {
    const avant = derniers.get(v.visite);
    const ecart = avant ? (t - avant) / 1000 : 0;
    if (ecart > 0 && ecart <= ECART_MAX_S) {
      patch.actif_s = Math.round((Number(v.actif_s) || 0) + ecart);
      const pages = [...(v.pages || [])];
      if (pages.length) { const d = pages[pages.length - 1]; pages[pages.length - 1] = { ...d, actif_s: Math.round((Number(d.actif_s) || 0) + ecart) }; patch.pages = pages; }
    }
    derniers.set(v.visite, t);
  } else {
    derniers.delete(v.visite);
  }
  return Records.update(ENTITE, v.id, patch);
}

/**
 * Un morceau de l'écran : du gzip (le navigateur compresse) ou du JSON en clair (le dernier, envoyé à la fermeture).
 * Gardé tel quel, compressé ; refusé au-delà de 40 Mo par visite.
 */
export function deposerEcran(user, visite, contenu, { evenements = null } = {}) {
  const v = trouver(visite);
  if (!v || !estClientSuivi(user) || v.par !== String(user.email).toLowerCase()) return { ok: false, error: 'Visite inconnue.' };
  if (!contenu?.length) return { ok: false, error: 'Morceau vide.' };
  if (contenu.length > TAILLE_MAX_MORCEAU) return { ok: false, error: 'Morceau trop lourd.' };
  let gz = contenu;
  if (!(contenu[0] === 0x1f && contenu[1] === 0x8b)) {
    try { if (!Array.isArray(JSON.parse(contenu.toString('utf8')))) throw new Error(); } catch { return { ok: false, error: 'Format inattendu.' }; }
    gz = zlib.gzipSync(contenu);
  }
  if ((Number(v.taille) || 0) + gz.length > TAILLE_MAX_VISITE) return { ok: false, plein: true, error: 'Visite pleine.' };
  const dossier = dossierDe(v.id);
  fs.mkdirSync(dossier, { recursive: true });
  const n = Number(v.segments) || 0;
  fs.writeFileSync(path.join(dossier, `${String(n).padStart(5, '0')}.json.gz`), gz);
  Records.update(ENTITE, v.id, { segments: n + 1, taille: (Number(v.taille) || 0) + gz.length, evenements: (Number(v.evenements) || 0) + (Number(evenements) || 0), ecran: true, vu_le: maintenant() });
  if (Math.random() < 0.02) purger();
  return { ok: true };
}

/** L'écran d'une visite, rejouable : tous les morceaux bout à bout, dans l'ordre. */
export function lireEcran(id) {
  const v = Records.get(ENTITE, id);
  if (!v) return null;
  const dossier = dossierDe(v.id);
  if (!fs.existsSync(dossier)) return [];
  const evenements = [];
  for (const f of fs.readdirSync(dossier).filter((x) => x.endsWith('.json.gz')).sort()) {
    try { evenements.push(...JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(dossier, f))).toString('utf8'))); } catch { /* un morceau abîmé ne coupe pas le reste */ }
  }
  return evenements.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
}

/** Au-delà de 90 jours, la visite et son écran s'effacent. */
export function purger({ maintenant: m = new Date() } = {}) {
  const limite = new Date(m.getTime() - GARDE_JOURS * 86400000).toISOString();
  let n = 0;
  for (const v of Records.list(ENTITE).filter((x) => String(x.vu_le || x.debut) < limite)) {
    try { fs.rmSync(dossierDe(v.id), { recursive: true, force: true }); } catch { /* déjà parti */ }
    Records.delete(ENTITE, v.id);
    n += 1;
  }
  return n;
}

const enCeMoment = (v, t = Date.now()) => t - Date.parse(v.vu_le || 0) < PRESENT_MS;

/** Les visites d'un client (la plus récente d'abord), ou de tous. */
export function visites({ par = null, limite = 500 } = {}) {
  const email = par ? String(par).toLowerCase() : null;
  return Records.list(ENTITE, { sort: '-updated_date', limit: 5000 })
    .filter((v) => !email || v.par === email)
    .sort((a, b) => String(b.debut).localeCompare(String(a.debut)))
    .slice(0, limite)
    .map((v) => ({ ...v, en_ce_moment: enCeMoment(v) }));
}

/** Les échanges d'un client avec les IA de la plateforme : le simulateur et le chat de ses présentations, dans l'ordre. */
export function echangesIA(par) {
  const email = String(par || '').toLowerCase();
  const l = [];
  for (const s of Records.list('SessionSimulateur').filter((x) => String(x.par || '').toLowerCase() === email)) {
    for (const m of s.messages || []) l.push({ le: m.le, ou: 'Simulateur', projet: s.projet || null, question: m.question, reponse: m.reponse });
  }
  for (const c of Records.list('ConversationClient').filter((x) => String(x.par || '').toLowerCase() === email)) {
    const fil = c.messages || [];
    for (let i = 0; i < fil.length; i += 1) {
      const m = fil[i];
      if (m?.role !== 'user') continue;
      const r = fil.slice(i + 1).find((x) => x?.role === 'assistant');
      l.push({ le: m.le || m.date || c.maj_le || c.created_date, ou: 'Présentation', projet: c.titre || null, question: String(m.contenu || m.texte || '').slice(0, 2000), reponse: String(r?.contenu || r?.texte || '').slice(0, 3000) });
    }
  }
  return l.filter((x) => x.question).sort((a, b) => String(a.le || '').localeCompare(String(b.le || '')));
}

/** Pour Suivi > Clients : une ligne par client, celui qui est là d'abord, puis le plus récent. */
export function clients() {
  const m = new Map();
  const ajouter = (email, nom, le) => {
    const k = String(email || '').toLowerCase();
    if (!k) return null;
    if (!m.has(k)) m.set(k, { par: k, nom: nom || k, visites: 0, actif_s: 0, dernier: '', en_ce_moment: false, questions: 0 });
    const c = m.get(k);
    if (nom && c.nom === k) c.nom = nom;
    if (le && String(le) > c.dernier) c.dernier = String(le);
    return c;
  };
  for (const v of visites({ limite: 5000 })) {
    const c = ajouter(v.par, v.nom, v.vu_le);
    c.visites += 1;
    c.actif_s += Number(v.actif_s) || 0;
    if (v.en_ce_moment) c.en_ce_moment = true;
  }
  for (const s of Records.list('SessionSimulateur')) {
    if (!s.par) continue;
    const c = ajouter(s.par, s.nom, s.vu_le);
    c.questions += (s.messages || []).length;
  }
  for (const conv of Records.list('ConversationClient')) {
    const c = ajouter(conv.par, null, conv.maj_le);
    if (c) c.questions += (conv.messages || []).filter((x) => x?.role === 'user').length;
  }
  return [...m.values()].sort((a, b) => (b.en_ce_moment - a.en_ce_moment) || b.dernier.localeCompare(a.dernier));
}

/** Pour les tests : oublier les pouls. */
export function _viderPouls() {
  derniers.clear();
}
