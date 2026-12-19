// Le point de travail, côté extension (17 déc. 2026, Jules seul) : toutes les 5 secondes et à chaque changement
// (onglet, fenêtre, app du Mac, clavier immobile), on regarde ce qui est devant lui, on colore l'icône (vert : travail,
// rouge : distraction ou pause, gris : mode coupé) et on ajoute le temps au bon compteur. Une distraction confirmée
// envoie une notification. Tout reste dans le stockage de l'extension : rien ne part sur un serveur.
import {
  avancer, classer, cleDuJour, lireContexte, jourVide, motif, lireVue, regardeLEcran, cadreDuRegard, departDepuis,
  INACTIF_SECONDES, SITES_DEFAUT, APPS_DEFAUT, DISTRACTION_MIN_MS,
} from "./presence.js";

const api = globalThis.browser ?? globalThis.chrome;
const HOTE = "immo.klocka.presence";
export const CLE_JOUR = (cle) => `presence_j:${cle}`;

// Le programme du Mac (hote/) : l'app au premier plan. Sans lui, hors du navigateur, on ne sait pas laquelle.
let port = null;
let appMac = null;
let hoteVu = 0;
const hoteActif = () => !!port && Date.now() - hoteVu < 15_000;

// La caméra (18 déc. 2026) : hote/regard mesure, ici on retient la dernière fois qu'un visage et un regard sur
// l'écran ont été vus. Au démarrage de la caméra, on part de « vu à l'instant » (30 s de bénéfice du doute).
let reglagesVus = {};
let cameraEnvoyee = null;
let cameraErreur = null;
const vu = { derniereMesure: 0, dernierVisage: 0, dernierRegard: 0 };
let vueAvant = "";
let reglage = null; // { fin, mesures: [] } pendant que Jules balaie l'écran des yeux

function recevoirRegard(m) {
  const t = Date.now();
  if (m.erreur) {
    cameraErreur = m.erreur;
    return;
  }
  cameraErreur = null;
  vu.derniereMesure = t;
  if (m.visage) vu.dernierVisage = t;
  if (regardeLEcran(m, reglagesVus.regardCadre)) vu.dernierRegard = t;
  if (reglage && t < reglage.fin) reglage.mesures.push(m);
  // On ne refait un pas que si ce qui est vu change (visage, regard, 30 s passées).
  const v = lireVue({ ...vu, t });
  const cle = v ? `${v.visage}${v.regard}${v.absent}${v.ailleurs}` : "";
  if (cle !== vueAvant) {
    vueAvant = cle;
    evaluer();
  }
}

function envoyerCamera(voulue) {
  if (!port || voulue === cameraEnvoyee) return;
  try {
    port.postMessage({ camera: voulue });
    cameraEnvoyee = voulue;
    if (voulue) {
      const t = Date.now();
      Object.assign(vu, { derniereMesure: 0, dernierVisage: t, dernierRegard: t });
      cameraErreur = null;
    }
  } catch { /* le canal vient de tomber : relier() le refait au pas suivant */ }
}

function relier() {
  if (port || !api.runtime.connectNative) return;
  try {
    port = api.runtime.connectNative(HOTE);
    cameraEnvoyee = null;
    port.onMessage.addListener((m) => {
      if (m?.type === "regard") return recevoirRegard(m);
      const change = (m?.app ?? null) !== appMac;
      appMac = m?.app ?? null;
      hoteVu = Date.now();
      if (change) evaluer();
    });
    port.onDisconnect.addListener(() => { port = null; appMac = null; hoteVu = 0; cameraEnvoyee = null; vu.derniereMesure = 0; });
  } catch {
    port = null;
  }
}

// Le réglage du regard : la fenêtre écrit presence_reglage_demande, on garde 8 s de mesures, on en tire le cadre.
const REGLAGE_MS = 8_000;
async function regler() {
  reglage = { fin: Date.now() + REGLAGE_MS, mesures: [] };
  await api.storage.local.set({ presence_reglage: { fin: reglage.fin, etat: "en cours" } });
  setTimeout(async () => {
    const cadre = cadreDuRegard(reglage?.mesures);
    reglage = null;
    if (!cadre) {
      await api.storage.local.set({ presence_reglage: { etat: "raté" } });
      return;
    }
    const { presence_reglages: r = {} } = await api.storage.local.get("presence_reglages");
    await api.storage.local.set({ presence_reglages: { ...r, regardCadre: cadre }, presence_reglage: { etat: "fait", t: Date.now() } });
  }, REGLAGE_MS + 300);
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
  reglagesVus = r;
  const mode = r.mode !== false;
  const contexte = lireContexte(await devant(), { sites: r.sites ?? SITES_DEFAUT, apps: r.apps ?? APPS_DEFAUT });
  const inactivite = await api.idle.queryState(INACTIF_SECONDES).catch(() => "active");
  // La caméra tourne quand le mode et la caméra sont allumés, et pas écran verrouillé.
  const cameraVoulue = mode && r.camera !== false && inactivite !== "locked";
  envoyerCamera(cameraVoulue);
  const vue = cameraVoulue ? lireVue({ ...vu, t }) : null;
  const etat = classer({ mode, contexte, inactivite, vue });
  // Un pas d'hier ne s'écrit pas dans aujourd'hui : le temps d'avant minuit reste à hier (au pas près).
  const res = avancer({ suivi, jours: { [cle]: jour }, etat, quoi: motif({ etat, contexte, inactivite, vue }), t, vue, parti: departDepuis({ etat, vue, contexte }) });
  await api.storage.local.set({
    presence_suivi: res.suivi,
    [CLE_JOUR(cle)]: res.jours[cle],
    presence_hote: hoteActif(),
    presence_devant: motif({ etat: res.suivi.etat, contexte, inactivite, vue }),
    presence_camera: {
      voulue: cameraVoulue,
      erreur: cameraErreur,
      vue,
      dernierRegard: vu.dernierRegard,
      dernierVisage: vu.dernierVisage,
      regle: !!r.regardCadre,
    },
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
  api.storage.onChanged.addListener((ch) => {
    if (ch.presence_reglages) evaluer();
    if (ch.presence_reglage_demande?.newValue) regler();
  });
  api.alarms.create("point", { periodInMinutes: 0.5 });
  api.alarms.onAlarm.addListener((a) => { if (a.name === "point") evaluer(); });
  setInterval(evaluer, 5000);
  evaluer();
  ranger();
}
