// Gmail : le fil ouvert. Rien n'est lu tant que la fenêtre de l'extension ne le demande, et le fond ne le demande que
// pour une boîte activée.
// Firefox et Safari parlent `browser`, Chrome `chrome` : le même code pour les trois.
const api = globalThis.browser ?? globalThis.chrome;

const compte = () => (/[\w.+-]+@[\w-]+\.[\w.-]+/.exec(document.title) || [null])[0];
const objet = () => document.querySelector("h2.hP")?.innerText.trim() || null;

// Les adresses des personnes du fil ouvert (expéditeurs et destinataires), sauf la sienne : un message pour quelqu'un
// d'autre ne va pas dans la réponse à ce fil.
function adressesDuFil() {
  if (!objet()) return [];
  const moi = (compte() || "").toLowerCase();
  const a = new Set();
  for (const el of document.querySelectorAll("div.adn [email]")) {
    const v = (el.getAttribute("email") || "").toLowerCase();
    if (v.includes("@") && v !== moi) a.add(v);
  }
  return [...a];
}

// Le texte d'une copie, hors de la page, n'a plus ses retours à la ligne (« 2 100 €Rentabilité 8 % ») : on les y remet.
function texteDeLaCopie(copie) {
  copie.querySelectorAll("style, script").forEach((x) => x.remove());
  copie.querySelectorAll("br").forEach((x) => x.replaceWith("\n"));
  copie.querySelectorAll("td, th").forEach((x) => x.append(" "));
  copie.querySelectorAll("div, p, li, tr, h1, h2, h3, h4").forEach((x) => { x.prepend("\n"); x.append("\n"); });
  return copie.textContent.replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function lire() {
  const morceaux = [];
  const noms = new Set();
  for (const m of document.querySelectorAll("div.adn")) {
    const de = m.querySelector("span.gD");
    const corps = m.querySelector("div.a3s");
    if (!corps) continue;
    const copie = corps.cloneNode(true);
    copie.querySelectorAll(".gmail_quote, blockquote, .gmail_signature").forEach((x) => x.remove());
    const nom = de?.getAttribute("name") || de?.innerText || "?";
    if (de?.getAttribute("email") !== compte()) noms.add(nom);
    const quand = m.querySelector("span.g3")?.getAttribute("title") || "";
    // Ses propres mails s'appellent « Vous » : Klocka y lit comment il tutoie ou vouvoie la personne.
    const moi = de?.getAttribute("email") && de.getAttribute("email") === compte();
    morceaux.push(`De : ${moi ? "Vous" : nom}${de?.getAttribute("email") && !moi ? ` <${de.getAttribute("email")}>` : ""}${quand ? `, ${quand}` : ""}\n${texteDeLaCopie(copie)}`);
  }
  return { titre: objet(), fil: morceaux.join("\n\n---\n\n"), participants: [...noms], messages: morceaux.length, brouillon: brouillonDe(caseOuverte()), ...gmailIds() };
}

// Le fil et ses pièces jointes (30 nov. 2026, Jules : lire une pièce jointe depuis l'extension). Gmail garde dans la page
// l'identifiant du fil et de chaque message que son API connaît (« legacy ») ; le serveur y lit les pièces avec l'accès de
// lecture de la boîte connectée. Les noms des pièces à l'écran disent seulement à l'assistant qu'il y en a.
function gmailIds() {
  const fil_id = document.querySelector("h2.hP[data-legacy-thread-id]")?.getAttribute("data-legacy-thread-id")
    || document.querySelector("[data-legacy-thread-id]")?.getAttribute("data-legacy-thread-id") || null;
  const messages_ids = [...document.querySelectorAll("div.adn[data-legacy-message-id], [data-legacy-message-id]")]
    .map((m) => m.getAttribute("data-legacy-message-id")).filter((v, i, a) => v && a.indexOf(v) === i);
  const pieces = new Set();
  // Le nom d'une pièce : le titre de sa vignette, ou l'attribut de téléchargement « type:nom:adresse ».
  for (const el of document.querySelectorAll("div.adn span.aV3, div.adn [download_url]")) {
    const n = el.getAttribute("download_url")?.split(":")[1] || el.innerText?.trim();
    if (n && n.length < 160) pieces.add(n);
  }
  return { compte: compte(), fil_id, messages_ids, pieces: [...pieces] };
}

// Le brouillon déjà dans la case (29 nov. 2026, Jules : « plus chaleureux doit reprendre le mail écrit, avec mes
// retouches, l'enlever et le réécrire ; pas en ajouter un ») : ce qui est avant la signature et le mail cité.
const FIN = '.gmail_quote, .gmail_signature, [data-smartmail="gmail_signature"], blockquote';
function avantLaFin(racine, fin) {
  const noeuds = [];
  for (const n of [...racine.childNodes]) {
    if (fin && n === fin) break;
    if (fin && n.contains?.(fin)) { noeuds.push(...avantLaFin(n, fin)); break; }
    noeuds.push(n);
  }
  return noeuds;
}
const texteDuNoeud = (n) => (n.nodeType === 1 ? n.innerText : n.textContent || "");
const brouillonDe = (champ) => (champ ? avantLaFin(champ, champ.querySelector(FIN)).map(texteDuNoeud).join("\n").replace(/\n{3,}/g, "\n\n").trim() : "");
function viderBrouillon(champ) {
  const fin = champ.querySelector(FIN);
  for (const n of avantLaFin(champ, fin)) n.remove();
  // La ligne vide avant la signature et le mail cité : le nouveau texte s'écrit en tête, au-dessus d'elle.
  if (fin) { const vide = document.createElement("div"); vide.append(document.createElement("br")); champ.prepend(vide); }
  champ.dispatchEvent(new InputEvent("input", { bubbles: true }));
}
const caseOuverte = () => (objet() ? caseDeReponse() : caseNouveau());

const attendre = (trouver, ms = 4000) => new Promise((ok) => {
  const debut = Date.now();
  const tour = () => { const x = trouver(); if (x || Date.now() - debut > ms) ok(x); else setTimeout(tour, 150); };
  tour();
});
const caseDeReponse = () => document.querySelector('div.adn ~ div div[contenteditable="true"][role="textbox"], div.M9 div[contenteditable="true"][role="textbox"], td.Bu div[contenteditable="true"][role="textbox"]');

// Un mail nouveau (aucun mail ouvert) : le corps de la fenêtre « Nouveau message », ouverte au besoin.
const caseNouveau = () => document.querySelector('div[role="dialog"] div[contenteditable="true"][role="textbox"], div.M9 div.Am[contenteditable="true"]');
// Le destinataire et l'objet d'une fenêtre « Nouveau message » (30 nov. 2026) : le champ « À » est une liste de
// personnes (on y tape l'adresse, puis Entrée en fait une étiquette), l'objet un champ simple.
function remplirChamp(champ, valeur) {
  if (!champ || !valeur) return false;
  champ.focus();
  const proto = Object.getPrototypeOf(champ);
  const pose = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (pose) pose.call(champ, valeur); else champ.value = valeur;
  champ.dispatchEvent(new Event("input", { bubbles: true }));
  champ.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}
function remplirEnTete(fenetre, { a = "", objet: sujet = "" } = {}) {
  const r = { a: false, objet: false };
  const champA = fenetre?.querySelector('input[aria-label^="À"], input[aria-label^="To"], input[name="to"], textarea[name="to"], div[name="to"] input, input[peoplekit-id]');
  if (a && champA && remplirChamp(champA, a)) {
    champA.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true }));
    champA.blur();
    r.a = true;
  }
  const champObjet = fenetre?.querySelector('input[name="subjectbox"]');
  if (sujet && champObjet) r.objet = remplirChamp(champObjet, sujet);
  return r;
}

