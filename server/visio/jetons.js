// Les jetons d'écoute du mode visio (28 nov. 2026). Dans Google Meet ou Teams, l'extension n'a pas le cookie de session
// de Klocka pour ouvrir le relais de transcription (server/ecoute-temps-reel.js) : son fond demande un jeton par une
// requête ordinaire (avec la session), puis ouvre la connexion avec lui. Un jeton vaut dix minutes, pour une personne de
// l'équipe ; il sert aux deux voix (Paul, le client) et aux reconnexions de la même visio. Gardé en mémoire seulement.

import crypto from 'node:crypto';

const DUREE_MS = 10 * 60 * 1000;
const jetons = new Map(); // jeton -> { email, role, expire }

function nettoyer(maintenant = Date.now()) {
  for (const [j, v] of jetons) if (v.expire <= maintenant) jetons.delete(j);
}

/** Un jeton neuf pour cette personne de l'équipe. */
export function donnerJeton(user, { maintenant = Date.now() } = {}) {
  nettoyer(maintenant);
  const jeton = crypto.randomBytes(24).toString('base64url');
  jetons.set(jeton, { email: user?.email || null, role: user?.role || null, expire: maintenant + DUREE_MS });
  return { jeton, expire: new Date(maintenant + DUREE_MS).toISOString() };
}

/** La personne derrière un jeton encore valable, ou null. */
export function personneDuJeton(jeton, { maintenant = Date.now() } = {}) {
  const v = jetons.get(String(jeton || ''));
  if (!v || v.expire <= maintenant) return null;
  return { email: v.email, role: v.role };
}
