// La fenêtre de l'extension, ouverte d'un clic sur l'icône en haut à droite, d'après la maquette de Jules (28 nov.
// 2026) : la roue des réglages à gauche, « Klocka » au centre et la croix ; le nom de la conversation, « Conversation WhatsApp lue » et l'interrupteur
// (une conversation non lue n'est jamais lue) ; le fil, signé de l'étoile de Klocka ; la saisie
// et l'envoi. Retirés le même jour (Jules) : « Lier » (l'assistant trouve seul le dossier ou la personne qu'on nomme),
// l'historique et le crayon (« je ne sais pas à quoi il sert »), et avec eux les réglages. Le travail se fait dans le
// fond : la fenêtre peut se fermer, elle retrouve le chat en se rouvrant.
import { reglages } from "./reglages.js";
import { MODELES_MAILS } from "./modeles-mails.js";
// Firefox et Safari parlent `browser`, Chrome `chrome` : le même code pour les trois.
const api = globalThis.browser ?? globalThis.chrome;
// Les chats, le mode choisi, la fenêtre à part : la mémoire locale (29 nov. 2026 : la fenêtre posée dans une page n'a pas
// la mémoire de session dans Firefox, elle ne voyait pas les réponses du fond). Vidée au démarrage du navigateur (fond.js).
const etats = api.storage.local;

const $ = (id) => document.getElementById(id);

// Les onglets (29 nov. 2026) : posée dans la page à la place du panneau visio, la fenêtre n'a pas accès aux onglets dans
// Firefox (« api.tabs is undefined » : elle plantait vide) ; elle les demande alors au fond de l'extension.
const viaFond = (quoi, plus) => api.runtime.sendMessage({ quoi: `onglet:${quoi}`, ...plus }).then((r) => { if (r?.erreur) throw new Error(r.erreur); return r?.valeur; });
const onglets = api.tabs || {
  get: (id) => viaFond("get", { id }),
  query: (q) => viaFond("query", { q }),
  sendMessage: (id, m) => viaFond("message", { id, m }),
  create: (o) => viaFond("creer", { o }),
  reload: (id) => viaFond("recharger", { id }),
};
const fil = $("fil");

/** Un élément, sans jamais passer de texte lu à l'écran en HTML. */
function el(tag, attrs = {}, ...enfants) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "classe") n.className = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (v === true) n.setAttribute(k, "");
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const e of enfants.flat()) if (e != null && e !== false) n.append(e instanceof Node ? e : document.createTextNode(String(e)));
  return n;
}
/** Une icône au trait (celles de lucide, que la plateforme emploie). */
function icone(chemins, taille = 16, epaisseur = 2) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: taille, height: taille, fill: "none", stroke: "currentColor", "stroke-width": epaisseur, "stroke-linecap": "round", "stroke-linejoin": "round" })) s.setAttribute(k, v);
  for (const d of [].concat(chemins)) { const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); s.append(p); }
  return s;
}
const COCHE = "M20 6 9 17l-5-5";
const CHEVRON_BAS = "m6 9 6 6 6-6";
const ETINCELLE = ["M12 3v3", "M12 18v3", "M3 12h3", "M18 12h3", "m5.6 5.6 2.1 2.1", "m16.3 16.3 2.1 2.1", "m5.6 18.4 2.1-2.1", "m16.3 7.7 2.1-2.1"];

let onglet = null;
let ou = null;
let r = null;
// Les frises dépliées.
const deplies = new Set();

const cleChat = () => (ou?.cle === "libre" ? "chat:panneau:libre" : `chat:${onglet?.id}:${ou?.cle}`);
const envoyer = (quoi, plus = {}) => api.runtime.sendMessage({ quoi, tabId: onglet.id, lieu: ou?.cle, ...plus });

async function lieuOuvert() {
  try { return await onglets.sendMessage(onglet.id, { quoi: "ou" }); } catch { /* aucun script dans la page */ }
  if (!(await poserLesScripts())) return null;
  try { return await onglets.sendMessage(onglet.id, { quoi: "ou" }); } catch { return null; }
}

// Chrome ne pose pas les scripts d'une extension dans les onglets ouverts avant qu'elle soit chargée ou rechargée
// (Firefox, si) : un Gmail ouvert avant restait muet, et l'extension demandait de recharger la page (1er déc. 2026, Jules :
// « ça n'a pas lu la conversation ouverte ; c'était dans Chrome »). Elle les pose elle-même, une fois par onglet, avec les
// fichiers que le manifeste donne à ce site.
const scriptsTentes = new Set();
async function poserLesScripts() {
  if (!api.scripting || !onglet?.id || scriptsTentes.has(onglet.id)) return false;
  scriptsTentes.add(onglet.id);
  let hote = "";
  try { hote = new URL((await onglets.get(onglet.id).catch(() => null))?.url || "").hostname; } catch { return false; }
  if (!SITES.some((x) => x.messagerie && x.hote === hote)) return false;
  const bloc = (api.runtime.getManifest().content_scripts || []).find((c) => c.matches.some((m) => m === `https://${hote}/*`));
  if (!bloc?.js?.length) return false;
  try { await api.scripting.executeScript({ target: { tabId: onglet.id }, files: bloc.js }); return true; } catch { return false; }
}

// « Paul Dz » : « Paul » ; un numéro reste entier.
const prenom = (n) => (!n ? null : /^[+\d\s]+$/.test(n) ? n : n.split(/\s+/)[0]);

function interrupteur(coche, surChange, titre) {
  const i = el("input", { type: "checkbox", "aria-label": titre, onchange: (e) => surChange(e.target.checked) });
  i.checked = coche;
  return el("label", { classe: "interrupteur", title: titre }, i, el("span"));
}

async function copier(texte, bouton, mot) {
  await navigator.clipboard.writeText(texte);
  bouton.textContent = "Copié";
  setTimeout(() => { bouton.textContent = mot; }, 1500);
}

// L'assistant se signe de l'étoile de Klocka, sans fond, à la couleur du texte (29 nov. 2026, Jules : « ne mets pas
// l'image de l'assistant, mets le logo sans fond à la place »). Le portrait choisi dans Klocka n'est plus montré.
const ETOILE = "512.0,228.0 530.0,468.6 618.1,405.9 555.4,494.0 796.0,512.0 555.4,530.0 618.1,618.1 530.0,555.4 512.0,796.0 494.0,555.4 405.9,618.1 468.6,530.0 228.0,512.0 468.6,494.0 405.9,405.9 494.0,468.6";
function etoile() {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "226 226 572 572");
  s.setAttribute("class", "rond etoile");
  s.setAttribute("role", "img");
  s.setAttribute("aria-label", "Klocka");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
  p.setAttribute("points", ETOILE);
  p.setAttribute("fill", "currentColor");
  s.append(p);
  return s;
}

/**
 * Un écran d'attente, au milieu de la fenêtre (30 nov. 2026, maquette de Jules, « quand on arrive sur une discussion
 * qu'on n'a pas encore activée ; pareil dans les mails et les autres pages comme ça ») : la petite étoile, la phrase en
 * blanc, un bouton plein dessous, et parfois un second geste en texte (« Ne pas lire », 7 déc. 2026).
 */
function ecranCentre(texte, bouton = null, second = null) {
  const e = etoile();
  e.setAttribute("class", "etoile-centre");
  e.setAttribute("aria-hidden", "true");
  return el("div", { classe: "accueil oups" }, el("div", { classe: "accueil-milieu centre ecran-centre" },
    e,
    el("p", { classe: "texte-centre" }, texte),
    bouton ? el("button", { type: "button", classe: "bouton-centre", onclick: bouton.faire }, bouton.libelle) : null,
    second ? el("button", { type: "button", classe: "lien-mode", onclick: second.faire }, second.libelle) : null));
}

/** Une ligne de l'assistant : l'étoile, puis ce qu'il dit. */
// L'assistant a la tête de Klock (21 déc. 2026, demande de Nora, oui de Jules), à la place de l'étoile : le dessin de
// src/components/klock/Klock.tsx (action « pret »), immobile, aux couleurs du thème.
function klock() {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({ viewBox: "45 48 310 310", class: "rond klock", role: "img", "aria-label": "Klock" })) s.setAttribute(k, v);
  const pose = (t, a) => { const n = document.createElementNS("http://www.w3.org/2000/svg", t); for (const [k, v] of Object.entries(a)) n.setAttribute(k, v); s.append(n); };
  const encre = "currentColor", cadran = "var(--barre-relief)";
  for (const x of [146, 220]) pose("rect", { x, y: 316, width: 34, height: 32, rx: 13, fill: encre });
  pose("circle", { cx: 200, cy: 238, r: 98, fill: "#a6abf2" });
  pose("circle", { cx: 200, cy: 238, r: 80, fill: cadran });
  for (let i = 0; i < 12; i++) {
    const long = i % 3 === 0;
    pose("line", { x1: 200, x2: 200, y1: 168, y2: long ? 180 : 175, transform: `rotate(${i * 30} 200 238)`, stroke: long ? encre : "#8c91c9", "stroke-width": long ? 5 : 3.5, "stroke-linecap": "round" });
  }
  for (const cx of [176, 224]) { pose("circle", { cx, cy: 230, r: 19.5, fill: encre }); pose("circle", { cx: cx + 5, cy: 224.5, r: 9, fill: cadran }); }
  pose("path", { d: "M187 259 Q200 270 213 259", fill: "none", stroke: encre, "stroke-width": 6, "stroke-linecap": "round" });
  pose("rect", { x: 194, y: 54, width: 12, height: 94, rx: 6, fill: encre, transform: "rotate(30 200 142)" });
  pose("rect", { x: 191, y: 78, width: 18, height: 70, rx: 9, fill: encre, transform: "rotate(-34 200 142)" });
  pose("circle", { cx: 200, cy: 142, r: 12, fill: encre });
  return s;
}
const ligne = (...corps) => el("div", { classe: "ligne" }, klock(), el("div", { classe: "corps" }, ...corps));
const message = (texte) => el("p", { classe: "message" }, texte);
const pilules = (boutons, enLigne = false) => el("div", { classe: `pilules${enLigne ? " en-ligne" : ""}` }, boutons);
const pilule = (libelle, faire, { desactivee = false, principale = false } = {}) => el("button", { classe: `pilule${principale ? " principale" : ""}`, type: "button", disabled: desactivee, onclick: faire }, libelle);

/** La frise de raisonnement : faite (coches), en cours (la dernière balayée d'un reflet), ou repliée une fois finie. */
function frise(etapes, { enCours = false, id = null } = {}) {
  if (!etapes?.length) return null;
  if (!enCours && !deplies.has(id)) {
    return el("button", { classe: "replie", type: "button", onclick: () => { deplies.add(id); dessiner(); } },
      `Analyse terminée · ${etapes.length} étape${etapes.length > 1 ? "s" : ""}`, icone(CHEVRON_BAS, 12));
  }
  const vues = etapes.map((e, i) => {
    const ici = enCours && i === etapes.length - 1;
    const derniere = i === etapes.length - 1;
    return el("div", { classe: `etape${ici ? " ici" : ""}` },
      el("span", { classe: "rail" },
        el("span", { classe: "point-etape" }, ici ? el("span", { style: "color: var(--craie); display: grid" }, icone(ETINCELLE, 15, 1.7)) : el("span", { classe: "coche" }, icone(COCHE, 10, 3))),
        !derniere || ici ? el("span", { classe: "lien-rail" }) : null),
      el("span", { classe: "libelle" }, e));
  });
  return el("div", { classe: "etapes" }, vues,
    !enCours ? el("button", { classe: "replier", type: "button", onclick: () => { deplies.delete(id); dessiner(); } }, "Replier") : null);
}

/** Une suite : un geste direct (ranger) ou une phrase dite au chat (« Plus court »). */
function suite(libelle, occupe) {
  const faire = /^ranger dans klocka$/i.test(libelle) ? () => envoyer("ranger") : () => envoyer("dire", { texte: libelle });
  return pilule(libelle, faire, { desactivee: occupe });
}

