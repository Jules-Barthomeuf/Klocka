// La Mémoire en cercle (17 déc. 2026, Jules : « au lieu d'un tableau, un point central avec Klocka ; autour, un premier
// cercle avec les personnes, Maxime, Jules, Nora, Coralie, Paul ; ensuite toutes les fiches associées à chaque personne ;
// ça doit être un rond, comme la ruche, mais version améliorée »).
//
// Pur : les fiches de la Mémoire (pas les annonces Equimmox, pas les fiches supprimées), rangées par personne avec la
// règle du record et des Statistiques (`quiDuBien` : le collègue d'un transfert, le titulaire de la boîte, le responsable
// d'un dossier). Ce qui ne revient à aucune des cinq va dans « Autres ». Chaque fiche part allégée : ce que le cercle et
// son panneau montrent, le reste vient au clic par /api/memoire/:id.

import { estAnnonce, jourIso } from './memoire.js';
import { quiDuBien } from './record-memoire.js';

const min = (e) => String(e || '').trim().toLowerCase();
// L'ordre dit par Jules.
export const ORDRE = ['maxime.p@klocka.immo', 'jules.b@klocka.immo', 'nora.l@klocka.immo', 'coralie.g@klocka.immo', 'paul.dz@klocka.immo'];
export const AUTRES = 'autres';

/** Pure : une fiche allégée pour le cercle. */
export function ficheCourte(b, qui) {
  return {
    id: b.id,
    qui,
    rue: b.adresse?.rue || null,
    ville: b.ville || null,
    cp: b.code_postal || null,
    loyer: b.loyer_annuel ?? null,
    prix: b.prix ?? null,
    m2: b.surface_m2 ?? null,
    locataire: [b.locataire_nom, b.locataire_activite].filter(Boolean).join(' · ') || null,
    agent: b.agent?.nom || b.agent_email || null,
    agence: b.agent?.agence || null,
    origine: b.origine || null,
    statut: b.statut || null,
    recu: jourIso(b.recu_le) || String(b.created_date || '').slice(0, 10) || null,
    url: b.fiche?.url || null,
    deal_id: b.deal_id || null,
    pris_par: b.pris_par || null,
  };
}

/**
 * Pure : `{ personnes: [{ email, prenom, photo, n }], fiches: [...] }`. `equipe` : [{ email, prenom, photo }] des cinq,
 * dans l'ordre voulu ; `ctx` : ce que `quiDuBien` lit (mails, dossiers).
 */
export function cercleMemoire(biens = [], { equipe = [], ctx = {} } = {}) {
  const connus = new Set(equipe.map((p) => min(p.email)));
  const fiches = [];
  for (const b of biens) {
    if (b.supprime_le || estAnnonce(b)) continue;
    const q = min(quiDuBien(b, ctx));
    fiches.push(ficheCourte(b, connus.has(q) ? q : AUTRES));
  }
  // La plus récente d'abord : au plus près de la personne sur le cercle.
  fiches.sort((a, b) => String(b.recu || '').localeCompare(String(a.recu || '')));
  const compte = new Map();
  for (const f of fiches) compte.set(f.qui, (compte.get(f.qui) || 0) + 1);
  const personnes = equipe.map((p) => ({ email: min(p.email), prenom: p.prenom, photo: p.photo || null, n: compte.get(min(p.email)) || 0 }));
  if (compte.get(AUTRES)) personnes.push({ email: AUTRES, prenom: 'Autres', photo: null, n: compte.get(AUTRES) });
  return { personnes, fiches };
}
