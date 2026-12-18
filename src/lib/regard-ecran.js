// Où l'on regarde sur l'écran (18 déc. 2026, Jules : « le regard pour désigner, les lèvres pour agir ») : on regarde
// une ligne et on dit « Ouvre ». Pur, sans navigateur ; testé par server/regard-ecran.test.js.
// Une webcam ne situe le regard qu'à quelques centimètres près : on vise une ligne ou une carte, jamais un petit bouton,
// et l'élément le plus proche du point estimé est choisi.
//
// Le réglage : on regarde 9 points de l'écran l'un après l'autre ; pour chacun on garde les mesures des yeux. Une
// régression (moindres carrés, un peu amortie) apprend à passer des mesures au point regardé.
// Même jour, Jules : « on appuie sur Ctrl pour cliquer sur ce qu'on regarde ; à améliorer en priorité ». D'où :
// chaque clic de souris devient un point de réglage (on regarde ce qu'on clique), les 400 derniers sont gardés et le
// modèle est refait ; le regard est lissé sur le dernier quart de seconde ; les carrés des pupilles suivent les bords.
// Même jour, Jules : « pas assez précis ; au lieu de points, des lignes : je suis la ligne du regard ». D'où le réglage
// par poursuite : un point glisse en serpentin sur tout l'écran (lignes puis colonnes), l'œil le suit, et chaque image
// devient un échantillon (un millier au lieu de 9 points). Puis 5 points de vérification, jamais appris, disent l'écart
// vrai en pixels. La régression prend aussi les produits pupille × tête (le regard n'est pas tout à fait linéaire).
// Les clics sont gardés à part (300 derniers, chacun compte triple) et ne chassent jamais le réglage.
export const REGARD_VERSION = 3; // les mesures ont changé : un réglage plus ancien est à refaire
export const MAX_ECHANTILLONS = 1000;
export const MAX_CLICS = 300;
export const POIDS_CLIC = 3;
export const LISSAGE_MS = 250;
export const DECALAGE_MS = 80; // l'image arrive un peu après le regard : on la compare au point d'il y a 80 ms

// Points du maillage MediaPipe (478 points, iris compris).
const OEIL_D = { iris: 468, ext: 33, int: 133, haut: 159, bas: 145 };
const OEIL_G = { iris: 473, ext: 263, int: 362, haut: 386, bas: 374 };
const NEZ = 1;

const sous = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const norme = (v) => Math.hypot(v.x, v.y);

// La pupille dans l'œil : le long de l'œil (0 au coin extérieur, 1 au coin intérieur) et en hauteur (par la largeur).
function pupille(points, o) {
  const ext = points[o.ext], int = points[o.int], iris = points[o.iris];
  const axe = sous(int, ext);
  const l = norme(axe) || 1;
  const u = { x: axe.x / l, y: axe.y / l };
  const p = sous(iris, ext);
  const milieuY = (points[o.haut].y + points[o.bas].y) / 2;
  return [(p.x * u.x + p.y * u.y) / l, (iris.y - milieuY) / l];
}

/**
 * Les mesures d'une image : les deux pupilles dans leur œil, où pointe la tête (le nez par rapport au milieu des yeux)
 * et où est le visage dans l'image. null sans les points des iris.
 */
export function traitsRegard(points) {
  if (!points || points.length < 478) return null;
  const [dx, dy] = pupille(points, OEIL_D);
  const [gx, gy] = pupille(points, OEIL_G);
  const cD = points[OEIL_D.ext], cG = points[OEIL_G.ext];
  const milieu = { x: (cD.x + cG.x) / 2, y: (cD.y + cG.y) / 2 };
  const ecart = norme(sous(cG, cD)) || 1;
  const nez = points[NEZ];
  return [dx, dy, gx, gy, (nez.x - milieu.x) / ecart, (nez.y - milieu.y) / ecart, nez.x, nez.y, ecart, dx * dx, gx * gx, dy * dy, gy * gy];
}

/** Le réglage gardé est-il utilisable (bonne version, modèle présent) ? */
export const regardRegle = (regard) => !!(regard?.modele && regard.version === REGARD_VERSION);

