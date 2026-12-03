// Retrouver dans le texte d'une page le passage qu'une source cite (3 déc. 2026, Jules : « parfois ça source mal dans
// l'analyse, ça highlight pas tout ou rien même »). Avant, on cherchait la citation entière, sinon son début (120, 80…
// 18 lettres) : un mot de travers au début et rien n'était surligné, un mot de travers au milieu et seul le début
// l'était. La couche texte d'un PDF coupe aussi les mots en morceaux (« D ans », « l a »), en fin de ligne
// (« loca- taire »), les écrit en ligatures (« ﬁ ») ; et le modèle coupe ses citations (« … », « […] ») ou recolle un
// libellé et son montant qu'un tableau écrit loin l'un de l'autre.
//
// Maintenant : on compare lettres et chiffres seuls (ni espaces, ni ponctuation, ni accents, ni casse, ligatures
// défaites), la citation entière d'abord ; à défaut, chaque morceau entre deux « … » se recolle mot à mot sur la page,
// des plus longues suites de mots retrouvées, et ce qui reste (un montant dans une autre colonne) se cherche autour.
// On surligne chaque morceau retrouvé, pas ce qu'il y a entre eux.

/** Pure : les lettres et chiffres du texte, en minuscules sans accents, et pour chacun son index d'origine. */
export function lettresAvecCarte(texte) {
  const brut = String(texte || "");
  const carte = [];
  let sortie = "";
  for (let i = 0; i < brut.length; i++) {
    // NFKD défait aussi les ligatures (« ﬁ » → « fi ») et les exposants.
    const c = brut[i].normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
    for (const ch of c) {
      if (/[a-z0-9]/.test(ch)) { sortie += ch; carte.push(i); }
    }
  }
  return { texte: sortie, carte };
}

const motsDe = (texte) => String(texte || "").split(/\s+/).map((m) => lettresAvecCarte(m).texte).filter(Boolean);
const longueurDe = (mots, i, k) => mots.slice(i, i + k).join("").length;

const COUVERTURE_MIN = 0.4;
const ANCRE_MIN = 10;
// Ce qui reste d'un morceau (un montant, une date) se cherche à cette distance de ce qu'on a déjà lu.
const AUTOUR = 900;
// Les coupures du modèle : « … », « ... », « […] », « (...) ».
const COUPURE = /\s*(?:\[\s*(?:\.{3}|…)\s*\]|\(\s*(?:\.{3}|…)\s*\)|\.{3,}|…)\s*/;

// Depuis `pos`, la plus longue suite de mots (à partir du mot i) qu'on lit sur la page sans s'éloigner de plus de
// `portee` lettres : [nombre de mots, index sur la page] ou null.
function plusLongueSuite(page, mots, i, pos, portee) {
  let lo = 0;
  let hi = mots.length - i;
  let trouve = null;
  while (lo < hi) {
    const k = Math.ceil((lo + hi + 1) / 2);
    const j = page.indexOf(mots.slice(i, i + k).join(""), pos);
    if (j >= 0 && (portee == null || j - pos <= portee)) { lo = k; trouve = [k, j]; } else hi = k - 1;
  }
  return trouve;
}

// Un morceau de citation recollé à partir d'une ancre (k0 mots dès le mot i0, lus à l'index `debut` de la page) :
// ses fragments [début, fin) sur la page, les mots non retrouvés, les lettres retrouvées.
function recoller(page, mots, i0, k0, debut) {
  const fragments = [[debut, debut + longueurDe(mots, i0, k0)]];
  let lettres = longueurDe(mots, i0, k0);
  let pos = fragments[0][1];
  const restes = mots.slice(0, i0).map((_, i) => i);
  let i = i0 + k0;
  while (i < mots.length) {
    const reste = longueurDe(mots, i, mots.length - i);
    const s = plusLongueSuite(page, mots, i, pos, Math.max(40, Math.round(reste * 0.5)));
    const longueur = s ? longueurDe(mots, i, s[0]) : 0;
    // Un mot court seul se retrouve partout : il ne compte que collé à ce qui précède.
    if (s && (longueur >= 6 || s[1] === pos)) {
      const dernier = fragments[fragments.length - 1];
      if (s[1] - dernier[1] <= 3) dernier[1] = s[1] + longueur; else fragments.push([s[1], s[1] + longueur]);
      lettres += longueur;
      pos = s[1] + longueur;
      i += s[0];
    } else { restes.push(i); i += 1; }
  }
  return { fragments, restes, lettres };
}

// L'endroit le plus proche de [debut, fin) où `texte` se lit en mots entiers (« 6000 » n'est pas dans « 06000 ») :
// l'index sur la page, ou -1. `entier(i, j)` dit si [i, j) commence et finit sur une frontière de mot.
function lePlusProche(page, texte, debut, fin, entier) {
  let meilleur = -1;
  let ecart = Infinity;
  for (let j = page.indexOf(texte, Math.max(0, debut - AUTOUR)); j >= 0 && j <= fin + AUTOUR; j = page.indexOf(texte, j + 1)) {
    const e = j >= fin ? j - fin : j + texte.length <= debut ? debut - (j + texte.length) : 0;
    if (e < ecart && entier(j, j + texte.length)) { meilleur = j; ecart = e; }
  }
  return meilleur;
}