/** « Ce que j'en retiens » : chaque ajout et chaque chose à faire, cochés d'office, à décocher avant de ranger. */
function carteProposition(m, occupe) {
  const p = m.proposition.contenu || {};
  const ouverte = m.proposition.etat === "ouverte";
  const garde = new Set();
  const reponses = {};
  const caseA = (id, texte, detail = null) => {
    garde.add(id);
    const c = el("input", { type: "checkbox", disabled: !ouverte, onchange: (e) => (e.target.checked ? garde.add(id) : garde.delete(id)) });
    c.checked = true;
    return el("label", { classe: "case" }, c, el("span", {}, texte, detail ? el("div", { classe: "detail" }, detail) : null));
  };
  const lignes = [];
  for (const f of p.fiches || []) {
    const sous = [...(f.elements || []).map((e) => caseA(e.id, e.texte)), f.etape ? caseA(`${f.id}-etape`, `Étape : ${f.etape}${f.etat ? ` · ${f.etat}` : ""}`) : null].filter(Boolean);
    if (f.blocage !== undefined) garde.add(`${f.id}-blocage`);
    if (sous.length) lignes.push(el("div", { classe: "section" }, f.nom), ...sous);
  }
  for (const d of p.faites || []) lignes.push(caseA(d.id, `Fait : ${d.libelle}`));
  if ((p.actions || []).length) lignes.push(el("div", { classe: "section" }, "À faire"));
  for (const a of p.actions || []) {
    const quand = a.echeance ? new Date(`${a.echeance}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }) : null;
    const detail = [a.pour, quand, a.brouillon?.texte ? `message prêt : « ${a.brouillon.texte.slice(0, 90)}${a.brouillon.texte.length > 90 ? "…" : ""} »` : null].filter(Boolean).join(" · ");
    lignes.push(caseA(a.id, a.titre, detail || null));
  }
  for (const x of p.retraits || []) lignes.push(caseA(x.id, `Retirer ${x.nom} de ${x.de_nom}`));
  for (const x of p.regles || []) garde.add(x.id);
  for (const q of p.questions || []) {
    const zone = q.choix?.length
      ? el("div", { classe: "choix" }, q.choix.map((c) => el("button", { type: "button", "aria-pressed": "false", disabled: !ouverte, onclick: (e) => { reponses[q.id] = c; e.target.parentNode.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === e.target))); } }, c)))
      : el("input", { type: "text", placeholder: "Ta réponse (facultatif)", disabled: !ouverte, oninput: (e) => { reponses[q.id] = e.target.value; } });
    lignes.push(el("div", { classe: "case" }, el("span", {}, q.texte)), zone);
  }
  if (!lignes.length) return el("p", { classe: "note" }, "Rien de neuf à ranger dans cette conversation.");
  return el("div", { classe: `carte${ouverte ? "" : " fermee"}` },
    lignes,
    ouverte
      ? pilules([
        pilule("Ranger", () => envoyer("valider", { id: m.id, garde: [...garde], reponses }), { desactivee: occupe, principale: true }),
        pilule("Laisser", () => envoyer("laisser", { id: m.id }), { desactivee: occupe }),
      ], true)
      : el("p", { classe: "note" }, m.proposition.etat === "rangee" ? "Rangé." : "Laissé de côté."));
}

function vueMessage(m, dernier, occupe) {
  if (m.de === "moi") {
    return el("div", { classe: "envoye" },
      el("div", { classe: "bulle" }, m.texte),
      m.liens?.length ? el("span", { classe: "etat-note" }, `Lié à ${m.liens.map((l) => l.nom).join(", ")}`) : null);
  }
  if (m.fait) return ligne(el("div", { classe: "fait" }, icone(COCHE), el("div", {}, m.fait, m.detail ? el("span", { classe: "detail" }, ` · ${m.detail}`) : null)));
  const corps = [frise(m.etapes, { id: m.id })];
  if (m.brouillon) {
    // D'abord ce qui est fait (le brouillon posé), puis ce qu'il en dit. Posé dans la case, le texte se lit là où il
    // partira : le chat ne le répète pas. Seulement si la case manque.
    const ici = m.brouillon.site === "gmail" ? "Gmail" : m.brouillon.site === "gchat" ? `Google Chat${m.brouillon.pour ? ` (${m.brouillon.pour})` : ""}` : "WhatsApp";
    // Un mail nouveau qui n'a pas pu s'écrire : l'adresse et l'objet à recopier avec lui.
    const enTete = !m.brouillon.pose && (m.brouillon.a || m.brouillon.objet)
      ? el("p", { classe: "note" }, [m.brouillon.a ? `À : ${m.brouillon.a}` : null, m.brouillon.objet ? `Objet : ${m.brouillon.objet}` : null].filter(Boolean).join(" · "))
      : null;
    const copie = () => el("button", { classe: "lien-action", type: "button", onclick: (e) => copier(m.brouillon.texte, e.target, "Copier") }, "Copier");
    // Le mode message (aucune case où écrire) : le texte se montre, à copier.
    if (m.brouillon.site === "libre") corps.push(el("div", { classe: "fait" }, el("span", {}, "Le message, à copier. "), copie()), el("div", { classe: "brouillon" }, m.brouillon.texte));
    else if (m.brouillon.pose) corps.push(el("div", { classe: "fait" }, icone(COCHE), `Écrit dans ${ici}, pas envoyé.`));
    else {
      const b = el("button", { classe: "lien-action", type: "button", onclick: (e) => copier(m.brouillon.texte, e.target, "Copier") }, "Copier");
      corps.push(el("div", { classe: "fait" }, el("span", {}, `Je n'ai pas pu écrire dans ${ici}. `), b), enTete, el("div", { classe: "brouillon" }, m.brouillon.texte));
    }
  }
  if (m.texte) corps.push(message(m.texte));
  if (m.proposition) corps.push(carteProposition(m, occupe));
  // Lire les pages web (8 déc. 2026) : l'accès se donne une fois, d'un clic ; la demande repart ensuite toute seule.
  if (m.permission && dernier) corps.push(pilules([pilule("Autoriser", () => demanderSites().then((ok) => { if (ok) envoyer("dire", { texte: m.permission, lirePage: true }); }), { principale: true, desactivee: occupe })]));
  if (dernier && m.suites?.length) corps.push(pilules(m.suites.map((s) => suite(s, occupe))));
  if (!m.erreur && (m.texte || m.brouillon || m.proposition)) corps.push(etoiles(m));
  const l = ligne(...corps);
  if (m.erreur) l.classList.add("erreur");
  return l;
}

// La note de la réponse (1er déc. 2026, Jules : cinq étoiles, demies comprises, à la place des pouces ; etoiles.js) :
// sous chaque réponse ; cliquer sur la note posée la retire. Un ancien pouce se lit 5 (en haut) ou 1 (en bas).
const noteDuMessage = (m) => (typeof m.note === "number" ? m.note : m.avis === "bon" ? 5 : m.avis === "mauvais" ? 1 : null);
const etoiles = (m) => globalThis.klockaEtoiles(noteDuMessage(m), (note) => envoyer("avis", { id: m.id, note }));

// Les annonces et les sites d'agences (8 déc. 2026, Jules) : l'accès aux sites, demandé une fois, dans le clic même (Firefox le
// refuse après une attente). Une page n'est lue que lorsqu'on le demande.
const SITES_WEB = ["https://*/*", "http://*/*"];
let accesSites = false;
const relireAcces = () => api.permissions?.contains?.({ origins: SITES_WEB }).then((oui) => { accesSites = oui; }).catch(() => {});
relireAcces();
api.permissions?.onAdded?.addListener(relireAcces);
api.permissions?.onRemoved?.addListener(relireAcces);
const demanderSites = () => (accesSites ? Promise.resolve(true) : api.permissions?.request ? api.permissions.request({ origins: SITES_WEB }).catch(() => false) : Promise.resolve(true));
/** Un geste sur la page ouverte, depuis l'accueil : l'accès, l'Assistant, puis la demande, qui lit la page. */
async function surLaPage(texte) {
  if (!(await demanderSites())) { fil.replaceChildren(ligne(message("Sans cet accès, je ne vois pas la page. Je n'en lis une que quand tu me le demandes."))); return; }
  await conversationNeuve();
  await etats.set({ [cleMode()]: "assistant" });
  await dessiner();
  envoyer("dire", { texte, lirePage: true });
}

// Les sites que l'extension lit. Firefox n'accorde pas seul l'accès à un site du manifeste (28 nov. 2026, Jules, après
// l'ajout de Google Chat : « j'ai fait ça et ça ne fonctionne pas ») : sans cet accès, le script de la page ne se charge
// pas, et la fenêtre ne recevait aucune réponse.
const SITES = [
  { nom: "WhatsApp", origine: "https://web.whatsapp.com/*", hote: "web.whatsapp.com", messagerie: true },
  { nom: "Gmail", origine: "https://mail.google.com/*", hote: "mail.google.com", messagerie: true },
  { nom: "Google Chat", origine: "https://chat.google.com/*", hote: "chat.google.com", messagerie: true },
  { nom: "Google Meet", origine: "https://meet.google.com/*", hote: "meet.google.com", visio: true },
  { nom: "Teams", origine: "https://teams.microsoft.com/*", hote: "teams.microsoft.com", visio: true },
  { nom: "Teams", origine: "https://teams.live.com/*", hote: "teams.live.com", visio: true },
];
// Les autres visios dans le navigateur (29 nov. 2026, Jules : « Teams, Meet, Zoom ou autres trucs de visio ») : le
// panneau s'y pose au clic, sans script chargé d'avance (l'accès à l'onglet vient de ce clic).
const VISIOS_TARDIVES = [
  { nom: "Zoom", re: /(^|\.)zoom\.us$/ },
  { nom: "Jitsi", re: /^meet\.jit\.si$/ },
  { nom: "Whereby", re: /(^|\.)whereby\.com$/ },
  { nom: "Webex", re: /(^|\.)webex\.com$/ },
];
const recharger = async () => {
  await onglets.reload(onglet.id);
  // La page se recharge ; le script s'y pose une fois chargée.
  setTimeout(dessiner, 4000);
};

/** Le site de l'onglet, s'il est de ceux que l'extension connaît. */
async function siteDeLOnglet() {
  const url = (await onglets.get(onglet.id).catch(() => null))?.url || "";
  let hote = "";
  try { hote = new URL(url).hostname; } catch { return null; }
  const tardive = VISIOS_TARDIVES.find((x) => x.re.test(hote));
  return SITES.find((x) => x.hote === hote) || (tardive ? { nom: tardive.nom, hote, visio: true, tardif: true } : null);
}

// Continuer sans la page, pour la fenêtre ouverte seulement : l'Assistant répond alors sans rien lire ni écrire dans la messagerie.
let sansLire = false;
const SANS_LIRE = { libelle: "Continuer sans lire", faire: () => { sansLire = true; if (modeCourant === "message") retourAccueil(); else dessiner(); } };

/** Autorise ou non la lecture d'un lieu (une conversation, une boîte) ; `refuser` : ne plus le demander. */
async function autoriser(cle, oui, { refuser = false } = {}) {
  const { lieux: l, refus: f } = await reglages();
  const lieux = { ...l };
  const refus = { ...f };
  if (oui) lieux[cle] = true; else delete lieux[cle];
  if (refuser) refus[cle] = true; else delete refus[cle];
  await api.storage.local.set({ lieux, refus });
}

/** Une messagerie dont le script ne répond pas : un accès refusé, ou une page ouverte avant l'extension. */
async function sansReponse() {
  const manquants = [];
  for (const x of SITES.filter((y) => y.messagerie)) if (api.permissions && !(await api.permissions.contains({ origins: [x.origine] }).catch(() => true))) manquants.push(x);
  if (manquants.length) {
    const noms = manquants.map((x) => x.nom).join(", ").replace(/, ([^,]*)$/, " et $1");
    // La demande part tout de suite, dans le clic : le navigateur la refuse après une attente.
    return ecranCentre(`Le navigateur ne m'a pas encore donné accès à ${noms}. Autorise-le, puis recharge la page de la conversation.`,
      { libelle: `Autoriser ${noms}`, faire: () => api.permissions.request({ origins: manquants.map((x) => x.origine) }).then((ok) => (ok ? recharger() : dessiner())).catch(() => dessiner()) }, SANS_LIRE);
  }
  const site = await siteDeLOnglet();
  if (site?.messagerie) {
    return ecranCentre(`Cette page ${site.nom} était ouverte avant que je sois chargé : recharge-la, et je la lis.`, { libelle: "Recharger la page", faire: recharger }, SANS_LIRE);
  }
  // Hors d'une messagerie (29 nov. 2026, Jules : « un petit truc sympa pour dire : non, retourne au message ; un peu
  // drôle ») : au milieu, la police de l'accueil.
  // Le nom de la page (29 nov. 2026, Jules : « t'es bête ou quoi, t'es encore dans Google Meet »).
  const ici = site?.nom || (() => { try { return new URL(onglet?.url || "").hostname.replace(/^www\./, ""); } catch { return null; } })() || "cette page";
  return el("div", { classe: "accueil oups" }, el("div", { classe: "accueil-milieu centre" },
    el("h1", { classe: "accueil-titre balayage" }, `T'es bête ou quoi\u00a0? T'es encore dans ${ici}`),
    el("button", { type: "button", classe: "lien-mode", onclick: retourAccueil }, icone("m15 18-6-6 6-6", 16, 1.8), "Choisir un autre mode")));
}

