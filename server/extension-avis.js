// Les notes de l'extension. D'abord des pouces (29 nov. 2026, Jules : « pour savoir, dans le Suivi, partie extension, le
// ratio entre bon et mauvais »), puis cinq étoiles, demi-étoiles comprises (1er déc. 2026, Jules : « plusieurs étoiles,
// on peut mettre des demies aussi ; le but, c'est qu'il ait de plus en plus de bonnes notes »). Sous chaque réponse de
// l'assistant de l'extension (Assistant, Message, le chat d'après une visio) : une note par personne et par réponse,
// qu'elle peut changer ou retirer. On garde la demande et la réponse, pour lire ce qui n'allait pas. Le Suivi > Extension
// en fait le bilan : la note moyenne, sa marche semaine après semaine, et les notes basses à corriger.

import { Records } from './db.js';

const ENTITE = 'AvisExtension';
export const MODES = ['assistant', 'message', 'visio'];
// Une bonne note : 4 étoiles ou plus ; une note basse, à lire pour corriger : 2,5 ou moins.
export const BONNE = 4;
export const BASSE = 2.5;
const texte = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const bas = (v) => String(v || '').trim().toLowerCase();

/** La note d'une fiche : ses étoiles, ou son ancien pouce (en haut 5, en bas 1). */
export const noteDe = (x) => (typeof x?.note === 'number' ? x.note : x?.avis === 'bon' ? 5 : x?.avis === 'mauvais' ? 1 : null);
const noteValide = (n) => typeof n === 'number' && n >= 0.5 && n <= 5 && Number.isInteger(n * 2);

/** Une note posée, changée ou retirée (note null). L'ancien pouce (avis « bon » ou « mauvais ») vaut 5 ou 1. */
export function noter(user, { message_id, note, avis = null, mode, canal = null, demande = null, reponse = null } = {}, { maintenant = new Date() } = {}) {
  if (!user?.email) return { ok: false, error: 'Connexion requise.' };
  const id = texte(message_id, 120);
  if (!id) return { ok: false, error: 'Réponse inconnue.' };
  if (avis !== null && !['bon', 'mauvais'].includes(avis)) return { ok: false, error: 'Avis inconnu.' };
  const n = note === undefined || note === null ? (avis ? noteDe({ avis }) : null) : Number(note);
  if (n !== null && !noteValide(n)) return { ok: false, error: 'Une note va de une demi-étoile à cinq étoiles.' };
  const par = bas(user.email);
  const deja = Records.filter(ENTITE, { par, message_id: id })[0] || null;
  if (n === null) {
    if (deja) Records.delete(ENTITE, deja.id);
    return { ok: true, note: null };
  }
  const fiche = {
    par, message_id: id, note: n, avis: null, le: maintenant.toISOString(),
    mode: MODES.includes(mode) ? mode : 'assistant', canal: texte(canal, 40),
    demande: texte(demande, 600), reponse: texte(reponse, 1500),
  };
  const r = deja ? Records.update(ENTITE, deja.id, fiche) : Records.create(ENTITE, fiche);
  return { ok: true, note: r.note };
}

const arrondi = (v) => Math.round(v * 10) / 10;
function compter(liste) {
  const notes = liste.map(noteDe).filter((n) => n !== null);
  const bonnes = notes.filter((n) => n >= BONNE).length;
  return {
    total: notes.length,
    moyenne: notes.length ? arrondi(notes.reduce((t, n) => t + n, 0) / notes.length) : null,
    bonnes, basses: notes.filter((n) => n <= BASSE).length,
    part_bonnes: notes.length ? Math.round((bonnes / notes.length) * 100) : null,
  };
}

/** Le lundi de la semaine d'une date ISO (AAAA-MM-JJ). */
function lundiDe(iso) {
  const d = new Date(`${String(iso).slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Pure : le bilan d'une liste de notes, sur une période. */
export function bilanDe(avis = [], { jours = 30, maintenant = new Date() } = {}) {
  const depuis = new Date(maintenant.getTime() - jours * 86400000).toISOString();
  const dans = avis.filter((x) => (x.le || '') >= depuis && noteDe(x) !== null);
  const groupe = (cle, valeurs) => valeurs.map((v) => ({ [cle]: v, ...compter(dans.filter((x) => x[cle] === v)) })).filter((g) => g.total);
  const personnes = [...new Set(dans.map((x) => x.par))];
  // Par semaine : la note moyenne de chaque semaine, pour voir si elle monte.
  const semaines = [...new Set(dans.map((x) => lundiDe(x.le)))].sort();
  return {
    jours, ...compter(dans),
    par_mode: groupe('mode', MODES),
    par_personne: groupe('par', personnes).sort((a, b) => b.total - a.total),
    par_semaine: semaines.map((s) => ({ semaine: s, ...compter(dans.filter((x) => lundiDe(x.le) === s)) })),
    dernieres_basses: dans.filter((x) => noteDe(x) <= BASSE).sort((a, b) => (b.le || '').localeCompare(a.le || '')).slice(0, 30)
      .map((x) => ({ le: x.le, par: x.par, note: noteDe(x), mode: x.mode, canal: x.canal, demande: x.demande, reponse: x.reponse })),
  };
}

export const bilan = ({ jours = 30, maintenant = new Date() } = {}) => bilanDe(Records.list(ENTITE), { jours, maintenant });
