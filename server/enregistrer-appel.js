// Enregistrer un appel depuis le portable (20 déc. 2026, Jules : « une notification latente pendant leurs heures de
// bureau ; quelqu'un les appelle, ils disent Enregistrer, ça enregistre, ils mettent Terminer, et ça envoie direct »).
//
// Le portable ne peut pas enregistrer un appel téléphonique (le micro est pris par l'appel) : la notification est une
// télécommande. Au début des heures de bureau de la personne, une notification Klocka arrive sur ses portables reliés et
// y reste ; un tap ouvre /Enregistrer et lance tout de suite l'écran d'appel au micro sur son ordinateur (AppelMicro,
// téléphone en haut-parleur, comme les appels de prospection) ; « Terminer » le ferme, et la suite (« C'était qui ? »,
// la lecture, les actions, la validation) se fait sur l'ordinateur, comme après un appel du mode appel.
//
// L'ordinateur écoute par une requête qui attend (25 s au plus, puis repart) : un onglet caché n'est pas ralenti comme
// avec un minuteur. Plusieurs onglets ouverts : le premier qui prend l'ordre l'enregistre, et seul celui-là reçoit
// « Terminer ». Tout vit en mémoire : un redémarrage du serveur remet la télécommande au repos (l'appel en cours sur
// l'ordinateur continue, on le termine depuis l'ordinateur).
//
// Les heures se règlent par personne (Paramètres) : les jours, le début et la fin. En dehors, aucune notification.
// Rien ne coûte ici : la notification passe par Apple ou Google ; la transcription est celle d'un appel du mode appel.

import { Records } from './db.js';

const REGLAGES = 'HeuresAppels';
const ATTENTE_MS = 25_000;
const ORDI_PRESENT_MS = 70_000;
const bas = (v) => String(v || '').trim().toLowerCase();

export const PAR_DEFAUT = { actif: false, jours: [1, 2, 3, 4, 5], debut: '09:00', fin: '17:00' };