/** La question d'ouverture : ce que l'assistant propose, en pilules empilées. */
function ouverture(occupe) {
  // L'assistant (29 nov. 2026, Jules : « juste un chat ; on retrouve l'historique dans la page Assistant ; on peut lier
  // des fiches, tout faire ») : le même moteur que le chat de la plateforme, sans lire la page.
  // Gmail sans mail ouvert (29 nov. 2026, Jules : « on peut créer un truc from scratch ») : un mail de zéro.
  if (ou.site === "gmail" && !ou.sujet) return ligne(message("Dis-moi ce que tu as en tête, et c'est parti."));
  if (ou.site === "libre") return ligne(message("Que veux-tu que je fasse\u00a0? Un dossier, une fiche, un rappel, un message à écrire, l'annonce que tu regardes. « Lier » range ce que tu écris sur une fiche. Cette conversation se retrouve dans l'Historique de l'Assistant."));
  // Le prénom de l'auteur du dernier message reçu, jamais le nom d'un groupe.
  const qui = prenom(ou.dernier);
  const repondre = qui ? `Répondre à ${qui}` : "Écrire la réponse";
  return ligne(
    message(qui && ou.site !== "gmail" && ou.aToi ? `${qui} t'a écrit en dernier. Que veux-tu que je fasse ?` : "Que veux-tu que je fasse ?"),
    pilules([
      pilule(repondre, () => envoyer("repondre", { libelle: repondre }), { desactivee: occupe }),
      // « Copier la conversation » retirée (30 nov. 2026, Jules : « pas utile ») ; « Résumer » à la place (Jules : « résumer
      // cette conversation, oui, c'est bien ») : l'assistant, qui a le fil sous les yeux, en fait trois parties courtes.
      pilule(ou.site === "gmail" ? "Résumer le fil" : "Résumer la conversation", () => envoyer("dire", { texte: ou.site === "gmail" ? "Résume ce fil de mails" : "Résume cette conversation" }), { desactivee: occupe }),
    ]),
  );
}

// --- Les modes (29 nov. 2026, Jules) ------------------------------------------------------------------------------
// « Quand on ouvre l'extension, il y a juste Assistant, Notes, Visio et Message ; une fois dans un mode, en haut, une
// petite flèche à gauche de la roue pour revenir ; pas d'onglets sous Klocka : épuré au maximum. » L'accueil montre les
// quatre modes, celui qui va avec la page en pervenche ; « Ouvrir directement » (messageries, visios) saute l'accueil.
// `mode:<onglet>` vaut le mode choisi, ou « accueil » après la flèche (l'ouverture directe ne repasse pas par-dessus).
// Le panneau garde son mode d'un onglet à l'autre.
const cleMode = () => (panneau ? "mode:panneau" : `mode:${onglet?.id}`);
let ouBrut = null;
// L'accueil affiché (sa sorte de page et son site), pour la saisie : écrire y part à l'Assistant, ou nomme le client d'une visio.
let accueilGenre = null;
let modeCourant = null;

const CAMERA = ["m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5", "M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z"];
const BULLE = "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z";
const CRAYON = ["M12 20h9", "M16.38 3.62a1 1 0 0 1 3 3L7.37 18.64a2 2 0 0 1-.85.5l-2.87.84a.5.5 0 0 1-.62-.62l.84-2.87a2 2 0 0 1 .5-.85z"];
// L'ordre de l'accueil (30 nov. 2026, Jules) : Message, Assistant, Visio, Notes.
const MODES = [
  ["message", "Message", BULLE, "Répondre dans WhatsApp, Gmail ou Google Chat"],
  ["assistant", "Assistant", ETINCELLE, "Un chat avec Klocka : dossiers, fiches, rappels"],
  ["visio", "Visio", CAMERA, "Appel de stratégie ou présentation, transcrit pendant l'appel"],
  ["notes", "Notes", CRAYON, "Ta Note, la même que dans l'Assistant"],
];
const NOMS_MODES = { message: "Message", notes: "Notes", calculatrice: "Calculatrice", prospection: "Prospection", annonces: "Annonces", mandataires: "Mandataires", historique: "Historique", afaire: "À faire", feedback: "Feedback" };
// Les modes qui ne lisent pas la conversation ouverte : ils s'affichent sans en demander la lecture.
const SANS_LA_PAGE = ["notes", "calculatrice", "historique", "afaire", "feedback"];
const raccourci = () => (/Mac/.test(navigator.platform) ? "⌘ K" : "Ctrl K");

async function choisirMode(k, site) {
  if (k === "visio") return ouvrirVisio(site);
  await etats.set({ [cleMode()]: k });
  liens = [];
  return dessiner();
}
const retourAccueil = async () => { await etats.set({ [cleMode()]: "accueil" }); liens = []; $("lier").hidden = true; dessiner(); };
$("retour").addEventListener("click", retourAccueil);
// « Klocka » dans le titre ramène à l'accueil (6 déc. 2026, Jules).
$("fil-klocka").addEventListener("click", retourAccueil);
// Les conversations passées (9 déc. 2026, Jules : « une simple icône ») : la liste des siennes, puis une conversation en lecture.
let discussionVue = null;
let repriseVue = null;
$("historique").addEventListener("click", async () => { discussionVue = null; repriseVue = null; await etats.set({ [cleMode()]: "historique" }); dessiner(); });
// À faire et la calculatrice, deux boutons toujours là en haut (11 déc. 2026, Jules : « la calculatrice dans l'extension, de
// base un bouton toujours accessible »). Un second clic ramène à l'accueil.
const basculer = async (k) => { await etats.set({ [cleMode()]: modeCourant === k ? "accueil" : k }); liens = []; $("lier").hidden = true; dessiner(); };
$("afaire").addEventListener("click", () => basculer("afaire"));
$("calculer").addEventListener("click", () => basculer("calculatrice"));
// « Un problème ? », tout en bas de chaque écran de l'extension (29 nov. 2026, Jules) : la remarque s'écrit dans la fenêtre
// même et part dans le Feedback de Klocka (11 déc. 2026, Jules : « sans qu'on ait à quitter la page »). Rien d'autre ne s'y
// déclenche : Jules la lit et change son état à la main.
let modeAvantFeedback = null;
let feedback = { envoye: false, erreur: null };
$("feedback").addEventListener("click", async () => {
  if (modeCourant !== "feedback") modeAvantFeedback = modeCourant;
  feedback = { envoye: false, erreur: null };
  await etats.set({ [cleMode()]: "feedback" });
  await dessiner();
  zone.focus();
});
$("nouveau").addEventListener("click", () => envoyer("effacer"));

/** La page ouverte est un site du web, pas Klocka ni une page du navigateur. Sans l'accès aux sites, son adresse est cachée. */
function estPageWeb() {
  if (onglet && !onglet.url) return true;
  try {
    const u = new URL(onglet?.url || "");
    return /^https?:$/.test(u.protocol) && !/(^|\.)klocka\.immo$/.test(u.hostname) && u.origin !== new URL(r?.base || "https://app.klocka.immo").origin;
  } catch { return false; }
}

/**
 * L'accueil (6 déc. 2026, Jules, prototype validé : « le chat d'abord ») : c'est l'Assistant (« Klocka › Assistant »),
 * « Bonjour Prénom. », une phrase qui dit ce que l'extension voit, les raccourcis dessous (le premier, celui de la page,
 * allumé), la saisie en bas. Écrire envoie à l'Assistant ; sur une visio, la saisie demande avec qui, et le nom tapé
 * ouvre le panneau sur ce client. Plus d'ouverture d'office du panneau visio ni du mode Message.
 */
function accueil(genre, site, brut, reprendre = false) {
  const raccs = [];
  let ici;
  const nomSite = site?.nom || (() => { try { return new URL(onglet?.url || "").hostname.replace(/^www\./, ""); } catch { return "cette page"; } })();
  if (genre === "message") {
    const actif = !!(brut?.cle && r?.lieux?.[brut.cle]);
    const qui = prenom(brut?.dernier);
    if (actif) {
      ici = brut.site === "gmail" ? ["Je lis le mail ", el("b", {}, brut.sujet || brut.libelle || "ouvert"), ". "] : ["Je lis la conversation avec ", el("b", {}, brut.libelle), ". "];
      ici.push(el("button", { type: "button", classe: "lien-action", onclick: () => autoriser(brut.cle, false, { refuser: true }) }, "Ne plus lire"));
      const libelle = qui ? `Répondre à ${qui}` : "Écrire la réponse";
      raccs.push([libelle, () => repondreDepuisAccueil(libelle)]);
      // Appeler la personne du mail (11 déc. 2026, Jules) : le numéro sur le portable, la fenêtre d'appel qui enregistre.
      if (brut.site === "gmail" && brut.sujet && qui) raccs.push([`Appeler ${qui}`, () => appelerDuMail()]);
      // Une fiche reçue (8 déc. 2026, Jules) : elle entre dans Klocka sous ses yeux.
      if (brut.site === "gmail" && brut.pieces > 0) raccs.push(["Pré-analyser la fiche", () => demanderDepuisAccueil("Rentre cette fiche en pré-analyse")]);
    } else {
      // Un refus : rien n'est lu ni écrit ici, et on peut changer d'avis.
      ici = brut?.cle ? [brut.site === "gmail" ? "Je ne lis pas cette boîte." : "Je ne lis pas cette conversation."] : ["Tu es sur ", el("b", {}, nomSite), "."];
      raccs.push(brut?.cle ? ["Autoriser la lecture", () => autoriser(brut.cle, true)] : ["Message", () => choisirMode("message", site)]);
    }
    raccs.push(["Visio", () => ouvrirVisio(site)], ["Notes", () => choisirMode("notes", site)]);
  } else if (genre === "visio") {
    ici = ["Une visio sur ", el("b", {}, nomSite), "."];
    // « Enregistrer l'appel » en tête (14 déc. 2026, Jules : « plus simple ») : un clic, la transcription rangée sur la fiche.
    raccs.push(["Enregistrer l'appel", () => ouvrirVisio(site, { type: "enregistrement" })], ["Appel de stratégie", () => ouvrirVisio(site, { type: "decouverte" })], ["Présentation", () => ouvrirVisio(site, { type: "presentation" })], ["Notes", () => choisirMode("notes", site)]);
  } else {
    ici = ["Tu es sur ", el("b", {}, nomSite), "."];
    // « On l'a déjà ? Pour quel client ? » retiré de l'accueil le 9 déc. 2026 (Jules : « pas sûr que ce soit utile ») ; la phrase tapée marche encore.
    if (estPageWeb()) raccs.push(["Prospection", () => entrerProspection()], ["Annonces", () => entrerAnnonces()], ["Mandataires", () => entrerMandataires()], ["Ajouter l'agent au CRM", () => surLaPage("Ajoute cet agent au CRM")], ["Agent à appeler", () => surLaPage("Mets cet agent dans la liste d'appels")]);
    // Pas de Visio sur un site d'annonces ou d'agence (9 déc. 2026, Jules) : on y prospecte, on n'y est pas en visio.
    else raccs.push(["Visio", () => ouvrirVisio(site)]);
    raccs.push(["Notes", () => choisirMode("notes", site)]);
  }
  // L'essai d'un appel de stratégie, partout (12 déc. 2026, Jules : « un moyen facile d'accéder au mode essai ») : un onglet
  // Klocka où Paul et un client inventé jouent l'appel tout seuls ; transcription, questionnaire, puis l'après-appel.
  raccs.push(["Essai d'appel", () => lancerEssaiJoue()]);
  // La calculatrice est en haut, toujours là (11 déc. 2026). L'accueil s'ouvre à la place de la conversation : elle se reprend d'ici.
  if (reprendre) raccs.push(["Reprendre la conversation", () => choisirMode("assistant", site)]);
  return el("div", { classe: "accueil-chat" },
    el("div", { classe: "accueil-centre" },
      el("h1", { classe: "salut" }, prenomCompte ? `Bonjour ${prenomCompte}.` : "Bonjour."),
      el("p", { classe: "ici" }, ...ici),
      el("div", { classe: "raccourcis" }, raccs.map(([t, faire], i) => el("button", { type: "button", classe: `raccourci${i === 0 ? " premier" : ""}`, onclick: faire }, t)))));
}
// Le chat de l'Assistant, le même d'un onglet à l'autre (fond.js, cleChat).
const CHAT_LIBRE = "chat:panneau:libre";
/**
 * Une demande écrite depuis l'accueil ouvre une conversation neuve (11 déc. 2026, Jules : « ne pas arriver sur une conversation
 * quand on ouvre l'extension ») ; l'ancienne, déjà gardée, se retrouve dans l'historique ou par « Reprendre la conversation ».
 */
