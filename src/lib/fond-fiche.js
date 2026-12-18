import { useEffect, useState } from "react";

// Le fond des fiches, réglable (18 déc. 2026, Jules : « revoir le fond de la carte d'une personne ou d'une agence ;
// teste autre chose ; que je puisse moi-même changer les trucs »). La planche /PlancheFondFiche montre des versions et des
// curseurs ; « Utiliser sur mes fiches » garde le réglage dans ce navigateur, et le panneau des fiches (FicheDossier.jsx,
// PanneauFlottant) le lit. Sans réglage gardé, la fiche garde le fond choisi le 17 déc. (« noir, la D », halo en haut).
// Couleurs : seulement les jetons du thème (variables --k-…-rgb), jamais d'hexadécimal.

const CLE = "klocka-fond-fiche";

export const COULEURS = [
  ["choisie", "Couleur choisie", "--k-halo-rgb"],
  ["menthe", "Menthe", "--k-menthe-rgb"],
  ["pervenche", "Pervenche", "--k-pervenche-rgb"],
  ["or", "Or", "--k-or-rgb"],
  ["encre", "Blanc", "--k-encre-rgb"],
];
export const FONDS = [
  ["page", "Noir de la page"],
  ["surface", "Surface grise"],
  ["carte", "Gris très léger"],
  ["degrade", "Dégradé de couleur"],
  ["verre", "Verre"],
];
export const FORMES = [["haut", "En haut"], ["large", "Large"], ["coin", "Dans le coin"], ["bas", "En bas"]];

// Le réglage de tout le monde : celui que Jules a choisi sur la planche le 18 déc. 2026 (fond en dégradé de la couleur
// choisie, halo 0,28 en haut, voile 50 % flouté 20 px). Il vaut en local et en ligne ; un réglage gardé dans un navigateur
// par « Utiliser sur mes fiches » ne vaut que là, tant qu'il n'est pas recopié ici.
export const DEFAUT = { fond: "degrade", couleur: "choisie", halo: 28, taille: 280, forme: "haut", voile: 50, flou: 20, contour: 1, rayon: 24, ombre: true };
// Celui d'avant (17 déc. 2026, « noir, la D »).
const NOIR = { ...DEFAUT, fond: "page", flou: 6 };

export const VERSIONS = [
  ["A", "Actuelle", DEFAUT],
  ["H", "Noir (17 déc.)", NOIR],
  ["B", "Surface grise", { ...NOIR, fond: "surface", halo: 18 }],
  ["C", "Halo marqué", { ...DEFAUT, halo: 48, taille: 380, forme: "large" }],
  ["D", "Dégradé léger", { ...DEFAUT, halo: 20, taille: 220, flou: 6 }],
  ["E", "Verre", { ...DEFAUT, fond: "verre", voile: 30, flou: 14, halo: 24 }],
  ["F", "Sobre", { ...DEFAUT, fond: "carte", halo: 0, contour: 0, voile: 70, flou: 10 }],
  ["G", "Lueur du coin", { ...DEFAUT, forme: "coin", halo: 40, taille: 360, couleur: "pervenche" }],
];

const rgb = (couleur) => (COULEURS.find(([k]) => k === couleur) || COULEURS[0])[2];
const borne = (x, a, b, d) => (Number.isFinite(Number(x)) ? Math.min(b, Math.max(a, Number(x))) : d);

/** Pure : un réglage propre (valeurs inconnues ramenées au défaut). */
export function propre(r = {}) {
  const de = (l, v, d) => (l.some(([k]) => k === v) ? v : d);
  return {
    fond: de(FONDS, r.fond, DEFAUT.fond), couleur: de(COULEURS, r.couleur, DEFAUT.couleur), forme: de(FORMES, r.forme, DEFAUT.forme),
    halo: borne(r.halo, 0, 70, DEFAUT.halo), taille: borne(r.taille, 120, 700, DEFAUT.taille), voile: borne(r.voile, 0, 95, DEFAUT.voile),
    flou: borne(r.flou, 0, 24, DEFAUT.flou), contour: borne(r.contour, 0, 2, DEFAUT.contour), rayon: borne(r.rayon, 0, 40, DEFAUT.rayon), ombre: r.ombre !== false,
  };
}

