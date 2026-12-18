// La lecture sur les lèvres (18 déc. 2026, Jules : « comme parler, sauf qu'il n'y a pas le son » ; personne ne parle à
// voix haute toute la journée dans un bureau). Chaque mot est appris quelques fois sans le son, Ctrl tenue ; un mot
// dit ensuite se compare aux exemples, mouvement contre mouvement, seulement parmi les mots qui ont du sens à l'endroit
// où l'on est (Jules, même jour : « couplé au contexte »). Dans le doute, rien n'est fait.
// Pur, sans navigateur : la caméra et MediaPipe sont dans src/lib/levres-camera.js ; testé par server/lecture-levres.test.js.

// Le catalogue des mots (pages, gestes, phrases, onglets d'un dossier) est dans src/lib/commandes-camera.js.

export const EXEMPLES_PAR_MOT = 3; // pour commencer ; chaque mot bien lu en ajoute un (apprentissage en route)
export const MIN_EXEMPLES = 2; // en dessous, le mot n'est pas cherché
export const MAX_EXEMPLES = 12;
export const MIN_IMAGES = 5; // un mot de moins de 5 images (~0,2 s) : trop court pour être lu
export const MARGE_SECOND = 0.82; // le meilleur mot doit battre le second d'au moins 18 %
export const ESSAIS = 20;

// Les formes de la bouche que MediaPipe donne (0 à 1) ; gauche et droite sont moyennées.
const FORMES = [
  ["jawOpen"], ["mouthClose"], ["mouthFunnel"], ["mouthPucker"],
  ["mouthSmileLeft", "mouthSmileRight"], ["mouthStretchLeft", "mouthStretchRight"],
  ["mouthRollLower"], ["mouthRollUpper"], ["mouthPressLeft", "mouthPressRight"],
  ["mouthLowerDownLeft", "mouthLowerDownRight"], ["mouthUpperUpLeft", "mouthUpperUpRight"],
  ["mouthShrugLower"], ["mouthShrugUpper"],
];
// Points du visage (maillage MediaPipe) : lèvres intérieures haut et bas, coins de la bouche, tempes.
const P = { haut: 13, bas: 14, coinG: 61, coinD: 291, tempeG: 234, tempeD: 454 };
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
const r3 = (x) => Math.round(x * 1000) / 1000;

/**
 * Une image : les formes de la bouche ({ jawOpen: 0.3, … }) et les points du visage → un vecteur de 15 nombres.
 * Les deux derniers (ouverture et largeur des lèvres, rapportées à la largeur du visage) ne dépendent ni de la distance
 * à la caméra ni du cadrage.
 */
export function traitsImage(formes = {}, points = null) {
  const v = FORMES.map((noms) => r3(noms.reduce((s, n) => s + (Number(formes[n]) || 0), 0) / noms.length));
  let ouverture = 0, largeur = 0;
  if (points?.[P.tempeD]) {
    const visage = dist(points[P.tempeG], points[P.tempeD]) || 1;
    ouverture = (dist(points[P.haut], points[P.bas]) / visage) * 5;
    largeur = (dist(points[P.coinG], points[P.coinD]) / visage) * 3;
  }
  return [...v, r3(ouverture), r3(largeur)];
}

const ecart = (a, b) => {
  let s = 0;
  for (let i = 0; i < a.length; i += 1) s += (a[i] - b[i]) ** 2;
  return Math.sqrt(s);
};

/**
 * Le mot seul : on retire le repos avant et après (la bouche immobile pendant que Ctrl est déjà tenue). La première image
 * sert de repos ; l'ouverture et la largeur sont prises par rapport à elle (chacun a sa bouche au repos).
 */
export function rogner(sequence = []) {
  const s = sequence.filter((x) => Array.isArray(x) && x.length);
  if (s.length < MIN_IMAGES) return s;
  const repos = s[0];
  const n = repos.length;
  const rel = s.map((x) => x.map((v, i) => (i >= n - 2 ? r3(v - repos[i]) : v)));
  const reposRel = rel[0];
  const activite = rel.map((x) => ecart(x, reposRel));
  const max = Math.max(...activite);
  if (max <= 0) return rel;
  const seuil = max * 0.15;
  let debut = activite.findIndex((a) => a > seuil);
  let fin = activite.length - 1 - [...activite].reverse().findIndex((a) => a > seuil);
  debut = Math.max(0, debut - 2);
  fin = Math.min(rel.length - 1, fin + 2);
  return rel.slice(debut, fin + 1);
}

