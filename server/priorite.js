// Les personnes d'abord (18 déc. 2026, Jules : « tout en dessous d'une seconde, vraiment pas du tout lent »).
//
// Le serveur n'a qu'un fil. Les tâches de fond (prix de l'Off-market, lectures par lots, réparation des listes d'agences)
// rendaient déjà la main entre deux lots, mais la reprenaient aussitôt : une page qui demande vingt lectures attendait un
// lot de fond entre chacune. Mesuré en local, sous les tâches de fond : le Dashboard en 6 s, le CRM en 12 s, au lieu de
// 1,5 s au calme.
// Désormais une tâche de fond qui cède (`ceder()`) attend qu'aucune requête ouverte depuis moins de RECENTE_MS ne soit en
// cours, au plus `max` ms par lot : elle avance quand même, juste après les personnes. Le code appelé depuis une requête
// (une lecture par lots pour une page) ne s'attend jamais lui-même : il rend seulement la main, comme avant.

import { AsyncLocalStorage } from 'node:async_hooks';

const dansRequete = new AsyncLocalStorage();
const enCours = new Map(); // numéro → début (ms)
let numero = 0;
// Une requête plus longue (flux, appel au modèle) ne bloque plus le fond au-delà.
const RECENTE_MS = 8000;

/** Middleware : compte les requêtes en cours et marque leur code comme « servant quelqu'un ». */
export function suivreRequetes(req, res, next) {
  const id = ++numero;
  enCours.set(id, Date.now());
  const fin = () => enCours.delete(id);
  res.on('finish', fin);
  res.on('close', fin);
  dansRequete.run(true, next);
}

/** Pure sur son état : une requête récente est-elle en cours ? Oublie celles qui ne se sont jamais fermées. */
export function occupe(maintenant = Date.now()) {
  let oui = false;
  for (const [id, debut] of enCours) {
    const age = maintenant - debut;
    if (age > 10 * 60_000) enCours.delete(id);
    else if (age < RECENTE_MS) oui = true;
  }
  return oui;
}

/** Rend la main ; hors d'une requête, attend aussi que les requêtes en cours soient servies (au plus `max` ms). */
export async function ceder({ max = 2000 } = {}) {
  await new Promise((r) => setImmediate(r));
  if (dansRequete.getStore()) return;
  const debut = Date.now();
  while (occupe() && Date.now() - debut < max) await new Promise((r) => setTimeout(r, 15));
}