/** Un point de réglage de plus (le réglage des 9 points ou un clic) ; les plus anciens partent au-delà de `max`. */
export const ajouterEchantillons = (liste = [], nouveaux = [], max = MAX_ECHANTILLONS) => [...liste, ...nouveaux].slice(-max);

/** Un échantillon arrondi (le navigateur en garde un millier). */
export const arrondirEchantillon = (e) => ({ f: e.f.map((v) => Math.round(v * 1e5) / 1e5), x: Math.round(e.x * 1e4) / 1e4, y: Math.round(e.y * 1e4) / 1e4 });

/** Au plus `max` éléments, pris à intervalles réguliers (tout l'écran reste couvert). */
export function espacer(liste = [], max = MAX_ECHANTILLONS) {
  if (liste.length <= max) return liste;
  return Array.from({ length: max }, (_, i) => liste[Math.floor((i * liste.length) / max)]);
}

/** Les clics de souris ajoutés au réglage : gardés à part, le modèle refait sur le réglage et les clics. */
export function regardAvecClics(regard, nouveaux = []) {
  const clics = [...(Array.isArray(regard?.clics) ? regard.clics : []), ...nouveaux.map(arrondirEchantillon)].slice(-MAX_CLICS);
  const echantillons = regard?.echantillons || [];
  const modele = ajusterRegard([...echantillons, ...clics.map((c) => ({ ...c, w: POIDS_CLIC }))]) || regard?.modele || null;
  return { ...regard, version: REGARD_VERSION, echantillons, clics, modele, le: regard?.le || Date.now() };
}

/**
 * Le chemin du réglage, pour une fenêtre de `largeur` × `hauteur` px : un serpentin de `lignes` lignes puis un de
 * `lignes` colonnes, parcouru à `vitesse` px/s. position(ms) → { x, y, garder } (fractions de la fenêtre), null à la
 * fin. Le point attend un instant au départ de chaque serpentin ; on ne garde pas le début d'un trait (l'œil rattrape
 * le point) ni l'attente avant que l'œil s'y pose.
 */
export function trajetRegard(largeur, hauteur, { vitesse = 380, marge = 0.05, lignes = 5, attente = 900 } = {}) {
  const pas = Array.from({ length: lignes }, (_, i) => marge + (i * (1 - 2 * marge)) / (lignes - 1));
  const aller = (i) => (i % 2 ? [1 - marge, marge] : [marge, 1 - marge]);
  const chemins = [
    pas.flatMap((y, i) => aller(i).map((x) => ({ x, y }))),
    pas.flatMap((x, i) => aller(i).map((y) => ({ x, y }))),
  ];
  const segments = [];
  let t = 0;
  for (const pts of chemins) {
    segments.push({ a: pts[0], b: pts[0], debut: t, duree: attente, fixe: true });
    t += attente;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const a = pts[i], b = pts[i + 1];
      const duree = (Math.hypot((b.x - a.x) * largeur, (b.y - a.y) * hauteur) / vitesse) * 1000;
      segments.push({ a, b, debut: t, duree, fixe: false });
      t += duree;
    }
  }
  const position = (ms) => {
    if (ms < 0) return { ...chemins[0][0], garder: false };
    const seg = segments.find((x) => ms < x.debut + x.duree);
    if (!seg) return null;
    const dans = ms - seg.debut;
    const k = seg.duree ? dans / seg.duree : 0;
    return { x: seg.a.x + (seg.b.x - seg.a.x) * k, y: seg.a.y + (seg.b.y - seg.a.y) * k, garder: dans >= (seg.fixe ? 500 : 350) };
  };
  return { duree: t, position, chemins };
}

/** Les 5 points de vérification : jamais appris, ils disent l'écart vrai. */
export const POINTS_VERIF = [{ x: 0.22, y: 0.25 }, { x: 0.78, y: 0.25 }, { x: 0.5, y: 0.5 }, { x: 0.22, y: 0.75 }, { x: 0.78, y: 0.75 }];

/** L'écart moyen, en pixels, entre le point estimé et le point regardé. null sans modèle ou sans échantillon. */
export function ecartPx(modele, echantillons = [], largeur, hauteur) {
  if (!modele) return null;
  const d = echantillons.map((e) => { const p = estimerRegard(modele, e.f); return p && Math.hypot((p.x - e.x) * largeur, (p.y - e.y) * hauteur); }).filter(Number.isFinite);
  return d.length ? d.reduce((a, b) => a + b, 0) / d.length : null;
}

