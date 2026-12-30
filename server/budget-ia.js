// Le compte de la dépense IA du jour, et la prévision du soir.
//
// Le 3 déc. 2026 au matin, Jules fixe un plafond de 15 € par jour ; l'après-midi, il le retire (« je ne veux pas de
// plafond, on va limiter au fur et à mesure avec ce qu'on fait ; mets en place le nouveau système qui consomme bien
// moins ») : rien ne coupe plus l'IA. Reste le compte : chaque consommation mesurée par llm-couts.js s'ajoute au jour
// (heure de Paris), avec la part des tâches de fond, pour la page Coûts IA.
//
// Le compte vit dans le processus et repart du journal des coûts (CoutIA) au démarrage. Il ne voit que son serveur :
// la facture Anthropic (couts-anthropic.js) voit toute l'organisation.

import db from './db.js';

/** Le jour de Paris d'un instant, en AAAA-MM-JJ. */
export const jourDeParis = (d = new Date()) => new Date(d).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

const etat = { jour: null, total: 0, fond: 0 };

// Ce que le journal a déjà compté aujourd'hui : un redémarrage ne remet pas le compteur à zéro.
function relireLeJournal(jour) {
  let total = 0;
  let fond = 0;
  try {
    const eur = 0.92; // même taux que llm-couts.js (EUR_PAR_USD), recopié pour ne pas importer en boucle
    // Les lignes des deux derniers jours, par l'index des dates (29 déc. 2026) : le journal entier figeait le serveur 1,5 s.
    const depuis = new Date(Date.now() - 2 * 86400000).toISOString();
    for (const l of db.prepare("SELECT data FROM records WHERE entity = 'CoutIA' AND updated_date >= ?").all(depuis).map((r) => JSON.parse(r.data))) {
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

/** Où en est le jour sur ce serveur : pour la page Coûts IA. */
export function etatBudget() {
  aJour();
  return { jour: etat.jour, depense: etat.total, fond: etat.fond };
}

// La prévision du soir (3 déc. 2026, Jules : « pas calculé par rapport aux 24 heures, mais par rapport à notre
// utilisation » ; « à 9 heures, on sait combien on va faire à peu près »).
//
// Une journée de Klocka ne se dépense pas d'un trait : presque rien la nuit, l'essentiel aux heures de travail. La
// forme de nos journées se lit heure par heure sur la facture (couts-anthropic.js) : pour chacun des derniers jours, la
// part de sa dépense faite avant chaque heure. Leur moyenne dit quelle part d'une journée est d'habitude passée à
// cette heure-ci ; la dépense du jour divisée par cette part donne le soir, à ce rythme.
// Trop tôt (moins d'un cinquième d'une journée habituelle passé), le rythme du jour ne dit encore rien : la prévision
// prend alors ce qui est dépensé plus ce qui reste d'une journée habituelle.
const JOUR_MINIMUM = 0.2; // une journée presque vide ne dit rien de la forme
const PART_MINIMUM_RYTHME = 0.2;
const finDeSemaine = (jour) => [0, 6].includes(new Date(`${jour}T12:00:00Z`).getUTCDay());

/**
 * Pure. La dépense prévue ce soir.
 * @param {{ depense: number, minutes: number, aujourdhui: string, passes: Array<{ jour: string, creneaux: number[] }>,
 *   pas?: number }} p  passes : la dépense de chaque jour passé par tranche de `pas` minutes ; minutes : l'heure,
 *   en minutes depuis minuit, à laquelle `depense` a été lue.
 */
export function prevoirLeSoir({ depense, minutes, aujourdhui, passes, pas = 60 }) {
  const n = Math.round((24 * 60) / pas);
  let jours = (passes || []).map((p) => ({ ...p, total: p.creneaux.reduce((s, x) => s + x, 0) })).filter((p) => p.total >= JOUR_MINIMUM);
  // Un jour de semaine se prévoit sur les jours de semaine, un samedi sur les fins de semaine, s'il y en a assez.
  const memes = jours.filter((p) => finDeSemaine(p.jour) === finDeSemaine(aujourdhui));
  if (memes.length >= 3) jours = memes;
  if (!jours.length) return { prevue: null, methode: 'aucune', jours: 0 };

  // forme[i] : la part d'une journée habituelle dépensée avant i tranches (forme[0] = 0, forme[n] = 1).
  const forme = new Array(n + 1).fill(0);
  for (const p of jours) {
    let cumul = 0;
    for (let i = 0; i < n; i += 1) {
      cumul += p.creneaux[i] || 0;
      forme[i + 1] += cumul / p.total / jours.length;
    }
  }
  const x = Math.min(Math.max(minutes, 0), 24 * 60) / pas;
  const i = Math.floor(x);
  const part = i >= n ? 1 : forme[i] + (forme[i + 1] - forme[i]) * (x - i);
  // La médiane : un jour hors norme (le 18 nov., 942 $) ne fait pas une journée habituelle.
  const tries = jours.map((p) => p.total).sort((a, b) => a - b);
  const m = Math.floor(tries.length / 2);
  const habituelle = tries.length % 2 ? tries[m] : (tries[m - 1] + tries[m]) / 2;
  const rythme = part >= PART_MINIMUM_RYTHME;
  // Ce qui reste à dépenser se répartit comme d'habitude, au niveau du jour (rythme) ou d'une journée habituelle.
  const niveau = rythme ? depense / part : habituelle;
  return { prevue: depense + (1 - part) * niveau, part, methode: rythme ? 'rythme' : 'habitude', habituelle, jours: jours.length };
}

/** Tests seulement : repart d'un compte vide. */
export function remettreAZeroPourTests() {
  etat.jour = null;
  etat.total = 0;
  etat.fond = 0;
}
