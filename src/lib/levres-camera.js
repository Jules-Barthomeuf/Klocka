// La caméra de la lecture sur les lèvres (18 déc. 2026, Jules) : MediaPipe (Google, gratuit) lit le visage et la
// main dans le navigateur, rien ne part sur un serveur ; seuls le moteur et les modèles se téléchargent, la première
// fois qu'on s'en sert. Ctrl tenue seule = on enregistre la bouche, le regard (pour « Ouvre ») et, si les lettres sont
// allumées, le bout de l'index (Jules, même jour : « j'appuie sur Ctrl, je trace lentement, je lâche » ; tout le temps
// actif, ce n'était pas précis). Les calculs sont dans lecture-levres.js, regard-ecran.js et lettres-air.js.
import { useEffect, useRef } from "react";
import { traitsImage } from "./lecture-levres.js";
import { traitsRegard } from "./regard-ecran.js";

const VERSION = "1.4.0"; // celle de package.json
const MOTEUR = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const MODELE_VISAGE = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const MODELE_MAIN = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const CLE = "klocka.levres";

const VIDE = { actif: false, exemples: {}, essais: [], historique: [], phrases: [], regard: null, lettres: {}, raccourcis: null, lettresActif: false, regardActif: false };

/**
 * Ce qui est gardé dans ce navigateur : les exemples des mots, les essais, l'historique, les phrases de la personne, le
 * réglage du regard, les tracés des lettres, les raccourcis (null : ceux de Klocka) et les deux interrupteurs.
 */
export function lireLevres() {
  try {
    return { ...VIDE, ...JSON.parse(localStorage.getItem(CLE) || "{}") };
  } catch {
    return { ...VIDE };
  }
}
export function ecrireLevres(change) {
  const d = { ...lireLevres(), ...change };
  try { localStorage.setItem(CLE, JSON.stringify(d)); } catch { /* stockage plein ou privé */ }
  window.dispatchEvent(new Event("klocka-levres"));
  return d;
}

let fichiers = null;
const moteur = () => {
  fichiers ??= import("@mediapipe/tasks-vision").then(async (mp) => ({ mp, f: await mp.FilesetResolver.forVisionTasks(MOTEUR) }))
    .catch((e) => { fichiers = null; throw e; });
  return fichiers;
};
async function creerAvec(Classe, f, options) {
  try {
    return await Classe.createFromOptions(f, { ...options, baseOptions: { ...options.baseOptions, delegate: "GPU" } });
  } catch {
    return Classe.createFromOptions(f, { ...options, baseOptions: { ...options.baseOptions, delegate: "CPU" } });
  }
}
let lecteurVisage = null;
function chargerVisage() {
  lecteurVisage ??= moteur().then(({ mp, f }) => creerAvec(mp.FaceLandmarker, f, {
    baseOptions: { modelAssetPath: MODELE_VISAGE }, runningMode: "VIDEO", numFaces: 1, outputFaceBlendshapes: true,
  })).catch((e) => { lecteurVisage = null; throw e; });
  return lecteurVisage;
}
let lecteurMain = null;
function chargerMain() {
  lecteurMain ??= moteur().then(({ mp, f }) => creerAvec(mp.HandLandmarker, f, {
    baseOptions: { modelAssetPath: MODELE_MAIN }, runningMode: "VIDEO", numHands: 1,
  })).catch((e) => { lecteurMain = null; throw e; });
  return lecteurMain;
}

/**
 * La caméra et sa lecture.
 *   toujours : lire le visage même sans enregistrer, toutes les `cadence` ms (le regard doit être connu à l'instant
 *   où Ctrl est appuyée ; la page Lèvres : « visage vu », le réglage) ;
 *   mains : suivre aussi la main pendant que Ctrl est tenue (les lettres dans l'air) ;
 *   surVisage(vu), surRegard(mesures | null) à chaque image du visage lue, surMain(tracé en cours) pendant un tracé.
 * Sinon, rien n'est lu en dehors de Ctrl tenue : rien ne tourne pour rien.
 */