async function conversationNeuve() {
  const { [CHAT_LIBRE]: c } = await etats.get(CHAT_LIBRE);
  if (c?.messages?.length && !c.travail) await etats.remove(CHAT_LIBRE);
}
/** « Appeler … » sur un mail : le fond trouve le numéro, l'envoie au portable et ouvre la fenêtre d'appel. */
async function appelerDuMail() {
  const largeur = Math.min(1240, screen.availWidth - 40);
  const hauteur = Math.min(900, screen.availHeight - 40);
  fil.replaceChildren(ligne(frise(["Je cherche son numéro"], { enCours: true })));
  const r = await api.runtime.sendMessage({ quoi: "mail:appeler", tabId: onglet.id, largeur, hauteur, gauche: Math.round((screen.availWidth - largeur) / 2), haut: Math.round((screen.availHeight - hauteur) / 2) }).catch((e) => ({ error: e?.message || String(e) }));
  if (r?.error) { fil.replaceChildren(ligne(message(r.error), pilules([pilule("Revenir", () => dessiner())]))); return; }
  navigator.clipboard.writeText(r.telephone).catch(() => {});
  const dit = r.envoye ? `${r.telephone} est sur ton portable : touche la notification, puis mets le haut-parleur. L'appel s'enregistre dans sa fenêtre, comme le mode appel.` : `${r.telephone} copié (aucun portable relié pour la notification). L'appel s'enregistre dans sa fenêtre, comme le mode appel.`;
  fil.replaceChildren(ligne(el("div", { classe: "fait" }, icone(COCHE), el("div", {}, r.qui || "Appel", r.agence ? el("span", { classe: "detail" }, ` · ${r.agence}`) : null)), message(dit), pilules([pilule("Revenir", () => dessiner())])));
}
/** Une demande toute faite, depuis l'accueil : elle part à l'Assistant. */
async function demanderDepuisAccueil(texte) {
  await conversationNeuve();
  await etats.set({ [cleMode()]: "assistant" });
  await dessiner();
  envoyer("dire", { texte });
}
/** « Répondre à … » depuis l'accueil : le mode Message, puis la réponse demandée, comme sa pilule. */
async function repondreDepuisAccueil(libelle) {
  await etats.set({ [cleMode()]: "message" });
  await dessiner();
  envoyer("repondre", { libelle });
}
/** Le prénom du compte Klocka, pour « Bonjour … » : lu une fois, gardé dans le navigateur. */
let prenomCompte = null;
(async () => {
  try {
    const { prenom_compte: garde } = await api.storage.local.get("prenom_compte");
    if (garde) { prenomCompte = garde; return; }
    const moi = await klockaIci("/api/auth/me");
    const p = String(moi?.full_name || "").trim().split(/\s+/)[0];
    if (p) { prenomCompte = p; await api.storage.local.set({ prenom_compte: p }); const h = document.querySelector(".salut"); if (h) h.textContent = `Bonjour ${p}.`; }
  } catch { /* pas connecté : « Bonjour. » */ }
})();
const CHEVRON_DROITE = "m9 18 6-6-6-6";

// --- Notes (29 nov. 2026, Jules : « juste du texte libre, on n'écrit pas dans un chat ; vraiment comme l'onglet Note de
// l'Assistant ») : la même Note (BrouillonPerso), dans sa carte grise, enregistrée une seconde après la dernière frappe ;
// « Copier » en haut. -------------------------------------------------------------------------------------------------
let note = { charge: false, garde: "", texte: "", erreur: null };
let attenteNote = null;
async function chargerNote() {
  try { const r = await klockaIci("/api/fiche-dossier/brouillon"); note = { charge: true, garde: r.texte || "", texte: r.texte || "", erreur: null }; } catch (e) { note = { ...note, erreur: e.message }; }
}
async function enregistrerNote() {
  if (note.texte === note.garde) return;
  const t = note.texte;
  try { const r = await klockaIci("/api/fiche-dossier/brouillon", { methode: "PUT", corps: { texte: t } }); note.garde = r.texte; etatNote(note.texte === note.garde ? "Enregistrée" : ""); } catch (e) { etatNote(e.message, true); }
}
function etatNote(t, mal = false) { const x = document.querySelector(".etat-note"); if (x) { x.textContent = t; x.classList.toggle("rate", mal); } }
async function vueNotes(m) {
  if (!note.charge) await chargerNote();
  const champ = el("textarea", { classe: "champ-note", placeholder: "À vous maintenant", "aria-label": "La note", disabled: !note.charge });
  champ.value = note.texte;
  champ.addEventListener("input", (e) => {
    note.texte = e.target.value;
    etatNote("");
    clearTimeout(attenteNote);
    attenteNote = setTimeout(enregistrerNote, 1000);
  });
  const boutonCopier = el("button", { type: "button", classe: "copier-note", onclick: async (e) => {
    const z = champ;
    const passage = z.selectionEnd > z.selectionStart ? z.value.slice(z.selectionStart, z.selectionEnd) : z.value;
    if (!passage.trim()) return;
    await navigator.clipboard.writeText(passage.trim());
    const b = e.currentTarget;
    const avant = [...b.childNodes];
    b.replaceChildren(icone("M20 6 9 17l-5-5", 16, 2));
    setTimeout(() => b.replaceChildren(...avant), 1500);
  } }, "Copier");
  // Sans titre ni bouton Copier (6 déc. 2026, Jules) : la carte prend la hauteur, l'icône de copie sans fond en haut à
  // droite, l'état de l'enregistrement en petit en bas.
  boutonCopier.className = "copier-icone";
  boutonCopier.title = "Copier la note";
  boutonCopier.setAttribute("aria-label", "Copier la note");
  boutonCopier.replaceChildren(icone(["M8 8h11a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1z", "M16 8V5a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h3"], 16, 1.7));
  m.push(el("div", { classe: "note-libre" },
    el("div", { classe: "carte-note" }, champ, boutonCopier, el("span", { classe: "etat-note" + (note.erreur ? " rate" : "") }, note.erreur || ""))));
  setTimeout(() => { champ.focus(); champ.setSelectionRange(champ.value.length, champ.value.length); }, 30);
  return { ouverte: false, occupe: false };
}
// --- La calculatrice (7 déc. 2026, Jules : « rajoute ce mode calculatrice dans l'extension ») : calculatrice.js, la même que
// dans Gmail. Les chiffres du mail ou de la conversation ouverte, si sa lecture est autorisée. Sans IA ni réseau.
const etatCalcul = {};
async function vueCalculatrice(m, brut) {
  let texte = "";
  if (brut?.cle && r.lieux[brut.cle]) texte = (await onglets.sendMessage(onglet.id, { quoi: "lire" }).catch(() => null))?.fil || "";
  const c = globalThis.klockaCalculatrice.creer({ texte, etat: etatCalcul });
  m.push(c);
  setTimeout(() => c.querySelector("input")?.focus(), 30);
  return { ouverte: false, occupe: false };
}
// --- À faire (11 déc. 2026, Jules) : la même liste que « À faire » de l'Assistant, ses choses ouvertes ; un rond les coche, la
// saisie en ajoute une telle qu'on l'écrit (le jour se lit dans le texte). Sans IA.
const AUJOURDHUI = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
function quandAFaire(a) {
  if (!a.echeance) return null;
  if (a.echeance < AUJOURDHUI()) return "en retard";
  if (a.echeance === AUJOURDHUI()) return "aujourd'hui";
  return new Date(`${a.echeance}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
}
async function vueAFaire(m) {
  let actions;
  try { actions = (await klockaIci("/api/fiche-dossier/mes-actions")).actions || []; } catch (e) { m.push(ecranCentre(e.message)); return { ouverte: false, occupe: false }; }
  if (!actions.length) { m.push(ecranCentre("Rien à faire pour l'instant. Écris dessous ce que tu ne veux pas oublier.")); return { ouverte: true, occupe: false }; }
  m.push(el("div", { classe: "histo" }, actions.map((a) => {
    const quand = quandAFaire(a);
    // Les comptes rendus et les notifications gardées (« cr: », « notif: ») s'ouvrent dans Klocka : pas de rond ici.
    const cochable = !String(a.id).includes(":");
    const coche = cochable ? el("button", { type: "button", classe: "afaire-coche", title: "C'est fait", "aria-label": `Fait : ${a.titre}`, onclick: async (e) => {
      e.currentTarget.disabled = true;
      e.currentTarget.classList.add("faite");
      try { await klockaIci(`/api/fiche-dossier/actions/${encodeURIComponent(a.id)}`, { methode: "PATCH", corps: { statut: "faite" } }); } catch { /* la liste relue dit la vérité */ }
      setTimeout(dessiner, 350);
    } }, icone(COCHE, 12, 3)) : el("span", { classe: "afaire-coche vide" });
    const retard = quand === "en retard";
    const reste = [retard ? null : quand, a.pour, ...(a.fiches || []).map((f) => f.nom)].filter(Boolean).join(" · ");
    return el("div", { classe: "afaire-ligne" }, coche, el("div", { classe: "afaire-textes" },
      el("span", { classe: "afaire-titre" }, a.titre),
      reste || retard ? el("span", { classe: "histo-detail" }, retard ? el("span", { classe: "en-retard" }, "en retard") : null, retard && reste ? " · " : null, reste || null) : null));
  })));
  return { ouverte: true, occupe: false };
}
async function ajouterAFaire(texte) {
  zone.value = ""; ajuster(); majEnvoi();
  try { await klockaIci("/api/fiche-dossier/a-faire", { methode: "POST", corps: { texte } }); } catch (e) { zone.value = texte; ajuster(); majEnvoi(); fil.prepend(el("p", { classe: "note" }, e.message)); return; }
  dessiner();
}
// --- Feedback : la remarque, écrite ici, part dans le Feedback de Klocka. ------------------------------------------------
function vueFeedback(m) {
  const revenir = async () => { await etats.set({ [cleMode()]: modeAvantFeedback || "accueil" }); dessiner(); };
  if (feedback.envoye) {
    m.push(ligne(el("div", { classe: "fait" }, icone(COCHE), "Merci, c'est noté. Tu la retrouves dans la page Feedback de Klocka."), pilules([pilule("Revenir", revenir, { principale: true })])));
    return { ouverte: false, occupe: false };
  }
  m.push(ligne(message("Un problème, une idée ? Écris-le dessous : la remarque part dans le Feedback de Klocka, sans quitter la page."),
    feedback.erreur ? el("p", { classe: "note" }, feedback.erreur) : null,
    pilules([pilule("Annuler", revenir)])));
  return { ouverte: true, occupe: !!feedback.enCours };
}
async function envoyerFeedback(texte) {
  feedback = { envoye: false, erreur: null, enCours: true };
  zone.value = ""; ajuster();
  await dessiner();
  try {
    const moi = await klockaIci("/api/auth/me");
    const ou = NOMS_MODES[modeAvantFeedback] || "Accueil";
    await klockaIci("/api/entities/Suggestion", { methode: "POST", corps: { contenu: `Depuis l'extension (${ou}) : ${texte}`, statut: "nouveau", client_email: moi.email, client_name: moi.full_name || moi.email } });
    feedback = { envoye: true, erreur: null };
  } catch (e) {
    feedback = { envoye: false, erreur: e.message };
    zone.value = texte;
  }
  await dessiner();
  ajuster(); majEnvoi();
}
// --- Reprendre une conversation passée (11 déc. 2026) : elle redevient le chat de l'Assistant, avec son fil ; la suite
// s'ajoute à la même discussion et à la même conversation de la page Assistant.
async function reprendre(d, texte) {
  const { [CHAT_LIBRE]: c } = await etats.get(CHAT_LIBRE);
  if (c?.travail) { zone.value = texte; ajuster(); majEnvoi(); fil.append(el("p", { classe: "note" }, "Une réponse est en cours dans l'Assistant : attends qu'elle arrive, puis reprends.")); return; }
  if (!d.cle || c?.discussion !== d.cle) {
    const messages = (d.messages || []).filter((x) => !x.erreur && (x.texte || x.fait || x.brouillon?.texte)).slice(-60).map((x) => ({
      id: x.id, de: x.de, le: Date.parse(x.le || "") || Date.now(),
      ...(x.texte ? { texte: x.texte } : {}), ...(x.fait ? { fait: x.fait } : {}),
      ...(x.brouillon?.texte ? { brouillon: x.brouillon } : {}), ...(typeof x.note === "number" ? { note: x.note } : {}),
    }));
    await etats.set({ [CHAT_LIBRE]: { messages, travail: null, discussion: d.cle || null, conversation_id: d.conversation_id || null } });
  }
  discussionVue = null;
  repriseVue = null;
  await etats.set({ [cleMode()]: "assistant" });
  await dessiner();
  envoyer("dire", { texte });
}
// --- Prospection (9 déc. 2026, Jules : « on se balade sur les sites ; lui on l'a, lui on l'a pas ; appeler, ou ajouter au CRM ») ---
// Tant que le panneau est sur ce mode, chaque page ouverte est regardée : un tri gratuit (des mots de l'immobilier commercial),
// puis, si elle en parle, ses agents lus et cherchés dans Klocka. Chaque agent a sa carte et ses gestes.
async function entrerProspection() {
  if (!(await demanderSites())) { fil.replaceChildren(ligne(message("Sans l'accès aux sites, je ne vois pas les pages. Je ne les lis qu'en mode Prospection."))); return; }
  await choisirMode("prospection");
}
const enLecture = new Set();
async function vueProspection(m) {
  let url = null;
  try { url = new URL(onglet?.url || "").href.split("#")[0]; } catch { url = null; }
  const k = `prospection:${url}`;
  let r = url ? (await etats.get(k))[k] : null;
  if (!r && url && !enLecture.has(url)) {
    enLecture.add(url);
    envoyer("prospection:lire").then(() => { enLecture.delete(url); dessiner(); }, () => enLecture.delete(url));
  }
  if (!url || !estPageWeb()) { m.push(ecranCentre("Va sur un site d'agence ou d'annonces : je te dis qui on a déjà, et qui appeler.")); return { ouverte: false, occupe: false }; }
  if (r?.etat === "acces") { m.push(ecranCentre("Pour te dire qui on a, je dois pouvoir lire les sites.", { libelle: "Autoriser", faire: () => demanderSites().then(() => envoyer("prospection:lire", { refaire: true })).then(dessiner) })); return { ouverte: false, occupe: false }; }
  if (!r || r.etat === "lecture") { m.push(ligne(frise(["Je regarde la page"], { enCours: true }))); return { ouverte: false, occupe: true }; }
  if (r.etat === "erreur") { m.push(ligne(message(r.erreur), pilules([pilule("Réessayer", () => envoyer("prospection:lire", { refaire: true }).then(dessiner))]))); return { ouverte: false, occupe: false }; }
  if (r.etat === "vide" || r.etat === "hors") { m.push(ligne(message("Je ne lis rien sur cette page."))); return { ouverte: false, occupe: false }; }
  if (!r.agents?.length) {
    m.push(ligne(message(r.commerce === false ? "Pas d'immobilier commercial ici : je passe. Continue sur un autre site." : "De l'immobilier commercial, mais je ne vois ni agent ni agence à contacter sur cette page.")));
    return { ouverte: false, occupe: false };
  }
  if (r.bien) m.push(el("p", { classe: "note prospection-bien" }, r.bien));
  r.agents.forEach((a, i) => m.push(carteAgent(a, i, url)));
  return { ouverte: false, occupe: false };
}
// --- Les mandataires (10 déc. 2026, Jules : « aller sur un site mandataire et mettre ces mandataires dans un truc de prospection
// exprès ») : sur une recherche « local commercial » ou « murs », « Analyser la page » relève les annonces et leurs mandataires
// (au clic seulement, une lecture du petit modèle) ; on passe soi-même aux pages suivantes ; le classement est dans Klocka.
async function entrerMandataires() {
  if (!(await demanderSites())) { fil.replaceChildren(ligne(message("Sans l'accès aux sites, je ne peux pas lire les pages d'annonces."))); return; }
  await choisirMode("mandataires");
}
const prixCourt = (p) => (p ? (p >= 1000000 ? `${String(Math.round(p / 100000) / 10).replace(".", ",")} M€` : `${Math.round(p / 1000)} k€`) : "");
async function vueMandataires(m) {
  let url = null;
  try { url = new URL(onglet?.url || "").href.split("#")[0]; } catch { url = null; }
  if (!url || !estPageWeb()) { m.push(ecranCentre("Ouvre une recherche « local commercial » ou « murs » sur Leboncoin, IAD, SAFTI ou Capifrance, puis « Analyser la page ».")); return { ouverte: false, occupe: false }; }
  const k = `mandataires:${url}`;
  const r = (await etats.get(k))[k];
  const analyser = (mot = "Analyser la page", principale = true) => pilule(mot, async () => {
    const lu = envoyer("mandataires:analyser");
    setTimeout(dessiner, 200); // « Je lis les annonces de la page » pendant la lecture
    const x = await lu;
    if (x?.acces) await demanderSites().then(() => envoyer("mandataires:analyser"));
    dessiner();
  }, { principale });
  const classement = pilule("Voir le classement", () => envoyer("mandataires:classement"));
  if (r?.etat === "lecture") {
    const mot = r.analyse ? "Je compare avec la base" : r.total ? `Je passe sur chaque annonce, dans une fenêtre à part : ${r.lues || 0} sur ${r.total}` : "Je lis les annonces de la page";
    m.push(ligne(frise([mot], { enCours: true }), r.total && !r.analyse ? pilules([pilule("Arrêter et garder ce qui est lu", () => envoyer("annonces:arreter"))]) : null));
    return { ouverte: false, occupe: true };
  }
  if (!r) {
    m.push(ligne(message("Sur une page de résultats, je relève chaque annonce et son mandataire : le type de bien, le prix, le loyer, et s'il entre dans vos critères. Passe ensuite à la page suivante, à ton rythme."), pilules([analyser(), classement])));
    return { ouverte: false, occupe: false };
  }
  if (r.etat === "erreur") { m.push(ligne(message(r.erreur), pilules([analyser("Réessayer")]))); return { ouverte: false, occupe: false }; }
  m.push(ligne(message(`${r.annonces} annonce${r.annonces > 1 ? "s" : ""} lue${r.annonces > 1 ? "s" : ""}, ${r.dans_la_cible} dans vos critères, ${r.mandataires} mandataire${r.mandataires > 1 ? "s" : ""} nommé${r.mandataires > 1 ? "s" : ""}.`)));
  for (const t of (r.trouves || []).sort((a, b) => b.dans_la_cible - a.dans_la_cible)) {
    m.push(el("div", { classe: "carte carte-agent" },
      el("div", { classe: "agent-tete" }, el("span", { classe: `point-agent${t.dans_la_cible ? "" : " connu"}` }), el("div", { classe: "agent-nom" }, t.nom, el("span", { classe: "detail" }, [t.reseau, `${t.annonces} annonce${t.annonces > 1 ? "s" : ""}`, t.dans_la_cible ? `${t.dans_la_cible} dans les critères` : "hors critères"].filter(Boolean).join(" · "))))));
  }
  if (r.sans_nom?.length) {
    m.push(ligne(message(`${r.sans_nom.length} annonce${r.sans_nom.length > 1 ? "s" : ""} dans vos critères sans conseiller nommé : ouvre-la sur son site, puis « Analyser la page » dessus.`)));
    for (const a of r.sans_nom) m.push(el("div", { classe: "carte carte-agent connu" }, el("div", { classe: "agent-nom" }, a.titre || "Annonce", el("span", { classe: "detail" }, prixCourt(a.prix))), a.lien ? pilules([pilule("Ouvrir l'annonce", () => envoyer("mandataires:ouvrir", { lien: a.lien }))], true) : null));
  }
  m.push(ligne(pilules([classement, analyser("Analyser de nouveau", false)])));
  return { ouverte: false, occupe: false };
}

