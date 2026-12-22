// RETIRÉ le 22 déc. 2026 (Jules) : plus chargé dans Gmail (manifest.json) ; gardé ici.
// Dans Gmail (7 déc. 2026, Jules : « lorsqu'on ouvre un mail avec des chiffres, une calculatrice apparaît directement ») : un
// mail ouvert qui porte au moins deux chiffres, dont un montant, fait apparaître la calculatrice, ses chiffres déjà là.
// Depuis le 15 déc. 2026 (Jules : « je ne veux pas que la calculatrice arrive directe en grand, juste un rond en bas à droite
// avec l'icône de calculatrice. On peut l'ouvrir. »), seul un rond apparaît ; un clic ouvre la calculatrice, la croix la
// referme en rond. Seulement dans une boîte dont la lecture est autorisée ; rien ne sort de la page, aucune IA.
// « Calculatrice dans les mails », dans la roue, l'arrête partout. Chargé après gmail.js, dont il prend `lire`.
(() => {
  const ext = globalThis.browser ?? globalThis.chrome;
  let hote = null;
  let carte = null;
  let rond = null;
  let montre = null; // le mail dont le rond (ou la calculatrice) est là
  let vu = ""; // le dernier contenu examiné
  let permis = false;
  let place = null;

  const retirer = () => { hote?.remove(); hote = null; carte = null; rond = null; montre = null; };
  async function relire() {
    const r = await ext.storage.local.get({ active: true, lieux: {}, calcul_mails: true, apparence: null });
    const c = compte();
    permis = r.active && r.calcul_mails !== false && !!c && !!r.lieux?.[`gmail:${c}`];
    if (carte) globalThis.klockaApparence.poser(carte, r.apparence);
    if (rond) globalThis.klockaApparence.poser(rond, r.apparence);
    return r;
  }

  async function montrer(mail, texte) {
    const { apparence } = await relire();
    if (!permis || mailOuvert() !== mail) return;
    retirer();
    montre = mail;
    hote = document.createElement("div");
    hote.id = "klocka-calculatrice";
    const racine = hote.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = `
.rond { position: fixed; right: 76px; bottom: 24px; z-index: 2147483000; display: grid; place-items: center; width: 48px; height: 48px; padding: 0; border: 0; border-radius: 50%; background: var(--barre); color: var(--encre); box-shadow: 0 0 0 1px var(--bord-doux), 0 10px 30px rgb(0 0 0 / .3); cursor: pointer; animation: arrive .25s ease-out both; }
.rond:hover { background: var(--ctl); }
.rond svg { width: 20px; height: 20px; }
[hidden] { display: none !important; }
.carte { position: fixed; right: 76px; bottom: 24px; z-index: 2147483000; width: 340px; max-width: calc(100vw - 24px); max-height: calc(100vh - 32px); overflow-y: auto; padding: 0 14px 14px; border-radius: 24px; background: var(--barre); color: var(--encre); box-shadow: 0 0 0 1px var(--bord-doux), 0 18px 50px rgb(0 0 0 / .35); animation: arrive .25s ease-out both; }
.tete { display: flex; align-items: center; justify-content: space-between; height: 44px; padding-left: 4px; font: 500 14px/1 "Instrument Sans", Inter, system-ui, sans-serif; cursor: grab; user-select: none; touch-action: none; }
.tete button { display: grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: 50%; background: none; color: var(--ardoise); cursor: pointer; font: 20px/1 system-ui; }
.tete button:hover { background: var(--ctl); color: var(--encre); }
@keyframes arrive { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .carte, .rond { animation: none; } }`;
    rond = document.createElement("button");
    rond.type = "button";
    rond.className = "rond";
    rond.title = "Calculatrice";
    rond.setAttribute("aria-label", "Ouvrir la calculatrice");
    // L'icône du bouton Calculatrice de la fenêtre (fenetre.html).
    rond.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="16" height="20" x="4" y="2" rx="2"/><path d="M8 6h8"/><path d="M16 14v4"/><path d="M16 10h.01"/><path d="M12 10h.01"/><path d="M8 10h.01"/><path d="M12 14h.01"/><path d="M8 14h.01"/><path d="M12 18h.01"/><path d="M8 18h.01"/></svg>';
    globalThis.klockaApparence.poser(rond, apparence);
    carte = document.createElement("div");
    carte.className = "carte";
    carte.hidden = true;
    carte.setAttribute("role", "region");
    carte.setAttribute("aria-label", "Calculatrice Klocka");
    globalThis.klockaApparence.poser(carte, apparence);
    const tete = document.createElement("div");
    tete.className = "tete";
    const croix = document.createElement("button");
    croix.type = "button";
    croix.textContent = "×";
    croix.setAttribute("aria-label", "Fermer la calculatrice");
    // Fermée, elle redevient un rond ; ce qu'on y a tapé reste pour la prochaine ouverture sur ce mail.
    croix.addEventListener("click", () => { carte.hidden = true; rond.hidden = false; rond.focus(); });
    rond.addEventListener("click", () => {
      rond.hidden = true;
      carte.hidden = false;
      if (place) poserA(place.x, place.y);
    });
    tete.append("Calculatrice", croix);
    carte.append(tete, globalThis.klockaCalculatrice.creer({ texte }));
    racine.append(style, rond, carte);
    // Gmail a des raccourcis d'une lettre ou d'un chiffre : ce qu'on tape ici n'y arrive pas.
    for (const t of ["keydown", "keypress", "keyup"]) hote.addEventListener(t, (e) => e.stopPropagation());
    deplacer(tete);
    document.body.append(hote);
  }

  // On la déplace par son titre ; elle garde sa place d'un mail à l'autre, toujours dans l'écran.
  function poserA(x, y) {
    const r = carte.getBoundingClientRect();
    place = { x: Math.max(8, Math.min(x, innerWidth - r.width - 8)), y: Math.max(8, Math.min(y, innerHeight - r.height - 8)) };
    Object.assign(carte.style, { left: `${place.x}px`, top: `${place.y}px`, right: "auto", bottom: "auto" });
  }
  function deplacer(tete) {
    tete.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      const r = carte.getBoundingClientRect();
      const [dx, dy] = [e.clientX - r.left, e.clientY - r.top];
      tete.setPointerCapture(e.pointerId);
      const bouge = (m) => poserA(m.clientX - dx, m.clientY - dy);
      tete.addEventListener("pointermove", bouge);
      tete.addEventListener("pointerup", () => tete.removeEventListener("pointermove", bouge), { once: true });
    });
  }

  const mailOuvert = () => (objet() ? document.querySelector("h2.hP")?.getAttribute("data-legacy-thread-id") || objet() : null);
  async function regarder() {
    const mail = mailOuvert();
    if (montre && montre !== mail) retirer();
    if (!permis || !mail) { vu = ""; return; }
    if (montre) return;
    const contenu = `${mail}:${[...document.querySelectorAll("div.adn div.a3s")].reduce((s, c) => s + c.textContent.length, 0)}`;
    if (contenu === vu) return;
    vu = contenu;
    const texte = lire().fil;
    if (globalThis.klockaCalcul.aCalculer(globalThis.klockaCalcul.chiffres(texte))) await montrer(mail, texte);
  }

  ext.storage.onChanged.addListener(() => { relire().then(() => { if (!permis) { retirer(); vu = ""; } }).catch(() => {}); });
  relire().catch(() => {});
  const minuterie = setInterval(async () => {
    // L'extension rechargée : ce script-ci n'a plus de lien avec elle, il s'arrête et laisse la place.
    if (!ext.runtime?.id) { clearInterval(minuterie); retirer(); return; }
    // Le compte se lit dans le titre de la page, parfois après le chargement.
    try { if (!permis) await relire(); await regarder(); } catch { /* la page change, on regarde au tour suivant */ }
  }, 1000);
})();
