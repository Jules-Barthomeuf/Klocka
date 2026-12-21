// Le Brouillon (27 nov. 2026, Jules, après l'analyse des notes de Maxime : « je pense qu'il faut qu'on rajoute un truc
// comme ça ; test ») : une page de texte libre par personne, privée, qui se garde, comme l'onglet de notes où l'équipe
// écrit ses messages petit à petit avant de les copier. Deux gestes : « Ranger » à la place d'effacer (le passage part au
// rangement des notes libres, avec un OK), et « Copier » puis « Envoyé » (le message entre dans l'historique de la fiche).
// Ce qui est rangé quitte la page ; le dernier passage rangé se garde pour être remis.

import { Records } from '../db.js';

const ENTITE = 'BrouillonPerso';
const LIMITE = 60000;
const LIMITE_TITRE = 200;
const norm = (e) => String(e || '').trim().toLowerCase();

// Plusieurs notes par personne depuis le 21 déc. 2026 (Jules : « on clique sur Notes et ça ouvre une page avec notes
// libres ») : une fiche BrouillonPerso par note, la Note d'avant est simplement la plus ancienne. Une note supprimée garde
// son texte avec `supprimee_le`, pour « Annuler ».
const siennes = (user) => (norm(user?.email) ? Records.filter(ENTITE, { par: norm(user.email) }).filter((b) => !b.supprimee_le) : []);
const laNote = (user, id) => siennes(user).find((b) => b.id === id) || null;
const vide = (b) => !String(b.texte || '').trim() && !String(b.titre || '').trim();
const recentes = (a, b) => String(b.maj_le || '').localeCompare(String(a.maj_le || ''));
/** Sans numéro : toujours la première écrite, pour qu'un onglet ouvert avant ce jour n'écrive jamais sur une autre note. */
const sienDe = (user) => siennes(user).sort((a, b) => String(a.created_date || '').localeCompare(String(b.created_date || '')))[0] || null;
const pour = (b) => ({ id: b.id, titre: b.titre || '', texte: b.texte || '', maj_le: b.maj_le || null });

/** Une note de la personne (la première écrite sans `id`), vide s'il n'y en a pas encore. */
export function lire(user, id = null) {
  const b = (id && laNote(user, id)) || sienDe(user);
  return { id: b?.id || null, titre: b?.titre || '', texte: b?.texte || '', maj_le: b?.maj_le || null, dernier_range: b?.dernier_range || null };
}

/** Écrit la note telle quelle (la page l'enregistre une seconde après la dernière frappe). */
export function ecrire(user, { id = null, texte = '', titre, dernier_range } = {}, { maintenant = new Date() } = {}) {
  if (!user?.email) return { ok: false, error: 'Connexion requise.' };
  const b = id ? laNote(user, id) : sienDe(user);
  if (id && !b) return { ok: false, error: "Cette note n'existe plus." };
  const t = String(texte ?? '').slice(0, LIMITE);
  const patch = { texte: t, maj_le: maintenant.toISOString() };
  if (titre !== undefined) patch.titre = String(titre ?? '').slice(0, LIMITE_TITRE);
  // Ce qui vient d'être rangé, pour « Remettre » ; null l'oublie.
  if (dernier_range !== undefined) patch.dernier_range = dernier_range ? { texte: String(dernier_range.texte || '').slice(0, LIMITE), le: maintenant.toISOString(), envoye: !!dernier_range.envoye } : null;
  const r = b ? Records.update(ENTITE, b.id, patch) : Records.create(ENTITE, { par: norm(user.email), ...patch });
  return { ok: true, ...pour(r), dernier_range: r.dernier_range || null };
}

/** Les notes de la personne, la dernière écrite d'abord ; les vides ne s'affichent pas. */
export const mesNotes = (user) => siennes(user).filter((b) => !vide(b)).sort(recentes).map(pour);

/** Une note de plus. */
export function creer(user, { titre = '', texte = '' } = {}, { maintenant = new Date() } = {}) {
  if (!user?.email) return { ok: false, error: 'Connexion requise.' };
  const b = Records.create(ENTITE, { par: norm(user.email), titre: String(titre ?? '').slice(0, LIMITE_TITRE), texte: String(texte ?? '').slice(0, LIMITE), maj_le: maintenant.toISOString() });
  return { ok: true, ...pour(b) };
}

/** Retire une note à soi de la page, ou l'y remet (`remettre`). */
export function supprimer(user, id, { remettre = false, maintenant = new Date() } = {}) {
  const b = Records.filter(ENTITE, { par: norm(user?.email) }).find((x) => x.id === id);
  if (!b || !norm(user?.email)) return { ok: false, error: "Cette note n'existe plus." };
  return { ok: true, ...pour(Records.update(ENTITE, b.id, { supprimee_le: remettre ? null : maintenant.toISOString() })) };
}

/**
 * Les notes de tout le monde (1er déc. 2026, Jules : « fais en sorte que je puisse voir leurs notes, voir les notes de
 * tout le monde, ce qu'ils écrivent dessus ») : en lecture, pour qui gère les accès ; les plus récemment écrites d'abord,
 * les notes vides ou supprimées écartées. `nomDe` : le nom affiché d'un compte.
 */
export function notesDeTous({ nomDe = () => null } = {}) {
  return Records.list(ENTITE)
    .filter((b) => !b.supprimee_le && !vide(b))
    .map((b) => ({ ...pour(b), par: b.par, nom: nomDe(b.par) || b.par }))
    .sort(recentes);
}
