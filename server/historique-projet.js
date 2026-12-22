// L'historique des modifications d'un projet (22 déc. 2026, Nora, oui de Jules : « qui a changé le loyer ou le prix,
// quand ») : chaque changement du prix, du loyer, de l'apport et des dates du bail, avec qui, quand, avant et après.
// Noté pour tous les projets, à chaque enregistrement par la route des entités (PUT /api/entities/Project/:id), à part
// des corrections (corrections-projet.js) : rien ne s'en apprend, rien ne s'y déclenche. Sans IA. Lu par l'équipe seule,
// depuis le bouton « Historique » du projet (GET /api/projets/:id/historique).

import { Records } from './db.js';

export const ENTITE = 'HistoriqueProjet';
const FUSION_MS = 15 * 60000;

/** Les champs suivis et leur nom ; `genre` dit comment montrer la valeur. */
export const CHAMPS_SUIVIS = {
  sim_prix_bien_fai: { libelle: 'Prix FAI', genre: 'euros' },
  sim_prix_bien_negocie: { libelle: 'Prix négocié', genre: 'euros' },
  prix_acquisition: { libelle: "Prix d'acquisition", genre: 'euros' },
  loyer_annuel_ht: { libelle: 'Loyer annuel', genre: 'euros' },
  sim_loyer_initial_ht: { libelle: 'Loyer (simulateur)', genre: 'euros' },
  sim_apport: { libelle: 'Apport', genre: 'euros' },
  bail_date_debut: { libelle: 'Début du bail', genre: 'date' },
  echeance_bail: { libelle: 'Échéance du bail', genre: 'date' },
  bail_date_echeance: { libelle: 'Échéance du bail', genre: 'date' },
  'valeurs_forcees.prix_revient': { libelle: 'Prix de revient (forcé)', genre: 'euros' },
};

const simple = (v) => (v == null || v === '' ? null : typeof v === 'object' ? (v.valeur ?? null) : v);
const meme = (a, b) => String(simple(a) ?? '').trim() === String(simple(b) ?? '').trim();
const lireChamp = (obj, champ) => champ.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

/** Pure : les changements suivis entre l'avant et le patch ({ champ, avant, apres }). Un champ absent du patch ne bouge pas. */
export function changementsSuivis(avant = {}, patch = {}) {
  const liste = [];
  for (const champ of Object.keys(CHAMPS_SUIVIS)) {
    const tete = champ.split('.')[0];
    if (!(tete in (patch || {}))) continue;
    const apres = lireChamp(patch, champ);
    if (apres === undefined) continue;
    const a = lireChamp(avant, champ);
    if (!meme(a, apres)) liste.push({ champ, avant: simple(a), apres: simple(apres) });
  }
  return liste;
}

/**
 * Note les changements d'un enregistrement. La saisie au fil des touches se fond en un changement : même projet, même
 * champ, même personne, moins de quinze minutes ; revenu à la valeur de départ, il n'apparaît plus (filtré à la lecture).
 */
export function noterHistorique(avant, patch, par, { maintenant = Date.now() } = {}) {
  if (!avant?.id || !patch || typeof patch !== 'object') return [];
  const notes = [];
  for (const c of changementsSuivis(avant, patch)) {
    const recent = Records.filter(ENTITE, { project_id: avant.id, champ: c.champ, par: par || null })
      .find((x) => maintenant - Date.parse(x.maj_le || x.le) < FUSION_MS);
    const le = new Date(maintenant).toISOString();
    notes.push(recent
      ? Records.update(ENTITE, recent.id, { apres: c.apres, maj_le: le })
      : Records.create(ENTITE, { project_id: avant.id, champ: c.champ, libelle: CHAMPS_SUIVIS[c.champ].libelle, genre: CHAMPS_SUIVIS[c.champ].genre, avant: c.avant, apres: c.apres, par: par || null, le }));
  }
  return notes;
}

/** Pure : les lignes à montrer, la plus récente d'abord ; sans celles revenues à leur valeur de départ. */
export function lignesHistorique(notes = []) {
  return notes
    .filter((n) => !meme(n.avant, n.apres))
    .map((n) => ({ id: n.id, champ: n.champ, libelle: n.libelle, genre: n.genre, avant: n.avant, apres: n.apres, par: n.par, le: n.maj_le || n.le }))
    .sort((a, b) => String(b.le).localeCompare(String(a.le)));
}

/** L'historique d'un projet, avec le nom de qui a changé (sinon son adresse). */
export function historiqueDe(projetId) {
  const noms = new Map();
  const nom = (email) => {
    if (!email) return 'Inconnu';
    if (!noms.has(email)) noms.set(email, Records.findBy('User', 'email', email)?.full_name || email);
    return noms.get(email);
  };
  return lignesHistorique(Records.filter(ENTITE, { project_id: projetId })).map((l) => ({ ...l, qui: nom(l.par) }));
}
