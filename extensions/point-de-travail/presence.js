// Le point de travail (17 déc. 2026, Jules, pour lui seul) : vert quand il travaille, rouge sinon. Calcul pur, sans
// navigateur, pour être testé dans le dépôt (server/point-de-travail.test.js).
// - Distraction : l'onglet ouvert est sur un site de la liste, ou l'app du Mac au premier plan est dans la liste.
//   Le point passe au rouge et une notification part, même sans toucher le clavier (une vidéo).
// - Pause : 3 minutes sans clavier ni souris sur l'ordi, ou l'écran verrouillé. Rouge, sans notification.
//   Une visio (Meet, Teams, Zoom…) au premier plan reste du travail même sans rien toucher.
// - Travail : tout le reste, mode allumé.
// - La caméra (18 déc. 2026, Jules) : si elle est allumée, ne plus regarder l'écran pendant 30 s, ou ne plus être
//   devant, c'est la pause ; regarder l'écran sans toucher le clavier (lire), c'est du travail. En visio, regarder
//   ailleurs (prendre des notes) reste du travail, partir non. Le pourcentage du jour : sur le temps passé devant
//   l'ordi, la part où il travaille les yeux sur l'écran.
// - Même jour, Jules : « quand je ne suis plus devant la caméra, ça enlève le temps ». Personne devant depuis 10 s,
//   c'est la pause ; et le temps écoulé depuis la dernière fois qu'il a été vu (ou qu'il regardait l'écran, pour les
//   30 s ailleurs) repasse du travail à la pause : on n'a pas travaillé pendant qu'on partait.

export const INACTIF_SECONDES = 180;
// Au-delà, l'ordi dormait ou l'extension était arrêtée : le trou compte en pause, jamais en travail.
export const TROU_MAX_MS = 90_000;
// Une distraction ne compte (et ne notifie) qu'au-delà de 3 secondes : passer sur un onglet en cherchant un autre n'en est pas une.
export const DISTRACTION_MIN_MS = 3_000;

export const SITES_DEFAUT = [
  "youtube.com", "netflix.com", "primevideo.com", "disneyplus.com", "twitch.tv", "tiktok.com",
  "instagram.com", "facebook.com", "x.com", "twitter.com", "reddit.com", "lequipe.fr",
];
export const APPS_DEFAUT = ["Musique", "Music", "TV", "Spotify", "Netflix", "Steam", "Discord"];

const SITES_VISIO = ["meet.google.com", "teams.microsoft.com", "teams.live.com", "zoom.us", "whereby.com", "meet.jit.si", "webex.com"];
const APPS_VISIO = ["zoom.us", "microsoft teams", "facetime", "webex"];

