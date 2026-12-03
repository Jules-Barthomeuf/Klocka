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

const etat = { jour: null, total: 0, fond: 0, prevenu: new Set(), facture: null };

// Le plafond sur la facture (3 déc. 2026, Jules : 13,40 $ sur la facture à 13 h 48, quand le compteur de Render n'en
// voyait qu'une part) : la dépense du jour lue sur la facture Anthropic (toute l'organisation : Render et le poste),
// relue toutes les quinze minutes par couts-anthropic.js. Le plafond coupe sur le plus haut du compteur et de la
// facture. La facture compte au jour UTC : entre minuit et une heure à Paris, elle parle encore de la veille et ne
// compte pas. BUDGET_IA_FACTURE=0 la débranche.
/** La dépense de la facture pour un jour UTC, en euros. */
export function poserFacture({ jour, euros: montant, le = new Date().toISOString() } = {}) {
  if (!jour || !Number.isFinite(Number(montant))) return;
  etat.facture = { jour, euros: Number(montant), le };
}
function factureDuJour(maintenant = new Date()) {
  if (process.env.BUDGET_IA_FACTURE === '0' || !etat.facture) return 0;
  return etat.facture.jour === jourDeParis(maintenant) ? etat.facture.euros : 0;
}
const depenseDuJour = () => Math.max(etat.total, factureDuJour());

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
  const depense = depenseDuJour();
  if (depense >= jour) {
    prevenir('jour', `[budget ia] plafond du jour atteint : ${euros(depense)} sur ${euros(jour)}${depense > etat.total ? ' (facture Anthropic)' : ''}, plus rien ne part avant minuit.`);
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
  const facture = factureDuJour();
  return { jour: etat.jour, depense: depenseDuJour(), compteur: etat.total, facture: facture || null, facture_le: facture ? etat.facture.le : null, fond: etat.fond, plafond: plafondJour(), plafond_fond: plafondFond() };
}

// La prévision du soir (3 déc. 2026, Jules : « pas calculé par rapport aux 24 heures, mais par rapport à notre
// utilisation » ; « à 9 heures, on sait combien on va faire à peu près »).
//
// Une journée de Klocka ne se dépense pas d'un trait : presque rien la nuit, l'essentiel aux heures de travail. La
// forme de nos journées se lit dans le journal des coûts : pour chacun des derniers jours, la part de sa dépense
// faite avant chaque heure. Leur moyenne dit quelle part d'une journée est d'habitude passée à cette heure-ci ; la
// dépense du jour divisée par cette part donne le soir, à ce rythme. Seule la forme compte : le journal ne comptait
// pas les recherches web avant le 3 déc., la forme des journées n'en change guère.
// Trop tôt (moins d'un cinquième d'une journée habituelle passé), le rythme du jour ne dit encore rien : la prévision
// prend alors ce qui est dépensé plus ce qui reste d'une journée habituelle.
const CRENEAU_MIN = 10;
const CRENEAUX = (24 * 60) / CRENEAU_MIN;
const JOURS_DE_FORME = 14;
const JOUR_MINIMUM_EUR = 0.2; // une journée presque vide ne dit rien de la forme
const PART_MINIMUM_RYTHME = 0.2;

const FORMAT_HEURE = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Les minutes passées depuis minuit, heure de Paris. */
export function minutesDeParis(d = new Date()) {
  const p = FORMAT_HEURE.formatToParts(new Date(d));
  return Number(p.find((x) => x.type === 'hour')?.value || 0) * 60 + Number(p.find((x) => x.type === 'minute')?.value || 0);
}
const finDeSemaine = (jour) => [0, 6].includes(new Date(`${jour}T12:00:00Z`).getUTCDay());
const heure = (min) => `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`;

/**
 * Pure. La dépense prévue ce soir.
 * @param {{ depense: number, minutes: number, plafond: number, aujourdhui: string,
 *   passes: Array<{ jour: string, creneaux: number[] }>, pas?: number }} p  passes : la dépense de chaque jour passé
 *   par tranche de `pas` minutes (dix par défaut, heure de Paris ; une heure pour la facture Anthropic, en UTC).
 */
export function prevoirLeSoir({ depense, minutes, plafond = Infinity, aujourdhui, passes, pas = CRENEAU_MIN }) {
  const n = Math.round((24 * 60) / pas);
  let jours = (passes || []).map((p) => ({ ...p, total: p.creneaux.reduce((s, x) => s + x, 0) })).filter((p) => p.total >= JOUR_MINIMUM_EUR);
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
  const partA = (min) => {
    const x = Math.min(Math.max(min, 0), 24 * 60) / pas;
    const i = Math.floor(x);
    return i >= n ? 1 : forme[i] + (forme[i + 1] - forme[i]) * (x - i);
  };
  const part = partA(minutes);
  // La médiane : un jour hors norme (le 18 nov., 410 €) ne fait pas une journée habituelle.
  const tries = jours.map((p) => p.total).sort((a, b) => a - b);
  const m = Math.floor(tries.length / 2);
  const habituelle = tries.length % 2 ? tries[m] : (tries[m - 1] + tries[m]) / 2;
  const rythme = part >= PART_MINIMUM_RYTHME;
  // Ce qui reste à dépenser se répartit comme d'habitude, au niveau du jour (rythme) ou d'une journée habituelle.
  const niveau = rythme ? depense / part : habituelle;
  const prevue = depense + (1 - part) * niveau;

  // L'heure où le plafond coupera, si la prévision le dépasse.
  let plafond_vers = null;
  if (depense >= plafond) plafond_vers = 'atteint';
  else if (prevue > plafond) {
    for (let min = Math.ceil(minutes / CRENEAU_MIN) * CRENEAU_MIN; min <= 24 * 60; min += CRENEAU_MIN) {
      if (depense + (partA(min) - part) * niveau >= plafond) { plafond_vers = heure(Math.min(min, 23 * 60 + 59)); break; }
    }
  }
  return { prevue, part, methode: rythme ? 'rythme' : 'habitude', habituelle, jours: jours.length, plafond_vers };
}

/** La prévision de ce serveur, d'après son journal des coûts : la même dépense que le compteur du plafond. */
export function previsionDuJour(maintenant = new Date()) {
  aJour(maintenant);
  const aujourdhui = jourDeParis(maintenant);
  const depuis = new Date(maintenant.getTime() - (JOURS_DE_FORME + 1) * 86400000).toISOString();
  const passes = new Map();
  try {
    const eur = 0.92;
    for (const l of Records.champs('CoutIA', ['le', 'cout'])) {
      if (!l.le || l.le < depuis) continue;
      const jour = jourDeParis(l.le);
      if (jour === aujourdhui) continue;
      if (!passes.has(jour)) passes.set(jour, new Array(CRENEAUX).fill(0));
      passes.get(jour)[Math.min(CRENEAUX - 1, Math.floor(minutesDeParis(l.le) / CRENEAU_MIN))] += (Number(l.cout) || 0) * eur;
    }
  } catch (e) {
    console.warn('[budget ia] prévision illisible :', e?.message || e);
  }
  return prevoirLeSoir({
    depense: depenseDuJour(),
    minutes: minutesDeParis(maintenant),
    plafond: plafondJour(),
    aujourdhui,
    passes: [...passes.entries()].map(([jour, creneaux]) => ({ jour, creneaux })),
  });
}

/** Tests seulement : repart d'un compte vide. */
export function remettreAZeroPourTests() {
  etat.jour = null;
  etat.total = 0;
  etat.fond = 0;
  etat.prevenu = new Set();
  etat.facture = null;
}