// --- Les annonces (17 déc. 2026, Jules : « cibler les personnes qu'on n'a pas encore en contact ») : sur une page de résultats,
// « Analyser » relève chaque annonce et qui la publie (au clic, une lecture du petit modèle) ; le code dit si on l'a déjà, en
// quatre étiquettes. Les inconnus sont cochés d'office ; « Ajouter » ; le premier mail s'écrit dans Klocka, Agents > Nouveaux.
async function entrerAnnonces() {
  if (!(await demanderSites())) { fil.replaceChildren(ligne(message("Sans l'accès aux sites, je ne peux pas lire les pages d'annonces."))); return; }
  await choisirMode("annonces");
}
const ETIQUETTES_ANNONCE = { inconnu: ["Inconnu", "à ajouter"], agence_connue: ["Agence connue, autre agent", "à vérifier"], en_base: ["En base, jamais de fiche", "à relancer"], envoie: ["Envoie déjà des fiches", "à laisser"] };
const TYPES_ANNONCE = { murs_loues: "Murs loués", murs_libres: "Murs libres", fonds: "Fonds de commerce", bureaux: "Bureaux" };
async function vueAnnonces(m) {
  let url = null;
  try { url = new URL(onglet?.url || "").href.split("#")[0]; } catch { url = null; }
  if (!url || !estPageWeb()) { m.push(ecranCentre("Ouvre une page de résultats « murs de commerce » sur un site d'annonces, puis « Analyser »." )); return { ouverte: false, occupe: false }; }
  const k = `annonces:${url}`;
  const r = (await etats.get(k))[k];
  const analyser = (mot = "Analyser", principale = true) => pilule(mot, async () => {
    const lu = envoyer("annonces:analyser");
    setTimeout(dessiner, 200); // « Je lis les annonces de la page » pendant la lecture
    const x = await lu;
    if (x?.acces) await demanderSites().then(() => envoyer("annonces:analyser"));
    dessiner();
  }, { principale });
  const nouveaux = pilule("Écrire aux nouveaux", () => envoyer("annonces:nouveaux"));
  if (r?.etat === "lecture") {
    const mot = r.analyse ? "Je compare avec la base" : r.total ? `Je passe sur chaque annonce, dans une fenêtre à part : ${r.lues || 0} sur ${r.total}` : "Je lis les annonces de la page";
    m.push(ligne(frise([mot], { enCours: true }), r.total && !r.analyse ? pilules([pilule("Arrêter et garder ce qui est lu", () => envoyer("annonces:arreter"))]) : null));
    return { ouverte: false, occupe: true };
  }
  if (!r) {
    m.push(ligne(message("Sur une page de résultats, je passe sur chaque annonce dans une fenêtre à part (trente au plus) pour voir qui la publie, puis je regarde si on l'a déjà : téléphone, site web, puis nom et ville. Tu coches, « Ajouter », et le mail s'écrit dans Klocka."), pilules([analyser(), nouveaux])));
    return { ouverte: false, occupe: false };
  }
  if (r.etat === "erreur") { m.push(ligne(message(r.erreur), pilules([analyser("Réessayer")]))); return { ouverte: false, occupe: false }; }
  const annonces = r.annonces || [];
  if (!annonces.length) { m.push(ligne(message("Je ne vois aucune annonce avec une agence ou un agent sur cette page."), pilules([analyser("Analyser de nouveau", false)]))); return { ouverte: false, occupe: false }; }
  const coches = new Set(r.coches || []);
  const ajoutees = new Set(r.ajoutees || []);
  const c = r.compte || {};
  const morceaux = [[c.inconnu, "inconnu", "inconnus"], [c.agence_connue, "agence connue", "agences connues"], [c.en_base, "en base", "en base"], [c.envoie, "envoie déjà", "envoient déjà"]].filter(([n]) => n).map(([n, un, plusieurs]) => `${n} ${n > 1 ? plusieurs : un}`);
  // Un agent, une carte, ses annonces dessous (17 déc. 2026, Jules : « ça a mis les trois mêmes »).
  const agents = r.agents || annonces.map((a) => ({ ...a, cles: [a.cle], annonces: [a] }));
  const nCoches = agents.filter((a) => a.cles.some((x) => coches.has(x))).length;
  const cocher = async (cles, oui) => {
    const g = (await etats.get(k))[k];
    const s = new Set(g?.coches || []);
    for (const cle of cles) { if (oui) s.add(cle); else s.delete(cle); }
    await etats.set({ [k]: { ...g, coches: [...s] } });
    dessiner();
  };
  const ajouter = async () => {
    const g = (await etats.get(k))[k];
    if (!g?.coches?.length) return;
    await etats.set({ [k]: { ...g, ajout_en_cours: true } });
    dessiner();
    await envoyer("annonces:ajouter", { url, cles: g.coches });
    const apres = (await etats.get(k))[k];
    await etats.set({ [k]: { ...apres, ajout_en_cours: false } });
    dessiner();
  };
  m.push(ligne(r.resume ? message(`${r.resume.titre} ${r.resume.lignes.join(" ; ")}.`) : message(`${annonces.length} annonce${annonces.length > 1 ? "s" : ""}, ${agents.length} agent${agents.length > 1 ? "s" : ""} : ${morceaux.join(", ")}.`),
    r.dernier_ajout ? message(`${r.dernier_ajout} agent${r.dernier_ajout > 1 ? "s" : ""} ajouté${r.dernier_ajout > 1 ? "s" : ""} : leur mail est prêt dans Klocka.`) : null,
    r.erreur_ajout ? message(r.erreur_ajout) : null,
    pilules([pilule(r.ajout_en_cours ? "J'ajoute…" : nCoches ? `Ajouter ${nCoches}` : "Ajouter", ajouter, { principale: true, desactivee: !nCoches || !!r.ajout_en_cours }), nouveaux, analyser("Analyser de nouveau", false)])));
  for (const a of agents) {
    const qui = a.agent || a.agence || "Annonce";
    const fait = a.cles.every((x) => ajoutees.has(x)) || a.ajoute;
    const [mot, action] = ETIQUETTES_ANNONCE[a.etiquette] || ["", ""];
    const villes = [...new Set(a.annonces.map((x) => x.ville).filter(Boolean))].join(", ");
    m.push(el("div", { classe: `carte carte-agent carte-annonce${a.etiquette === "inconnu" ? "" : " connu"}` },
      el("label", { classe: "annonce-tete" },
        fait ? el("span", { classe: "annonce-faite", title: "Déjà ajouté" }, icone(COCHE, 14, 2.4)) : el("input", { type: "checkbox", checked: a.cles.some((x) => coches.has(x)), "aria-label": `Cocher ${qui}`, onchange: (e) => cocher(a.cles, e.target.checked) }),
        el("div", { classe: "agent-nom" }, qui, el("span", { classe: "detail" }, [a.agent ? a.agence : null, a.annonces.length > 1 ? `${a.annonces.length} annonces` : villes].filter(Boolean).join(" · ")))),
      el("p", { classe: `annonce-etiquette ${a.etiquette}` }, fait ? "Ajouté : son mail est prêt dans Klocka" : `${mot} : ${action}`),
      a.etiquette !== "inconnu" && a.raison && !fait ? el("p", { classe: "message" }, a.raison) : null,
      ...a.annonces.map((x) => {
        const bien = [x.ville, TYPES_ANNONCE[x.type] || null, prixCourt(x.prix) || null, x.loyer ? `loyer ${prixCourt(x.loyer)} par an` : null, x.rendement ? `${String(x.rendement).replace(".", ",")} %` : null].filter(Boolean).join(" · ");
        return el("p", { classe: "annonce-bien" }, bien || x.titre || "Annonce", x.lien ? el("a", { href: "#", classe: "annonce-lien", onclick: (e) => { e.preventDefault(); envoyer("annonces:ouvrir", { lien: x.lien }); } }, "Ouvrir") : null);
      })));
  }
  return { ouverte: false, occupe: false };
}