/** Pure : les styles du voile (derrière), du panneau et du halo. */
export function styles(reglage) {
  const r = propre(reglage);
  const c = `var(${rgb(r.couleur)})`;
  const a = r.halo / 100;
  const panneau = {
    page: { background: "rgb(var(--k-fond-rgb))" },
    surface: { background: "rgb(var(--k-surface-pleine-rgb))" },
    carte: { background: "linear-gradient(rgb(var(--k-encre-rgb) / 0.035), rgb(var(--k-encre-rgb) / 0.035)), rgb(var(--k-fond-rgb))" },
    degrade: { background: `linear-gradient(180deg, rgb(${c} / 0.16) 0%, rgb(var(--k-fond-rgb)) 55%)` },
    verre: { background: "rgb(var(--k-fond-rgb) / 0.62)", backdropFilter: "blur(28px) saturate(1.2)", WebkitBackdropFilter: "blur(28px) saturate(1.2)" },
  }[r.fond];
  const degrade = (geo) => `radial-gradient(${geo}, rgb(${c} / ${a}) 0%, rgb(${c} / ${a * 0.46}) 45%, rgb(${c} / 0) 100%)`;
  const halo = r.halo <= 0 ? null : {
    haut: { top: 0, left: 0, right: 0, height: r.taille, background: degrade(`ellipse 640px ${r.taille}px at 50% 0%`) },
    large: { top: 0, left: 0, right: 0, height: r.taille, background: degrade(`ellipse 130% ${r.taille}px at 50% 0%`) },
    coin: { top: 0, left: 0, width: "70%", height: r.taille, background: degrade(`ellipse 520px ${r.taille}px at 0% 0%`) },
    bas: { bottom: 0, left: 0, right: 0, height: r.taille, background: degrade(`ellipse 640px ${r.taille}px at 50% 100%`) },
  }[r.forme];
  return {
    voile: { backgroundColor: `rgb(var(--k-fond-rgb) / ${r.voile / 100})`, backdropFilter: r.flou ? `blur(${r.flou}px)` : "none", WebkitBackdropFilter: r.flou ? `blur(${r.flou}px)` : "none" },
    panneau: {
      ...panneau, borderRadius: r.rayon,
      border: r.contour === 0 ? "1px solid transparent" : `1px solid var(${r.contour === 2 ? "--k-bord-vif" : "--k-bord-doux"})`,
      boxShadow: r.ombre ? "0 30px 80px rgb(0 0 0 / 0.45)" : "none",
    },
    halo,
  };
}

/** Le réglage gardé dans ce navigateur, ou null (la fiche prend alors DEFAUT, le même partout). */
export function reglageGarde() {
  try { const t = localStorage.getItem(CLE); return t ? propre(JSON.parse(t)) : null; } catch { return null; }
}
export function garder(r) {
  try { if (r) localStorage.setItem(CLE, JSON.stringify(propre(r))); else localStorage.removeItem(CLE); } catch { /* navigation privée */ }
  try { window.dispatchEvent(new Event("klocka-fond-fiche")); } catch { /* hors navigateur */ }
}

/** Le fond des fiches : celui gardé dans ce navigateur, sinon celui de tout le monde. */
export const reglageDuFond = () => reglageGarde() || DEFAUT;

/** Pure : le réglage gardé est-il différent de celui de tout le monde ? */
export const differentDuDefaut = (r) => !!r && JSON.stringify(propre(r)) !== JSON.stringify(propre(DEFAUT));

/** Le fond des fiches, à jour quand la planche en garde un autre (même onglet ou un autre). */
export function useFondFiche() {
  const [regle, setRegle] = useState(() => reglageDuFond());
  useEffect(() => {
    const relire = () => setRegle(reglageDuFond());
    window.addEventListener("klocka-fond-fiche", relire);
    window.addEventListener("storage", relire);
    return () => { window.removeEventListener("klocka-fond-fiche", relire); window.removeEventListener("storage", relire); };
  }, []);
  return styles(regle);
}
