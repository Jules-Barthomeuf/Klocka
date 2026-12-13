// Le calcul de l'objectif de commissions (13 déc. 2026, Jules : « je veux voir le breakdown de chaque deal, pour bien
// comprendre combien ça fait ; ceux en transaction ne vont pas tous au bout, prends les pourcentages qui vont au bout ;
// dis-nous combien de fois on a été seul, leader ou co-leader, préconise ces parts, et si on les change, le calcul
// change »). Pur, sans base ni réseau : le serveur (objectifs.js, monObjectif) et l'écran (DashboardEquipe.jsx) le lisent
// tous les deux, pour que l'écran recalcule à chaque clic sans relire Twenty.
//
// Le calcul, en trois temps :
//   1. Projet par projet. Il reste à gagner : l'objectif, moins les primes déjà touchées depuis qu'il est posé (projets
//      allés au bout). On aligne les projets qui doivent aller au bout : d'abord ceux déjà en transaction, avec leur
//      vraie prime, puis les suivants, chacun avec un rôle (seul, leader, co-leader) selon les parts choisies et la prime
//      du barème à son rang (le palier du 6e projet). On s'arrête quand le cumul atteint ce qui reste à gagner.
//   2. Combien en transaction. Tous ne vont pas au bout : la part qui y va se mesure dans Twenty (finalisés ÷ finalisés
//      et arrêtés, comme « vont à l'acte après la LOI » du Dashboard). Il faut donc projets au bout ÷ cette part en
//      transaction ; on retire ceux qui y sont déjà : le reste est à mettre en transaction.
//   3. En amont. Les projets présentés (part des présentés qui passe en transaction, mesurée dans Twenty), puis les
//      dossiers pré-analysés et les fiches reçues (moyennes de l'équipe). Par semaine : sur les semaines jusqu'à
//      l'échéance.

import { PRIMES } from './primes.js';

export const ROLES = [
  ['seul', 'Seul'],
  ['leader', 'Leader'],
  ['coleader', 'Co-leader'],
];
const CLES = ROLES.map(([k]) => k);

/** La prime d'un projet selon son rôle et son rang (1 = le premier de la personne). */
export const primeDuRang = (role, rang) => PRIMES[role][rang >= PRIMES.palier ? 1 : 0];

/** Un rythme par semaine, arrondi au-dessus : à l'unité dès 10, au dixième dessous (0,5 plutôt que 1). */
export const rythme = (x) => (x >= 10 ? Math.ceil(x) : Math.ceil(Math.round(x * 1000) / 100) / 10);

/**
 * Les parts de chaque rôle, en pourcentages entiers par dizaines qui font 100, tirées de l'historique : `compte` =
 * { seul, leader, coleader } (le nombre de projets du Suivi où la personne a eu ce rôle). Sans historique : tout seul.
 */
export function partsDeLHistorique(compte = {}) {
  const total = CLES.reduce((t, k) => t + (compte[k] || 0), 0);
  if (!total) return { seul: 100, leader: 0, coleader: 0 };
  // Au plus près, par dizaines, la plus grande part prend l'arrondi qui manque.
  const parts = Object.fromEntries(CLES.map((k) => [k, Math.round(((compte[k] || 0) / total) * 10) * 10]));
  const ecart = 100 - CLES.reduce((t, k) => t + parts[k], 0);
  const plus = CLES.reduce((a, k) => ((compte[k] || 0) > (compte[a] || 0) ? k : a), 'seul');
  parts[plus] += ecart;
  return parts;
}

/** Des parts valides : trois nombres positifs qui font 100 ; sinon null. */
export function partsValides(p) {
  if (!p || typeof p !== 'object') return null;
  const v = Object.fromEntries(CLES.map((k) => [k, Math.round(Number(p[k]) || 0)]));
  if (CLES.some((k) => v[k] < 0) || CLES.reduce((t, k) => t + v[k], 0) !== 100) return null;
  return v;
}

/**
 * Le rôle de chacun des `n` projets suivants, au plus près des parts : à chaque projet, le rôle le plus en retard sur sa
 * part (à égalité : seul, puis leader, puis co-leader). 50 % seul et 50 % co-leader donnent seul, co-leader, seul…
 */
export function rolesSuivants(n, parts) {
  const fait = { seul: 0, leader: 0, coleader: 0 };
  const out = [];
  for (let i = 1; i <= n; i += 1) {
    let choisi = null;
    let retard = -Infinity;
    for (const k of CLES) {
      if (!parts[k]) continue;
      const r = (i * parts[k]) / 100 - fait[k];
      if (r > retard + 1e-9) { retard = r; choisi = k; }
    }
    fait[choisi] += 1;
    out.push(choisi);
  }
  return out;
}

/**
 * Le plan complet. `montant` : l'objectif ; `acquis` : les primes déjà touchées depuis qu'il est posé ; `rang` : le rang
 * atteint (projets de la personne depuis le début, en cours compris, arrêtés exclus) ; `enCours` : ses projets en
 * transaction [{ nom, role, rang, prime }] ; `parts` : { seul, leader, coleader } ; `taux` : { au_bout, transaction_par_projet,
 * projet_par_dossier, dossier_par_fiche } ; `semaines` : jusqu'à l'échéance (sans elle, pas de rythme).
 */
