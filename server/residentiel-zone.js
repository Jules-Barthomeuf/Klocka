// La zone du résidentiel d'un projet, choisie à la main (15 déc. 2026, Jules : « au lieu de mettre quartier Montsouris,
// on va mettre la ville de Paris ; en mode édition, à droite de Évolution du prix du résidentiel, on peut juste l'éditer,
// ça va juste recalculer le truc »). On tape un quartier de la ville du projet (« Montsouris ») ou une commune
// (« Paris ») ; Le Figaro donne le prix au m² et ses évolutions sur 1 et 5 ans à cette échelle. La page garde le résultat
// sur le projet (residentiel_zone) et redessine la courbe. Le Figaro se lit sans frais, comme pour le reste du Marché.

const sansAccents = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[-'’_]/g, ' ').replace(/\s+/g, ' ').trim();

/** Le quartier de la carte que le texte désigne : le nom exact, ou (`approche`) un nom qui le contient. */
export function quartierNomme(quartiers, texte, { approche = true } = {}) {
  const t = sansAccents(texte);
  if (!t) return null;
  const liste = (quartiers || []).filter((q) => q?.nom);
  return liste.find((q) => sansAccents(q.nom) === t)
    || (approche ? liste.find((q) => sansAccents(q.nom).includes(t)) : null)
    || null;
}

const zoneDe = (zone, echelle, nom, chiffres, lien) => (chiffres?.prix?.median ? {
  zone,
  echelle,
  nom,
  prix_m2: chiffres.prix.median,
  evo1: chiffres.prix.sur_1_an ?? null,
  evo5: chiffres.prix.sur_5_ans ?? null,
  lien: lien || null,
  source: 'Le Figaro Immobilier',
  le: new Date().toISOString(),
} : null);

async function communeParNom(nom) {
  const r = await fetch(`https://geo.api.gouv.fr/communes?nom=${encodeURIComponent(nom)}&fields=nom,code&boost=population&limit=1`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) return null;
  const [c] = await r.json();
  return c?.code ? { code: c.code, nom: c.nom } : null;
}

/**
 * Le résidentiel d'une zone tapée pour un projet. Les lecteurs sont injectables pour les tests.
 * @returns {Promise<{ok: true, zone: object} | {ok: false, error: string}>}
 */
export async function residentielDeZone(projet, texte, {
  figaro = async (t, opts) => (await import('./figaro.js')).prixResidentiel(t, opts),
  pageQuartier = async (lien, referer) => (await import('./figaro.js')).chiffresDeLaPage(lien, referer),
  commune = communeParNom,
  adresse = async (p) => (await import('../src/lib/adresse-projet.js')).adresseAChercher(p),
} = {}) {
  const zone = String(texte || '').trim().slice(0, 80);
  if (!zone) return { ok: false, error: 'Tapez un quartier ou une ville.' };

  // La commune du projet et sa carte des quartiers (gardée trente jours par figaro.js).
  const texteAdresse = await adresse(projet);
  const base = texteAdresse ? await figaro(texteAdresse).catch(() => null) : null;
  const ici = base?.ok ? base.resultat : null;
  if (ici && sansAccents(ici.commune?.nom) === sansAccents(zone)) {
    const z = zoneDe(zone, 'commune', ici.commune.nom, ici.commune, ici.commune.lien || ici.lien);
    if (z) return { ok: true, zone: z };
  }
  const quartier = async (q) => {
    const chiffres = q.lien ? await pageQuartier(q.lien, ici.lien).catch(() => null) : null;
    return zoneDe(zone, 'quartier', q.nom, chiffres || { prix: { median: q.prix } }, q.lien);
  };
  const exact = ici ? quartierNomme(ici.carte?.quartiers, zone, { approche: false }) : null;
  const zq = exact ? await quartier(exact) : null;
  if (zq) return { ok: true, zone: zq };

  // Une autre commune : son prix à l'échelle de la commune, sans quartier. Son nom exact passe avant un quartier qui
  // contient seulement le mot (« Lyon » est la ville, pas « Aligre-Gare de Lyon »).
  const c = await commune(zone).catch(() => null);
  const approche = ici ? quartierNomme(ici.carte?.quartiers, zone) : null;
  if (approche && !(c && sansAccents(c.nom) === sansAccents(zone))) {
    const z = await quartier(approche);
    if (z) return { ok: true, zone: z };
  }
  if (c) {
    const r = await figaro(c.nom, { commune: c }).catch(() => null);
    const z = r?.ok ? zoneDe(zone, 'commune', r.resultat.commune?.nom || c.nom, r.resultat.commune, r.resultat.commune?.lien || r.resultat.lien) : null;
    if (z) return { ok: true, zone: z };
    return { ok: false, error: `Le Figaro ne publie pas de prix pour ${c.nom}.` };
  }
  return { ok: false, error: `« ${zone} » : ni un quartier de ${ici?.commune?.nom || 'la ville du projet'}, ni une commune connue.` };
}