export function creerCapteur({ toujours = false, cadence = 150, mains = false, surVisage = null, surRegard = null, surMain = null } = {}) {
  let video = null, flux = null, boucle = null, visagePret = null, mainPrete = null;
  let derniereV = 0, derniereM = 0, sequence = null, regards = null, trace = null, visage = null;
  const tour = () => {
    boucle = requestAnimationFrame(tour);
    if (!video || video.readyState < 2) return;
    const t = performance.now();
    // Le visage : à chaque image pendant l'enregistrement, toutes les `cadence` ms sinon (si on le demande).
    if (visagePret && (sequence || toujours) && t - derniereV >= (sequence ? 25 : cadence)) {
      derniereV = t;
      let res = null;
      try { res = visagePret.detectForVideo(video, t); } catch { /* image ratée */ }
      const points = res?.faceLandmarks?.[0] || null;
      const vu = !!points;
      if (vu !== visage) { visage = vu; surVisage?.(vu); }
      const formes = points ? Object.fromEntries((res.faceBlendshapes?.[0]?.categories || []).map((c) => [c.categoryName, c.score])) : {};
      // Les yeux fermés (un clignement) ne disent pas où l'on regarde : pas de regard pour cette image.
      const cligne = ((formes.eyeBlinkLeft || 0) + (formes.eyeBlinkRight || 0)) / 2 > 0.55;
      const f = points && !cligne ? traitsRegard(points) : null;
      surRegard?.(f);
      if (sequence && points) {
        sequence.push(traitsImage(formes, points));
        if (f) regards.push(f);
      }
    }
    // La main, pendant que Ctrl est tenue : le bout de l'index, comme dans un miroir (on dessine comme on se voit).
    if (mainPrete && trace && t - derniereM >= 33) {
      derniereM = t;
      let res = null;
      try { res = mainPrete.detectForVideo(video, t + 0.5); } catch { /* image ratée */ }
      const main = res?.landmarks?.[0] || null;
      if (main) { trace.push({ x: 1 - main[8].x, y: main[8].y }); surMain?.(trace); }
    }
  };
  return {
    get video() { return video; },
    get ouvert() { return !!flux; },
    async ouvrir() {
      if (flux) return;
      const [v, m, f] = await Promise.all([
        chargerVisage(),
        mains ? chargerMain() : null,
        navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480, facingMode: "user" }, audio: false }),
      ]);
      flux = f;
      visagePret = v;
      mainPrete = m;
      video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.srcObject = f;
      await video.play();
      boucle = requestAnimationFrame(tour);
    },
    fermer() {
      cancelAnimationFrame(boucle);
      flux?.getTracks().forEach((p) => p.stop());
      flux = null; video = null; sequence = null; regards = null; visage = null;
    },
    // main : false pour ne lire que le visage (le réglage du regard veut toutes les images).
    commencer({ main = true } = {}) { sequence = []; regards = []; trace = main && mainPrete ? [] : null; },
    /** Ctrl lâchée : les images de la bouche, les mesures du regard, et le tracé du doigt (vide sans les lettres). */
    finir() { const r = { images: sequence || [], regards: regards || [], trace: trace || [] }; sequence = null; regards = null; trace = null; return r; },
    annuler() { sequence = null; regards = null; trace = null; },
  };
}

/**
 * Ctrl seule : debut() à l'appui, fin(durée en ms) au lâcher (un appui bref compte : il clique ce qu'on regarde),
 * annule() si une autre touche, un clic ou un changement de fenêtre s'en mêle (Ctrl+Tab, Ctrl+clic…). Les fonctions
 * sont relues à chaque appel.
 */
// touche(ev) : une touche tapée pendant que Ctrl est tenue ; si elle rend true, la touche est prise (rien d'autre ne la
// voit) et l'appui s'arrête là, sans fin ni annulation (regard + lettres).
export function useCtrlTenue({ actif, debut, fin, annule, touche }) {
  const f = useRef({ debut, fin, annule, touche });
  f.current = { debut, fin, annule, touche };
  useEffect(() => {
    if (!actif) return undefined;
    let appui = null;
    const stop = (quoi) => {
      if (!appui) return;
      appui = null;
      f.current.annule?.(quoi);
    };
    const bas = (ev) => {
      if (ev.key === "Control" && !ev.repeat && !ev.metaKey && !ev.altKey && !ev.shiftKey) {
        appui = Date.now();
        f.current.debut?.();
        return;
      }
      if (appui && f.current.touche?.(ev)) {
        ev.preventDefault();
        ev.stopPropagation();
        appui = null;
        return;
      }
      stop("autre touche");
    };
    const haut = (ev) => {
      if (ev.key !== "Control" || !appui) return;
      const tenue = Date.now() - appui;
      appui = null;
      f.current.fin?.(tenue);
    };
    const clic = () => stop("clic");
    const flou = () => stop("fenêtre");
    window.addEventListener("keydown", bas, true);
    window.addEventListener("keyup", haut, true);
    window.addEventListener("pointerdown", clic, true);
    window.addEventListener("blur", flou);
    return () => {
      window.removeEventListener("keydown", bas, true);
      window.removeEventListener("keyup", haut, true);
      window.removeEventListener("pointerdown", clic, true);
      window.removeEventListener("blur", flou);
    };
  }, [actif]);
}
