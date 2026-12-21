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
  ['dashboard.deals', "Les deals à sauver aujourd'hui", "Dashboard · Vue d'ensemble"],
  ['dashboard.nos_clients', 'Nos clients', "Dashboard · Vue d'ensemble"],
  ['clients.portefeuille', 'Portefeuille client', 'Dashboard · Mes clients'],
  ['clients.activite', 'Connecté récemment', 'Dashboard · Mes clients'],
  ['clients.nouveaux', 'Nouveaux clients', 'Dashboard · Mes clients'],
  ['clients.presentations', 'Présentations récentes', 'Dashboard · Mes clients'],
  ['clients.rendez_vous', 'Rendez-vous', 'Dashboard · Mes clients'],
  ['vue.transactions', 'Menu « Transactions »', 'Dashboard · Menu'],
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

// L'accès aux vues par personne (19 déc. 2026, Jules : « dans les réglages du Dashboard, je puisse mettre l'accès ou pas aux
// différentes personnes », pour Paul AI). Une liste d'adresses par vue, gardée en base (Meta) ; tant qu'elle n'a jamais été
// posée, seuls Paul et les super admins y ont accès. Un super admin y a toujours accès (Jules ne peut pas s'enfermer dehors).
const CLE_ACCES = 'acces_vues';
export const VUES_ACCES = [['paul', 'Paul AI']];
const VUES_IDS = new Set(VUES_ACCES.map(([id]) => id));

export function accesVues() {
  try { const o = JSON.parse(Meta.get(CLE_ACCES) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch { return {}; }
}

const norme = (e) => String(e || '').trim().toLowerCase();

/** La personne a-t-elle accès à la vue ? `superAdmin` et `parDefaut` viennent de l'appelant (pas de dépendance ici). */
export function aAcces(user, vue, { superAdmin = false, parDefaut = () => false } = {}) {
  if (!user || !VUES_IDS.has(vue)) return false;
  if (superAdmin) return true;
  const liste = accesVues()[vue];
  return Array.isArray(liste) ? liste.map(norme).includes(norme(user.email)) : !!parDefaut(user);
}

/** Donne ou retire l'accès d'une personne à une vue ; `depart` : la liste à prendre si rien n'a encore été posé. */
export function poserAcces(vue, email, oui, { depart = [] } = {}) {
  if (!VUES_IDS.has(vue)) return { ok: false, error: 'Vue inconnue.' };
  const e = norme(email);
  if (!e.includes('@')) return { ok: false, error: 'Adresse invalide.' };
  const tout = accesVues();
  const l = new Set((Array.isArray(tout[vue]) ? tout[vue] : depart).map(norme));
  if (oui) l.add(e); else l.delete(e);
  tout[vue] = [...l];
  Meta.set(CLE_ACCES, JSON.stringify(tout));
  return { ok: true, acces_vues: tout };
}
