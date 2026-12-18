// Cacher des parties de l'écran à toute l'équipe (18 déc. 2026, Jules : « je dois avoir un truc de paramètres et pouvoir
// cacher les parties que je veux ; par exemple Projets en cours : je ne veux pas le supprimer, juste le cacher à tout le
// monde, à moi aussi »). Une liste d'identifiants gardée en base (Meta), lue par chaque écran ; seul un super admin la change.
// Rien n'est supprimé : une partie cachée revient d'un clic, telle qu'elle était.

import { Meta } from './db.js';

const CLE = 'parties_cachees';

// Les parties qu'on peut cacher : l'identifiant (lu par l'écran), le mot montré, le groupe.
export const PARTIES = [
  ['dashboard.projets_en_cours', 'Projets en cours (le tableau)', "Dashboard · Vue d'ensemble"],
  ['dashboard.case_projets', 'Case « Projets en cours »', "Dashboard · Vue d'ensemble"],
  ['dashboard.case_fiches', 'Case « Fiches reçues »', "Dashboard · Vue d'ensemble"],
  ['dashboard.case_presentations', 'Case « Présentations »', "Dashboard · Vue d'ensemble"],
  ['dashboard.deals', 'Les deals (kanban et tableau)', "Dashboard · Vue d'ensemble"],
  ['dashboard.nos_clients', 'Nos clients', "Dashboard · Vue d'ensemble"],
  ['clients.portefeuille', 'Portefeuille client', 'Dashboard · Mes clients'],
  ['clients.activite', 'Connecté récemment', 'Dashboard · Mes clients'],
  ['clients.nouveaux', 'Nouveaux clients', 'Dashboard · Mes clients'],
  ['clients.presentations', 'Présentations récentes', 'Dashboard · Mes clients'],
  ['clients.rendez_vous', 'Rendez-vous', 'Dashboard · Mes clients'],
  ['vue.clients', 'Menu « Clients »', 'Dashboard · Menu'],
  ['vue.agents', 'Menu « Agents »', 'Dashboard · Menu'],
  ['vue.statistiques', 'Menu « Statistiques »', 'Dashboard · Menu'],
  ['vue.ruche', 'Menu « Ruche »', 'Dashboard · Menu'],
];
const IDS = new Set(PARTIES.map(([id]) => id));

export function partiesCachees() {
  try { const l = JSON.parse(Meta.get(CLE) || '[]'); return Array.isArray(l) ? l.filter((x) => IDS.has(x)) : []; } catch { return []; }
}

/** Cache ou montre une partie ; rend la liste à jour. */
export function poserPartie(id, cachee) {
  if (!IDS.has(id)) return { ok: false, error: 'Partie inconnue.' };
  const l = new Set(partiesCachees());
  if (cachee) l.add(id); else l.delete(id);
  Meta.set(CLE, JSON.stringify([...l]));
  return { ok: true, cachees: [...l] };
}
