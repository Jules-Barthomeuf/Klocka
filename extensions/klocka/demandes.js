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
  corps.append(el("div", { class: "qui" }, d.nombre > 1 ? `${d.nombre} messages${d.auteur ? ` de ${d.auteur}` : ""} :` : d.auteur === "Vous" ? "Ton message :" : `${d.auteur || "Le message"} :`), el("div", { class: "cite" }, d.demande));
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
      // Les changements proposés dans Klocka (modifier le loyer, une note…) : faits au Oui, avant de poser le message.
      if (r.actions?.length) corps.append(el("div", { class: "qui" }, "À modifier dans Klocka :"), el("div", { class: "brouillon" }, r.actions.join("\n")));
      if (d.faits) corps.append(el("p", { class: d.faits.some((f) => !f.ok) ? "erreur" : "suite" }, d.faits.map((f) => (f.ok ? `Fait : ${f.libelle}` : `Pas fait : ${f.libelle} (${f.error})`)).join("\n")));
      if (r.brouillon) corps.append(el("div", { class: "qui" }, "Message :"), el("div", { class: "brouillon" }, r.brouillon));
      if (r.suite) corps.append(el("p", { class: "suite" }, `Ensuite : ${r.suite}`));
      boite.append(el("div", { class: "boutons" },
        r.brouillon || r.actions_id ? bouton(r.actions_id && r.brouillon ? "Oui, modifier et écrire" : r.actions_id ? "Oui, modifier" : "Oui", () => accepter(r), "b oui") : null,
        bouton(d.faits && !r.brouillon ? "Fermer" : "Non", () => fermer()),
        bouton("Autre", () => zoneAutre(boite, (t) => traiter({ consigne: t, precedent: r }), "Comment le refaire (« non, va dans la data room et… »)…"))));
    }
  }
  corps.append(boite);
  ombre.replaceChildren(el("style", {}, STYLE), el("div", { class: "carte", role: "dialog", "aria-label": "Demande reçue" }, corps));
}

// Un message au fond qui peut durer (Klocka lit les dossiers : souvent plus de 30 s) : un signe toutes les 10 s le garde
// éveillé sous Firefox, qui l'endort sinon et perd la réponse.
async function auFond(message) {
  const signe = setInterval(() => { apiDemandes.runtime.sendMessage({ quoi: "demande:ping" }).catch(() => {}); }, 10000);
  try {
    return await apiDemandes.runtime.sendMessage(message);
  } catch (e) {
    const m = e?.message || String(e);
    return { error: /Receiving end does not exist|establish connection/i.test(m) ? "L'extension a perdu le fil pendant le travail. Réessaie ; si ça recommence, recharge l'onglet." : m };
  } finally {
    clearInterval(signe);
  }
}

async function traiter({ consigne = null, precedent = null } = {}) {
  if (!enCours) return;
  const d = enCours;
  d.etat = "travail";
  d.faits = null;
  dessiner();
  const lu = globalThis.klockaWhatsApp.lire();
  const r = await auFond({ quoi: "demande:traiter", cle: `whatsapp:${d.titre}`,
    corps: { titre: d.titre, fil: lu.fil, auteur: d.auteur, demande: d.demande, consigne, precedent } });
  if (enCours !== d) return;
  if (r?.error) { d.etat = "erreur"; d.erreur = r.error; } else { d.etat = "resultat"; d.resultat = r; }
  dessiner();
}

