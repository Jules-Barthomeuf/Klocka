// Le point de travail, côté extension (17 déc. 2026, Jules seul) : toutes les 5 secondes et à chaque changement
// (onglet, fenêtre, app du Mac, clavier immobile), on regarde ce qui est devant lui, on colore l'icône (vert : travail,
// rouge : distraction ou pause, gris : mode coupé) et on ajoute le temps au bon compteur. Une distraction confirmée
// envoie une notification. Tout reste dans le stockage de l'extension : rien ne part sur un serveur.
import { avancer, classer, cleDuJour, lireContexte, jourVide, INACTIF_SECONDES, SITES_DEFAUT, APPS_DEFAUT, DISTRACTION_MIN_MS } from "./presence.js";

const api = globalThis.browser ?? globalThis.chrome;
const HOTE = "immo.klocka.presence";
export const CLE_JOUR = (cle) => `presence_j:${cle}`;

// Le programme du Mac (hote/) : l'app au premier plan. Sans lui, hors du navigateur, on ne sait pas laquelle.
let port = null;
let appMac = null;
let hoteVu = 0;
const hoteActif = () => !!port && Date.now() - hoteVu < 15_000;

function relier() {
  if (port || !api.runtime.connectNative) return;
  try {
    port = api.runtime.connectNative(HOTE);
    port.onMessage.addListener((m) => {
      const change = (m?.app ?? null) !== appMac;
      appMac = m?.app ?? null;
      hoteVu = Date.now();
      if (change) evaluer();
    });
    port.onDisconnect.addListener(() => { port = null; appMac = null; hoteVu = 0; });
  } catch {
    port = null;
  }
}

// Le nom du navigateur tel que macOS l'affiche (Firefox seul le donne) : sert à savoir si l'app devant est celle-ci.
let nomNavigateur = null;
api.runtime.getBrowserInfo?.().then((i) => { nomNavigateur = i?.name || null; }).catch(() => {});

async function devant() {
  const fen = await api.windows.getLastFocused().catch(() => null);
  let navigateurDevant = !!fen?.focused;
  if (hoteActif() && appMac) {
    if (nomNavigateur) navigateurDevant = appMac.toLowerCase().includes(nomNavigateur.toLowerCase());
  }
  if (navigateurDevant && fen) {
    const [onglet] = await api.tabs.query({ active: true, windowId: fen.id }).catch(() => []);
    return { url: onglet?.url ?? "" };
  }
  return { app: hoteActif() ? appMac : null };
}

const COULEURS = { travail: "#21c063", distraction: "#e8746a", pause: "#e8746a", off: "#808280" };
const TITRES = { travail: "Au travail", distraction: "Distraction", pause: "En pause", off: "Mode coupé" };

function dessiner(etat, quoi) {
  try {
    const images = {};
    for (const n of [16, 32]) {
      const c = new OffscreenCanvas(n, n);
      const g = c.getContext("2d");
      g.fillStyle = COULEURS[etat] || COULEURS.off;
      g.beginPath();
      g.arc(n / 2, n / 2, n * 0.34, 0, Math.PI * 2);
      g.fill();
      images[n] = g.getImageData(0, 0, n, n);
    }
    api.action.setIcon({ imageData: images });
  } catch { /* l'icône garde sa couleur d'avant */ }
  api.action.setTitle({ title: etat === "distraction" ? `Distraction : ${quoi}` : TITRES[etat] || "" });
}

let relance = null;
async function unPas() {
  relier();
  const t = Date.now();
  const cle = cleDuJour(t);
  const { presence_reglages: r = {}, presence_suivi: suivi = null, [CLE_JOUR(cle)]: jour = jourVide() } =
    await api.storage.local.get(["presence_reglages", "presence_suivi", CLE_JOUR(cle)]);
  const mode = r.mode !== false;
  const contexte = lireContexte(await devant(), { sites: r.sites ?? SITES_DEFAUT, apps: r.apps ?? APPS_DEFAUT });
  const inactivite = await api.idle.queryState(INACTIF_SECONDES).catch(() => "active");
  const etat = classer({ mode, contexte, inactivite });
  // Un pas d'hier ne s'écrit pas dans aujourd'hui : le temps d'avant minuit reste à hier (au pas près).
  const res = avancer({ suivi, jours: { [cle]: jour }, etat, quoi: contexte.quoi, t });
  await api.storage.local.set({
    presence_suivi: res.suivi,
    [CLE_JOUR(cle)]: res.jours[cle],
    presence_hote: hoteActif(),
    presence_devant: contexte.quoi,
  });
  dessiner(res.suivi.etat, res.suivi.quoi);
  if (res.notifier) {
    api.notifications.create("presence", {
      type: "basic",
      iconUrl: api.runtime.getURL("images/point-128.png"),
      title: "Vous n'êtes plus en train de travailler",
      message: `${contexte.quoi}, ${res.jours[cle].distractions}e distraction aujourd'hui.`,
    });
  }
  // Une distraction en attente de confirmation : on revient la confirmer dans 3 secondes.
  clearTimeout(relance);
  if (res.suivi.candidat) relance = setTimeout(evaluer, DISTRACTION_MIN_MS + 200);
}

// Un pas à la fois : deux événements proches ne se marchent pas dessus.
let file = Promise.resolve();
export function evaluer() {
  file = file.then(unPas).catch(() => {});
  return file;
}

// On garde 60 jours.
async function ranger() {
  const tout = await api.storage.local.get(null);
  const limite = cleDuJour(Date.now() - 60 * 86_400_000);
  const vieux = Object.keys(tout).filter((k) => k.startsWith("presence_j:") && k.slice(11) < limite);
  if (vieux.length) await api.storage.local.remove(vieux);
}

export function demarrer() {
  api.idle.setDetectionInterval?.(INACTIF_SECONDES);
  api.idle.onStateChanged.addListener(evaluer);
  api.tabs.onActivated.addListener(evaluer);
  api.tabs.onUpdated.addListener((_id, info) => { if (info.url) evaluer(); });
  api.windows.onFocusChanged.addListener(evaluer);
  api.storage.onChanged.addListener((ch) => { if (ch.presence_reglages) evaluer(); });
  api.alarms.create("point", { periodInMinutes: 0.5 });
  api.alarms.onAlarm.addListener((a) => { if (a.name === "point") evaluer(); });
  setInterval(evaluer, 5000);
  evaluer();
  ranger();
}