// Les mesures et quelques produits (pupille × tête, pupille x × y, tête au carré) : le regard dépend de la pupille et de
// la tête ensemble.
function etendre(f) {
  const px = (f[0] + f[2]) / 2, py = (f[1] + f[3]) / 2, hx = f[4], hy = f[5];
  return [...f, px * py, px * hx, py * hy, px * hy, py * hx, hx * hx, hy * hy];
}

/** La moyenne des mesures des yeux des derniers `fenetre` ms (pour un clic : on regardait juste avant). */
export function mesuresRecentes(tampon = [], t, fenetre = 200) {
  const r = tampon.filter((x) => x.f && t - x.t <= fenetre && t >= x.t);
  if (!r.length) return null;
  return r[0].f.map((_, i) => r.reduce((s, x) => s + x.f[i], 0) / r.length);
}

// Résout A·w = b (petit système, élimination de Gauss avec pivot).
function resoudre(A, b) {
  const n = b.length;
  const M = A.map((ligne, i) => [...ligne, b[i]]);
  for (let c = 0; c < n; c += 1) {
    let p = c;
    for (let i = c + 1; i < n; i += 1) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    [M[c], M[p]] = [M[p], M[c]];
    const piv = M[c][c] || 1e-12;
    for (let i = 0; i < n; i += 1) {
      if (i === c) continue;
      const f = M[i][c] / piv;
      for (let j = c; j <= n; j += 1) M[i][j] -= f * M[c][j];
    }
  }
  return M.map((ligne, i) => ligne[n] / (ligne[i] || 1e-12));
}

/**
 * Le réglage : échantillons [{ f: mesures, x, y }] (x, y : le point regardé, de 0 à 1 dans la fenêtre) → le modèle,
 * ou null s'il en manque. Les mesures sont centrées et mises à l'échelle avant la régression.
 */
export function ajusterRegard(echantillons = [], amorti = 0.01) {
  const ok = echantillons.filter((e) => Array.isArray(e?.f) && e.f.length >= 6 && e.f.every(Number.isFinite) && Number.isFinite(e.x) && Number.isFinite(e.y));
  if (ok.length < 12) return null;
  const F = ok.map((e) => etendre(e.f));
  const w = ok.map((e) => (Number.isFinite(e.w) && e.w > 0 ? e.w : 1));
  const W = w.reduce((a, b) => a + b, 0);
  const n = F[0].length;
  const moy = Array.from({ length: n }, (_, i) => F.reduce((s, f) => s + f[i], 0) / F.length);
  const et = Array.from({ length: n }, (_, i) => Math.sqrt(F.reduce((s, f) => s + (f[i] - moy[i]) ** 2, 0) / F.length) || 1);
  const X = F.map((f) => [1, ...f.map((v, i) => (v - moy[i]) / et[i])]);
  const k = n + 1;
  const XtX = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let m = 0; m < X.length; m += 1) {
    const r = X[m];
    for (let i = 0; i < k; i += 1) for (let j = i; j < k; j += 1) XtX[i][j] += w[m] * r[i] * r[j];
  }
  for (let i = 0; i < k; i += 1) for (let j = 0; j < i; j += 1) XtX[i][j] = XtX[j][i];
  for (let i = 1; i < k; i += 1) XtX[i][i] += amorti * W;
  const Xt = (cible) => Array.from({ length: k }, (_, i) => X.reduce((s, r, m) => s + w[m] * r[i] * cible[m], 0));
  return { etendu: true, moy, et, wx: resoudre(XtX, Xt(ok.map((e) => e.x))), wy: resoudre(XtX, Xt(ok.map((e) => e.y))) };
}

/** Le point regardé (0 à 1 dans la fenêtre, borné), ou null. */
export function estimerRegard(modele, f) {
  if (!modele || !Array.isArray(f)) return null;
  const g = modele.etendu ? etendre(f) : f;
  const v = [1, ...g.map((x, i) => (x - modele.moy[i]) / modele.et[i])];
  const borne = (z) => Math.min(1, Math.max(0, z));
  return { x: borne(v.reduce((s, x, i) => s + x * modele.wx[i], 0)), y: borne(v.reduce((s, x, i) => s + x * modele.wy[i], 0)) };
}

