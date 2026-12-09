/** Pure : la ville d'une agence. Celle de sa liste ; dans « À appeler » (8 déc. 2026, les agents ajoutés depuis l'extension), la sienne : cette liste n'est pas une ville. */
export const villeDeLAgence = (a, l) => (l?.source === 'extension' ? a?.ville || null : l?.ville || a?.ville || null);