function carteAgent(a, i, url) {
  const qui = [a.prenom, a.nom].filter(Boolean).join(" ") || a.agence;
  const geste = (quoi, plus = {}) => envoyer(quoi, { url, i, ...plus }).then((x) => { if (x?.error) etat.textContent = x.error; return x; });
  const etat = el("span", { classe: "note" });
  const appeler = (mot, principale = true) => pilule(mot, (e) => {
    const largeur = Math.min(1240, screen.availWidth - 40); const hauteur = Math.min(900, screen.availHeight - 40);
    geste("prospection:appeler", { largeur, hauteur, gauche: Math.round((screen.availWidth - largeur) / 2), haut: Math.round((screen.availHeight - hauteur) / 2) }).then((x) => {
      if (x?.telephone) navigator.clipboard.writeText(x.telephone).catch(() => {});
    });
    e.currentTarget.disabled = true;
  }, { principale });
  const numero = a.telephone || a.email;
  const appelable = !!a.telephone || !!a.liste;
  let gestes;
  if (a.appel) gestes = [el("span", { classe: "note" }, a.appel), appeler("Rappeler", false)];
  else if (a.crm_en_cours) gestes = [el("span", { classe: "note" }, "Klocka l'ajoute au CRM…")];
  else if (a.cherche) gestes = [el("span", { classe: "note" }, "Je cherche son numéro…")];
  else if (a.ajoute_crm) gestes = [el("span", { classe: "note" }, "C'est dans le CRM. On l'appelle maintenant ?"), appeler("Appeler")];
  else if (a.connu) gestes = [appelable ? appeler("Appeler quand même", false) : null, !a.crm ? pilule("Ajouter au CRM", () => geste("prospection:crm")) : null];
  else gestes = [
    appelable ? appeler("Appeler") : pilule("Cherche son numéro", () => geste("prospection:chercher"), { principale: true }),
    numero ? pilule("Ajouter au CRM", () => geste("prospection:crm")) : null,
    appelable && !a.range ? pilule("Plus tard", () => geste("prospection:plus_tard")) : null,
  ];
  return el("div", { classe: `carte carte-agent${a.connu ? " connu" : ""}` },
    el("div", { classe: "agent-tete" }, el("span", { classe: `point-agent${a.connu ? " connu" : ""}` }), el("div", { classe: "agent-nom" }, qui, el("span", { classe: "detail" }, [a.prenom || a.nom ? a.agence : null, a.poste, a.ville].filter(Boolean).join(" · ")))),
    numero ? el("p", { classe: "note" }, [a.telephone, a.email].filter(Boolean).join(" · "), a.trouve_sur_le_web ? " (trouvé sur le web)" : "") : a.rien_trouve ? el("p", { classe: "note" }, "Rien trouvé sur le web.") : null,
    el("p", { classe: "message" }, a.phrase || (a.connu ? "Déjà chez nous." : "Pas chez nous.")),
    pilules(gestes.filter(Boolean), true), etat);
}

// Fermer la fenêtre n'attend pas la seconde : ce qui est tapé part tout de suite.
window.addEventListener("pagehide", () => { if (modeCourant === "notes" && note.texte !== note.garde) enregistrerNote(); });

/** Klocka, appelé de la fenêtre même (la session du navigateur suffit). */
async function klockaIci(chemin, { methode = "GET", corps = null } = {}) {
  const { base } = await reglages();
  let rep;
  try {
    rep = await fetch(`${base.replace(/\/+$/, "")}${chemin}`, { method: methode, credentials: "include", headers: corps ? { "Content-Type": "application/json" } : {}, body: corps ? JSON.stringify(corps) : undefined });
  } catch { throw new Error(`Klocka ne répond pas à ${base}.`); }
  if (rep.status === 401 || rep.status === 403) throw new Error("Connecte-toi à Klocka dans ce navigateur, avec un compte de l'équipe.");
  const j = await rep.json().catch(() => ({}));
  if (!rep.ok) throw new Error(j.error || `Klocka a répondu ${rep.status}.`);
  return j;
}

// --- « Lier », dans l'assistant : comme le chat de la plateforme, ce qu'on écrit se range sur les fiches liées ---------
let liens = [];
const GROUPES = [["biens", "Biens"], ["agents", "Agents"], ["clients", "Clients"]];
function dessinerLiens() {
  $("bouton-lier").classList.toggle("lie", liens.length > 0);
  $("liens").replaceChildren(...liens.map((l) => el("span", { classe: "lien-pastille" }, l.nom,
    el("button", { type: "button", "aria-label": `Retirer ${l.nom}`, onclick: () => { liens = liens.filter((x) => x.cle !== l.cle); dessinerLiens(); chercherFiches(); } }, "×"))));
  zone.placeholder = modeCourant === "assistant" ? (liens.length ? `Ce que tu veux noter sur ${liens.map((l) => l.nom).join(", ")}` : "Demande-moi, ou lie une fiche pour y noter") : zone.placeholder;
}
let tourCherche = 0;
async function chercherFiches() {
  const q = $("cherche").value.trim();
  const moi = ++tourCherche;
  if (q.length < 2) { $("trouves").replaceChildren(el("p", { classe: "note" }, "Tape au moins deux lettres.")); return; }
  let r;
  try { r = await klockaIci(`/api/fiche-dossier/chercher?q=${encodeURIComponent(q)}`); } catch (e) { if (moi === tourCherche) $("trouves").replaceChildren(el("p", { classe: "note" }, e.message)); return; }
  if (moi !== tourCherche) return;
  const parties = GROUPES.filter(([k]) => (r[k] || []).length).map(([k, titre]) => [el("div", { classe: "groupe" }, titre), ...r[k].map((x) => {
    const lie = liens.some((l) => l.cle === x.cle);
    return el("button", { type: "button", classe: `trouve${lie ? " lie" : ""}`, onclick: () => {
      liens = lie ? liens.filter((l) => l.cle !== x.cle) : [...liens, { cle: x.cle, genre: x.genre, nom: x.nom }];
      dessinerLiens(); chercherFiches();
    } }, el("span", { classe: "nom-trouve" }, x.nom), x.detail ? el("span", { classe: "detail" }, x.detail) : null, lie ? icone(COCHE, 13, 2.4) : null);
  })]);
  $("trouves").replaceChildren(...(parties.length ? parties.flat() : [el("p", { classe: "note" }, "Rien trouvé.")]));
}
let attenteCherche = null;
$("cherche").addEventListener("input", () => { clearTimeout(attenteCherche); attenteCherche = setTimeout(chercherFiches, 250); });
$("cherche").addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); basculerLier(false); } });
function basculerLier(ouvrir = $("lier").hidden) {
  $("lier").hidden = !ouvrir;
  $("bouton-lier").setAttribute("aria-expanded", String(ouvrir));
  if (ouvrir) { $("cherche").value = ""; chercherFiches(); setTimeout(() => $("cherche").focus(), 0); } else zone.focus();
}
$("bouton-lier").addEventListener("click", () => basculerLier());

/**
 * Le mode visio : le panneau sur la page. Sur Meet ou Teams, il y est déjà (chargé avec la page) ; ailleurs, ou sur une
 * page ouverte avant l'extension, il s'y pose au clic (l'accès à l'onglet est donné par ce clic). Posé tard, il prend le
 * son que la page joue et le micro de Paul.
 */
async function ouvrirVisio(site, { auto = false, type = null, client = null } = {}) {
  // Firefox n'accorde pas seul l'accès à Meet ou Teams : la demande part dans le clic, avant toute attente. Ouvert
  // d'office (« Ouvrir directement »), pas de clic : l'accès doit déjà être là.
  const demande = site?.origine && !auto && api.permissions ? api.permissions.request({ origins: [site.origine] }).catch(() => false) : Promise.resolve(true);
  try {
    if (ouBrut?.site !== "visio") {
      await demande;
      await api.scripting.executeScript({ target: { tabId: onglet.id }, files: ["visio-page.js"], world: "MAIN" });
      await api.scripting.executeScript({ target: { tabId: onglet.id }, files: ["apparence.js", "etoiles.js", "visio.js"] });
    }
    await onglets.sendMessage(onglet.id, { quoi: "visio:ouvrir", ...(type ? { type } : {}), ...(client ? { client } : {}) });
    // Le panneau latéral reste ouvert, sur l'accueil ; la fenêtre surgissante ou à part se ferme.
    // Dans la page, le panneau reprend sa place tout seul ; sinon la fenêtre s'efface, puis se ferme, pendant que le
    // panneau glisse dans la page (29 nov. 2026, Jules : « une transition smooth »).
    if (!dansPage && !panneau) { document.body.classList.add("sortie"); setTimeout(() => window.close(), 160); }
    return true;
  } catch (e) {
    // Ouvert d'office sans l'accès à la page : l'accueil s'affiche, le clic sur Visio redemandera l'accès.
    if (auto) return false;
    fil.replaceChildren(ligne(message(`Je ne peux pas me poser sur cette page (${String(e?.message || e).slice(0, 120)}). Les pages du navigateur et des boutiques d'extensions me sont fermées.`)));
  }
}

/** L'essai joué : un onglet /VisioEssai?joue=strategie, le panneau s'y ouvre et l'appel se joue tout seul. */
async function lancerEssaiJoue() {
  try {
    const r = await api.runtime.sendMessage({ quoi: "visio:essai", joue: "strategie" });
    if (r?.error) throw new Error(r.error);
    if (!dansPage && !panneau) window.close();
  } catch (e) {
    fil.replaceChildren(ligne(message(`L'essai ne s'est pas ouvert (${String(e?.message || e).slice(0, 120)}).`)));
  }
}

// Deux dessins lancés coup sur coup (un réglage, puis son écho) : seul le dernier pose son contenu.
let tour = 0;
async function dessiner() {
  const moi = ++tour;
  const m = [];
  const lieu = [];
  let saisie = { ouverte: false, occupe: false };
  try { saisie = await construire(m, lieu); } finally {
    if (moi === tour) {
      const enBas = fil.scrollHeight - fil.scrollTop - fil.clientHeight < 40;
      $("lieu").replaceChildren(...lieu.flat().filter(Boolean));
      fil.replaceChildren(...m.flat().filter(Boolean));
      fil.classList.toggle("plein", modeCourant === "notes" || !modeCourant);
      // L'accueil dans la fenêtre de la barre : elle se règle sur sa hauteur (ni vide dessous, ni barre de défilement).
      const compact = !modeCourant && !seule && !dansPage && !panneau && !!fil.querySelector(".accueil");
      document.body.classList.toggle("compact", compact);
      $("saisie").classList.toggle("cachee", !saisie.ouverte);
      $("texte").disabled = saisie.occupe;
      if (modeCourant === "assistant") dessinerLiens();
      else if (modeCourant === "feedback") zone.placeholder = "Ce qui ne va pas, ou ton idée";
      else if (modeCourant === "afaire") zone.placeholder = "Ajouter une chose à faire, ex. rappeler Paul lundi";
      else if (modeCourant === "historique") zone.placeholder = "Écrire la suite de cette conversation";
      else if (accueilGenre) zone.placeholder = accueilGenre.genre === "visio" ? "Avec qui ? Dis-moi son nom…" : accueilGenre.genre === "message" ? "Demande-moi, ou dis « réponds-lui »…" : "Demande-moi : un dossier, une fiche, un rappel…";
      else zone.placeholder = "Dis-moi quoi faire, ex. plus court";
      majEnvoi();
      if (enBas || saisie.occupe) fil.scrollTop = fil.scrollHeight;
    }
  }
}

