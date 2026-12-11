// Les discussions de l'extension (1er déc. 2026, Jules : « je veux voir les discussions, donc les messages qu'ils ont mis
// dans l'extension »). Chaque chat de l'extension (mode Assistant, mode Message dans Gmail, WhatsApp ou Google Chat) est
// gardé ici tel qu'il s'affiche : ce que la personne a écrit, ce que l'assistant a répondu, le message posé dans la case
// et la note en étoiles. Pas le fil lu à l'écran (le mail, la conversation WhatsApp) : seulement le chat. Lu dans le
// Suivi > Extension, par qui gère les accès seulement (comme l'historique de tout le monde, 30 nov.), en lecture.

import { Records } from './db.js';

const ENTITE = 'DiscussionExtension';
const MODES = ['assistant', 'message'];
const MAX_MESSAGES = 300;
const PLAFOND = 5000;
const texte = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const bas = (v) => String(v || '').trim().toLowerCase();
const noteValide = (n) => typeof n === 'number' && n >= 0.5 && n <= 5 && Number.isInteger(n * 2);

/** Pure : un message du chat de l'extension, réduit à ce qui se lit. */
export function messagePropre(m) {
  if (!m || typeof m !== 'object') return null;
  const id = texte(m.id, 40);
  if (!id) return null;
  const de = m.de === 'moi' ? 'moi' : 'assistant';
  const b = m.brouillon && typeof m.brouillon === 'object' ? m.brouillon : null;
  const brouillon = b && texte(b.texte, 8000) ? { texte: texte(b.texte, 8000), pose: !!b.pose, site: texte(b.site, 20), a: texte(b.a, 200), objet: texte(b.objet, 300) } : null;
  const propre = {
    id, de,
    le: Number.isFinite(Number(m.le)) ? new Date(Number(m.le)).toISOString() : null,
    texte: texte(m.texte, 6000),
    fait: texte(m.fait, 400),
    brouillon,
    proposition: m.proposition ? texte(m.proposition.etat, 20) || 'ouverte' : null,
    erreur: !!m.erreur,
    note: noteValide(m.note) ? m.note : m.avis === 'bon' ? 5 : m.avis === 'mauvais' ? 1 : null,
  };
  return propre.texte || propre.fait || propre.brouillon || propre.proposition ? propre : null;
}

/** Pure : les messages déjà gardés et ceux reçus, réunis par identifiant (le chat local n'en garde que 60). */
export function reunir(avant = [], recus = []) {
  const parId = new Map(avant.map((m) => [m.id, m]));
  for (const m of recus) parId.set(m.id, { ...(parId.get(m.id) || {}), ...m });
  return [...parId.values()].sort((a, b) => String(a.le || '').localeCompare(String(b.le || ''))).slice(-MAX_MESSAGES);
}

function resume(messages) {
  const demandes = messages.filter((m) => m.de === 'moi');
  const notes = messages.map((m) => m.note).filter((n) => typeof n === 'number');
  return {
    nb: demandes.length,
    premiere: demandes[0]?.texte?.slice(0, 200) || null,
    moyenne: notes.length ? Math.round((notes.reduce((t, n) => t + n, 0) / notes.length) * 10) / 10 : null,
    notes: notes.length,
    brouillons: messages.filter((m) => m.brouillon).length,
    erreurs: messages.filter((m) => m.erreur).length,
  };
}

/** Le chat entier, envoyé par l'extension après chaque échange ; `cle` le reconnaît d'un envoi à l'autre. */
export function garder(user, { cle, mode, canal = null, titre = null, conversation_id = null, messages = [] } = {}, { maintenant = new Date() } = {}) {
  if (!user?.email) return { ok: false, error: 'Connexion requise.' };
  const id = /^[\w:.-]{4,80}$/.test(String(cle || '')) ? String(cle) : null;
  if (!id) return { ok: false, error: 'Discussion inconnue.' };
  const recus = (Array.isArray(messages) ? messages : []).slice(-MAX_MESSAGES).map(messagePropre).filter(Boolean);
  const par = bas(user.email);
  const deja = Records.filter(ENTITE, { par, cle: id })[0] || null;
  const tous = reunir(deja?.messages || [], recus);
  if (!tous.some((m) => m.de === 'moi')) return { ok: false, error: 'Rien à garder.' };
  const fiche = {
    par, cle: id, mode: MODES.includes(mode) ? mode : 'assistant', canal: texte(canal, 20),
    titre: texte(titre, 160) || deja?.titre || null, debut_le: deja?.debut_le || tous[0]?.le || maintenant.toISOString(),
    maj_le: maintenant.toISOString(), messages: tous, ...resume(tous),
    // La conversation de la page Assistant où ce chat est aussi gardé : reprise depuis l'historique, la suite s'y ajoute (11 déc. 2026).
    conversation_id: texte(conversation_id, 80) || deja?.conversation_id || null,
  };
  const r = deja ? Records.update(ENTITE, deja.id, fiche) : Records.create(ENTITE, fiche);
  if (!deja) Records.elaguer(ENTITE, PLAFOND);
  return { ok: true, id: r.id };
}

/** Pure : la liste du Suivi, la plus récente en haut, sur une période. */
export function listeDe(fiches = [], { jours = 30, maintenant = new Date(), nomDe = () => null } = {}) {
  const depuis = new Date(maintenant.getTime() - jours * 86400000).toISOString();
  return fiches
    .filter((d) => (d.maj_le || '') >= depuis && d.nb)
    .sort((a, b) => String(b.maj_le).localeCompare(String(a.maj_le)))
    .slice(0, 400)
    .map((d) => ({
      id: d.id, par: d.par, par_nom: nomDe(d.par) || null, mode: d.mode, canal: d.canal, titre: d.titre,
      debut_le: d.debut_le, maj_le: d.maj_le, nb: d.nb, premiere: d.premiere, moyenne: d.moyenne ?? null,
      notes: d.notes || 0, brouillons: d.brouillons || 0, erreurs: d.erreurs || 0,
    }));
}

const CHAMPS = ['par', 'mode', 'canal', 'titre', 'debut_le', 'maj_le', 'nb', 'premiere', 'moyenne', 'notes', 'brouillons', 'erreurs'];
export const lister = ({ jours = 30, maintenant = new Date(), nomDe } = {}) => listeDe(Records.champs(ENTITE, CHAMPS), { jours, maintenant, nomDe });

/** Une discussion, en lecture. */
export function lire(id, { nomDe = () => null } = {}) {
  const d = Records.get(ENTITE, String(id || ''));
  if (!d) return null;
  return { id: d.id, cle: d.cle || null, conversation_id: d.conversation_id || null, par: d.par, par_nom: nomDe(d.par) || null, mode: d.mode, canal: d.canal, titre: d.titre, debut_le: d.debut_le, maj_le: d.maj_le, messages: d.messages || [] };
}

// Ses propres conversations, depuis l'icône d'historique de l'extension (9 déc. 2026, Jules : « un truc pour voir les
// conversations passées, une simple icône ») : chacun ne voit que les siennes, les 90 derniers jours.
export function mesDiscussions(user, { jours = 90, maintenant = new Date() } = {}) {
  const par = bas(user?.email);
  if (!par) return [];
  return listeDe(Records.filter(ENTITE, { par }), { jours, maintenant }).slice(0, 80);
}
export function maDiscussion(id, user) {
  const d = Records.get(ENTITE, String(id || ''));
  return d && d.par === bas(user?.email) ? lire(d.id) : null;
}