export function planObjectif({ montant, acquis = 0, rang = 0, enCours = [], parts, taux, semaines = null }) {
  if (!montant) return null;
  const reste = Math.max(0, montant - acquis);
  const lignes = [];
  let cumul = 0;
  // 1. Projet par projet : ceux déjà en transaction d'abord, puis les suivants.
  for (const e of [...enCours].sort((a, b) => a.rang - b.rang)) {
    if (cumul >= reste) break;
    cumul += e.prime;
    lignes.push({ rang: e.rang, role: e.role, prime: e.prime, cumul, nom: e.nom, deja: true });
  }
  const deja = lignes.length;
  if (cumul < reste) {
    // Au plus 300 projets : au-delà, l'objectif n'a pas de sens au barème.
    const roles = rolesSuivants(300, parts);
    for (let i = 0; cumul < reste && i < roles.length; i += 1) {
      const r = rang + i + 1;
      const prime = primeDuRang(roles[i], r);
      cumul += prime;
      lignes.push({ rang: r, role: roles[i], prime, cumul, deja: false });
    }
  }
  const auBout = lignes.length;
  // 2. Combien en transaction : tous n'y vont pas au bout.
  const enTransaction = auBout ? Math.ceil(auBout / taux.au_bout) : 0;
  const aOuvrir = Math.max(0, enTransaction - enCours.length);
  // 3. En amont.
  const presentes = Math.ceil(aOuvrir / taux.transaction_par_projet);
  const dossiers = Math.ceil(presentes / taux.projet_par_dossier);
  const fiches = Math.ceil(dossiers / taux.dossier_par_fiche);
  const sem = (n) => rythme(n / semaines);
  return {
    montant, acquis, reste, lignes, cumul,
    au_bout: auBout, deja_en_transaction: enCours.length, deja_comptes: deja,
    en_transaction: enTransaction, a_ouvrir: aOuvrir, presentes, dossiers, fiches, semaines,
    semaine: semaines ? { transactions: sem(aOuvrir), projets: sem(presentes), dossiers: sem(dossiers), fiches: sem(fiches) } : null,
  };
}

/** Les semaines entre aujourd'hui et l'échéance, au moins une. */
export function semainesJusqua(aujourdhui, echeance) {
  if (!echeance) return null;
  return Math.max(1, Math.ceil((Date.parse(`${echeance}T12:00:00Z`) - Date.parse(`${aujourdhui}T12:00:00Z`)) / (7 * 864e5)));
}

// Les paliers (13 déc. 2026, Jules : « 0 % d'un truc énorme, c'est déprimant ; plutôt un pourcentage sur le premier
// milestone, 1 000 € par exemple, avec une date » ; puis « c'est les honoraires qu'on toucherait si tous les projets
// allaient au bout : comme s'ils l'avaient »). Ce qui compte : les primes touchées depuis l'objectif, plus celles des
// projets en transaction comme s'ils allaient au bout. Le palier : le millier d'euros suivant (le dernier : l'objectif).
// Sa date : la part de ce qui reste qu'il représente, prise sur les jours qui restent jusqu'à l'échéance ; un palier en
// retard ne se reporte donc jamais dans le passé, il se recalcule.
export const PAS_PALIER = 1000;

// `primesSuivantes` : les primes des projets suivants, dans l'ordre du plan (planObjectif, lignes nouvelles) ; elles disent
// combien de projets de plus mettre en transaction pour passer chaque palier (13 déc. 2026, Jules : « on doit voir
// clairement les paliers ; beaucoup plus simple à comprendre »).
export function palierObjectif({ montant, acquis = 0, enCours = [], aujourdhui, echeance, primesSuivantes = [] }) {
  if (!montant) return null;
  const enRoute = acquis + enCours.reduce((s, x) => s + (x.prime || 0), 0);
  const total = Math.ceil(montant / PAS_PALIER);
  const numero = Math.min(total, Math.floor(enRoute / PAS_PALIER) + 1);
  const cible = Math.min(montant, numero * PAS_PALIER);
  const atteint = enRoute >= montant;
  const dateDe = (c) => {
    if (enRoute >= c || !aujourdhui || !echeance || echeance <= aujourdhui) return null;
    const jours = (Date.parse(`${echeance}T12:00:00Z`) - Date.parse(`${aujourdhui}T12:00:00Z`)) / 864e5;
    const n = Math.max(1, Math.round(jours * (c - enRoute) / (montant - enRoute)));
    return new Date(Date.parse(`${aujourdhui}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
  };
  const projetsPour = (c) => {
    let x = enRoute; let n = 0;
    while (x < c && n < primesSuivantes.length) { x += primesSuivantes[n]; n += 1; }
    return x >= c ? n : null;
  };
  const paliers = Array.from({ length: total }, (_, i) => {
    const c = Math.min(montant, (i + 1) * PAS_PALIER);
    return { numero: i + 1, cible: c, atteint: enRoute >= c, date: dateDe(c), projets: projetsPour(c) };
  });
  return { numero, total, cible, en_route: enRoute, acquis, pct: Math.min(1, enRoute / cible), atteint, date: dateDe(cible), paliers };
}
