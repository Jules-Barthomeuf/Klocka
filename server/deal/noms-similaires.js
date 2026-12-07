// Les dossiers au nom proche de celui qu'on crée (7 déc. 2026, Jules : « s'il y en a un avec le même nom, ça met un message
// pour dire : vous avez déjà un dossier avec un nom similaire, le créer quand même »). Pur, sans IA.

const VIDES = new Set(['a', 'au', 'aux', 'de', 'des', 'du', 'd', 'l', 'la', 'le', 'les', 'en', 'et', 'sur', 'rue', 'avenue', 'boulevard', 'place', 'local', 'commercial', 'murs', 'dossier']);

/** Le nom sans accents, majuscules ni ponctuation. */
export const nomNormalise = (nom) => String(nom || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/[^a-z0-9]+/g, ' ').trim();

/** Une faute de frappe : une lettre de différence dans un mot d'au moins cinq lettres. */
function memeMot(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1 || /\d/.test(a + b)) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  let j = 0;
  while (j < Math.min(a.length, b.length) - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j += 1;
  return Math.max(a.length, b.length) - i - j <= 1;
}

/** Deux noms proches : les mêmes, ou tous les mots utiles du plus court dans l'autre. Deux numéros différents : deux biens. */
export function nomsProches(a, b) {
  const na = nomNormalise(a);
  const nb = nomNormalise(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const mots = (n) => [...new Set(n.split(' '))].filter((m) => !VIDES.has(m));
  const chiffres = (n) => n.filter((m) => /^\d+$/.test(m));
  const [court, long] = [mots(na), mots(nb)].sort((x, y) => x.length - y.length);
  if (!court.length) return false;
  if (chiffres(court).length && chiffres(long).length && !chiffres(court).some((m) => chiffres(long).includes(m))) return false;
  // Un seul mot (« Suez ») : seulement s'il ouvre l'autre nom, sinon une ville ramènerait tous ses dossiers.
  if (court.length === 1) return !/^\d+$/.test(court[0]) && memeMot(court[0], long[0]);
  return court.every((m) => long.some((x) => memeMot(m, x)));
}

/** Les dossiers au nom proche, le nom identique d'abord, cinq au plus. */
export function dossiersSimilaires(nom, dossiers) {
  const n = nomNormalise(nom);
  return (dossiers || []).filter((d) => !d.archived && nomsProches(nom, d.titre))
    .sort((a, b) => (nomNormalise(b.titre) === n) - (nomNormalise(a.titre) === n))
    .slice(0, 5).map((d) => ({ deal_id: d.deal_id, titre: d.titre }));
}