const JOUR = 86400000;
function quand(iso) {
  const d = new Date(iso || 0);
  if (Number.isNaN(d.getTime())) return "";
  const minuit = new Date(); minuit.setHours(0, 0, 0, 0);
  const heure = d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (d >= minuit) return `aujourd'hui, ${heure}`;
  if (d >= new Date(minuit.getTime() - JOUR)) return `hier, ${heure}`;
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}
const ouDiscussion = (d) => (d.mode === "message" ? { mail: "Gmail", gmail: "Gmail", whatsapp: "WhatsApp", gchat: "Google Chat" }[d.canal] || "Message" : "Assistant");
async function vueHistorique(m) {
  const ferme = { ouverte: false, occupe: false };
  try {
    if (discussionVue) {
      const d = await klockaIci(`/api/extension/discussions/${encodeURIComponent(discussionVue)}`);
      repriseVue = d;
      m.push(el("div", { classe: "histo-tete" },
        el("button", { type: "button", classe: "lien-action", onclick: () => { discussionVue = null; repriseVue = null; dessiner(); } }, "Toutes les conversations"),
        el("span", { classe: "histo-detail" }, [ouDiscussion(d), quand(d.maj_le)].filter(Boolean).join(" · "))));
      for (const x of d.messages || []) {
        if (x.de === "moi") { if (x.texte) m.push(el("div", { classe: "envoye" }, el("div", { classe: "bulle" }, x.texte))); continue; }
        if (x.fait) { m.push(ligne(el("div", { classe: "fait" }, icone(COCHE), el("div", {}, x.fait)))); continue; }
        const corps = [];
        if (x.brouillon?.texte) corps.push(el("div", { classe: "brouillon" }, x.brouillon.texte));
        if (x.texte) corps.push(message(x.texte));
        if (corps.length) m.push(ligne(...corps));
      }
      // On y ajoute des messages (11 déc. 2026, Jules : « pouvoir cliquer sur une ancienne conversation et ajouter des messages »).
      return { ouverte: true, occupe: false };
    }
    repriseVue = null;
    const { discussions = [] } = await klockaIci("/api/extension/discussions");
    if (!discussions.length) { m.push(ecranCentre("Pas encore de conversation passée. Elles s'ajoutent ici après chaque échange.")); return ferme; }
    m.push(el("div", { classe: "histo" }, discussions.map((d) => el("button", { type: "button", classe: "histo-ligne", onclick: () => { discussionVue = d.id; dessiner(); } },
      el("span", { classe: "histo-nom" }, d.premiere || d.titre || "Conversation"),
      el("span", { classe: "histo-detail" }, [ouDiscussion(d), quand(d.maj_le), `${d.nb} demande${d.nb > 1 ? "s" : ""}`].join(" · "))))));
  } catch (e) {
    m.push(ecranCentre(e?.message || "Klocka ne répond pas."));
  }
  return ferme;
}
/** Remplit le fil et la tête (la conversation, son état, son interrupteur) ; rend l'état de la saisie. */
async function construire(m, lieu) {
  r = await reglages();
  const ferme = { ouverte: false, occupe: false };
  if (!r.active) {
    $("retour").hidden = true;
    m.push(ecranCentre("Je suis éteint : je ne lis et n'écris rien, nulle part.", { libelle: "Rallumer l'extension", faire: () => api.storage.local.set({ active: true }) }));
    return ferme;
  }
  const brut = onglet ? await lieuOuvert() : null;
  ouBrut = brut;
  if (!onglet) { m.push(ecranCentre("Ouvre une page, puis clique de nouveau sur moi.")); return ferme; }
  const site = await siteDeLOnglet();
  const messagerie = brut && ["whatsapp", "gmail", "gchat"].includes(brut.site);
  const genre = messagerie || site?.messagerie ? "message" : brut?.site === "visio" || site?.visio ? "visio" : "page";
  let { [cleMode()]: mode } = await etats.get(cleMode());
  if (mode === "visio") mode = null;
  if (mode === "accueil") mode = null;
  // Le panneau a suivi la personne hors de la messagerie : il revient à l'accueil.
  if (panneau && mode === "message" && genre !== "message") mode = null;
  modeCourant = mode;
  $("retour").hidden = !mode;
  $("fil-mode").textContent = NOMS_MODES[mode] || "Assistant";
  $("afaire").setAttribute("aria-pressed", String(mode === "afaire"));
  $("calculer").setAttribute("aria-pressed", String(mode === "calculatrice"));
  $("nouveau").hidden = true;
  document.body.classList.toggle("dans-un-mode", !!mode);
  $("bouton-lier").hidden = mode !== "assistant";
  if (mode !== "assistant") { liens = []; $("lier").hidden = true; }
  dessinerLiens();
  accueilGenre = null;
  // L'autorisation d'abord (7 déc. 2026, Jules : « lorsqu'on arrive sur la conversation, on doit pouvoir faire comme avant,
  // autoriser à lire ou non »). Depuis l'accueil du 6 déc., on écrivait à l'Assistant sans l'avoir donnée : il ne voyait pas
  // la conversation et rendait un texte à copier au lieu de l'écrire dans la case. Vaut aussi quand on change de conversation.
  if (genre === "message" && !SANS_LA_PAGE.includes(mode)) {
    if (!messagerie && !sansLire) { ou = null; m.push(await sansReponse()); return ferme; }
    if (brut?.cle && !r.lieux[brut.cle] && (mode === "message" || !r.refus[brut.cle])) {
      const boite = brut.site === "gmail";
      ou = brut;
      m.push(ecranCentre(boite ? `Est-ce que je peux lire la boîte ${brut.cle.replace(/^gmail:/, "")} et y écrire tes brouillons\u00a0?` : `Est-ce que je peux lire la conversation avec ${brut.libelle} et écrire dans sa case\u00a0?`,
        { libelle: "Autoriser la lecture", faire: () => autoriser(brut.cle, true) },
        { libelle: "Ne pas lire", faire: async () => { if (mode === "message") await etats.set({ [cleMode()]: "accueil" }); await autoriser(brut.cle, false, { refuser: true }); } }));
      return ferme;
    }
  }
  if (!mode) {
    accueilGenre = { genre, site };
    const { [CHAT_LIBRE]: libre } = await etats.get(CHAT_LIBRE);
    m.push(accueil(genre, site, brut, !!libre?.messages?.length));
    return { ouverte: true, occupe: false };
  }
  if (mode === "afaire") return vueAFaire(m);
  if (mode === "feedback") return vueFeedback(m);
  if (mode === "notes") return vueNotes(m);
  if (mode === "historique") return vueHistorique(m);
  if (mode === "calculatrice") return vueCalculatrice(m, brut);
  if (mode === "prospection") return vueProspection(m);
  if (mode === "mandataires") return vueMandataires(m);
  if (mode === "annonces") return vueAnnonces(m);
  if (mode === "assistant") {
    ou = { site: "libre", cle: "libre", libelle: "Klock" };
    const { [cleChat()]: chat } = await etats.get(cleChat());
    // Une nouvelle conversation (l'ancienne reste dans l'Historique de l'Assistant) : le « + » de la barre.
    $("nouveau").hidden = !chat?.messages?.length;
    return remplirChat(m);
  }
  if (!messagerie) { ou = null; m.push(await sansReponse()); return ferme; }
  ou = brut;
  if (!ou.cle) { m.push(ecranCentre(ou.site === "gmail" ? "Ouvre un mail, et je t'aide à y répondre." : "Ouvre une conversation, et je t'aide à y répondre.")); return ferme; }
  // WhatsApp et Google Chat : une conversation, activée une à une ; Gmail : la boîte.
  const whatsapp = ou.site !== "gmail";
  const appli = ou.site === "gchat" ? "Google Chat" : "WhatsApp";
  lieu.push(
    el("div", { classe: "quoi" },
      el("div", { classe: "nom" }, whatsapp ? ou.libelle : ou.sujet || ou.libelle),
      el("div", { classe: "etat" }, el("span", { classe: "point lue" }), whatsapp ? `Conversation ${appli} lue` : "Mail lu")),
    // Les mails types (15 déc. 2026, Jules) : un mail ouvert, le menu les pose dans sa case de réponse (modeles-mails.js).
    !whatsapp && ou.sujet ? menuMailsTypes() : null,
    interrupteur(true, (v) => autoriser(ou.cle, v), whatsapp ? "Lire cette conversation" : "Lire cette boîte"),
  );
  return remplirChat(m);
}

/** Le menu des mails types : le choix part au fond, qui pose le texte dans Gmail puis rappelle ce qu'il faut vérifier. */
function menuMailsTypes() {
  const choix = el("select", { classe: "mails-types", title: "Poser un mail type dans la réponse", "aria-label": "Mail type",
    onchange: (e) => { const cle = e.target.value; e.target.value = ""; if (cle) envoyer("modele", { cle }); } },
  el("option", { value: "" }, "Mail type"),
  ...MODELES_MAILS.map((x) => el("option", { value: x.cle }, x.nom)));
  return choix;
}

/** Le fil du chat de ce lieu (conversation, boîte, ou mode message) ; rend l'état de la saisie. */
async function remplirChat(m) {
  const { [cleChat()]: chat } = await etats.get(cleChat());
  const messages = chat?.messages || [];
  const occupe = !!chat?.travail;
  if (!messages.length) m.push(ouverture(occupe));
  const dernierAssistant = [...messages].reverse().find((x) => x.de === "assistant");
  for (const x of messages) m.push(vueMessage(x, x === dernierAssistant && !occupe, occupe));
  if (occupe) {
    const vues = [...(chat.vives || [])];
    if (!vues.length || vues[vues.length - 1] !== chat.travail) vues.push(chat.travail);
    m.push(ligne(frise(vues, { enCours: true })));
  }
  return { ouverte: true, occupe };
}

// La saisie : Entrée envoie, Maj + Entrée passe à la ligne ; un clic dans le cadre met le curseur dans le champ.
const zone = $("texte");
const majEnvoi = () => { $("envoyer").disabled = zone.disabled || !zone.value.trim(); };
const ajuster = () => { zone.style.height = "auto"; zone.style.height = `${Math.min(zone.scrollHeight, 120)}px`; };
zone.addEventListener("input", () => { majEnvoi(); ajuster(); });
zone.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("saisie").requestSubmit(); } });
$("saisie").addEventListener("mousedown", (e) => { if (!e.target.closest("button, textarea")) { e.preventDefault(); zone.focus(); } });
$("saisie").addEventListener("submit", (e) => {
  e.preventDefault();
  const texte = zone.value.trim();
  if (!texte || zone.disabled) return;
  if (modeCourant === "feedback") { envoyerFeedback(texte); return; }
  if (modeCourant === "afaire") { ajouterAFaire(texte); return; }
  if (modeCourant === "historique" && repriseVue) { zone.value = ""; ajuster(); reprendre(repriseVue, texte); return; }
  // Depuis l'accueil : sur une visio, le nom ouvre le panneau sur ce client ; ailleurs, la question part à l'Assistant.
  if (accueilGenre) {
    const { genre, site } = accueilGenre;
    zone.value = "";
    ajuster();
    if (genre === "visio") { ouvrirVisio(site, { client: texte }); return; }
    conversationNeuve().then(() => etats.set({ [cleMode()]: "assistant" })).then(dessiner).then(() => envoyer("dire", { texte }));
    return;
  }
  envoyer("dire", { texte, ...(modeCourant === "assistant" && liens.length ? { liens } : {}) });
  liens = [];
  $("lier").hidden = true;
  dessinerLiens();
  zone.value = "";
  ajuster();
  majEnvoi();
});
$("fermer").addEventListener("click", () => {
  if (dansPage) window.parent.postMessage({ klocka: "fenetre", quoi: "fermer" }, "*");
  else window.close();
});
api.storage.onChanged.addListener((changes) => { if (Object.keys(changes).some((k) => (modeCourant === "prospection" && k.startsWith("prospection:")) || (modeCourant === "annonces" && k.startsWith("annonces:")) || k === cleChat() || k === "lieux" || k === "refus" || k === "active" || k === cleMode()) && modeCourant !== "notes") dessiner(); });

// La roue (28 nov. 2026, Jules : « une petite roue de paramètres en haut à gauche, pour zoomer plus ou moins ; et on doit
// pouvoir élargir, modifier les dimensions et déplacer l'extension comme on veut ») : la taille du texte, et « Ouvrir
// dans une fenêtre à part ». La fenêtre de la barre, le navigateur ne la laisse ni déplacer ni agrandir (800 × 600 au
// plus) ; la fenêtre à part se déplace et se redimensionne, et garde sa taille et sa place.
const seule = new URLSearchParams(location.search).has("seule");
// Le panneau latéral du navigateur (retiré le 29 nov., revenu le 7 déc. 2026 à la demande de Jules) : il reste ouvert et
// suit l'onglet actif de sa fenêtre.
const panneau = new URLSearchParams(location.search).has("panneau");
// Dans la page même, à la place du panneau visio (sa flèche « Revenir aux modes ») : l'onglet est celui du panneau.
const dansPage = new URLSearchParams(location.search).has("dansPage");
const ZOOMS = [0.8, 0.9, 1, 1.1, 1.2, 1.35, 1.5];
const FIREFOX = /Firefox\//.test(navigator.userAgent);
// Le panneau de Firefox pose sa carte à 8 px des bords, comme Chrome (fenetre.css, `carte-ff`).
const marges = () => (FIREFOX && panneau ? { l: 16, h: 8 } : { l: 0, h: 0 });
let zoom = 1;
function appliquerZoom() {
  document.documentElement.style.zoom = String(zoom);
  if (seule || dansPage || panneau) {
    document.body.style.width = `${(window.innerWidth - marges().l) / zoom}px`;
    document.body.style.height = `${(window.innerHeight - marges().h) / zoom}px`;
  } else {
    // Plus gros, la fenêtre de la barre garde sa hauteur : 600 px, c'est le plafond du navigateur.
    document.body.style.width = "400px";
    document.body.style.height = `${Math.floor(Math.min(580, 598 / zoom))}px`;
  }
  $("taux").textContent = `${Math.round(zoom * 100)} %`;
  $("moins").disabled = zoom <= ZOOMS[0];
  $("plus").disabled = zoom >= ZOOMS[ZOOMS.length - 1];
}
async function changerZoom(sens) {
  const i = ZOOMS.findIndex((z) => z >= zoom - 0.001);
  zoom = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, i + sens))];
  appliquerZoom();
  await api.storage.local.set({ zoom });
}
// L'apparence (29 nov. 2026, Jules) : sombre ou clair, et l'une des sept couleurs de la plateforme (apparence.js, commun au panneau).
const A = globalThis.klockaApparence;
let apparence = A.PAR_DEFAUT;
function majApparence(a) {
  apparence = A.propre(a);
  A.poser(document.documentElement, apparence);
  for (const b of $("themes").querySelectorAll("button")) b.setAttribute("aria-selected", String(b.dataset.theme === apparence.theme));
  // Les ronds restent en place d'un choix à l'autre : le clavier garde son focus.
  for (const b of $("teintes").children) {
    b.setAttribute("aria-checked", String(b.dataset.teinte === apparence.teinte));
    b.style.backgroundColor = `rgb(${A.TEINTES[b.dataset.teinte][apparence.theme].pastille})`;
  }
}
$("teintes").replaceChildren(...Object.entries(A.TEINTES).map(([k, x]) => el("button", { type: "button", role: "radio", classe: "pastille-teinte", title: x.nom, "aria-label": x.nom, "data-teinte": k, onclick: () => api.storage.local.set({ apparence: { ...apparence, teinte: k } }) })));
for (const b of $("themes").querySelectorAll("button")) b.addEventListener("click", () => api.storage.local.set({ apparence: { ...apparence, theme: b.dataset.theme } }));
api.storage.onChanged.addListener((c) => { if (c.apparence) majApparence(c.apparence.newValue); });
majApparence((await api.storage.local.get("apparence")).apparence);

