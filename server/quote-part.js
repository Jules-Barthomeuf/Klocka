// La quote-part d'un lot de copropriété (1er déc. 2026, Jules : « souvent c'est en nombre de tantièmes », puis « un champ
// de texte libre ») : la case garde ce qu'on y tape (97/1000, 970 tantièmes généraux, 9,7 %). Une valeur ancienne, en
// nombre, se lit en pourcentage. La lecture du règlement ramène ses tantièmes en pourcentage pour chiffrer les charges.

/** Pure : la quote-part telle que la page la montre. 9.7 → « 9,7 % », « 97/1000 » → « 97/1000 », rien → « ». */
export function quotePartAffichee(v) {
  if (typeof v === 'number') return v > 0 ? `${v.toLocaleString('fr-FR')} %` : '';
  return String(v ?? '').trim();
}

/** Pure : un nombre tapé à la française. « 9,7 » → 9.7, « 1 200,50 € » → 1200.5 ; sinon null. */
export function nombreFrancais(texte) {
  if (typeof texte === 'number') return Number.isFinite(texte) ? texte : null;
  let t = String(texte ?? '').replace(/[\s\u00a0\u202f€%]/g, '');
  if (!t) return null;
  // Avec une virgule, les points sont des séparateurs de milliers (« 1.200,50 »).
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Pure : la quote-part en pourcentage, depuis « 9,7 », « 9,7 % », « 97/1000 », « 970/10 000 èmes »
 * ou « 97 tantièmes sur 1000 » ; null si rien ne se lit. Le dénominateur des tantièmes est une puissance de dix
 * (100, 1 000, 10 000…), pour ne pas prendre une date (12/03) pour une fraction.
 */
export function quotePartEnPourcent(texte) {
  if (texte == null || texte === '') return null;
  if (typeof texte === 'number') return Number.isFinite(texte) ? texte : null;
  const t = String(texte);
  const fraction = t.match(/(\d+(?:[.,]\d+)?)\s*(?:tanti[eè]mes?\s*)?(?:\/|sur)\s*(\d[\d\s\u00a0\u202f.]*\d)/i);
  if (fraction) {
    const num = nombreFrancais(fraction[1]);
    const den = fraction[2].replace(/\D/g, '');
    if (num != null && /^10{2,}$/.test(den)) return Math.round((num / Number(den)) * 100 * 1e4) / 1e4;
  }
  const pourcent = t.match(/(\d+(?:[.,]\d+)?)\s*%/);
  if (pourcent) return nombreFrancais(pourcent[1]);
  return nombreFrancais(t);
}
