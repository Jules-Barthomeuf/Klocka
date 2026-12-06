// L'écriture des chiffres de la refonte « tableau de bord » (4 déc. 2026, design system, § 2) : le nombre, puis son
// unité en petit et en gris, juste après. Moins d'un million : les euros complets, une espace entre les milliers, jamais
// « k€ ». Un million et plus : en millions (« 1,65 M € »). Ces fonctions rendent le nombre et l'unité à part ; l'écran
// les pose (components/socle/Chiffre.jsx).

const ESPACE = "\u00a0"; // une espace insécable pleine, comme la maquette (« 410 000 »)

/** Pure : un entier avec une espace fine entre les milliers (« 225 000 »). */
export function milliers(n) {
  return String(Math.round(Math.abs(Number(n) || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ESPACE);
}

/** Pure : un nombre à la française, au plus `decimales` chiffres après la virgule, sans zéro inutile (« 6,3 », « 6 »). */
export function decimal(n, decimales = 1) {
  const v = Number(n);
  if (!Number.isFinite(v)) return "";
  const f = 10 ** decimales;
  const r = Math.round(v * f) / f;
  const [ent, dec] = String(Math.abs(r)).split(".");
  return `${r < 0 ? "-" : ""}${milliers(ent)}${dec ? `,${dec}` : ""}`;
}

/** Pure : un montant en euros, { nombre, unite } ; null sans montant. */
export function montant(n) {
  const v = Number(n);
  if (!Number.isFinite(v) || v <= 0) return null;
  if (v >= 1_000_000) return { nombre: decimal(v / 1_000_000, 2), unite: "M €" };
  return { nombre: milliers(v), unite: "€" };
}

/** Pure : des euros complets, même au-delà du million (« 1 450 000 € » : le prix sur une carte de la page Dossiers). */
export function euros(n) {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? { nombre: milliers(v), unite: "€" } : null;
}

/** Pure : un pourcentage, { nombre, unite } ; null sans valeur. */
export function pourcent(n, decimales = 1) {
  if (n == null || n === "") return null;
  const v = Number(n);
  if (!Number.isFinite(v)) return null;
  return { nombre: decimal(v, decimales), unite: "%" };
}

/** Pure : depuis quand (« il y a 10 min », « il y a 2 h », « hier », « il y a 3 j », « 12 nov. »). */
export function ilYa(iso, maintenant = Date.now()) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return "";
  const s = Math.max(0, (maintenant - t) / 1000);
  if (s < 60) return "à l'instant";
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  const jour = (x) => new Date(x).toDateString();
  if (s < 86400 && jour(t) === jour(maintenant)) return `il y a ${Math.floor(s / 3600)} h`;
  if (jour(t) === jour(maintenant - 86400000)) return "hier";
  if (s < 7 * 86400) return `il y a ${Math.max(2, Math.round(s / 86400))} j`;
  return new Date(t).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}
