// Le plafond de dépense IA, par jour (3 déc. 2026, Jules : « 15 € par jour max, pour toute l'application »).
//
// Le 18 novembre, la construction des listes Apollo a dépensé 410 € en une journée (2 000 recherches web
// sans limite, 90 000 jetons par appel). Rien ne l'arrêtait. Désormais, chaque appel au modèle passe par
// `verifierBudget` avant de partir, et chaque consommation est ajoutée au compte du jour.
//
// Deux paliers :
//   - le fond (veille, traitements en masse, tout ce qui part sans personne derrière l'écran) s'arrête à
//     BUDGET_IA_FOND_EUR (10 € par défaut) ;
//   - les demandes d'une personne connectée continuent jusqu'à BUDGET_IA_JOUR_EUR (15 € par défaut), puis
//     tout s'arrête jusqu'à minuit, heure de Paris.
// Le dépassement possible est d'un appel : on ne connaît le prix d'un appel qu'une fois rendu.
//
// Le compte vit dans le processus et repart du journal des coûts (CoutIA) au démarrage. Il ne voit que son
// serveur : le poste de Jules et Render ont chacun le leur. La limite de dépense du workspace, dans la
// Console Anthropic, reste le filet commun.

import { Records } from './db.js';

const nombre = (v, defaut) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : defaut;
};
export const plafondJour = () => nombre(process.env.BUDGET_IA_JOUR_EUR, 15);
export const plafondFond = () => Math.min(nombre(process.env.BUDGET_IA_FOND_EUR, 10), plafondJour());

/** Le jour de Paris d'un instant, en AAAA-MM-JJ. */
export const jourDeParis = (d = new Date()) => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

const etat = { jour: null, total: 0, fond: 0, prevenu: new Set() };

// Ce que le journal a déjà compté aujourd'hui : un redémarrage ne remet pas le compteur à zéro.
function relireLeJournal(jour) {
  let total = 0;
  let fond = 0;
  try {
    const eur = 0.92; // même taux que llm-couts.js (EUR_PAR_USD), recopié pour ne pas importer en boucle
    for (const l of Records.champs('CoutIA', ['le', 'cout', 'par'])) {
      if (!l.le || jourDeParis(l.le) !== jour) continue;
      const e = (Number(l.cout) || 0) * eur;
      total += e;
      if (!l.par) fond += e;
    }
  } catch (e) {
    console.warn('[budget ia] journal illisible :', e?.message || e);
  }
  return { total, fond };
}

function aJour(maintenant = new Date()) {
  const jour = jourDeParis(maintenant);
  if (etat.jour === jour) return;
  const premierPassage = etat.jour === null;
  etat.jour = jour;
  etat.prevenu = new Set();
  // Au démarrage, le journal ; à minuit, zéro (le journal du nouveau jour est vide).
  const relu = premierPassage && !process.env.NODE_TEST_CONTEXT ? relireLeJournal(jour) : { total: 0, fond: 0 };
  etat.total = relu.total;
  etat.fond = relu.fond;
}

/** Ajoute une consommation, en euros, au compte du jour. */
export function ajouterDepense(euros, { fond = false } = {}) {
  aJour();
  const e = Number(euros) || 0;
  if (e <= 0) return;
  etat.total += e;
  if (fond) etat.fond += e;
}

export class ErreurBudget extends Error {
  constructor(message, details = {}) { super(message); this.name = 'ErreurBudget'; this.budget = true; Object.assign(this, details); }
}

const euros = (n) => `${n.toFixed(2).replace('.', ',')} €`;

/**
 * Lève une ErreurBudget si le plafond du jour est atteint : avant tout appel au modèle.
 * @param {{fond?: boolean}} opts  fond : personne n'attend la réponse (veille, traitement en masse)
 */
export function verifierBudget({ fond = false } = {}) {
  aJour();
  const jour = plafondJour();
  if (etat.total >= jour) {
    prevenir('jour', `[budget ia] plafond du jour atteint : ${euros(etat.total)} sur ${euros(jour)}, plus rien ne part avant minuit.`);
    throw new ErreurBudget(`Le budget IA du jour est atteint (${euros(jour)}). L'IA reprend à minuit.`, { palier: 'jour' });
  }
  if (fond && etat.fond >= plafondFond()) {
    prevenir('fond', `[budget ia] plafond du fond atteint : ${euros(etat.fond)} sur ${euros(plafondFond())}, la veille et les traitements en masse attendent minuit.`);
    throw new ErreurBudget(`Le budget IA des tâches de fond est atteint (${euros(plafondFond())}). Elles reprennent à minuit.`, { palier: 'fond' });
  }
}

function prevenir(palier, message) {
  if (etat.prevenu.has(palier)) return;
  etat.prevenu.add(palier);
  console.warn(message);
}

/** Où en est le jour : pour un écran ou l'état de la plateforme. */
export function etatBudget() {
  aJour();
  return { jour: etat.jour, depense: etat.total, fond: etat.fond, plafond: plafondJour(), plafond_fond: plafondFond() };
}

/** Tests seulement : repart d'un compte vide. */
export function remettreAZeroPourTests() {
  etat.jour = null;
  etat.total = 0;
  etat.fond = 0;
  etat.prevenu = new Set();
}
