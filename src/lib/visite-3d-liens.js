// Les passages d'une pièce à l'autre dans la visite virtuelle (voir visite-3d-moteur.js), à part du moteur : l'afficheur
// s'en sert sans charger three.js avant la scène.

/** Pure : les pièces où l'on peut aller depuis `id` (portes, puis escaliers), au dessin des pastilles. */
export function liensDe(V, id) {
  const pieces = Object.fromEntries((V?.pieces || []).map((p) => [p.id, p]));
  const portes = (V?.liens || []).flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []))
    .filter((k) => pieces[k]).map((k) => ({ id: k, p: [pieces[k].x, pieces[k].y, pieces[k].sol], nom: pieces[k].nom, sens: "u" }));
  const escaliers = (V?.escaliers || []).filter((e) => e.de === id && pieces[e.vers]).map((e) => ({ id: e.vers, p: e.pos, nom: e.nom || pieces[e.vers].nom, sens: e.sens === "d" ? "d" : "u" }));
  return [...portes, ...escaliers];
}

/**
 * Pure : la visite telle qu'on la montre. Les pièces cachées depuis le chat (`cachee: true`) disparaissent avec leurs
 * portes et leurs escaliers ; le départ caché passe à la première pièce restante.
 */
export function visiteMontree(V) {
  if (!V?.pieces?.some((p) => p.cachee)) return V;
  const pieces = V.pieces.filter((p) => !p.cachee);
  if (!pieces.length) return V;
  const ok = new Set(pieces.map((p) => p.id));
  return {
    ...V, pieces,
    depart: ok.has(V.depart) ? V.depart : pieces[0].id,
    liens: (V.liens || []).filter(([a, b]) => ok.has(a) && ok.has(b)),
    escaliers: (V.escaliers || []).filter((e) => ok.has(e.de) && ok.has(e.vers)),
  };
}

/** Pure : l'adresse d'un fichier de la visite ; un fichier retouché porte sa date, pour ne pas lire l'ancien en cache. */
export const fichierVisite = (V, base, u) => `${base}${u}${V?.retouches?.[u] ? `?r=${encodeURIComponent(V.retouches[u])}` : ""}`;
