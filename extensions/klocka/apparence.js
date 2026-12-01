// L'apparence de l'extension (29 nov. 2026, Jules : « dans les paramètres, sombre ou clair, et la couleur d'accent ;
// pas tous les choix possibles : pervenche, sauge, la couleur Klocka et bleu »). Un seul endroit pour la fenêtre
// (fenetre.html) et le panneau du mode visio (visio.js, posé dans la page) : un script simple, sans module, qui pose
// `globalThis.klockaApparence`. Les teintes sont celles de src/design/jetons.json (couleurs, couleurs_clair, accents) ;
// le texte posé sur un accent est celui que calcule src/lib/personnalisation.js (la teinte de l'accent, 55 points plus
// sombre). Le choix se garde dans storage.local, clé `apparence` : { theme: 'sombre' | 'clair', accent }.
(() => {
  if (globalThis.klockaApparence) return;
  const NEUTRES = {
    sombre: {
      fond: "#000000", barre: "#1c1e1d", "barre-relief": "#2a2c2b", encre: "#f2f2f0", "encre-rgb": "242 242 240", craie: "#c9cbc7",
      ardoise: "#9a9c99", brume: "#808280", trait: "rgba(242, 243, 245, 0.08)", "bord-doux": "rgba(242, 243, 245, 0.16)",
      "bord-vif": "rgba(242, 243, 245, 0.24)", relief: "rgba(242, 243, 245, 0.07)", menthe: "#96c0b8", ambre: "#e0a45e", or: "#e8b448",
      alerte: "#e8746a", vert: "#21c063", ombre: "rgb(0 0 0 / 0.5)", "schema": "dark",
    },
    clair: {
      fond: "#f0f0ee", barre: "#fdfdfd", "barre-relief": "#e7e7e5", encre: "#1c1d1c", "encre-rgb": "28 29 28", craie: "#3e403d",
      ardoise: "#6f716e", brume: "#7a7c79", trait: "rgba(28, 29, 28, 0.08)", "bord-doux": "rgba(28, 29, 28, 0.17)",
      "bord-vif": "rgba(28, 29, 28, 0.27)", relief: "rgba(28, 29, 28, 0.06)", menthe: "#3f7466", ambre: "#a9641c", or: "#a8740f",
      alerte: "#b8453a", vert: "#2f7a55", ombre: "rgb(0 0 0 / 0.16)", "schema": "light",
    },
  };
  const ACCENTS = {
    pervenche: { nom: "Pervenche", accent: "#a6abf2", sur: "#10166f", rgb: "166 171 242" },
    sauge: { nom: "Sauge", accent: "#a9c5a0", sur: "#212f1d", rgb: "169 197 160" },
    menthe: { nom: "Klocka", accent: "#96c0b8", sur: "#172624", rgb: "150 192 184" },
    bleu: { nom: "Bleu", accent: "#8fb6e8", sur: "#102b4e", rgb: "143 182 232" },
    // Le rose des accents de la plateforme (jetons accents.rose), ajouté le 30 nov. 2026 (Jules).
    rose: { nom: "Rose", accent: "#e85c8a", sur: "#260510", rgb: "232 92 138" },
  };
  // Le halo des pages de la plateforme (FondHalo, 30 nov. 2026, Jules : « rajoute un halo dans l'extension ») : la nappe
  // de gauche toujours rose (halo-rose, #eea0a0, à 22 % puis 8 %), le centre et la droite à l'accent ; il tombe du haut
  // et s'éteint vers le bas, pour que la saisie et les cartes reposent sur le fond. En clair, pas de halo, comme ailleurs.
  const halo = (rgb) => [
    `radial-gradient(85% 50% at 58% 0%, rgb(${rgb} / 0.22) 0%, rgb(${rgb} / 0.10) 34%, rgb(${rgb} / 0.05) 60%, transparent 80%)`,
    "radial-gradient(70% 42% at 12% 10%, rgb(238 160 160 / 0.22) 0%, rgb(238 160 160 / 0.08) 40%, transparent 76%)",
    `radial-gradient(60% 40% at 92% 8%, rgb(${rgb} / 0.16) 0%, rgb(${rgb} / 0.06) 45%, transparent 78%)`,
  ].join(", ");
  const PAR_DEFAUT = { theme: "sombre", accent: "pervenche" };
  const propre = (a) => ({ theme: a?.theme === "clair" ? "clair" : "sombre", accent: ACCENTS[a?.accent] ? a.accent : PAR_DEFAUT.accent });

  /** Les variables CSS d'une apparence. `--pervenche` reste le nom de l'accent dans les feuilles de style. */
  function variables(a) {
    const { theme, accent } = propre(a);
    const n = NEUTRES[theme];
    const c = ACCENTS[accent];
    const v = {};
    for (const [k, x] of Object.entries(n)) if (k !== "schema") v[`--${k}`] = x;
    v["--pervenche"] = c.accent;
    v["--pervenche-fonce"] = c.sur;
    // Un voile de l'accent, pour éclairer une ligne (la dernière réponse, une fiche liée), lisible sur les deux fonds.
    v["--accent-voile"] = `rgb(${c.rgb} / ${theme === "clair" ? 0.32 : 0.2})`;
    v["--halo"] = theme === "clair" ? "none" : halo(c.rgb);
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
