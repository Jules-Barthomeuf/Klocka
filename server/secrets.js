// Secrets (21 déc. 2026, Jules : « un chat où on peut mettre ce qu'on veut comme texte, on appuie sur Entrée et on a juste
// les textes qu'on a mis, sans rien d'autre dans la carte ; ces cartes peuvent être vues par tout le monde »).
// Un texte, rien de plus : ni auteur ni heure ne sortent d'ici, et l'auteur n'est pas gardé avec le texte.
// L'entité ne passe pas par le CRUD générique (acces-entites.js), qui rendrait la date de chaque carte.

import { Records } from './db.js';

const ENTITE = 'Secret';
export const LONGUEUR_MAX = 4000;
const NOMBRE_MAX = 500;

/** Qui voit et écrit : l'équipe. Pour ouvrir aux mandataires ou aux clients, ajouter leur rôle ici et la page dans App.jsx. */
const ROLES = ['admin'];
export const aAccesSecrets = (user) => !!user && ROLES.includes(user.role);

const carte = (r) => ({ id: r.id, texte: r.texte });

/** Les cartes, la plus récente d'abord. */
export const listerSecrets = () => Records.list(ENTITE, { sort: '-created_date', limit: NOMBRE_MAX }).map(carte);

/** Ajoute une carte ; le texte est gardé tel qu'il est écrit, retours à la ligne compris. */
export function ajouterSecret(texte) {
  const t = typeof texte === 'string' ? texte.trim() : '';
  if (!t) return { ok: false, error: 'Écris quelque chose.' };
  if (t.length > LONGUEUR_MAX) return { ok: false, error: `Trop long : ${LONGUEUR_MAX} caractères au plus.` };
  return { ok: true, secret: carte(Records.create(ENTITE, { texte: t })) };
}
