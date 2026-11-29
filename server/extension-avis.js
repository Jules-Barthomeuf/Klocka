// Les pouces de l'extension (29 nov. 2026, Jules : « des petits pouces en haut ou en bas, pour savoir dans le Suivi,
// partie extension, le ratio entre bon et mauvais »). Sous chaque réponse de l'assistant de l'extension (Assistant,
// Message, le chat d'après une visio) : un avis par personne et par réponse, qu'elle peut changer ou retirer. On garde
// la demande et la réponse, pour lire ce qui n'allait pas. Le Suivi > Extension en fait le bilan.

import { Records } from './db.js';

const ENTITE = 'AvisExtension';
export const MODES = ['assistant', 'message', 'visio'];
const texte = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
const bas = (v) => String(v || '').trim().toLowerCase();

/** Un pouce posé, changé (« bon » ↔ « mauvais ») ou retiré (avis null). */
export function noter(user, { message_id, avis = null, mode, canal = null, demande = null, reponse = null } = {}, { maintenant = new Date() } = {}) {
  if (!user?.email) return { ok: false, error: 'Connexion requise.' };
  const id = texte(message_id, 120);
  if (!id) return { ok: false, error: 'Réponse inconnue.' };
  if (avis !== null && !['bon', 'mauvais'].includes(avis)) return { ok: false, error: 'Avis inconnu.' };
  const par = bas(user.email);
  const deja = Records.filter(ENTITE, { par, message_id: id })[0] || null;
  if (avis === null) {
    if (deja) Records.delete(ENTITE, deja.id);
    return { ok: true, avis: null };
  }
  const fiche = {
    par, message_id: id, avis, le: maintenant.toISOString(),
    mode: MODES.includes(mode) ? mode : 'assistant', canal: texte(canal, 40),
    demande: texte(demande, 600), reponse: texte(reponse, 1500),
  };
  const r = deja ? Records.update(ENTITE, deja.id, fiche) : Records.create(ENTITE, fiche);
  return { ok: true, avis: r.avis };
}

const ratio = (bons, mauvais) => (bons + mauvais ? Math.round((bons / (bons + mauvais)) * 100) : null);
const compter = (liste) => { const bons = liste.filter((x) => x.avis === 'bon').length; const mauvais = liste.length - bons; return { bons, mauvais, total: liste.length, ratio: ratio(bons, mauvais) }; };

/** Pure : le bilan d'une liste d'avis, sur une période. */
export function bilanDe(avis = [], { jours = 30, maintenant = new Date() } = {}) {
  const depuis = new Date(maintenant.getTime() - jours * 86400000).toISOString();
  const dans = avis.filter((x) => (x.le || '') >= depuis);
  const groupe = (cle, valeurs) => valeurs.map((v) => ({ [cle]: v, ...compter(dans.filter((x) => x[cle] === v)) })).filter((g) => g.total);
  const personnes = [...new Set(dans.map((x) => x.par))];
  // Par jour : le ratio de chaque jour, pour la courbe.
  const jourDe = (iso) => String(iso || '').slice(0, 10);
  const jours_ = [...new Set(dans.map((x) => jourDe(x.le)))].sort();
  return {
    jours, ...compter(dans),
    par_mode: groupe('mode', MODES),
    par_personne: groupe('par', personnes).sort((a, b) => b.total - a.total),
    par_jour: jours_.map((j) => ({ jour: j, ...compter(dans.filter((x) => jourDe(x.le) === j)) })),
    derniers_mauvais: dans.filter((x) => x.avis === 'mauvais').sort((a, b) => (b.le || '').localeCompare(a.le || '')).slice(0, 30)
      .map(({ le, par, mode, canal, demande, reponse }) => ({ le, par, mode, canal, demande, reponse })),
  };
}

export const bilan = ({ jours = 30, maintenant = new Date() } = {}) => bilanDe(Records.list(ENTITE), { jours, maintenant });
