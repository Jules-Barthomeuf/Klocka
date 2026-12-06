// La couleur choisie dans Personnalisation (réglage « Couleur » : Basalte, Prusse, Azur, Émeraude, Framboise, Graphite, Pétrole) pour les
// données qui la portent : le cash-flow du simulateur, les honoraires Klocka du budget (5 déc. 2026, Jules : « si je
// choisis Azur, ça doit être bleu ; Framboise, rose »). Le halo garde sa version sombre ; ici, sa version franche,
// `--k-couleur-rgb` (index.css), posée par le thème et la teinte choisie : rien à recalculer, le CSS suit.

/** Pure : deux triplets CSS (« 242 242 240 ») sont-ils la même couleur, à quelques unités près ? */
export function memeCouleur(a, b) {
  const lire = (t) => String(t || "").trim().split(/[\s,]+/).map(Number).filter((n) => Number.isFinite(n));
  const x = lire(a); const y = lire(b);
  if (x.length < 3 || y.length < 3) return false;
  return x.slice(0, 3).every((v, i) => Math.abs(v - y[i]) <= 24);
}

/** La couleur choisie, en CSS. Garde la forme d'un hook pour ses appels ; `_repli` ne sert plus. */
export function useCouleurAccent(_repli = null) {
  return "rgb(var(--k-couleur-rgb))";
}
