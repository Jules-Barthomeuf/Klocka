// La voix dans les pages (16 déc. 2026, Jules : « ça doit marcher via l'extension ailleurs aussi : dans Gmail, on appuie sur
// Option, on a le même design en haut de la page, on dit ouvre le dossier KFC, ça l'ouvre direct dans la fenêtre »).
// Le même geste que dans l'application (src/components/pilote/CommandeVocale.jsx) : un appui bref sur Option seule allume
// le micro, un autre le coupe. Le son part au relais de transcription de Klocka par le fond (le port « visio », voix
// « commande ») ; la phrase se comprend ici, sans IA, avec le même fichier que l'application (commande-vocale.js, copie
// exacte vérifiée par les tests). Un dossier, un projet ou une page de Klocka s'ouvre dans le même onglet, le micro rallumé
// à l'arrivée (« ?voix=1 »). Modifier un champ ne se fait que dans Klocka.
// Firefox et Safari parlent `browser`, Chrome `chrome` : le même code pour les trois.
(() => {
  if (window.__klockaVoix) return;
  window.__klockaVoix = true;
  const api = globalThis.browser ?? globalThis.chrome;

  const APPUI_BREF_MS = 700;
  const SILENCE_PAGE_MS = 450;
  const SILENCE_FIN_MS = 1200; // un dossier, un projet : la phrase finie, jamais au milieu
  const SILENCE_LONG_MS = 900; // un site ou une recherche : le nom peut encore grandir (« Paul » puis « Paul Durand »)
  const SILENCE_PHRASE_MS = 2300;
  const COUPURE_MS = 3 * 60 * 1000;
  // Les adresses des pages de Klocka (src/lib/adresses.js), pour celles qu'on nomme à la voix.
  const ADRESSES = { DashboardEquipe: "Dashboard", Dashboard: "TableauDeBord", Analyse: "Dossiers", AdminProjets: "Projets", Prospection: "Prospection", Relances: "Relances", SimulateurRentabilite: "Simulateur", KData: "KData", CrmTwenty: "CRM", Semaine: "Agenda", Offres: "Offres", Statistiques: "Statistiques", MemoireKlocka: "Memoire", Personnalisation: "Personnalisation" };

  let cv = null; // le module commande-vocale.js, chargé au premier appui
  let base = "";
  let cibles = [];
  let moi = null; // l'adresse de connexion à Klocka : Gmail, le Drive et l'Agenda s'ouvrent sur ce compte Google
  const e = { allume: false, appui: null, texte: "", vu: [], attente: null, silence: null, phrase: null, coupure: null, effacer: null };

  // --- L'affichage : la bulle en haut, le texte dessous (le dessin de l'application) -----------------------------------
  let hote = null; let bulle = null; let ligne = null; let aide = null; let carte = null;
  function monter() {
    if (hote) return;
    hote = document.createElement("div");
    hote.setAttribute("data-klocka-voix", "");
    hote.style.cssText = "position:fixed;inset:16px 0 auto 0;z-index:2147483646;display:flex;justify-content:center;pointer-events:none;";
    const ombre = hote.attachShadow({ mode: "open" });
    ombre.innerHTML = `<style>
      :host { all: initial; }
      .col { display:flex; flex-direction:column; align-items:center; gap:8px; font-family: Inter, system-ui, -apple-system, sans-serif; }
      .bulle { display:flex; align-items:center; gap:12px; max-width:640px; padding:10px 16px; border-radius:999px; border:1px solid var(--bord-doux); background:var(--barre); color:var(--encre); font-size:14px; line-height:20px; box-shadow:0 10px 30px var(--ombre); backdrop-filter:blur(24px); -webkit-backdrop-filter:blur(24px); animation: entre .3s cubic-bezier(.22,1,.36,1); }
      .micro { width:28px; height:28px; flex:none; display:grid; place-items:center; border-radius:999px; background:var(--ctl); color:var(--ardoise); }
      .allume .micro { background:var(--pervenche); color:var(--pervenche-fonce); animation: pouls 1.6s ease-in-out infinite; }
      .ligne { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
      .ligne.attente { color:var(--ardoise); }
      .aide { flex:none; font-size:12px; color:var(--ardoise); }
      .carte { width:440px; max-width:calc(100vw - 32px); box-sizing:border-box; padding:12px 16px; border-radius:16px; border:1px solid var(--bord-doux); background:var(--barre); color:var(--encre); font-size:14px; line-height:20px; box-shadow:0 10px 30px var(--ombre); animation: entre .3s cubic-bezier(.22,1,.36,1); }
      .carte p { margin:0; }
      .carte ol { margin:8px 0 0; padding:0; list-style:none; }
      .carte li { display:flex; gap:8px; }
      .carte li span:first-child { width:16px; flex:none; text-align:right; color:var(--ardoise); font-variant-numeric:tabular-nums; }
      [hidden] { display:none !important; }
      @keyframes entre { from { opacity:0; transform:translateY(-8px); } to { opacity:1; transform:none; } }
      @keyframes pouls { 50% { opacity:.55; } }
    </style>
    <div class="col">
      <div class="bulle"><span class="micro"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg></span><span class="ligne"></span><span class="aide">Option pour couper</span></div>
      <div class="carte" hidden></div>
    </div>`;
    bulle = ombre.querySelector(".bulle"); ligne = ombre.querySelector(".ligne"); aide = ombre.querySelector(".aide"); carte = ombre.querySelector(".carte");
    document.documentElement.appendChild(hote);
    Promise.resolve(api.storage.local.get("apparence")).then((r) => globalThis.klockaApparence?.poser(hote, r?.apparence)).catch(() => globalThis.klockaApparence?.poser(hote, null));
  }
  function dessiner(entendu = null) {
    monter();
    hote.hidden = !e.allume && carte.hidden;
    bulle.classList.toggle("allume", e.allume);
    const t = entendu ?? "";
    ligne.textContent = t || (e.allume ? "Je vous écoute" : "Micro coupé");
    ligne.classList.toggle("attente", !t);
    aide.hidden = !e.allume || !!t;
  }
  // Le journal (16 déc. 2026) : la phrase entendue et ce qui en a été fait, gardé par Klocka pour rejouer les ratés.
  // plus : la famille, les autres cibles, qui a décidé (toujours le code ici : l'extension n'appelle pas Haiku). Jamais le
  // contenu du mail : l'adresse de la page sans ce qui suit « # », la phrase dite et la réponse.
  function noter(fait, plus = {}) {
    if (!e.dernier || !fait) return;
    const r = e.dernierR;
    const auto = r ? { famille: cv.familleDe(r), decideur: "code", cibles: r.candidats || [] } : {};
    api.runtime.sendMessage({ quoi: "voix:journal", corps: { source: "extension", ou: location.hostname + location.pathname, dit: e.dernier, fait, delai_ms: e.motA ? Date.now() - e.motA : null, ...auto, ...plus } }).catch(() => {});
  }
  function repondre(texte, choix = null, duree = 6000) {
    if (texte) noter(choix ? `${texte} [${choix.map((c) => c.titre).join(" | ")}]` : texte);
    monter();
    carte.hidden = false;
    carte.innerHTML = "";
    const p = document.createElement("p"); p.textContent = texte; carte.appendChild(p);
    if (choix) {
      const ol = document.createElement("ol");
      choix.forEach((c, i) => { const li = document.createElement("li"); const n = document.createElement("span"); n.textContent = String(i + 1); const nom = document.createElement("span"); nom.textContent = c.titre; li.append(n, nom); ol.appendChild(li); });
      carte.appendChild(ol);
    }
    clearTimeout(e.effacer);
    if (!choix) e.effacer = setTimeout(() => { carte.hidden = true; dessiner(); }, duree);
    dessiner();
  }

  // --- Ouvrir dans Klocka, dans le même onglet ------------------------------------------------------------------------
  function ouvrir(aller) {
    if (aller.genre === "site") {
      const ici = location.href.split("#")[0] === aller.url.split("#")[0];
      noter(`Ouvre ${aller.url}`);
      clearTimeout(e.effacer); monter(); carte.hidden = true; dessiner(aller.requete ? `Je cherche « ${aller.requete} »` : "J'ouvre");
      // La même page (une recherche Gmail) : seule l'adresse change, le micro reste allumé.
      if (ici) { e.texte = ""; e.vu = []; location.assign(aller.url); return; }
      // Un autre site : le micro se rallume à l'arrivée, s'il y est permis.
      Promise.resolve(api.storage.local.set({ voix_rallumer: Date.now() })).catch(() => {}).finally(() => { eteindre(); location.assign(aller.url); });
      return;
    }
    const qs = new URLSearchParams({ ...(aller.params || {}), voix: "1" }).toString();
    noter(`Ouvre Klocka : ${ADRESSES[aller.page] || aller.page}?${qs}`);
    eteindre();
    location.assign(`${base}/${ADRESSES[aller.page] || aller.page}?${qs}`);
  }
  // La boîte Gmail où l'on est (/mail/u/1/ : la deuxième) : une recherche de mail y reste.
  const compte = () => Number((location.pathname.match(/^\/(?:mail|chat|drive|calendar)(?:\/[a-z]+)?\/u\/(\d+)/) || [])[1] || 0);
  // Déjà dans sa propre boîte (le titre de Gmail porte l'adresse) : on y reste, sans recharger. Ailleurs, son compte par l'adresse.
  const monCompte = () => {
    const ici = (document.title.match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/) || [])[0];
    return ici && moi && ici.toLowerCase() === moi.toLowerCase() && location.hostname === "mail.google.com" ? { rang: compte() } : { rang: compte(), email: moi };
  };
  // « Mets les documents dans le Drive », « réponds à ce mail » : l'assistant de l'extension, qui lit le mail ouvert, comme
  // si on l'avait écrit dans le panneau. Rien ne part sans « Oui » ; la suite se lit dans le panneau Klocka.
  async function confier(texte) {
    repondre("Je m'en occupe : la suite s'affiche dans le panneau Klocka.", null, 8000);
    try {
      const r = await api.runtime.sendMessage({ quoi: "voix:assistant", texte });
      if (r?.error) repondre(r.error);
    } catch { repondre("L'extension a été rechargée : rechargez cette page, puis recommencez."); }
  }
  const ouvrirCible = (c) => ouvrir(c.genre === "dossier" ? { page: "Analyse", params: { deal_id: c.id } } : { page: "AdminProjets", params: { id: c.id } });

  // --- Le son : le micro de la page, au relais par le fond -------------------------------------------------------------
  let port = null; let flux = null; let ctx = null; let noeud = null;
  function versPcm16(d, de, vers = 16000) {
    const pas = de / vers; const n = Math.floor(d.length / pas); const out = new Int16Array(n);
    for (let i = 0; i < n; i += 1) {
      const a = Math.floor(i * pas); const b = Math.min(d.length, Math.max(a + 1, Math.floor((i + 1) * pas)));
      let s = 0; for (let k = a; k < b; k += 1) s += d[k];
      const v = Math.max(-1, Math.min(1, s / (b - a))); out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    return out;
  }
  function brancher() {
    if (port) return port;
    port = api.runtime.connect({ name: "visio" });
    port.onMessage.addListener((m) => {
      if (m?.qui !== "commande") return;
      if (m.quoi === "texte") { e.texte += m.delta || ""; entendre(e.texte); }
      else if (m.quoi === "coupure") { e.texte = ""; e.vu = []; } // le fond rouvre la connexion, le texte repart de zéro
      else if (m.quoi === "etat" && m.etat === "erreur") repondre(m.message || "La transcription ne répond pas.");
    });
    port.onDisconnect.addListener(() => { port = null; if (e.allume) setTimeout(() => { if (e.allume) brancher().postMessage({ quoi: "ouvrir", voix: ["commande"] }); }, 1000); });
    return port;
  }
  async function prendreMicro() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    flux = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    ctx = new Ctx();
    await ctx.resume().catch(() => {});
    const source = ctx.createMediaStreamSource(flux);
    noeud = ctx.createScriptProcessor(4096, 1, 1);
    const muet = ctx.createGain(); muet.gain.value = 0;
    const taux = ctx.sampleRate;
    let tampon = []; let taille = 0;
    noeud.onaudioprocess = (ev) => {
      if (!e.allume || !port) return;
      const pcm = versPcm16(ev.inputBuffer.getChannelData(0), taux);
      tampon.push(pcm); taille += pcm.length;
      if (taille < 1600) return;
      const paquet = new Int16Array(taille); let o = 0;
      for (const p of tampon) { paquet.set(p, o); o += p.length; }
      tampon = []; taille = 0;
      const oct = new Uint8Array(paquet.buffer); let b = "";
      for (let i = 0; i < oct.length; i += 0x8000) b += String.fromCharCode.apply(null, oct.subarray(i, i + 0x8000));
      port.postMessage({ quoi: "son", qui: "commande", b64: btoa(b) });
    };
    source.connect(noeud); noeud.connect(muet); muet.connect(ctx.destination);
  }
  function lacherMicro() {
    try { noeud?.disconnect(); } catch { /* déjà fait */ }
    for (const t of flux?.getTracks() || []) t.stop();
    ctx?.close().catch(() => {});
    flux = null; ctx = null; noeud = null;
  }

  async function allumer() {
    if (e.allume) return;
    e.allume = true; e.texte = ""; e.vu = []; e.attente = null;
    carte && (carte.hidden = true);
    dessiner();
    try {
      if (!cv) cv = await import(api.runtime.getURL("commande-vocale.js"));
      const r = await api.runtime.sendMessage({ quoi: "voix:cibles" });
      if (r?.error) throw new Error(r.error);
      base = r.base; cibles = r.cibles || []; moi = r.email || null;
      brancher().postMessage({ quoi: "ouvrir", voix: ["commande"] });
      await prendreMicro();
      reveiller();
    } catch (x) {
      const refus = /NotAllowed|Security/i.test(x?.name || x?.message || "");
      eteindre(refus ? "Le micro est refusé à cette page : autorisez-le dans la barre d'adresse." : (x?.message || "La voix ne démarre pas."));
    }
  }
  function eteindre(message = null) {
    if (!e.allume) { if (message) repondre(message); return; }
    e.allume = false; e.attente = null;
    clearTimeout(e.silence); clearTimeout(e.phrase); clearTimeout(e.coupure);
    lacherMicro();
    try { port?.postMessage({ quoi: "fermer", voix: ["commande"] }); } catch { /* fond endormi */ }
    // « Micro coupé » : la bulle le dit déjà, sans carte en dessous (16 déc. 2026, Jules) ; elle s'efface vite.
    if (message && message !== "Micro coupé.") { repondre(message); return; }
    if (carte) carte.hidden = true;
    dessiner();
    hote.hidden = false;
    clearTimeout(e.effacer);
    e.effacer = setTimeout(() => dessiner(), 1500);
  }
  function reveiller() { clearTimeout(e.coupure); e.coupure = setTimeout(() => eteindre("Micro coupé après trois minutes sans un mot. Option pour le rallumer."), COUPURE_MS); }

  // --- Comprendre, au fil des mots (la même logique que l'application) -------------------------------------------------
  function consommer() { e.vu = e.courant || []; clearTimeout(e.silence); clearTimeout(e.phrase); dessiner(); }
  function finirPhrase(seg) {
    if (!e.allume) return;
    if (e.attente) {
      const c = cv.resoudreChoix(seg, e.attente);
      if (c?.annule) { e.attente = null; repondre("D'accord, je laisse."); consommer(); return; }
      if (c) { ouvrirCible(c); return; }
    }
    const r = cv.comprendreCommande(seg, { cibles, final: true, compte: monCompte() });
    e.dernierR = r;
    if (r.aller) { ouvrir(r.aller); return; }
    if (r.mission) { confier(seg); consommer(); return; }
    if (r.choix) { e.attente = r.choix; repondre(r.dire, r.choix); }
    else if (r.modifier) repondre("Ici, je sais ouvrir un dossier, un projet, une page de Klocka ou un site, et chercher un mail. Pour modifier un champ, dites-le dans Klocka.");
    else if (!e.attente) repondre(r.dire);
    else repondre("Je n'ai pas compris lequel. Dites le numéro ou un mot de plus.", e.attente);
    consommer();
  }
  function entendre(t) {
    if (!e.allume || !cv) return;
    const mots = String(t || "").trim().split(/\s+/).filter(Boolean);
    e.courant = mots;
    const memes = e.vu.length && mots.length > e.vu.length && e.vu.filter((m, i) => cv.normaliser(m) === cv.normaliser(mots[i] || "")).length >= Math.ceil(e.vu.length * 0.8);
    const deja = mots.length <= e.vu.length && mots.every((m, i) => cv.normaliser(m) === cv.normaliser(e.vu[i] || ""));
    const seg = (memes ? mots.slice(e.vu.length) : deja ? [] : mots).join(" ");
    if (!seg) return;
    reveiller();
    dessiner(seg);
    clearTimeout(e.silence); clearTimeout(e.phrase);
    e.dernier = seg; e.motA = Date.now(); e.dernierR = null;
    if (cv.demandeArret(seg)) { eteindre("Micro coupé."); return; }
    if (e.attente) {
      const c = cv.resoudreChoix(seg, e.attente);
      if (c && !c.annule) e.silence = setTimeout(() => ouvrirCible(c), SILENCE_FIN_MS);
    } else {
      const r = cv.comprendreCommande(seg, { cibles, compte: monCompte() });
      e.dernierR = r;
      if (r.aller && r.sur) { ouvrir(r.aller); return; }
      if (r.aller) e.silence = setTimeout(() => ouvrir(r.aller), r.fin ? SILENCE_FIN_MS : r.long ? SILENCE_LONG_MS : SILENCE_PAGE_MS);
    }
    e.phrase = setTimeout(() => finirPhrase(seg), SILENCE_PHRASE_MS);
  }

  // Essais sans micro, seulement avec une Klocka locale (outils de développement) : la page envoie le texte « entendu ».
  window.addEventListener("message", (ev) => {
    if (ev.source !== window || ev.data?.klocka !== "voix-essai" || !/^http:\/\/(localhost|127\.0\.0\.1)/.test(base)) return;
    e.texte = String(ev.data.texte || ""); entendre(e.texte);
  });

  // Arrivé d'un autre site à la voix (« ouvre Maps à Nice ») : le micro se rallume, comme dans Klocka avec « ?voix=1 ».
  Promise.resolve(api.storage.local.get("voix_rallumer")).then((r) => {
    if (!r?.voix_rallumer) return;
    api.storage.local.remove("voix_rallumer");
    if (Date.now() - r.voix_rallumer < 15000) allumer();
  }).catch(() => {});

  // --- Option : un appui bref seul allume ou coupe ---------------------------------------------------------------------
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Alt" && !ev.repeat && !ev.metaKey && !ev.ctrlKey && !ev.shiftKey) { e.appui = Date.now(); return; }
    e.appui = null; // Option avec une autre touche (un caractère, un raccourci) : ce n'était pas pour la voix
    if (ev.key === "Escape" && e.allume) eteindre("Micro coupé.");
  }, true);
  window.addEventListener("keyup", (ev) => {
    if (ev.key !== "Alt") return;
    const bref = e.appui && Date.now() - e.appui < APPUI_BREF_MS;
    e.appui = null;
    if (!bref) return;
    if (e.allume) eteindre("Micro coupé."); else allumer();
  }, true);
  window.addEventListener("pointerdown", () => { e.appui = null; }, true);
  window.addEventListener("blur", () => { e.appui = null; });
})();