/**
 * La bouche a-t-elle parlé pendant que Ctrl était tenue ? Sinon, Ctrl voulait cliquer ce qu'on regarde (18 déc. 2026,
 * Jules). On mesure le plus grand écart à la première image, sur les formes de la bouche (0 à 1).
 */
export function boucheABouge(sequence = [], seuil = 0.18) {
  const s = sequence.filter((x) => Array.isArray(x) && x.length);
  if (s.length < MIN_IMAGES) return false;
  const repos = s[0];
  return Math.max(...s.map((x) => ecart(x.slice(0, 13), repos.slice(0, 13)))) >= seuil;
}

/** Distance entre deux mouvements (déformation temporelle : un mot dit plus vite ou plus lentement reste le même). */
export function distanceDTW(a, b) {
  const n = a.length, m = b.length;
  if (!n || !m) return Infinity;
  let avant = new Float64Array(m + 1).fill(Infinity);
  avant[0] = 0;
  for (let i = 1; i <= n; i += 1) {
    const ligne = new Float64Array(m + 1).fill(Infinity);
    for (let j = 1; j <= m; j += 1) {
      ligne[j] = ecart(a[i - 1], b[j - 1]) + Math.min(avant[j], ligne[j - 1], avant[j - 1]);
    }
    avant = ligne;
  }
  return avant[m] / (n + m);
}

// La distance d'un mouvement à un mot : la moyenne de ses deux exemples les plus proches (un exemple raté ne suffit pas).
function distanceAuMot(seq, exemples, sauf = -1) {
  const d = exemples.map((e, i) => (i === sauf ? Infinity : distanceDTW(seq, e))).filter(Number.isFinite).sort((x, y) => x - y);
  if (!d.length) return Infinity;
  return d.length === 1 ? d[0] : (d[0] + d[1]) / 2;
}

/**
 * Le seuil au-delà duquel un mouvement n'est aucun des mots : chaque exemple comparé aux autres exemples de son mot ; on
 * prend le plus grand des écarts habituels (90 %), avec 40 % de marge. null s'il n'y a pas assez d'exemples.
 */
export function seuilDuModele(exemples = {}) {
  const d = [];
  for (const liste of Object.values(exemples)) {
    if (!Array.isArray(liste) || liste.length < 2) continue;
    liste.forEach((e, i) => d.push(distanceAuMot(e, liste, i)));
  }
  if (d.length < 2) return null;
  d.sort((x, y) => x - y);
  return d[Math.min(d.length - 1, Math.floor(0.9 * (d.length - 1)))] * 1.4;
}

/**
 * Le mot lu : { cle, meilleur, distance, second, raison, net }. cle est null dans le doute (trop court, trop loin de
 * tout, ou deux mots trop proches) : rien ne sera fait. candidats : les seuls mots cherchés (ceux de l'endroit) ; net :
 * le second est loin derrière, l'exemple peut être gardé (apprentissage en route).
 */
export function reconnaitre(sequence, exemples = {}, seuil = seuilDuModele(exemples), candidats = null) {
  const seq = rogner(sequence);
  if (seq.length < MIN_IMAGES) return { cle: null, raison: "trop court" };
  const scores = Object.entries(exemples)
    .filter(([cle, l]) => Array.isArray(l) && l.length && (!candidats || candidats.includes(cle)))
    .map(([cle, l]) => ({ cle, d: distanceAuMot(seq, l) }))
    .sort((x, y) => x.d - y.d);
  if (!scores.length) return { cle: null, raison: "aucun mot appris" };
  const [premier, second] = scores;
  const res = { meilleur: premier.cle, distance: r3(premier.d), second: second ? { cle: second.cle, distance: r3(second.d) } : null };
  if (seuil !== null && premier.d > seuil) return { ...res, cle: null, raison: "trop loin de tout" };
  if (second && premier.d > second.d * MARGE_SECOND) return { ...res, cle: null, raison: `hésite avec ${second.cle}` };
  return { ...res, cle: premier.cle, net: !second || premier.d < second.d * 0.7 };
}

/** Le bilan des essais : bien lus, pas compris (rien fait), mauvaises actions (un autre mot fait). */
export function bilanEssais(essais = []) {
  const bons = essais.filter((e) => e.reconnu === e.attendu).length;
  const faux = essais.filter((e) => e.reconnu && e.reconnu !== e.attendu).length;
  return { total: essais.length, bons, faux, rates: essais.length - bons - faux, reussi: essais.length >= ESSAIS && bons >= 18 && faux === 0 };
}

/** Un exemple tel qu'on le garde : rogné, arrondi (le stockage du navigateur reste petit). */
export const exempleAGarder = (sequence) => rogner(sequence).map((x) => x.map(r3));