// Oui : les changements d'abord (s'il y en a), puis le message dans la case. Un changement refusé : la carte le dit et
// le message n'est pas posé (il annoncerait peut-être une modification qui n'a pas eu lieu).
async function accepter(r) {
  const d = enCours;
  if (!d) return;
  if (r.actions_id) {
    d.etat = "travail";
    dessiner();
    const a = await auFond({ quoi: "demande:appliquer", cle: `whatsapp:${d.titre}`, actions_id: r.actions_id });
    if (enCours !== d) return;
    if (a?.error) { d.etat = "erreur"; d.erreur = a.error; dessiner(); return; }
    d.faits = a.faits || [];
    d.etat = "resultat";
    d.resultat = { ...r, actions: [], actions_id: null };
    if (d.faits.some((f) => !f.ok) || !r.brouillon) { dessiner(); return; }
  }
  if (r.brouillon) poser(r.brouillon);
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
// Sur n'importe quel message, au choix (20 déc. 2026, Jules : « il faut que je puisse cliquer ou entourer un message et
// qu'à partir de ce message, ça me propose ce qu'il faut faire selon lui ; comme ça je peux le tester sans attendre qu'on
// m'écrive ») : au survol d'un message, un petit bouton « Que faire ? » à côté de la bulle ; un passage surligné, le même
// bouton sous la sélection. Un clic = Klocka lit et propose tout de suite (un appel d'IA, au clic seulement). Le bouton
// ne se montre que si l'extension est allumée ; la conversation doit être activée, sinon la carte le dit.
let actif = false;
let actifPour = null;
let pastille = null; // { hote, bouton, cible: { auteur, demande, id } }
let cacher = null;

const texteDe = (x) => (x.querySelector("span.selectable-text") || x).innerText.trim();
const auteurDuMessage = (x) => {
  const W = globalThis.klockaWhatsApp;
  if (W.deSoi(x)) return "Vous";
  return /^\[[^\]]+\]\s*(.*?):\s*$/.exec(x.getAttribute("data-pre-plain-text") || "")?.[1]?.replace(/^~\s*/, "").trim() || W.titre() || "";
};

