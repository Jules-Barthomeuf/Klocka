// Le mode visio (28 nov. 2026, Jules : « Paul fait ses visios sur Teams ou Google Meet ; il tape sur l'extension, mode
// visio, et on a tout un panneau à droite qui peut bouger ou se réduire, qui se remplit en même temps, avec chaque
// question du questionnaire »). Ce script pose le panneau dans la page de la visio (Google Meet, Teams dans le
// navigateur), à l'écart de son style (une racine fantôme). Il ne s'ouvre que demandé : la fenêtre de l'extension
// (« Ouvrir le mode visio »), ou Cmd + K sur la page. Rien n'est capté avant « Démarrer l'enregistrement ».
//
// Le son vient de visio-page.js (le monde de la page). Il passe au fond de l'extension (fond.js), qui le relaie au
// relais de transcription de Klocka ; les mots reviennent ici, assemblés en répliques et envoyés à Klocka, qui relit
// et coche les questions (une réponse nette, ou « à creuser »), avec la citation exacte.
//
// Les écrans suivent les maquettes de Jules du 29 nov. 2026 : avant l'appel (le titre, le son, le nom du client, le
// champ de transcription, trois questions et « Tout voir ») ; pendant (le nom et le temps, la transcription, les
// indispensables en carte, la dernière réponse éclairée) ; après (« exactement comme le mode appel » : le chat de
// l'assistant, son raisonnement, les actions proposées avec l'œil et l'interrupteur, la fiche ; on précise en écrivant
// ou en dictant, on valide) ; puis « Tout est complété », en blanc, chaque ligne cochée. Rien ne part sans Valider.
// Firefox et Safari parlent `browser`, Chrome `chrome` : le même code pour les trois.
(() => {
  if (window.__klockaPanneau) return;
  window.__klockaPanneau = true;
  const api = globalThis.browser ?? globalThis.chrome;
  // La planche des écrans (12 déc. 2026, /PlancheVisio) : le panneau tourne dans un cadre de Klocka, avec une fausse
  // extension ; elle peut dire la plateforme montrée et lancer l'appel joué. Ailleurs, rien de posé : sans effet.
  const PLANCHE = globalThis.__klockaPlanche || null;
  // Posé aussi, au clic sur « Mode visio », sur une autre page de visio que Meet ou Teams.
  const PLATEFORME = PLANCHE?.plateforme ? PLANCHE.plateforme : location.hostname === "meet.google.com" ? "meet" : /(^|\.)teams\.(microsoft|live)\.com$/.test(location.hostname) ? "teams" : null;
  // Le mode essai (30 nov. 2026, Jules : « faire comme si je faisais un vrai call avec un prospect ou un client ») : la
  // page /VisioEssai de Klocka joue l'appel. Le client simulé y parle ; ses répliques arrivent ici par la page, nommées
  // « client », et ce qui s'entend pendant qu'il parle (sa voix dans les haut-parleurs) n'est pas transcrit. Le reste est
  // le chemin d'une vraie visio ; au OK, rien ne part (server/visio/seance.js).
  const ESSAI = /^\/VisioEssai/i.test(location.pathname) && /(^|\.)klocka\.immo$|^localhost$|^127\.0\.0\.1$/.test(location.hostname);
  // L'essai joué ouvert d'un clic (12 déc. 2026, Jules : « un moyen facile d'accéder au mode essai ; je tape, ça met la
  // transcription, ça remplit le questionnaire, et je teste le post-call ») : /VisioEssai?joue=strategie (ou presentation),
  // ouvert par « Essai d'appel » dans l'extension ; le panneau s'ouvre et l'appel se joue tout seul, sans micro.
  const JOUE = ESSAI ? new URLSearchParams(location.search).get("joue") : PLANCHE?.joue || null;
  const NOM = ESSAI ? "Essai" : PLATEFORME === "meet" ? "Google Meet" : PLATEFORME === "teams" ? "Teams" : location.hostname;
  let essaiId = null;
  let muetJusqua = 0;
  // L'appel joué tout seul (30 nov. 2026, Jules : « je ne veux pas utiliser ma voix, je veux juste pouvoir faire comme un
  // mode essai dans l'appel ») : choisi dans le menu, il ne prend aucun micro ; Paul et le client sont écrits par Klocka
  // (server/visio/essai.js) par morceaux, et défilent dans la transcription comme un vrai appel. Au OK, rien ne part.
  let essaiJoue = false;
  const jeu = { file: [], joue: [], fin: false, charge: false, minuterie: null };
  let phaseDite = null;
  const aLaPage = (m) => { if (ESSAI) window.postMessage({ klocka: "visio-essai-panneau", ...m }, location.origin); };
  const CLE = `visio_seance:${location.host}${location.pathname}`;
  // Après vingt-cinq minutes d'enregistrement, les indispensables qui manquent se signalent : la fin approche.
  const FIN_PROCHE_MS = 25 * 60 * 1000;
  // La vitesse (28 nov. 2026, Jules : « je dis SCI à l'IS déjà créée, et ça prend plein de secondes ») : une phrase
  // compte comme finie après 1,2 s de silence, part tout de suite, et Klocka est relancé toutes les deux secondes tant
  // qu'il reste du texte à lire.
  const ENVOI_MS = 2000;
  const SILENCE_MS = 1200;
  // Ce que l'assistant fait pendant qu'il prépare la fiche : une étape toutes les six secondes environ.
  const ETAPES_LECTURE = ["Je relis toute la transcription", "Je vérifie chaque réponse du questionnaire", "Je remplis la fiche de sortie", "J'écris le mail de suite et la relance"];
  const ETAPES_PRESENTATION = ["Je relis toute la transcription", "Je repère chaque projet présenté", "Je note son avis sur chacun", "J'écris le mail de suite et la relance"];

  // --- L'état ----------------------------------------------------------------------------------------------------
  let Q = null; // le questionnaire (sections, fiche de sortie)
  let seance = null; // la séance vue par Klocka
  let phase = "pret"; // pret | enregistre | pause | apres | recu
  let erreur = null;
  let toutVoir = false;
  const deplies = new Set();
  const recents = new Map(); // code -> instant du changement (la ligne s'éclaire)
  let enregistreDepuis = null;
  let cumulMs = 0;
  const pistes = { paul: 0, client: 0, salle: 0 };
  const niveaux = { paul: 0, client: 0, salle: 0, ressenti: 0, test: 0 };
  // Le test du micro avant l'appel (30 nov. 2026, Jules : « un truc pour tester son micro », sa capture) : le niveau en
  // barres, « Micro OK » dès qu'une voix a été entendue. Il tourne tant que l'écran d'avant l'appel est ouvert.
  // Il démarre au clic sur le micro (30 nov. 2026, Jules : « il faut qu'on clique sur le micro, et ensuite on peut
  // tester ») : sans ce clic, le navigateur laisse le son de la page muet, et rien ne bougeait.
  const test = { voulu: false, actif: false, entendu: false, refuse: false, depuis: 0, signal: false, etape: null, raison: null, etat: null };
  // Le son : un seul mode (30 nov. 2026, Jules : « en écouteurs ça marche, en haut-parleur non, alors que je n'ai pas
  // d'écouteurs ; on met qu'un mode, qui marche pour les deux »). Les deux voix sont prises séparément dans la visio : la
  // sienne dans ce que la visio envoie, celle du client dans ce qu'elle reçoit. Ça ne dépend pas de ce qui sort du son :
  // la visio retire déjà de son micro l'écho du client. L'ancien « haut-parleur » rouvrait le micro brut, que Firefox
  // ne donnait pas pendant que la visio le tenait : la transcription ne recevait rien.
  const son = "casque";
  // La sorte de visio (29 nov. 2026, Jules : « pas forcément que le questionnaire de découverte ; ça doit servir aux autres
  // quand ils présentent des projets à un client ») : « decouverte » (le questionnaire suivi en direct) ou « presentation »
  // (la transcription seule ; après, l'avis du client sur chaque projet). Gardée d'une visio à l'autre.
  // L'enregistrement simple d'abord (14 déc. 2026, Jules : « il faut que ce soit plus simple ») : un clic, rien pendant
  // l'appel, la transcription rangée sur la fiche du client à la fin. Stratégie et Présentation restent dans le menu.
  let typeVisio = "enregistrement";
  // La sorte de visio de départ, réglée dans la roue de l'extension (« Visio de départ ») ; Découverte sinon.
  let typeDefaut = "enregistrement";
  let menuType = false;
  const presentation = () => (seance?.type || typeVisio) === "presentation";
  const simple = () => (seance?.type || typeVisio) === "enregistrement";
  const TYPES_VISIO = ["decouverte", "presentation", "enregistrement"];
  const voixDuSon = () => (son === "casque" ? ["paul", "client"] : ["salle"]);
  const etatVoix = { paul: null, client: null, ressenti: null };
  let clientNom = "";
  let clientId = null;
  let clientEmail = null;
  // La visio de l'heure dans l'agenda de Paul (29 nov. 2026, Jules : « on sait qu'on fait une visio avec Christophe ;
  // on n'a plus qu'à démarrer ») : { titre, debut } ; le client est posé dans le champ s'il est vide.
  let agenda = null;
  // La transcription complète de la séance (12 déc. 2026, Jules : « dans la fiche après l'appel, il doit aussi y avoir le
  // transcript complet ») : lue chez Klocka une fois l'appel fini, le panneau n'en garde que les 60 dernières phrases.
  let texteEntier = null; // { id, repliques }
  let suggestions = [];
  let saisies = {}; // les corrections de la fiche de sortie, par champ
  let dicte = false;
  let envoiEnCours = false;
  let reduit = false;
  let visible = false;
  // Après l'appel : les actions cochées, le mail et la relance tels qu'ils partiront, le fil du chat.
  const apresVide = () => ({ avis: {}, coches: new Set(), mail: null, relance: null, projets: [], fil: [], brouillon: "", ouverte: null, raisonnement: false, transcription: false, occupe: false, aEcrit: false, envoi: false, recu: null, debut: Date.now(), echec: null, defiler: false, erreurDetail: null });
  let apres = apresVide();

  const tampons = { paul: "", client: "", salle: "" };
  const derniers = { paul: 0, client: 0, salle: 0 };
  const VOIX = ["paul", "client", "salle"];
  const toutDecouper = () => { for (const q of VOIX) decouper(q, true); };
  let aEnvoyer = [];
  let aLire = 0; // le dernier numéro envoyé que Klocka n'a pas encore lu
  // La transcription montrée dans le panneau : les phrases finies (60 dernières), puis ce qui se dit encore.
  const vu = [];
  let dernierN = 0;
  const nouveauN = () => { let n = Date.now(); if (n <= dernierN) n = dernierN + 1; dernierN = n; return n; };

  // Un message au fond de l'extension ; endormi, le fond ne reçoit pas le premier (« Receiving end does not exist ») :
  // une seconde tentative le réveille.
  const auFond = async (msg) => {
    try { return await api.runtime.sendMessage(msg); } catch (e) {
      if (!/receiving end|establish connection|message port closed/i.test(String(e?.message || e))) throw e;
      await new Promise((ok) => setTimeout(ok, 600));
      return api.runtime.sendMessage(msg);
    }
  };
  const appel = async (chemin, methode = "GET", corps = null) => {
    const r = await auFond({ quoi: "visio:api", chemin, methode, corps });
    if (!r) throw new Error("L'extension ne répond pas : recharge la page.");
    if (r.error) throw new Error(r.error);
    return r;
  };
  const garder = () => api.storage.local.set({ [CLE]: seance ? { id: seance.id, cumulMs } : null });

  // --- Le son : la page, le fond --------------------------------------------------------------------------------
  let port = null;
  let voixOuvertes = [];
  function brancherPort() {
    if (port) return port;
    port = api.runtime.connect({ name: "visio" });
    port.onMessage.addListener(surFond);
    port.onDisconnect.addListener(() => {
      port = null;
      // Le fond s'est endormi ou relancé : on rouvre les voix en cours.
      if (voixOuvertes.length) setTimeout(() => { if (voixOuvertes.length) brancherPort().postMessage({ quoi: "ouvrir", voix: voixOuvertes }); }, 1000);
    });
    return port;
  }
  // Le protocole de visio-page.js (le même numéro des deux côtés) : un ancien script resté dans la page ne répond pas.
  const PROTOCOLE = 3;
  const ordrePage = (o, plus = {}) => window.postMessage({ klocka: `visio-ordre-${PROTOCOLE}`, ordre: o, ...plus }, location.origin);

  // --- Le micro pris par le panneau lui-même (30 nov. 2026, Jules : « je démarre l'enregistrement, ça fait j'écoute,
  // mais ça ne fait rien » ; « Transcription : can't flush audio before sending any audio bytes ») : sur la vraie page de
  // Meet, chez Jules, le script posé dans la page (visio-page.js) ne rendait aucun son, et la transcription ne recevait
  // rien. Le haut-parleur, le test du micro et la dictée du ressenti n'ont besoin que du micro : le panneau l'ouvre
  // lui-même, sans passer par la page. Seuls les écouteurs (la voix du client prise dans la visio) restent à la page.
  const direct = { qui: null, flux: null, ctx: null, noeud: null };
  function versPcm16(e, de, vers = 16000) {
    const pas = de / vers;
    const n = Math.floor(e.length / pas);
    const out = new Int16Array(n);
    for (let i = 0; i < n; i += 1) {
      const a = Math.floor(i * pas);
      const b = Math.min(e.length, Math.max(a + 1, Math.floor((i + 1) * pas)));
      let somme = 0;
      for (let k = a; k < b; k += 1) somme += e[k];
      const v = Math.max(-1, Math.min(1, somme / (b - a)));
      out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    return out;
  }
  function arreterDirect() {
    try { direct.noeud?.disconnect(); } catch { /* déjà fait */ }
    for (const t of direct.flux?.getTracks() || []) t.stop();
    direct.ctx?.close().catch(() => {});
    Object.assign(direct, { qui: null, flux: null, ctx: null, noeud: null });
  }
  async function micDirect(qui, { brut = false } = {}) {
    arreterDirect();
    ordrePage("arreter");
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!navigator.mediaDevices?.getUserMedia || !Ctx) throw new Error("indisponible");
    if (qui === "test") recevoir({ quoi: "test-etape", etape: "micro" });
    const reglage = brut ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : { echoCancellation: true, noiseSuppression: true };
    let flux;
    try { flux = await navigator.mediaDevices.getUserMedia({ audio: reglage }); } catch (x) {
      const raison = x?.name || String(x);
      if (qui === "test") { recevoir({ quoi: "test", ok: false, raison }); return; }
      erreur = /NotAllowed|Security/i.test(raison) ? "Le micro est refusé à la page : autorise-le dans la barre d'adresse." : `Micro : ${raison}`;
      dessiner();
      return;
    }
    const ctx = new Ctx();
    await ctx.resume().catch(() => {});
    const source = ctx.createMediaStreamSource(flux);
    const noeud = ctx.createScriptProcessor(4096, 1, 1);
    const muet = ctx.createGain();
    muet.gain.value = 0;
    const taux = ctx.sampleRate;
    let tampon = [];
    let taille = 0;
    let niveau = 0;
    noeud.onaudioprocess = (e) => {
      const d = e.inputBuffer.getChannelData(0);
      let somme = 0;
      for (let i = 0; i < d.length; i += 1) somme += d[i] * d[i];
      niveau = Math.max(niveau * 0.6, Math.min(1, Math.sqrt(somme / d.length) * 7));
      const pcm = versPcm16(d, taux);
      tampon.push(pcm); taille += pcm.length;
      if (taille < 1600) return;
      const paquet = new Int16Array(taille);
      let o = 0;
      for (const p of tampon) { paquet.set(p, o); o += p.length; }
      tampon = []; taille = 0;
      const oct = new Uint8Array(paquet.buffer);
      let b = "";
      for (let i = 0; i < oct.length; i += 0x8000) b += String.fromCharCode.apply(null, oct.subarray(i, i + 0x8000));
      recevoir({ quoi: "son", qui, niveau, b64: btoa(b) });
    };
    source.connect(noeud); noeud.connect(muet); muet.connect(ctx.destination);
    Object.assign(direct, { qui, flux, ctx, noeud });
    if (qui === "test") recevoir({ quoi: "test-etape", etape: "son", etat: ctx.state });
    if (qui === "salle") recevoir({ quoi: "pistes", paul: 0, client: 0, salle: 1 });
    console.info("[Klocka visio] micro pris par le panneau :", qui, ctx.state, flux.getAudioTracks().map((t) => t.label).join(", "));
  }
  /** Les ordres de son : le micro seul par le panneau ; les écouteurs (la visio elle-même) par la page. */
  const ordre = (o, plus = {}) => {
    const parLaPage = () => ordrePage(o, plus);
    const essayer = (qui, opts) => micDirect(qui, opts).catch((x) => { console.info("[Klocka visio] micro du panneau impossible, je passe par la page :", x?.message || x); parLaPage(); });
    if (o === "arreter") { arreterDirect(); parLaPage(); return; }
    if (o === "tester") { essayer("test", { brut: !!plus.brut }); return; }
    if (o === "dicter") { essayer("ressenti", {}); return; }
    if (o === "demarrer" && (plus.voix || []).length === 1 && plus.voix[0] === "salle") { essayer("salle", { brut: true }); return; }
    arreterDirect();
    parLaPage();
  };

  /** Ce qui vient du son, de la page ou du micro du panneau. */
  function recevoir(m) {
    if (m.quoi === "son") {
      niveaux[m.qui] = m.niveau || 0;
      if (m.qui === "test") test.signal = true;
      if (port && voixOuvertes.includes(String(m.qui)) && typeof m.b64 === "string") port.postMessage({ quoi: "son", qui: String(m.qui), b64: m.b64 });
    } else if (m.quoi === "pistes") {
      pistes.paul = m.paul || 0; pistes.client = m.client || 0; pistes.salle = m.salle || 0;
      suivreConnexions(m.connexions);
      majVoix();
    } else if (m.quoi === "test") { test.refuse = !m.ok; test.raison = m.raison || null; console.info("[Klocka visio] test du micro refusé :", m.raison || "?"); majTest(); }
    else if (m.quoi === "test-etape") { test.etape = m.etape; if (m.etat) test.etat = m.etat; console.info("[Klocka visio] test du micro :", m.etape, m.etat || "", m.pistes || ""); majTest(); }
    else if (m.quoi === "erreur") { erreur = m.message; dessiner(); }
  }
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.klocka !== "visio-page") return;
    // Le micro pris par le panneau fait foi : un son de la page pour la même voix ne compte pas en double.
    if (e.data.quoi === "son" && direct.qui && e.data.qui === direct.qui) return;
    recevoir(e.data);
  });

  function surFond(m) {
    if (m.quoi === "texte") {
      if (m.qui === "ressenti") { ajouterDictee(m.delta); return; }
      // Essai : la voix du client simulé, revenue par le micro, ne compte pas.
      if (ESSAI && Date.now() < muetJusqua) return;
      tampons[m.qui] = (tampons[m.qui] || "") + m.delta;
      derniers[m.qui] = Date.now();
      decouper(m.qui, false);
    } else if (m.quoi === "fin" || m.quoi === "coupure") {
      if (m.quoi === "coupure") etatVoix[m.qui] = "coupee";
      if (m.qui !== "ressenti") decouper(m.qui, true);
    } else if (m.quoi === "etat") {
      etatVoix[m.qui] = m.etat === "erreur" ? m.message || "erreur" : "prete";
      if (m.etat === "erreur") { erreur = `Transcription : ${m.message || "erreur"}`; dessiner(); } else majVoix();
    }
  }

  /** Les phrases finies d'une voix deviennent des répliques ; `tout` vide aussi le bout de phrase en cours. */
  function decouper(qui, tout) {
    const t = (tampons[qui] || "").replace(/\s+/g, " ").trimStart();
    const re = /[^.!?…]*[.!?…]+["»”)]?\s*/g;
    let x;
    let fin = 0;
    const phrases = [];
    while ((x = re.exec(t))) { if (!x[0]) break; phrases.push(x[0].trim()); fin = re.lastIndex; }
    let reste = t.slice(fin);
    if (tout && reste.trim()) { phrases.push(reste.trim()); reste = ""; }
    tampons[qui] = reste;
    for (const p of phrases.filter(Boolean)) {
      const der = aEnvoyer[aEnvoyer.length - 1];
      // Les phrases d'une même voix, à la suite, font une seule réplique.
      if (der && !der.envoi && der.qui === qui && Date.now() - der.le < 6000 && der.texte.length < 600) { der.texte += ` ${p}`; der.le = Date.now(); }
      else aEnvoyer.push({ n: nouveauN(), qui, texte: p, le: Date.now(), t: new Date().toISOString() });
      const dv = vu[vu.length - 1];
      if (dv && dv.qui === qui && Date.now() - dv.le < 6000 && dv.texte.length < 600) { dv.texte += ` ${p}`; dv.le = Date.now(); }
      else { vu.push({ qui, texte: p, le: Date.now() }); if (vu.length > 60) vu.shift(); }
      if (qui !== "client" && phase === "enregistre") aLaPage({ quoi: "replique", qui, texte: p });
    }
    if (phrases.length) setTimeout(() => envoyer(), 200);
    afficherTranscription();
  }

  /**
   * Le champ de transcription (maquette de Jules) : de hauteur fixe, sans barre, le texte à la suite ; quand il déborde,
   * il commence par « … » et finit toujours sur les derniers mots. Le bout de phrase en cours est en gris.
   */
  function afficherTranscription() {
    const boite = racine.querySelector(".transcription");
    if (!boite) return;
    // Essai : le client simulé est toujours nommé, la voix de la pièce est la tienne.
    const nom = (q) => (essaiJoue ? (q === "paul" ? "Paul : " : "Client : ") : son === "casque" ? (q === "paul" ? "Toi : " : q === "client" ? "Client : " : "") : ESSAI ? (q === "client" ? "Client : " : "Toi : ") : "");
    const morceaux = [];
    let qui = null;
    const ajouter = (q, t, classe = "") => {
      if (nom(q) && q !== qui) morceaux.push({ t: `${morceaux.length ? " " : ""}${nom(q)}`, c: "qui" });
      else if (morceaux.length) morceaux.push({ t: " ", c: "" });
      morceaux.push({ t, c: classe });
      qui = q;
    };
    for (const l of vu) ajouter(l.qui, l.texte);
    for (const q of VOIX) { const t = (tampons[q] || "").trim(); if (t) ajouter(q, t, "en-cours"); }
    if (!morceaux.length) {
      boite.replaceChildren(el("p", { classe: "vide" }, phase === "enregistre" ? "J'écoute…" : "La transcription s'affichera ici, au fil de l'appel."));
      return;
    }
    const plat = morceaux.map((m) => m.t).join("");
    const rendre = (k) => {
      const p = el("p");
      let reste = k;
      let premier = true;
      if (k > 0) p.append("… ");
      for (const m of morceaux) {
        if (reste >= m.t.length) { reste -= m.t.length; continue; }
        let t = m.t.slice(reste);
        reste = 0;
        if (premier && k > 0) t = t.trimStart();
        premier = false;
        if (t) p.append(m.c ? el("span", { classe: m.c }, t) : t);
      }
      boite.replaceChildren(p);
    };
    const tient = () => boite.scrollHeight <= boite.clientHeight + 1;
    rendre(0);
    if (tient()) return;
    let bas = 0;
    let haut = plat.length;
    while (bas < haut) { const m = (bas + haut) >> 1; rendre(m); if (tient()) haut = m; else bas = m + 1; }
    // Au début d'un mot.
    let k = bas;
    while (k < plat.length && k > 0 && !/\s/.test(plat[k - 1])) k += 1;
    rendre(k);
  }
  // Essai : une réplique du client simulé, telle qu'il l'a dite, nommée « client ».
  function repliqueDuClientSimule(t, qui = "client") {
    const texte = String(t || "").trim();
    if (!texte || !["enregistre", "pause"].includes(phase)) return;
    aEnvoyer.push({ n: nouveauN(), qui, texte, le: Date.now(), t: new Date().toISOString(), envoi: false });
    vu.push({ qui, texte, le: Date.now() }); if (vu.length > 60) vu.shift();
    afficherTranscription();
    setTimeout(() => envoyer(), 200);
  }
  window.addEventListener("message", (e) => {
    if (!ESSAI || e.source !== window || e.data?.klocka !== "visio-essai") return;
    const m = e.data;
    if (m.quoi === "appel") {
      // Un nouvel essai (ou la page rechargée) : la phase lui est redite.
      phaseDite = null;
      essaiId = m.id || null;
      if (m.type === "presentation" || m.type === "decouverte") typeVisio = m.type;
      if (m.client_nom && !clientNom) clientNom = String(m.client_nom);
      ouvrir();
    } else if (m.quoi === "parle") {
      // Sa voix sort des haut-parleurs : rien de transcrit jusqu'à la fin, plus le temps que la transcription rattrape.
      muetJusqua = Math.max(muetJusqua, Date.now() + Math.max(0, Number(m.ms) || 0) + 1500);
      for (const q of VOIX) tampons[q] = "";
    } else if (m.quoi === "client") repliqueDuClientSimule(m.texte);
  });
  // L'appel joué : le morceau suivant est demandé quand il reste peu à jouer ; chaque réplique attend le temps de la dire.
  async function chargerMorceau() {
    if (jeu.charge || jeu.fin || !essaiId) return;
    jeu.charge = true;
    try {
      const r = await appel(`/api/visio/essai/${essaiId}/dialogue`, "POST", { deja: jeu.joue.concat(jeu.file) });
      jeu.file.push(...(r.repliques || []));
      jeu.fin = !!r.fin;
    } catch (e) { erreur = `Essai : ${e.message}`; dessiner(); } finally { jeu.charge = false; }
  }
  function jouerSuite() {
    clearTimeout(jeu.minuterie);
    if (!essaiJoue || phase !== "enregistre") return;
    if (jeu.file.length < 5 && !jeu.fin) chargerMorceau();
    const r = jeu.file.shift();
    if (!r) {
      // L'appel joué est fini : une dernière relecture prend les dernières réponses tout de suite.
      if (jeu.fin && !jeu.relu) { jeu.relu = true; setTimeout(() => envoyer({ relire: true }), 400); }
      jeu.minuterie = setTimeout(jouerSuite, jeu.fin ? 4000 : 500); if (jeu.fin) dessiner(); return;
    }
    jeu.joue.push(r);
    repliqueDuClientSimule(r.texte, r.qui);
    // L'essai en trente secondes (12 déc. 2026, Jules) : le temps de lire la réplique d'un coup d'œil, pas de la dire ;
    // 0,4 s plus 25 ms par mot, 1,8 s au plus.
    const mots = r.texte.split(/\s+/).length;
    jeu.minuterie = setTimeout(jouerSuite, Math.min(1800, 400 + mots * 25));
  }
  // Un silence : la phrase en cours compte comme finie.
  setInterval(() => {
    for (const q of VOIX) if (tampons[q].trim() && Date.now() - derniers[q] > SILENCE_MS) decouper(q, true);
  }, 1000);

  async function envoyer({ relire = false } = {}) {
    if (!seance || envoiEnCours || !["enregistre", "pause"].includes(phase)) return;
    // Rien de neuf, mais Klocka n'a pas encore lu ce qui est parti : on revient voir (il lit dès que c'est le moment).
    if (!aEnvoyer.length && !relire && !aLire) return;
    envoiEnCours = true;
    // Une réplique partie ne s'allonge plus : la phrase suivante en ouvre une autre (Klocka ne reprend pas un numéro déjà reçu).
    const lot = aEnvoyer.slice(0, 200);
    for (const x of lot) x.envoi = true;
    try {
      const r = await appel(`/api/visio/seances/${seance.id}/repliques`, "POST", { repliques: lot.map(({ n, qui, texte, t }) => ({ n, qui, texte, t })), relire });
      aEnvoyer = aEnvoyer.filter((x) => !lot.includes(x));
      for (const c of r.changes || []) recents.set(c, Date.now());
      if (["enregistre", "pause"].includes(phase)) seance = r.seance;
      if (lot.length) aLire = Math.max(aLire, lot[lot.length - 1].n);
      if (aLire && (seance.lu_jusqua || 0) >= aLire) aLire = 0;
      if (erreur?.startsWith("Klocka")) erreur = null;
      if ((r.changes || []).length) { dessiner(); setTimeout(dessiner, 4200); }
    } catch (e) {
      for (const x of lot) x.envoi = false;
      erreur = `Klocka : ${e.message}`;
      dessiner();
    } finally {
      envoiEnCours = false;
    }
  }
  setInterval(() => { if (phase === "enregistre" || phase === "pause") envoyer(); }, ENVOI_MS);

  // --- Les gestes de l'appel --------------------------------------------------------------------------------------
  async function demarrer() {
    erreur = null;
    try {
      if (essaiJoue && !seance) {
        // Le personnage d'abord, puis le premier morceau de l'appel : une dizaine de secondes.
        phase = "prepare"; dessiner();
        const r = await appel("/api/visio/essai/joue", "POST", { type: typeVisio });
        essaiId = r.essai.id;
        clientNom = r.essai.nom;
        Object.assign(jeu, { file: [], joue: [], fin: false, charge: false, relu: false });
        await chargerMorceau();
        if (!jeu.file.length) throw new Error(erreur || "L'appel d'essai ne s'est pas écrit : réessaie.");
      }
      if (!seance) {
        const r = await appel("/api/visio/seances", "POST", { client_nom: clientNom || null, client_id: clientId, client_email: clientEmail, plateforme: PLATEFORME, titre: document.title, type: typeVisio, ...(ESSAI || essaiJoue ? { essai: essaiId || "essai" } : {}) });
        seance = r.seance;
      }
      if (essaiJoue) {
        // Aucun micro : l'appel se joue.
        enregistreDepuis = Date.now();
        phase = "enregistre";
        await garder();
        dessiner();
        jouerSuite();
        return;
      }
      test.actif = false; niveaux.test = 0;
      voixOuvertes = voixDuSon();
      brancherPort().postMessage({ quoi: "ouvrir", voix: voixOuvertes });
      ordre("demarrer", { voix: voixOuvertes });
      enregistreDepuis = Date.now();
      phase = "enregistre";
      // L'enregistrement simple : le panneau se range tout de suite en pastille (le point rouge et la durée).
      if (simple()) { reduit = true; connecteVu = false; }
      await garder();
    } catch (e) { erreur = e.message; if (phase === "prepare") phase = "pret"; }
    dessiner();
  }

  function couperSon() {
    clearTimeout(jeu.minuterie);
    ordre("arreter");
    if (port) port.postMessage({ quoi: "fermer", voix: voixOuvertes });
    voixOuvertes = [];
    if (enregistreDepuis) { cumulMs += Date.now() - enregistreDepuis; enregistreDepuis = null; }
    niveaux.paul = 0; niveaux.client = 0; niveaux.salle = 0;
  }

  async function pause() {
    couperSon();
    phase = "pause";
    await garder();
    dessiner();
    setTimeout(() => { toutDecouper(); envoyer(); }, 2500);
  }

  /** « Terminer et valider » : le son se coupe, le chat s'ouvre, l'assistant relit tout et prépare la suite. */
  async function terminer() {
    if (simple()) return terminerSimple();
    couperSon();
    phase = "apres";
    apres = apresVide();
    dessiner();
    // Les derniers mots reviennent encore deux à trois secondes après l'arrêt.
    await new Promise((ok) => setTimeout(ok, 2500));
    toutDecouper();
    for (let i = 0; envoiEnCours && i < 40; i += 1) await new Promise((ok) => setTimeout(ok, 250));
    await preparer();
  }

  /**
   * La fin d'un enregistrement simple : les derniers mots partent, la séance est rangée sur la fiche du client (sans IA,
   * sans validation). La transcription était déjà sur Klocka au fil de l'appel.
   */
  let enRangement = false;
  async function terminerSimple() {
    if (enRangement || !seance) return;
    enRangement = true;
    couperSon();
    phase = "range";
    dessiner();
    try {
      await new Promise((ok) => setTimeout(ok, 2500));
      toutDecouper();
      for (let i = 0; envoiEnCours && i < 40; i += 1) await new Promise((ok) => setTimeout(ok, 250));
      const r = await appel(`/api/visio/seances/${seance.id}/terminer`, "POST", { repliques: aEnvoyer.map(({ n, qui, texte, t }) => ({ n, qui, texte, t })) });
      aEnvoyer = [];
      seance = r.seance;
      phase = "recu";
      await api.storage.local.remove(CLE);
    } catch (e) {
      // Rien d'entendu : la séance est close côté Klocka ; on repart d'un écran neuf, l'erreur dite.
      if (/rien n'a été entendu/i.test(e.message)) { await api.storage.local.remove(CLE); nouvelle(); }
      else phase = "pause";
      erreur = e.message;
    } finally { enRangement = false; }
    reduit = false;
    dessiner();
  }

  // Meet quitté : les connexions de la visio se ferment ; après huit secondes sans aucune, l'enregistrement simple se range
  // seul. Une page fermée ou rechargée en plein appel range aussi (le fond de l'extension fait l'envoi).
  let connecteVu = false;
  let sansConnexionDepuis = 0;
  function suivreConnexions(n) {
    if (typeof n !== "number" || !simple() || phase !== "enregistre") return;
    if (n > 0) { connecteVu = true; sansConnexionDepuis = 0; return; }
    if (!connecteVu) return;
    if (!sansConnexionDepuis) sansConnexionDepuis = Date.now();
    else if (Date.now() - sansConnexionDepuis > 8000) { sansConnexionDepuis = 0; terminerSimple(); }
  }
  window.addEventListener("pagehide", () => {
    if (!simple() || !seance || (phase !== "enregistre" && phase !== "pause")) return;
    toutDecouper();
    const repliques = aEnvoyer.map(({ n, qui, texte, t }) => ({ n, qui, texte, t }));
    try { api.runtime.sendMessage({ quoi: "visio:api", chemin: `/api/visio/seances/${seance.id}/terminer`, methode: "POST", corps: { repliques } }); } catch { /* la page s'en va */ }
  });

  async function preparer() {
    apres.echec = null;
    apres.debut = Date.now();
    dessiner();
    try {
      const r = await appel(`/api/visio/seances/${seance.id}/terminer`, "POST", { repliques: aEnvoyer.map(({ n, qui, texte, t }) => ({ n, qui, texte, t })) });
      aEnvoyer = [];
      seance = r.seance;
      await garder();
      await attendreFiche();
    } catch (e) { apres.echec = e.message; dessiner(); }
  }

  // Klocka prépare la fiche en arrière-plan (une demi-minute) : le panneau revient voir toutes les deux secondes, par
  // des messages courts, au lieu d'attendre la réponse dans un seul (le fond de l'extension s'endormait avant).
  async function attendreFiche() {
    const debut = Date.now();
    while (phase === "apres" && seance?.etat === "preparation" && Date.now() - debut < 4 * 60 * 1000) {
      await new Promise((ok) => setTimeout(ok, 2000));
      try { seance = (await appel(`/api/visio/seances/${seance.id}`)).seance; } catch { continue; }
    }
    if (phase !== "apres") return;
    if (seance?.etat === "a_valider") { preparerActions(); apres.enHaut = true; }
    else if (seance?.etat === "preparation") apres.echec = "La fiche tarde trop. Réessaie dans un instant.";
    else apres.echec = seance?.preparation_erreur || "La fiche n'a pas pu être préparée.";
    dessiner();
  }

  /** Les actions proposées, cochées comme le mode appel : Twenty toujours, le mail s'il a une adresse, la relance. */
  function preparerActions() {
    clientNom = seance.client_nom || clientNom;
    clientId = seance.client_id || clientId;
    const p = seance.propositions || {};
    apres.mail = p.mail ? { a: seance.contact?.email || "", objet: p.mail.objet, corps: p.mail.corps } : null;
    apres.relance = p.relance ? { titre: p.relance.titre, echeance: p.relance.echeance, contexte: p.relance.contexte || [] } : null;
    apres.coches = new Set(["twenty", ...(apres.mail?.a ? ["mail"] : []), ...(apres.relance ? ["relance"] : [])]);
    apres.projets = (seance.projets || []).map((x) => ({ ...x }));
  }

  function basculerDictee() {
    if (dicte) {
      ordre("arreter");
      if (port) port.postMessage({ quoi: "fermer", voix: ["ressenti"] });
      voixOuvertes = [];
      dicte = false;
    } else {
      voixOuvertes = ["ressenti"];
      brancherPort().postMessage({ quoi: "ouvrir", voix: ["ressenti"] });
      ordre("dicter");
      dicte = true;
    }
    dessiner();
  }
  function ajouterDictee(delta) {
    apres.brouillon += delta;
    const z = racine.querySelector("textarea.zone-chat");
    if (z) { z.value = apres.brouillon; grandir(z); }
    majEnvoi();
  }

  // --- Le chat d'après l'appel ------------------------------------------------------------------------------------
  async function envoyerChat() {
    const t = apres.brouillon.trim();
    if (!t || apres.occupe || seance?.etat !== "a_valider") return;
    if (dicte) basculerDictee();
    const historique = apres.fil.filter((x) => !x.erreur).map((x) => ({ qui: x.qui, texte: x.texte }));
    apres.fil.push({ qui: "moi", texte: t });
    apres.brouillon = "";
    apres.occupe = true;
    apres.defiler = true;
    dessiner();
    try {
      const r = await appel(`/api/visio/seances/${seance.id}/assistant`, "POST", { message: t, historique, etat: etatActions() });
      seance = { ...seance, ...r.seance };
      appliquer(r.decision || {});
      apres.fil.push({ qui: "assistant", texte: r.decision?.reponse || "C'est noté." });
      apres.aEcrit = true;
      if (r.decision?.valider) setTimeout(valider, 300);
    } catch (e) { apres.fil.push({ qui: "assistant", texte: e.message, erreur: true }); }
    apres.occupe = false;
    apres.defiler = true;
    dessiner();
  }
  const etatActions = () => ({ coches: [...apres.coches], mail: apres.mail, relance: apres.relance, corrections: saisies, projets: apres.projets });
  function appliquer(d) {
    for (const k of d.cocher || []) apres.coches.add(k);
    for (const k of d.decocher || []) apres.coches.delete(k);
    for (const [k, v] of Object.entries(d.fiche || {})) saisies[k] = v;
    if (d.mail) {
      apres.mail = { ...(apres.mail || { a: seance.contact?.email || "", objet: "", corps: "" }), ...d.mail };
    }
    if (d.relance) apres.relance = { ...(apres.relance || { titre: "", echeance: null, contexte: [] }), ...d.relance };
    if (d.client_nom) clientNom = d.client_nom;
    const norme = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    for (const c of d.projets || []) {
      const p = apres.projets.find((x) => norme(x.nom) === norme(c.nom)) || apres.projets.find((x) => norme(x.nom).includes(norme(c.nom)) || norme(c.nom).includes(norme(x.nom)));
      if (p) Object.assign(p, c.avis ? { avis: c.avis } : {}, c.ressenti ? { ressenti: c.ressenti } : {});
    }
  }

  /** Valider : la fiche, Twenty, le mail et la relance cochés partent ; « Tout est complété » dit ce qui a été fait. */
  async function valider() {
    if (apres.envoi || seance?.etat !== "a_valider") return;
    const nom = (clientNom || seance.client_nom || "").trim();
    if (!nom && !clientId) { apres.ouverte = "fiche"; apres.erreurDetail = "Donne le nom du client : la fiche se crée à ce nom."; dessiner(); return; }
    if (apres.coches.has("mail") && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(apres.mail?.a || "")) { apres.ouverte = "mail"; apres.erreurDetail = "L'adresse du client manque, ou décoche l'email."; dessiner(); return; }
    if (dicte) basculerDictee();
    apres.envoi = true;
    apres.erreurDetail = null;
    dessiner();
    try {
      const r = await appel(`/api/visio/seances/${seance.id}/valider`, "POST", {
        corrections: { ...saisies, ...(presentation() ? { projets: apres.projets } : {}) }, client_nom: nom, client_id: clientId,
        actions: {
          twenty: apres.coches.has("twenty"),
          mail: apres.mail ? { on: apres.coches.has("mail"), ...apres.mail } : null,
          relance: apres.relance ? { on: apres.coches.has("relance"), ...apres.relance } : null,
        },
      });
      seance = r.seance;
      apres.recu = r.recu || seance.recu || [];
      apres.ouverte = null;
      phase = "recu";
      await garder();
    } catch (e) {
      apres.ouverte = null;
      apres.fil.push({ qui: "assistant", texte: e.message, erreur: true });
      apres.defiler = true;
    }
    apres.envoi = false;
    dessiner();
  }

  // Recommencer (28 nov. 2026, Jules : « pouvoir terminer un appel sans l'envoyer, pour retester ») : à toute étape, la
  // visio se clôt sans rien envoyer, et le panneau revient au départ.
  const recommencer = () => abandonner("Recommencer ? Cette visio se clôt sans rien envoyer à la fiche du client ni à Twenty.");

  // La confirmation se fait dans le panneau (une boîte du navigateur, depuis une extension, est peu sûre dans Firefox).
  let aConfirmer = null; // { question, oui }
  function abandonner(question = "Abandonner cette visio ? Rien ne part sur la fiche du client ni dans Twenty.") {
    aConfirmer = { question, oui: question.startsWith("Recommencer") ? "Oui, recommencer" : "Oui, abandonner" };
    dessiner();
  }
  async function abandonnerVraiment() {
    aConfirmer = null;
    if (dicte) basculerDictee();
    couperSon();
    try { if (seance) await appel(`/api/visio/seances/${seance.id}/abandonner`, "POST", {}); } catch { /* déjà rangée ou partie */ }
    nouvelle();
  }

  function nouvelle() {
    seance = null; phase = "pret"; erreur = null; cumulMs = 0; enregistreDepuis = null; saisies = {};
    clientNom = ""; clientId = null; clientEmail = null; agenda = null; aEnvoyer = []; typeVisio = typeDefaut; menuType = false; deplies.clear(); recents.clear(); toutVoir = false;
    vu.length = 0; aLire = 0; apres = apresVide(); texteEntier = null;
    clearTimeout(jeu.minuterie); Object.assign(jeu, { file: [], joue: [], fin: false, charge: false }); essaiJoue = false; essaiId = null;
    for (const q of VOIX) { tampons[q] = ""; etatVoix[q] = null; }
    api.storage.local.remove(CLE);
    dessiner();
    if (visible) lireAgenda();
  }

  // --- Le dessin -----------------------------------------------------------------------------------------------
  const hote = document.createElement("div");
  hote.id = "klocka-visio";
  hote.style.cssText = "all: initial; position: fixed; z-index: 2147483646; top: 0; left: 0; width: 0; height: 0;";
  const racine = hote.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  racine.append(style);
  const panneau = document.createElement("section");
  panneau.className = "panneau";
  panneau.setAttribute("role", "complementary");
  panneau.setAttribute("aria-label", "Questionnaire de l'appel de stratégie");
  const pastille = document.createElement("button");
  pastille.className = "pastille";
  pastille.type = "button";
  panneau.hidden = true;
  pastille.hidden = true;
  racine.append(panneau, pastille);
  // Sombre ou clair, et l'accent choisi dans les réglages de l'extension (apparence.js, posé avant ce script).
  const poserApparence = (a) => { for (const n of [panneau, pastille]) globalThis.klockaApparence?.poser(n, a); };
  api.storage.local.get("apparence").then((x) => poserApparence(x.apparence)).catch(() => {});
  api.storage.onChanged.addListener((c) => {
    if (c.apparence) poserApparence(c.apparence.newValue);
    if (c.visio_type_defaut) { typeDefaut = TYPES_VISIO.includes(c.visio_type_defaut.newValue) ? c.visio_type_defaut.newValue : "enregistrement"; if (phase === "pret" && !seance) { typeVisio = typeDefaut; dessiner(); } }
  });

  function el(tag, attrs = {}, ...enfants) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "classe") n.className = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (v === true) n.setAttribute(k, "");
      else if (v !== false && v != null) n.setAttribute(k, v);
    }
    for (const e of enfants.flat()) if (e != null && e !== false) n.append(e instanceof Node ? e : document.createTextNode(String(e)));
    return n;
  }
  function icone(chemins, taille = 14, epaisseur = 2) {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: taille, height: taille, fill: "none", stroke: "currentColor", "stroke-width": epaisseur, "stroke-linecap": "round", "stroke-linejoin": "round" })) s.setAttribute(k, v);
    for (const d of [].concat(chemins)) { const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); s.append(p); }
    return s;
  }
  const CHEVRON = "m9 18 6-6-6-6";
  const CHEVRON_BAS = "m6 9 6 6 6-6";
  const COCHE = "M20 6 9 17l-5-5";
  const MOINS = "M5 12h14";
  const RECOMMENCER = ["M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", "M3 3v5h5"];
  const CROIX = ["M18 6 6 18", "m6 6 12 12"];
  const MICRO = ["M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z", "M19 10v2a7 7 0 0 1-14 0v-2", "M12 19v3"];
  const PERSONNE = ["M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2", "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0z"];
  const OEIL = ["M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0", "M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"];
  const FLECHE_HAUT = ["M12 19V5", "m5 12 7-7 7 7"];
  const RETOUR = "m15 18-6-6 6-6";
  const MENU = ["M4 6h16", "M4 12h16", "M4 18h16"];
  // Lucide « flask-conical » : l'essai.
  const ESSAI_ICONE = ["M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2", "M6.453 15h11.094", "M8.5 2h7"];
  const QUESTIONNAIRE = ["M9 2h6a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z", "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2", "M12 11h4", "M12 16h4", "M8 11h.01", "M8 16h.01"];
  const PRESENTATION = ["M2 3h20", "M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3", "m7 21 5-5 5 5"];
  const CALENDRIER = ["M8 2v4", "M16 2v4", "M3 10h18", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z"];
  /** Avant l'appel : la visio de l'heure dans l'agenda, et son client. Rien si l'agenda n'est pas connecté. */
  async function lireAgenda() {
    if (phase !== "pret" || seance) return;
    try {
      const r = await appel(`/api/visio/agenda?url=${encodeURIComponent(location.href)}`);
      if (!r.evenement || phase !== "pret" || seance) return;
      agenda = { titre: r.evenement.titre, heure: r.evenement.debut ? new Date(r.evenement.debut).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : null };
      if (r.client?.nom && !clientNom.trim()) { clientNom = r.client.nom; clientId = r.client.id || null; clientEmail = r.client.email || null; }
      dessiner();
    } catch { /* sans agenda, on nomme le client à la main */ }
  }
  // L'accueil de l'extension, posé à la place du panneau dans la page (une page de l'extension dans un cadre) : on y
  // choisit un mode ; « Visio » ramène le panneau, la croix ferme tout. L'enregistrement continue pendant ce temps.
  let accueilPage = null;
  async function revenirAuxModes() {
    let r = null;
    try { r = await auFond({ quoi: "accueil" }); } catch { /* le fond ne répond pas */ }
    if (!r?.tabId) { erreur = "L'extension ne répond pas : clique sur son icône, en haut à droite."; dessiner(); return; }
    const f = document.createElement("iframe");
    f.className = "accueil-extension";
    f.title = "Klocka";
    f.allow = "clipboard-write";
    f.src = api.runtime.getURL(`fenetre.html?onglet=${r.tabId}&dansPage=1`);
    accueilPage = f;
    reduit = false;
    dessiner();
  }
  const ORIGINE_EXTENSION = new URL(api.runtime.getURL("")).origin;
  window.addEventListener("message", (e) => {
    if (e.origin !== ORIGINE_EXTENSION || e.data?.klocka !== "fenetre") return;
    if (e.data.quoi === "fermer") { accueilPage = null; visible = false; dessiner(); }
  });

  const duree = () => cumulMs + (enregistreDepuis ? Date.now() - enregistreDepuis : 0);
  const mm = (ms) => { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  const reponses = () => seance?.reponses || {};
  const indispensables = () => Q?.indispensables || [];
  const nets = () => indispensables().filter((c) => reponses()[c]?.etat === "repondu").length;
  const toutesQuestions = () => (Q?.sections || []).filter((s) => !s.apres).flatMap((s) => s.questions.map((q) => ({ ...q, partie: s.titre })));
  const prenomClient = () => (clientNom || seance?.client_nom || "").trim().split(/\s+/)[0] || "ce client";
  const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const jourLong = (j) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(j || ""))) return "Ensuite"; const d = new Date(`${j}T12:00:00Z`); return `${JOURS[d.getUTCDay()]} ${d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`.replace(/^./, (c) => c.toUpperCase()); };
  // Les montants : en k€ sous le million, en M€ au-delà (la règle de Klocka, server/montants.js).
  const montant = (n) => (n >= 1e6 ? `${String(Math.round(n / 1e5) / 10).replace(".", ",")} M€` : n >= 1000 ? `${Math.round(n / 1000).toLocaleString("fr-FR")} k€` : `${n} €`);

  /** Ce que l'étiquette du champ de transcription dit : rien quand tout va bien. */
  function etatTranscription() {
    if (essaiJoue) return phase !== "enregistre" ? "" : jeu.fin && !jeu.file.length ? "L'appel d'essai est fini : termine et valide pour voir la suite. Rien ne part." : "Essai : l'appel se joue tout seul, sans micro.";
    if (phase !== "enregistre") return "";
    const etats = voixOuvertes.map((q) => etatVoix[q]);
    const err = etats.find((x) => x && !["prete", "coupee"].includes(x));
    if (err) return "Transcription en erreur";
    if (etats.includes("coupee")) return "Reconnexion…";
    if (!etats.length || !etats.every((x) => x === "prete")) return "Connexion…";
    if (son === "casque" && !pistes.client) return "Aucun son du client";
    return "";
  }

  function majVoix() {
    const e = racine.querySelector(".etat-son");
    if (e) e.textContent = etatTranscription();
    const t = racine.querySelector(".temps");
    if (t && (phase === "enregistre" || phase === "pause")) t.textContent = phase === "pause" ? `En pause · ${mm(duree())}` : mm(duree());
    const point = racine.querySelector(".point-rec");
    if (point && phase === "enregistre") {
      const v = Math.max(...voixOuvertes.map((q) => niveaux[q] || 0), 0);
      point.style.boxShadow = `0 0 0 ${Math.round(Math.min(1, v) * 5)}px rgb(232 116 106 / .25)`;
    }
    majPastille();
  }
  setInterval(() => { if (visible && phase === "enregistre") { majVoix(); niveaux.paul *= 0.7; niveaux.client *= 0.7; niveaux.salle *= 0.7; } }, 250);

  // --- Les questions -------------------------------------------------------------------------------------------
  function statut(q) {
    const r = reponses()[q.code];
    // Un rond vide qui se coche au fil de l'appel, à la couleur d'accent (30 nov. 2026, Jules : « à la place de En
    // attente, des petits ronds sans fond, et ça va se cocher au fur et à mesure »).
    if (r?.etat === "repondu") return el("span", { classe: "statut rond coche", role: "img", "aria-label": "Répondu" }, icone(COCHE, 12, 2.6));
    if (r?.etat === "a_creuser") return el("span", { classe: "statut flou" }, "À creuser");
    if (q.indispensable && phase === "enregistre" && duree() > FIN_PROCHE_MS) return el("span", { classe: "statut manque" }, "Manque");
    return el("span", { classe: "statut rond", role: "img", "aria-label": "En attente" });
  }

  function ligneQuestion(q) {
    const r = reponses()[q.code];
    const ouvert = deplies.has(q.code);
    const recent = recents.has(q.code) && Date.now() - recents.get(q.code) < 4000;
    const detail = ouvert ? el("div", { classe: "detail" },
      el("p", { classe: "question" }, q.question),
      q.relance ? el("p", { classe: "relance" }, `Relance : ${q.relance}`) : null,
      r?.citation ? el("p", { classe: "citation" }, `« ${r.citation} »`) : null,
      (r?.avant || []).length ? el("p", { classe: "valeur-avant" }, `Avant : ${r.avant.map((a) => a.valeur).join(" ; ")}`) : null,
    ) : null;
    return el("div", { classe: `ligne${recent ? " recente" : ""}${ouvert ? " ouverte" : ""}` },
      el("button", { classe: "tete-ligne", type: "button", "aria-expanded": String(ouvert), onclick: () => { if (ouvert) deplies.delete(q.code); else deplies.add(q.code); dessiner(); } },
        el("span", { classe: "textes-ligne" },
          el("span", { classe: "titre-ligne" }, q.titre),
          el("span", { classe: `sous-ligne${r ? " reponse" : ""}` }, r?.valeur || q.partie)),
        statut(q)),
      detail);
  }

  /** Avant l'appel : trois questions, « Tout voir » ouvre tout le questionnaire. */
  function questionsAvant() {
    const toutes = toutesQuestions();
    const montrees = toutVoir ? toutes : toutes.filter((q) => q.indispensable).slice(0, 3);
    return [
      el("div", { classe: "tete-questions" }, el("h2", {}, "Votre trame"),
        el("button", { type: "button", classe: "lien", onclick: () => { toutVoir = !toutVoir; dessiner(); } }, toutVoir ? "Réduire" : "Tout voir")),
      el("div", { classe: "carte-questions" }, Q ? montrees.map(ligneQuestion) : el("p", { classe: "aide" }, "Je charge le questionnaire…")),
    ];
  }

  /** Pendant l'appel : les indispensables, puis les autres questions qui ont eu une réponse ; « Toutes » ouvre le reste. */
  function questionsPendant() {
    const toutes = toutesQuestions();
    const montrees = toutVoir ? toutes : toutes.filter((q) => q.indispensable || reponses()[q.code]);
    return [
      el("div", { classe: "carte-questions" }, Q ? montrees.map(ligneQuestion) : el("p", { classe: "aide" }, "Je charge le questionnaire…")),
      Q ? el("button", { type: "button", classe: "lien autres", onclick: () => { toutVoir = !toutVoir; dessiner(); } }, toutVoir ? "Seulement les indispensables" : `Toutes les questions (${toutes.length})`) : null,
    ];
  }

  function champClient({ dansFiche = false } = {}) {
    const champ = el("input", { classe: "saisie-client", type: "text", placeholder: "Nom du client", value: clientNom, "aria-label": "Nom du client" });
    champ.addEventListener("input", async (e) => {
      clientNom = e.target.value;
      clientId = null;
      clientEmail = null;
      if (seance && !dansFiche) appel(`/api/visio/seances/${seance.id}/client`, "POST", { client_nom: clientNom, client_id: null }).catch(() => {});
      const q = clientNom.trim();
      suggestions = q.length >= 2 ? (await appel(`/api/visio/clients?q=${encodeURIComponent(q)}`).catch(() => ({ clients: [] }))).clients || [] : [];
      const boite = racine.querySelector(".suggestions");
      if (boite) boite.replaceChildren(...vueSuggestions(dansFiche));
    });
    return el("div", { classe: "client" },
      el("label", { classe: "champ-client" }, icone(PERSONNE, 18, 1.6), champ),
      el("div", { classe: "suggestions" }, vueSuggestions(dansFiche)),
      agenda && !dansFiche && phase === "pret" ? el("p", { classe: "aide agenda" }, icone(CALENDRIER, 14, 1.8), `D'après ton agenda : ${agenda.titre || "la visio"}${agenda.heure ? `, ${agenda.heure}` : ""}`) : null,
      clientId && !agenda ? el("p", { classe: "aide" }, "Rattaché à sa fiche dans Klocka.") : null);
  }
  function vueSuggestions(dansFiche) {
    return suggestions.filter((c) => c.id !== clientId).map((c) => el("button", { type: "button", classe: "suggestion", onclick: () => {
      clientNom = c.nom; clientId = c.id; suggestions = [];
      if (seance && !dansFiche) appel(`/api/visio/seances/${seance.id}/client`, "POST", { client_nom: c.nom, client_id: c.id }).catch(() => {});
      dessiner();
    } }, el("span", {}, `${c.nom}${c.email ? ` · ${c.email}` : ""}`), el("span", { classe: "deja" }, "déjà dans Klocka")));
  }

  // --- Après l'appel : le chat, les actions, la fiche -------------------------------------------------------------
  // L'assistant a la tête de Klock (21 déc. 2026, demande de Nora, oui de Jules), à la place de l'étoile : le dessin de
  // src/components/klock/Klock.tsx (action « pret »), immobile, aux couleurs du thème.
  function klock() {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [k, v] of Object.entries({ viewBox: "45 48 310 310", class: "rond klock", role: "img", "aria-label": "Klock" })) s.setAttribute(k, v);
    const pose = (t, a) => { const n = document.createElementNS("http://www.w3.org/2000/svg", t); for (const [k, v] of Object.entries(a)) n.setAttribute(k, v); s.append(n); };
    const encre = "currentColor", cadran = "var(--barre-relief)";
    for (const x of [146, 220]) pose("rect", { x, y: 316, width: 34, height: 32, rx: 13, fill: encre });
    pose("circle", { cx: 200, cy: 238, r: 98, fill: "#a6abf2" });
    pose("circle", { cx: 200, cy: 238, r: 80, fill: cadran });
    for (let i = 0; i < 12; i++) {
      const long = i % 3 === 0;
      pose("line", { x1: 200, x2: 200, y1: 168, y2: long ? 180 : 175, transform: `rotate(${i * 30} 200 238)`, stroke: long ? encre : "#8c91c9", "stroke-width": long ? 5 : 3.5, "stroke-linecap": "round" });
    }
    for (const cx of [176, 224]) { pose("circle", { cx, cy: 230, r: 19.5, fill: encre }); pose("circle", { cx: cx + 5, cy: 224.5, r: 9, fill: cadran }); }
    pose("path", { d: "M187 259 Q200 270 213 259", fill: "none", stroke: encre, "stroke-width": 6, "stroke-linecap": "round" });
    pose("rect", { x: 194, y: 54, width: 12, height: 94, rx: 6, fill: encre, transform: "rotate(30 200 142)" });
    pose("rect", { x: 191, y: 78, width: 18, height: 70, rx: 9, fill: encre, transform: "rotate(-34 200 142)" });
    pose("circle", { cx: 200, cy: 142, r: 12, fill: encre });
    return s;
  }
  const ligneAssistant = (...corps) => el("div", { classe: "msg" }, klock(), el("div", { classe: "msg-corps" }, ...corps));
  const dit = (texte, classe = "") => el("p", { classe: `dit ${classe}` }, texte);

  /** La frise de raisonnement : faite (coches blanches), en cours (balayée d'un reflet). */
  function frise(libelles, enCours) {
    return el("div", { classe: "frise" }, libelles.map((l, i) => {
      const ici = enCours && i === libelles.length - 1;
      return el("div", { classe: `etape${ici ? " ici" : ""}` },
        el("span", { classe: "rail" }, ici ? el("span", { classe: "point-ici" }) : el("span", { classe: "coche" }, icone(COCHE, 10, 3)), i < libelles.length - 1 ? el("span", { classe: "lien-rail" }) : null),
        el("span", { classe: "libelle" }, l));
    }));
  }
  const etapesFaites = () => { const e = presentation() ? ETAPES_PRESENTATION : ETAPES_LECTURE; return e.slice(0, Math.min(e.length, 1 + Math.floor((Date.now() - apres.debut) / 6000))); };

  /** Un trait vertical entre deux cartes, avec le moment de la carte qui suit (« Maintenant », une date). */
  const trait = (moment) => el("div", { classe: "trait" }, el("span", { classe: "barre-trait" }), moment ? el("span", { classe: "moment" }, moment) : null);

  function interrupteur(on, faire, libelle) {
    return el("button", { type: "button", classe: `interrupteur${on ? " on" : ""}`, "aria-pressed": String(on), "aria-label": `${on ? "Retirer" : "Remettre"} : ${libelle}`, onclick: faire }, el("span"));
  }

  function etapeAction(k, libelle, { basculable = true, detail = null } = {}) {
    const on = k === "fiche" || apres.coches.has(k);
    return el("div", { classe: `etape-action${on ? "" : " off"}` },
      el("span", { classe: "libelle-action" }, el("span", { classe: "nom-action" }, libelle), detail ? el("span", { classe: "detail-action" }, detail) : null),
      el("button", { type: "button", classe: "oeil", "aria-label": `Voir : ${libelle}`, title: "Voir le détail", onclick: () => { apres.ouverte = k; apres.erreurDetail = null; dessiner(); } }, icone(OEIL, 18, 1.6)),
      basculable ? interrupteur(on, () => { if (apres.coches.has(k)) apres.coches.delete(k); else apres.coches.add(k); dessiner(); }, libelle) : el("span", { classe: "place-interrupteur", "aria-hidden": "true" }));
  }

  const nbEtapes = () => 1 + ["twenty", "mail", "relance"].filter((k) => apres.coches.has(k) && (k !== "mail" || apres.mail) && (k !== "relance" || apres.relance)).length;
  const nomsEtapes = () => ["Fiche", apres.coches.has("twenty") && "Twenty", apres.coches.has("mail") && apres.mail && "Email", apres.coches.has("relance") && apres.relance && "Relance"].filter(Boolean);
  const boutonValider = (classe = "") => el("button", { type: "button", classe: `valider ${classe}`, disabled: apres.envoi, onclick: valider }, apres.envoi ? "Validation…" : `Valider · ${nbEtapes()} étape${nbEtapes() > 1 ? "s" : ""}`);

  function sequence() {
    const fiche = etapeAction("fiche", clientId || seance?.client_id ? "Compléter la fiche client" : "Créer la fiche client", { basculable: false });
    const maintenant = [fiche, etapeAction("twenty", "Contact Twenty CRM")];
    if (apres.mail) maintenant.push(etapeAction("mail", `Email à ${prenomClient()}`, { detail: apres.mail.a ? null : "Adresse à donner" }));
    const out = [trait("Maintenant"), el("div", { classe: "carte-etapes" }, maintenant)];
    if (apres.relance) out.push(trait(jourLong(apres.relance.echeance)), el("div", { classe: "carte-etapes" }, etapeAction("relance", apres.relance.titre || "Relance")));
    return out;
  }

  /** La fiche telle qu'elle partira : celle de Klocka, avec les corrections de Paul. */
  function ficheCourante() {
    const f = {};
    for (const c of Q?.fiche || []) {
      const v = seance?.fiche?.[c.cle];
      const brut = c.cle in saisies ? saisies[c.cle] : v ? v.valeur : null;
      if (brut == null || brut === "" || (Array.isArray(brut) && !brut.length)) continue;
      f[c.cle] = { ...c, valeur: brut, citation: v?.citation || null, corrige: c.cle in saisies };
    }
    return f;
  }
  function valeurLisible(c) {
    const v = c.valeur;
    if (Array.isArray(v)) return v.join(", ");
    const n = Number(String(v).replace(/\s/g, "").replace(",", "."));
    if (["budget_max", "apport"].includes(c.cle) && Number.isFinite(n) && n > 0) return montant(n);
    if (c.cle === "rendement_min" && Number.isFinite(n)) return `${String(n).replace(".", ",")} %`;
    if (c.cle === "confiance" && Number.isFinite(n)) return `${n} sur 5`;
    if (c.cle === "bail_min" && Number.isFinite(n)) return `${n} ans`;
    return String(v);
  }

  /** La fiche du client sous les actions (comme les fiches sous les actions du mode appel) ; un clic l'ouvre. */
  function carteFiche() {
    const f = ficheCourante();
    const cles = ["budget_max", "apport", "structure", "financement", "zones", "rendement_min", "activites", "maturite"];
    const lignes = cles.filter((k) => f[k]).map((k) => el("div", { classe: "ligne-fiche" }, el("span", { classe: "cle-fiche" }, f[k].libelle.replace(/ \((€|%|années|sur 5)\)$/, "").replace(" frais compris", "")), el("span", { classe: "val-fiche" }, valeurLisible(f[k]))));
    const manquent = (seance?.a_completer || []).map((c) => toutesQuestions().find((q) => q.code === c)?.titre).filter(Boolean);
    return el("button", { type: "button", classe: "carte-fiche", onclick: () => { apres.ouverte = "fiche"; dessiner(); } },
      el("span", { classe: "tete-fiche" }, el("span", { classe: "nom-fiche" }, clientNom || seance?.client_nom || "Client à nommer"), el("span", { classe: "genre-fiche" }, "Fiche client")),
      seance?.resume ? el("span", { classe: "resume-fiche" }, seance.resume) : null,
      lignes.length ? el("span", { classe: "grille-fiche" }, lignes) : null,
      manquent.length ? el("span", { classe: "manque-fiche" }, `À compléter : ${manquent.join(", ")}`) : null,
      seance?.repliques ? el("span", { classe: "pied-fiche" }, `Transcription complète dans la fiche · ${seance.repliques} répliques`) : null);
  }

  // La présentation : les projets montrés et l'avis du client (29 nov. 2026, Jules).
  const AVIS = ["intéressé", "à creuser", "pas intéressé"];
  const classeAvis = (a) => (a === "intéressé" ? "avis bon" : a === "à creuser" ? "avis flou" : "avis non");
  function carteProjets() {
    const nom = clientNom || seance?.client_nom || "Client à nommer";
    return el("button", { type: "button", classe: "carte-fiche", onclick: () => { apres.ouverte = "fiche"; dessiner(); } },
      el("span", { classe: "tete-fiche" }, el("span", { classe: "nom-fiche" }, nom), el("span", { classe: "genre-fiche" }, "Présentation")),
      seance?.resume ? el("span", { classe: "resume-fiche" }, seance.resume) : null,
      apres.projets.length ? el("span", { classe: "grille-fiche" }, apres.projets.map((p) => el("span", { classe: "ligne-projet" },
        el("span", { classe: "ligne-fiche" }, el("span", { classe: "val-projet" }, p.nom), el("span", { classe: classeAvis(p.avis) }, p.avis)),
        p.ressenti ? el("span", { classe: "ressenti-projet" }, p.ressenti) : null)))
        : el("span", { classe: "manque-fiche" }, "Aucun projet repéré dans la transcription : dis-moi lesquels ont été présentés."));
  }
  function detailProjets() {
    return [
      el("div", { classe: "bloc-champ" }, el("span", { classe: "etiquette" }, "Client"), champClient({ dansFiche: true })),
      seance?.resume ? el("div", { classe: "bloc-champ" }, el("span", { classe: "etiquette" }, "Résumé"), el("p", { classe: "resume" }, seance.resume)) : null,
      ...apres.projets.map((p) => {
        const choix = el("select", { classe: "champ", "aria-label": `Avis sur ${p.nom}`, onchange: (e) => { p.avis = e.target.value; } }, AVIS.map((a) => el("option", { value: a }, a)));
        choix.value = p.avis;
        return el("div", { classe: "bloc-champ projet" }, el("span", { classe: "etiquette" }, p.nom), choix,
          zone(p.ressenti, (x) => { p.ressenti = x; }, { "aria-label": `Ressenti sur ${p.nom}` }),
          p.citation ? el("p", { classe: "citation" }, `« ${p.citation} »`) : null);
      }),
      blocTranscription(),
      el("p", { classe: "aide" }, "Sur la fiche du client : chaque projet avec son avis, la transcription avec l'appel."),
    ];
  }
  // La note de la réponse (1er déc. 2026, Jules : cinq étoiles, demies comprises, à la place des pouces ; etoiles.js) ;
  // cliquer sur la note posée la retire.
  function pouces(cle, demande, reponse) {
    return globalThis.klockaEtoiles(apres.avis[cle] ?? null, (note) => {
      apres.avis[cle] = note;
      appel("/api/visio/avis", "POST", { message_id: `visio:${seance?.id}:${cle}`, note, demande, reponse }).catch(() => {});
    });
  }

  function vueApres() {
    const pret = seance?.etat === "a_valider";
    const premier = [];
    if (apres.echec) {
      premier.push(dit("Je n'ai pas pu préparer la fiche."), el("p", { classe: "erreur" }, apres.echec),
        el("div", { classe: "pilules" }, el("button", { type: "button", classe: "pilule", onclick: () => preparer() }, "Réessayer"), el("button", { type: "button", classe: "pilule", onclick: recommencer }, "Recommencer")));
    } else if (!pret) {
      premier.push(dit("Je relis la visio."), frise(etapesFaites(), true));
    } else {
      const raisons = seance.raisonnement?.length ? seance.raisonnement : presentation() ? ETAPES_PRESENTATION : ETAPES_LECTURE;
      premier.push(
        el("button", { type: "button", classe: "replie", "aria-expanded": String(apres.raisonnement), onclick: () => { apres.raisonnement = !apres.raisonnement; dessiner(); } },
          `Raisonnement · ${raisons.length} étape${raisons.length > 1 ? "s" : ""}`, icone(CHEVRON_BAS, 12, 2)),
        apres.raisonnement ? frise(raisons, false) : null,
        dit("Voici ce que je propose."),
        ...sequence(),
        presentation() ? carteProjets() : carteFiche(),
        el("div", { classe: "ligne-valider" }, boutonValider()),
        pouces("propositions", "La proposition d'après la visio", seance.resume || ""),
        dit(`Une précision ? Ton ressenti sur ${prenomClient()} complète la fiche.`, "ouverture"));
    }
    const fil = [ligneAssistant(...premier)];
    apres.fil.forEach((x, i) => {
      const demande = apres.fil[i - 1]?.qui === "moi" ? apres.fil[i - 1].texte : null;
      fil.push(x.qui === "moi" ? el("div", { classe: "envoye" }, el("div", { classe: "bulle" }, x.texte))
        : ligneAssistant(dit(x.texte, x.erreur ? "erreur" : ""), x.erreur ? null : pouces(`r${i}`, demande, x.texte)));
    });
    if (apres.occupe) fil.push(ligneAssistant(el("p", { classe: "dit pense" }, "Je regarde…")));
    return el("div", { classe: "fil" }, fil);
  }

  async function chargerTexte() {
    if (!seance?.id || texteEntier?.id === seance.id) return;
    texteEntier = { id: seance.id, repliques: null };
    try { texteEntier.repliques = (await appel(`/api/visio/seances/${seance.id}/transcription`)).repliques || []; } catch { texteEntier = null; return; }
    dessiner();
  }
  /** Toutes les répliques de l'appel, lues chez Klocka ; en attendant, ce que le panneau a gardé. */
  function lignesTranscription() {
    if (!["apres", "recu"].includes(phase)) return vu;
    chargerTexte();
    return texteEntier?.repliques || vu;
  }
  function vueTranscriptionEntiere() {
    const nom = (q) => (q === "paul" ? "Toi" : q === "client" ? clientNom || "Client" : "");
    const lignes = lignesTranscription();
    return el("div", { classe: "transcription-entiere" }, lignes.length
      ? lignes.map((l) => el("p", {}, nom(l.qui) ? el("span", { classe: "qui" }, `${nom(l.qui)} : `) : null, l.texte))
      : el("p", { classe: "aide" }, texteEntier && !texteEntier.repliques ? "Je charge la transcription…" : "Aucune réplique enregistrée pour cette visio."));
  }
  /** Le bloc de la fiche : la transcription complète, repliée sous son titre. */
  function blocTranscription() {
    const n = texteEntier?.repliques?.length ?? seance?.repliques ?? 0;
    const ouvert = apres.texteOuvert;
    return el("div", { classe: "bloc-champ" },
      el("button", { type: "button", classe: "titre-transcription", "aria-expanded": String(!!ouvert), onclick: () => { apres.texteOuvert = !ouvert; dessiner(); } },
        el("span", { classe: "etiquette" }, `Transcription complète${n ? ` · ${n} répliques` : ""}`), el("span", { classe: "aide-champ" }, ouvert ? "Replier" : "Lire")),
      ouvert ? vueTranscriptionEntiere() : null);
  }

  // --- L'œil : le détail d'une action, comme la fenêtre d'étapes du mode appel ------------------------------------
  const NOMS_COURTS = { fiche: "Fiche", twenty: "Twenty", mail: "Email", relance: "Relance" };

  function grandir(z) { z.style.height = "auto"; z.style.height = `${Math.min(z.scrollHeight + 2, 640)}px`; }
  const zone = (valeur, surChange, attrs = {}) => {
    const z = el("textarea", { classe: "champ", rows: "3", ...attrs });
    z.value = valeur || "";
    z.addEventListener("input", (e) => { surChange(e.target.value); grandir(z); });
    setTimeout(() => grandir(z), 0);
    return z;
  };
  const entree = (valeur, surChange, attrs = {}) => el("input", { classe: "champ", type: "text", value: valeur || "", oninput: (e) => surChange(e.target.value), ...attrs });
  const etiquette = (texte, champ, aide = null) => el("label", { classe: "bloc-champ" }, el("span", { classe: "etiquette" }, texte), champ, aide ? el("span", { classe: "aide-champ" }, aide) : null);

  function detailFiche() {
    const fiche = seance?.fiche || {};
    const lignes = (Q?.fiche || []).map((f) => {
      const v = fiche[f.cle];
      const brut = f.cle in saisies ? saisies[f.cle] : v ? (Array.isArray(v.valeur) ? v.valeur.join(", ") : String(v.valeur)) : "";
      let champ;
      if (f.type === "liste") {
        champ = el("select", { classe: "champ", "aria-label": f.libelle, onchange: (e) => { saisies[f.cle] = e.target.value; } },
          el("option", { value: "" }, "—"), f.options.map((o) => el("option", { value: o }, o)),
          brut && !f.options.includes(brut) ? el("option", { value: brut }, brut) : null);
        champ.value = brut;
      } else champ = entree(brut, (x) => { saisies[f.cle] = x; }, { "aria-label": f.libelle });
      return el("div", { classe: `champ-fiche${brut ? "" : " vide"}` },
        el("span", { classe: "etiquette" }, f.libelle),
        champ,
        v?.citation ? el("p", { classe: "citation" }, `« ${v.citation} »`) : null);
    });
    const manquent = (seance?.a_completer || []).map((c) => toutesQuestions().find((q) => q.code === c)).filter(Boolean);
    return [
      el("div", { classe: "bloc-champ" }, el("span", { classe: "etiquette" }, "Client"), champClient({ dansFiche: true })),
      seance?.resume ? el("div", { classe: "bloc-champ" }, el("span", { classe: "etiquette" }, "Résumé"), el("p", { classe: "resume" }, seance.resume)) : null,
      manquent.length ? el("div", { classe: "bloc-champ" }, el("span", { classe: "etiquette" }, `À compléter · ${manquent.length}`),
        manquent.map((q) => el("p", { classe: "a-completer" }, q.titre, el("span", { classe: "aide-champ" }, ` · ${q.question}`)))) : null,
      el("div", { classe: "bloc-champ" }, el("span", { classe: "etiquette" }, "Fiche de sortie"), lignes),
      blocTranscription(),
    ];
  }

  function detailTwenty() {
    const f = ficheCourante();
    const lignes = [
      ["Nom", clientNom || seance?.client_nom || "—"],
      ["Email", apres.mail?.a || seance?.contact?.email || "—"],
      ...["budget_max", "apport", "zones", "rendement_min", "activites", "objectif", "prochaine_action"].filter((k) => f[k]).map((k) => [f[k].libelle.replace(/ \((€|%|années|sur 5)\)$/, ""), valeurLisible(f[k])]),
    ];
    return [
      el("p", { classe: "aide" }, seance?.twenty_existant ? "Sa ligne du tableau Clients se met à jour, et la note de la visio s'y ajoute." : "Un nouveau contact dans le tableau Clients, avec la note de la visio."),
      el("div", { classe: "tableau" }, lignes.map(([k, v]) => el("div", { classe: "ligne-tableau" }, el("span", { classe: "cle-fiche" }, k), el("span", { classe: "val-fiche" }, v)))),
      el("p", { classe: "aide" }, "La note : le résumé, puis la stratégie ligne à ligne. Un champ vide n'efface rien dans Twenty."),
    ];
  }

  function detailMail() {
    if (!apres.mail) return [el("p", { classe: "aide" }, "Pas de mail proposé pour cette visio. Demande-le dans le chat : « écris-lui un mail de suite ».")];
    return [
      etiquette("À", entree(apres.mail.a, (x) => { apres.mail.a = x.trim(); }, { type: "email", placeholder: "adresse du client" })),
      etiquette("Objet", entree(apres.mail.objet, (x) => { apres.mail.objet = x; })),
      etiquette("Message", zone(apres.mail.corps, (x) => { apres.mail.corps = x; }, { classe: "champ corps-mail" })),
      el("p", { classe: "aide" }, "Il part de ta boîte mail connectée à Klocka, au clic sur Valider."),
    ];
  }

  function detailRelance() {
    if (!apres.relance) return [el("p", { classe: "aide" }, "Pas de relance proposée.")];
    const date = el("input", { classe: "champ", type: "date", value: apres.relance.echeance || "", oninput: (e) => { apres.relance.echeance = e.target.value || null; } });
    const manquent = (seance?.a_completer || []).map((c) => toutesQuestions().find((q) => q.code === c)?.titre).filter(Boolean);
    const obtenir = [...(apres.relance.contexte || []), ...manquent.map((t) => `${t} (à compléter)`)];
    return [
      etiquette("Quoi", entree(apres.relance.titre, (x) => { apres.relance.titre = x; })),
      etiquette("Quand", date, jourLong(apres.relance.echeance)),
      obtenir.length ? el("div", { classe: "bloc-champ" }, el("span", { classe: "etiquette" }, "Ce qu'il faut obtenir"), el("ul", { classe: "puces" }, obtenir.map((t) => el("li", {}, t)))) : null,
      el("p", { classe: "aide" }, `Elle arrive dans « À faire », sur la fiche de ${prenomClient()}.`),
    ];
  }

  function vueDetail() {
    const tous = ["fiche", "twenty", apres.mail && "mail", apres.relance && "relance"].filter(Boolean);
    // Comme le mode appel : seulement les étapes cochées, et celle qu'on vient d'ouvrir.
    const pas = tous.filter((k) => k === "fiche" || apres.coches.has(k) || k === apres.ouverte);
    const i = Math.max(0, pas.indexOf(apres.ouverte));
    const k = pas[i];
    const contenu = k === "fiche" ? (presentation() ? detailProjets() : detailFiche()) : k === "twenty" ? detailTwenty() : k === "mail" ? detailMail() : detailRelance();
    const suivant = pas[i + 1];
    return el("div", { classe: "fenetre-detail", role: "dialog", "aria-label": NOMS_COURTS[k] },
      el("div", { classe: "tete-detail" },
        el("nav", { classe: "onglets" }, pas.map((x) => el("button", { type: "button", classe: `onglet${x === k ? " actif" : ""}${x !== "fiche" && !apres.coches.has(x) ? " barre" : ""}`, onclick: () => { apres.ouverte = x; apres.erreurDetail = null; dessiner(); } }, NOMS_COURTS[x]))),
        el("button", { type: "button", classe: "outil", "aria-label": "Fermer", onclick: () => { apres.ouverte = null; apres.erreurDetail = null; dessiner(); } }, icone(CROIX, 15, 1.8))),
      el("div", { classe: "corps-detail" }, apres.erreurDetail ? el("p", { classe: "erreur" }, apres.erreurDetail) : null, ...contenu.filter(Boolean)),
      el("footer", { classe: "pied" },
        suivant ? el("button", { type: "button", classe: "secondaire", onclick: () => { apres.ouverte = suivant; apres.erreurDetail = null; dessiner(); } }, `${NOMS_COURTS[suivant]}`, icone(CHEVRON, 14, 2)) : el("button", { type: "button", classe: "secondaire", onclick: () => { apres.ouverte = null; dessiner(); } }, "Fermer"),
        boutonValider("principal")));
  }

  // --- « Tout est complété » ------------------------------------------------------------------------------------
  function vueRecu() {
    const lignes = apres.recu || seance?.recu || [];
    return el("div", { classe: "tout" },
      el("p", { classe: "reflet" }, "Tout est complété"),
      el("p", { classe: "monte phrase", style: "animation-delay: 1.3s" }, seance?.essai ? `Essai : rangé sur la fiche de test « ${seance?.client_nom || clientNom} ». Rien n'est parti.` : `Rangé sur la fiche de ${clientNom || seance?.client_nom || "ce client"}.`),
      el("div", { classe: "monte lignes-recu", style: "animation-delay: 1.5s" }, lignes.map((l, i) => {
        const d = `${(1.8 + i * 0.3).toFixed(1)}s`;
        return el("div", { classe: "ligne-recu" },
          el("span", { classe: "cercle" }, el("span", { classe: `coche-recu${l.echec ? " echec" : l.neutre ? " neutre" : ""}`, style: `animation-delay: ${d}` }, l.echec ? icone(CROIX, 12, 2.6) : l.neutre ? icone(MOINS, 12, 2.6) : icone(COCHE, 12, 2.6))),
          el("span", { classe: "textes-recu" },
            el("span", { classe: "blanchit nom-recu", style: `animation-delay: ${d}` }, l.nom),
            el("span", { classe: `resultat${l.echec ? " echec" : ""}` }, l.resultat)));
      })),
      el("button", { type: "button", classe: "monte bouton-blanc", style: `animation-delay: ${(2.1 + lignes.length * 0.3).toFixed(1)}s`, onclick: () => nouvelle() }, "Terminer"));
  }

  // --- L'ensemble -----------------------------------------------------------------------------------------------
  function pied() {
    const bouton = (libelle, faire, { principal = false, desactive = false, avant = null, apres: fin = null } = {}) =>
      el("button", { type: "button", classe: principal ? "principal" : "secondaire", disabled: desactive, onclick: faire }, avant, libelle, fin);
    const suite = icone(CHEVRON, 16, 2);
    if (simple()) {
      if (phase === "pret") return [bouton("Annuler", () => { visible = false; dessiner(); }), bouton("Enregistrer", demarrer, { principal: true, avant: el("span", { classe: "point-rec" }) })];
      if (phase === "enregistre") return [bouton("Terminer", terminer, { principal: true })];
      if (phase === "pause") return [bouton("Reprendre", demarrer), bouton("Terminer", terminer, { principal: true })];
      if (phase === "range") return [bouton("Je range sur sa fiche…", () => {}, { principal: true, desactive: true })];
      return [];
    }
    if (phase === "pret") return [bouton("Annuler", () => { visible = false; dessiner(); }), bouton(essaiJoue ? "Lancer l'essai" : "Démarrer l'enregistrement", demarrer, { principal: true, desactive: !Q, apres: suite })];
    if (phase === "prepare") return [bouton("Je prépare l'appel d'essai…", () => {}, { principal: true, desactive: true })];
    if (phase === "enregistre") return [bouton("Pause", pause), bouton("Terminer et valider", terminer, { principal: true, apres: suite })];
    if (phase === "pause") return [bouton("Reprendre", demarrer), bouton("Terminer et valider", terminer, { principal: true, apres: suite })];
    return [];
  }

  /** La saisie du chat d'après l'appel : écrire ou dicter, envoyer ; Valider épinglé au-dessus une fois qu'on a parlé. */
  function saisieChat() {
    const pret = seance?.etat === "a_valider";
    const z = el("textarea", { classe: "zone-chat", rows: "1", placeholder: "Dites-moi ce que vous voulez", disabled: !pret || apres.occupe, "aria-label": "Message à l'assistant" });
    z.value = apres.brouillon;
    z.addEventListener("input", (e) => { apres.brouillon = e.target.value; grandir(z); majEnvoi(); });
    z.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); envoyerChat(); } });
    setTimeout(() => grandir(z), 0);
    const epingle = apres.aEcrit && pret ? el("div", { classe: "epingle" },
      el("span", { classe: "noms-etapes" }, `${nbEtapes()} étape${nbEtapes() > 1 ? "s" : ""} prête${nbEtapes() > 1 ? "s" : ""} : ${nomsEtapes().join(", ")}`), boutonValider()) : null;
    return el("div", { classe: "bas-chat" }, epingle,
      el("div", { classe: "saisie-chat" }, z,
        el("div", { classe: "gestes-chat" },
          el("button", { type: "button", classe: `rond-geste${dicte ? " actif" : ""}`, disabled: !pret, "aria-label": dicte ? "Arrêter la dictée" : "Dicter", title: dicte ? "Arrêter la dictée" : "Dicter", onclick: basculerDictee }, icone(MICRO, 16, 1.8)),
          el("button", { type: "button", classe: "rond-geste envoi", disabled: !pret || apres.occupe || !apres.brouillon.trim(), "aria-label": "Envoyer", onclick: envoyerChat }, icone(FLECHE_HAUT, 16, 2)))));
  }
  function majEnvoi() {
    const b = racine.querySelector(".rond-geste.envoi");
    if (b) b.disabled = !(seance?.etat === "a_valider") || apres.occupe || !apres.brouillon.trim();
  }

  /** Le test du micro suit l'écran d'avant l'appel : allumé quand il est à l'écran, éteint sinon. */
  function suivreTest() {
    const voulu = test.voulu && phase === "pret" && visible && !reduit && !essaiJoue && !menuType;
    if (voulu && !test.actif) { Object.assign(test, { actif: true, entendu: false, refuse: false, signal: false, depuis: Date.now(), etape: null, raison: null, etat: null }); ordre("tester", {}); }
    else if (!voulu && test.actif) { test.actif = false; test.voulu = false; niveaux.test = 0; if (phase === "pret") ordre("arreter"); }
  }
  setInterval(majTest, 90);
  function majTest() {
    const boite = racine.querySelector(".test-micro");
    if (!boite) return;
    const n = Math.max(0, Math.min(1, niveaux.test || 0));
    if (n > 0.18) test.entendu = true;
    const etat = boite.querySelector(".etat-test");
    // Rien ne revient de la page trois secondes après le clic : le script de la page n'a pas pris l'ordre (une page
    // ouverte avant la mise à jour de l'extension) ; la recharger le remet.
    // Ce qui bloque, dans l'ordre où ça arrive : le script de la page ne répond pas, le micro attend une autorisation ou
    // est refusé, le son de la page reste bloqué, ou rien n'arrive du micro.
    const attente = Date.now() - test.depuis > 3000;
    const muet = test.actif && !test.signal && !test.refuse && attente;
    const pourquoi = () => {
      if (test.refuse) return /NotAllowed|Security/i.test(test.raison || "") ? "Micro refusé : autorise-le (barre d'adresse)" : /NotFound|Overconstrained/i.test(test.raison || "") ? "Aucun micro trouvé" : /NotReadable|Abort/i.test(test.raison || "") ? "Micro occupé par une autre application" : "Micro refusé";
      if (!test.etape) return "Je n'entends rien : recharge la page";
      if (test.etape === "micro") return "Autorise le micro (barre d'adresse)";
      if (test.etat && test.etat !== "running") return "Son bloqué : clique encore sur le micro";
      return "Le micro ne donne aucun son";
    };
    const mot = !test.actif ? "Clique sur le micro pour tester" : test.refuse || muet ? pourquoi() : test.entendu ? "Micro OK" : "Parle pour tester";
    boite.classList.toggle("actif", test.actif);
    if (etat && etat.dataset.mot !== mot) {
      etat.dataset.mot = mot;
      etat.className = `etat-test${test.refuse || muet ? " refuse" : test.entendu ? " ok" : ""}`;
      etat.replaceChildren(...(test.entendu && !test.refuse ? [icone(COCHE, 13, 2.4)] : []), mot);
    }
  }
  // Les trois ondes de la dictée de la plateforme (30 nov. 2026, Jules : « au lieu des trucs qui montent et qui
  // descendent, les trois ondes, comme quand on utilise le micro dans la plateforme ») : la même courbe que
  // src/components/haka/BarreEcoute.jsx, qui s'atténue aux deux bouts et ondule plus fort avec la voix.
  function courbe(amp, freq, phase) {
    let d = "";
    for (let k = 0; k <= 60; k += 1) {
      const x = k / 60;
      const env = Math.pow(Math.sin(Math.PI * x), 1.6);
      const y = 20 + amp * env * Math.sin(x * freq * Math.PI * 2 + phase);
      d += `${k ? "L" : "M"}${(x * 300).toFixed(1)} ${y.toFixed(2)}`;
    }
    return d;
  }
  const ondes = { amp: 0, phase: 0, avant: 0, image: 0 };
  function rubansMicro() {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    for (const [k, v] of Object.entries({ viewBox: "0 0 300 40", preserveAspectRatio: "none", class: "rubans", "aria-hidden": "true" })) s.setAttribute(k, v);
    for (let i = 0; i < 3; i += 1) { const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("vector-effect", "non-scaling-stroke"); s.append(p); }
    if (!ondes.image) ondes.image = requestAnimationFrame(animerOndes);
    return s;
  }
  function animerOndes(t) {
    const svg = racine.querySelector(".test-micro .rubans");
    if (!svg) { ondes.image = 0; ondes.avant = 0; return; }
    const dt = ondes.avant ? Math.min(0.05, (t - ondes.avant) / 1000) : 0.016;
    ondes.avant = t;
    const n = test.actif ? Math.max(0, Math.min(1, niveaux.test || 0)) : 0;
    ondes.amp += (n - ondes.amp) * 0.1;
    ondes.phase += dt * (1.6 + ondes.amp * 5);
    const calme = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const A = calme ? 1 : 1 + ondes.amp * 14;
    const [a, b, c] = svg.querySelectorAll("path");
    a.setAttribute("d", courbe(A, 2.4, ondes.phase));
    b.setAttribute("d", courbe(A * 0.75, 3.3, -ondes.phase * 1.3 + 1));
    c.setAttribute("d", courbe(A * 0.5, 1.7, ondes.phase * 0.8 + 2));
    ondes.image = requestAnimationFrame(animerOndes);
  }
  function testMicro() {
    // Le clic lance le test (le geste qui autorise le son), un second clic l'arrête.
    // Un test qui bloque (refusé, muet) repart au clic au lieu de s'arrêter : ce clic est le geste qui débloque le son.
    const basculer = () => {
      const enPanne = test.actif && (test.refuse || (!test.signal && Date.now() - test.depuis > 3000));
      if (test.actif) { test.actif = false; niveaux.test = 0; ordre("arreter"); }
      test.voulu = enPanne || !test.voulu;
      suivreTest(); majTest();
    };
    return el("div", { classe: `test-micro${test.actif ? " actif" : ""}`, role: "meter", "aria-label": "Niveau du micro" },
      el("button", { type: "button", classe: "bouton-micro", "aria-label": test.actif ? "Arrêter le test du micro" : "Tester le micro", title: test.actif ? "Arrêter le test" : "Tester le micro", onclick: basculer }, icone(MICRO, 16, 1.8)),
      rubansMicro(),
      el("span", { classe: "etat-test" }, test.actif ? "Parle pour tester" : "Clique sur le micro pour tester"));
  }

  function dessiner() {
    suivreTest();
    if (ESSAI && phase !== phaseDite) { phaseDite = phase; aLaPage({ quoi: "phase", phase }); }
    if (!visible) { panneau.hidden = true; pastille.hidden = true; return; }
    panneau.hidden = reduit;
    pastille.hidden = !reduit;
    if (accueilPage) {
      panneau.classList.add("avec-accueil");
      if (accueilPage.parentNode !== panneau) panneau.replaceChildren(accueilPage);
      return;
    }
    panneau.classList.remove("avec-accueil");
    const garde = panneau.querySelector(".corps")?.scrollTop || 0;
    const avecSeance = !!seance;
    // La flèche (29 nov. 2026, Jules : « partout, une petite flèche en haut à gauche pour revenir et choisir le mode ») :
    // le panneau se range (l'enregistrement continue), l'accueil de l'extension s'ouvre sur ses quatre modes.
    const retour = el("button", { type: "button", classe: "outil", title: "Revenir aux modes de l'extension", "aria-label": "Revenir aux modes", onclick: revenirAuxModes }, icone(RETOUR, 18, 1.8));
    // « Klocka » toujours au milieu ; avant l'appel, le menu des sortes de visio (29 nov. 2026, Jules : « pas de bascule
    // Découverte / Présentation : un petit menu hamburger »).
    const hamburger = !avecSeance && phase === "pret" ? el("button", { type: "button", classe: `outil${menuType ? " actif" : ""}`, title: "Sorte de visio", "aria-label": "Sorte de visio", "aria-expanded": String(menuType), onclick: () => { menuType = !menuType; dessiner(); } }, icone(MENU, 18, 1.8)) : null;
    const tete = el("header", { classe: "tete" },
      el("div", { classe: "gauche" }, retour, avecSeance
        ? (phase !== "recu" ? el("button", { type: "button", classe: "outil", title: "Recommencer : clore cette visio sans rien envoyer", "aria-label": "Recommencer", onclick: recommencer }, icone(RECOMMENCER, 18, 1.8)) : null)
        : hamburger),
      // « Klocka › Découverte » (ou Présentation) avant l'appel, « Klocka › le client » ensuite ; Klocka ramène à l'accueil.
      el("div", { classe: "centre fil-titre" }, el("button", { type: "button", classe: "fil-a", title: "Revenir à l'accueil de l'extension", onclick: revenirAuxModes }, "Klocka"), icone("m9 18 6-6-6-6", 14, 1.8),
        el("span", { classe: "fil-b" }, phase === "pret" || phase === "prepare" ? (simple() ? "Enregistrer" : presentation() ? "Présentation" : "Stratégie") : (clientNom || seance?.client_nom || "Visio"))),
      el("div", { classe: "outils" },
        // L'essai, à droite de la barre (30 nov. 2026, Jules : « le mode essai, un truc comme Sorte de visio mais à droite ;
        // on clique dessus et ça lance ») : un clic joue l'appel tout seul, sans micro, dans la sorte de visio choisie.
        el("button", { type: "button", classe: "outil", title: "Réduire", "aria-label": "Réduire", onclick: () => { reduit = true; dessiner(); } }, icone(MOINS, 18, 1.6)),
        el("button", { type: "button", classe: "outil", title: "Fermer le panneau (l'enregistrement continue)", "aria-label": "Fermer", onclick: () => { visible = false; dessiner(); } }, icone(CROIX, 18, 1.6))));

    const alertes = [];
    if (aConfirmer) {
      alertes.push(el("div", { classe: "confirmer", role: "alertdialog" },
        el("p", {}, aConfirmer.question),
        el("div", { classe: "gestes" },
          el("button", { type: "button", classe: "secondaire", onclick: () => { aConfirmer = null; dessiner(); } }, "Non"),
          el("button", { type: "button", classe: "danger", onclick: abandonnerVraiment }, aConfirmer.oui))));
    }
    if (erreur && phase !== "apres") alertes.push(el("p", { classe: "erreur" }, erreur));
    // Plus de bouton « Utiliser ma Klocka locale » (29 nov. 2026) : le mode visio est en ligne, et un utilisateur ne doit
    // jamais être envoyé sur une adresse locale. En ligne ou local se règle dans la roue de l'extension, chez Jules.

    let enfants;
    const nomClient = clientNom || seance?.client_nom || "";
    if (simple() && phase === "pret") {
      enfants = [tete, el("div", { classe: "corps avant-appel" }, el("div", { classe: "milieu" },
        ...alertes,
        champClient(),
        el("p", { classe: "aide centre" }, "Un clic : j'enregistre l'appel, puis je range la transcription sur la fiche du client. Rien d'autre."))),
        el("footer", { classe: "pied" }, pied())];
    } else if (simple() && (phase === "enregistre" || phase === "pause" || phase === "range")) {
      enfants = [tete,
        el("div", { classe: "haut" }, ...alertes,
          el("div", { classe: "ligne-appel" }, el("span", { classe: "nom-appel" }, nomClient || "Client à nommer"),
            el("span", { classe: "chrono" }, el("span", { classe: `point-rec${phase !== "enregistre" ? " arrete" : ""}` }), el("span", { classe: "temps" }, phase === "pause" ? `En pause · ${mm(duree())}` : mm(duree())))),
          el("p", { classe: "etat-son" }, phase === "range" ? "Je range la transcription sur sa fiche…" : etatTranscription()),
          el("p", { classe: "aide" }, "Partage ton écran, ferme ce panneau : l'enregistrement continue. À la fin de Meet, je range tout seul.")),
        el("div", { classe: "corps pendant plein" }, el("div", { classe: "transcription grande", "aria-live": "polite" })),
        el("footer", { classe: "pied" }, pied())];
    } else if (simple() && phase === "recu") {
      enfants = [tete, el("div", { classe: "corps avant-appel" }, el("div", { classe: "milieu" },
        el("p", { classe: "rangee" }, icone(COCHE, 18, 2.2), nomClient ? `Rangé sur la fiche de ${nomClient}` : "Rangé dans Klocka"),
        el("p", { classe: "aide centre" }, nomClient ? "La transcription complète est dans l'onglet Appels de sa fiche." : "Sans client nommé, l'appel n'est rattaché à aucune fiche."))),
        el("footer", { classe: "pied" }, el("button", { type: "button", classe: "secondaire", onclick: () => { visible = false; dessiner(); } }, "Fermer"), el("button", { type: "button", classe: "principal", onclick: () => { nouvelle(); dessiner(); } }, "Nouvel appel"))];
    } else if (phase === "pret" || phase === "prepare") {
      enfants = [tete, el("div", { classe: "corps avant-appel" }, el("div", { classe: "milieu" },
        ...alertes,
        // Plus de grand titre (6 déc. 2026, Jules) : le fil « Klocka › Découverte » le dit.
        // L'essai à portée de clic sur l'écran d'avant l'appel (12 déc. 2026, Jules : « là, je ne le trouve pas »).
        ...(!essaiJoue && !ESSAI ? [el("button", { type: "button", classe: "lien-essai", title: "L'appel se joue tout seul, sans micro ; rien ne part au OK", onclick: () => { essaiJoue = true; menuType = false; demarrer(); } }, icone(ESSAI_ICONE, 14, 1.8), presentation() ? "Essai : regarder une présentation jouée" : "Essai : regarder un appel de stratégie joué")] : []),
        ...(essaiJoue ? [el("p", { classe: "aide centre" }, presentation() ? "Essai : un client inventé, deux projets de la plateforme, l'appel se joue tout seul. Au OK, rien ne part." : "Essai : un appel de stratégie entre Paul et un client inventé, joué tout seul, sans micro. Au OK, rien ne part.")] : [champClient(), testMicro()]),
        ...(presentation() ? [el("p", { classe: "aide centre" }, "Pas de questionnaire : je transcris, puis je note son avis sur chaque projet présenté.")] : questionsAvant()))), el("footer", { classe: "pied" }, pied())];
    } else if (phase === "enregistre" || phase === "pause") {
      const etatSon = etatTranscription();
      enfants = [tete,
        el("div", { classe: "haut" }, ...alertes,
          el("div", { classe: "ligne-appel" }, el("span", { classe: "nom-appel" }, clientNom || seance?.client_nom || "Client à nommer"),
            el("span", { classe: "chrono" }, el("span", { classe: `point-rec${phase === "pause" ? " arrete" : ""}` }), el("span", { classe: "temps" }, phase === "pause" ? `En pause · ${mm(duree())}` : mm(duree())))),
          presentation() ? null : el("div", { classe: "transcription", "aria-live": "polite" }),
          el("p", { classe: "etat-son" }, etatSon),
          presentation() ? null : el("div", { classe: "tete-questions" }, el("h2", {}, "Questions"), el("span", { classe: "compte" }, `${nets()}/${indispensables().length}`))),
        // Une présentation : la transcription prend toute la hauteur.
        presentation() ? el("div", { classe: "corps pendant plein" }, el("div", { classe: "transcription grande", "aria-live": "polite" })) : el("div", { classe: "corps pendant" }, ...questionsPendant()),
        el("footer", { classe: "pied" }, pied())];
    } else if (phase === "apres") {
      enfants = [tete,
        el("div", { classe: "ligne-appel apres" }, el("span", { classe: "nom-appel" }, clientNom || seance?.client_nom || "Client à nommer"),
          el("button", { type: "button", classe: `bouton-transcription${apres.transcription ? " actif" : ""}`, "aria-pressed": String(apres.transcription), onclick: () => { apres.transcription = !apres.transcription; dessiner(); } }, "Transcription")),
        el("div", { classe: "corps chat" }, ...alertes, apres.transcription ? vueTranscriptionEntiere() : vueApres()),
        saisieChat(),
        apres.ouverte ? vueDetail() : null];
    } else {
      enfants = [tete, el("div", { classe: "corps recu" }, vueRecu())];
    }
    if (menuType && phase === "pret" && !seance) {
      // Le menu (29 nov. 2026, Jules : « modifie la petite pop-up ») : les deux sortes en cartes, comme l'accueil de
      // l'extension (icône, nom, ce que ça fait), la choisie en couleur d'accent ; un clic à côté la ferme.
      // Sans icône à gauche (30 nov. 2026, Jules).
      // Le nom seul ; ce que fait la sorte de visio, en infobulle (30 nov. 2026, Jules).
      const choix = (cle, chemins, libelle, aide) => el("button", { type: "button", classe: `choix-menu${typeVisio === cle ? " choisi" : ""}`, role: "menuitemradio", "aria-checked": String(typeVisio === cle), title: aide, onclick: () => { typeVisio = cle; menuType = false; dessiner(); } },
        el("span", { classe: "textes-choix" }, el("span", { classe: "nom-choix" }, libelle)),
        typeVisio === cle ? el("span", { classe: "coche-choix" }, icone(COCHE, 16, 2.2)) : null);
      enfants.push(el("div", { classe: "voile-menu", onclick: () => { menuType = false; dessiner(); } }),
        el("div", { classe: "menu-type", role: "menu", "aria-label": "Sorte de visio" },
          // « Essai » à droite du titre (30 nov. 2026, Jules : « dans Sorte de visio, à droite, Essai, à la place de l'icône
          // dans la barre du haut ») : un clic lance l'appel joué tout seul, dans la sorte de visio choisie.
          el("div", { classe: "titre-menu" }, el("span", {}, "Sorte de visio"),
            ESSAI ? null : el("button", { type: "button", classe: "essai-menu", title: "L'appel se joue tout seul, sans micro ; rien ne part au OK", onclick: () => { essaiJoue = true; menuType = false; demarrer(); } }, icone(ESSAI_ICONE, 14, 1.8), "Essai")),
          choix("enregistrement", PRESENTATION, "Enregistrer l'appel", "Un clic : la transcription de l'appel, rangée sur la fiche du client ; rien d'autre"),
          choix("decouverte", QUESTIONNAIRE, "Appel de stratégie", "Client signé : ses doutes, ses craintes, les projets qu'il veut ou non ; les questions cochées pendant l'appel"),
          choix("presentation", PRESENTATION, "Présentation client", "L'avis du client sur chaque projet montré")));
    }
    panneau.replaceChildren(...enfants.filter(Boolean));
    afficherTranscription();
    const corps = panneau.querySelector(".corps");
    if (corps) corps.scrollTop = apres.enHaut ? 0 : apres.defiler ? corps.scrollHeight : garde;
    apres.defiler = false;
    apres.enHaut = false;
    brancherDeplacement(tete);
    majVoix();
  }

  function majPastille() {
    if (!reduit) return;
    const qui = clientNom || seance?.client_nom || "Visio";
    pastille.replaceChildren(
      phase === "enregistre" ? el("span", { classe: "point-rec" }) : null,
      phase === "apres" ? ` ${qui} · fiche à valider` : phase === "recu" ? ` ${qui} · rangé` : simple() ? ` ${qui === "Visio" ? "Enregistrement" : qui}${phase === "enregistre" || phase === "pause" ? ` · ${mm(duree())}` : ""}` : presentation() ? ` ${qui}${phase === "enregistre" || phase === "pause" ? ` · ${mm(duree())}` : ""}` : ` ${qui} · ${nets()}/${indispensables().length}${phase === "enregistre" || phase === "pause" ? ` · ${mm(duree())}` : ""}`);
  }
  pastille.addEventListener("click", () => { reduit = false; dessiner(); });
  setInterval(() => { if (visible && reduit) majPastille(); }, 1000);
  // Pendant la préparation, la frise avance d'une étape toutes les six secondes.
  let etapesVues = 0;
  setInterval(() => {
    if (!visible || reduit || phase !== "apres" || seance?.etat !== "preparation" || apres.echec) return;
    const n = etapesFaites().length;
    if (n !== etapesVues) { etapesVues = n; dessiner(); }
  }, 1000);

  // --- La place : déplacer, redimensionner, gardé d'une visio à l'autre ---------------------------------------
  let place = null;
  let pose = false;
  function poser() {
    pose = true;
    // Par défaut, un tiers de l'écran comme sur la maquette, entre 380 et 460 px.
    const l = Math.max(300, Math.min(place?.w || Math.round(Math.min(460, Math.max(380, window.innerWidth * 0.3))), window.innerWidth - 16));
    const h = Math.max(360, Math.min(place?.h || window.innerHeight - 24, window.innerHeight - 16));
    const x = place ? Math.max(0, Math.min(place.x, window.innerWidth - l)) : window.innerWidth - l - 12;
    const y = place ? Math.max(0, Math.min(place.y, window.innerHeight - 60)) : 12;
    Object.assign(panneau.style, { left: `${x}px`, top: `${y}px`, width: `${l}px`, height: `${h}px` });
    if (!place) Object.assign(pastille.style, { right: "16px", bottom: "88px", left: "auto", top: "auto" });
    else Object.assign(pastille.style, { left: `${Math.max(8, x + l - 240)}px`, top: `${y}px`, right: "auto", bottom: "auto" });
  }
  const garderPlace = () => api.storage.local.set({ visio_place: place });
  function brancherDeplacement(tete) {
    tete.addEventListener("pointerdown", (e) => {
      if (e.target.closest("button")) return;
      const r = panneau.getBoundingClientRect();
      const dx = e.clientX - r.left;
      const dy = e.clientY - r.top;
      tete.setPointerCapture(e.pointerId);
      const bouger = (m) => { place = { x: m.clientX - dx, y: m.clientY - dy, w: r.width, h: r.height }; poser(); };
      const lacher = () => { tete.removeEventListener("pointermove", bouger); tete.removeEventListener("pointerup", lacher); if (place) garderPlace(); };
      tete.addEventListener("pointermove", bouger);
      tete.addEventListener("pointerup", lacher);
    });
  }
  // La poignée du navigateur (en bas à droite) change la taille : gardée elle aussi.
  new ResizeObserver(() => {
    // Pas avant d'être posé : la première mise en page, sans taille, n'est pas une place choisie.
    if (!pose || panneau.hidden) return;
    const r = panneau.getBoundingClientRect();
    if (!r.width) return;
    if (!place || Math.abs(place.w - r.width) > 2 || Math.abs(place.h - r.height) > 2) { place = { x: r.left, y: r.top, w: r.width, h: r.height }; garderPlace(); afficherTranscription(); }
  }).observe(panneau);
  window.addEventListener("resize", () => poser());

  // La police de Klocka : Meet et Teams ne l'ont pas, le panneau retombait sur une police système. Livrée avec
  // l'extension, chargée une fois dans la page (une police se déclare au document, pas dans une racine fantôme).
  let policeChargee = false;
  async function chargerPolice() {
    if (policeChargee) return;
    policeChargee = true;
    try {
      // Inter et DM Sans, les polices de la plateforme (6 déc. 2026).
      for (const [nom, fichier] of [["Klocka Inter", "inter"], ["Klocka DM Sans", "dm-sans"]]) {
        const octets = await (await fetch(api.runtime.getURL(`polices/${fichier}.woff2`))).arrayBuffer();
        const face = new FontFace(nom, octets, { weight: "100 900" });
        await face.load();
        document.fonts.add(face);
      }
      afficherTranscription();
    } catch { /* la police système suffit */ }
  }

  // --- Ouvrir, et retrouver une visio en cours après un rechargement --------------------------------------------
  async function ouvrir(demande = {}) {
    // Depuis l'accueil de l'extension (6 déc. 2026) : la sorte de visio choisie, le client nommé dans la saisie.
    if (!seance && phase === "pret") {
      if (TYPES_VISIO.includes(demande.type)) typeVisio = demande.type;
      if (demande.client) { clientNom = String(demande.client).trim().slice(0, 120); clientId = null; clientEmail = null; }
    }
    const dejaLa = visible && !reduit && !accueilPage;
    accueilPage = null;
    poser();
    visible = true;
    reduit = false;
    // L'arrivée du panneau (29 nov. 2026, Jules : « une petite transition smooth de l'extension vers la visio »).
    if (!dejaLa) { panneau.classList.remove("entre"); void panneau.offsetWidth; panneau.classList.add("entre"); }
    if (!hote.isConnected) document.documentElement.append(hote);
    chargerPolice();
    dessiner();
    if (!Q) { try { Q = await appel("/api/visio/questionnaire"); } catch (e) { erreur = e.message; } dessiner(); }
    if (!agenda) lireAgenda();
  }
  const basculer = () => (visible && !reduit ? (reduit = true, dessiner()) : ouvrir());

  api.runtime.onMessage.addListener((msg, _de, repondre) => {
    if (msg?.quoi === "ou") { repondre({ site: "visio", plateforme: PLATEFORME, libelle: NOM, cle: null, visio: true, ouvert: visible && !reduit, phase }); return false; }
    if (msg?.quoi === "visio:ouvrir") { ouvrir(msg); repondre({ ok: true }); return false; }
    return false;
  });
  // Cmd + K (Ctrl + K ailleurs que sur Mac) ouvre ou réduit le panneau, hors d'un champ d'écriture de la page.
  window.addEventListener("keydown", (e) => {
    if (e.key?.toLowerCase() !== "k" || e.altKey || e.shiftKey) return;
    if (!(navigator.platform.startsWith("Mac") ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey)) return;
    if (e.target?.closest?.('[contenteditable="true"], textarea, input') && !hote.contains(e.target)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    basculer();
  }, true);

  (async () => {
    const lu = await api.storage.local.get(["visio_place", "visio_son", "visio_type_defaut", CLE]);
    if (TYPES_VISIO.includes(lu.visio_type_defaut)) { typeDefaut = lu.visio_type_defaut; typeVisio = lu.visio_type_defaut; }
    place = lu.visio_place || null;
    const garde = lu[CLE];
    const lancerJoue = async () => {
      typeVisio = JOUE === "presentation" ? "presentation" : "decouverte";
      essaiJoue = true;
      await ouvrir();
      demarrer();
    };
    if (!garde?.id) { if (JOUE) lancerJoue(); return; }
    try {
      const r = await appel(`/api/visio/seances/${garde.id}`);
      seance = r.seance;
      // Un essai joué demandé : un essai resté d'avant laisse la place ; une vraie visio en cours, jamais.
      if (JOUE && seance.essai) { nouvelle(); await lancerJoue(); return; }
      cumulMs = garde.cumulMs || 0;
      clientNom = seance.client_nom || "";
      clientId = seance.client_id || null;
      if (seance.type) typeVisio = seance.type;
      if (seance.etat === "abandonnee" || seance.etat === "rangee") { nouvelle(); return; }
      if (seance.etat === "en_cours") phase = "pause";
      else if (seance.etat === "validee") { phase = "recu"; apres.recu = seance.recu || []; }
      else { phase = "apres"; if (seance.etat === "a_valider") preparerActions(); }
      await ouvrir();
      if (seance.etat === "preparation") attendreFiche();
    } catch { api.storage.local.remove(CLE); }
  })();

  style.textContent = `
    :host { all: initial; }
    * { box-sizing: border-box; }
    [hidden] { display: none !important; }
    button { font: inherit; color: inherit; background: none; border: 0; padding: 0; cursor: pointer; text-align: inherit; }
    button:disabled { cursor: default; opacity: .45; }
    h1, h2, p { margin: 0; }
    .panneau, .pastille {
      --fond: #000000; --barre: #1c1e1d; --barre-relief: #2a2c2b; --encre: #f2f2f0; --craie: #c9cbc7; --ardoise: #9a9c99;
      --brume: #808280; --trait: rgba(242, 243, 245, 0.08); --bord-doux: rgba(242, 243, 245, 0.16); --bord-vif: rgba(242, 243, 245, 0.24);
      --relief: rgba(242, 243, 245, 0.07); --pervenche: #a6abf2; --pervenche-fonce: #10166f; --menthe: #96c0b8; --ambre: #e0a45e; --or: #e8b448; --alerte: #e8746a;
      --encre-rgb: 242 242 240; --accent-voile: rgb(166 171 242 / .2); --ombre: rgb(0 0 0 / .5);
      font: 15px/1.5 "Klocka Inter", Inter, system-ui, -apple-system, sans-serif; color: var(--encre);
      font-variant-numeric: tabular-nums;
      -webkit-font-smoothing: antialiased;
    }
    .accueil-extension { width: 100%; height: 100%; border: 0; border-radius: 16px; background: var(--fond); }
    .panneau {
      position: fixed; display: flex; flex-direction: column; overflow: hidden; resize: both; min-width: 300px; min-height: 360px;
      background-color: var(--fond); background-image: var(--halo, none); background-repeat: no-repeat; border: 1px solid var(--bord-doux); border-radius: 16px; box-shadow: 0 24px 60px var(--ombre);
    }

    /* La refonte du 6 déc. 2026 (Jules, prototype validé) : le fond et le halo gris de la plateforme, sans filets ; le fil
       « Klocka › … » en dégradé ; le nom, le micro, la trame, la transcription et les cartes d'après l'appel sous le voile
       du simulateur (encre à 5,5 %, liseré encre à 6 %) ; la saisie au fond des cartes de la plateforme ; répondu en vert,
       le blanc pour l'action principale, plus de pervenche ni d'ambre. */
    .tete { border-bottom: 0 !important; }
    .pied { border-top: 0 !important; padding: 12px 16px 16px !important; }
    .fil-titre { display: flex; align-items: center; justify-content: center; gap: 7px; font-family: "Klocka DM Sans", "DM Sans", Inter, sans-serif; font-size: 21px; font-weight: 400; letter-spacing: -0.02em; white-space: nowrap; min-width: 0; }
    .fil-titre svg { flex: none; color: var(--brume); }
    .fil-a, .fil-b { padding-bottom: .08em; -webkit-background-clip: text; background-clip: text; color: transparent; }
    .fil-a { font: inherit; letter-spacing: inherit; background-image: linear-gradient(var(--brume) 28%, color-mix(in srgb, var(--brume) 22%, transparent) 88%); }
    .fil-a:hover { filter: brightness(1.35); }
    .fil-b { overflow: hidden; text-overflow: ellipsis; background-image: linear-gradient(rgb(var(--encre-rgb)) 28%, rgb(var(--encre-rgb) / .3) 88%); }
    .corps.avant-appel { padding: 0 16px !important; }
    .avant-appel .milieu { margin: 0 !important; padding: 8px 0 16px !important; gap: 10px !important; }
    .champ-client { border: 0 !important; border-radius: 18px !important; background: var(--carte); box-shadow: inset 0 0 0 1px var(--bord-doux); }
    .champ-client:focus-within { box-shadow: inset 0 0 0 1px var(--bord-vif); }
    .test-micro { border-radius: 18px !important; background: var(--carte) !important; box-shadow: inset 0 0 0 1px var(--bord-doux); }
    .avant-appel .aide.agenda svg { color: var(--ardoise) !important; }
    .avant-appel .rubans path { stroke: var(--craie) !important; }
    .avant-appel .etat-test, .avant-appel .etat-test.ok { color: var(--ardoise) !important; }
    .tete-questions { margin: 14px 4px 8px !important; }
    .tete-questions h2 { font-family: "Klocka DM Sans", "DM Sans", Inter, sans-serif; font-weight: 500 !important; }
    .tete-questions button, .tete-questions a { color: var(--ardoise) !important; }
    .avant-appel .carte-questions { margin: 0 !important; border-radius: 24px !important; background: var(--carte) !important; box-shadow: inset 0 0 0 1px var(--bord-doux); }
    .haut { padding: 0 16px !important; }
    .ligne-appel { margin: 4px 4px 10px !important; }
    .nom-appel { font-family: "Klocka DM Sans", "DM Sans", Inter, sans-serif; font-size: 17px !important; color: var(--encre) !important; }
    .chrono { font-family: "Klocka DM Sans", "DM Sans", Inter, sans-serif; font-size: 17px !important; }
    .transcription { border: 0 !important; border-radius: 24px !important; background: rgb(var(--encre-rgb) / .055); box-shadow: inset 0 0 0 1px rgb(var(--encre-rgb) / .06); padding: 14px 18px !important; }
    .etat-son { color: var(--ardoise) !important; margin: 8px 6px 0 !important; }
    .corps.pendant { padding: 0 16px 16px !important; }
    .pendant .carte-questions { margin: 0 !important; border-radius: 24px !important; background: rgb(var(--encre-rgb) / .055) !important; box-shadow: inset 0 0 0 1px rgb(var(--encre-rgb) / .06); }
    .ligne.recente { background: rgb(var(--encre-rgb) / .05) !important; }
    .tete-ligne:hover { background: rgb(var(--encre-rgb) / .03) !important; }
    .statut.rond.coche { border-color: var(--vert) !important; background: var(--vert) !important; color: var(--fond) !important; }
    .statut.flou, .statut.manque, .avis.flou { color: var(--craie) !important; }
    .carte-fiche, .carte-etapes, .tableau, .confirmer, .choix-menu, .bulle { border: 0 !important; background: rgb(var(--encre-rgb) / .055) !important; box-shadow: inset 0 0 0 1px rgb(var(--encre-rgb) / .06); }
    .carte-fiche, .carte-etapes { border-radius: 20px !important; }
    .carte-fiche:hover, .choix-menu:hover { background: rgb(var(--encre-rgb) / .08) !important; }
    .choix-menu.choisi { background: var(--pervenche) !important; color: var(--pervenche-fonce) !important; }
    .saisie-chat { border: 0 !important; border-radius: 24px !important; background: var(--carte) !important; box-shadow: inset 0 0 0 1px var(--bord-doux); }
    .bouton-transcription { border: 0 !important; background: var(--ctl); color: var(--encre) !important; }
    .bouton-transcription:hover, .bouton-transcription.actif { background: var(--seg-on) !important; color: var(--encre) !important; }
    .ligne-appel.apres { margin: 6px 20px 6px !important; }
    .pied .principal { background: var(--pervenche) !important; color: var(--pervenche-fonce) !important; font-weight: 500; }
    .pied .secondaire { border: 0 !important; background: var(--ctl); }
    .lien { color: var(--craie) !important; }

    /* L'en-tête : « Klocka » à gauche avant l'appel, au centre ensuite (Recommencer à sa gauche) ; Réduire et Fermer. */
    /* La même barre que la fenêtre de l'extension (30 nov. 2026, Jules : « je veux que ce soit la même barre au-dessus,
       partout ») : 44 px, un filet dessous, la flèche à 8 px du bord, « Klocka » au milieu avec son balayage, des
       outils de 30 px gris pâle ; le panneau y ajoute seulement les siens (le menu, Recommencer, Réduire, Fermer). */
    .tete { flex: none; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; height: 44px; padding: 0 7px; border-bottom: 1px solid var(--trait); cursor: grab; user-select: none; }
    .tete:active { cursor: grabbing; }
    .gauche { display: flex; align-items: center; gap: 4px; }
    .gauche .marque { margin-left: 4px; }
    .centre { display: flex; justify-content: center; }
    .marque { font-size: 17px; font-weight: 600; letter-spacing: -0.01em; }
    .outils { display: flex; justify-content: flex-end; gap: 4px; }
    .outil { display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; color: var(--brume); transition: background .15s, color .15s; }
    .outil:hover { background: var(--relief); color: var(--encre); }

    .confirmer { margin: 0 0 12px; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--bord-doux); background: var(--barre); font-size: 13.5px; color: var(--encre); }
    .confirmer p { margin: 0 0 10px; }
    .confirmer .gestes { display: flex; gap: 8px; justify-content: flex-end; }
    .confirmer button { height: 34px; padding: 0 14px; border-radius: 999px; font-size: 13.5px; }
    .danger { background: var(--alerte); color: var(--fond); font-weight: 500; }
    .erreur { color: var(--alerte); font-size: 13.5px; margin: 0 0 10px; }
    .aide { color: var(--ardoise); font-size: 13.5px; margin: 8px 0; }
    .aide.agenda { display: flex; align-items: center; gap: 8px; margin: 8px 2px 0; }
    .aide.agenda svg { flex: none; color: var(--pervenche); }

    /* Avant l'appel : un bloc centré dans la hauteur. */
    .corps { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; }
    .corps.avant-appel { display: flex; flex-direction: column; padding: 0 20px; }
    .milieu { margin: auto 0; padding: 20px 0; display: flex; flex-direction: column; gap: 12px; }
    /* Le balayage gris du Dashboard (.k-balayage) : une bande pâle traverse le titre toutes les dix secondes. */
    .balayage { background-image: linear-gradient(100deg, var(--encre) 0%, var(--encre) 42%, rgb(var(--encre-rgb) / .35) 50%, var(--encre) 58%, var(--encre) 100%); background-size: 250% 100%; background-position: 100% 0; -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent; animation: balayage 10s cubic-bezier(0.45, 0, 0.25, 1) .6s infinite; }
    @keyframes balayage { 0% { background-position: 100% 0; } 40% { background-position: 0% 0; } 100% { background-position: 0% 0; } }
    .grand-titre { font-size: 24px; font-weight: 500; letter-spacing: -0.02em; line-height: 1.2; text-align: center; margin-bottom: 6px; }
    .test-micro { align-self: stretch; display: flex; align-items: center; gap: 12px; margin: 0; padding: 8px 16px 8px 8px; border-radius: 14px; background: var(--barre); color: var(--ardoise); }
    .bouton-micro { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 999px; color: var(--ardoise); transition: background .15s, color .15s; }
    .bouton-micro:hover { background: var(--barre-relief); color: var(--encre); }
    .test-micro.actif .bouton-micro { background: var(--pervenche); color: var(--pervenche-fonce); }
    /* Avant l'appel, le nom, le son et le micro à la même distance l'un de l'autre (30 nov. 2026, Jules) : l'écart de .milieu, sans marge en plus. */
    .avant-appel .segments { margin: 0; }
    .test-micro .rubans { flex: 1; min-width: 0; height: 32px; overflow: visible; }
    .rubans path { fill: none; stroke-width: 1.5; stroke-linecap: round; }
    .rubans path:nth-child(1) { stroke: var(--pervenche); opacity: .9; }
    .rubans path:nth-child(2) { stroke: var(--pervenche); opacity: .5; }
    .rubans path:nth-child(3) { stroke: var(--encre); opacity: .35; }
    .etat-test { display: inline-flex; align-items: center; gap: 5px; flex: none; font-size: 13px; color: var(--pervenche); white-space: nowrap; }
    .etat-test.ok { color: var(--pervenche); }
    .etat-test.refuse { color: var(--alerte); }
    .segments { align-self: center; display: inline-flex; gap: 2px; padding: 4px; margin-bottom: 4px; border-radius: 999px; background: var(--barre); }
    .segments button { height: 36px; padding: 0 16px; border-radius: 999px; font-size: 15px; color: var(--ardoise); transition: background .15s, color .15s; }
    .segments button.choisi { background: var(--barre-relief); color: var(--encre); }
    .segments button:not(.choisi):hover { color: var(--craie); }
    .client { position: relative; }
    .champ-client { display: flex; align-items: center; gap: 12px; height: 52px; padding: 0 16px; border-radius: 14px; border: 1px solid var(--bord-doux); color: var(--ardoise); cursor: text; transition: border-color .15s; }
    .champ-client:focus-within { border-color: var(--pervenche); }
    .champ-client svg { flex: none; }
    .saisie-client { flex: 1; min-width: 0; border: 0; outline: none; background: transparent; color: var(--encre); font: inherit; font-size: 15px; }
    .saisie-client::placeholder { color: var(--ardoise); }
    .suggestions { display: flex; flex-direction: column; gap: 2px; margin-top: 4px; }
    .suggestions:empty { display: none; }
    .suggestion { display: flex; justify-content: space-between; gap: 8px; padding: 8px 12px; border-radius: 10px; color: var(--craie); font-size: 13.5px; }
    .suggestion:hover { background: var(--relief); color: var(--encre); }
    .deja { color: var(--brume); font-size: 12.5px; white-space: nowrap; }

    /* Le champ de transcription : fixe, le texte à la suite, les derniers mots toujours visibles. */
    .transcription { height: 132px; overflow: hidden; padding: 14px 16px; border-radius: 14px; border: 1px solid var(--bord-doux); font-size: 15px; line-height: 1.45; color: var(--encre); }
    .transcription.courte { height: 76px; }
    .transcription.courte.moyenne { height: 160px; }
    .corps.pendant.plein { display: flex; }
    .transcription.grande { flex: 1; height: auto; min-height: 160px; }
    .outil.actif { background: var(--relief); color: var(--encre); }
    .voile-menu { position: absolute; inset: 0; z-index: 2; }
    .menu-type { position: absolute; top: 58px; left: 12px; right: 12px; z-index: 3; display: flex; flex-direction: column; gap: 6px; padding: 10px; border-radius: 18px; border: 1px solid var(--bord-doux); background: var(--fond); box-shadow: 0 18px 40px var(--ombre); transform-origin: top left; animation: deplie .18s cubic-bezier(.2, .8, .2, 1) both; }
    @keyframes deplie { from { opacity: 0; transform: translateY(-4px) scale(.98); } to { opacity: 1; transform: none; } }
    .titre-menu { display: flex; align-items: center; justify-content: space-between; margin: 0 2px 2px 6px; font-size: 12.5px; color: var(--ardoise); }
    .essai-menu { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: 999px; font-size: 13px; color: var(--craie); transition: background .15s, color .15s; }
    .essai-menu:hover { background: var(--barre-relief); color: var(--encre); }
    .lien-essai { display: inline-flex; align-items: center; justify-content: center; gap: 7px; align-self: center; height: 34px; margin: 4px auto 10px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--trait); font-size: 13.5px; color: var(--craie); transition: background .15s, color .15s; }
    .lien-essai:hover { background: var(--barre-relief); color: var(--encre); }
    .choix-menu { display: flex; align-items: center; gap: 14px; width: 100%; min-height: 48px; padding: 10px 14px; border-radius: 14px; background: var(--barre); text-align: left; transition: background-color .2s ease; }
    .choix-menu:hover { background: var(--barre-relief); }
    .choix-menu.choisi { background: var(--pervenche); }
    .icone-choix { flex: none; display: grid; place-items: center; width: 22px; color: var(--craie); }
    .textes-choix { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .nom-choix { font-size: 15px; font-weight: 500; color: var(--encre); }
    .aide-choix { font-size: 13px; line-height: 1.35; color: var(--ardoise); }
    .coche-choix { flex: none; display: grid; }
    .choix-menu.choisi .icone-choix, .choix-menu.choisi .nom-choix, .choix-menu.choisi .coche-choix { color: var(--pervenche-fonce); }
    .choix-menu.choisi .aide-choix { color: color-mix(in srgb, var(--pervenche-fonce) 78%, transparent); }
    /* L'arrivée du panneau : il glisse un peu de la droite en apparaissant. */
    .panneau.entre { animation: entrer .32s cubic-bezier(.2, .8, .2, 1) both; }
    @keyframes entrer { from { opacity: 0; transform: translateX(16px) scale(.985); } to { opacity: 1; transform: none; } }
    .accueil-extension { animation: fondu .25s ease-out both; }
    @keyframes fondu { from { opacity: 0; } to { opacity: 1; } }
    .aide.centre { text-align: center; margin: 4px 12px 0; }
    .ligne-projet { display: flex; flex-direction: column; gap: 2px; }
    .val-projet { min-width: 0; color: var(--encre); }
    .avis { flex: none; font-size: 13.5px; }
    .avis.bon { color: var(--menthe); }
    .avis.flou { color: var(--ambre); }
    .avis.non { color: var(--ardoise); }
    .ressenti-projet { font-size: 13.5px; line-height: 1.45; color: var(--craie); }
    .bloc-champ.projet { padding-top: 12px; border-top: 1px solid var(--trait); }
    .transcription .qui { color: var(--brume); }
    .transcription .en-cours { color: var(--ardoise); }
    .transcription .vide { color: var(--ardoise); }

    /* Les questions : une carte, des lignes titre + sous-titre, l'état à droite. */
    .tete-questions { display: flex; align-items: baseline; justify-content: space-between; margin-top: 10px; }
    .tete-questions h2 { font-size: 17px; font-weight: 600; letter-spacing: -0.01em; }
    .tete-questions .compte { font-size: 15px; color: var(--ardoise); }
    .lien { color: var(--pervenche); font-size: 15px; }
    .lien:hover { text-decoration: underline; text-underline-offset: 4px; }
    .lien.autres { display: block; margin: 12px auto 4px; font-size: 13.5px; }
    .carte-questions { margin: 0 -4px; padding: 6px; border-radius: 20px; background: var(--barre); }
    .ligne { border-radius: 14px; transition: background .6s; }
    .ligne.recente { background: var(--accent-voile); }
    .tete-ligne { display: flex; align-items: center; gap: 12px; width: 100%; padding: 10px 12px; border-radius: 14px; text-align: left; }
    .tete-ligne:hover { background: var(--relief); }
    .ligne.recente .tete-ligne:hover { background: transparent; }
    .textes-ligne { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
    .titre-ligne { font-size: 15.5px; font-weight: 500; color: var(--encre); }
    .sous-ligne { font-size: 13.5px; color: var(--ardoise); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sous-ligne.reponse { color: var(--craie); }
    .statut { flex: none; font-size: 14px; color: var(--ardoise); }
    .statut.rond { display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; border: 1.5px solid var(--brume); transition: background .2s ease, border-color .2s ease; }
    /* Le trait gris tant que la question attend (30 nov. 2026, Jules) ; plein, à l'accent, une fois cochée. */
    .statut.rond.coche { border-color: var(--pervenche); background: var(--pervenche); color: var(--pervenche-fonce); }
    .statut.flou { color: var(--ambre); }
    .statut.manque { color: var(--pervenche); }
    .detail { padding: 0 12px 12px; font-size: 13.5px; }
    .detail p { margin: 4px 0 0; }
    .question { color: var(--craie); }
    .relance { color: var(--ardoise); }
    .citation { color: var(--ardoise); font-style: italic; }
    .valeur-avant { color: var(--brume); font-size: 12.5px; }

    /* Pendant l'appel : le haut fixe, seule la carte des questions défile. */
    .haut { flex: none; padding: 0 20px; }
    .ligne-appel { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 2px 0 12px; }
    .ligne-appel.apres { flex: none; padding: 0 20px; }
    .nom-appel { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 15px; color: var(--craie); }
    .chrono { flex: none; display: inline-flex; align-items: center; gap: 10px; font-size: 15px; color: var(--encre); }
    .point-rec { display: inline-block; width: 9px; height: 9px; border-radius: 50%; background: var(--alerte); transition: box-shadow .15s; animation: clignote 1.6s ease-in-out infinite; }
    .point-rec.arrete { background: var(--brume); animation: none; }
    .rangee { display: flex; align-items: center; justify-content: center; gap: 8px; margin: 28px 12px 6px; font-size: 17px; color: var(--encre); text-align: center; }
    .rangee svg { color: var(--vert); flex: none; }
    .principal .point-rec { background: currentColor; animation: none; }
    @keyframes clignote { 50% { opacity: .45; } }
    .etat-son { min-height: 0; font-size: 12.5px; color: var(--ambre); margin: 6px 2px 0; }
    .etat-son:empty { display: none; }
    .corps.pendant { padding: 12px 20px 16px; }

    /* Le pied : un bouton à contour, un bouton plein. */
    .pied { flex: none; display: flex; gap: 10px; padding: 12px; border-top: 1px solid var(--trait); }
    .pied:empty { display: none; }
    .pied button { display: inline-flex; align-items: center; justify-content: center; gap: 10px; height: 42px; padding: 0 18px; border-radius: 999px; font-size: 15px; white-space: nowrap; min-width: 0; overflow: hidden; }
    .pied svg { flex: none; }
    .secondaire { flex: none; border: 1px solid var(--bord-doux); color: var(--encre); }
    .secondaire:hover:not(:disabled) { background: var(--relief); }
    .principal { flex: 1; background: var(--pervenche); color: var(--pervenche-fonce); }
    .principal:hover:not(:disabled) { filter: brightness(1.05); }

    /* Après l'appel : le chat. */
    .bouton-transcription { flex: none; height: 32px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--bord-doux); font-size: 13.5px; color: var(--craie); }
    .bouton-transcription:hover, .bouton-transcription.actif { border-color: var(--pervenche); color: var(--pervenche); }
    .corps.chat { padding: 4px 20px 16px; }
    .fil { display: flex; flex-direction: column; gap: 18px; }
    .msg { display: flex; gap: 12px; align-items: flex-start; animation: monte .3s ease-out both; }
    .rond { flex: none; width: 30px; height: 30px; border-radius: 50%; object-fit: cover; user-select: none; }
    .rond.etoile { padding: 4px; color: var(--encre); border-radius: 0; }
    .rond.klock { color: var(--encre); border-radius: 0; overflow: visible; }
    .msg-corps { flex: 1; min-width: 0; padding-top: 4px; }
    .dit { font-size: 15px; line-height: 1.55; color: var(--encre); white-space: pre-wrap; }
    .dit + .trait, .dit + .frise { margin-top: 10px; }
    .dit.ouverture { margin-top: 22px; }
    .dit.erreur { color: var(--alerte); }
    .dit.pense { color: transparent; background-image: linear-gradient(100deg, var(--brume) 35%, var(--encre) 50%, var(--brume) 65%); background-size: 260% 100%; -webkit-background-clip: text; background-clip: text; animation: raisonne 2s linear infinite; }
    .etoiles { display: flex; gap: 2px; margin: 8px 0 0; }
    .etoile { position: relative; width: 18px; height: 18px; color: var(--brume); }
    .etoile svg { display: block; width: 18px; height: 18px; }
    .etoile .pleine { position: absolute; inset: 0 auto 0 0; width: 0; overflow: hidden; color: var(--or); pointer-events: none; }
    .etoile .demi { position: absolute; top: 0; bottom: 0; width: 50%; border-radius: 0; }
    .etoile .demi.gauche { left: 0; }
    .etoile .demi.droite { right: 0; }
    .etoile .demi:focus-visible { outline: 1px solid var(--pervenche); outline-offset: 1px; }
    .envoye { display: flex; justify-content: flex-end; animation: monte .25s ease-out both; }
    .bulle { max-width: 85%; white-space: pre-wrap; border-radius: 18px; background: var(--barre); padding: 8px 14px; font-size: 15px; color: var(--encre); }
    @keyframes monte { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

    /* La frise de raisonnement (celle du mode appel) : un rond blanc coché par étape faite, un reflet sur l'étape en cours. */
    .frise { margin: 4px 0 6px; }
    .etape { display: flex; align-items: stretch; gap: 10px; font-size: 13.5px; }
    .rail { display: flex; flex-direction: column; align-items: center; width: 18px; flex: none; }
    .coche { display: grid; place-items: center; width: 18px; height: 18px; flex: none; border-radius: 50%; background: var(--encre); color: var(--fond); animation: coche .3s cubic-bezier(.3, 1.4, .5, 1) both; }
    .point-ici { width: 18px; height: 18px; flex: none; border-radius: 50%; border: 1.5px solid var(--bord-vif); }
    .lien-rail { width: 1px; flex: 1; min-height: 10px; margin: 3px 0; background: var(--bord-vif); }
    .etape .libelle { padding-bottom: 10px; line-height: 18px; color: var(--encre); }
    .etape.ici .libelle { color: transparent; background-image: linear-gradient(100deg, var(--brume) 35%, var(--encre) 50%, var(--brume) 65%); background-size: 260% 100%; background-position: 100% 0; -webkit-background-clip: text; background-clip: text; animation: raisonne 2s linear infinite; }
    @keyframes raisonne { from { background-position: 100% 0; } to { background-position: -60% 0; } }
    .replie { display: inline-flex; align-items: center; gap: 4px; margin-bottom: 10px; font-size: 13.5px; color: var(--brume); }
    .replie:hover { color: var(--craie); }
    .replie[aria-expanded="true"] svg { transform: rotate(180deg); }
    .pilules { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
    .pilule { height: 32px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--bord-doux); font-size: 13.5px; color: var(--craie); }
    .pilule:hover { border-color: var(--ardoise); color: var(--encre); }

    /* Les actions : un trait à gauche et le moment, puis une carte d'étapes (libellé, œil, interrupteur). */
    .trait { display: flex; align-items: center; height: 34px; }
    .barre-trait { width: 1px; height: 100%; margin-left: 22px; background: var(--bord-doux); }
    .moment { margin-left: 12px; font-size: 12.5px; color: var(--craie); }
    .carte-etapes { padding: 4px 8px 4px 16px; border-radius: 18px; border: 1px solid var(--bord-doux); animation: monte .3s ease-out both; }
    .etape-action { display: flex; align-items: center; gap: 4px; min-height: 44px; }
    .libelle-action { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; transition: opacity .15s; }
    .nom-action { font-size: 15px; color: var(--encre); }
    .detail-action { font-size: 12.5px; color: var(--ardoise); }
    .etape-action.off .libelle-action { opacity: .4; }
    .etape-action.off .nom-action { text-decoration: line-through; }
    .oeil { flex: none; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%; color: var(--ardoise); }
    .oeil:hover { background: var(--relief); color: var(--encre); }
    .interrupteur { flex: none; position: relative; width: 38px; height: 22px; margin: 0 2px 0 4px; border-radius: 999px; background: var(--bord-vif); transition: background .15s; }
    .interrupteur > span { position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: var(--ardoise); transition: left .15s, background .15s; }
    .interrupteur.on { background: var(--pervenche); }
    .interrupteur.on > span { left: 19px; background: var(--pervenche-fonce); }
    .place-interrupteur { flex: none; width: 44px; }

    /* La fiche sous les actions. */
    .carte-fiche { display: flex; flex-direction: column; gap: 10px; width: 100%; margin-top: 14px; padding: 14px 16px; border-radius: 18px; background: var(--barre); text-align: left; transition: background .15s; }
    .carte-fiche:hover { background: var(--barre-relief); }
    .tete-fiche { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
    .nom-fiche { font-size: 15.5px; font-weight: 500; color: var(--encre); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .genre-fiche { flex: none; font-size: 12.5px; color: var(--ardoise); }
    .resume-fiche { font-size: 13.5px; line-height: 1.5; color: var(--craie); }
    .grille-fiche, .tableau { display: flex; flex-direction: column; gap: 6px; }
    .ligne-fiche, .ligne-tableau { display: flex; justify-content: space-between; gap: 12px; font-size: 13.5px; }
    .cle-fiche { flex: none; color: var(--ardoise); }
    .val-fiche { min-width: 0; text-align: right; color: var(--encre); }
    .tableau { margin: 6px 0 4px; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--bord-doux); }
    .manque-fiche { font-size: 13.5px; color: var(--ardoise); }
    .ligne-valider { display: flex; justify-content: flex-end; margin-top: 12px; }
    .valider { display: inline-flex; align-items: center; height: 36px; padding: 0 16px; border-radius: 999px; background: var(--pervenche); color: var(--pervenche-fonce); font-size: 13.5px; white-space: nowrap; }
    .valider:hover:not(:disabled) { filter: brightness(1.05); }

    /* La saisie du chat, et Valider épinglé au-dessus. */
    .bas-chat { flex: none; padding: 0 12px 12px; }
    .epingle { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 0 4px 10px; animation: monte .3s ease-out both; }
    .noms-etapes { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; color: var(--ardoise); }
    .saisie-chat { border-radius: 22px; border: 1px solid var(--trait); background: var(--barre); padding: 10px 8px 8px 16px; }
    .zone-chat { display: block; width: 100%; max-height: 140px; resize: none; overflow-y: auto; border: 0; outline: none; background: transparent; color: var(--encre); font: inherit; font-size: 15px; padding: 2px 6px 2px 0; }
    .zone-chat::placeholder { color: var(--brume); }
    .gestes-chat { display: flex; justify-content: flex-end; gap: 6px; margin-top: 4px; }
    .rond-geste { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; color: var(--craie); }
    .rond-geste:hover:not(:disabled) { background: var(--relief); color: var(--encre); }
    .rond-geste.actif { background: var(--alerte); color: var(--fond); }
    .rond-geste.envoi { background: var(--barre-relief); color: var(--encre); }

    /* L'œil : le détail d'une étape, par-dessus le panneau. */
    .fenetre-detail { position: absolute; inset: 0; z-index: 2; display: flex; flex-direction: column; background: var(--fond); animation: monte .2s ease-out both; }
    .tete-detail { flex: none; display: flex; align-items: center; gap: 8px; height: 60px; padding: 0 12px 0 16px; border-bottom: 1px solid var(--trait); }
    .onglets { flex: 1; min-width: 0; display: flex; gap: 2px; overflow-x: auto; scrollbar-width: none; }
    .onglet { flex: none; height: 30px; padding: 0 12px; border-radius: 8px; font-size: 13.5px; color: var(--craie); }
    .onglet:hover { background: var(--relief); color: var(--encre); }
    .onglet.actif { background: var(--barre-relief); color: var(--encre); }
    .onglet.barre { color: var(--brume); text-decoration: line-through; }
    .corps-detail { flex: 1; min-height: 0; overflow-y: auto; padding: 16px 20px; display: flex; flex-direction: column; gap: 14px; }
    .bloc-champ { display: flex; flex-direction: column; gap: 6px; }
    .etiquette { font-size: 12.5px; color: var(--ardoise); }
    .aide-champ { font-size: 12.5px; color: var(--brume); }
    .champ { width: 100%; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--bord-doux); background: transparent; color: var(--encre); font: inherit; font-size: 14px; outline: none; }
    .champ:focus { border-color: var(--pervenche); }
    textarea.champ { resize: none; line-height: 1.55; }
    select.champ { appearance: auto; background: var(--fond); }
    input[type="date"].champ { color-scheme: dark; }
    .champ-fiche { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }
    .champ-fiche.vide .etiquette { color: var(--brume); }
    .champ-fiche .citation { font-size: 12.5px; }
    .resume { font-size: 14px; line-height: 1.55; color: var(--craie); white-space: pre-wrap; }
    .a-completer { font-size: 14px; color: var(--encre); }
    .puces { margin: 0; padding-left: 18px; font-size: 14px; line-height: 1.6; color: var(--encre); }

    .transcription-entiere { display: flex; flex-direction: column; gap: 8px; font-size: 14px; line-height: 1.55; color: var(--craie); }
    .transcription-entiere .qui { color: var(--brume); }
    .titre-transcription { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; width: 100%; padding: 0; border: 0; background: none; text-align: left; cursor: pointer; }
    .titre-transcription:hover .aide-champ { color: var(--encre); }
    .bloc-champ .transcription-entiere { max-height: 420px; overflow-y: auto; padding-right: 6px; font-size: 13.5px; }
    .pied-fiche { font-size: 12.5px; color: var(--brume); }

    /* « Tout est complété » : blanc et gris, le titre traversé d'un reflet, chaque ligne cochée à 0,3 s d'écart. */
    .corps.recu { display: flex; }
    .tout { margin: auto 0; width: 100%; padding: 28px 24px 32px; display: flex; flex-direction: column; align-items: center; }
    .reflet { font-size: 30px; line-height: 1.15; letter-spacing: -0.02em; text-align: center; color: transparent; background-image: linear-gradient(100deg, var(--encre) 0%, var(--encre) 40%, var(--pervenche) 50%, rgb(var(--encre-rgb) / .28) 60%, rgb(var(--encre-rgb) / .28) 100%); background-size: 300% 100%; background-position: 100% 0; -webkit-background-clip: text; background-clip: text; animation: reflet 1.2s ease-in-out .3s forwards; }
    @keyframes reflet { from { background-position: 100% 0; } to { background-position: 0% 0; } }
    .phrase { margin-top: 10px; font-size: 15px; color: var(--ardoise); text-align: center; }
    .lignes-recu { width: 100%; margin-top: 28px; border-top: 1px solid var(--trait); }
    .ligne-recu { display: flex; align-items: flex-start; gap: 14px; padding: 14px 0; border-bottom: 1px solid var(--trait); }
    .cercle { position: relative; flex: none; width: 24px; height: 24px; margin-top: 1px; border-radius: 50%; border: 1px solid rgb(var(--encre-rgb) / .25); }
    .coche-recu { position: absolute; inset: -1px; display: grid; place-items: center; border-radius: 50%; background: var(--encre); color: var(--fond); opacity: 0; animation: coche .3s cubic-bezier(.3, 1.4, .5, 1) both; }
    .coche-recu.echec { background: var(--alerte); }
    .coche-recu.neutre { background: var(--brume); }
    .textes-recu { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
    .nom-recu { font-size: 15.5px; }
    .resultat { font-size: 13.5px; color: var(--ardoise); }
    .resultat.echec { color: var(--alerte); }
    .bouton-blanc { margin-top: 28px; height: 48px; padding: 0 36px; border-radius: 999px; background: var(--encre); color: var(--fond); font-size: 16px; }
    .bouton-blanc:hover { opacity: .9; }
    @keyframes coche { from { opacity: 0; transform: scale(.4); } to { opacity: 1; transform: scale(1); } }
    @keyframes blanchit { from { color: rgb(var(--encre-rgb) / .4); } to { color: var(--encre); } }
    .blanchit { color: rgb(var(--encre-rgb) / .4); animation: blanchit .35s ease-out both; }
    .monte { opacity: 0; animation: monte .5s ease-out both; }

    .pastille { position: fixed; display: inline-flex; align-items: center; gap: 8px; height: 38px; padding: 0 16px; border-radius: 999px; background: var(--fond); border: 1px solid var(--bord-doux); box-shadow: 0 12px 30px rgb(0 0 0 / .45); font-size: 13.5px; color: var(--encre); }
    @media (prefers-reduced-motion: reduce) {
      .msg, .envoye, .carte-etapes, .monte, .fenetre-detail, .panneau.entre, .menu-type, .accueil-extension { animation: none; opacity: 1; }
      .reflet, .balayage { animation: none; background-position: 0% 0; }
      .coche-recu, .coche { animation: none; opacity: 1; }
      .blanchit { animation: none; color: var(--encre); }
      .etape.ici .libelle, .dit.pense { animation: none; color: var(--brume); background-image: none; }
    }
  `;
})();