// Les fenêtres « Nouveau message » ouvertes, et leurs destinataires (les étiquettes du champ « À » portent l'adresse).
const fenetreDe = (champ) => champ?.closest('div[role="dialog"], div.M9, table.iN') || null;
const casesNouveau = () => [...document.querySelectorAll('div[role="dialog"] div[contenteditable="true"][role="textbox"], div.M9 div.Am[contenteditable="true"]')];
function destinatairesDe(fenetre) {
  const a = new Set();
  for (const el of fenetre?.querySelectorAll("[email], [data-hovercard-id]") || []) {
    const v = (el.getAttribute("email") || el.getAttribute("data-hovercard-id") || "").toLowerCase();
    if (v.includes("@")) a.add(v);
  }
  for (const i of fenetre?.querySelectorAll('input[name="to"], input[aria-label^="À"], input[aria-label^="To"]') || []) if (i.value?.includes("@")) a.add(i.value.trim().toLowerCase());
  return a;
}
const boutonNouveau = () => document.querySelector('div[gh="cm"]')
  || [...document.querySelectorAll('div[role="button"]')].find((b) => /^(nouveau message|écrire|compose)$/i.test((b.innerText || "").trim()));

async function ecrireNouveau(texte, { force = false, a = "", objet: sujet = "" } = {}) {
  // Un mail nouveau alors qu'un autre est ouvert : une nouvelle fenêtre, jamais la réponse au fil ouvert. Une fenêtre
  // « Nouveau message » déjà ouverte pour le même destinataire est reprise (« plus chaleureux ») ; pour un autre, une
  // fenêtre de plus, sans toucher au brouillon déjà écrit (1er déc. 2026 : le mail à Paul prenait la fenêtre du mail à
  // Jules).
  const voulu = String(a || "").trim().toLowerCase();
  let champ = force
    ? (voulu ? casesNouveau().find((c) => destinatairesDe(fenetreDe(c)).has(voulu)) : null) || null
    : caseNouveau();
  const reprise = !!champ;
  if (!champ) {
    const avant = new Set(casesNouveau());
    const bouton = boutonNouveau();
    if (!bouton) return force ? { ok: false, raison: "Le bouton « Nouveau message » de Gmail est introuvable." } : false;
    bouton.click();
    champ = await attendre(() => casesNouveau().find((c) => !avant.has(c)), 5000);
    if (!champ) return force ? { ok: false, raison: "La fenêtre « Nouveau message » ne s'est pas ouverte." } : false;
  }
  if (champ && brouillonDe(champ)) viderBrouillon(champ);
  const fenetre = fenetreDe(champ);
  const entete = force && !reprise ? remplirEnTete(fenetre, { a, objet: sujet }) : { a: reprise, objet: reprise };
  const ok = !!champ && (await globalThis.klockaPoser(champ, texte, { remplacer: false }));
  return force ? { ok, ...entete, ...(ok ? {} : { raison: "Le texte n'a pas pris dans la fenêtre « Nouveau message »." }) } : ok;
}

