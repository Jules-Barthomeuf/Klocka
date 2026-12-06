// L'apparence de l'extension (29 nov. 2026, Jules : « dans les paramètres, sombre ou clair, et la couleur d'accent ;
// pas tous les choix possibles : pervenche, sauge, la couleur Klocka et bleu »). Un seul endroit pour la fenêtre
// (fenetre.html) et le panneau du mode visio (visio.js, posé dans la page) : un script simple, sans module, qui pose
// `globalThis.klockaApparence`. Les teintes sont celles de src/design/jetons.json (couleurs, couleurs_clair, accents) ;
// le texte posé sur un accent est celui que calcule src/lib/personnalisation.js (la teinte de l'accent, 55 points plus
// sombre). Le choix se garde dans storage.local, clé `apparence` : { theme: 'sombre' | 'clair', accent }.
(() => {
  if (globalThis.klockaApparence) return;
  // La refonte « tableau de bord » de la plateforme (6 déc. 2026, Jules : « les mêmes couleurs, le même design que la
  // plateforme ») : les valeurs de src/index.css (fond 5 7 3, cartes en blanc à 7 % et liseré #2A2C27, traits #30322D,
  // contrôles en blanc à 12 %, rouge = alerte, vert = positif, l'or devenu blanc). `barre` reste la surface pleine des
  // menus et des bulles (surface-pleine), `carte` la carte en verre, `ctl` le fond d'un contrôle.
  const NEUTRES = {
    sombre: {
      fond: "#050703", barre: "#161815", "barre-relief": "#2a2c27", carte: "rgba(255, 255, 255, 0.07)", ctl: "rgba(255, 255, 255, 0.12)", "seg-on": "rgba(255, 255, 255, 0.22)",
      encre: "#f2f2f0", "encre-rgb": "242 242 240", craie: "#c9cbc7", ardoise: "#9a9c99", brume: "#808280", trait: "#30322d",
      "bord-doux": "#2a2c27", "bord-vif": "rgba(242, 243, 245, 0.24)", relief: "rgba(255, 255, 255, 0.12)", menthe: "#f2f2f0",
      ambre: "#f07a6e", or: "#f2f2f0", alerte: "#f07a6e", vert: "#7fd6a8", ombre: "rgb(0 0 0 / 0.5)", "schema": "dark",
    },
    clair: {
      fond: "#f2f2f3", barre: "#fcfcfc", "barre-relief": "#eaeaea", carte: "#fcfcfc", ctl: "rgba(28, 29, 28, 0.06)", "seg-on": "#ffffff",
      encre: "#1c1d1c", "encre-rgb": "28 29 28", craie: "#3e403d", ardoise: "#6f716e", brume: "#7a7c79", trait: "rgba(28, 29, 28, 0.08)",
      "bord-doux": "rgba(28, 29, 28, 0.17)", "bord-vif": "rgba(28, 29, 28, 0.27)", relief: "rgba(28, 29, 28, 0.06)", menthe: "#1c1d1c",
      ambre: "#c2392d", or: "#1c1d1c", alerte: "#c2392d", vert: "#157a55", ombre: "rgb(0 0 0 / 0.16)", "schema": "light",
    },
  };
  // Le blanc de la refonte d'abord (le bouton principal de la plateforme), puis les accents d'avant. Le blanc s'inverse
  // en clair (encre sur fond clair), comme sur la plateforme.
  const ACCENTS = {
    blanc: { nom: "Blanc", accent: "#f2f2f0", sur: "#000000", rgb: "242 242 240", clair: { accent: "#1c1d1c", sur: "#ffffff", rgb: "28 29 28" } },
    pervenche: { nom: "Pervenche", accent: "#a6abf2", sur: "#10166f", rgb: "166 171 242" },
    sauge: { nom: "Sauge", accent: "#a9c5a0", sur: "#212f1d", rgb: "169 197 160" },
    menthe: { nom: "Klocka", accent: "#96c0b8", sur: "#172624", rgb: "150 192 184" },
    bleu: { nom: "Bleu", accent: "#8fb6e8", sur: "#102b4e", rgb: "143 182 232" },
    // Le rose des accents de la plateforme (jetons accents.rose), ajouté le 30 nov. 2026 (Jules).
    rose: { nom: "Rose", accent: "#e85c8a", sur: "#260510", rgb: "232 92 138" },
  };
  // Le halo des pages de la plateforme (.k-halo-haut) : une seule lueur, en haut au centre, éteinte avant le milieu.
  // En clair, pas de halo, comme ailleurs.
  // Depuis le 6 déc. 2026 (Jules, planche de l'extension, fond A), le halo gris des pages de la plateforme
  // (--k-halo-rgb 42 46 40, mêmes paliers .9 / .52 / .21), à l'échelle de la fenêtre, quel que soit l'accent.
  const halo = () =>
    "radial-gradient(ellipse 560px 380px at 50% 0%, rgb(42 46 40 / 0.9) 0%, rgb(42 46 40 / 0.52) 35%, rgb(42 46 40 / 0.21) 65%, rgb(42 46 40 / 0) 100%)";
  const PAR_DEFAUT = { theme: "sombre", accent: "blanc", design: 2 };
  // L'accent est le blanc de la plateforme, toujours (6 déc. 2026, Jules : « très bien pour l'extension », le prototype
  // sans choix de couleur) : le choix « Couleur » a quitté la roue ; un réglage gardé d'avant n'y change rien.
  const propre = (a) => ({ theme: a?.theme === "clair" ? "clair" : "sombre", accent: "blanc", design: 2 });

  /** Les variables CSS d'une apparence. `--pervenche` reste le nom de l'accent dans les feuilles de style. */
  function variables(a) {
    const { theme, accent } = propre(a);
    const n = NEUTRES[theme];
    const base = ACCENTS[accent];
    const c = theme === "clair" && base.clair ? { ...base, ...base.clair } : base;
    const v = {};
    for (const [k, x] of Object.entries(n)) if (k !== "schema") v[`--${k}`] = x;
    v["--pervenche"] = c.accent;
    v["--pervenche-fonce"] = c.sur;
    // Un voile de l'accent, pour éclairer une ligne (la dernière réponse, une fiche liée), lisible sur les deux fonds.
    v["--accent-voile"] = `rgb(${c.rgb} / ${accent === "blanc" ? 0.12 : theme === "clair" ? 0.32 : 0.2})`;
    v["--halo"] = theme === "clair" ? "none" : halo();
    return v;
  }
  /** Pose l'apparence sur un élément (la racine de la fenêtre, le panneau dans sa racine fantôme). */
  function poser(el, a) {
    const { theme } = propre(a);
    for (const [k, x] of Object.entries(variables(a))) el.style.setProperty(k, x);
    el.style.colorScheme = NEUTRES[theme].schema;
    el.dataset.theme = theme;
  }
  globalThis.klockaApparence = { ACCENTS, PAR_DEFAUT, propre, variables, poser };
})();
