// Ce que l'extension montre quand elle travaille sur une page (8 déc. 2026) : l'annonce « Klocka prend le contrôle de votre
// écran », le curseur, l'élément visé, la barre du bas avec « Arrêter », la carte de fin. Commun à Yousign et au Drive, posé
// dans une ombre fermée : la page ne le lit ni ne le restyle. Un script simple, sans module : `globalThis.klockaCalque`.
(() => {
  if (globalThis.klockaCalque) return;
  const api = globalThis.browser ?? globalThis.chrome;
  const el = (tag, classe = "", texte = null) => { const e = document.createElement(tag); if (classe) e.className = classe; if (texte != null) e.textContent = texte; return e; };

  /** Pose le calque. `surArret` : « Arrêter » ou Échap. */
  async function poser({ surArret = () => {} } = {}) {
    const hote = el("div");
    const ombre = hote.attachShadow({ mode: "closed" });
    // Le vert du pilote de Klocka, toujours (9 déc. 2026, Jules : « garder la couleur tout le long de l'action ») : la même
    // couleur sur la page, la recherche, le Drive, Yousign et dans Klocka (pilote.css), quelle que soit la teinte choisie.
    const rgb = "166 200 122";
    const st = el("style");
    st.textContent = `
      :host { all: initial; position: fixed; inset: 0; z-index: 2147483646; pointer-events: none; font: 14px/1.4 Inter, system-ui, sans-serif; }
      .voile { position: absolute; inset: 0; pointer-events: auto; box-shadow: inset 0 0 0 3px rgb(${rgb}), inset 0 0 70px rgb(${rgb} / .35); }
      .cadre { position: absolute; border-radius: 10px; box-shadow: 0 0 0 2px rgb(${rgb}), 0 0 24px rgb(${rgb} / .4); transition: all .25s; }
      .curseur { position: absolute; left: 0; top: 0; transition: transform .6s cubic-bezier(.45,.05,.15,1); filter: drop-shadow(0 4px 10px rgb(0 0 0 / .35)); }
      .barre { position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); pointer-events: auto; display: flex; align-items: center; gap: 12px; box-sizing: border-box; min-height: 46px; max-width: min(660px, calc(100vw - 32px)); padding: 7px 8px 7px 18px; border-radius: 23px; background: #161815; color: #f2f2f0; box-shadow: inset 0 0 0 1px #2a2c27, 0 18px 40px rgb(0 0 0 / .3); }
      .barre i { font-style: normal; color: #9a9c99; margin-right: 8px; }
      .annonce { position: absolute; inset: 0; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 24px; background: rgb(5 7 3); color: #f2f2f0; font-size: 15px; box-shadow: inset 0 0 0 2px rgb(${rgb} / .72), inset 0 0 110px 16px rgb(${rgb} / .11); }
      .annonce b, .annonce span { position: relative; }
      /* Le tour de lumière (9 déc. 2026), comme l'annonce de Klocka (pilote.css). */
      .tour { position: absolute; inset: 0; }
      .tour::before { content: ""; position: absolute; left: 50%; top: 50%; width: 300vmax; height: 300vmax; margin: -150vmax 0 0 -150vmax; background: conic-gradient(transparent 0deg 250deg, rgb(${rgb} / .2) 300deg, rgb(${rgb}) 345deg, rgb(255 255 255 / .9) 353deg, rgb(${rgb} / .35) 357deg, transparent 360deg); animation: tour 10s linear infinite; }
      .tour.filet { padding: 2px; -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); }
      .tour.lueur { opacity: .28; mask: linear-gradient(to right, #000, transparent 36px, transparent calc(100% - 36px), #000), linear-gradient(to bottom, #000, transparent 36px, transparent calc(100% - 36px), #000); -webkit-mask: linear-gradient(to right, #000, transparent 36px, transparent calc(100% - 36px), #000), linear-gradient(to bottom, #000, transparent 36px, transparent calc(100% - 36px), #000); }
      @keyframes tour { to { transform: rotate(360deg); } }
      @media (prefers-reduced-motion: reduce) { .tour::before { animation: none; } .tour.lueur { display: none; } }
      .annonce b { display: block; font-size: 30px; font-weight: 500; line-height: 1.2; letter-spacing: -.01em; margin-bottom: 8px; }
      .annonce span { color: #9a9c99; }
      .fin { position: absolute; right: 24px; bottom: 24px; pointer-events: auto; box-sizing: border-box; width: min(400px, calc(100vw - 48px)); padding: 24px; border-radius: 22px; background: #161815; color: #f2f2f0; box-shadow: 0 0 0 2px rgb(${rgb}), 0 24px 60px rgb(0 0 0 / .4); }
      .fin.haut { bottom: 84px; }
      .fin b { display: block; font-size: 22px; font-weight: 500; margin-bottom: 10px; }
      .fin p { margin: 0 0 10px; font-size: 15px; line-height: 1.5; overflow-wrap: anywhere; }
      .fin .qui { padding: 12px 14px; border-radius: 12px; background: rgb(255 255 255 / .07); }
      .fin .gris { color: #9a9c99; font-size: 14px; margin-bottom: 16px; }
      .liste { max-height: 240px; overflow: auto; margin: 0 0 14px; padding: 0; list-style: none; font-size: 14px; }
      .liste li { display: flex; gap: 10px; padding: 7px 0; border-top: 1px solid #30322d; animation: monte .3s ease-out both; }
      .liste li:first-child { border-top: 0; }
      .liste .sous { flex: none; width: 112px; color: #9a9c99; }
      .liste .nom { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .liste .ok { flex: none; width: 16px; color: rgb(${rgb}); }
      .gestes { display: flex; gap: 8px; }
      .fin button.plein { background: #f2f2f0; color: #050703; }
      @keyframes monte { from { opacity: 0; transform: translateY(6px); } }
      button { font: inherit; font-size: 13px; color: inherit; border: 0; border-radius: 16px; height: 32px; padding: 0 14px; background: rgb(255 255 255 / .12); cursor: pointer; white-space: nowrap; }
      [hidden] { display: none; }
      @media (prefers-reduced-motion: reduce) { .curseur, .cadre { transition: none; } }`;
    const voile = el("div", "voile"); const cadre = el("div", "cadre"); const curseur = el("div", "curseur"); const barre = el("div", "barre");
    cadre.hidden = true;
    barre.setAttribute("role", "status");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "24"); svg.setAttribute("height", "26");
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    for (const [k, v] of Object.entries({ d: "M3 2.5 20.5 12 12.6 14.2 8.6 22Z", fill: `rgb(${rgb})`, stroke: "white", "stroke-width": "1.6", "stroke-linejoin": "round" })) p.setAttribute(k, v);
    svg.append(p); curseur.append(svg);
    curseur.style.transform = `translate(${innerWidth / 2}px, ${innerHeight / 2}px)`;
    ombre.append(st, voile, cadre, curseur, barre);
    document.documentElement.append(hote);
    // Pendant le travail, le clavier ne va pas dans la page ; Échap l'arrête.
    const clavier = (e) => { if (!e.isTrusted) return; if (e.key === "Escape") surArret(); e.preventDefault(); e.stopImmediatePropagation(); };
    window.addEventListener("keydown", clavier, true);
    const lacher = () => { window.removeEventListener("keydown", clavier, true); voile.remove(); cadre.remove(); curseur.remove(); };
    let carte = null;
    let dernier = null;
    const c = {
      hote, cadre, curseur,
      bouger: (x, y) => { curseur.style.transform = `translate(${x}px, ${y}px)`; },
      /** La barre du bas. `fini` : plus rien ne bouge, elle se ferme. */
      dire(mot, { fini = false } = {}) {
        // Le même mot redit ne refait pas la barre : « Arrêter » reste sous la souris.
        if (!fini && mot === dernier) return;
        dernier = fini ? null : mot;
        const t = el("span");
        if (!fini) t.append(el("i", "", "Klocka contrôle l'écran"));
        t.append(mot);
        const b = el("button", "", fini ? "Fermer" : "Arrêter");
        b.type = "button";
        b.addEventListener("click", () => { if (fini) hote.remove(); else surArret(); });
        barre.replaceChildren(t, b);
        if (fini) lacher();
      },
      /** L'annonce, en grand, avant le premier geste. `attendre` : le temps de la lire. */
      async annoncer(attendre) {
        // Une fois par message : le fond dit si elle a déjà été montrée (fond.js, uneAnnonce).
        const r = await api.runtime.sendMessage({ quoi: "annonce:une-fois" }).catch(() => null);
        if (r?.montrer === false) return;
        const x = el("div", "annonce");
        x.append(el("div", "tour lueur"), el("div", "tour filet"), el("b", "", "Klocka prend le contrôle de votre écran"), el("span", "", "Échap pour l'arrêter à tout moment."));
        ombre.append(x);
        try { await attendre(1700); } finally { x.remove(); }
      },
      /** Une carte en bas à droite : un titre, des lignes ([classe, texte] ou un élément), des boutons ([texte, faire, plein]). */
      carte({ titre, lignes = [], boutons = [], fini = false }) {
        if (fini) { lacher(); barre.remove(); }
        // Tant que la barre est là, la carte se tient au-dessus : « Arrêter » reste cliquable, même sur une page étroite.
        const neuve = el("div", fini ? "fin" : "fin haut");
        neuve.setAttribute("role", fini ? "alert" : "status");
        neuve.append(el("b", "", titre), ...lignes.map((l) => (Array.isArray(l) ? el("p", l[0], l[1]) : l)));
        if (boutons.length) {
          const g = el("div", "gestes");
          for (const [mot, faire, plein] of boutons) { const b = el("button", plein ? "plein" : "", mot); b.type = "button"; b.addEventListener("click", faire); g.append(b); }
          neuve.append(g);
        }
        if (carte) carte.replaceWith(neuve); else ombre.append(neuve);
        carte = neuve;
      },
      el,
      fermer: () => { lacher(); hote.remove(); },
    };
    return c;
  }
  globalThis.klockaCalque = { poser };
})();