/** L'écart moyen du réglage, chaque point estimé par un modèle appris sans lui (en fraction de la fenêtre). */
export function precisionRegard(echantillons = []) {
  const points = [...new Set(echantillons.map((e) => `${e.x},${e.y}`))];
  if (points.length < 5) return null;
  let total = 0, n = 0;
  for (const p of points) {
    const modele = ajusterRegard(echantillons.filter((e) => `${e.x},${e.y}` !== p));
    if (!modele) continue;
    for (const e of echantillons.filter((x) => `${x.x},${x.y}` === p)) {
      const r = estimerRegard(modele, e.f);
      total += Math.hypot(r.x - e.x, r.y - e.y);
      n += 1;
    }
  }
  return n ? total / n : null;
}

/** Le regard lissé : la médiane des points estimés pendant les derniers LISSAGE_MS (un clignement ne déplace rien). */
export function regardLisse(points = [], t, fenetre = LISSAGE_MS) {
  return pointMedian(points.filter((x) => x.p && t - x.t <= fenetre && t >= x.t).map((x) => x.p));
}

/** La médiane de plusieurs points (le regard pendant tout le mot : un clignement ne déplace rien). */
export function pointMedian(points = []) {
  const ok = points.filter(Boolean);
  if (!ok.length) return null;
  const med = (v) => { const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
  return { x: med(ok.map((p) => p.x)), y: med(ok.map((p) => p.y)) };
}

/**
 * L'élément visé : le plus proche du point (en pixels), à moins de `rayon`. rects : [{ x, y, w, h, ... }] (rectangles
 * de la page). Un point dans un rectangle est à 0 ; entre deux, le plus petit l'emporte (une ligne dans une carte).
 */
export function cibleProche(point, rects = [], rayon = 140) {
  if (!point) return null;
  let meilleur = null;
  for (const r of rects) {
    const dx = Math.max(r.x - point.x, 0, point.x - (r.x + r.w));
    const dy = Math.max(r.y - point.y, 0, point.y - (r.y + r.h));
    const d = Math.hypot(dx, dy);
    if (d > rayon) continue;
    const aire = r.w * r.h;
    if (!meilleur || d < meilleur.d || (d === meilleur.d && aire < meilleur.aire)) meilleur = { r, d, aire };
  }
  return meilleur?.r || null;
}

/** Ce qu'« Ouvre » ne clique jamais, même regardé : ce qui efface, envoie ou déconnecte. */
export const GESTE_RISQUE = /supprim|effac|retir|archiv|envoy|d[ée]connex|vider|corbeille|annuler l|refuser|signer/i;

/**
 * Le regard posé (Jules, 18 déc. 2026 : « ça bouge pour rien, je ne bouge ni la tête ni les yeux ; il faut que ce soit
 * plus doux »). Une webcam donne à chaque image un point un peu différent, même quand l'œil est immobile. Le filtre
 * tient donc le point tant que le regard reste dans un rayon (`rayon` px) : le point posé est la moyenne de tout ce qui
 * a été vu depuis que l'œil s'y est posé, de plus en plus calme. Il ne part que si le regard sort du rayon pendant
 * `attente` ms d'affilée (un vrai saut d'œil), et repart alors de là. Un point isolé (clignement) est écarté par la
 * médiane des 150 dernières ms.
 * pousser(p, t, largeur, hauteur) → le point posé (fractions de la fenêtre) ; point() → le dernier ; vider().
 */
export function creerFiltreRegard({ rayon = 80, attente = 130, fenetre = 150 } = {}) {
  let recents = [], pose = null, somme = null, n = 0, dehors = null;
  const poser = (p) => { pose = { ...p }; somme = { x: p.x, y: p.y }; n = 1; dehors = null; };
  return {
    pousser(p, t, largeur = 1, hauteur = 1) {
      if (!p) return pose;
      recents.push({ t, p });
      recents = recents.filter((x) => t - x.t <= fenetre && x.t <= t);
      const m = pointMedian(recents.map((x) => x.p));
      if (!pose) { poser(m); return pose; }
      const d = Math.hypot((m.x - pose.x) * largeur, (m.y - pose.y) * hauteur);
      if (d <= rayon) {
        dehors = null;
        somme.x += m.x; somme.y += m.y; n += 1;
        // Une moyenne qui oublie lentement (300 images au plus) : un regard qui glisse doucement reste suivi.
        if (n > 300) { somme.x *= 300 / n; somme.y *= 300 / n; n = 300; }
        pose = { x: somme.x / n, y: somme.y / n };
        return pose;
      }
      dehors ??= t;
      if (t - dehors >= attente) poser(m);
      return pose;
    },
    point: () => pose,
    vider() { recents = []; pose = null; somme = null; n = 0; dehors = null; },
  };
}

/** Le rayon où le regard est tenu pour immobile : un peu plus que l'écart mesuré au réglage, entre 60 et 160 px. */
export const rayonDuRegard = (regard) => Math.min(160, Math.max(60, Math.round((regard?.ecartPx || 70) * 1.2)));

/**
 * Les yeux pour approcher, la tête pour finir (18 déc. 2026, Jules : « ça met sur Simulateur alors que je fixe le
 * Dashboard ; reproduis comment font ceux qui font de l'eye tracking »). C'est la méthode de Talon (« Control
 * Mouse ») : le regard amène le pointeur près de la cible, un petit mouvement de tête l'ajuste, puis on clique. Une
 * webcam situe le regard à 1 ou 2 cm près, la tête bien plus finement.
 * Pendant que Ctrl est tenue : le point = le regard posé à l'appui + le mouvement de la tête depuis l'appui.
 * Tourner la tête vers sa droite avance le nez vers la gauche de l'image (la caméra nous fait face) : x de l'écran
 * monte quand le nez (traits 4) descend ; lever le menton remonte le nez (traits 5) : y de l'écran suit.
 */
export const TETE_PX = 4000; // Jules : « pas précis » : plus doux, environ 27 px par degré
export const TETE_MAX_PX = 450;

/** La tête de l'image : [nez en x, nez en y] par rapport au milieu des yeux, ou null. */
export const teteDe = (f) => (Array.isArray(f) && Number.isFinite(f[4]) && Number.isFinite(f[5]) ? [f[4], f[5]] : null);

/** Le point visé (px) : l'ancre du regard (px) déplacée par la tête depuis l'appui. */
export function pointAvecTete(ancre, tete0, tete, gain = TETE_PX) {
  if (!ancre) return null;
  if (!tete0 || !tete) return { ...ancre };
  const borne = (v) => Math.max(-TETE_MAX_PX, Math.min(TETE_MAX_PX, v));
  return { x: ancre.x + borne(-(tete[0] - tete0[0]) * gain), y: ancre.y + borne((tete[1] - tete0[1]) * gain) };
}

/**
 * Regard + lettres (Jules, 18 déc. 2026 : « ça va dans le bon sens, juste pas précis ») : Ctrl tenue, les éléments
 * cliquables autour du regard reçoivent chacun une lettre ; taper la lettre clique celui-là. Le regard n'a qu'à viser
 * une zone, le clic est toujours juste. Les plus proches d'abord, `max` au plus ; un élément dans un autre déjà
 * étiqueté (un bouton dans une ligne) est sauté (`lies(a, b)` le dit, fourni par la page).
 */
export const LETTRES_ETIQUETTES = "ASDFJKLGH";
export function etiquettesAutour(point, rects = [], { rayon = 220, max = LETTRES_ETIQUETTES.length, lies = () => false } = {}) {
  if (!point) return [];
  const proches = rects
    .map((r) => ({ r, d: Math.hypot(Math.max(r.x - point.x, 0, point.x - (r.x + r.w)), Math.max(r.y - point.y, 0, point.y - (r.y + r.h))) }))
    .filter((x) => x.d <= rayon)
    .sort((a, b) => a.d - b.d || a.r.w * a.r.h - b.r.w * b.r.h);
  const choisis = [];
  for (const x of proches) {
    if (choisis.length >= max) break;
    if (choisis.some((c) => lies(c.r, x.r))) continue;
    choisis.push(x);
  }
  return choisis.map((x, i) => ({ lettre: LETTRES_ETIQUETTES[i], r: x.r }));
}
