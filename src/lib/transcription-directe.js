// La transcription en temps réel pendant l'appel, côté navigateur (15 nov. 2026, Jules : « délai très faible, sur tous
// les navigateurs ») : le son du micro est lu en continu (Web Audio, présent sur Chrome, Firefox et Safari), ramené à
// 16 kHz en PCM 16 bits, et envoyé par paquets de 100 ms au relais du serveur (server/ecoute-temps-reel.js), qui le
// passe à Voxtral temps réel. Les mots reviennent au fil de la parole. Le même flux de micro que l'enregistrement : rien
// ne se dispute le micro.

// Les noms propres corrigés à chaque mot reçu (15 nov. 2026, Jules : « Coralie Guillaud, Klocka, Jules Barthomeuf ») :
// les mêmes règles que la transcription par morceaux et la dictée (server/klocka-nom.js).
import { corrigerKlocka } from "../../server/klocka-nom.js";

/** Pure : ramène des échantillons (-1..1) d'une fréquence à 16 kHz, en PCM 16 bits. */
export function versPcm16(echantillons, de, vers = 16000) {
  const pas = de / vers;
  const n = Math.floor(echantillons.length / pas);
  const sortie = new Int16Array(n);
  for (let i = 0; i < n; i += 1) {
    const a = Math.floor(i * pas);
    const b = Math.min(echantillons.length, Math.max(a + 1, Math.floor((i + 1) * pas)));
    let somme = 0;
    for (let k = a; k < b; k += 1) somme += echantillons[k];
    const v = Math.max(-1, Math.min(1, somme / (b - a)));
    sortie[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return sortie;
}

/** Pure : le texte reçu, en phrases finies et le bout de phrase en cours. */
export function enPhrases(texte) {
  const t = String(texte || "").replace(/\s+/g, " ").trimStart();
  const phrases = [];
  const re = /[^.!?…]*[.!?…]+["»”)]?\s*/g;
  let x;
  let fin = 0;
  while ((x = re.exec(t))) { if (!x[0]) break; phrases.push(x[0].trim()); fin = re.lastIndex; }
  return { phrases: phrases.filter(Boolean), enCours: t.slice(fin).trim() };
}

// --- La connexion préchauffée (28 nov. 2026, Jules : « que le premier mot ne mette pas 2 à 3 secondes ; quand la souris se
// rapproche du micro, ça ouvre Mistral ») : la connexion au relais (et la session Mistral derrière) s'ouvre à l'approche ;
// le clic la reprend, déjà prête. Sans clic dans les 25 secondes, elle se referme. Le micro, lui, ne s'ouvre qu'au clic.
const urlEcoute = () => `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}/api/prospection/ecoute`;
const DUREE_CHAUD_MS = 25000;
let chaud = null; // { ws, pret, erreur, minuterie }

/** Ouvre (ou garde ouverte) une connexion prête pour la prochaine transcription. */
export function prechauffer() {
  if (typeof window === "undefined" || typeof WebSocket === "undefined") return;
  if (chaud && chaud.ws.readyState <= WebSocket.OPEN && !chaud.erreur) {
    clearTimeout(chaud.minuterie);
    chaud.minuterie = setTimeout(eteindre, DUREE_CHAUD_MS);
    return;
  }
  const ws = new WebSocket(urlEcoute());
  ws.binaryType = "arraybuffer";
  const c = { ws, pret: false, erreur: null, minuterie: null };
  ws.onmessage = (e) => {
    try { const m = JSON.parse(e.data); if (m.type === "pret") c.pret = true; else if (m.type === "erreur") c.erreur = m.message || "erreur"; } catch { /* rien */ }
  };
  ws.onerror = () => { c.erreur = "connexion"; };
  ws.onclose = () => { c.erreur = c.erreur || "fermée"; if (chaud === c) chaud = null; };
  c.minuterie = setTimeout(eteindre, DUREE_CHAUD_MS);
  chaud = c;
}
function eteindre() {
  const c = chaud;
  chaud = null;
  if (c) try { c.ws.close(); } catch { /* déjà fermée */ }
}
/** La connexion préchauffée, si elle est encore bonne ; elle n'est plus disponible pour une autre. */
function prendreChaud() {
  const c = chaud;
  if (!c || c.erreur || c.ws.readyState > WebSocket.OPEN) return null;
  chaud = null;
  clearTimeout(c.minuterie);
  return c;
}

/**
 * Ouvre la transcription en temps réel sur un flux de micro déjà ouvert. `onTexte(texteComplet)` à chaque mot reçu ;
 * `onEtat("pret" | "erreur", message?)`. Rend { arreter } : arreter() clôt et rend une promesse du texte final
 * (au plus trois secondes d'attente).
 */
// `ctx` : un contexte audio déjà ouvert au clic (iOS laisse muet un contexte créé après une attente) ; `onNiveau(0..1)` :
// le niveau de la voix, pour l'onde de la dictée (28 nov. 2026).
// `garderCtx` : le contexte audio est partagé (la dictée le garde d'une fois à l'autre) : on le met en pause, on ne le ferme pas.
export function ouvrirTranscriptionDirecte(flux, { onTexte = () => {}, onEtat = () => {}, ctx: ctxOuvert = null, onNiveau = null, garderCtx = false } = {}) {
  const Ctx = typeof window !== "undefined" ? window.AudioContext || window.webkitAudioContext : null;
  if (!Ctx || typeof WebSocket === "undefined") { onEtat("erreur", "Navigateur sans Web Audio"); return null; }
  const c = prendreChaud();
  const ws = c?.ws || new WebSocket(urlEcoute());
  ws.binaryType = "arraybuffer";
  let texte = "";
  let ferme = false;
  let finRecue = null;
  const finale = new Promise((ok) => { finRecue = ok; });
  ws.onmessage = (e) => {
    let m;
    try { m = JSON.parse(e.data); } catch { return; }
    if (m.type === "pret") onEtat("pret");
    else if (m.type === "delta") { texte += m.texte || ""; onTexte(corrigerKlocka(texte)); }
    else if (m.type === "fin") { if (m.texte) texte = m.texte; onTexte(corrigerKlocka(texte)); finRecue(corrigerKlocka(texte)); }
    else if (m.type === "erreur") onEtat("erreur", m.message);
  };
  ws.onerror = () => onEtat("erreur", "Connexion à la transcription perdue");
  // Préchauffée : déjà ouverte, et peut-être déjà prête.
  if (c?.pret) setTimeout(() => onEtat("pret"), 0);
  ws.onclose = () => { finRecue(corrigerKlocka(texte)); if (!ferme) onEtat("erreur", "Connexion à la transcription fermée"); };

  const ctx = ctxOuvert || new Ctx();
  ctx.resume?.().catch?.(() => {});
  const source = ctx.createMediaStreamSource(flux);
  // Des paquets courts (28 nov. 2026, Jules : « encore réduire ») : le micro lu toutes les 21 ms (1 024 échantillons à
  // 48 kHz) au lieu de 85 ms, et le son envoyé toutes les 30 ms au lieu de 100 ms ; le premier mot part plus tôt.
  const noeud = ctx.createScriptProcessor(1024, 1, 1);
  const muet = ctx.createGain();
  muet.gain.value = 0;
  let tampon = [];
  let taille = 0;
  // Le son capté avant que la connexion soit ouverte n'est plus perdu (28 nov. 2026, Jules : « on clique sur le micro, on
  // dit une phrase, elle n'est pas captée ») : il attend, quinze secondes au plus, et part à l'ouverture ; le relais le
  // garde à son tour jusqu'à ce que Mistral soit prêt.
  const avant = [];
  ws.onopen = () => { for (const b of avant.splice(0)) ws.send(b); };
  noeud.onaudioprocess = (e) => {
    const canal = e.inputBuffer.getChannelData(0);
    if (onNiveau) {
      let somme = 0;
      for (let i = 0; i < canal.length; i += 1) somme += canal[i] * canal[i];
      onNiveau(Math.min(1, Math.sqrt(somme / canal.length) * 7));
    }
    if (ferme || ws.readyState > WebSocket.OPEN) return;
    const pcm = versPcm16(canal, ctx.sampleRate);
    tampon.push(pcm); taille += pcm.length;
    if (taille >= 480) {
      const paquet = new Int16Array(taille);
      let o = 0;
      for (const p of tampon) { paquet.set(p, o); o += p.length; }
      tampon = []; taille = 0;
      if (ws.readyState === WebSocket.OPEN) ws.send(paquet.buffer);
      else if (avant.length < 500) avant.push(paquet.buffer);
    }
  };
  source.connect(noeud);
  noeud.connect(muet);
  muet.connect(ctx.destination);

  const arreter = () => {
    if (ferme) return finale;
    ferme = true;
    try { noeud.disconnect(); source.disconnect(); if (garderCtx) ctx.suspend?.(); else ctx.close(); } catch { /* déjà fermé */ }
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: "fin" }));
    const delai = new Promise((ok) => setTimeout(() => ok(corrigerKlocka(texte)), 3000));
    return Promise.race([finale, delai]).then((t) => { try { ws.close(); } catch { /* déjà fermée */ } return t; });
  };
  // Tout fermer sans attendre la fin (un repli vers une autre dictée).
  const fermer = () => {
    ferme = true;
    try { noeud.disconnect(); source.disconnect(); if (garderCtx) ctx.suspend?.(); else ctx.close(); } catch { /* déjà fermé */ }
    try { ws.close(); } catch { /* déjà fermée */ }
  };
  return { arreter, fermer, texte: () => corrigerKlocka(texte) };
}
