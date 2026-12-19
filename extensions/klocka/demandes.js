// Les demandes reçues sur WhatsApp Web (19 déc. 2026, Jules : « Paul m'a dit "le loyer est conforme à notre BP ? compare
// par rapport à notre LOI" : une notification de l'extension qui nous dise "j'ai la LOI et le simulateur, tu veux que je
// compare ?", et ensuite ça écrit le message ; ça marche pour tout ; si ce n'est pas sûr à 100 %, ça pose une petite question ;
// oui, non, et autre chose : "non, va dans la data room et fais-le de telle manière" »).
// Dans une conversation ACTIVÉE seulement : quand le dernier message vient de l'autre et ressemble à une demande (des règles,
// sans IA, gratuit), une carte en bas à droite propose « Je m'en occupe ? ». Oui : Klocka fait la tâche (server/paul-ai/demande.js,
// un appel payant, au clic seulement), puis montre ce qu'il a trouvé et le message à envoyer. Oui le pose dans la case de
// WhatsApp, rien n'est envoyé ; Autre : on lui dit comment faire, il refait. Une petite question s'il n'est pas sûr.
(() => {
const apiDemandes = globalThis.browser ?? globalThis.chrome;

// Une demande : une question, ou un verbe de tâche. Court ou trop bref (« ok », « merci ») : rien.
const DEMANDE = /\?|\b(compare[rz]?|v[ée]rifi\w*|regarde[rz]?|peux[- ]tu|pourrais[- ]tu|pouvez[- ]vous|pourriez[- ]vous|tu peux|est[- ]ce que|envoie[rz]?|transmet\w*|donne[- ]moi|fais[- ]moi|as[- ]tu|avez[- ]vous|il (me )?faudrait|merci de|stp|s'il te pla[iî]t|s'il vous pla[iî]t|checke?r?)\b/i;
const RIEN = /^(ok|oui|non|merci|top|super|parfait|ça marche|d'accord|bonne (journée|soirée)|à (très )?vite)[\s!.]*$/i;
globalThis.klockaEstDemande = (texte) => { const t = String(texte || "").trim(); return t.length >= 8 && !RIEN.test(t) && DEMANDE.test(t); };

const vues = new Set(JSON.parse(sessionStorage.getItem("klocka:demandes-vues") || "[]"));
const marquerVue = (id) => { vues.add(id); sessionStorage.setItem("klocka:demandes-vues", JSON.stringify([...vues].slice(-200))); };

let hote = null;
let ombre = null;
let enCours = null; // { id, titre, auteur, demande, etat, resultat }

const STYLE = `
:host { all: initial; }
.carte { position: fixed; right: 24px; bottom: 96px; z-index: 2147483000; width: 380px; max-width: calc(100vw - 32px); max-height: 70vh; overflow: auto;
  box-sizing: border-box; padding: 16px; border-radius: 18px; border: 1px solid rgba(242,243,245,.16); background: #1c1e1d; color: #f2f2f0;
  font: 14px/1.5 Inter, system-ui, -apple-system, sans-serif; box-shadow: 0 24px 60px -18px rgba(0,0,0,.6); }
.haut { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.marque { font-size: 12px; letter-spacing: .06em; text-transform: uppercase; color: #808280; }
.croix { width: 26px; height: 26px; border-radius: 50%; border: 0; background: transparent; color: #9a9c99; font-size: 16px; cursor: pointer; }
.croix:hover { background: rgba(242,243,245,.07); color: #f2f2f0; }
.qui { color: #9a9c99; font-size: 13px; }
.cite { margin: 4px 0 12px; color: #f2f2f0; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.texte { margin: 0 0 10px; color: #c9cbc7; white-space: pre-wrap; }
.brouillon { margin: 0 0 10px; padding: 10px 12px; border-radius: 12px; background: rgba(242,243,245,.07); color: #f2f2f0; white-space: pre-wrap; }
.suite { margin: 0 0 12px; color: #9a9c99; font-size: 13px; }
.boutons { display: flex; flex-wrap: wrap; gap: 8px; }
button.b { height: 32px; padding: 0 14px; border-radius: 999px; border: 1px solid rgba(242,243,245,.16); background: transparent; color: #f2f2f0; font: inherit; cursor: pointer; }
button.b:hover { background: rgba(242,243,245,.07); }
button.b.oui { border-color: transparent; background: #96c0b8; color: #0b1412; font-weight: 600; }
button.b.oui:hover { filter: brightness(1.06); }
button.b:disabled { opacity: .5; cursor: default; }
textarea { box-sizing: border-box; width: 100%; min-height: 64px; margin: 0 0 8px; padding: 8px 10px; border-radius: 12px; border: 1px solid rgba(242,243,245,.16);
  background: transparent; color: #f2f2f0; font: inherit; resize: vertical; outline: none; }
textarea:focus { border-color: rgba(242,243,245,.32); }
.travail { display: flex; align-items: center; gap: 8px; color: #9a9c99; }
.rond { width: 14px; height: 14px; border-radius: 50%; border: 2px solid rgba(242,243,245,.2); border-top-color: #96c0b8; animation: t 1s linear infinite; }
@keyframes t { to { transform: rotate(360deg); } }
.erreur { color: #e8746a; margin: 0 0 10px; }
`;

function monter() {
  if (hote) return;
  hote = document.createElement("div");
  hote.id = "klocka-demandes";
  ombre = hote.attachShadow({ mode: "closed" });
  document.body.appendChild(hote);
}
function fermer({ vue = true } = {}) {
  if (enCours && vue) marquerVue(enCours.id);
  enCours = null;
  hote?.remove();
  hote = null;
  ombre = null;
}
const el = (tag, attrs = {}, ...enfants) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "onclick") n.addEventListener("click", v); else if (k === "class") n.className = v; else n.setAttribute(k, v); }
  for (const e of enfants) if (e != null) n.append(e);
  return n;
};
const bouton = (texte, fn, classe = "b") => el("button", { class: classe, type: "button", onclick: fn }, texte);

