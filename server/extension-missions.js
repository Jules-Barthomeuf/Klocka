// Les missions de l'extension (8 déc. 2026, Jules : « pour tout ça, Klocka prend le contrôle, on voit exactement comment il
// clique dans chaque écran, et ensuite ça met une réponse dans l'extension »). L'assistant de l'extension comprend la demande
// et pose ici ce qu'il y a à faire (un plan) ; l'extension ouvre Klocka sur `?mission=` ; le pilote (src/lib/pilote-*.js)
// prend le plan une seule fois et travaille à l'écran. La réponse revient à l'extension par la page (relais.js), pas par ici.
// En mémoire, une heure, pour la personne qui l'a lancée seulement.

import { randomBytes } from 'crypto';

const MISSIONS = new Map();
const DUREE = 60 * 60 * 1000;
const moi = (user) => String(user?.email || '').toLowerCase();

/** Pose une mission ; rend son identifiant. `prive` : ce que seul le serveur garde (les pièces d'un mail). */
export function creerMission(user, plan, prive = null) {
  for (const [k, m] of MISSIONS) if (Date.now() - m.le > DUREE) MISSIONS.delete(k);
  const id = randomBytes(9).toString('hex');
  MISSIONS.set(id, { par: moi(user), le: Date.now(), plan: { ...plan, mission_id: id }, prive, prise: false });
  return id;
}

const lire = (id, user) => { const m = MISSIONS.get(String(id || '')); return m && m.par === moi(user) && Date.now() - m.le <= DUREE ? m : null; };

/** Le plan, une seule fois : une page rechargée ne rejoue pas la mission. */
export function prendreMission(id, user) {
  const m = lire(id, user);
  if (!m || m.prise) return null;
  m.prise = true;
  return m.plan;
}

/** Ce que le serveur garde d'une mission prise (les fichiers à donner à la page, le mail à lier). */
export const priveDe = (id, user) => { const m = lire(id, user); return m?.prise ? m.prive : null; };
