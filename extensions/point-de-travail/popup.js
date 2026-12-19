// La fenêtre de l'icône : l'état, le temps travaillé aujourd'hui, le nombre de distractions, l'interrupteur du mode.
// Les listes de sites et d'apps se changent en bas, repliées.
// 18 déc. 2026 : le pourcentage de la caméra, l'interrupteur de la caméra et le réglage du regard.
import { cleDuJour, formaterDuree, travailEnCours, pourcentageDuJour, REGARD_MAX_MS, ABSENT_MS, SITES_DEFAUT, APPS_DEFAUT } from "./presence.js";

const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);
const TITRES = { travail: "Au travail", distraction: "Tu n'es plus en train de travailler", pause: "En pause", off: "Mode coupé" };

let reglages = {};

async function afficher() {
  const cle = `presence_j:${cleDuJour(Date.now())}`;
  const d = await api.storage.local.get(["presence_reglages", "presence_suivi", "presence_hote", "presence_devant", "presence_camera", "presence_reglage", cle]);
  reglages = d.presence_reglages || {};
  const suivi = d.presence_suivi;
  const etat = reglages.mode === false ? "off" : suivi?.etat || "travail";
  $("point").className = `point ${etat}`;
  $("etat").textContent = TITRES[etat];
  $("devant").textContent = etat === "off" ? "Rien n'est compté." : d.presence_devant || "";
  $("mode").checked = reglages.mode !== false;
  $("temps").textContent = formaterDuree(travailEnCours(d[cle], suivi, Date.now()));
  $("distractions").textContent = String(d[cle]?.distractions || 0);
  $("hote").hidden = !!d.presence_hote;
  afficherCamera(d.presence_camera, d.presence_reglage, d[cle]);
  if (document.activeElement !== $("sites")) $("sites").value = (reglages.sites ?? SITES_DEFAUT).join("\n");
  if (document.activeElement !== $("apps")) $("apps").value = (reglages.apps ?? APPS_DEFAUT).join("\n");
}

function afficherCamera(cam = {}, reglage = {}, jour) {
  const t = Date.now();
  const p = pourcentageDuJour(jour);
  $("pourcent").textContent = p === null ? "–" : `${p} %`;
  $("jauge").style.width = `${p ?? 0}%`;
  $("cam").checked = reglages.camera !== false;
  let texte = "Caméra coupée";
  let classe = "off";
  if (reglages.mode === false) texte = "Mode coupé : caméra éteinte";
  else if (reglages.camera === false) texte = "Caméra coupée";
  else if (cam.erreur) { texte = cam.erreur; classe = "pause"; }
  else if (!cam.vue) texte = "Caméra en route…";
  else if (cam.vue.regard) { texte = "Tu regardes l'écran"; classe = "travail"; }
  else if (!cam.vue.visage) {
    const s = Math.round((t - (cam.dernierVisage || t)) / 1000);
    texte = cam.vue.absent ? "Personne devant l'ordi : le temps ne compte plus" : `Personne devant (${s} s sur ${ABSENT_MS / 1000})`;
    classe = "pause";
  } else {
    const s = Math.round((t - (cam.dernierRegard || t)) / 1000);
    texte = s * 1000 > REGARD_MAX_MS ? "Tu ne regardes pas l'écran" : `Tu regardes ailleurs (${s} s sur 30)`;
    classe = "pause";
  }
  $("regard").textContent = texte;
  $("oeil").className = `point petit ${classe}`;

  const enCours = reglage?.etat === "en cours" && reglage.fin > t;
  $("regler").disabled = enCours || !cam.vue;
  $("regler").textContent = reglages.regardCadre ? "Refaire le réglage du regard" : "Régler le regard";
  const aide = $("aide-reglage");
  aide.hidden = false;
  if (enCours) aide.textContent = `Balaie tout l'écran des yeux, coins compris, comme quand tu travailles… ${Math.ceil((reglage.fin - t) / 1000)} s`;
  else if (reglage?.etat === "raté") aide.textContent = "Réglage raté : visage pas assez vu. Mets-toi face à la caméra et recommence.";
  else if (reglage?.etat === "fait" && t - reglage.t < 10_000) aide.textContent = "Réglé. Regarder ailleurs que l'écran compte maintenant.";
  else if (!reglages.regardCadre && cam.vue) aide.textContent = "Pas encore réglé : seule ta présence devant l'ordi compte.";
  else aide.hidden = true;
}

const lignes = (s) => [...new Set(s.split("\n").map((x) => x.trim()).filter(Boolean))];
const sites = (s) => lignes(s).map((x) => x.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0]).filter((x) => x.includes("."));

async function enregistrer(change) {
  const { presence_reglages: r = {} } = await api.storage.local.get("presence_reglages");
  await api.storage.local.set({ presence_reglages: { ...r, ...change } });
}

$("mode").addEventListener("change", (e) => enregistrer({ mode: e.target.checked }).then(afficher));
$("cam").addEventListener("change", (e) => enregistrer({ camera: e.target.checked }).then(afficher));
$("regler").addEventListener("click", () => api.storage.local.set({ presence_reglage_demande: Date.now() }).then(afficher));
$("sites").addEventListener("change", (e) => enregistrer({ sites: sites(e.target.value) }));
$("apps").addEventListener("change", (e) => enregistrer({ apps: lignes(e.target.value) }));

afficher();
setInterval(afficher, 1000);