// La zone « Autre » : on écrit comment faire, puis Envoyer.
function zoneAutre(boite, envoyer, indice) {
  const champ = el("textarea", { placeholder: indice });
  boite.replaceChildren(champ, el("div", { class: "boutons" }, bouton("Envoyer", () => { const t = champ.value.trim(); if (t) envoyer(t); }, "b oui"), bouton("Annuler", () => dessiner())));
  setTimeout(() => champ.focus(), 20);
}

function dessiner() {
  if (!enCours) return;
  monter();
  const d = enCours;
  const corps = el("div", {});
  const boite = el("div", {});
  corps.append(el("div", { class: "haut" }, el("span", { class: "marque" }, "Klocka"), bouton("×", () => fermer(), "croix")));
  corps.append(el("div", { class: "qui" }, `${d.auteur || "On"} te demande :`), el("div", { class: "cite" }, d.demande));
  if (d.etat === "propose") {
    corps.append(el("p", { class: "texte" }, "Je m'en occupe ?"));
    boite.append(el("div", { class: "boutons" },
      bouton("Oui", () => traiter(), "b oui"),
      bouton("Non", () => fermer()),
      bouton("Autre", () => zoneAutre(boite, (t) => traiter({ consigne: t }), "Dis-moi comment faire (« va dans la data room, regarde le règlement de copro »)…"))));
  } else if (d.etat === "travail") {
    boite.append(el("div", { class: "travail" }, el("span", { class: "rond" }), "Je regarde les dossiers…"));
  } else if (d.etat === "erreur") {
    boite.append(el("p", { class: "erreur" }, d.erreur || "Impossible."), el("div", { class: "boutons" }, bouton("Réessayer", () => traiter(), "b oui"), bouton("Fermer", () => fermer())));
  } else if (d.etat === "resultat") {
    const r = d.resultat || {};
    if (r.constat) corps.append(el("p", { class: "texte" }, r.constat));
    if (r.statut === "question") {
      corps.append(el("p", { class: "texte" }, r.question || "Une précision ?"));
      boite.append(el("div", { class: "boutons" },
        ...(r.choix || []).map((c) => bouton(c, () => traiter({ consigne: c, precedent: r }))),
        bouton("Autre", () => zoneAutre(boite, (t) => traiter({ consigne: t, precedent: r }), "Ta réponse…"))));
    } else {
      if (r.brouillon) corps.append(el("div", { class: "brouillon" }, r.brouillon));
      if (r.suite) corps.append(el("p", { class: "suite" }, `Ensuite : ${r.suite}`));
      boite.append(el("div", { class: "boutons" },
        r.brouillon ? bouton("Oui", () => poser(r.brouillon), "b oui") : null,
        bouton("Non", () => fermer()),
        bouton("Autre", () => zoneAutre(boite, (t) => traiter({ consigne: t, precedent: r }), "Comment le refaire (« non, va dans la data room et… »)…"))));
    }
  }
  corps.append(boite);
  ombre.replaceChildren(el("style", {}, STYLE), el("div", { class: "carte", role: "dialog", "aria-label": "Demande reçue" }, corps));
}

