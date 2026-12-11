// Plusieurs à la fois, pas tous (11 déc. 2026, Jules : « préanalyser plus rapidement ») : les fiches d'un même mail se lisaient
// l'une après l'autre, une minute chacune. `n` à la fois, dans l'ordre de la liste ; une erreur s'arrête à son élément, sauf `strict`.

/** Fait `faire(x, i)` pour chaque élément, `n` à la fois ; rend les résultats dans l'ordre. */
export async function parPaquets(liste, n, faire, { strict = false } = {}) {
  const sorties = new Array(liste.length);
  let i = 0;
  let premiere = null;
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, liste.length)) }, async () => {
    while (i < liste.length && !premiere) {
      const k = i; i += 1;
      try { sorties[k] = await faire(liste[k], k); } catch (e) { if (strict) premiere = premiere || e; else sorties[k] = { erreur: e?.message || String(e) }; }
    }
  }));
  if (premiere) throw premiere;
  return sorties;
}