// En ligne ou local (29 nov. 2026, Jules) : la Klocka à laquelle toute l'extension parle (fenêtre, fond, panneau visio).
async function majAdresse() {
  const { base } = await reglages();
  for (const b of $("adresses").querySelectorAll("button")) b.setAttribute("aria-selected", String(base.replace(/\/+$/, "") === b.dataset.base));
}
for (const b of $("adresses").querySelectorAll("button")) {
  b.addEventListener("click", async () => {
    await api.storage.local.set({ base: b.dataset.base });
    // Une autre Klocka : la Note et l'agenda se relisent là-bas.
    note.charge = false;
    await majAdresse();
    majAgenda();
    dessiner();
  });
}
majAdresse();
// La sorte de visio sur laquelle le panneau s'ouvre (29 nov. 2026, Jules) : Découverte, ou Présentation.
async function majVisioDefaut() {
  const { visio_type_defaut: t } = await api.storage.local.get("visio_type_defaut");
  const choisi = ["decouverte", "presentation", "enregistrement"].includes(t) ? t : "enregistrement";
  for (const b of $("visio-defaut").querySelectorAll("button")) b.setAttribute("aria-selected", String(b.dataset.type === choisi));
}
for (const b of $("visio-defaut").querySelectorAll("button")) b.addEventListener("click", async () => { await api.storage.local.set({ visio_type_defaut: b.dataset.type }); majVisioDefaut(); });
majVisioDefaut();
// La calculatrice qui apparaît d'elle-même dans Gmail (gmail-calcul.js) : oui, sauf si on l'arrête ici.
async function majCalculMails() {
  const { calcul_mails: oui } = await api.storage.local.get({ calcul_mails: true });
  for (const b of $("calcul-mails").querySelectorAll("button")) b.setAttribute("aria-selected", String((b.dataset.oui === "1") === (oui !== false)));
}
for (const b of $("calcul-mails").querySelectorAll("button")) b.addEventListener("click", async () => { await api.storage.local.set({ calcul_mails: b.dataset.oui === "1" }); majCalculMails(); });

// Option sur tous les sites (16 déc. 2026, Jules : « dans une autre page que l'app, on doit pouvoir accéder à Klocka en
// appuyant sur Option ») : l'accès aux sites, demandé une fois (le même que pour lire une page), puis la voix partout
// (fond.js, voixPartout). « Non » la retire des autres sites sans reprendre l'accès.
async function majVoixPartout() {
  const { voix_partout: veut } = await api.storage.local.get("voix_partout");
  await relireAcces();
  const oui = accesSites && veut !== false;
  for (const b of $("voix-partout").querySelectorAll("button")) b.setAttribute("aria-selected", String((b.dataset.oui === "1") === oui));
}
for (const b of $("voix-partout").querySelectorAll("button")) b.addEventListener("click", async () => {
  const oui = b.dataset.oui === "1";
  if (oui && !(await demanderSites())) { majVoixPartout(); return; }
  await api.storage.local.set({ voix_partout: oui });
  majVoixPartout();
});
majVoixPartout();
majCalculMails();
// Le choix ne se montre que sur une extension chargée en développement (celle de Jules) : installée normalement, elle
// parle toujours à Klocka en ligne.
api.management?.getSelf?.().then((moi) => { $("ligne-adresse").hidden = moi?.installType !== "development"; }).catch(() => {});

// L'agenda (29 nov. 2026, Jules : « Paul connecte son agenda ; sur Google Meet, à l'heure, le nom du client est déjà
// marqué ») : la connexion de Klocka (lecture seule de ses événements, celle des absences), ouverte dans un onglet.
async function majAgenda() {
  try {
    const r = await klockaIci("/api/auth/agenda/etat");
    $("etat-agenda").textContent = r.agenda ? `Connecté : ${r.agenda.email}` : "Pour la visio : le client de l'heure, déjà nommé";
    $("agenda").textContent = r.agenda ? "Changer" : "Connecter";
  } catch (e) { $("etat-agenda").textContent = e.message; }
}
$("agenda").addEventListener("click", async () => {
  const { base } = await reglages();
  await onglets.create({ url: `${base.replace(/\/+$/, "")}/api/auth/google/agenda` });
});
$("roue").addEventListener("click", () => setTimeout(() => { if (!$("menu").hidden) majAgenda(); }, 0));

$("moins").addEventListener("click", () => changerZoom(-1));
$("plus").addEventListener("click", () => changerZoom(1));
$("roue").addEventListener("click", (e) => { e.stopPropagation(); const ouvert = $("menu").hidden; $("menu").hidden = !ouvert; $("roue").setAttribute("aria-expanded", String(ouvert)); });
document.addEventListener("click", (e) => { if (!$("menu").hidden && !e.target.closest("#menu")) { $("menu").hidden = true; $("roue").setAttribute("aria-expanded", "false"); } });
$("detacher").hidden = seule || dansPage;
$("aide-detacher").hidden = seule || dansPage;
$("detacher").addEventListener("click", async () => {
  const { fenetre_place: p } = await api.storage.local.get("fenetre_place");
  await api.windows.create({ url: api.runtime.getURL(`fenetre.html?onglet=${onglet.id}&seule=1`), type: "popup", width: p?.w || 440, height: p?.h || 680, ...(p ? { left: p.x, top: p.y } : {}) });
  window.close();
});
// Le micro (2 déc. 2026, Jules : « qu'on ait le micro dans l'extension, on clique dessus et ça met une grande pop-up comme
// un appel en gros ») : la page d'appel de Klocka (/AppelFenetre), centrée dans une grande fenêtre à part, avec la session
// du navigateur ; la carte du mode appel pendant l'appel, puis la suite de l'appel. Le fond l'ouvre (posée dans une page,
// la fenêtre n'a pas l'API des fenêtres dans Firefox).
$("appel").addEventListener("click", async () => {
  const largeur = Math.min(1240, screen.availWidth - 40);
  const hauteur = Math.min(900, screen.availHeight - 40);
  const r = await api.runtime.sendMessage({ quoi: "appel:ouvrir", largeur, hauteur, gauche: Math.round((screen.availWidth - largeur) / 2), haut: Math.round((screen.availHeight - hauteur) / 2) }).catch((e) => ({ error: e?.message || String(e) }));
  if (r?.error) { fil.replaceChildren(ecranCentre(`La fenêtre d'appel ne s'est pas ouverte : ${r.error}`)); return; }
  if (!dansPage && !panneau) window.close();
});
if (dansPage || panneau) window.addEventListener("resize", appliquerZoom);
// Le navigateur donne déjà une croix au panneau.
$("fermer").hidden = panneau;
if (seule) {
  window.addEventListener("resize", appliquerZoom);
  // La place et la taille de la fenêtre à part, gardées pour la prochaine fois.
  let place = "";
  setInterval(() => {
    const p = { x: window.screenX, y: window.screenY, w: window.outerWidth, h: window.outerHeight };
    const t = JSON.stringify(p);
    if (t !== place) { place = t; api.storage.local.set({ fenetre_place: p }); }
  }, 1000);
}
// On change de conversation dans WhatsApp ou Google Chat : la fenêtre suit (la fenêtre à part reste ouverte longtemps).
setInterval(async () => {
  const n = await lieuOuvert();
  if ((n?.cle || null) !== (ouBrut?.cle || null) || n?.site !== ouBrut?.site || n?.dernier !== ouBrut?.dernier || (n?.sujet || null) !== (ouBrut?.sujet || null) || n?.aToi !== ouBrut?.aToi) dessiner();
}, 1500);

// `?onglet=` : la fenêtre posée sur un onglet donné (la fenêtre à part, et les essais hors de la barre).
const voulu = Number(new URLSearchParams(location.search).get("onglet"));
onglet = voulu ? await onglets.get(voulu) : (await onglets.query({ active: true, currentWindow: true }))[0];
zoom = ZOOMS.includes((await api.storage.local.get("zoom")).zoom) ? (await api.storage.local.get("zoom")).zoom : 1;
appliquerZoom();
if (seule || dansPage || panneau) document.body.classList.add("seule");
document.body.classList.toggle("panneau", panneau);
// Le fond transparent du panneau : voir fenetre.css.
const sombre = window.matchMedia("(prefers-color-scheme: dark)");
// Dans Firefox, le panneau se dessine comme celui de Chrome (9 déc. 2026, Jules : « exactement comme Chrome ») : le cadre du
// navigateur autour, et dedans une carte arrondie du gris du panneau de Chrome (fenetre.css, `carte-ff`).
const fondre = () => {
  document.body.classList.toggle("fondu", panneau && !FIREFOX && sombre.matches === (apparence.theme === "sombre"));
  document.body.classList.toggle("carte-ff", panneau && FIREFOX);
  document.body.classList.toggle("carte-ff-clair", panneau && FIREFOX && apparence.theme !== "sombre");
};
// Firefox met son fond standard derrière une page transparente, pas la couleur du thème choisi : on la lui demande. Un thème
// à deux versions (Alpenglow) annonce parfois la claire quand la sombre s'affiche : une couleur où le texte ne se lirait pas
// est ignorée, et le fond standard reste.
const teinterFond = async () => {
  const c = (await api.theme?.getCurrent?.().catch(() => null))?.colors || {};
  const v = c.sidebar || null;
  const css = Array.isArray(v) ? `rgb(${v.slice(0, 3).join(" ")})` : v;
  let garde = false;
  if (css && CSS.supports("color", css)) {
    const g = Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d");
    g.fillStyle = css;
    g.fillRect(0, 0, 1, 1);
    const [r1, v1, b1, a1] = g.getImageData(0, 0, 1, 1).data;
    const clarte = (0.299 * r1 + 0.587 * v1 + 0.114 * b1) / 255;
    // Dans Firefox, la couleur sert au cadre autour de la carte : toute couleur pleine convient.
    garde = a1 === 255 && (FIREFOX || (apparence.theme === "sombre" ? clarte < 0.3 : clarte > 0.75));
  }
  if (garde) document.documentElement.style.setProperty("--fond-navigateur", css);
  else document.documentElement.style.removeProperty("--fond-navigateur");
};
if (panneau) { teinterFond(); api.theme?.onUpdated?.addListener(() => teinterFond()); }
sombre.addEventListener("change", fondre);
api.storage.onChanged.addListener((c) => { if (c.apparence) { fondre(); if (panneau) teinterFond(); } });
fondre();
if (panneau) {
  // La fenêtre du panneau : un onglet choisi dans une autre ne le concerne pas.
  const fenetre = onglet?.windowId;
  const suivre = async (id) => {
    const t = await onglets.get(id).catch(() => null);
    if (!t?.active || t.windowId !== fenetre) return;
    const autre = t.id !== onglet?.id || t.url !== onglet?.url;
    onglet = t;
    sansLire = false;
    // Les Notes ne dépendent pas de la page : les redessiner ferait perdre le curseur.
    if (autre && modeCourant !== "notes" && modeCourant !== "calculatrice") dessiner();
  };
  api.tabs.onActivated.addListener(({ tabId, windowId }) => { if (windowId === fenetre) suivre(tabId); });
  api.tabs.onUpdated.addListener((id, change) => { if ((change.status === "complete" || change.url) && id === onglet?.id) { scriptsTentes.delete(id); suivre(id); } });
}
// À l'ouverture, l'accueil plutôt que la dernière conversation (11 déc. 2026, Jules) ; une réponse encore en cours se retrouve.
// Notes, calculatrice, À faire, Prospection et Mandataires restent où on les a laissés. Dans la page, le fond a déjà posé l'accueil.
if (!dansPage) {
  const { [cleMode()]: avant } = await etats.get(cleMode());
  const { [CHAT_LIBRE]: libre } = await etats.get(CHAT_LIBRE);
  if (["assistant", "message", "historique", "feedback"].includes(avant)) await etats.set({ [cleMode()]: avant === "assistant" && libre?.travail ? "assistant" : "accueil" });
}
await dessiner();
zone.focus();
