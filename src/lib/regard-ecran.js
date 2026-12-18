// Où l'on regarde sur l'écran (18 déc. 2026, Jules : « le regard pour désigner, les lèvres pour agir ») : on regarde
// une ligne et on dit « Ouvre ». Pur, sans navigateur ; testé par server/regard-ecran.test.js.
// Une webcam ne situe le regard qu'à quelques centimètres près : on vise une ligne ou une carte, jamais un petit bouton,
// et l'élément le plus proche du point estimé est choisi.
//
// Le réglage : on regarde 9 points de l'écran l'un après l'autre ; pour chacun on garde les mesures des yeux. Une
// régression (moindres carrés, un peu amortie) apprend à passer des mesures au point regardé.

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
  return [dx, dy, gx, gy, (nez.x - milieu.x) / ecart, (nez.y - milieu.y) / ecart, nez.x, nez.y, ecart];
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
  const ok = echantillons.filter((e) => Array.isArray(e?.f) && e.f.every(Number.isFinite) && Number.isFinite(e.x) && Number.isFinite(e.y));
  if (ok.length < 12) return null;
  const n = ok[0].f.length;
  const moy = Array.from({ length: n }, (_, i) => ok.reduce((s, e) => s + e.f[i], 0) / ok.length);
  const et = Array.from({ length: n }, (_, i) => Math.sqrt(ok.reduce((s, e) => s + (e.f[i] - moy[i]) ** 2, 0) / ok.length) || 1);
  const X = ok.map((e) => [1, ...e.f.map((v, i) => (v - moy[i]) / et[i])]);
  const k = n + 1;
  const XtX = Array.from({ length: k }, (_, i) => Array.from({ length: k }, (_, j) => X.reduce((s, r) => s + r[i] * r[j], 0) + (i === j && i > 0 ? amorti * ok.length : 0)));
  const Xt = (cible) => Array.from({ length: k }, (_, i) => X.reduce((s, r, m) => s + r[i] * cible[m], 0));
  return { moy, et, wx: resoudre(XtX, Xt(ok.map((e) => e.x))), wy: resoudre(XtX, Xt(ok.map((e) => e.y))) };
}

/** Le point regardé (0 à 1 dans la fenêtre, borné), ou null. */
export function estimerRegard(modele, f) {
  if (!modele || !Array.isArray(f)) return null;
  const v = [1, ...f.map((x, i) => (x - modele.moy[i]) / modele.et[i])];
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