async function ecrire(texte) {
  if (!objet()) return ecrireNouveau(texte);
  let champ = caseDeReponse();
  if (!champ) {
    // Le bouton « Répondre » sous le dernier mail, ou celui de la barre du mail (son nom est dans l'infobulle).
    const nomDe = (b) => (b.innerText || b.getAttribute("data-tooltip") || b.getAttribute("aria-label") || "").trim();
    const boutons = [...document.querySelectorAll('span.ams.bkH, span.ams[role="link"], div[role="button"][data-tooltip], div[role="button"][aria-label], span[role="link"][aria-label]')];
    const bouton = boutons.reverse().find((b) => /^(répondre|reply)$/i.test(nomDe(b)));
    if (!bouton) return false;
    bouton.click();
    champ = await attendre(caseDeReponse, 5000);
  }
  // Un brouillon déjà là (le précédent, retouché) : le nouveau prend sa place, la signature et le mail cité restent.
  if (champ && brouillonDe(champ)) viderBrouillon(champ);
  const ok = !!champ && (await globalThis.klockaPoser(champ, texte, { remplacer: false }));
  // Posé : on guette le mail que la personne enverra dans ce fil, pour apprendre de sa version.
  const sujet = objet();
  const moi = compte();
  if (ok && sujet && moi) {
    const corps = (m) => { const c = m.querySelector("div.a3s")?.cloneNode(true); if (!c) return ""; c.querySelectorAll(".gmail_quote, blockquote, .gmail_signature").forEach((x) => x.remove()); return c.innerText.trim(); };
    const noms = [...document.querySelectorAll("div.adn span.gD")].filter((x) => x.getAttribute("email") !== moi).map((x) => x.getAttribute("name") || x.innerText);
    globalThis.klockaGuetter({
      envoyes: () => [...document.querySelectorAll("div.adn")].filter((m) => m.querySelector("span.gD")?.getAttribute("email") === moi).map(corps).filter(Boolean),
      memeLieu: () => objet() === sujet, brouillon: texte, canal: "mail", pour: noms[noms.length - 1] || sujet, cle: `gmail:${moi}`,
    });
  }
  return ok;
}

// Pour la carte des fiches (gmail-fiche.js, 9 déc. 2026).
globalThis.klockaGmailIds = gmailIds;
globalThis.klockaObjetGmail = objet;
globalThis.klockaLireGmail = lire;

/**
 * Qui appeler dans le mail ouvert (11 déc. 2026) : le dernier à avoir écrit, hors soi, et le texte de ses messages avec leur
 * signature (là où est son numéro), sans les mails cités (là où serait le nôtre).
 */
function aAppeler() {
  const c = compte();
  const siens = [...document.querySelectorAll("div.adn")].filter((m) => { const e = m.querySelector("span.gD")?.getAttribute("email"); return e && e !== c && m.querySelector("div.a3s"); });
  const dernier = siens[siens.length - 1];
  if (!dernier) return null;
  const de = dernier.querySelector("span.gD");
  const email = de.getAttribute("email");
  const texte = siens.filter((m) => m.querySelector("span.gD").getAttribute("email") === email).map((m) => {
    const copie = m.querySelector("div.a3s").cloneNode(true);
    copie.querySelectorAll(".gmail_quote, blockquote").forEach((x) => x.remove());
    return texteDeLaCopie(copie);
  }).join("\n\n");
  return { email, nom: de.getAttribute("name") || de.innerText || null, texte };
}

api.runtime.onMessage.addListener((msg, _de, repondre) => {
  if (msg?.quoi === "ou") {
    const c = compte();
    const o = objet();
    const noms = [...document.querySelectorAll("div.adn span.gD")].filter((x) => x.getAttribute("email") !== c).map((x) => x.getAttribute("name") || x.innerText);
    repondre({ site: "gmail", cle: c ? `gmail:${c}` : null, libelle: c, sujet: o, dernier: noms[noms.length - 1] || null, adresses: adressesDuFil(), peutRanger: false, pieces: gmailIds().pieces.length });
  } else if (msg?.quoi === "lire") {
    repondre(lire());
  } else if (msg?.quoi === "appel:qui") {
    repondre(aAppeler());
  } else if (msg?.quoi === "ecrire") {
    if (msg.nouveau) { ecrireNouveau(msg.texte, { force: true, a: msg.a || "", objet: msg.objet || "" }).then((r) => repondre(r)); return true; }
    ecrire(msg.texte).then((ok) => repondre({ ok }));
    return true;
  }
  return false;
});
