// Les lettres dessinées dans l'air (18 déc. 2026, Jules : « dessiner un M avec un N : MyNotary ; un G et un M : Gmail »).
// Ctrl tenue, on trace lentement avec l'index, on lâche : c'est une lettre (Jules, même jour : la main suivie tout le
// temps, ce n'était pas précis). « M » puis « N » : deux appuis. Chaque lettre est apprise par la personne (3 tracés),
// puis un tracé se compare aux tracés appris, forme contre forme (la méthode « $1 » : ré-échantillonner, mettre à
// l'échelle, comparer point à point). Pur ; testé par server/commandes-camera.test.js. La main est suivie par MediaPipe
// (src/lib/levres-camera.js).

export const POINTS_TRACE = 48;
export const TRACES_PAR_LETTRE = 3;
export const MIN_POINTS = 8; // moins : un geste, pas une lettre
export const MARGE_LETTRE = 0.85;
export const FIN_MS = 2000; // sans nouvel appui aussi longtemps après une lettre, le mot est fini
export const LONGUEUR_MIN = 0.12; // un tracé plus court (en largeur d'image) : la main n'a pas dessiné

const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const longueur = (pts) => pts.slice(1).reduce((s, p, i) => s + d2(p, pts[i]), 0);

/** Ctrl lâchée : la main a-t-elle dessiné une lettre (assez de points, assez de chemin) ? Sinon, c'étaient les lèvres. */
export const estUneLettre = (trace) => Array.isArray(trace) && trace.length >= MIN_POINTS && longueur(trace) >= LONGUEUR_MIN;

/** Le tracé ré-échantillonné en n points également espacés. */
export function reechantillonner(points, n = POINTS_TRACE) {
  const pts = points.map((p) => ({ x: p.x, y: p.y }));
  if (pts.length < 2) return pts;
  const pas = longueur(pts) / (n - 1);
  if (!pas) return Array.from({ length: n }, () => ({ ...pts[0] }));
  const sortie = [{ ...pts[0] }];
  let reste = 0;
  for (let i = 1; i < pts.length; i += 1) {
    let a = pts[i - 1];
    const b = pts[i];
    let d = d2(a, b);
    while (reste + d >= pas && sortie.length < n) {
      const t = (pas - reste) / d;
      const q = { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
      sortie.push(q);
      a = q;
      d = d2(a, b);
      reste = 0;
    }
    reste += d;
  }
  while (sortie.length < n) sortie.push({ ...pts[pts.length - 1] });
  return sortie;
}

/**
 * Un tracé prêt à comparer : ré-échantillonné, centré, mis à l'échelle de sa plus grande dimension (les proportions
 * restent : un I n'est pas un O). Pas de rotation : un N couché n'est pas un N.
 */
export function normaliserTrace(points) {
  const r = reechantillonner(points);
  if (!r.length) return r;
  const xs = r.map((p) => p.x), ys = r.map((p) => p.y);
  const taille = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1;
  const cx = r.reduce((s, p) => s + p.x, 0) / r.length, cy = r.reduce((s, p) => s + p.y, 0) / r.length;
  return r.map((p) => ({ x: Math.round(((p.x - cx) / taille) * 1000) / 1000, y: Math.round(((p.y - cy) / taille) * 1000) / 1000 }));
}

/** L'écart entre deux tracés normalisés (moyenne point à point) ; dans les deux sens (une lettre tracée à l'envers). */
export function distanceTraces(a, b) {
  if (!a.length || a.length !== b.length) return Infinity;
  const sens = (x, y) => x.reduce((s, p, i) => s + d2(p, y[i]), 0) / x.length;
  return Math.min(sens(a, b), sens(a, [...b].reverse()));
}

const auMieux = (trace, liste, sauf = -1) => {
  const d = liste.map((m, i) => (i === sauf ? Infinity : distanceTraces(trace, m))).filter(Number.isFinite).sort((x, y) => x - y);
  return d.length ? d[0] : Infinity;
};

/** Le seuil d'une lettre inconnue : chaque tracé appris comparé aux autres de sa lettre, 90 %, avec 50 % de marge. */
export function seuilLettres(modeles = {}) {
  const d = [];
  for (const liste of Object.values(modeles)) {
    if (!Array.isArray(liste) || liste.length < 2) continue;
    liste.forEach((m, i) => d.push(auMieux(m, liste, i)));
  }
  if (d.length < 2) return null;
  d.sort((x, y) => x - y);
  return d[Math.min(d.length - 1, Math.floor(0.9 * (d.length - 1)))] * 1.5;
}

/** La lettre lue : { lettre, distance, second, raison, net }. lettre null dans le doute ; net : sans hésiter. */
export function reconnaitreLettre(points, modeles = {}, seuil = seuilLettres(modeles)) {
  if (!points || points.length < MIN_POINTS) return { lettre: null, raison: "trop court" };
  const t = normaliserTrace(points);
  const scores = Object.entries(modeles)
    .filter(([, l]) => Array.isArray(l) && l.length)
    .map(([lettre, l]) => ({ lettre, d: auMieux(t, l) }))
    .sort((x, y) => x.d - y.d);
  if (!scores.length) return { lettre: null, raison: "aucune lettre apprise" };
  const [a, b] = scores;
  const res = { meilleure: a.lettre, distance: Math.round(a.d * 1000) / 1000, second: b ? b.lettre : null };
  if (seuil !== null && a.d > seuil) return { ...res, lettre: null, raison: "trop loin de tout" };
  if (b && a.d > b.d * MARGE_LETTRE) return { ...res, lettre: null, raison: `hésite avec ${b.lettre}` };
  return { ...res, lettre: a.lettre, net: !b || a.d < b.d * 0.7 };
}
