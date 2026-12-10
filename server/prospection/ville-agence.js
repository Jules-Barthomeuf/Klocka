/** Pure : la ville d'une agence. Celle de sa liste ; dans « À appeler » (8 déc. 2026, les agents ajoutés depuis l'extension), la sienne : cette liste n'est pas une ville. */
export const villeDeLAgence = (a, l) => (horsVille(l) ? a?.ville || null : l?.ville || a?.ville || null);
/** Pure : une liste qui n'est pas une ville : « À appeler » (l'extension) et « Mandataires » (10 déc. 2026). */
export const horsVille = (l) => ['extension', 'mandataires'].includes(l?.source);