// Plusieurs messages (20 déc. 2026, Jules : « il met plusieurs messages : le change d'or, puis dans un autre "essaie
// d'avoir le max d'infos" ; il faut pouvoir le faire pour deux messages ou plusieurs ») : « Que faire ? » prend d'office
// les messages qui se suivent du même auteur ; « + » ajoute un message de plus (même éloigné), entouré tant qu'il attend.
const panier = new Set();
const ENTOURE = "2px solid #96c0b8";
function basculerPanier(msg) {
  if (!msg) return;
  if (panier.has(msg)) { panier.delete(msg); msg.style.outline = ""; } else { panier.add(msg); msg.style.outline = ENTOURE; msg.style.outlineOffset = "4px"; msg.style.borderRadius = "6px"; }
}
function viderPanier() { for (const m of panier) m.style.outline = ""; panier.clear(); }
const dansLOrdre = (liste) => [...liste].sort((x, y) => (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

// Les messages qui se suivent du même auteur autour de celui-ci (six au plus).
function blocAutour(msg) {
  const tous = [...document.querySelectorAll("#main [data-pre-plain-text]")];
  const i = tous.indexOf(msg);
  if (i < 0) return [msg];
  const qui = auteurDuMessage(msg);
  let debut = i;
  let fin = i;
  while (debut > 0 && i - debut < 5 && auteurDuMessage(tous[debut - 1]) === qui) debut -= 1;
  while (fin < tous.length - 1 && fin - debut < 5 && auteurDuMessage(tous[fin + 1]) === qui) fin += 1;
  return tous.slice(debut, fin + 1);
}

// La demande faite de plusieurs messages : le texte de chacun, l'auteur devant s'ils sont plusieurs.
function demandeDe(messages) {
  const auteurs = [...new Set(messages.map(auteurDuMessage))];
  const demande = messages.map((m) => (auteurs.length > 1 ? `${auteurDuMessage(m)} : ${texteDe(m)}` : texteDe(m))).filter(Boolean).join("\n");
  const W = globalThis.klockaWhatsApp;
  const der = messages[messages.length - 1];
  const id = `${W.titre()}|${der.closest("[data-id]")?.getAttribute("data-id") || der.getAttribute("data-pre-plain-text")}`;
  return { auteur: auteurs.join(", "), demande: demande.slice(0, 6000), id, nombre: messages.length };
}

function montrerPastille(rect, cible, { dessous = false, aGauche = false } = {}) {
  if (!pastille) {
    const h = document.createElement("div");
    h.id = "klocka-que-faire";
    const o = h.attachShadow({ mode: "closed" });
    const barre = document.createElement("div");
    const plus = document.createElement("button");
    plus.type = "button";
    plus.className = "plus";
    const b = document.createElement("button");
    b.type = "button";
    b.title = "Klocka lit le dossier et te dit ce que Paul ferait";
    const st = document.createElement("style");
    st.textContent = `div { position: fixed; z-index: 2147482999; display: flex; gap: 4px; }
      button { height: 26px; padding: 0 10px; border-radius: 999px; border: 1px solid rgba(242,243,245,.16);
      background: #1c1e1d; color: #f2f2f0; font: 600 12px/1 Inter, system-ui, -apple-system, sans-serif; cursor: pointer; box-shadow: 0 8px 24px -10px rgba(0,0,0,.6); }
      button.plus { width: 26px; padding: 0; font-size: 15px; font-weight: 500; }
      button:hover { background: #96c0b8; color: #0b1412; border-color: transparent; }`;
    barre.append(plus, b);
    o.append(st, barre);
    document.body.appendChild(h);
    pastille = { hote: h, barre, bouton: b, plus, cible: null };
    for (const x of [plus, b]) {
      // mousedown : garder la sélection, que le clic effacerait.
      x.addEventListener("mousedown", (e) => e.preventDefault());
      x.addEventListener("mouseenter", () => clearTimeout(cacher));
      x.addEventListener("mouseleave", () => programmerCacher());
    }
    plus.addEventListener("click", () => { basculerPanier(pastille?.cible?.msg); majPastille(); });
    b.addEventListener("click", () => {
      const c = pastille?.cible;
      retirerPastille();
      if (!c) return;
      if (panier.size) { const liste = dansLOrdre(new Set([...panier, ...(c.msg ? [c.msg] : [])])); viderPanier(); demanderSur(demandeDe(liste)); return; }
      if (c.msg) { demanderSur(demandeDe(blocAutour(c.msg))); return; }
      demanderSur(c);
    });
  }
  clearTimeout(cacher);
  pastille.cible = cible;
  majPastille();
  const larg = pastille.barre.getBoundingClientRect().width || 130;
  const x = aGauche ? rect.left - larg - 8 : dessous ? rect.left : rect.right + 8;
  const y = dessous ? rect.bottom + 6 : rect.top;
  pastille.barre.style.left = `${Math.max(8, Math.min(window.innerWidth - larg - 8, x))}px`;
  pastille.barre.style.top = `${Math.max(8, Math.min(window.innerHeight - 34, y))}px`;
}
function majPastille() {
  if (!pastille) return;
  const msg = pastille.cible?.msg;
  pastille.plus.style.display = msg ? "" : "none";
  pastille.plus.textContent = msg && panier.has(msg) ? "−" : "+";
  pastille.plus.title = msg && panier.has(msg) ? "Retirer ce message" : "Ajouter ce message, pour en traiter plusieurs ensemble";
  const n = panier.size + (msg && !panier.has(msg) ? 1 : 0);
  pastille.bouton.textContent = panier.size && n > 1 ? `Que faire ? (${n} messages)` : "Que faire ?";
}
function retirerPastille() { clearTimeout(cacher); pastille?.hote.remove(); pastille = null; }
function programmerCacher() { clearTimeout(cacher); cacher = setTimeout(retirerPastille, 350); }

async function demanderSur({ auteur, demande, id, nombre = 1 }) {
  const W = globalThis.klockaWhatsApp;
  const titre = W?.titre();
  if (!titre || !demande) return;
  if (id) marquerVue(id);
  enCours = { id: id || `${titre}|manuel|${Date.now()}`, titre, auteur, demande, nombre, etat: "travail" };
  const permis = await apiDemandes.runtime.sendMessage({ quoi: "demande:permis", cle: `whatsapp:${titre}` }).catch(() => null);
  if (!permis?.ok) { enCours.etat = "erreur"; enCours.erreur = "Active d'abord l'extension pour cette conversation (le bouton de l'extension, en haut du navigateur)."; dessiner(); return; }
  traiter();
}

// Le message sous la souris : le bloc de texte lui-même, sinon en remontant la bulle jusqu'au premier parent qui n'en
// contient qu'un (l'heure, la marge de la bulle) ; sans dépendre de « data-id », que WhatsApp ne met pas partout.
function messageSous(cible) {
  if (!cible?.closest?.("#main")) return null;
  const direct = cible.closest("[data-pre-plain-text]");
  if (direct) return direct;
  let x = cible;
  for (let i = 0; x && i < 10 && x.id !== "main"; i += 1, x = x.parentElement) {
    const l = x.querySelectorAll?.("[data-pre-plain-text]");
    if (l?.length === 1) return l[0];
    if (l?.length > 1) return null;
  }
  return null;
}

document.addEventListener("mouseover", (e) => {
  if (!actif || enCours || window.getSelection()?.toString().trim()) return;
  const msg = messageSous(e.target);
  if (!msg) { if (pastille) programmerCacher(); return; }
  if (!texteDe(msg)) return;
  const bulle = msg.parentElement?.getBoundingClientRect() || msg.getBoundingClientRect();
  montrerPastille(bulle, { msg }, { aGauche: globalThis.klockaWhatsApp.deSoi(msg) });
}, true);

document.addEventListener("mouseup", (e) => {
  if (!actif || enCours) return;
  if (pastille && e.composedPath().includes(pastille.hote)) return;
  setTimeout(() => {
    const sel = window.getSelection();
    const demande = sel?.toString().trim() || "";
    if (demande.length < 3 || !sel.rangeCount) return;
    const noeud = sel.anchorNode?.nodeType === 1 ? sel.anchorNode : sel.anchorNode?.parentElement;
    if (!noeud?.closest?.("#main")) return;
    const msg = messageSous(noeud);
    montrerPastille(sel.getRangeAt(0).getBoundingClientRect(), { auteur: msg ? auteurDuMessage(msg) : "", demande: demande.slice(0, 3000) }, { dessous: true });
  }, 0);
}, true);

async function suivreEtat() {
  const titre = globalThis.klockaWhatsApp?.titre();
  if (titre !== actifPour) viderPanier();
  if (titre === actifPour && actif) return;
  const r = await apiDemandes.runtime.sendMessage({ quoi: "demande:permis", cle: `whatsapp:${titre || ""}` }).catch(() => null);
  actif = !!r?.active;
  actifPour = titre;
  if (!actif) retirerPastille();
  else signaler();
}

// Un repère, une fois par onglet : « la nouvelle version tourne » (20 déc. 2026 : Jules ne voyait rien, sans savoir si
// l'extension rechargée était bien chargée). Quelques secondes en bas à droite, puis plus rien.
function signaler() {
  if (sessionStorage.getItem("klocka:repere")) return;
  sessionStorage.setItem("klocka:repere", "1");
  const h = document.createElement("div");
  const o = h.attachShadow({ mode: "closed" });
  o.innerHTML = `<style>div { position: fixed; right: 24px; bottom: 96px; z-index: 2147483000; max-width: 320px; padding: 10px 14px; border-radius: 14px;
    background: #1c1e1d; color: #f2f2f0; border: 1px solid rgba(242,243,245,.16); font: 13px/1.45 Inter, system-ui, -apple-system, sans-serif;
    box-shadow: 0 16px 40px -14px rgba(0,0,0,.6); }</style><div>Klocka : survole un message (ou surligne un passage) puis « Que faire ? ».</div>`;
  document.body.appendChild(h);
  setTimeout(() => h.remove(), 6000);
}

setInterval(() => { suivreEtat().catch(() => {}); guetter().catch(() => {}); }, 2000);
})();