async function traiter({ consigne = null, precedent = null } = {}) {
  if (!enCours) return;
  const d = enCours;
  d.etat = "travail";
  dessiner();
  const lu = globalThis.klockaWhatsApp.lire();
  const r = await apiDemandes.runtime.sendMessage({ quoi: "demande:traiter", cle: `whatsapp:${d.titre}`,
    corps: { titre: d.titre, fil: lu.fil, auteur: d.auteur, demande: d.demande, consigne, precedent } }).catch((e) => ({ error: e?.message || String(e) }));
  if (enCours !== d) return;
  if (r?.error) { d.etat = "erreur"; d.erreur = r.error; } else { d.etat = "resultat"; d.resultat = r; }
  dessiner();
}

async function poser(texte) {
  const ok = await globalThis.klockaWhatsApp.ecrire(texte);
  if (ok) fermer();
  else if (enCours) { enCours.etat = "erreur"; enCours.erreur = "Je n'ai pas trouvé la case de réponse de WhatsApp."; dessiner(); }
}

// Toutes les 2 s : le dernier message de la conversation ouverte. Une demande de l'autre, pas encore vue, dans une
// conversation activée : la carte. Changer de conversation ferme une carte qui n'a pas été traitée.
async function guetter() {
  const W = globalThis.klockaWhatsApp;
  if (!W) return;
  const titre = W.titre();
  if (enCours && enCours.titre !== titre && enCours.etat === "propose") fermer({ vue: false });
  if (!titre || enCours) return;
  const tous = [...document.querySelectorAll("#main [data-pre-plain-text]")];
  const der = tous[tous.length - 1];
  if (!der || W.deSoi(der)) return;
  const id = `${titre}|${der.closest("[data-id]")?.getAttribute("data-id") || der.getAttribute("data-pre-plain-text")}`;
  if (vues.has(id)) return;
  // Le dernier message et ceux qui le précèdent du même auteur, d'un bloc (« Bonjour, … » puis « peux-tu … »).
  const auteurDe = (x) => /^\[[^\]]+\]\s*(.*?):\s*$/.exec(x.getAttribute("data-pre-plain-text") || "")?.[1]?.replace(/^~\s*/, "").trim() || "";
  const auteur = auteurDe(der);
  const bloc = [];
  for (let i = tous.length - 1; i >= 0 && bloc.length < 4; i -= 1) { if (W.deSoi(tous[i]) || auteurDe(tous[i]) !== auteur) break; bloc.unshift((tous[i].querySelector("span.selectable-text") || tous[i]).innerText.trim()); }
  const demande = bloc.join("\n");
  if (!globalThis.klockaEstDemande(demande)) { marquerVue(id); return; }
  const permis = await apiDemandes.runtime.sendMessage({ quoi: "demande:permis", cle: `whatsapp:${titre}` }).catch(() => null);
  if (!permis?.ok || W.titre() !== titre) return;
  enCours = { id, titre, auteur, demande, etat: "propose" };
  dessiner();
}
setInterval(() => { guetter().catch(() => {}); }, 2000);
})();
