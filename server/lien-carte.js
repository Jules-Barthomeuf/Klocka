// Le lien d'une carte de page (Pappers, BODACC, Géorisques, avis Google, site, réseaux) se remplace à la main dans
// l'éditeur (1er déc. 2026, Jules : « importer un lien qu'on veut à la place du lien actuel, pour tout »). Les cartes
// calculées (Pappers, BODACC, Géorisques, résumé des avis) gardent le lien collé dans `liens_remplaces[cle]` ; vide, la
// carte reprend le lien calculé.

/** Pure : le lien collé à la main pour cette carte, sinon celui calculé. */
export function lienDeCarte(project, cle, defaut = null) {
  const colle = String(project?.liens_remplaces?.[cle] || '').trim();
  return colle || defaut;
}

/** Pure : une adresse web tapée ou collée, complétée de https:// ; « » si rien, null si ce n'en est pas une. */
export function adresseWeb(texte) {
  const t = String(texte || '').trim();
  if (!t) return '';
  if (/\s/.test(t)) return null;
  const url = /^https?:\/\//i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(url);
    return u.hostname.includes('.') ? u.href : null;
  } catch {
    return null;
  }
}
