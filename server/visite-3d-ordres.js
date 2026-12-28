// Les retouches instantanées de la visite virtuelle (28 déc. 2026, Jules : « qu'ils puissent modifier en quelques secondes
// sans les crédits API » ; « je ne veux pas qu'il refasse la visite complète à chaque modification »). Sans IA : le chat
// de la visite reconnaît quelques phrases simples et change visite.json seul, sur place. Ce qu'il ne reconnaît pas part à
// Klock sur le Mac (server/visite-3d.js, envoyerMessage), qui ne refait que les images touchées.
//
// Reconnu : renommer une pièce, sa description, la pièce de départ, cacher ou remettre une pièce, le titre et le
// sous-titre de la visite, une surface, un point « à vérifier » (ajouter, retirer), et « annule ».

/** Pure : minuscules sans accents, caractère pour caractère (même longueur que le texte, pour reprendre l'original). */
const plat = (t) => [...String(t || '')].map((c) => {
  const d = c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  return d.length === 1 ? d : c;
}).join('').replace(/[’`]/g, "'");
const nettoyer = (t) => String(t || '').trim().replace(/^[«"“'\s]+|[»"”'\s.!]+$/g, '').trim();
const sansArticle = (t) => plat(nettoyer(t)).replace(/^(la piece |la salle |piece |la |le |les |l')/, '').trim();
const majuscule = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/** Pure : la pièce que désigne `q` ; `{ ambigu: [noms] }` si plusieurs ; null si aucune. */
export function trouverPiece(V, q) {
  const pieces = V?.pieces || [];
  const brut = plat(nettoyer(q)), sa = sansArticle(q);
  if (!sa) return null;
  const exactes = pieces.filter((p) => plat(p.nom) === brut || sansArticle(p.nom) === sa || plat(p.id) === brut);
  if (exactes.length === 1) return exactes[0];
  const proches = pieces.filter((p) => { const n = sansArticle(p.nom); return n.includes(sa) || (n.length > 3 && sa.includes(n)); });
  if (proches.length === 1) return proches[0];
  if (proches.length > 1) return { ambigu: proches.map((p) => p.nom) };
  return null;
}

// Chaque ordre : une forme sur le texte à plat, et ce qu'il fait. Les groupes reprennent le texte d'origine (casse,
// accents) grâce aux indices.
const ORDRES = [
  { forme: /^(?:annule|annuler|reviens en arriere|retour en arriere|defais)\b/, faire: () => ({ annuler: true }) },
  {
    forme: /^(?:change |modifie |mets )?(?:le )?sous[- ]titre(?: de la visite)?\s*(?::|en|est|=)\s*(.+)$/,
    faire: (V, [t]) => ({ visite: { ...V, sous_titre: nettoyer(t) }, reponse: `C'est fait : le sous-titre de la visite est « ${nettoyer(t)} ».` }),
  },
  {
    forme: /^(?:(?:change |modifie |mets )?(?:le )?titre(?: de la visite)?\s*(?::|en|est|=)|renomme la visite en)\s*(.+)$/,
    faire: (V, [t]) => ({ visite: { ...V, titre: nettoyer(t) }, reponse: `C'est fait : la visite s'appelle « ${nettoyer(t)} ».` }),
  },
  {
    forme: /^ajoute(?: un point)?\s+(?:a|dans|aux?)\s+(?:points? )?(?:a )?verifier\s*:?\s*(.+)$/,
    faire: (V, [t]) => {
      const [titre, ...reste] = nettoyer(t).split(/\s+:\s+|\s+-\s+|,\s+|:\s+/);
      const point = { titre: majuscule(titre), texte: majuscule(reste.join(', ')) || '' };
      const av = V.a_verifier || { intro: '', points: [] };
      return { visite: { ...V, a_verifier: { ...av, points: [...(av.points || []), point] } }, reponse: `C'est fait : « ${point.titre} » est dans « À vérifier sur place ».` };
    },
  },
  {
    forme: /^(?:retire|enleve|supprime)(?: le point)?\s+(?:de |des |dans )?(?:a verifier|la liste a verifier)\s*:?\s*(.+)$|^(?:retire|enleve|supprime)(?: le point)?\s+(.+?)\s+(?:de|des|dans)\s+(?:a verifier|la liste a verifier)$/,
    faire: (V, [a, b]) => {
      const q = sansArticle(a || b);
      const points = V.a_verifier?.points || [];
      const garde = points.filter((p) => !sansArticle(p.titre).includes(q));
      if (garde.length === points.length) return { reponse: `Je ne trouve pas « ${nettoyer(a || b)} » dans « À vérifier sur place ».` };
      if (points.length - garde.length > 1) return { reponse: `Plusieurs points correspondent : ${points.filter((p) => !garde.includes(p)).map((p) => p.titre).join(', ')}. Lequel ?` };
      return { visite: { ...V, a_verifier: { ...V.a_verifier, points: garde } }, reponse: `C'est fait : « ${points.find((p) => !garde.includes(p)).titre} » est retiré de « À vérifier sur place ».` };
    },
  },
  {
    forme: /^(?:la )?surface (?:de |du |des |d')\s*(.+?)\s*(?::|=|est de|est|fait|passe a|->)\s*(\d[\d\s]*(?:[.,]\d+)?)\s*(?:m2|m²|m)?$/,
    faire: (V, [nom, val]) => {
      const n = Number(String(val).replace(/\s/g, '').replace(',', '.'));
      const q = sansArticle(nom);
      const lignes = (V.surfaces?.niveaux || []).flatMap((niv, i) => (niv.lignes || []).map((l, j) => ({ i, j, nom: l[0], niveau: niv.nom })));
      let t = lignes.filter((l) => sansArticle(l.nom) === q);
      if (t.length !== 1) t = lignes.filter((l) => sansArticle(l.nom).includes(q) || sansArticle(`${l.nom} ${l.niveau}`).includes(q));
      if (!t.length) return null;
      if (t.length > 1) return { reponse: `Plusieurs surfaces correspondent : ${t.map((l) => `${l.nom} (${l.niveau})`).join(', ')}. Laquelle ?` };
      const s = structuredClone(V.surfaces);
      const somme = (x) => Math.round(x.niveaux.flatMap((niv) => niv.lignes.map((l) => l[1])).reduce((a, b) => a + b, 0) * 100) / 100;
      const recalcul = Math.abs(somme(s) - (s.total || 0)) < 0.02;
      s.niveaux[t[0].i].lignes[t[0].j][1] = n;
      if (recalcul) s.total = somme(s);
      const m2 = (x) => `${String(x).replace('.', ',')} m²`;
      return { visite: { ...V, surfaces: s }, reponse: `C'est fait : ${t[0].nom} (${t[0].niveau}) passe à ${m2(n)}${recalcul ? `, total ${m2(s.total)}` : ''}.` };
    },
  },
  {
    forme: /^(?:(?:la )?(?:description|sous[- ]titre|legende|texte) (?:de |du |des |d')\s*(.+?)\s*(?::|=|->)|decris\s+(.+?)\s*:)\s*(.+)$/,
    piece: true,
    faire: (V, [, , t], p) => ({ visite: remplacerPiece(V, p, { sous: nettoyer(t) }), reponse: `C'est fait : sous « ${p.nom} », on lit « ${nettoyer(t)} ».` }),
  },
  {
    forme: /^(?:renomme|rebaptise|appelle|nomme)\s+(.+?)\s+(?:en|:|->|→)\s+(.+)$|^(?:change|modifie)\s+le nom (?:de |du |des |d')\s*(.+?)\s+(?:en|par|:|->)\s+(.+)$|^(.+?)\s+s'appelle(?: maintenant| desormais)?\s+(.+)$/,
    piece: true,
    faire: (V, g, p) => {
      const nom = majuscule(nettoyer(g[1] ?? g[3] ?? g[5]));
      return { visite: remplacerPiece(V, p, { nom }), reponse: `C'est fait : « ${p.nom} » s'appelle maintenant « ${nom} ».` };
    },
    cible: (g) => g[0] ?? g[2] ?? g[4],
  },
  {
    forme: /^(?:commence|demarre|debute|ouvre|lance)(?: la visite)?\s+(?:par|dans|sur|a|au|aux|avec|en)\s+(.+)$|^(?:la )?(?:piece de )?depart\s*(?::|=|dans|par|en|est|sur)\s*(.+)$|^mets le depart\s+(?:dans|sur|a|en|au)\s+(.+)$/,
    piece: true,
    faire: (V, g, p) => ({ visite: { ...remplacerPiece(V, p, { cachee: undefined }), depart: p.id }, reponse: `C'est fait : la visite commence par « ${p.nom} ».` }),
    cible: (g) => g[0] ?? g[1] ?? g[2],
  },
  {
    forme: /^(?:cache|masque|retire|enleve|supprime)(?: la piece)?\s+(.+)$/,
    piece: true,
    faire: (V, g, p) => {
      const visibles = V.pieces.filter((x) => !x.cachee && x.id !== p.id);
      if (!visibles.length) return { reponse: 'C\'est la dernière pièce visible : elle reste.' };
      const depart = V.depart === p.id ? visibles[0].id : V.depart;
      const dit = V.depart === p.id ? ` La visite commence maintenant par « ${visibles[0].nom} ».` : '';
      return { visite: { ...remplacerPiece(V, p, { cachee: true }), depart }, reponse: `C'est fait : « ${p.nom} » est cachée. Rien n'est effacé : « remets ${p.nom} » la fait revenir.${dit}` };
    },
  },
  {
    forme: /^(?:remets|reaffiche|affiche|montre|retablis|fais revenir)(?: la piece)?\s+(.+)$/,
    piece: true,
    faire: (V, g, p) => (p.cachee ? { visite: remplacerPiece(V, p, { cachee: undefined }), reponse: `C'est fait : « ${p.nom} » est de retour dans la visite.` } : { reponse: `« ${p.nom} » est déjà dans la visite.` }),
  },
];

function remplacerPiece(V, p, champs) {
  return {
    ...V,
    pieces: V.pieces.map((x) => {
      if (x.id !== p.id) return x;
      const y = { ...x, ...champs };
      for (const k of Object.keys(champs)) if (champs[k] === undefined) delete y[k];
      return y;
    }),
  };
}

/**
 * Pure : ce que le chat fait d'un message. `null` : pas reconnu, le message part à Klock. Sinon `{ reponse }` (une
 * question, un refus), `{ visite, reponse }` (visite.json changé) ou `{ annuler: true }`.
 */
export function comprendre(texte, V) {
  const orig = String(texte || '').trim().replace(/\s+/g, ' ');
  if (!orig || orig.length > 300 || !V) return null;
  const aPlat = plat(orig).replace(/[.!]+$/, '');
  for (const o of ORDRES) {
    const m = new RegExp(o.forme.source, 'd').exec(aPlat);
    if (!m) continue;
    const g = m.indices.slice(1).map((ix) => (ix ? orig.slice(ix[0], ix[1]) : undefined));
    if (o.piece) {
      const cible = o.cible ? o.cible(g) : g.find((x) => x !== undefined);
      const p = trouverPiece(V, cible);
      if (!p) continue; // pas une pièce : peut-être une demande pour Klock (« retire les tables de la salle »)
      if (p.ambigu) return { reponse: `Quelle pièce : ${p.ambigu.join(', ')} ?` };
      const r = o.faire(V, g, p);
      if (r) return r;
      continue;
    }
    const r = o.faire(V, g);
    if (r) return r;
  }
  return null;
}