// Les mots non retrouvés, par suites contiguës, cherchés autour de ce qu'on a lu (un montant dans une autre colonne).
function autour(page, mots, restes, debut, fin, entier) {
  const fragments = [];
  let lettres = 0;
  for (let a = 0; a < restes.length;) {
    let b = a;
    while (b + 1 < restes.length && restes[b + 1] === restes[b] + 1) b += 1;
    const suite = mots.slice(restes[a], restes[b] + 1);
    // Chaque sous-suite, la plus longue d'abord, d'au moins 4 lettres dont un chiffre ou de 8 lettres.
    for (let i = 0; i < suite.length;) {
      let k = suite.length - i;
      let j = -1;
      for (; k > 0; k--) {
        j = lePlusProche(page, suite.slice(i, i + k).join(""), debut, fin, entier);
        if (j >= 0) break;
      }
      const texte = k > 0 ? suite.slice(i, i + k).join("") : "";
      if (j >= 0 && (texte.length >= 8 || (texte.length >= 4 && /\d/.test(texte)))) {
        fragments.push([j, j + texte.length]);
        lettres += texte.length;
        i += k;
      } else i += 1;
    }
    a = b + 1;
  }
  return { fragments, lettres };
}

// Un morceau de citation (sans coupure) sur la page, à partir de `depuis` : le meilleur recollement, ou null.
function placerMorceau(page, morceau, depuis = 0, entier = () => true) {
  const mots = motsDe(morceau);
  const total = longueurDe(mots, 0, mots.length);
  if (!total) return null;
  const exact = page.indexOf(mots.join(""), depuis);
  if (exact >= 0) return { fragments: [[exact, exact + total]], lettres: total, total };
  let meilleur = null;
  let ancres = 0;
  for (let i0 = 0; i0 < mots.length && ancres < 4; i0++) {
    const s = plusLongueSuite(page, mots, i0, depuis, null);
    if (!s || longueurDe(mots, i0, s[0]) < Math.min(ANCRE_MIN, total)) continue;
    ancres += 1;
    const ancre = mots.slice(i0, i0 + s[0]).join("");
    // Chaque endroit où l'ancre se lit (cinq au plus) : on garde celui qui recolle le plus du morceau.
    for (let j = page.indexOf(ancre, depuis), n = 0; j >= 0 && n < 5; j = page.indexOf(ancre, j + 1), n++) {
      const r = recoller(page, mots, i0, s[0], j);
      const debut = r.fragments[0][0];
      const fin = r.fragments[r.fragments.length - 1][1];
      const plus = autour(page, mots, r.restes, debut, fin, entier);
      const essai = { fragments: [...r.fragments, ...plus.fragments], lettres: r.lettres + plus.lettres, total };
      if (!meilleur || essai.lettres > meilleur.lettres) meilleur = essai;
    }
    if (meilleur && meilleur.lettres >= 0.9 * total) break;
    i0 += s[0] - 1;
  }
  return meilleur;
}

/**
 * Pure : où la citation se lit dans le texte, ou null. `fragments` : les morceaux [début, fin) à surligner, dans le
 * texte d'origine ; `debut` et `fin` : du premier au dernier ; `couverture` (0 à 1) : la part des lettres de la
 * citation retrouvées.
 */
export function chercherPassage(texteBrut, citation) {
  if (!texteBrut || !citation) return null;
  const page = lettresAvecCarte(texteBrut);
  const cible = lettresAvecCarte(citation).texte;
  if (cible.length < 8 || !page.texte) return null;
  const vers = ([d, f]) => [page.carte[d], page.carte[f - 1] + 1];
  const exact = page.texte.indexOf(cible);
  if (exact >= 0) return { fragments: [vers([exact, exact + cible.length])], debut: page.carte[exact], fin: page.carte[exact + cible.length - 1] + 1, couverture: 1 };

  // Une frontière de mot dans le texte d'origine : rien avant ou après qui soit une lettre ou un chiffre.
  const alnum = (c) => !!c && /[\p{L}\p{N}]/u.test(c);
  const entier = (d, f) => !alnum(texteBrut[page.carte[d] - 1]) && !alnum(texteBrut[page.carte[f - 1] + 1]);
  const fragments = [];
  let lettres = 0;
  let depuis = 0;
  for (const morceau of String(citation).split(COUPURE).filter((m) => lettresAvecCarte(m).texte.length >= 3)) {
    // Un morceau se lit après le précédent ; sinon n'importe où sur la page.
    const r = placerMorceau(page.texte, morceau, depuis, entier) || (depuis ? placerMorceau(page.texte, morceau, 0, entier) : null);
    if (!r) continue;
    fragments.push(...r.fragments);
    lettres += r.lettres;
    depuis = Math.max(...r.fragments.map((f) => f[1]));
  }
  const couverture = Math.min(1, lettres / cible.length);
  if (!fragments.length || couverture < COUVERTURE_MIN) return null;
  fragments.sort((a, b) => a[0] - b[0]);
  const fusionnes = [];
  for (const f of fragments) {
    const dernier = fusionnes[fusionnes.length - 1];
    if (dernier && f[0] <= dernier[1] + 3) dernier[1] = Math.max(dernier[1], f[1]); else fusionnes.push([...f]);
  }
  const enOrigine = fusionnes.map(vers);
  return { fragments: enOrigine, debut: enOrigine[0][0], fin: enOrigine[enOrigine.length - 1][1], couverture };
}

/** Pure : [début, fin] du passage dans le texte d'origine (du premier au dernier morceau), ou null. */
export function trouverPassage(texteBrut, citation) {
  const r = chercherPassage(texteBrut, citation);
  return r ? [r.debut, r.fin] : null;
}
