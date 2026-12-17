// La fenêtre de l'icône : l'état, le temps travaillé aujourd'hui, le nombre de distractions, l'interrupteur du mode.
// Les listes de sites et d'apps se changent en bas, repliées.
import { cleDuJour, formaterDuree, travailEnCours, SITES_DEFAUT, APPS_DEFAUT } from "./presence.js";

const api = globalThis.browser ?? globalThis.chrome;
const $ = (id) => document.getElementById(id);
const TITRES = { travail: "Au travail", distraction: "Tu n'es plus en train de travailler", pause: "En pause", off: "Mode coupé" };

let reglages = {};

async function afficher() {
  const cle = `presence_j:${cleDuJour(Date.now())}`;
  const d = await api.storage.local.get(["presence_reglages", "presence_suivi", "presence_hote", "presence_devant", cle]);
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
  if (document.activeElement !== $("sites")) $("sites").value = (reglages.sites ?? SITES_DEFAUT).join("\n");
  if (document.activeElement !== $("apps")) $("apps").value = (reglages.apps ?? APPS_DEFAUT).join("\n");
}

const lignes = (s) => [...new Set(s.split("\n").map((x) => x.trim()).filter(Boolean))];
const sites = (s) => lignes(s).map((x) => x.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0]).filter((x) => x.includes("."));

async function enregistrer(change) {
  const { presence_reglages: r = {} } = await api.storage.local.get("presence_reglages");
  await api.storage.local.set({ presence_reglages: { ...r, ...change } });
}

$("mode").addEventListener("change", (e) => enregistrer({ mode: e.target.checked }).then(afficher));
$("sites").addEventListener("change", (e) => enregistrer({ sites: sites(e.target.value) }));
$("apps").addEventListener("change", (e) => enregistrer({ apps: lignes(e.target.value) }));

afficher();
setInterval(afficher, 1000);
