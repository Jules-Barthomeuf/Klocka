// Les étoiles sous une réponse de l'assistant (1er déc. 2026, Jules : « à la fin du message, plusieurs étoiles, on peut
// mettre des demies aussi, cinq étoiles ; le but, c'est qu'il ait de plus en plus de bonnes notes »). Elles remplacent
// les pouces. Chaque étoile a deux moitiés cliquables : la gauche vaut une demi-étoile, la droite l'étoile entière. Le
// survol montre la note avant le clic ; cliquer sur la note déjà posée la retire. Un seul endroit pour la fenêtre
// (fenetre.html) et le panneau du mode visio (visio.js) : un script simple, sans module, qui pose
// `globalThis.klockaEtoiles`. Leur couleur est `--or` (jetons : or, les étoiles d'une note).
(() => {
  if (globalThis.klockaEtoiles) return;
  const NS = "http://www.w3.org/2000/svg";
  // L'étoile de lucide, que la plateforme emploie.
  const CHEMIN = "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z";
  function dessin(plein) {
    const s = document.createElementNS(NS, "svg");
    for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", fill: plein ? "currentColor" : "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, v);
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", CHEMIN);
    s.append(p);
    return s;
  }
  const dire = (n) => `${String(n).replace(".", ",")} étoile${n > 1 ? "s" : ""}`;

  /** Cinq étoiles pour la note `note` (0,5 à 5, ou null) ; `surNote(n)` reçoit la nouvelle note, null pour la retirer. */
  globalThis.klockaEtoiles = function etoiles(note, surNote) {
    let actuelle = typeof note === "number" ? note : null;
    const boite = document.createElement("div");
    boite.className = "etoiles";
    boite.setAttribute("role", "group");
    boite.setAttribute("aria-label", actuelle ? `Noté ${dire(actuelle)} sur 5` : "Noter cette réponse");
    const pleines = [];
    const boutons = [];
    const montrer = (n) => pleines.forEach((p, i) => { p.style.width = `${Math.max(0, Math.min(1, (n || 0) - i)) * 100}%`; });
    for (let i = 0; i < 5; i++) {
      const etoile = document.createElement("span");
      etoile.className = "etoile";
      const pleine = document.createElement("span");
      pleine.className = "pleine";
      pleine.append(dessin(true));
      etoile.append(dessin(false), pleine);
      for (const demi of [0.5, 1]) {
        const v = i + demi;
        const b = document.createElement("button");
        b.type = "button";
        b.className = `demi ${demi === 0.5 ? "gauche" : "droite"}`;
        b.title = dire(v);
        b.setAttribute("aria-label", dire(v));
        b.setAttribute("aria-pressed", String(actuelle === v));
        b.addEventListener("mouseenter", () => montrer(v));
        b.addEventListener("focus", () => montrer(v));
        b.addEventListener("blur", () => montrer(actuelle));
        b.addEventListener("click", () => {
          actuelle = actuelle === v ? null : v;
          for (const x of boutons) x.setAttribute("aria-pressed", String(Number(x.dataset.v) === actuelle));
          boite.setAttribute("aria-label", actuelle ? `Noté ${dire(actuelle)} sur 5` : "Noter cette réponse");
          montrer(actuelle);
          surNote(actuelle);
        });
        b.dataset.v = String(v);
        boutons.push(b);
        etoile.append(b);
      }
      pleines.push(pleine);
      boite.append(etoile);
    }
    boite.addEventListener("mouseleave", () => montrer(actuelle));
    montrer(actuelle);
    return boite;
  };
})();