/** « https://www.YouTube.com/watch » → « youtube.com » ; null si ce n'est pas un site. */
export function hoteDe(url) {
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return null;
    return u.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

const surSite = (hote, sites) => !!hote && sites.some((s) => hote === s || hote.endsWith(`.${s}`));
const memeApp = (app, apps) => !!app && apps.some((a) => a.trim().toLowerCase() === app.trim().toLowerCase());

/** Ce qui est au premier plan : { app, url } → { quoi, distraction, visio }. */
export function lireContexte({ app = null, url = null } = {}, { sites = SITES_DEFAUT, apps = APPS_DEFAUT } = {}) {
  const hote = url ? hoteDe(url) : null;
  if (url !== null) {
    return {
      quoi: hote || "Navigateur",
      distraction: surSite(hote, sites),
      visio: surSite(hote, SITES_VISIO),
    };
  }
  return {
    quoi: app || "Autre app",
    distraction: memeApp(app, apps),
    visio: memeApp(app, APPS_VISIO),
  };
}

/** 'off' | 'travail' | 'distraction' | 'pause'. inactivite : 'active' | 'idle' | 'locked' (API idle du navigateur). */
export function classer({ mode = true, contexte, inactivite = "active", vue = null }) {
  if (!mode) return "off";
  if (inactivite === "locked") return "pause";
  if (contexte?.distraction) return "distraction";
  if (vue) {
    if (vue.absent) return "pause";
    if (vue.ailleurs && !contexte?.visio) return "pause";
    if (!vue.ailleurs) return "travail";
  }
  if (inactivite === "idle" && !contexte?.visio) return "pause";
  return "travail";
}

/** Ce qui s'affiche sous l'état : la raison d'une pause, sinon ce qui est devant. */
export function motif({ etat, contexte, inactivite = "active", vue = null }) {
  if (etat !== "pause") return contexte?.quoi ?? "";
  if (inactivite === "locked") return "Écran verrouillé";
  if (vue?.absent) return "Personne devant l'ordi";
  if (vue?.ailleurs) return "Tu ne regardes pas l'écran";
  return "Ni clavier ni souris depuis 3 min";
}

// --- La caméra -------------------------------------------------------------------------------------------------------
// hote/regard (Vision d'Apple) envoie 2 à 3 mesures par seconde : { visage, lacet, tangage, yeux }.
export const REGARD_MAX_MS = 30_000; // ne pas regarder l'écran plus de 30 s : plus au travail
export const ABSENT_MS = 10_000; // plus personne devant la caméra depuis 10 s : parti
export const REGARD_LISSAGE_MS = 1_500; // un clignement ou une mesure ratée ne compte pas
export const REGARD_FRAIS_MS = 10_000; // plus de mesure depuis 10 s : caméra coupée ou muette, on fait sans
const MARGE_CADRE = 0.06;

/** Le réglage : les mesures prises pendant qu'il balaie l'écran des yeux → le cadre du regard, ou null si trop peu. */
export function cadreDuRegard(echantillons = []) {
  const ok = echantillons.filter((e) => e?.visage && Number.isFinite(e.lacet) && Number.isFinite(e.tangage));
  if (ok.length < 8) return null;
  const quantile = (valeurs, p) => {
    const v = [...valeurs].sort((a, b) => a - b);
    return v[Math.min(v.length - 1, Math.max(0, Math.round(p * (v.length - 1))))];
  };
  const borne = (cle) => {
    const v = ok.map((e) => e[cle]);
    return [quantile(v, 0.05) - MARGE_CADRE, quantile(v, 0.95) + MARGE_CADRE];
  };
  const yeux = ok.map((e) => e.yeux).filter(Number.isFinite);
  return {
    lacet: borne("lacet"),
    tangage: borne("tangage"),
    yeuxMin: yeux.length ? quantile(yeux, 0.1) * 0.5 : 0,
  };
}

/** Une mesure : regarde-t-il l'écran ? Sans réglage, un visage devant suffit. */
export function regardeLEcran(e, cadre = null) {
  if (!e?.visage) return false;
  if (!cadre) return true;
  const dans = (x, [min, max]) => Number.isFinite(x) && x >= min && x <= max;
  if (!dans(e.lacet, cadre.lacet) || !dans(e.tangage, cadre.tangage)) return false;
  return !(Number.isFinite(e.yeux) && e.yeux < (cadre.yeuxMin || 0));
}

/**
 * Ce que voit la caméra à l'instant t, d'après les dernières fois où elle a vu un visage et un regard sur l'écran.
 * null : caméra coupée ou sans mesure récente (on revient au clavier et à la souris).
 */
export function lireVue({ derniereMesure, dernierVisage, dernierRegard, t }) {
  if (!derniereMesure || t - derniereMesure > REGARD_FRAIS_MS) return null;
  return {
    visage: t - (dernierVisage || 0) <= REGARD_LISSAGE_MS,
    regard: t - (dernierRegard || 0) <= REGARD_LISSAGE_MS,
    absent: t - (dernierVisage || 0) > ABSENT_MS,
    ailleurs: t - (dernierRegard || 0) > REGARD_MAX_MS,
    vuA: dernierVisage || 0,
    regardaitA: dernierRegard || 0,
  };
}

/** Une pause due à la caméra : depuis quand il était parti (vu pour la dernière fois, ou yeux sur l'écran), sinon null. */
export function departDepuis({ etat, vue, contexte }) {
  if (etat !== "pause" || !vue) return null;
  if (vue.absent) return vue.vuA || null;
  if (vue.ailleurs && !contexte?.visio) return vue.regardaitA || null;
  return null;
}

/** Le travail entre `debut` et `fin` repasse en pause (« quoi »), totaux et segments compris. Modifie `jour`. */
export function retirerTravail(jour, debut, fin, quoi) {
  if (!(fin > debut)) return 0;
  let retire = 0;
  const segments = [];
  for (const s of jour.segments) {
    const a = Math.max(s.debut, debut), b = Math.min(s.fin, fin);
    if (s.etat !== "travail" || b <= a) { segments.push(s); continue; }
    if (s.debut < a) segments.push({ ...s, fin: a });
    segments.push({ etat: "pause", quoi, debut: a, fin: b });
    if (b < s.fin) segments.push({ ...s, debut: b });
    retire += b - a;
  }
  // Deux pauses qui se touchent, avec la même raison, n'en font qu'une.
  jour.segments = segments.reduce((l, s) => {
    const d = l[l.length - 1];
    if (d && d.etat === s.etat && d.quoi === s.quoi && d.fin === s.debut) d.fin = s.fin;
    else l.push({ ...s });
    return l;
  }, []);
  jour.travail -= retire;
  jour.pause += retire;
  return retire;
}

/** Le pourcentage du jour : part du temps devant l'ordi passée au travail les yeux sur l'écran. null sans mesure. */
export function pourcentageDuJour(jour) {
  const devant = jour?.devant || 0;
  if (devant < 60_000) return null;
  return Math.round((100 * Math.min(jour.concentre || 0, devant)) / devant);
}

export const cleDuJour = (t) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// devant : visage devant la caméra ; concentre : au travail et les yeux sur l'écran (pour le pourcentage).
export const jourVide = () => ({ travail: 0, distraction: 0, pause: 0, distractions: 0, devant: 0, concentre: 0, segments: [] });

/**
 * Un pas du compteur. `suivi` = { t, etat, quoi, candidat } du pas d'avant (ou null), `jours` = { 'AAAA-MM-JJ': jour }.
 * Le temps écoulé depuis le pas d'avant va à l'état d'avant ; un trou de plus de 90 s va en pause.
 * Une distraction n'est confirmée (comptée, notifiée) qu'après 3 s : `notifier` dit quand la notification part.
 * `vue` (caméra, ou null) est gardée dans le suivi : le temps écoulé va à « devant » et « concentre » d'après la vue d'avant.
 * Rend { suivi, jours, notifier }. Ne modifie pas ses entrées.
 */
export function avancer({ suivi, jours, etat, quoi, t, vue = null, parti = null }) {
  const copie = { ...jours };
  const cle = cleDuJour(t);
  const jour = { ...(copie[cle] || jourVide()) };
  jour.segments = [...jour.segments];
  copie[cle] = jour;

  if (suivi && t > suivi.t) {
    const dt = t - suivi.t;
    const etatAvant = dt > TROU_MAX_MS ? "pause" : suivi.etat;
    if (etatAvant !== "off" && jour[etatAvant] !== undefined) {
      jour[etatAvant] += dt;
      const dernier = jour.segments[jour.segments.length - 1];
      const quoiAvant = etatAvant === "pause" && dt > TROU_MAX_MS ? "Ordi en veille" : suivi.quoi;
      if (dernier && dernier.etat === etatAvant && dernier.quoi === quoiAvant && dernier.fin === suivi.t) dernier.fin = t;
      else jour.segments.push({ etat: etatAvant, quoi: quoiAvant, debut: suivi.t, fin: t });
      if (jour.segments.length > 3000) jour.segments.splice(0, jour.segments.length - 3000);
      if (dt <= TROU_MAX_MS && suivi.vue?.visage) {
        jour.devant = (jour.devant || 0) + dt;
        if (suivi.vue.regard && etatAvant === "travail") jour.concentre = (jour.concentre || 0) + dt;
      }
    }
  }

  // Il vient d'être vu parti (caméra) : le travail depuis son départ repasse en pause. `parti` = departDepuis(...).
  if (parti && etat === "pause" && suivi?.etat === "travail") retirerTravail(jour, Math.max(parti, new Date(t).setHours(0, 0, 0, 0)), t, quoi);

  // La distraction attend 3 s avant d'être confirmée ; d'ici là, l'état reste celui d'avant.
  let notifier = false;
  let candidat = null;
  let etatRetenu = etat;
  if (etat === "distraction") {
    const dejaConfirmee = suivi?.etat === "distraction";
    if (!dejaConfirmee) {
      const depuis = suivi?.candidat ?? t;
      if (t - depuis >= DISTRACTION_MIN_MS) {
        jour.distractions += 1;
        notifier = true;
      } else {
        candidat = depuis;
        etatRetenu = suivi && suivi.etat !== "off" ? suivi.etat : "travail";
      }
    }
  }

  // On garde 60 jours.
  const cles = Object.keys(copie).sort();
  for (const c of cles.slice(0, Math.max(0, cles.length - 60))) delete copie[c];

  const vueGardee = vue ? { visage: !!vue.visage, regard: !!vue.regard } : null;
  return { suivi: { t, etat: etatRetenu, quoi: candidat ? suivi?.quoi ?? quoi : quoi, candidat, vue: vueGardee }, jours: copie, notifier };
}

/** 4 h 12, 37 min, 0 min. */
export function formaterDuree(ms) {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

/** Le temps de travail du jour jusqu'à maintenant, le pas en cours compris (pour le compteur de la fenêtre). */
export function travailEnCours(jour, suivi, t) {
  const base = jour?.travail || 0;
  if (!suivi || suivi.etat !== "travail" || cleDuJour(suivi.t) !== cleDuJour(t)) return base;
  const dt = t - suivi.t;
  return dt > 0 && dt <= TROU_MAX_MS ? base + dt : base;
}
