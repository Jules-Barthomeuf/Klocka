// Les cartes de l'onglet Détails d'une fiche (17 déc. 2026, Jules : « dans Où on en est, un + pour créer une carte ; au
// survol, une petite poubelle pour la supprimer »).
//
// Une carte, c'est un champ du tableau Twenty. Le rangement (quelles cartes dans quelle partie) est le même pour toute
// l'équipe, par tableau, gardé dans Klocka (ReglageCrm `fiche_rangement:<tableau>`). Supprimer une carte la retire du
// rangement : le champ et ses valeurs restent dans Twenty. Créer une carte crée un champ texte dans Twenty, nommé
// `carte…`, puis le range dans la partie choisie.

import { Records } from '../db.js';

const REGLAGE = 'ReglageCrm';
const cleDe = (singulier) => `fiche_rangement:${singulier}`;
const nomSur = (x) => /^[A-Za-z0-9_]{1,80}$/.test(String(x || ''));

/** Pure : un rangement propre ({ parties: [[titre, [noms]]] }), ou null s'il ne tient pas. */
export function rangementPropre(parties) {
  if (!Array.isArray(parties) || !parties.length || parties.length > 12) return null;
  const vus = new Set();
  const out = [];
  for (const p of parties) {
    if (!Array.isArray(p) || typeof p[0] !== 'string' || !Array.isArray(p[1])) return null;
    const titre = p[0].replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!titre) return null;
    const noms = p[1].filter((n) => nomSur(n) && !vus.has(n) && vus.add(n)).slice(0, 60);
    out.push([titre, noms]);
  }
  return out;
}

export function rangementFiche(singulier) {
  if (!nomSur(singulier)) return null;
  return Records.findBy(REGLAGE, 'cle', cleDe(singulier))?.parties || null;
}

/**
 * Pure : les libellés donnés aux cartes (18 déc. 2026, Jules : « on doit pouvoir tout modifier, même le nom du truc ») :
 * { nom du champ: libellé }, un libellé vide rend celui d'origine. Gardés dans Klocka avec le rangement ; le champ de
 * Twenty garde son nom.
 */
export function libellesPropres(libelles) {
  if (!libelles || typeof libelles !== 'object' || Array.isArray(libelles)) return null;
  const out = {};
  for (const [k, v] of Object.entries(libelles).slice(0, 200)) {
    const t = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (nomSur(k) && t) out[k] = t;
  }
  return out;
}

export function libellesFiche(singulier) {
  if (!nomSur(singulier)) return {};
  return Records.findBy(REGLAGE, 'cle', cleDe(singulier))?.libelles || {};
}

export function poserRangementFiche(singulier, parties, user = null, { libelles = undefined } = {}) {
  if (!nomSur(singulier)) return { ok: false, status: 400, error: 'Tableau inconnu.' };
  const r = Records.findBy(REGLAGE, 'cle', cleDe(singulier));
  const propres = parties === undefined ? r?.parties || null : rangementPropre(parties);
  if (parties !== undefined && !propres) return { ok: false, status: 400, error: 'Rangement illisible.' };
  const noms = libelles === undefined ? r?.libelles || {} : libellesPropres(libelles);
  if (!noms) return { ok: false, status: 400, error: 'Libellés illisibles.' };
  const valeur = { cle: cleDe(singulier), parties: propres, libelles: noms, maj_le: new Date().toISOString(), maj_par: user?.email || null };
  if (r) Records.update(REGLAGE, r.id, valeur); else Records.create(REGLAGE, valeur);
  return { ok: true, parties: propres, libelles: noms };
}

/** Pure : le nom technique d'une carte d'après son libellé (« Ses motivations » → carteSesMotivations), libre parmi `pris`. */
export function nomDeCarte(libelle, pris = []) {
  const mots = String(libelle || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 6);
  const base = `carte${mots.map((m) => m.charAt(0).toUpperCase() + m.slice(1).toLowerCase()).join('') || 'Libre'}`.slice(0, 60);
  const deja = new Set(pris);
  if (!deja.has(base)) return base;
  for (let i = 2; i < 100; i++) if (!deja.has(`${base}${i}`)) return `${base}${i}`;
  return `${base}${Date.now()}`;
}

/** Crée le champ texte d'une carte dans le tableau Twenty `singulier` (son vrai tableau) ; rend son nom. */
export async function creerCarte(singulier, libelle, { twenty = null } = {}) {
  const propre = String(libelle || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!propre) return { ok: false, status: 400, error: 'Donnez un nom à la carte.' };
  if (!nomSur(singulier)) return { ok: false, status: 400, error: 'Tableau inconnu.' };
  const t = twenty || await import('../twenty.js');
  const { reel, oublierSchema } = await import('./ecran.js');
  const objets = await t.objetsTwenty();
  const objet = objets.find((o) => o.nameSingular === reel(singulier));
  if (!objet) return { ok: false, status: 404, error: 'Ce tableau est introuvable dans Twenty.' };
  const pris = (objet.fields || []).map((f) => f.name);
  const name = nomDeCarte(propre, pris);
  await t.creerChamp({ objectMetadataId: objet.id, name, label: propre, type: 'TEXT', icon: 'IconNotes', description: 'Carte créée depuis la fiche de Klocka.' });
  try { oublierSchema(); } catch { /* le schéma se relira à son heure */ }
  return { ok: true, nom: name, libelle: propre };
}
