// L'apparence de l'extension : sombre ou clair, et la couleur (7 déc. 2026, Jules : « dans l'extension on doit pouvoir
// changer les couleurs »). Un seul endroit pour la fenêtre (fenetre.html) et le panneau du mode visio (visio.js, posé dans
// la page) : un script simple, sans module, qui pose `globalThis.klockaApparence`. Les couleurs sont les sept du réglage
// « Couleur » de la plateforme (halo_teinte) : elles teintent le halo, les boutons restent blancs. Le choix se garde dans
// storage.local, clé `apparence` : { theme: 'sombre' | 'clair', teinte }.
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
  // L'accent, le blanc de la plateforme (son bouton principal) ; il s'inverse en clair.
  const ACCENT = {
    sombre: { accent: "#f2f2f0", sur: "#000000", rgb: "242 242 240" },
    clair: { accent: "#1c1d1c", sur: "#ffffff", rgb: "28 29 28" },
  };
  // Les valeurs de src/index.css (--k-halo-rgb et --k-pastille-rgb), par thème ; server/extension-apparence.test.js vérifie
  // qu'elles restent les mêmes. `halo` : la lueur de la page ; `pastille` : le rond du réglage, plus vif.
  const TEINTES = {
    sauge: { nom: "Basalte", sombre: { halo: "46 46 40", pastille: "103 112 97" }, clair: { halo: "180 186 176", pastille: "103 112 97" } },
    pervenche: { nom: "Prusse", sombre: { halo: "35 36 67", pastille: "169 171 242" }, clair: { halo: "178 180 236", pastille: "110 116 216" } },
    bleu: { nom: "Azur", sombre: { halo: "20 38 74", pastille: "138 168 234" }, clair: { halo: "168 190 236", pastille: "80 120 210" } },
    klocka: { nom: "Émeraude", sombre: { halo: "39 53 50", pastille: "151 180 173" }, clair: { halo: "176 200 194", pastille: "90 130 120" } },
    rose: { nom: "Framboise", sombre: { halo: "43 24 37", pastille: "214 159 183" }, clair: { halo: "232 201 216", pastille: "190 110 150" } },
    graphite: { nom: "Graphite", sombre: { halo: "31 32 41", pastille: "120 122 146" }, clair: { halo: "196 198 214", pastille: "96 100 132" } },
    petrole: { nom: "Pétrole", sombre: { halo: "23 34 40", pastille: "92 132 150" }, clair: { halo: "172 198 210", pastille: "52 110 132" } },
  };
  // Le halo des pages de la plateforme (.k-halo-haut), à l'échelle de la fenêtre : mêmes paliers, plus doux en clair.
  const halo = (rgb, [a, b, c]) =>
    `radial-gradient(ellipse 560px 380px at 50% 0%, rgb(${rgb} / ${a}) 0%, rgb(${rgb} / ${b}) 35%, rgb(${rgb} / ${c}) 65%, rgb(${rgb} / 0) 100%)`;
  // Prusse par défaut, comme la plateforme (16 déc. 2026, Jules).
  const PAR_DEFAUT = { theme: "sombre", teinte: "pervenche" };
  // Un accent gardé d'avant la refonte (`accent`) ne compte plus.
  const propre = (a) => ({ theme: a?.theme === "clair" ? "clair" : "sombre", teinte: Object.hasOwn(TEINTES, a?.teinte ?? "") ? a.teinte : PAR_DEFAUT.teinte });

  /** Les variables CSS d'une apparence. `--pervenche` reste le nom de l'accent dans les feuilles de style. */
  function variables(a) {
    const { theme, teinte } = propre(a);
    const n = NEUTRES[theme];
    const c = ACCENT[theme];
    const v = {};
    for (const [k, x] of Object.entries(n)) if (k !== "schema") v[`--${k}`] = x;
    v["--pervenche"] = c.accent;
    v["--pervenche-fonce"] = c.sur;
    // Un voile de l'accent, pour éclairer une ligne (la dernière réponse, une fiche liée), lisible sur les deux fonds.
    v["--accent-voile"] = `rgb(${c.rgb} / 0.12)`;
    v["--halo"] = halo(TEINTES[teinte][theme].halo, theme === "clair" ? [0.7, 0.38, 0.14] : [0.9, 0.52, 0.21]);
    return v;
  }
  /** Pose l'apparence sur un élément (la racine de la fenêtre, le panneau dans sa racine fantôme). */
  function poser(el, a) {
    const { theme } = propre(a);
    for (const [k, x] of Object.entries(variables(a))) el.style.setProperty(k, x);
    el.style.colorScheme = NEUTRES[theme].schema;
    el.dataset.theme = theme;
  }
  globalThis.klockaApparence = { TEINTES, PAR_DEFAUT, propre, variables, poser };
})();
