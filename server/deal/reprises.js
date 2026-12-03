// Deux reprises au démarrage par pièce, sur une journée (3 déc. 2026, Jules : « 10 $ par jour ») : une pièce en cours de
// lecture quand Render redémarre est relue en entier au démarrage suivant. Une pièce qui fait tomber le serveur (mémoire)
// était relue à chaque redémarrage, sans fin, sur Sonnet. Passé deux reprises en 24 heures, elle s'arrête en erreur et
// attend qu'on la relance à la main.
import { Meta } from '../db.js';

export const REPRISES_MAX = 2;
export const MESSAGE_REPRISES = 'Lecture interrompue deux fois par un redémarrage du serveur : relancez-la.';

/** Vrai si la pièce peut encore reprendre ; compte la reprise. */
export function repriseAutorisee(type, dealId, docId, { maintenant = Date.now() } = {}) {
  const cle = `reprise:${type}:${dealId}:${docId}`;
  let e = null;
  try { e = JSON.parse(Meta.get(cle) || 'null'); } catch { e = null; }
  if (!e || maintenant - (e.depuis || 0) > 86400000) e = { n: 0, depuis: maintenant };
  if (e.n >= REPRISES_MAX) return false;
  Meta.set(cle, JSON.stringify({ n: e.n + 1, depuis: e.depuis }));
  return true;
}
