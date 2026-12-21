// Vénus et Mouchka, les deux chats de Jules, en bas à droite de chaque page (20 déc. 2026, Jules).
// Dessinés poil par poil (styles/chat-illustration.js). Chacun vit seul : il cligne, suit la souris des yeux,
// bat de la queue, passe d'assis à couché, allongé. De base ils dorment : réveillés (caresse, clic, croquettes),
// ils restent éveillés deux à trois minutes, puis se couchent et se rendorment.
// Jeux (fenêtre de l'extension) : Câlins, Plume ou Laser. Avec la plume ou le laser, ils le suivent des yeux, se tapissent
// et bondissent dessus. Caresser l'un rend l'autre jaloux.
// Passer la souris dessus le caresse : yeux fermés de bonheur, coeurs, ronron ; endormi, ça le réveille.
// Un clic : il miaule. Deux clics : une gamelle de croquettes, il mange. Attraper l'un des deux et tirer : on déplace le duo le long du bas de l'écran.
// Clic droit : son nom. Seul le chat lui-même prend la souris : le vide autour laisse passer vers la page.
(() => {
  "use strict";
  if (window.top !== window) return;
  if (document.getElementById("chat-pixel-hote")) return;
  const CI = globalThis.ChatIllustration;
  if (!CI) return;
  const { W, H, RES, SOL } = CI;
  const stock = typeof chrome !== "undefined" && chrome.storage && chrome.storage.local ? chrome.storage.local : null;

  const DEFAUT = { visible: true, taille: 2, caches: [], maison: 8, mode: "calins" };
  const LARGEURS = { 1: 180, 2: 240, 3: 320 }; // largeur d'un chat à l'écran, en pixels
  let r = Object.assign({}, DEFAUT);

  // Où est la tête dans la scène (unités du dessin), pour poser bulles et coeurs, et viser la souris des yeux.
  const TETE = { assis: [170, 60], miaou: [170, 60], couche: [194, 114], allonge: [200, 118], dort: [198, 158] };
  const MIAOUS = ["Miaou !", "Mrrraou", "Miaou ?", "Mrrp !", "Miaaaou", "Mew"];
  const hasard = (a, b) => a + Math.random() * (b - a);
  const tirer = (liste) => liste[Math.floor(Math.random() * liste.length)];

  const hote = document.createElement("div");
  hote.id = "chat-pixel-hote";
  hote.style.cssText = "all:initial;position:fixed;right:0;bottom:0;width:0;height:0;z-index:2147483646;display:none;";
  const ombre = hote.attachShadow({ mode: "closed" });
  const CSS = `
    .duo { position: fixed; bottom: 0; right: 8px; display: flex; align-items: flex-end; pointer-events: none;
      transition: transform .25s ease-out; }
    .duo.tenu { transition: none; }
    .chat { position: relative; flex: none; }
    .chat + .chat { margin-left: calc(var(--l) * -0.3); }
    canvas.dessin { display: block; width: var(--l); height: calc(var(--l) * ${H / W}); pointer-events: none; cursor: pointer;
      touch-action: none; -webkit-user-select: none; user-select: none; }
    canvas.dessin.prend { pointer-events: auto; }
    .duo.tenu canvas.dessin { cursor: grabbing; }
    .bulle { position: absolute; transform: translateX(-50%); background: #fffdf8; color: #2b2427; z-index: 2;
      font: 600 13px/1.2 ui-rounded, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; padding: 5px 9px;
      border: 1.5px solid #2b2427; border-radius: 10px; white-space: nowrap; pointer-events: none;
      box-shadow: 0 2px 6px rgba(43, 36, 39, .18); animation: pop .14s ease-out; }
    .bulle::after { content: ""; position: absolute; left: 50%; bottom: -6px; margin-left: -5px; width: 8px; height: 8px;
      background: #fffdf8; border-right: 1.5px solid #2b2427; border-bottom: 1.5px solid #2b2427; transform: rotate(45deg); }
    .jouet { position: fixed; left: 0; top: 0; width: 80px; height: 80px; pointer-events: none; z-index: 3; display: none; }
    .gamelle { position: absolute; pointer-events: none; z-index: 1; transform: translateX(-50%); }
    .coeur { position: absolute; pointer-events: none; z-index: 2; animation: monte 1.6s ease-out forwards; }
    @keyframes pop { from { transform: translateX(-50%) scale(.6); opacity: 0; } to { transform: translateX(-50%) scale(1); opacity: 1; } }
    @keyframes monte { from { transform: translate(0, 0) scale(.7); opacity: 1; } to { transform: translate(var(--dx, 0px), -70px) scale(1); opacity: 0; } }`;
  try {
    const feuille = new CSSStyleSheet();
    feuille.replaceSync(CSS);
    ombre.adoptedStyleSheets = [feuille];
  } catch (_) {
    const st = document.createElement("style");
    st.textContent = CSS;
    ombre.appendChild(st);
  }
  const duo = document.createElement("div");
  duo.className = "duo";
  ombre.appendChild(duo);

  // Un coeur, peint sur une petite toile (les pages strictes refusent les images en ligne).
  function toileCoeur() {
    const c = document.createElement("canvas");
    c.width = c.height = 32;
    const g = c.getContext("2d");
    g.fillStyle = "#e2577a";
    g.beginPath();
    g.moveTo(16, 28);
    g.bezierCurveTo(2, 19, 2, 6, 10, 5);
    g.bezierCurveTo(13.5, 4.5, 15.5, 7, 16, 9);
    g.bezierCurveTo(16.5, 7, 18.5, 4.5, 22, 5);
    g.bezierCurveTo(30, 6, 30, 19, 16, 28);
    g.fill();
    g.fillStyle = "rgba(255,255,255,.55)";
    g.beginPath(); g.ellipse(10.5, 10, 2.6, 1.8, -0.6, 0, Math.PI * 2); g.fill();
    c.style.width = c.style.height = "16px";
    return c;
  }

  // ---- les deux chats ----
  function nouveauChat(nom, robe, pose) {
    const boite = document.createElement("div");
    boite.className = "chat";
    const toile = document.createElement("canvas");
    toile.className = "dessin";
    toile.width = W * RES; toile.height = H * RES;
    toile.title = nom;
    boite.appendChild(toile);
    duo.appendChild(boite);
    const hors = [0, 1].map(() => { const c = document.createElement("canvas"); c.width = W * RES; c.height = H * RES; return c.getContext("2d"); });
    return {
      nom, robe, boite, toile, hors,
      ctx: toile.getContext("2d", { willReadFrequently: true }),
      pose, avant: null, fondu: 1, prochain: hasard(10, 25),
      clin: 0, prochainClin: hasard(1, 4), miaou: 0, heureux: 0, ronron: -99, caresse: 0, coeurA: 0,
      bulle: null, bulleFin: 0, gamelle: null, clicA: 0, eveilFin: 0, chasse: null, sautPret: 0, regardVers: null, regard: { x: 0, y: 0 }, regardT: performance.now(),
    };
  }
  const CHATS = [nouveauChat("Vénus", "venus", "dort"), nouveauChat("Mouchka", "mouchka", "dort")];

  let t = 0, minuterie = 0;
  let souris = { x: -1, y: -1, quand: -99 };
  let tenu = null;
  const L = () => LARGEURS[r.taille] || LARGEURS[2];
  const echelle = () => L() / W; // pixels d'écran par unité du dessin

  function changer(c, pose, attente) {
    if (pose !== c.pose) { c.avant = c.pose; c.pose = pose; c.fondu = 0; }
    c.prochain = t + (attente || hasard(15, 40));
  }
  // Réveillé, il le reste un moment ; chaque attention prolonge.
  function eveiller(c, duree) {
    c.eveilFin = Math.max(c.eveilFin, t + (duree || hasard(120, 180)));
  }
  function reveiller(c) {
    if (c.pose !== "dort") return eveiller(c, 90);
    changer(c, Math.random() < 0.5 ? "couche" : "assis", hasard(15, 30));
    eveiller(c);
  }
  // ce qu'il fait tout seul, de temps en temps : endormi, il dort ; éveillé, il change de pose ; fatigué, il se rendort
  function envie(c) {
    const d = Math.random();
    if (c.pose === "dort") changer(c, "dort", 30);
    else if (t > c.eveilFin) changer(c, c.pose === "couche" ? "dort" : "couche", c.pose === "couche" ? 30 : hasard(5, 9));
    else if (c.pose === "assis") changer(c, d < 0.5 ? "couche" : d < 0.75 ? "allonge" : "assis", hasard(15, 35));
    else if (c.pose === "couche") changer(c, d < 0.5 ? "assis" : "allonge", hasard(15, 35));
    else changer(c, d < 0.5 ? "assis" : "couche", hasard(15, 35));
  }

  // ---- bulles et coeurs, au-dessus de sa tête ----
  function auDessus(c, el, dy) {
    const [hx, hy] = TETE[c.pose] || TETE.assis;
    el.style.left = hx * echelle() + "px";
    el.style.bottom = (H - hy + (dy || 34)) * echelle() + "px";
  }
  function bulle(c, texte, ms) {
    if (c.bulle) c.bulle.remove();
    c.bulle = document.createElement("div");
    c.bulle.className = "bulle";
    c.bulle.textContent = texte;
    auDessus(c, c.bulle, 40);
    c.boite.appendChild(c.bulle);
    c.bulleFin = t + (ms || 1500) / 1000;
  }
  function coeur(c) {
    const el = toileCoeur();
    el.className = "coeur";
    auDessus(c, el, 20);
    el.style.marginLeft = hasard(-24, 12) + "px";
    el.style.setProperty("--dx", hasard(-18, 18) + "px");
    c.boite.appendChild(el);
    setTimeout(() => el.remove(), 1700);
  }

  // ---- ce qu'il fait quand on le touche ----
  function caresser(c, distance) {
    if (c.pose === "dort") {
      reveiller(c);
      bulle(c, "Mrrp ?", 1200);
      return;
    }
    eveiller(c, 90);
    if (r.mode !== "calins" || c.chasse) return; // en jeu, ce qui passe sur lui, c'est le jouet
    c.heureux = t + 0.7;
    c.prochain = Math.max(c.prochain, t + 12);
    c.caresse += distance;
    if (c.caresse > 90 && t - c.coeurA > 0.45) { c.caresse = 0; c.coeurA = t; coeur(c); }
    if (t - c.ronron > 6) { c.ronron = t; bulle(c, "rrr rrr", 1600); jaloux(c); }
  }
  // l'autre, s'il est réveillé, regarde et réclame sa part
  function jaloux(c) {
    const autre = CHATS.find((k) => k !== c);
    if (!autre || autre.pose === "dort" || autre.gamelle || autre.chasse || Math.random() < 0.3) return;
    setTimeout(() => {
      if (autre.pose === "dort") return;
      autre.regardVers = { chat: c, fin: t + 2.5 };
      bulle(autre, tirer(["Et moi ?", "Miaou !", "Mrrr !", "Moi aussi"]), 1500);
      eveiller(autre, 60);
    }, 1100);
  }
  function cliquer(c) {
    eveiller(c, c.pose === "dort" ? 0 : 90);
    if (c.pose === "dort") changer(c, "assis", hasard(20, 40));
    c.miaou = t + 1.2;
    c.heureux = 0;
    c.prochain = Math.max(c.prochain, t + 8);
    bulle(c, tirer(MIAOUS), 1400);
  }

  // ---- les croquettes : une gamelle devant lui, elles tombent dedans, il mange, la gamelle s'en va ----
  const GW = 56, GH = 62; // la gamelle et l'air au-dessus, en unités du dessin
  const BOLS = { venus: ["#d0645c", "#a9463f"], mouchka: ["#5b86c2", "#3f6398"] };
  function croquettes(c) {
    if (c.gamelle) return;
    if (c.pose === "dort") changer(c, "assis", hasard(20, 40));
    eveiller(c);
    jaloux(c);
    c.miaou = 0;
    c.prochain = Math.max(c.prochain, t + 15);
    bulle(c, tirer(["Miaou !!", "Mrraou !", "Miam ?"]), 1100);
    const e = echelle();
    const el = document.createElement("canvas");
    el.className = "gamelle";
    el.width = GW * 4; el.height = GH * 4;
    el.style.width = GW * e + "px"; el.style.height = GH * e + "px";
    const [hx] = TETE[c.pose] || TETE.assis;
    el.style.left = Math.min(W - GW / 2, hx + 6) * e + "px";
    el.style.bottom = (H - SOL - 3) * e + "px";
    c.boite.appendChild(el);
    const g = el.getContext("2d");
    g.scale(4, 4);
    const N = 11;
    const grains = Array.from({ length: N }, (_, i) => ({
      x: 28 + hasard(-13, 13), y: 42 - (i > 6 ? 3 : 0) + hasard(-2.5, 2.5), r: hasard(2.2, 2.9),
      a: hasard(0, 3), d: 0.25 + i * 0.07, rang: Math.random(),
    }));
    const ordre = grains.slice().sort((a, b) => b.rang - a.rang); // le chat les prend dans cet ordre
    const [clair, fonce] = BOLS[c.robe] || BOLS.venus;
    const t0 = performance.now();
    let mange = false, fini = false;
    c.gamelle = el;
    function grain(x, y, r, a) {
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = "#8a4f25";
      g.beginPath(); g.ellipse(0, 0, r, r * 0.78, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#b8783f";
      g.beginPath(); g.ellipse(-r * 0.3, -r * 0.25, r * 0.45, r * 0.3, 0, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    function image() {
      if (!c.gamelle) return;
      const s = (performance.now() - t0) / 1000;
      g.clearRect(0, 0, GW, GH);
      g.globalAlpha = s < 0.2 ? s / 0.2 : s > 5.6 ? Math.max(0, 1 - (s - 5.6) / 0.6) : 1;
      // l'ombre, le fond du bol, les croquettes, puis le devant du bol
      g.fillStyle = "rgba(20,14,14,0.18)";
      g.beginPath(); g.ellipse(28, 58.5, 22, 3, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = fonce;
      g.beginPath(); g.ellipse(28, 44, 21, 5, 0, 0, Math.PI * 2); g.fill();
      const restants = s < 1.4 ? N : Math.max(0, N - Math.floor(((s - 1.4) / 3.8) * (N + 1)));
      for (const k of grains) {
        if (ordre.indexOf(k) < N - restants) continue;
        const u = Math.min(1, Math.max(0, (s - k.d) / 0.38));
        if (u <= 0) continue;
        const y = -6 + (k.y + 6) * u * u;
        grain(k.x, y, k.r, k.a + u * 2);
      }
      const corps = g.createLinearGradient(6, 0, 50, 0);
      corps.addColorStop(0, fonce); corps.addColorStop(0.35, clair); corps.addColorStop(1, fonce);
      g.fillStyle = corps;
      g.beginPath();
      g.moveTo(6, 44); g.ellipse(28, 44, 22, 5.5, 0, Math.PI, 0, true);
      g.lineTo(45, 56); g.ellipse(28, 56, 17, 3, 0, 0, Math.PI); g.closePath(); g.fill();
      g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 1.2;
      g.beginPath(); g.ellipse(28, 44, 21.5, 5.2, 0, 0.15, Math.PI - 0.15); g.stroke();
      g.globalAlpha = 1;
      // le chat, lui
      if (!mange && s > 1.4) { mange = true; c.heureux = t + 3.9; bulle(c, "crunch crunch", 1800); }
      if (mange && !fini && s > 3.4 && s < 3.5) bulle(c, "miam miam", 1600);
      if (!fini && s > 5.3) { fini = true; coeur(c); setTimeout(() => coeur(c), 250); bulle(c, "Mrrrou", 1400); }
      if (s > 6.2) { el.remove(); c.gamelle = null; return; }
      requestAnimationFrame(image);
    }
    requestAnimationFrame(image);
  }

  // ---- les jeux : une plume au bout d'un fil, ou le point d'un laser, sous la souris ----
  const enJeu = () => r.mode === "plume" || r.mode === "laser";
  const jouet = { x: -1, y: -1, vx: 0, quand: -99, secousse: 0 };
  const toileJouet = document.createElement("canvas");
  toileJouet.className = "jouet";
  toileJouet.width = toileJouet.height = 160;
  ombre.appendChild(toileJouet);
  const gj = toileJouet.getContext("2d");
  gj.scale(2, 2);
  let jeuRaf = 0;
  function dessinerJouet() {
    gj.clearRect(0, 0, 80, 80);
    if (r.mode === "laser") {
      const lueur = gj.createRadialGradient(40, 40, 0, 40, 40, 14);
      lueur.addColorStop(0, "rgba(255,40,40,0.95)"); lueur.addColorStop(0.3, "rgba(255,30,30,0.5)"); lueur.addColorStop(1, "rgba(255,0,0,0)");
      gj.fillStyle = lueur; gj.beginPath(); gj.arc(40, 40, 14, 0, Math.PI * 2); gj.fill();
      gj.fillStyle = "#fff4f4"; gj.beginPath(); gj.arc(40, 40, 2.2, 0, Math.PI * 2); gj.fill();
      return;
    }
    // la plume pend sous la souris (en (40, 6)) et se balance quand on la promène
    const s = performance.now() / 1000;
    const secoue = Math.max(0, 1 - (performance.now() - jouet.secousse) / 700);
    const angle = Math.max(-1, Math.min(1, -jouet.vx * 0.05)) + Math.sin(s * 3) * 0.08 + Math.sin(s * 25) * 0.5 * secoue;
    gj.save();
    gj.translate(40, 6); gj.rotate(angle);
    gj.strokeStyle = "rgba(60,50,50,0.7)"; gj.lineWidth = 1;
    gj.beginPath(); gj.moveTo(0, 0); gj.lineTo(0, 16); gj.stroke();
    gj.translate(0, 16);
    for (let i = 0; i < 22; i++) {
      const y = 2 + i * 2, l = Math.sin(((i + 2) / 25) * Math.PI) * 9;
      gj.strokeStyle = i % 3 ? "rgba(214,112,160,0.9)" : "rgba(170,74,128,0.9)"; gj.lineWidth = 1.4;
      for (const sens of [-1, 1]) {
        gj.beginPath(); gj.moveTo(0, y); gj.quadraticCurveTo(sens * l * 0.6, y + 1, sens * l, y + 4 + Math.sin(s * 6 + i) * 0.6); gj.stroke();
      }
    }
    gj.strokeStyle = "#7b3a5f"; gj.lineWidth = 1.2;
    gj.beginPath(); gj.moveTo(0, 0); gj.lineTo(0, 50); gj.stroke();
    gj.restore();
  }
  function boucleJeu() {
    jeuRaf = 0;
    const visible = enJeu() && minuterie && souris.x >= 0;
    toileJouet.style.display = visible ? "block" : "none";
    if (!visible) { jouet.x = -1; return; }
    const ax = jouet.x, ay = jouet.y;
    if (jouet.x < 0 || r.mode === "laser") { jouet.x = souris.x; jouet.y = souris.y; }
    else { jouet.x += (souris.x - jouet.x) * 0.2; jouet.y += (souris.y - jouet.y) * 0.2; }
    jouet.vx = jouet.vx * 0.8 + (jouet.x - (ax < 0 ? jouet.x : ax)) * 0.2;
    if (Math.abs(jouet.x - ax) + Math.abs(jouet.y - ay) > 0.6) { jouet.quand = t; relancerSuivi(); }
    toileJouet.style.transform = r.mode === "laser" ? `translate(${jouet.x - 40}px, ${jouet.y - 40}px)` : `translate(${jouet.x - 40}px, ${jouet.y - 6}px)`;
    dessinerJouet();
    jeuRaf = requestAnimationFrame(boucleJeu);
  }
  const relancerJeu = () => { if (!jeuRaf && enJeu()) jeuRaf = requestAnimationFrame(boucleJeu); };

  // Le jouet passe près de lui : il se tapit, remue l'arrière-train, puis bondit dessus.
  function chasser(c) {
    if (c.pose === "dort" || c.gamelle || tenu || !enJeu() || jouet.x < 0) return;
    const h = tete(c);
    const d = Math.hypot(jouet.x - h.x, jouet.y - h.y);
    const bouge = t - jouet.quand < 1.5;
    if (d < 2.2 * L() && bouge) eveiller(c, 60);
    if (c.chasse) {
      if (c.chasse.phase === "tapi" && (d > 1.8 * L() || !bouge)) { arreterTapi(c); c.chasse = null; c.sautPret = t + 1; }
      else if (c.chasse.phase === "tapi" && t >= c.chasse.fin) bondir(c);
      return;
    }
    if (t < c.sautPret || d > 1.5 * L() || !bouge || CHATS.some((k) => k !== c && k.chasse)) return;
    changer(c, "allonge", 30);
    c.chasse = { phase: "tapi", fin: t + hasard(0.9, 1.8) };
    c.chasse.remue = c.toile.animate(
      [{ transform: "translateX(0)" }, { transform: "translateX(-1.5px)" }, { transform: "translateX(1.5px)" }, { transform: "translateX(0)" }],
      { duration: 240, iterations: Infinity, delay: 500 });
  }
  function arreterTapi(c) { if (c.chasse && c.chasse.remue) c.chasse.remue.cancel(); }
  function bondir(c) {
    arreterTapi(c);
    c.chasse.phase = "saut";
    const rc = c.toile.getBoundingClientRect(), h = tete(c), l = L();
    let dx = Math.max(-1.3 * l, Math.min(1.3 * l, jouet.x - h.x));
    dx = Math.max(-rc.left + 4, Math.min(window.innerWidth - rc.right - 4, dx));
    const haut = Math.max(25, Math.min(0.9 * l, h.y - jouet.y + 20));
    c.boite.animate([
      { transform: "translate(0, 0)", easing: "cubic-bezier(.2,.7,.4,1)" },
      { transform: `translate(${dx * 0.55}px, ${-haut}px)`, offset: 0.2, easing: "cubic-bezier(.6,0,.8,.4)" },
      { transform: `translate(${dx}px, 0)`, offset: 0.38 },
      { transform: `translate(${dx}px, 0)`, offset: 0.7, easing: "ease-in-out" },
      { transform: "translate(0, 0)" },
    ], { duration: 2100 });
    // à l'atterrissage : attrapé ou raté
    setTimeout(() => {
      const prise = Math.hypot(jouet.x - (h.x + dx), jouet.y - h.y) < 0.5 * l;
      changer(c, "assis", hasard(10, 20));
      if (prise && r.mode === "plume") { jouet.secousse = performance.now(); bulle(c, tirer(["Mrraou !", "Attrapée !", "Grrr"]), 1300); coeur(c); }
      else if (prise) bulle(c, tirer(["Mrr ?!", "Où ?", "Hein ?"]), 1300);
      else bulle(c, tirer(["Mrr ?", "Raté...", "Mew"]), 1200);
    }, 800);
    setTimeout(() => { c.chasse = null; c.sautPret = t + hasard(1.5, 3.5); }, 2100);
  }

  // ---- dessin ----
  // Où regarder : vers la souris, de -1 à 1 sur chaque axe ; tout droit si elle est partie ou immobile depuis 8 s.
  function tete(c) {
    const rc = c.toile.getBoundingClientRect(), k = rc.width / W;
    const [hx, hy] = TETE[c.pose] || TETE.assis;
    return { x: rc.left + hx * k, y: rc.top + hy * k };
  }
  function cibleRegard(c) {
    let vise = null;
    if (c.regardVers && t < c.regardVers.fin) vise = tete(c.regardVers.chat);
    else if (enJeu() && jouet.x >= 0) vise = jouet;
    else if (souris.x >= 0 && t - souris.quand <= 8) vise = souris;
    if (!vise) return { x: 0, y: 0 };
    const h = tete(c);
    const dx = vise.x - h.x, dy = vise.y - h.y;
    const d = Math.hypot(dx, dy);
    if (d < 1) return { x: 0, y: 0 };
    const f = Math.min(1, d / 140); // tout près de sa tête, les yeux reviennent au centre
    return { x: (dx / d) * f, y: (dy / d) * f };
  }
  // Les yeux rejoignent la cible en douceur, au même pas quelle que soit la cadence. Vrai s'ils ont bougé.
  function approcher(c) {
    const maintenant = performance.now();
    const dt = Math.min(0.2, (maintenant - c.regardT) / 1000);
    c.regardT = maintenant;
    const cible = cibleRegard(c), a = 1 - Math.exp(-dt * 14);
    const nx = c.regard.x + (cible.x - c.regard.x) * a, ny = c.regard.y + (cible.y - c.regard.y) * a;
    const bouge = Math.abs(nx - c.regard.x) + Math.abs(ny - c.regard.y) > 0.003;
    c.regard = { x: nx, y: ny };
    return bouge;
  }
  function dessiner(c) {
    const e = { clin: t < c.clin, miaou: t < c.miaou, heureux: t < c.heureux, regard: c.regard };
    const pose = e.miaou && c.pose === "assis" ? "miaou" : c.pose;
    CI.peindre(c.hors[0], pose, t, e, c.robe);
    const g = c.ctx;
    g.clearRect(0, 0, c.toile.width, c.toile.height);
    if (c.avant && c.fondu < 1) {
      CI.peindre(c.hors[1], c.avant, t, e, c.robe);
      g.globalAlpha = 1 - c.fondu; g.drawImage(c.hors[1].canvas, 0, 0);
      g.globalAlpha = c.fondu;
    }
    g.drawImage(c.hors[0].canvas, 0, 0);
    g.globalAlpha = 1;
    if (c.bulle) auDessus(c, c.bulle, 40);
  }

  // ---- l'horloge : dix images par seconde, rien quand l'onglet est caché ----
  function tic() {
    t += 0.1;
    for (const c of CHATS) {
      if (c.fondu < 1) c.fondu = Math.min(1, c.fondu + 0.2);
      if (t >= c.prochainClin) { c.clin = t + 0.15; c.prochainClin = t + hasard(2.5, 6.5); }
      if (c.bulle && t >= c.bulleFin) { c.bulle.remove(); c.bulle = null; }
      chasser(c);
      if (!tenu && !c.chasse && t >= c.prochain && t > c.miaou && t > c.heureux) envie(c);
      approcher(c);
      dessiner(c);
    }
  }
  function demarrer() {
    if (minuterie || document.hidden || hote.style.display === "none") return;
    minuterie = setInterval(tic, 100);
    relancerJeu();
  }
  function arreter() { clearInterval(minuterie); minuterie = 0; }
  document.addEventListener("visibilitychange", () => (document.hidden ? arreter() : demarrer()));

  // ---- la souris : seul le chat prend la souris, pas le vide autour ----
  const tactile = window.matchMedia && window.matchMedia("(hover: none)").matches;
  function chatSous(x, y) {
    for (let i = CHATS.length - 1; i >= 0; i--) {
      const c = CHATS[i];
      const rc = c.toile.getBoundingClientRect();
      if (x < rc.left || y < rc.top || x >= rc.right || y >= rc.bottom) continue;
      const px = Math.floor((x - rc.left) * c.toile.width / rc.width), py = Math.floor((y - rc.top) * c.toile.height / rc.height);
      // l'ombre au sol est à peine opaque : seul le pelage compte
      if (c.ctx.getImageData(px, py, 1, 1).data[3] > 110) return c;
    }
    return null;
  }
  // Les yeux suivent la souris à la cadence de l'écran, le temps qu'elle bouge ; le reste vit à dix images par seconde.
  let suivi = 0;
  function suivre() {
    suivi = 0;
    if (!minuterie) return;
    let encore = false;
    for (const c of CHATS) if (approcher(c)) { dessiner(c); encore = true; }
    if (encore) suivi = requestAnimationFrame(suivre);
  }
  const relancerSuivi = () => { if (!suivi) suivi = requestAnimationFrame(suivre); };
  // la souris quitte la fenêtre : ils reprennent un regard droit
  document.addEventListener("mouseout", (ev) => {
    if (!ev.relatedTarget) { souris = { ...souris, x: -1 }; relancerSuivi(); }
  }, { passive: true, capture: true });

  let dernier = null;
  document.addEventListener("mousemove", (ev) => {
    const avant = souris;
    souris = { x: ev.clientX, y: ev.clientY, quand: t };
    if (hote.style.display === "none") return;
    relancerSuivi();
    relancerJeu();
    if (tenu) return;
    const c = chatSous(ev.clientX, ev.clientY);
    for (const k of CHATS) k.toile.classList.toggle("prend", tactile || k === c);
    if (c && dernier === c) caresser(c, Math.hypot(ev.clientX - avant.x, ev.clientY - avant.y));
    else if (c && c.pose === "dort") caresser(c, 0);
    dernier = c;
  }, { passive: true, capture: true });

  // ---- attraper le duo et le poser ailleurs ; un clic sans bouger : il miaule ----
  for (const c of CHATS) {
    const toile = c.toile;
    toile.addEventListener("pointerdown", (ev) => {
      if (!tactile && chatSous(ev.clientX, ev.clientY) !== c) return;
      ev.preventDefault();
      ev.stopPropagation();
      tenu = { chat: c, x0: ev.clientX, y0: ev.clientY, maison0: r.maison, bouge: false };
      toile.setPointerCapture(ev.pointerId);
    });
    toile.addEventListener("pointermove", (ev) => {
      if (!tenu || tenu.chat !== c) return;
      const dx = ev.clientX - tenu.x0, dy = ev.clientY - tenu.y0;
      if (!tenu.bouge && Math.hypot(dx, dy) < 6) return;
      if (!tenu.bouge) { tenu.bouge = true; duo.classList.add("tenu"); bulle(c, "Mrraou !", 900); }
      r.maison = Math.max(0, Math.min(maxMaison(), tenu.maison0 - dx));
      duo.style.right = r.maison + "px";
      duo.style.transform = `translateY(${Math.min(0, Math.max(-120, dy))}px)`;
    });
    const lacher = (ev) => {
      if (!tenu || tenu.chat !== c) return;
      const bouge = tenu.bouge;
      tenu = null;
      duo.classList.remove("tenu");
      duo.style.transform = "";
      try { toile.releasePointerCapture(ev.pointerId); } catch (_) { /* déjà relâché */ }
      if (bouge) { if (stock) stock.set({ maison: r.maison }); return; }
      // deux clics rapprochés : les croquettes ; un seul : il miaule
      const maintenant = performance.now();
      if (maintenant - c.clicA < 450) { c.clicA = 0; croquettes(c); } else { c.clicA = maintenant; cliquer(c); }
    };
    toile.addEventListener("pointerup", lacher);
    toile.addEventListener("pointercancel", lacher);
    toile.addEventListener("click", (ev) => ev.stopPropagation());
    toile.addEventListener("contextmenu", (ev) => { ev.preventDefault(); bulle(c, c.nom, 1400); });
  }
  const maxMaison = () => Math.max(0, window.innerWidth - duo.getBoundingClientRect().width - 8);

  // ---- réglages (la fenêtre de l'extension) ----
  function appliquer() {
    if (!LARGEURS[r.taille]) r.taille = DEFAUT.taille;
    duo.style.setProperty("--l", L() + "px");
    const cache = !r.visible || (r.caches || []).includes(location.hostname) || !!document.fullscreenElement;
    hote.style.display = cache ? "none" : "block";
    r.maison = Math.max(0, Math.min(maxMaison(), Number(r.maison) || 0));
    duo.style.right = r.maison + "px";
    if (cache) arreter(); else demarrer();
  }
  document.addEventListener("fullscreenchange", appliquer);
  window.addEventListener("resize", appliquer);

  function lancer(valeurs) {
    Object.assign(r, DEFAUT, valeurs || {});
    document.documentElement.appendChild(hote);
    appliquer();
    for (const c of CHATS) dessiner(c);
  }
  if (stock) {
    stock.get(DEFAUT, lancer);
    chrome.storage.onChanged.addListener((ch, zone) => {
      if (zone !== "local") return;
      for (const [cle, { newValue }] of Object.entries(ch)) {
        if (cle === "appel") {
          if (hote.style.display === "none" || document.hidden) continue;
          CHATS.forEach((c, i) => setTimeout(() => { cliquer(c); eveiller(c); }, i * 450));
        } else if (cle === "mode") {
          r.mode = newValue || DEFAUT.mode;
          // on sort un jouet : ils se réveillent pour jouer
          if (enJeu() && hote.style.display !== "none") CHATS.forEach((c, i) => setTimeout(() => { reveiller(c); bulle(c, "Mrrp !", 1000); }, i * 400));
          relancerJeu();
        } else if (cle === "croquettes") {
          if (hote.style.display === "none" || document.hidden) continue;
          CHATS.forEach((c, i) => setTimeout(() => croquettes(c), i * 300));
        } else if (cle in DEFAUT) r[cle] = newValue === undefined ? DEFAUT[cle] : newValue;
      }
      appliquer();
    });
  } else lancer({});
})();