/** Pure : « 9:5 », « 09h00 »… en « 09:05 », ou null. */
export function heurePropre(t) {
  const m = String(t || '').trim().match(/^(\d{1,2})\s*[:hH]\s*(\d{0,2})$/);
  if (!m) return null;
  const h = Number(m[1]); const mn = Number(m[2] || 0);
  if (h > 23 || mn > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(mn).padStart(2, '0')}`;
}
const minutes = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };

/** Pure : le jour (0 = dimanche), la minute et la date à Paris. */
export function aParis(d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
    .formatToParts(d).map((x) => [x.type, x.value]));
  const jours = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { jour: jours[p.weekday], minute: Number(p.hour) * 60 + Number(p.minute), date: `${p.year}-${p.month}-${p.day}` };
}

/** Pure : le réglage nettoyé (jours 0-6, heures valides, début avant la fin). */
export function reglagePropre(r = {}) {
  const jours = [...new Set((Array.isArray(r.jours) ? r.jours : PAR_DEFAUT.jours).map(Number).filter((j) => Number.isInteger(j) && j >= 0 && j <= 6))].sort();
  const debut = heurePropre(r.debut) || PAR_DEFAUT.debut;
  let fin = heurePropre(r.fin) || PAR_DEFAUT.fin;
  if (minutes(fin) <= minutes(debut)) fin = PAR_DEFAUT.fin > debut ? PAR_DEFAUT.fin : '23:59';
  return { actif: !!r.actif, jours, debut, fin };
}

/** Pure : sommes-nous dans les heures de bureau de ce réglage ? */
export function dansLesHeures(reglage, d = new Date()) {
  const r = reglagePropre(reglage);
  if (!r.actif) return false;
  const p = aParis(d);
  return r.jours.includes(p.jour) && p.minute >= minutes(r.debut) && p.minute < minutes(r.fin);
}

const ligneDe = (email) => Records.filter(REGLAGES, { par: bas(email) })[0] || null;
export function lireHeures(user) {
  const l = ligneDe(user?.email);
  return reglagePropre(l || PAR_DEFAUT);
}
export function poserHeures(user, champs = {}) {
  if (!user?.email) return { ok: false, error: 'Compte inconnu.' };
  const l = ligneDe(user.email);
  const r = reglagePropre({ ...(l || PAR_DEFAUT), ...champs });
  if (l) Records.update(REGLAGES, l.id, r); else Records.create(REGLAGES, { par: bas(user.email), ...r, envoye_le: null });
  return { ok: true, heures: r, maintenant: dansLesHeures(r) };
}

// --- La télécommande ------------------------------------------------------------------------------------------------
// Par personne : { etat: repos | demande | en_cours | fin_demandee, depuis, onglet (celui qui enregistre), ordre: {type,
// pour} en attente d'un onglet, ordi_vu_le, message }.
const ETATS = new Map();
const ATTENTES = new Map(); // email -> Set de { onglet, servir }
const etatDe = (email) => {
  const k = bas(email);
  if (!ETATS.has(k)) ETATS.set(k, { etat: 'repos', depuis: Date.now(), onglet: null, ordre: null, ordi_vu_le: 0, message: null });
  return ETATS.get(k);
};

/** Ce que voit le portable. */
export function etatTelecommande(user) {
  const e = etatDe(user?.email);
  return {
    etat: e.etat, depuis: new Date(e.depuis).toISOString(), message: e.message,
    ordi_present: Date.now() - e.ordi_vu_le < ORDI_PRESENT_MS,
    heures: lireHeures(user), dans_les_heures: dansLesHeures(lireHeures(user)),
  };
}

// L'ordre part vers l'onglet qui attend (le bon, pour « terminer ») ; sinon il attend le prochain qui demande.
function servir(email) {
  const e = etatDe(email);
  if (!e.ordre) return;
  const qui = ATTENTES.get(bas(email));
  if (!qui) return;
  for (const a of qui) {
    if (e.ordre.pour && a.onglet !== e.ordre.pour) continue;
    const ordre = e.ordre;
    e.ordre = null;
    if (ordre.type === 'demarrer') e.onglet = a.onglet;
    qui.delete(a);
    a.servir(ordre);
    return;
  }
}

export function demanderDemarrage(user) {
  const e = etatDe(user?.email);
  // Une demande restée deux minutes sans ordinateur ne bloque pas la suivante (22 déc. 2026).
  const perimee = e.etat === 'demande' && Date.now() - e.depuis > 120_000;
  if (e.etat === 'en_cours' || (e.etat === 'demande' && !perimee)) return { ok: true, ...etatTelecommande(user) };
  Object.assign(e, { etat: 'demande', depuis: Date.now(), onglet: null, message: null, ordre: { type: 'demarrer', pour: null, le: Date.now() } });
  servir(user.email);
  // La notification devient « Terminer » dès le tap ; un échec de l'ordinateur la remet comme avant (rapportOrdinateur).
  notifier(user.email, NOTIF_EN_APPEL).catch(() => {});
  return { ok: true, ...etatTelecommande(user) };
}

export function demanderFin(user) {
  const e = etatDe(user?.email);
  // Annulé avant le départ : le tap a fait partir la notification, elle revient pour le prochain appel.
  if (e.etat === 'demande') { Object.assign(e, { etat: 'repos', depuis: Date.now(), ordre: null, onglet: null, message: null }); renvoyerSiHeures(user.email).catch(() => {}); return { ok: true, ...etatTelecommande(user) }; }
  if (e.etat !== 'en_cours') return { ok: true, ...etatTelecommande(user) };
  Object.assign(e, { etat: 'fin_demandee', depuis: Date.now(), ordre: { type: 'terminer', pour: e.onglet, le: Date.now() } });
  servir(user.email);
  return { ok: true, ...etatTelecommande(user) };
}

/** L'ordinateur dit où il en est : en_cours (l'écran d'appel enregistre), fini, echec (avec la raison). */
export function rapportOrdinateur(user, { onglet, etat, message = null } = {}) {
  const e = etatDe(user?.email);
  e.ordi_vu_le = Date.now();
  // L'onglet a l'ordre mais le micro n'est pas encore ouvert (onglet caché) : le portable dit quoi faire.
  if (etat === 'attente' && e.etat === 'demande') e.message = String(message || '').slice(0, 200) || null;
  else if (etat === 'en_cours' && e.etat === 'demande') Object.assign(e, { etat: 'en_cours', depuis: Date.now(), onglet: onglet || e.onglet, message: null });
  else if ((etat === 'fini' || etat === 'echec') && (!e.onglet || e.onglet === onglet)) {
    Object.assign(e, { etat: 'repos', depuis: Date.now(), onglet: null, ordre: null, message: etat === 'echec' ? String(message || "L'ordinateur n'a pas pu enregistrer.").slice(0, 200) : 'envoye' });
    // La notification revient pour le prochain appel, si on est encore dans ses heures.
    renvoyerSiHeures(user.email).catch(() => {});
  }
  return { ok: true };
}

/** Un onglet parti avec l'ordre en main (fermé pendant l'attente) : l'ordre revient, pour le suivant. */
export function rendreOrdre(user, ordre) {
  const e = etatDe(user?.email);
  if (!ordre || e.ordre) return;
  e.ordre = ordre;
  if (ordre.type === 'demarrer') e.onglet = null;
  servir(user.email);
}

/** L'ordinateur attend un ordre (25 s au plus). */
export function attendreOrdre(user, onglet, { delai = ATTENTE_MS } = {}) {
  const k = bas(user?.email);
  const e = etatDe(k);
  e.ordi_vu_le = Date.now();
  // Un ordre « demarrer » trop vieux (personne n'a pris pendant deux minutes) ne part plus.
  if (e.ordre?.type === 'demarrer' && Date.now() - e.ordre.le > 120_000) Object.assign(e, { ordre: null, etat: 'repos', message: "Aucun ordinateur n'a répondu : ouvre Klocka sur ton ordinateur." });
  return new Promise((resolve) => {
    if (!ATTENTES.has(k)) ATTENTES.set(k, new Set());
    const a = { onglet: String(onglet || ''), servir: null };
    const minuteur = setTimeout(() => { ATTENTES.get(k)?.delete(a); resolve(null); }, delai);
    a.servir = (ordre) => { clearTimeout(minuteur); resolve(ordre); };
    ATTENTES.get(k).add(a);
    servir(k);
  });
}

// --- La notification des heures de bureau ---------------------------------------------------------------------------
// Un seul tap (21 déc. 2026, Jules : « lorsque je clique sur la notification, ça va déclencher le micro sur mon ordi ») :
// `go=1` lance l'enregistrement dès le tap (public/sw.js, puis la page si le service worker n'a pas pu).
const NOTIF = { titre: "On t'appelle ? Touche ici", corps: "Le micro de ton ordinateur enregistre aussitôt. Mets le haut-parleur.", url: '/Enregistrer?go=1', tag: 'klocka-enregistrer', garder: true };
// La même notification change de forme pendant l'appel (22 déc. 2026, Jules : « on peut quitter l'écran, aller ailleurs, et
// on a quand même la notification ; on clique dessus pour terminer l'appel ; puis elle reste, si quelqu'un rappelle dans
// cinq minutes ») : même `tag`, elle remplace l'autre. Un tap termine (public/sw.js, puis la page avec `fin=1`).
export const NOTIF_EN_APPEL = { titre: "En appel · touche pour terminer", corps: "Ton ordinateur enregistre. Un tap termine l'appel, la suite arrive sur l'ordinateur.", url: '/Enregistrer?fin=1', tag: 'klocka-enregistrer', garder: true };
// Hors des heures à la fin de l'appel : « Terminer » ne doit pas rester ; un mot qui part au premier geste le remplace
// (un portable n'accepte pas de notification silencieuse).
export const NOTIF_FINIE = { titre: 'Appel terminé', corps: "La suite t'attend sur l'ordinateur.", url: '/', tag: 'klocka-enregistrer', garder: false };

async function notifier(email, notif, { envoyer = fetch } = {}) {
  // En local, les portables reliés sont ceux de la vraie équipe : rien ne part d'ici.
  if (!process.env.RENDER) return { envoye: 0 };
  const { notifierPersonne } = await import('./portable.js');
  return notifierPersonne(email, notif, { envoyer });
}

/** Pure : la forme de la notification une fois l'appel fini (ou annulé) : « On t'appelle ? » dans les heures, sinon « Appel terminé ». */
export const notifApresAppel = (ligne, d = new Date()) => (ligne && dansLesHeures(ligne, d) ? NOTIF : NOTIF_FINIE);

async function renvoyerSiHeures(email, opts) {
  return notifier(email, notifApresAppel(ligneDe(email)), opts);
}

/** Chaque minute : au début des heures de chacun, la notification part une fois par jour. */
export async function tour({ maintenant = new Date(), envoyer = fetch } = {}) {
  const jour = aParis(maintenant).date;
  let n = 0;
  for (const l of Records.list(REGLAGES)) {
    if (!l.par || l.envoye_le === jour || !dansLesHeures(l, maintenant)) continue;
    Records.update(REGLAGES, l.id, { envoye_le: jour });
    const { notifierPersonne } = await import('./portable.js');
    n += (await notifierPersonne(l.par, NOTIF, { envoyer })).envoye || 0;
  }
  return n;
}

/** « M'envoyer la notification » dans Paramètres : tout de suite, heures ou non, pour voir à quoi elle ressemble. */
export async function envoyerMaintenant(user, { envoyer = fetch } = {}) {
  const { notifierPersonne, portablesDe } = await import('./portable.js');
  if (!portablesDe(user).length) return { ok: false, error: "Aucun portable relié : ouvre Klocka depuis l'écran d'accueil du téléphone et accepte les notifications." };
  return { ok: true, ...(await notifierPersonne(user.email, NOTIF, { envoyer })) };
}

/** Pour les essais. */
export function _remettre() { ETATS.clear(); ATTENTES.clear(); }
