// Le son de la visio, pris dans la page même (28 nov. 2026, mode visio de Paul). Chargé dans le monde de la page de
// Google Meet ou Teams dès son ouverture, il ne fait que retenir les connexions de la visio (RTCPeerConnection) et le
// micro ouvert par la page ; il ne capte rien tant que le panneau ne le lui demande pas (« Démarrer l'enregistrement »).
// Alors il prend :
//   - la voix du client : les pistes audio reçues par la visio (et, à défaut, celles que la page joue) ;
//   - la voix de Paul : la piste que la visio envoie (coupée quand Paul coupe son micro), sinon son micro.
// Chaque voix est ramenée à 16 kHz en PCM 16 bits et passée au panneau (visio.js) par paquets de 100 ms. Les deux voix
// restent séparées : on sait qui a dit quoi sans le deviner. Ni la capture d'onglet de Chrome ni le partage d'écran :
// ce moyen-là marche aussi dans Firefox et Safari. Les pistes sont relues toutes les deux secondes (un participant
// arrive, Paul change de micro).
(() => {
  // Le protocole avec le panneau (30 nov. 2026) : une extension rechargée laisse son ancien script dans une page déjà
  // ouverte (il ne se décharge qu'avec la page) ; un ancien script ne connaît pas les nouveaux ordres (le test du micro).
  // Chaque version du protocole s'installe à part et n'écoute que les ordres de sa version : l'ancien se tait.
  // À monter, ici et dans visio.js, quand un ordre change.
  const PROTOCOLE = 3;
  if (window[`__klockaVisio${PROTOCOLE}`]) return;
  window[`__klockaVisio${PROTOCOLE}`] = true;

  const connexions = new Set();
  const micros = new Set();
  const Natif = window.RTCPeerConnection;
  if (Natif) {
    const Garde = new Proxy(Natif, {
      construct(cible, args, nouvelle) {
        const pc = Reflect.construct(cible, args, nouvelle);
        connexions.add(pc);
        return pc;
      },
    });
    window.RTCPeerConnection = Garde;
    if (window.webkitRTCPeerConnection === Natif) window.webkitRTCPeerConnection = Garde;
  }
  const md = navigator.mediaDevices;
  if (md?.getUserMedia) {
    const natif = md.getUserMedia.bind(md);
    md.getUserMedia = async (c) => {
      const flux = await natif(c);
      for (const t of flux.getAudioTracks()) micros.add(t);
      return flux;
    };
    md.__klockaNatif = natif;
  }

  /** Pure : des échantillons (-1..1) ramenés à 16 kHz, en PCM 16 bits (le même calcul que la dictée de Klocka). */
  function versPcm16(e, de, vers = 16000) {
    const pas = de / vers;
    const n = Math.floor(e.length / pas);
    const s = new Int16Array(n);
    for (let i = 0; i < n; i += 1) {
      const a = Math.floor(i * pas);
      const b = Math.min(e.length, Math.max(a + 1, Math.floor((i + 1) * pas)));
      let somme = 0;
      for (let k = a; k < b; k += 1) somme += e[k];
      const v = Math.max(-1, Math.min(1, somme / (b - a)));
      s[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
    }
    return s;
  }

  const vivante = (t) => t && t.kind === "audio" && t.readyState === "live";
  const dire = (m) => window.postMessage({ klocka: "visio-page", ...m }, location.origin);

  let ctx = null;
  let bus = {};
  const branches = new Map(); // id de piste -> { source, piste, qui, lecteur }
  let releve = null;
  let micPropre = null;

  function nouveauBus(qui) {
    const entree = ctx.createGain();
    const noeud = ctx.createScriptProcessor(4096, 1, 1);
    const muet = ctx.createGain();
    muet.gain.value = 0;
    let tampon = [];
    let taille = 0;
    let niveau = 0;
    // Le taux pris à la création : un dernier morceau peut arriver après l'arrêt, quand le contexte est déjà fermé.
    const taux = ctx.sampleRate;
    noeud.onaudioprocess = (e) => {
      const d = e.inputBuffer.getChannelData(0);
      let somme = 0;
      for (let i = 0; i < d.length; i += 1) somme += d[i] * d[i];
      niveau = Math.max(niveau * 0.6, Math.min(1, Math.sqrt(somme / d.length) * 7));
      const pcm = versPcm16(d, taux);
      tampon.push(pcm); taille += pcm.length;
      if (taille >= 1600) {
        const paquet = new Int16Array(taille);
        let o = 0;
        for (const p of tampon) { paquet.set(p, o); o += p.length; }
        tampon = []; taille = 0;
        // En texte (base64) : Firefox filtre ce qui passe de la page au script de l'extension, un tampon binaire peut
        // y rester bloqué ; une chaîne passe partout.
        const oct = new Uint8Array(paquet.buffer);
        let b = "";
        for (let i = 0; i < oct.length; i += 0x8000) b += String.fromCharCode.apply(null, oct.subarray(i, i + 0x8000));
        window.postMessage({ klocka: "visio-page", quoi: "son", qui, niveau, b64: btoa(b) }, location.origin);
      }
    };
    entree.connect(noeud);
    noeud.connect(muet);
    muet.connect(ctx.destination);
    return { entree, noeud };
  }

  function brancher(piste, qui) {
    if (!vivante(piste) || branches.has(piste.id)) return;
    const flux = new MediaStream([piste]);
    const source = ctx.createMediaStreamSource(flux);
    source.connect(bus[qui].entree);
    // Chrome ne fait entendre une piste reçue au Web Audio que si un lecteur la tient aussi : un lecteur muet.
    let lecteur = null;
    if (qui === "client") {
      try { lecteur = new Audio(); lecteur.muted = true; lecteur.srcObject = flux; lecteur.play().catch(() => {}); } catch { lecteur = null; }
    }
    branches.set(piste.id, { source, piste, qui, lecteur });
  }

  function debrancher(id) {
    const b = branches.get(id);
    if (!b) return;
    try { b.source.disconnect(); } catch { /* déjà fait */ }
    if (b.lecteur) { b.lecteur.srcObject = null; }
    branches.delete(id);
  }

  /** Les pistes du moment : reçues (le client), envoyées (Paul). */
  async function relever(voix) {
    for (const pc of [...connexions]) if (pc.signalingState === "closed") connexions.delete(pc);
    const envoyees = new Map();
    const recues = new Map();
    for (const pc of connexions) {
      try { for (const s of pc.getSenders()) if (vivante(s.track)) envoyees.set(s.track.id, s.track); } catch { /* fermée */ }
      try { for (const r of pc.getReceivers()) if (vivante(r.track)) recues.set(r.track.id, r.track); } catch { /* fermée */ }
    }
    if (voix.includes("client") && !recues.size) {
      // À défaut : ce que la page joue (les lecteurs de la visio), hors son propre micro.
      for (const m of document.querySelectorAll("audio, video")) {
        const f = m.srcObject;
        if (!(f instanceof MediaStream)) continue;
        for (const t of f.getAudioTracks()) if (vivante(t) && !micros.has(t) && !envoyees.has(t.id)) recues.set(t.id, t);
      }
    }
    let pour = envoyees;
    if (voix.includes("paul") && !envoyees.size) {
      pour = new Map([...micros].filter(vivante).map((t) => [t.id, t]));
      if (!pour.size) {
        // La page n'a pas encore ouvert de micro (ou il a été ouvert avant l'extension) : le nôtre, avec la même permission.
        if (!micPropre && md?.__klockaNatif) {
          micPropre = await md.__klockaNatif({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => null);
        }
        for (const t of micPropre?.getAudioTracks() || []) if (vivante(t)) pour.set(t.id, t);
      }
    }
    // Une seule source par voix à la fois : la piste envoyée remplace le micro dès qu'elle existe (sinon la voix de Paul
    // arriverait deux fois, en écho, et la transcription se brouillerait).
    for (const [id, b] of [...branches]) {
      if (!vivante(b.piste) || (b.qui === "paul" && !pour.has(id)) || (b.qui === "client" && !recues.has(id))) debrancher(id);
    }
    if (micPropre && envoyees.size) { for (const t of micPropre.getTracks()) t.stop(); micPropre = null; }
    if (voix.includes("paul")) for (const [, t] of pour) brancher(t, "paul");
    if (voix.includes("client")) for (const [, t] of recues) brancher(t, "client");
    const compte = (qui) => [...branches.values()].filter((b) => b.qui === qui).length;
    // Les connexions encore ouvertes (14 déc. 2026) : à zéro, la visio est quittée, l'enregistrement simple se range.
    const ouvertes = [...connexions].filter((pc) => pc.connectionState !== "closed" && pc.connectionState !== "failed").length;
    dire({ quoi: "pistes", paul: compte("paul"), client: compte("client"), connexions: ouvertes });
  }

  async function demarrer(voix) {
    if (voix.includes("salle")) { await micro("salle", { brut: true }); return; }
    arreter();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) { dire({ quoi: "erreur", message: "Ce navigateur ne lit pas le son de la page." }); return; }
    ctx = new Ctx();
    await ctx.resume().catch(() => {});
    bus = Object.fromEntries(voix.map((q) => [q, nouveauBus(q)]));
    await relever(voix);
    releve = setInterval(() => relever(voix).catch(() => {}), 2000);
    dire({ quoi: "demarre" });
  }

  /**
   * Le micro seul, sur une voix à part : la dictée du ressenti après l'appel (« ressenti »), ou le mode haut-parleur
   * pendant l'appel (« salle », 28 nov. 2026, Jules : « il faut que ça prenne le micro, mais du son, comme un
   * haut-parleur ; Paul fera les calls sans écouteurs »). En haut-parleur, le micro est pris BRUT : sans annulation
   * d'écho (qui effacerait justement la voix du client sortie des haut-parleurs), sans réduction de bruit ni gain
   * automatique. Il entend toute la pièce : Paul, et le client par les haut-parleurs.
   */
  async function micro(qui, { brut = false } = {}) {
    arreter();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const natif = md?.__klockaNatif;
    if (!Ctx || !natif) { dire({ quoi: "erreur", message: "Micro indisponible." }); return; }
    const reglage = brut ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false } : { echoCancellation: true, noiseSuppression: true };
    // Le test du micro dit chaque étape au panneau (30 nov. 2026, Jules : « ça marche toujours pas ») : la demande du
    // micro, son refus et pourquoi, un son de page resté bloqué ; le panneau en fait une phrase.
    if (qui === "test") dire({ quoi: "test-etape", etape: "micro" });
    let refus = null;
    micPropre = await natif({ audio: reglage }).catch((x) => { refus = x?.name || String(x); return null; });
    if (!micPropre) { dire(qui === "test" ? { quoi: "test", ok: false, raison: refus } : { quoi: "erreur", message: "Le micro est refusé à la page." }); return; }
    ctx = new Ctx();
    await ctx.resume().catch(() => {});
    if (qui === "test") dire({ quoi: "test-etape", etape: "son", etat: ctx.state, pistes: micPropre.getAudioTracks().map((t) => `${t.label || "micro"}:${t.readyState}${t.muted ? ":muet" : ""}`).join(", ") });
    bus = { [qui]: nouveauBus(qui) };
    const t = micPropre.getAudioTracks()[0];
    const source = ctx.createMediaStreamSource(new MediaStream([t]));
    source.connect(bus[qui].entree);
    branches.set(t.id, { source, piste: t, qui, lecteur: null });
    dire({ quoi: "pistes", paul: 0, client: 0, salle: 1 });
    dire({ quoi: "demarre" });
  }
  const dicter = () => micro("ressenti");
  // Le test du micro avant l'appel (30 nov. 2026, Jules) : le niveau seul, montré dans le panneau ; rien n'est transcrit.
  const tester = (brut) => micro("test", { brut });

  function arreter() {
    clearInterval(releve);
    releve = null;
    for (const id of [...branches.keys()]) debrancher(id);
    for (const b of Object.values(bus)) { try { b.noeud.disconnect(); b.entree.disconnect(); } catch { /* déjà fait */ } }
    bus = {};
    if (micPropre) { for (const t of micPropre.getTracks()) t.stop(); micPropre = null; }
    if (ctx) { ctx.close().catch(() => {}); ctx = null; }
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.klocka !== `visio-ordre-${PROTOCOLE}`) return;
    const { ordre, voix } = e.data;
    if (ordre === "demarrer") demarrer(Array.isArray(voix) && voix.length ? voix : ["paul", "client"]).catch((x) => dire({ quoi: "erreur", message: String(x?.message || x) }));
    else if (ordre === "dicter") dicter().catch((x) => dire({ quoi: "erreur", message: String(x?.message || x) }));
    else if (ordre === "tester") tester(!!e.data.brut).catch(() => dire({ quoi: "test", ok: false }));
    else if (ordre === "arreter") { arreter(); dire({ quoi: "arrete" }); }
  });
})();
