// Le fond de l'extension : il lit l'écran par les scripts de page, parle à Klocka avec la session du navigateur, et tient
// le chat de chaque conversation (un fil par onglet et par conversation), pour que la fenêtre le retrouve si elle s'est
// fermée entre-temps. Il ne lit rien sur une page tant que l'extension est éteinte ou que la conversation n'est pas
// activée. Rien ne part jamais : un brouillon est posé dans la case de réponse, la personne l'envoie elle-même.

import { reglages } from "./reglages.js";
import { MODELES_MAILS } from "./modeles-mails.js";
// Firefox et Safari parlent `browser`, Chrome `chrome` : le même code pour les trois.
const api = globalThis.browser ?? globalThis.chrome;
// Les chats, le mode choisi, la fenêtre à part : la mémoire locale (29 nov. 2026 : la fenêtre posée dans une page n'a pas
// la mémoire de session dans Firefox, elle ne voyait pas les réponses du fond). Vidée au démarrage du navigateur (fond.js).
const etats = api.storage.local;

// L'Assistant n'a qu'une conversation, la même d'un onglet à l'autre (7 déc. 2026 : le panneau reste ouvert à côté).
export const cleChat = (tabId, lieu) => (lieu === "libre" ? "chat:panneau:libre" : `chat:${tabId}:${lieu}`);
const nouvelId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function lireChat(cle) {
  const { [cle]: c } = await etats.get(cle);
  return c || { messages: [], travail: null };
}
async function ecrireChat(cle, maj) {
  const c = await lireChat(cle);
  const suivant = typeof maj === "function" ? maj(c) : { ...c, ...maj };
  await etats.set({ [cle]: suivant });
  return suivant;
}
const ajouter = (cle, message) => ecrireChat(cle, (c) => ({ ...c, messages: [...c.messages, { id: nouvelId(), le: Date.now(), ...message }].slice(-60) }));
// Ce que fait l'assistant pendant qu'il travaille : `travail` (la ligne en cours) et `vives` (les étapes déjà passées,
// la frise de raisonnement du chat de la plateforme). Fini, les étapes passent sous la réponse.
const travail = (cle, texte) => ecrireChat(cle, (c) => ({ ...c, travail: texte, vives: texte ? c.vives || [] : [] }));
const etape = (cle, texte) => ecrireChat(cle, (c) => ({ ...c, travail: texte, vives: [...(c.vives || []), texte].slice(-30) }));

async function klocka(chemin, { methode = "GET", corps = null } = {}) {
  const { base } = await reglages();
  let r;
  try {
    r = await fetch(`${base.replace(/\/+$/, "")}${chemin}`, { method: methode, credentials: "include", headers: corps ? { "Content-Type": "application/json" } : {}, body: corps ? JSON.stringify(corps) : undefined });
  } catch {
    throw new Error(`Klocka ne répond pas à ${base}. Vérifie l'adresse dans les réglages.`);
  }
  if (r.status === 401 || r.status === 403) throw new Error("Connecte-toi à Klocka dans ce navigateur, avec un compte de l'équipe.");
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Klocka a répondu ${r.status}.`);
  return j;
}

const page = (tabId, msg) => api.tabs.sendMessage(tabId, msg);

/** Lit l'écran, seulement si l'extension est allumée et ce lieu (conversation, boîte) activé. */
async function lireSiPermis(tabId, { vide = false } = {}) {
  const { active, lieux } = await reglages();
  if (!active) throw new Error("L'extension est éteinte.");
  const ou = await page(tabId, { quoi: "ou" });
  if (!ou?.cle || !lieux[ou.cle]) throw new Error("Active d'abord l'extension pour cette conversation.");
  const lu = await page(tabId, { quoi: "lire" });
  // Gmail sans mail ouvert : un mail à écrire de zéro, rien à lire.
  // `vide` : une conversation autorisée où rien ne se lit encore (un premier message) ; on peut tout de même y écrire.
  if (!lu?.fil && ou.site !== "gmail" && !vide) throw new Error("Je ne vois aucun message à l'écran.");
  return { ou, lu: lu || { fil: "", titre: "" } };
}

/** Pour le mode Assistant : la conversation ouverte si elle est autorisée (ou le mail ouvert), sinon rien de la page. */
async function lirePageOuverte(tabId) {
  const rien = { ou: { site: "libre" }, lu: { fil: "", titre: "" } };
  try {
    const { ou, lu } = await lireSiPermis(tabId, { vide: true });
    return ["whatsapp", "gchat"].includes(ou?.site) || ou?.site === "gmail" ? { ou, lu } : rien;
  } catch {
    // Dans Gmail, on écrit même sans lire (15 déc. 2026, Jules : « lorsqu'on veut écrire un mail, ça ne le met pas dans la
    // boîte mail ») : sans mail ouvert ou sans « Lire cette boîte » (coupé après une réinstallation), le mail restait dans
    // le chat, à copier. Le brouillon va dans Gmail ; rien du mail n'est lu.
    const { active } = await reglages();
    const ou = active ? await page(tabId, { quoi: "ou" }).catch(() => null) : null;
    return ou?.site === "gmail" ? { ou: { ...ou, adresses: [], non_lue: true }, lu: { fil: "", titre: "" } } : rien;
  }
}

/** Le brouillon posé dans la case de réponse, et le message du chat qui le montre. */
async function poserBrouillon(tabId, cle, texte, message, suites) {
  const pose = await page(tabId, { quoi: "ecrire", texte }).catch(() => ({ ok: false }));
  const { site } = await page(tabId, { quoi: "ou" }).catch(() => ({}));
  await ajouter(cle, { de: "assistant", texte: message, brouillon: { texte, pose: !!pose?.ok, site: site || null }, suites });
}

const SUITES_BROUILLON = ["Plus court", "Plus chaleureux"];

// Le canal vu par Klocka : un mail (Gmail), un message WhatsApp, ou un message Google Chat entre collègues.
// « libre » : le mode message hors d'une messagerie (28 nov. 2026), sans rien lire de la page.
const canalDe = (site) => (site === "gmail" ? "mail" : site === "gchat" ? "chat" : site === "libre" ? "libre" : "whatsapp");

/**
 * Un mail type (15 déc. 2026, Jules) : posé tel quel dans la case de réponse, sans IA, puis ce qu'il faut vérifier. « Oui,
 * montrez-moi » repart au chat : la voie directe de Klocka (server/extension-direct.js) reconnaît la `memoire` et ouvre
 * l'offre du dossier à l'écran, sans l'assistant complet.
 */
async function poserModele(tabId, lieu, cleModele) {
  const x = MODELES_MAILS.find((y) => y.cle === cleModele);
  if (!x) return;
  const cle = cleChat(tabId, lieu);
  await ajouter(cle, { de: "moi", texte: `Mail type : ${x.nom.toLowerCase()}` });
  try {
    await lireSiPermis(tabId, { vide: true });
    await poserBrouillon(tabId, cle, x.texte, "", []);
    if (x.conseil) await ajouter(cle, { de: "assistant", texte: x.conseil, ...(x.verifier ? { suites: ["Oui, montrez-moi", "Non"], memoire: "- à l'écran : verifier_loi proposé après le mail type (apport et taux de la LOI du dossier)." } : {}) });
  } catch (e) {
    await ajouter(cle, { de: "assistant", texte: e.message, erreur: true });
  }
}

/** Une pilule « Répondre à Paul » : le brouillon, sans passer par le choix du geste. */
async function repondre(tabId, lieu, libelle) {
  const cle = cleChat(tabId, lieu);
  await ajouter(cle, { de: "moi", texte: libelle });
  await travail(cle, "J'écris la réponse…");
  try {
    const { ou, lu } = await lireSiPermis(tabId);
    await ecrireChat(cle, (c) => ({ ...c, titre: lu.titre || ou.libelle || c.titre || null, site: ou.site }));
    const r = await klocka("/api/extension/repondre", { methode: "POST", corps: { canal: canalDe(ou.site), titre: lu.titre || ou.libelle, fil: lu.fil, participants: lu.participants } });
    // « Ranger dans Klocka » ne se propose plus en pilule (28 nov. 2026, Jules : « je ne pense pas qu'ils le fassent ») ;
    // l'assistant sait encore le faire quand on le lui demande avec ses mots.
    await poserBrouillon(tabId, cle, r.texte, "", SUITES_BROUILLON);
  } catch (e) {
    await ajouter(cle, { de: "assistant", texte: e.message, erreur: true });
  } finally {
    await travail(cle, null);
  }
}

/** « Ranger dans Klocka » : la conversation passe par « Ce que j'en retiens », comme une note collée dans l'assistant. */
async function ranger(tabId, lieu, { libelle = "Ranger dans Klocka", demande = "", dejaDit = false } = {}) {
  const cle = cleChat(tabId, lieu);
  if (!dejaDit) await ajouter(cle, { de: "moi", texte: libelle });
  await travail(cle, "Je lis la conversation et je regarde ce qui revient à chaque fiche…");
  try {
    const { lu } = await lireSiPermis(tabId);
    const r = await klocka("/api/fiche-dossier/notes", { methode: "POST", corps: { texte: demande, conversation: lu.fil, libre: true } });
    if (r.nature !== "note") {
      await ajouter(cle, { de: "assistant", texte: "Je n'y vois rien à ranger sur une fiche." });
      return;
    }
    await ajouter(cle, { de: "assistant", texte: "Voilà ce que j'en retiens. Décoche ce que tu ne veux pas garder.", proposition: { note_id: r.note_id, contenu: r.proposition, etat: "ouverte" } });
  } catch (e) {
    await ajouter(cle, { de: "assistant", texte: e.message, erreur: true });
  } finally {
    await travail(cle, null);
  }
}

/** Klocka en flux : une ligne JSON par événement (étape, outil demandé au navigateur, résultat ou erreur). */
async function klockaFlux(chemin, corps, surLigne, signal = null) {
  const { base } = await reglages();
  let r;
  try {
    r = await fetch(`${base.replace(/\/+$/, "")}${chemin}`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps), ...(signal ? { signal } : {}) });
  } catch (e) {
    if (e?.name === "AbortError") throw e;
    throw new Error(`Klocka ne répond pas à ${base}. Vérifie l'adresse dans les réglages.`);
  }
  if (r.status === 401 || r.status === 403) throw new Error("Connecte-toi à Klocka dans ce navigateur, avec un compte de l'équipe.");
  if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})); throw new Error(j.error || `Klocka a répondu ${r.status}.`); }
  const lecteur = r.body.getReader();
  const dec = new TextDecoder();
  let reste = "";
  for (;;) {
    const { value, done } = await lecteur.read();
    if (done) break;
    reste += dec.decode(value, { stream: true });
    let i;
    while ((i = reste.indexOf("\n")) >= 0) {
      const ligne = reste.slice(0, i).trim();
      reste = reste.slice(i + 1);
      if (ligne) await surLigne(JSON.parse(ligne));
    }
  }
  if (reste.trim()) await surLigne(JSON.parse(reste.trim()));
}

// Le markdown est retiré à l'affichage, comme dans le chat de la plateforme : gras, italique, titres.
const sansMarkdown = (t) => String(t || "").replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1").replace(/^#{1,6}\s+/gm, "").replace(/`([^`]+)`/g, "$1");

/** Les conversations activées du même site (WhatsApp ou Google Chat) : leur nom, tel que dans l'en-tête. */
const conversationsActivees = (lieux, site) => {
  const debut = site === "gchat" ? "gchat:" : site === "whatsapp" ? "whatsapp:" : null;
  return debut ? Object.keys(lieux || {}).filter((k) => k.startsWith(debut)).map((k) => k.slice(debut.length)) : [];
};

/** Les scripts que le manifeste donne à un site, posés dans un onglet ouvert avant l'extension (Chrome ne le fait pas). */
async function assurerScripts(tabId, hote) {
  try { await page(tabId, { quoi: "ou" }); return true; } catch { /* aucun script */ }
  const bloc = (api.runtime.getManifest().content_scripts || []).find((c) => c.matches.includes(`https://${hote}/*`));
  if (!bloc || !api.scripting) return false;
  try { await api.scripting.executeScript({ target: { tabId }, files: bloc.js }); return true; } catch { return false; }
}
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

/**
 * Un message posé dans une conversation Google Chat nommée, depuis n'importe quel onglet : l'onglet Google Chat ouvert,
 * sinon un nouveau, en arrière-plan ; rien ne part, la personne relit et envoie.
 */
async function ecrireDansGoogleChat(nom, texte) {
  let [tab] = await api.tabs.query({ url: "https://chat.google.com/*" });
  const ouvert = !tab;
  if (!tab) tab = await api.tabs.create({ url: "https://chat.google.com/", active: false });
  // La page se charge, puis la liste des conversations : on réessaie quelques secondes.
  const fin = Date.now() + 25000;
  let dernier = { ok: false, error: "Google Chat ne répond pas : l'accès au site est peut-être à autoriser dans l'extension." };
  while (Date.now() < fin) {
    const t = await api.tabs.get(tab.id).catch(() => null);
    if (!t) return { ok: false, error: "L'onglet Google Chat s'est fermé." };
    if (t.status === "complete" && (await assurerScripts(tab.id, "chat.google.com"))) {
      const r = await page(tab.id, { quoi: "ecrireDans", nom, texte }).catch(() => null);
      if (r?.ok) return { ...r, ouvert };
      if (r) dernier = r;
      // Plusieurs conversations possibles : inutile d'attendre.
      if (r?.error && /Plusieurs/.test(r.error)) break;
    }
    await pause(800);
  }
  return { ...dernier, ouvert };
}

/** Un outil que l'assistant demande au navigateur : lire une autre conversation, poser un brouillon, ranger. */
async function outilNavigateur(tabId, lieu, ou, { nom, input = {} }, { surBrouillon = null } = {}) {
  const cle = cleChat(tabId, lieu);
  if (nom === "lire_page") return lirePageWeb(tabId);
  if (nom === "preanalyser_fiches_de_la_page") return lireFichesDeLaPage(tabId, input);
  if (nom === "lire_conversation_whatsapp") {
    if (ou.site !== "whatsapp" && ou.site !== "gchat") return { ok: false, error: "On n'est ni dans WhatsApp Web ni dans Google Chat." };
    const { lieux } = await reglages();
    const voulu = String(input.nom || "").trim().toLowerCase();
    const activees = conversationsActivees(lieux, ou.site);
    const titre = activees.find((t) => t.toLowerCase() === voulu) || activees.find((t) => t.toLowerCase().includes(voulu) || voulu.includes(t.toLowerCase()));
    if (!titre) return { ok: false, error: `« ${input.nom} » n'est pas activée dans l'extension : il faut l'ouvrir et allumer son interrupteur.` };
    return page(tabId, { quoi: "lireAutre", nom: titre }).catch(() => ({ ok: false, error: "Je n'ai pas pu ouvrir la conversation." }));
  }
  if (nom === "poser_brouillon") {
    const texte = String(input.texte || "").trim();
    if (!texte) return { ok: false, error: "Texte vide." };
    const noter = async (b) => {
      // Pendant une réponse de l'assistant, le brouillon rejoint sa réponse (un seul message, un seul portrait).
      if (surBrouillon) surBrouillon(b);
      else await ajouter(cle, { de: "assistant", texte: "", brouillon: b });
    };
    // Rien n'a pu être écrit : le texte est dans le chat avec « Copier » ; l'assistant ne le recopie pas (1er déc. 2026 :
    // il le redonnait en entier, retouché, sous le premier).
    const echec = (pourquoi) => ({ ok: false, error: `${pourquoi} Le texte est déjà montré dans le chat avec « Copier »${input.a ? ", avec l'adresse et l'objet" : ""} : ne le recopie pas et ne le résume pas ; dis en une phrase ce qui a bloqué.` });
    // Google Chat, depuis n'importe quelle page (1er déc. 2026, Maxime dans Gmail : « mets dans Google Chat »).
    const pour = String(input.pour || "").trim();
    if (input.canal === "gchat" && pour && !(ou.site === "gchat" && String(ou.libelle || "").toLowerCase() === pour.toLowerCase())) {
      const r = await ecrireDansGoogleChat(pour, texte).catch((e) => ({ ok: false, error: e?.message || String(e) }));
      await noter({ texte, pose: !!r.ok, site: "gchat", pour: r.conversation || pour });
      return r.ok
        ? { ok: true, pose: true, a_dire: `C'est écrit dans Google Chat, conversation « ${r.conversation} »${r.ouvert ? ", dans un onglet Google Chat ouvert pour l'occasion" : ", dans l'onglet Google Chat"} ; rien n'est parti. Une phrase pour le dire.` }
        : echec(r.error || "Je n'ai pas pu écrire dans Google Chat.");
    }
    if (ou.site === "libre") {
      await noter({ texte, pose: false, site: "libre" });
      return { ok: true, pose: false, a_dire: "Le message est montré dans le chat, à copier. Ne le recopie pas et ne le résume pas ; une phrase seulement si un doute est à signaler." };
    }
    // Un mail nouveau (30 nov. 2026) : une fenêtre « Nouveau message » avec le destinataire et l'objet, même si un autre
    // mail est ouvert. Aussi, d'office, pour une adresse qui n'est pas dans le fil ouvert (1er déc. 2026 : « résume le
    // dossier à Jules » partait dans la réponse au fil d'un autre).
    const a = String(input.a || "").trim();
    const horsDuFil = !!a && (!ou.sujet || !(ou.adresses || []).includes(a.toLowerCase()));
    const nouveau = ou.site === "gmail" && (!!input.nouveau || horsDuFil);
    const pose = await page(tabId, { quoi: "ecrire", texte, ...(nouveau ? { nouveau: true, a, objet: String(input.objet || "").trim() } : {}) }).catch(() => ({ ok: false }));
    await noter({ texte, pose: !!pose?.ok, site: ou.site, ...(nouveau ? { a, objet: String(input.objet || "").trim() } : {}) });
    // Le résultat dit au modèle quoi répondre : la personne lit le message dans la case, le chat ne le résume pas.
    if (pose?.ok) {
      return { ok: true, pose: true, ...(nouveau ? { nouveau_message: true, destinataire_pose: !!pose.a, objet_pose: !!pose.objet } : {}), a_dire: nouveau ? `C'est écrit dans une fenêtre « Nouveau message » de Gmail${pose.a ? "" : " (le destinataire n'a pas pu être rempli : dis-le, avec l'adresse)"}. Une phrase : à qui, et que c'est à relire avant d'envoyer.` : "C'est écrit dans la case ; l'extension l'affiche déjà. Ne dis rien de plus, sauf un doute précis à signaler (un nom, un dossier, un chiffre), en une phrase." };
    }
    return echec(pose?.raison || (nouveau ? "La fenêtre « Nouveau message » de Gmail est introuvable." : "La case de réponse est introuvable."));
  }
  if (nom === "ranger_conversation") {
    if (!ou.peutRanger) return { ok: false, error: "Un mail ne se range pas ici : il se transfère à sourcing@." };
    await ranger(tabId, lieu, { demande: String(input.demande || ""), dejaDit: true });
    return { ok: true, info: "La proposition est montrée dans le chat : la personne coche ce qu'elle garde, puis range." };
  }
  return { ok: false, error: `Outil inconnu : ${nom}` };
}

/**
 * Un message tapé : l'assistant de la plateforme (même moteur, mêmes outils : dossiers, projets, fiches, rappels), avec
 * la conversation ou le mail ouvert en contexte, et les trois outils du navigateur.
 */
async function dire(tabId, lieu, texte, liens = [], lirePage = false) {
  const cle = cleChat(tabId, lieu);
  const avant = (await lireChat(cle)).messages;
  await ajouter(cle, { de: "moi", texte, ...(liens.length ? { liens } : {}) });
  if (/^ranger dans klocka$/i.test(texte.trim())) return ranger(tabId, lieu, { dejaDit: true });
  // L'assistant (lieu « libre ») : chaque échange rejoint l'Historique de la page Assistant (29 nov. 2026, Jules).
  if (lieu === "libre") {
    // « Cette agence », « ce bien », « ici » (9 déc. 2026, Jules sur Bien'ici) : la page ouverte se lit d'office, quand l'accès aux
    // sites est donné ; l'assistant ne demande plus de quoi on parle.
    if (!lirePage && PARLE_DE_LA_PAGE.test(texte) && (await pageWeb(tabId)) && (await api.permissions?.contains?.({ origins: SITES_WEB }).catch(() => false))) lirePage = true;
    try {
      // Une fiche liée : ce qu'on écrit s'y range, comme une note liée dans le chat de la plateforme (« Ce que j'en
      // retiens », à cocher) ; une vraie demande repart à l'assistant.
      if (liens.length && (await noteLiee(cle, texte, liens))) return;
      await repondreAssistant(tabId, lieu, cle, avant, liens.length ? `${texte}\n\n(Lié à : ${liens.map((l) => l.nom).join(", ")})` : texte, lirePage);
    } finally { await garderHistorique(cle).catch(() => {}); }
    return;
  }
  await repondreAssistant(tabId, lieu, cle, avant, texte);
}

/** Une note sur les fiches liées : rend vrai si elle est rangée en proposition, faux si c'est une demande. */
async function noteLiee(cle, texte, liens) {
  await travail(cle, "Je range la note…");
  try {
    const r = await klocka("/api/fiche-dossier/notes", { methode: "POST", corps: { texte, liens: liens.map(({ cle: c, genre, nom }) => ({ cle: c, genre, nom })) } });
    if (r.nature !== "note") return false;
    await ajouter(cle, { de: "assistant", texte: "Voilà ce que j'en retiens. Décoche ce que tu ne veux pas garder.", proposition: { note_id: r.note_id, contenu: r.proposition, etat: "ouverte" } });
    return true;
  } catch (e) {
    await ajouter(cle, { de: "assistant", texte: e.message, erreur: true });
    return true;
  } finally {
    await travail(cle, null);
  }
}

/** Le fil de l'assistant de l'extension, enregistré comme une conversation de la page Assistant (son Historique). */
async function garderHistorique(cle) {
  const c = await lireChat(cle);
  const messages = c.messages.filter((m) => !m.erreur).map((m) => {
    const le = new Date(m.le || Date.now()).toISOString();
    if (m.de === "moi") return { role: "user", contenu: m.texte, le };
    const contenu = [m.fait, m.texte, m.brouillon?.texte ? `Le message, à copier :\n${m.brouillon.texte}` : null].filter(Boolean).join("\n\n");
    return { role: "assistant", contenu, le, ...(m.memoire ? { memoire: m.memoire } : {}) };
  }).filter((m) => m.contenu);
  if (!messages.some((m) => m.role === "user")) return;
  const r = await klocka("/api/assistant/conversations", { methode: "POST", corps: { id: c.conversation_id || null, messages } });
  if (r?.id && r.id !== c.conversation_id) await ecrireChat(cle, (x) => ({ ...x, conversation_id: r.id }));
}

/**
 * Le chat entier, gardé dans Klocka après chaque échange (1er déc. 2026, Jules : « voir les discussions, les messages
 * qu'ils ont mis dans l'extension ») : lu dans le Suivi > Extension. Le fil lu à l'écran ne part pas, seulement le chat.
 */
async function garderDiscussion(cle, lieu) {
  let c = await lireChat(cle);
  if (!c.messages.some((m) => m.de === "moi")) return;
  if (!c.discussion) c = await ecrireChat(cle, (x) => ({ ...x, discussion: x.discussion || `ext-${nouvelId()}` }));
  await klocka("/api/extension/discussion", { methode: "POST", corps: {
    cle: c.discussion, mode: lieu === "libre" ? "assistant" : "message",
    canal: c.site || (lieu === "libre" ? null : String(lieu || "").split(":")[0] || null), titre: c.titre || null, conversation_id: c.conversation_id || null,
    messages: c.messages.map(({ id, de, le, texte, fait, brouillon, proposition, erreur, note, avis }) => ({ id, de, le, texte, fait, brouillon, proposition: proposition ? { etat: proposition.etat } : null, erreur, note, avis })),
  } });
}

// L'annonce « Klocka prend le contrôle de votre écran », une fois par message (9 déc. 2026, Jules : « ça l'affiche trop ; on
// change de page, ça le remet ; une fois par message ») : la page lue, la recherche, l'onglet Klocka, le Drive et Yousign
// demandent ici avant de l'afficher. Sans message depuis dix minutes (Yousign lancé de Klocka), elle revient.
const CLE_ANNONCE = "annonce:message";
const nouveauMessage = () => etats.set({ [CLE_ANNONCE]: { le: Date.now(), vue: false } });
async function uneAnnonce() {
  const { [CLE_ANNONCE]: a } = await etats.get(CLE_ANNONCE);
  const frais = a && Date.now() - a.le < 10 * 60000;
  if (frais && a.vue) return false;
  await etats.set({ [CLE_ANNONCE]: { le: frais ? a.le : Date.now(), vue: true } });
  return true;
}

/** La carte des fiches de Gmail : la boîte lue ?, puis rentrer, pré-analyser, l'état. Rien ne part sans « Oui » sauf « déjà là ? ». */
async function pourFicheMail(msg, tabId = null) {
  const r = await reglages();
  const base = r.base.replace(/\/+$/, "");
  if (!r.active) return { ok: false };
  const corps = msg.corps || {};
  if (msg.quoi === "fiche-mail:peut") {
    if (!r.lieux[msg.cle]) return { ok: false };
    const d = await klocka("/api/extension/fiche-mail/deja", { methode: "POST", corps }).catch(() => null);
    return { ok: !!d, deja: d?.deja || null, base };
  }
  // Ce qui lit le mail (rentrer, documents, Data Room, Drive) : seulement pour la boîte que l'extension a le droit de lire.
  if (corps.compte !== undefined && !r.lieux[`gmail:${corps.compte}`]) return { error: "La lecture de cette boîte n'est pas autorisée dans l'extension." };
  // Les documents d'un dossier (9 déc. 2026) : le dossier du fil, puis la Data Room à l'écran, puis le Drive à l'écran.
  if (msg.quoi === "fiche-mail:documents") return { ...(await klocka("/api/extension/fiche-mail/documents", { methode: "POST", corps })), base };
  if (msg.quoi === "fiche-mail:verser") {
    await nouveauMessage();
    const v = await klocka("/api/extension/fiche-mail/verser", { methode: "POST", corps });
    if (!v.mission) return { error: v.dire || v.error || "Rien à ranger." };
    await ouvrirMission({ id: v.mission, chemin: `/TableauDeBord?mission=${encodeURIComponent(v.mission)}`, cle: cleChat(0, "libre"), lieu: "libre", source: tabId, tache: v.tache, gmail: { deal_id: corps.deal_id, titre: corps.titre_dossier || null, ids: corps } });
    return { ok: true };
  }
  if (msg.quoi === "fiche-mail:drive") {
    await nouveauMessage();
    const v = await klocka("/api/extension/fiche-mail/drive", { methode: "POST", corps });
    if (!v.drive_tache) return { error: v.error || "Le Drive ne s'ouvre pas." };
    await ouvrirDrive(cleChat(0, "libre"), v.drive_tache, { deja_plateforme: true, gmail: tabId });
    return { ok: true };
  }
  const chemin = { "fiche-mail:rentrer": "rentrer", "fiche-mail:preanalyser": "preanalyser", "fiche-mail:etat": "etat" }[msg.quoi];
  if (!chemin) return { error: "Inconnu." };
  return { ...(await klocka(`/api/extension/fiche-mail/${chemin}`, { methode: "POST", corps })), base };
}

async function repondreAssistant(tabId, lieu, cle, avant, texte, lirePage = false) {
  await nouveauMessage();
  await travail(cle, "Je regarde…");
  let brouillon = null;
  let mission = null;
  let web = null;
  const arret = new AbortController();
  try {
    // Le mode Assistant (lieu « libre ») ne lit rien hors d'une messagerie. Dans Gmail, WhatsApp ou Google Chat, avec la
    // boîte ou la conversation activée, il lit ce qui est ouvert et écrit dans sa case, comme le mode Message (1er déc.
    // 2026, Jules : « réponds au dernier mail de Pierre-Alexis » depuis l'Assistant, dans Gmail, donnait un texte à
    // copier sans avoir lu le mail).
    const { ou, lu } = lieu === "libre" ? await lirePageOuverte(tabId) : await lireSiPermis(tabId, { vide: true });
    if (ou.site !== "libre") await ecrireChat(cle, (c) => ({ ...c, titre: lu.titre || ou.libelle || c.titre || null, site: ou.site }));
    const { lieux } = await reglages();
    // Ce que ses outils avaient lu (une autre conversation, un dossier) revient avec chaque réponse : sans cela, il
    // croirait ne pas l'avoir fait.
    const historique = avant.filter((m) => !m.erreur).map((m) => ({ role: m.de === "moi" ? "user" : "assistant", contenu: m.texte || m.fait || (m.brouillon ? `(brouillon posé dans la case : ${m.brouillon.texte})` : ""), ...(m.memoire ? { memoire: m.memoire } : {}) })).filter((m) => m.contenu);
    let fin = null;
    // Hors d'une messagerie : l'adresse de la page ouverte ; son texte seulement si on vient de demander de la regarder.
    if (ou.site === "libre") web = await pageWeb(tabId);
    if (web) enCours.set(tabId, arret);
    let pageLue = null;
    if (web && lirePage) {
      const l = await lirePageWeb(tabId);
      if (!l.ok) { await ajouter(cle, { de: "assistant", texte: l.error, ...(l.permission ? { permission: texte } : {}) }); return; }
      pageLue = l.page;
    }
    await klockaFlux("/api/extension/assistant", {
      texte, historique,
      contexte: { ...(web ? { onglet_web: web, page_web: pageLue } : {}), ...(ou.non_lue ? { boite_non_lue: true, mail_ouvert: !!ou.sujet } : {}), pilote: true, canal: canalDe(ou.site), titre: lu.titre || ou.libelle, fil: lu.fil, brouillon: lu.brouillon || "", participants: lu.participants || [], compte: lu.compte || null, fil_id: lu.fil_id || null, messages_ids: lu.messages_ids || [], pieces: lu.pieces || [], conversations: conversationsActivees(lieux, ou.site) },
    }, async (l) => {
      if (l.etape) await etape(cle, l.etape);
      // Une mission (8 déc. 2026) : Klocka s'ouvre dès que l'assistant sait quoi faire, le pilote y travaille.
      // « Cherche son numéro » (9 déc. 2026, Jules : « on voit qu'il fait une recherche ») : la recherche s'ouvre sous ses yeux.
      else if (l.recherche) {
        mission = { id: "recherche" };
        const r = await chercherSurLeWeb(cle, tabId, l.recherche);
        if (r?.mission) { mission = { id: r.mission, tache: r.tache }; await ouvrirMission({ id: r.mission, chemin: `/TableauDeBord?mission=${encodeURIComponent(r.mission)}`, cle, lieu, source: tabId, web: !!web, tache: r.tache }); } else { mission = null; await ajouter(cle, { de: "assistant", texte: r?.dire || r?.error || "Je n'ai pas pu chercher.", suites: r?.suites || [] }); }
      }
      else if (l.mission) { mission = l.mission; await ouvrirMission({ id: l.mission.id, chemin: `/TableauDeBord?mission=${encodeURIComponent(l.mission.id)}`, cle, lieu, source: tabId, web: !!web, tache: l.mission.tache }); }
      // « Mets ces documents dans le Drive » (8 déc. 2026) : il s'ouvre tout de suite, à côté du panneau.
      else if (l.drive) ouvrirDrive(cle, l.drive).catch((e) => ajouter(cle, { de: "assistant", texte: e?.message || String(e), erreur: true }));
      else if (l.outil_navigateur) {
        const resultat = await outilNavigateur(tabId, lieu, ou, l.outil_navigateur, { surBrouillon: (b) => { brouillon = b; } });
        await travail(cle, "Je continue…");
        await klocka("/api/extension/outil", { methode: "POST", corps: { id: l.outil_navigateur.id, resultat } }).catch(() => {});
      } else if (l.resultat) fin = l.resultat;
      else if (l.erreur) throw new Error(l.erreur);
    }, arret.signal);
    // Le pilote répond lui-même : la phrase de l'assistant n'apporte rien.
    if (mission) return;
    // Une tâche à faire à l'écran (7 déc. 2026, Jules : « mon navigateur doit changer de page ») : Klocka s'ouvre, le pilote y travaille.
    if (fin?.piloter) {
      const id = nouvelId();
      mission = { id };
      await ouvrirMission({ id, chemin: `/TableauDeBord?piloter=${encodeURIComponent(fin.piloter)}&suivi=${id}`, cle, lieu, source: tabId });
    }
    // « Envoie sur Yousign » : Klocka s'ouvre sur « Qui signe ? » (8 déc. 2026).
    if (fin?.signer) {
      const { base } = await reglages();
      await api.tabs.create({ url: `${base.replace(/\/+$/, "")}/TableauDeBord?signer=${encodeURIComponent(fin.signer)}`, active: true });
    }
    // Un brouillon posé : de quoi le retoucher d'un clic.
    const { vives } = await lireChat(cle);
    // « Écrit dans WhatsApp » suffit : la phrase de l'assistant qui le redit (« c'est dans la case, à relire ») est tue.
    let dit = sansMarkdown(fin?.texte || "");
    if (brouillon?.pose && dit.length < 140 && /\b(case|relire|pos[ée]|[ée]crit|brouillon|rien n.est parti)\b/i.test(dit)) dit = "";
    if (dit || brouillon) await ajouter(cle, { de: "assistant", etapes: vives || [], brouillon, texte: dit, memoire: fin.memoire || null, suites: [...(fin.suites || []), ...((fin.outils || []).includes("poser_brouillon") ? SUITES_BROUILLON : [])] });
  } catch (e) {
    if (brouillon) await ajouter(cle, { de: "assistant", texte: "", brouillon });
    if (!mission) await ajouter(cle, e?.name === "AbortError" ? { de: "assistant", texte: "Arrêté." } : { de: "assistant", texte: e.message, erreur: true });
  } finally {
    enCours.delete(tabId);
    if (web && !mission) await page(tabId, { quoi: "annonce:fermer" }).catch(() => {});
    // Le pilote travaille encore : c'est lui qui dira qu'il a fini.
    if (!mission || !(await missionOuverte(mission.id))) await travail(cle, null);
  }
}

// --- La page web ouverte (8 déc. 2026, Jules : « sur une annonce, sur un site d'agence ») ------------------------------------------
// Elle n'est lue que lorsque la personne en parle, et seulement si elle a donné l'accès aux sites, une fois.
export const SITES_WEB = ["https://*/*", "http://*/*"];
const enCours = new Map(); // onglet -> ce qui arrête la demande
const PARLE_DE_LA_PAGE = /\b(cette|cet|ce|ces) (agence|agent|agents|annonce|annonces|bien|biens|local|locaux|murs|page|site|commerce|boutique|appartement|immeuble|conseill[eè]re?|n[eé]gociat(eur|rice)|mandataire|vendeur)\b|\bici\b|\bsur la page\b/i;
const SITES_A_NOUS = /^(web\.whatsapp\.com|mail\.google\.com|chat\.google\.com|meet\.google\.com|teams\.(live|microsoft)\.com|drive\.google\.com|yousign\.app)$/;

/**
 * L'adresse de la page de l'onglet, si c'est un site du web : ni Klocka, ni une messagerie, ni une page du navigateur. Sans l'accès
 * aux sites, le navigateur ne la donne pas : `INCONNUE`.
 */
const INCONNUE = "inconnue";
async function pageWeb(tabId) {
  const t = await api.tabs.get(tabId).catch(() => null);
  if (!t) return null;
  if (!t.url) return INCONNUE;
  let u;
  try { u = new URL(t.url); } catch { return null; }
  const { base } = await reglages();
  if (!/^https?:$/.test(u.protocol) || u.origin === new URL(base).origin || /(^|\.)klocka\.immo$/.test(u.hostname) || SITES_A_NOUS.test(u.hostname)) return null;
  return u.href.slice(0, 600);
}

/** Lue dans la page elle-même : son texte, ses numéros, ses mails, ses données d'annonce. Sans clic ni écriture. */
function extraireLaPage() {
  const net = (t) => String(t || "").replace(/[\t\u00a0\u202f ]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const un = (x) => [...new Set(x.map((y) => net(y)).filter(Boolean))].slice(0, 15);
  const corps = net(document.body?.innerText);
  const coeur = net((document.querySelector("main, article, [role=main]") || document.body)?.innerText);
  // Les parties de page isolées (« shadow DOM ») que l'on peut ouvrir : un numéro y est parfois affiché (9 déc. 2026).
  const racines = [document];
  for (let i = 0; i < racines.length && racines.length < 60; i += 1) for (const e of racines[i].querySelectorAll("*")) if (e.shadowRoot) racines.push(e.shadowRoot);
  const tous = (sel) => racines.flatMap((r) => [...r.querySelectorAll(sel)]);
  const liens = (debut) => tous(`a[href^="${debut}"]`).map((a) => { try { return decodeURIComponent(a.getAttribute("href").slice(debut.length).split("?")[0]); } catch { return ""; } });
  const cache = [...racines.slice(1).map((r) => r.textContent || ""), ...tous("[data-phone],[data-tel],[data-telephone],[aria-label],[title]").map((e) => [e.dataset.phone, e.dataset.tel, e.dataset.telephone, e.getAttribute("aria-label"), e.getAttribute("title")].filter(Boolean).join(" "))].join("\n");
  // Une page faite de parties isolées : leur texte compte aussi (11 déc. 2026).
  const texte = corps.length < 1500 ? net(`${corps}\n${racines.slice(1).map((r) => r.textContent || "").join("\n")}`) : corps;
  const donnees = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => s.textContent.trim()).filter((t) => /offer|price|realestate|residence|product|organization|person|address/i.test(t)).join("\n").slice(0, 4000);
  return {
    url: location.href, titre: document.title, donnees,
    // Toute la page quand elle tient : une fiche affichée hors du cadre principal (une fenêtre posée sur la liste) se perdait
    // (11 déc. 2026, Jules sur une fiche Korn : « il y avait tout de mis »).
    texte: (texte.length <= 18000 || coeur.length <= 600 ? texte : `${coeur}\n\n${texte.slice(-1500)}`).slice(0, 18000),
    telephones: un([...liens("tel:"), ...(`${texte}\n${cache}`.match(/(?:\+33\s?(?:\(0\)\s?)?|0)[1-9](?:[\s.-]?\d{2}){4}/g) || [])]),
    mails: un([...liens("mailto:"), ...(texte.match(/[\w.+-]+@[\w-]+\.[\w.-]+\w/g) || [])]),
  };
}

/**
 * La page et ses cadres intégrés (11 déc. 2026) : une fiche d'agence s'affiche souvent dans un cadre venu d'un autre site, que la
 * lecture du seul cadre principal ne voyait pas (le titre et un numéro, rien d'autre).
 */
async function extraireToutesLesFrames(tabId) {
  let rs;
  try { rs = await api.scripting.executeScript({ target: { tabId, allFrames: true }, func: extraireLaPage }); } catch { rs = await api.scripting.executeScript({ target: { tabId }, func: extraireLaPage }); }
  const principal = (rs.find((r) => r.frameId === 0) || rs[0])?.result || null;
  const autres = rs.filter((r) => r.frameId !== 0 && r.result && String(r.result.texte || "").length > 200).map((r) => r.result);
  if (!principal || !autres.length) return principal || autres[0] || null;
  const un = (x) => [...new Set(x.filter(Boolean))].slice(0, 15);
  const toutes = [principal, ...autres];
  return {
    ...principal,
    texte: toutes.map((p) => p.texte).filter(Boolean).join("\n\n").slice(0, 18000),
    telephones: un(toutes.flatMap((p) => p.telephones || [])), mails: un(toutes.flatMap((p) => p.mails || [])),
    donnees: toutes.map((p) => p.donnees).filter(Boolean).join("\n").slice(0, 4000),
  };
}

/** Les liens des fiches d'une liste d'annonces : les « voir plus », sinon les liens des cartes qui portent un prix. Lu dans la page. */
function liensDesFiches(max = 10) {
  const ici = location.href.split("#")[0];
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const adresse = (a) => { try { const u = new URL(a.getAttribute("href"), location.href); const h = u.href.split("#")[0]; return /^https?:$/.test(u.protocol) && h !== ici ? h : null; } catch { return null; } };
  const uniques = (x) => [...new Set(x.filter(Boolean))];
  const liens = [...document.querySelectorAll("a[href]")].filter(visible);
  const VOIR = /voir (plus|le bien|l.annonce|la fiche|le d[ée]tail|d[ée]tails?|l.offre)|en savoir plus|plus d.infos?|^\s*d[ée]tails?\s*$|consulter|d[ée]couvrir (le bien|l.offre|l.annonce)/i;
  const voir = uniques(liens.filter((a) => VOIR.test(`${a.innerText || ""} ${a.getAttribute("aria-label") || ""} ${a.getAttribute("title") || ""}`)).map(adresse));
  if (voir.length >= 2) return voir.slice(0, max);
  const PRIX = /\d[\d\s.\u00a0\u202f]{2,}\s?€/;
  const cartes = uniques(liens.map((a) => {
    for (let e = a, i = 0; e && i < 6; e = e.parentElement, i += 1) { const t = e.innerText || ""; if (t.length > 1500) break; if (PRIX.test(t)) return adresse(a); }
    return null;
  }));
  return (cartes.length >= 2 ? cartes : voir).slice(0, max);
}

/** Une fiche ouverte à part, sans la montrer : chargée, lue, refermée. */
async function lireUneFiche(url, depuis) {
  const t = await api.tabs.create({ url, active: false, ...(depuis ? { windowId: depuis.windowId, index: depuis.index + 1 } : {}) });
  try {
    for (let i = 0; i < 50; i += 1) { await pause(250); const x = await api.tabs.get(t.id).catch(() => null); if (!x) return null; if (x.status === "complete") break; }
    await pause(900);
    return await extraireToutesLesFrames(t.id);
  } catch { return null; } finally { api.tabs.remove(t.id).catch(() => {}); }
}

/**
 * « Préanalyse ces fiches » (11 déc. 2026, Jules : « j'avais juste les prix et un bouton voir plus ») : sur une liste, chaque fiche
 * s'ouvre à part et se lit, dix au plus, quatre à la fois ; sinon la page ouverte. Klocka fait le reste.
 */
async function lireFichesDeLaPage(tabId, { plusieurs = false } = {}) {
  const ouverte = await lirePageWeb(tabId);
  if (!ouverte.ok) return ouverte;
  if (!plusieurs) return { ok: true, pages: [ouverte.page] };
  let liens = [];
  try { liens = (await api.scripting.executeScript({ target: { tabId }, func: liensDesFiches }))[0]?.result || []; } catch { /* lue sans ses liens */ }
  if (!liens.length) return { ok: true, pages: [ouverte.page], seule: true };
  const depuis = await api.tabs.get(tabId).catch(() => null);
  const pages = new Array(liens.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(4, liens.length) }, async () => {
    while (i < liens.length) { const k = i; i += 1; pages[k] = await lireUneFiche(liens[k], depuis); }
  }));
  const lues = pages.filter((p) => p?.texte);
  if (!lues.length) return { ok: false, error: "Les fiches de cette page ne s'ouvrent pas à part : ouvre-en une, puis redemande." };
  return { ok: true, pages: lues, liens: liens.length };
}

async function lirePageWeb(tabId) {
  const url = await pageWeb(tabId);
  if (!url) return { ok: false, error: "Il n'y a pas de page web à lire dans cet onglet." };
  const acces = async () => url !== INCONNUE && (!api.permissions?.contains || (await api.permissions.contains({ origins: [`${new URL(url).origin}/*`] }).catch(() => true)));
  try {
    const lue = await extraireToutesLesFrames(tabId);
    if (!lue?.texte) return { ok: false, error: "Je ne lis rien sur cette page : elle est vide, ou pas encore chargée." };
    // Le calque se pose ensuite : la page est déjà lue, son texte à lui n'y est pas.
    try { await api.scripting.executeScript({ target: { tabId }, files: ["apparence.js", "calque.js", "annonce.js"] }); await page(tabId, { quoi: "annonce:lire" }); } catch { /* sans le calque */ }
    return { ok: true, page: lue };
  } catch (e) {
    if (await acces()) return { ok: false, error: `Cette page ne se laisse pas lire (${String(e?.message || e).slice(0, 100)}).` };
    return { ok: false, permission: true, error: "Je n'ai pas encore le droit de lire les pages web. Je n'en lis une que quand tu me le demandes." };
  }
}

/** La recherche d'un numéro, à l'écran : Google s'ouvre à côté, le calque montre ce qu'il lit, puis Klocka reprend la page lue. */
async function chercherSurLeWeb(cle, tabId, { q, qui }) {
  await etape(cle, `Je cherche le numéro de ${qui}`);
  const t = await api.tabs.get(tabId).catch(() => null);
  const onglet = await api.tabs.create({ url: `https://www.google.com/search?hl=fr&q=${encodeURIComponent(q)}`, active: true, ...(t ? { index: t.index + 1, windowId: t.windowId } : {}) });
  for (let i = 0; i < 40; i += 1) { await pause(300); const x = await api.tabs.get(onglet.id).catch(() => null); if (!x) return { dire: "La recherche a été fermée." }; if (x.status === "complete") break; }
  let lue = null;
  try {
    await api.scripting.executeScript({ target: { tabId: onglet.id }, files: ["apparence.js", "calque.js", "annonce.js"] });
    await page(onglet.id, { quoi: "annonce:chercher", qui });
    await pause(3800);
    lue = (await api.scripting.executeScript({ target: { tabId: onglet.id }, func: extraireLaPage }))[0]?.result || null;
  } catch { /* sans accès à la page : Klocka le dira */ }
  await etape(cle, "Je regarde ce que la recherche donne");
  const r = await klocka("/api/extension/recherche", { methode: "POST", corps: { page: lue } }).catch((e) => ({ dire: e.message }));
  await page(onglet.id, { quoi: "annonce:fermer" }).catch(() => {});
  // La recherche a servi : on revient à la page d'où l'on est parti, Klocka s'ouvre ensuite à côté.
  if (t) await api.tabs.update(t.id, { active: true }).catch(() => {});
  setTimeout(() => api.tabs.remove(onglet.id).catch(() => {}), 1500);
  return r;
}

// --- Le mode Prospection (9 déc. 2026, Jules : « on se balade sur les sites ; lui on l'a, lui on l'a pas ; appeler ou ajouter au CRM »)
// La page n'est lue que tant que le panneau est en mode Prospection, et le premier tri (des mots de l'immobilier commercial) se
// fait ici, sans rien envoyer : une page de logement ou de presse ne part pas à Klocka.
const COMMERCE = /locaux? commerciaux?|local (commercial|d.activit|professionnel)|murs (commerciaux|de commerce|occup|lou|libres?)|bail commercial|fonds de commerce|cession de (bail|fonds)|droit au bail|pas.de.porte|immobilier (d.entreprise|commercial|professionnel|tertiaire)|bureaux? (a|à) (vendre|louer|c[ée]der)|commerces? (a|à) (vendre|c[ée]der|louer)|entrep[oô]ts?|investissement locatif commercial|rendement (brut|net)/i;
const cleProspection = (url) => `prospection:${String(url || "").split("#")[0]}`;
async function prospecter(tabId, { refaire = false } = {}) {
  const url = await pageWeb(tabId);
  if (!url) return { etat: "hors" };
  if (url === INCONNUE || !(await api.permissions?.contains?.({ origins: SITES_WEB }).catch(() => true))) return { etat: "acces" };
  const k = cleProspection(url);
  const { [k]: garde } = await etats.get(k);
  if (garde && !refaire && garde.etat !== "erreur") return garde;
  let page = null;
  try { page = (await api.scripting.executeScript({ target: { tabId }, func: extraireLaPage }))[0]?.result || null; } catch { /* page fermée aux extensions */ }
  if (!page?.texte) return { etat: "vide", url };
  if (!COMMERCE.test(`${page.titre}\n${page.texte}\n${page.donnees}`)) { const r = { etat: "fait", url, commerce: false, agents: [] }; await etats.set({ [k]: r }); return r; }
  await etats.set({ [k]: { etat: "lecture", url } });
  try {
    const r = { etat: "fait", ...(await klocka("/api/extension/prospection/page", { methode: "POST", corps: { page } })), url };
    await etats.set({ [k]: r });
    return r;
  } catch (e) { const r = { etat: "erreur", url, erreur: e.message }; await etats.set({ [k]: r }); return r; }
}
/** Une carte qui change (numéro trouvé, rangé, ajouté) : gardée avec la page, le panneau la redessine. */
async function majCarte(url, i, patch) {
  const k = cleProspection(url);
  const { [k]: g } = await etats.get(k);
  if (!g?.agents?.[i]) return;
  const agents = g.agents.map((a, j) => (j === i ? { ...a, ...patch } : a));
  await etats.set({ [k]: { ...g, agents } });
}
// --- Les mandataires (10 déc. 2026, Jules : « aller sur un site mandataire et mettre ces mandataires dans un truc de prospection
// exprès ; rien n'est fait automatiquement ») : « Analyser la page » lit une page de résultats, au clic seulement ; le classement
// et « Ajouter à la liste » sont dans Klocka (/Mandataires).
function liensDeLaPage() {
  return [...document.querySelectorAll("a[href]")].map((a) => ({ href: a.href, texte: (a.innerText || a.getAttribute("title") || a.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim().slice(0, 120) }))
    .filter((l) => /^https?:/.test(l.href) && l.texte.length > 3).slice(0, 200);
}
const cleMandataires = (url) => `mandataires:${String(url || "").split("#")[0]}`;
async function pourMandataires(msg) {
  const tabId = msg.tabId;
  if (msg.quoi === "mandataires:ouvrir") { if (/^https?:\/\//.test(msg.lien || "")) await api.tabs.create({ url: msg.lien, active: true }); return { ok: true }; }
  if (msg.quoi === "mandataires:classement") { const { base } = await reglages(); await api.tabs.create({ url: `${base.replace(/\/+$/, "")}/ProspectionMandataires`, active: true }); return { ok: true }; }
  if (msg.quoi !== "mandataires:analyser") return { error: "Inconnu." };
  const url = await pageWeb(tabId);
  if (!url) return { error: "Ouvre une page de résultats d'un site d'annonces." };
  if (url === INCONNUE || !(await api.permissions?.contains?.({ origins: SITES_WEB }).catch(() => true))) return { acces: true };
  const k = cleMandataires(url);
  await etats.set({ [k]: { etat: "lecture" } });
  try {
    const [p] = await api.scripting.executeScript({ target: { tabId }, func: extraireLaPage });
    const [l] = await api.scripting.executeScript({ target: { tabId }, func: liensDeLaPage });
    if (!p?.result?.texte) throw new Error("Je ne lis rien sur cette page : elle est vide, ou pas encore chargée.");
    const r = await klocka("/api/extension/mandataires/page", { methode: "POST", corps: { page: { ...p.result, liens: l?.result || [] } } });
    await etats.set({ [k]: { etat: "fait", ...r } });
    return r;
  } catch (e) {
    await etats.set({ [k]: { etat: "erreur", erreur: e?.message || String(e) } });
    return { error: e?.message || String(e) };
  }
}

// --- Les annonces (17 déc. 2026, Jules : « cibler les personnes qu'on n'a pas encore en contact ») : « Analyser » lit une page
// de résultats, au clic seulement ; chaque annonce revient avec son étiquette (posée par le code) ; « Ajouter » met les agents
// cochés au carnet ; le premier mail s'écrit dans Klocka (Agents > Nouveaux).
let tourneeArretee = false;
/** Les annonces, une à une, dans une fenêtre à part : chargée, lue (avant le calque), montrée, puis la suivante. */
async function tournee(liens, k) {
  tourneeArretee = false;
  const fiches = [];
  let w = null;
  try {
    w = await api.windows.create({ url: liens[0], type: "normal", focused: true, width: 1180, height: 820 });
    const t = (w.tabs || [])[0] || (await api.tabs.query({ windowId: w.id }))[0];
    for (let n = 0; n < liens.length && !tourneeArretee; n += 1) {
      await etats.set({ [k]: { etat: "lecture", lues: n, total: liens.length } });
      if (n > 0) await api.tabs.update(t.id, { url: liens[n] }).catch(() => null);
      await pause(400);
      for (let i = 0; i < 48; i += 1) { const x = await api.tabs.get(t.id).catch(() => null); if (!x) { tourneeArretee = true; break; } if (x.status === "complete") break; await pause(250); }
      if (tourneeArretee) break;
      await pause(700);
      const f = await extraireToutesLesFrames(t.id).catch(() => null);
      if (f?.texte) fiches.push({ url: liens[n], titre: f.titre, texte: f.texte.slice(0, 9000), telephones: f.telephones || [], mails: f.mails || [], donnees: String(f.donnees || "").slice(0, 1500) });
      try {
        await api.scripting.executeScript({ target: { tabId: t.id }, files: ["apparence.js", "calque.js", "annonce.js"] });
        await page(t.id, { quoi: "annonce:visiter", n: n + 1, total: liens.length });
        await pause(n === 0 ? 3200 : 2200);
      } catch { /* sans le calque, la lecture suffit */ }
    }
    await etats.set({ [k]: { etat: "lecture", lues: liens.length, total: liens.length, analyse: true } });
  } finally {
    if (w) api.windows.remove(w.id).catch(() => {});
  }
  return fiches;
}
/** Le résumé de fin de tournée, fait par le code. */
function resumeTournee(r, { lues, total }) {
  const c = r.compte || {};
  const n = (r.annonces || []).length;
  const agents = (r.agents || r.annonces || []).length;
  const pluriel = (x, un, plusieurs) => `${x} ${x > 1 ? plusieurs : un}`;
  const titre = `${total ? `J'ai lu ${lues} annonce${lues > 1 ? "s" : ""} sur ${total}` : pluriel(n, "annonce relevée", "annonces relevées")}, publiée${n > 1 ? "s" : ""} par ${pluriel(agents, "agent", "agents")}.`;
  const lignes = [
    c.inconnu ? `${pluriel(c.inconnu, "inconnu", "inconnus")} : à ajouter` : null,
    c.agence_connue ? `${pluriel(c.agence_connue, "agence connue, autre agent", "agences connues, autre agent")} : à vérifier` : null,
    c.en_base ? `${pluriel(c.en_base, "en base sans fiche", "en base sans fiche")} : à relancer` : null,
    c.envoie ? `${pluriel(c.envoie, "envoie déjà des fiches", "envoient déjà des fiches")} : à laisser` : null,
    total && lues - n > 0 ? `${pluriel(lues - n, "annonce sans agent ni agence lisible", "annonces sans agent ni agence lisible")}` : null,
  ].filter(Boolean);
  return { titre, lignes };
}

const cleAnnonces = (url) => `annonces:${String(url || "").split("#")[0]}`;
async function pourAnnonces(msg) {
  const tabId = msg.tabId;
  if (msg.quoi === "annonces:ouvrir") { if (/^https?:\/\//.test(msg.lien || "")) await api.tabs.create({ url: msg.lien, active: true }); return { ok: true }; }
  if (msg.quoi === "annonces:nouveaux") { const { base } = await reglages(); await api.tabs.create({ url: `${base.replace(/\/+$/, "")}/Relances?vue=nouveaux`, active: true }); return { ok: true }; }
  if (msg.quoi === "annonces:ajouter") {
    const k = cleAnnonces(msg.url);
    const cles = Array.isArray(msg.cles) ? msg.cles.map(String) : [];
    const { [k]: g } = await etats.get(k);
    try {
      const r = await klocka("/api/extension/annonces/ajouter", { methode: "POST", corps: { cles } });
      if (g) await etats.set({ [k]: { ...g, ajoutees: [...new Set([...(g.ajoutees || []), ...cles])], coches: [], dernier_ajout: r.ajoutes, erreur_ajout: null } });
      return r;
    } catch (e) {
      if (g) await etats.set({ [k]: { ...g, erreur_ajout: e?.message || String(e) } });
      return { error: e?.message || String(e) };
    }
  }
  if (msg.quoi !== "annonces:analyser") return { error: "Inconnu." };
  const url = await pageWeb(tabId);
  if (!url) return { error: "Ouvre une page de résultats d'un site d'annonces." };
  if (url === INCONNUE || !(await api.permissions?.contains?.({ origins: SITES_WEB }).catch(() => true))) return { acces: true };
  const k = cleAnnonces(url);
  await etats.set({ [k]: { etat: "lecture" } });
  try {
    const [p] = await api.scripting.executeScript({ target: { tabId }, func: extraireLaPage });
    const [l] = await api.scripting.executeScript({ target: { tabId }, func: liensDeLaPage });
    if (!p?.result?.texte) throw new Error("Je ne lis rien sur cette page : elle est vide, ou pas encore chargée.");
    // La tournée (17 déc. 2026, Jules : « dans toutes les annonces on voit simplement murs commerciaux loués à Lyon » ; puis « sans
    // que ça les ouvre sur ma fenêtre, que ça prenne le contrôle, que ça aille sur chaque annonce et fasse un résumé une fois
    // fini ») : une fenêtre à part, un seul onglet qui passe d'une annonce à l'autre, trente au plus ; « Arrêter » garde ce qui
    // est lu. La fenêtre se referme, le résumé se pose sur la page de résultats.
    let liens = [];
    try { liens = (await api.scripting.executeScript({ target: { tabId }, func: liensDesFiches, args: [30] }))[0]?.result || []; } catch { /* la liste seule */ }
    const fiches = liens.length >= 2 ? await tournee(liens, k) : [];
    if (liens.length >= 2 && !fiches.length) throw new Error("Les annonces de cette page ne se laissent pas ouvrir une à une. Ouvre-en une pour voir, puis réessaie.");
    const r = await klocka("/api/extension/annonces/page", { methode: "POST", corps: { page: { ...p.result, liens: l?.result || [] }, fiches: fiches.filter(Boolean) } });
    // Les inconnus pas encore ajoutés sont cochés d'office ; le reste se coche à la main.
    const coches = (r.agents || r.annonces || []).filter((a) => a.etiquette === "inconnu" && !a.ajoute).flatMap((a) => a.cles || [a.cle]);
    const resume = resumeTournee(r, { lues: fiches.length, total: liens.length >= 2 ? liens.length : 0 });
    await etats.set({ [k]: { etat: "fait", ...r, coches, ajoutees: [], resume } });
    await api.tabs.update(tabId, { active: true }).catch(() => {});
    try {
      await api.scripting.executeScript({ target: { tabId }, files: ["apparence.js", "calque.js", "annonce.js"] });
      await page(tabId, { quoi: "annonce:fin", tache: "annonce", texte: [resume.titre, ...resume.lignes.map((x) => `- ${x}`), "Coche dans le panneau, puis « Ajouter »."].join("\n") });
    } catch { /* le résumé reste dans le panneau */ }
    return r;
  } catch (e) {
    await etats.set({ [k]: { etat: "erreur", erreur: e?.message || String(e) } });
    return { error: e?.message || String(e) };
  }
}

/**
 * « Appeler » sur un mail (11 déc. 2026, Jules) : la personne qui a écrit, son numéro (sa signature, sinon le carnet), envoyé en
 * notification au portable comme le mode Prospection ; puis la fenêtre d'appel, qui enregistre comme le mode appel, sur son agent
 * s'il est au carnet. Seulement dans une boîte dont la lecture est autorisée.
 */
async function appelerDuMail(msg) {
  const { lieux, active } = await reglages();
  if (!active) return { error: "L'extension est éteinte." };
  const ou = await page(msg.tabId, { quoi: "ou" }).catch(() => null);
  if (ou?.site !== "gmail" || !ou.cle || !lieux[ou.cle]) return { error: "Autorise d'abord la lecture de cette boîte." };
  const qui = await page(msg.tabId, { quoi: "appel:qui" }).catch(() => null);
  if (!qui?.email) return { error: "Je ne vois pas qui t'a écrit dans ce mail." };
  const r = await klocka("/api/extension/appel-mail", { methode: "POST", corps: qui });
  const portable = await klocka("/api/portable/appeler", { methode: "POST", corps: { telephone: r.telephone, qui: r.qui || null } }).catch(() => null);
  const { base } = await reglages();
  const n = (x, d) => (Number.isFinite(Number(x)) ? Math.round(Number(x)) : d);
  await api.windows.create({ url: `${base.replace(/\/+$/, "")}/AppelFenetre?le=${Date.now()}${r.agent_id ? `&agent=${encodeURIComponent(r.agent_id)}` : ""}`, type: "popup", width: n(msg.largeur, 1200), height: n(msg.hauteur, 860), ...(msg.gauche != null && msg.haut != null ? { left: n(msg.gauche, 0), top: n(msg.haut, 0) } : {}) });
  return { ...r, envoye: portable?.envoye || 0 };
}

async function pourProspection(msg, tabIdPanneau) {
  if (["prospection:appeler", "prospection:crm", "prospection:chercher"].includes(msg.quoi)) await nouveauMessage();
  const tabId = msg.tabId;
  if (msg.quoi === "prospection:lire") return prospecter(tabId, { refaire: !!msg.refaire });
  const k = cleProspection(msg.url);
  const { [k]: g } = await etats.get(k);
  const a = g?.agents?.[msg.i];
  if (!a) return { error: "Cette carte n'est plus à jour : relis la page." };
  const corps = { agent: a, lien: msg.url };
  if (msg.quoi === "prospection:appeler") {
    const r = await klocka("/api/extension/prospection/appeler", { methode: "POST", corps });
    // Le numéro part sur le portable (9 déc. 2026) : un tap sur la notification, et le portable appelle.
    const portable = r.telephone ? await klocka("/api/portable/appeler", { methode: "POST", corps: { telephone: r.telephone, qui: r.qui || null } }).catch(() => null) : null;
    await majCarte(msg.url, msg.i, { range: true, phrase: `Rangé dans la liste ${r.liste || "d'appels"} de la Prospection.`, appel: portable?.envoye ? `${r.telephone} est sur ton portable : touche la notification, puis mets le haut-parleur.` : `${r.telephone} copié : l'appel est dans sa fenêtre.` });
    const { base } = await reglages();
    const n = (x, d) => (Number.isFinite(Number(x)) ? Math.round(Number(x)) : d);
    await api.windows.create({ url: `${base.replace(/\/+$/, "")}/AppelFenetre?le=${Date.now()}&agence=${encodeURIComponent(r.agence_id)}&agent=${encodeURIComponent(r.agent_id || "")}`, type: "popup", width: n(msg.largeur, 1200), height: n(msg.hauteur, 860), ...(msg.gauche != null && msg.haut != null ? { left: n(msg.gauche, 0), top: n(msg.haut, 0) } : {}) });
    return r;
  }
  if (msg.quoi === "prospection:plus_tard") { const r = await klocka("/api/extension/prospection/appeler", { methode: "POST", corps }); await majCarte(msg.url, msg.i, { range: true, phrase: `Rangé pour plus tard, dans la liste ${r.liste || "d'appels"}.` }); return r; }
  if (msg.quoi === "prospection:crm") {
    const r = await klocka("/api/extension/prospection/crm", { methode: "POST", corps });
    if (!r.mission) return { error: r.dire };
    await majCarte(msg.url, msg.i, { crm_en_cours: true });
    await ouvrirMission({ id: r.mission, chemin: `/TableauDeBord?mission=${encodeURIComponent(r.mission)}`, cle: cleChat(0, "libre"), lieu: "libre", source: tabId, web: true, tache: r.tache, carte: { url: msg.url, i: msg.i } });
    return { ok: true };
  }
  if (msg.quoi === "prospection:chercher") {
    const { recherche } = await klocka("/api/extension/prospection/chercher", { methode: "POST", corps });
    await majCarte(msg.url, msg.i, { cherche: true });
    const r = await chercherSurLeWeb(cleChat(0, "libre"), tabId, recherche);
    await travail(cleChat(0, "libre"), null);
    await majCarte(msg.url, msg.i, r?.trouve ? { ...r.trouve, cherche: false, trouve_sur_le_web: true } : { cherche: false, rien_trouve: true });
    return r;
  }
  return { error: `Inconnu : ${msg.quoi}${tabIdPanneau ? "" : ""}` };
}

// --- Les missions : Klocka ouvert dans un onglet, le pilote y travaille, sa réponse revient ici ------------------------------------
const cleMission = (tabId) => `mission:${tabId}`;
async function missionOuverte(id) { const tout = await etats.get(null); return Object.entries(tout || {}).some(([k, v]) => k.startsWith("mission:") && v?.id === id); }

async function ouvrirMission({ id, chemin, cle, lieu, source = null, web = false, tache = null, carte = null, gmail = null }) {
  const { base } = await reglages();
  const t = source ? await api.tabs.get(source).catch(() => null) : null;
  // La mission est posée avant l'adresse : la page qui se charge trouve qui l'attend.
  const onglet = await api.tabs.create({ url: "about:blank", active: true, ...(t ? { index: t.index + 1, windowId: t.windowId } : {}) });
  await etats.set({ [cleMission(onglet.id)]: { id, cle, lieu, le: Date.now(), source: t?.id ?? null, url: t?.url || null, web, tache, carte, gmail } });
  await etape(cle, "J'ouvre Klocka");
  // Déjà annoncée pour ce message (la page lue, la recherche) : le pilote commence sans elle.
  const sans = (await uneAnnonce()) ? "" : `${chemin.includes("?") ? "&" : "?"}annonce=0`;
  await api.tabs.update(onglet.id, { url: `${base.replace(/\/+$/, "")}${chemin}${sans}` });
}

/** Ce que dit le pilote, depuis SON onglet : où il en est, puis sa réponse. */
async function pourMission(msg, tabId) {
  const k = cleMission(tabId);
  const { [k]: m } = await etats.get(k);
  if (!m || m.id !== msg.id) return;
  if (msg.quoi === "mission:etape") { await etape(m.cle, msg.texte); return; }
  await etats.remove(k);
  const { vives } = await lireChat(m.cle);
  await ajouter(m.cle, { de: "assistant", texte: msg.texte, etapes: vives || [], suites: msg.suites || [], memoire: msg.memoire ? `- à l'écran : ${msg.memoire}` : null, ...(msg.etat === "echec" ? { erreur: true } : {}) });
  await travail(m.cle, null);
  if (m.lieu === "libre") await garderHistorique(m.cle).catch(() => {});
  garderDiscussion(m.cle, m.lieu).catch(() => {});
  // « Ensuite retourner sur la page » (Jules) : l'annonce ou le mail d'où l'on est parti, s'il est toujours ouvert dessus.
  const t = m.source != null ? await api.tabs.get(m.source).catch(() => null) : null;
  const memePage = t && m.url && String(t.url || "").split("#")[0] === m.url.split("#")[0];
  if (memePage && msg.retour && msg.etat === "fini") {
    await pause(900);
    // Parti ailleurs entre-temps : on ne lui change pas son écran.
    const ici = await api.tabs.get(tabId).catch(() => null);
    if (ici?.active) await api.tabs.update(t.id, { active: true });
    // La carte de fin sur la page ; posée d'abord si la page ne l'a pas encore (le mode Prospection ne lit qu'en silence).
    if (m.web) {
      const fin = { quoi: "annonce:fin", texte: m.carte ? `${msg.texte}\nOn l'appelle maintenant ? Le bouton est dans le panneau.` : msg.texte, tache: m.tache };
      await page(t.id, fin).catch(async () => { await api.scripting.executeScript({ target: { tabId: t.id }, files: ["apparence.js", "calque.js", "annonce.js"] }); await page(t.id, fin); }).catch(() => {});
    }
  } else if (m.web && t) await page(t.id, { quoi: "annonce:fermer" }).catch(() => {});
  // Les documents d'un mail rangés dans la Data Room (9 déc. 2026) : retour au mail, qui demande « Aussi dans le Drive ? ».
  if (m.gmail && t) {
    await pause(900);
    await api.tabs.update(t.id, { active: true }).catch(() => {});
    await api.tabs.sendMessage(t.id, { quoi: "fiche-mail:apres-data-room", ok: msg.etat === "fini", texte: msg.texte, ...m.gmail }).catch(() => {});
  }
  // Ajouté au CRM depuis le mode Prospection : la carte le dit, et propose de l'appeler maintenant.
  if (m.carte && msg.etat === "fini") await majCarte(m.carte.url, m.carte.i, { crm_en_cours: false, ajoute_crm: true, connu: false, phrase: "Ajouté au CRM à l'instant." });
}

/** L'onglet de Klocka fermé avant la fin : on le dit, et la page d'origine est rendue. */
async function missionFermee(tabId) {
  const k = cleMission(tabId);
  const { [k]: m } = await etats.get(k);
  if (!m) return;
  await etats.remove(k);
  await ajouter(m.cle, { de: "assistant", texte: "Arrêté : l'onglet de Klocka a été fermé." });
  await travail(m.cle, null);
  if (m.web && m.source != null) await page(m.source, { quoi: "annonce:fermer" }).catch(() => {});
}

const marquer = (cle, id, etat) => ecrireChat(cle, (c) => ({ ...c, messages: c.messages.map((m) => (m.id === id ? { ...m, proposition: { ...m.proposition, etat } } : m)) }));

async function valider(tabId, lieu, id, garde, reponses) {
  const cle = cleChat(tabId, lieu);
  const m = (await lireChat(cle)).messages.find((x) => x.id === id);
  if (!m?.proposition) return;
  await travail(cle, "Je range…");
  try {
    const r = await klocka(`/api/fiche-dossier/notes/${encodeURIComponent(m.proposition.note_id)}/ranger`, { methode: "POST", corps: { garde, reponses: reponses || {} } });
    await marquer(cle, id, "rangee");
    const quoi = [r.entrees ? `${r.entrees} ajout${r.entrees > 1 ? "s" : ""}` : null, r.actions ? `${r.actions} chose${r.actions > 1 ? "s" : ""} à faire` : null].filter(Boolean).join(", ");
    const fiches = (r.fiches || []).map((f) => f.nom).filter(Boolean);
    await ajouter(cle, { de: "assistant", fait: `Rangé dans Klocka${quoi ? ` : ${quoi}` : ""}`, detail: fiches.length ? fiches.join(", ") : null });
  } catch (e) {
    await ajouter(cle, { de: "assistant", texte: e.message, erreur: true });
  } finally {
    await travail(cle, null);
  }
}

// « Laisser » : la proposition est écartée, elle ne revient pas dans « Aujourd'hui » de Klocka.
/** Une note en étoiles sur une réponse (null la retire) : gardée sur le message (pour l'afficher) et dans Klocka (pour le Suivi). */
async function noterAvis(tabId, lieu, id, note) {
  const cle = cleChat(tabId, lieu);
  const { messages } = await lireChat(cle);
  const i = messages.findIndex((x) => x.id === id);
  if (i < 0) return;
  const m = messages[i];
  const demande = [...messages.slice(0, i)].reverse().find((x) => x.de === "moi")?.texte || null;
  await ecrireChat(cle, (c) => ({ ...c, messages: c.messages.map((x) => (x.id === id ? { ...x, note, avis: null } : x)) }));
  const canal = lieu === "libre" ? "libre" : String(lieu || "").split(":")[0] || null;
  await klocka("/api/extension/avis", { methode: "POST", corps: {
    message_id: `${lieu}:${id}`, note, mode: lieu === "libre" ? "assistant" : "message", canal, demande,
    reponse: [m.texte, m.brouillon?.texte, m.proposition ? "(proposition de rangement)" : null].filter(Boolean).join("\n\n"),
  } }).catch(() => {});
}

async function laisser(tabId, lieu, id) {
  const cle = cleChat(tabId, lieu);
  const m = (await lireChat(cle)).messages.find((x) => x.id === id);
  try { if (m?.proposition?.note_id) await klocka(`/api/fiche-dossier/notes/${encodeURIComponent(m.proposition.note_id)}/ecarter`, { methode: "POST", corps: {} }); } catch { /* déjà rangée ou écartée */ }
  await marquer(cle, id, "laissee");
}

// Un message envoyé après un brouillon (le script de la page l'a vu partir) : appris par Klocka pour le style, si la
// conversation est toujours activée. Rien d'autre n'en est fait.
async function envoye({ cle, canal, pour, texte, initial }) {
  const { active, lieux } = await reglages();
  if (!active || !cle || !lieux[cle]) return;
  await klocka("/api/extension/envoye", { methode: "POST", corps: { canal, pour, texte, initial } }).catch(() => {});
}

// --- Le mode visio (28 nov. 2026) ------------------------------------------------------------------------------
// Le panneau (visio.js, dans Meet ou Teams) ne parle pas à Klocka lui-même : la page de la visio n'a ni la session de
// Klocka ni le droit d'y écrire. Il passe par ici, pour ses requêtes (visio:api) et pour le son (une connexion par voix :
// Paul, le client, puis le ressenti dicté), relayé au relais de transcription de Klocka avec un jeton.

/** Une requête du panneau, rendue telle quelle ; une erreur devient { error }. */
async function visioApi({ chemin, methode = "GET", corps = null }) {
  if (!String(chemin || "").startsWith("/api/visio/")) return { error: "Chemin refusé." };
  try { return await klocka(chemin, { methode, corps }); } catch (e) {
    // Une Klocka qui ne connaît pas encore le mode visio (pas déployé là) : le dire, et proposer la Klocka locale.
    if (/ 404\.?$/.test(e.message)) {
      const { base } = await reglages();
      // Ce qui manque est souvent une fonction plus récente que le dernier déploiement (l'essai, 30 nov. 2026), pas tout le
      // mode visio : le dire tel quel (Jules a lu « le mode visio n'est pas encore en ligne » alors qu'il l'était).
      const quoi = /\/essai/.test(chemin) ? "L'essai" : /\/seances$/.test(chemin) && methode === "POST" ? "Le mode visio" : "Cette fonction du mode visio";
      return { error: `${quoi} n'est pas encore en ligne sur ${base.replace(/^https?:\/\//, "")} : il faut d'abord la déployer.`, pas_deploye: true, base };
    }
    return { error: e.message };
  }
}

/**
 * La voix dans les pages (16 déc. 2026, Jules : « dans Gmail, on appuie sur Option, le même design en haut, on dit ouvre
 * le dossier KFC, ça l'ouvre dans la même fenêtre ») : voix.js comprend la phrase avec le même fichier que l'application
 * (commande-vocale.js) ; il lui faut l'adresse de Klocka et les listes, lues ici avec la session de Klocka.
 */
async function ciblesVoix() {
  const { base } = await reglages();
  const [dossiers, moi, projets] = await Promise.all([
    klocka("/api/preanalyse/dossiers").catch(() => []),
    klocka("/api/auth/me").catch(() => null),
    klocka("/api/entities/Project?sort=-updated_date&limit=400").catch(() => []),
  ]);
  const cibles = [
    ...(Array.isArray(dossiers) ? dossiers : dossiers?.dossiers || []).filter((d) => !d.archived)
      .map((d) => ({ genre: "dossier", id: d.deal_id, titre: d.titre || d.nom || d.nom_fichier || "Dossier sans nom", detail: d.ville || "" })),
    ...(Array.isArray(projets) ? projets : []).filter((p) => !p.archived)
      .map((p) => ({ genre: "projet", id: p.id, titre: p.titre || "Projet sans nom", detail: `${p.adresse_complete || ""} ${p.ville_secteur_champ1 || ""}` })),
  ];
  return { base: base.replace(/\/+$/, ""), cibles, email: moi?.email || null };
}

const versOctets = (b64) => { const s = atob(b64); const o = new Uint8Array(s.length); for (let i = 0; i < s.length; i += 1) o[i] = s.charCodeAt(i); return o; };

api.runtime.onConnect.addListener((port) => {
  if (port.name !== "visio") return;
  const voix = new Map(); // qui -> { ws, voulu, attente: [] }
  let ouvert = true;
  const dire = (m) => { if (ouvert) try { port.postMessage(m); } catch { /* panneau fermé */ } };

  async function ouvrirVoix(qui) {
    const v = voix.get(qui) || { ws: null, voulu: true, attente: [] };
    v.voulu = true;
    voix.set(qui, v);
    if (v.ws && v.ws.readyState <= WebSocket.OPEN) return;
    let jeton;
    try { jeton = (await klocka("/api/visio/jeton", { methode: "POST", corps: {} })).jeton; } catch (e) { dire({ quoi: "etat", qui, etat: "erreur", message: e.message }); return; }
    const { base } = await reglages();
    const ws = new WebSocket(`${base.replace(/\/+$/, "").replace(/^http/, "ws")}/api/prospection/ecoute?jeton=${encodeURIComponent(jeton)}`);
    ws.binaryType = "arraybuffer";
    v.ws = ws;
    ws.onopen = () => { for (const b of v.attente.splice(0)) ws.send(b); };
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.type === "pret") dire({ quoi: "etat", qui, etat: "pret" });
      else if (m.type === "delta") dire({ quoi: "texte", qui, delta: m.texte || "" });
      else if (m.type === "fin") dire({ quoi: "fin", qui, texte: m.texte || "" });
      else if (m.type === "erreur") dire({ quoi: "etat", qui, etat: "erreur", message: m.message });
    };
    ws.onclose = () => {
      if (v.ws !== ws) return;
      v.ws = null;
      dire({ quoi: "coupure", qui });
      // Coupée pendant la visio (session de transcription finie, réseau) : on la rouvre, le texte continue.
      if (v.voulu && ouvert) setTimeout(() => { if (v.voulu && ouvert) ouvrirVoix(qui); }, 800);
    };
  }

  function fermerVoix(qui) {
    const v = voix.get(qui);
    if (!v) return;
    v.voulu = false;
    v.attente = [];
    const ws = v.ws;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "fin" }));
      setTimeout(() => { try { ws.close(); } catch { /* déjà fermée */ } }, 3000);
    } else if (ws) try { ws.close(); } catch { /* déjà fermée */ }
  }

  port.onMessage.addListener((m) => {
    if (m?.quoi === "son") {
      const v = voix.get(m.qui);
      if (!v?.voulu) return;
      const octets = versOctets(m.b64);
      if (v.ws?.readyState === WebSocket.OPEN) v.ws.send(octets);
      else if (v.attente.length < 150) v.attente.push(octets); // 15 s de son, le temps d'ouvrir
    } else if (m?.quoi === "ouvrir") for (const q of [].concat(m.voix || [])) ouvrirVoix(q);
    else if (m?.quoi === "fermer") for (const q of [].concat(m.voix || [...voix.keys()])) fermerVoix(q);
  });
  port.onDisconnect.addListener(() => { ouvert = false; for (const q of [...voix.keys()]) fermerVoix(q); });
});

// Les onglets pour la fenêtre posée dans une page (Firefox ne lui donne pas l'API des onglets) : lire un onglet, lui
// parler, en ouvrir un. Seules les pages de l'extension parlent ici (le fond n'écoute que l'extension elle-même).
async function ongletPour(msg) {
  const q = msg.quoi.slice("onglet:".length);
  if (q === "get") return api.tabs.get(msg.id);
  if (q === "query") return api.tabs.query(msg.q || {});
  if (q === "message") return api.tabs.sendMessage(msg.id, msg.m);
  if (q === "creer") return api.tabs.create({ url: String(msg.o?.url || "") });
  if (q === "recharger") return api.tabs.reload(msg.id);
  throw new Error("Demande inconnue.");
}

// --- Le Drive (8 déc. 2026, Jules) -------------------------------------------------------------------------------------
// Le serveur range ; l'onglet du Drive s'ouvre dès la demande sur « Klocka Projets » (Jules : « on doit voir à gauche le Drive
// qui s'ouvre, avec Klocka prend le contrôle »), et drive.js y montre la lecture, puis le dossier du bien qui se remplit.
const cleDrive = (tabId) => `drive:${tabId}`;
const dossierDrive = (u) => /^https:\/\/drive\.google\.com\/drive\/[\w/?=&.-]+$/.test(u || "");
async function ouvrirDrive(cle, id, plus = {}) {
  // L'adresse de « Klocka Projets », gardée d'une fois sur l'autre ; la première fois, deux secondes au plus pour la connaître.
  let { drive_racine: racine } = await etats.get("drive_racine");
  const chercher = async () => { const t = await klocka(`/api/extension/drive/${encodeURIComponent(id)}`).catch(() => null); const u = t?.racine || t?.dossier?.url; if (dossierDrive(u)) { if (t.racine) await etats.set({ drive_racine: t.racine }); return u; } return null; };
  for (const fin = Date.now() + 2500; !dossierDrive(racine) && Date.now() < fin;) { racine = await chercher(); if (!racine) await new Promise((r) => setTimeout(r, 300)); }
  const url = dossierDrive(racine) ? racine : "https://drive.google.com/drive/my-drive";
  if (api.permissions?.contains && !(await api.permissions.contains({ origins: ["https://drive.google.com/*"] }).catch(() => true))) {
    await api.tabs.create({ url, active: true });
    await ajouter(cle, { de: "assistant", texte: "Les pièces se rangent dans le Drive. Pour que je te le montre et que je propose la plateforme, autorise drive.google.com dans les permissions de l'extension Klocka." });
    return;
  }
  // La tâche est posée avant l'adresse : le script de la page la trouve dès qu'il se charge.
  const onglet = await api.tabs.create({ url: "about:blank", active: true });
  await etats.set({ [cleDrive(onglet.id)]: { id, cle, ...plus } });
  await api.tabs.update(onglet.id, { url });
}
/** Ce que drive.js demande pour SON onglet : où en est le rangement, la recharge unique, la fin, « oui » ou « non ». */
async function pourDrive(msg, tabId) {
  const k = cleDrive(tabId);
  const { [k]: s } = await etats.get(k);
  if (!s) return { suivi: false };
  if (msg.quoi === "drive:etat") {
    const vu = { suivi: true, annonce: !!s.annonce, recharge: !!s.recharge, plateforme_faite: !!s.deja_plateforme };
    try { return { ...vu, tache: await klocka(`/api/extension/drive/${encodeURIComponent(s.id)}`) }; } catch (e) { return { ...vu, error: e.message }; }
  }
  if (msg.quoi === "drive:annonce") { await etats.set({ [k]: { ...s, annonce: true } }); return { ok: true }; }
  if (msg.quoi === "drive:recharge") { await etats.set({ [k]: { ...s, recharge: true } }); return { ok: true }; }
  if (msg.quoi === "drive:arreter") return klocka(`/api/extension/drive/${encodeURIComponent(s.id)}/arreter`, { methode: "POST", corps: {} }).catch(() => ({ arrete: false }));
  // Le dossier du bien, par son adresse : jamais un clic dans Google Drive.
  if (msg.quoi === "drive:aller") {
    const t = await klocka(`/api/extension/drive/${encodeURIComponent(s.id)}`).catch(() => null);
    if (!dossierDrive(t?.dossier?.url)) return { ok: false };
    await api.tabs.update(tabId, { url: t.dossier.url });
    return { ok: true };
  }
  if (msg.quoi === "drive:fini") {
    const t = await klocka(`/api/extension/drive/${encodeURIComponent(s.id)}`).catch(() => null);
    if (t && !s.dit && t.etat !== "en_cours") {
      const n = t.pieces.filter((p) => ["posee", "deja"].includes(p.etat)).length;
      await ajouter(s.cle, t.etat === "erreur" ? { de: "assistant", texte: t.erreur, erreur: true } : { de: "assistant", fait: `${n} pièce${n > 1 ? "s" : ""} dans le Drive`, detail: t.dossier?.nom || null });
      await etats.set({ [k]: { ...s, dit: true } });
    }
    if (msg.masque || t?.etat === "erreur") await etats.remove(k);
    return { ok: true };
  }
  if (msg.quoi === "drive:non") { await etats.remove(k); return { ok: true }; }
  // Venu d'un mail dont les pièces sont déjà dans la Data Room : retour au mail, qui dit que tout est rangé.
  if (msg.quoi === "drive:retour") {
    await etats.remove(k);
    if (s.gmail != null) {
      await api.tabs.update(s.gmail, { active: true }).catch(() => {});
      await api.tabs.sendMessage(s.gmail, { quoi: "fiche-mail:tout-range", texte: msg.texte || "" }).catch(() => {});
    }
    return { ok: true };
  }
  if (msg.quoi === "drive:plateforme") {
    try {
      const r = await klocka(`/api/extension/drive/${encodeURIComponent(s.id)}/plateforme`, { methode: "POST", corps: {} });
      await etats.remove(k);
      const suivi = nouvelId();
      await ouvrirMission({ id: suivi, chemin: `/Dossiers?deal_id=${encodeURIComponent(r.deal_id)}&verser=1&suivi=${suivi}`, cle: s.cle, lieu: "libre" });
      return { ok: true };
    } catch (e) { return { error: e.message }; }
  }
  return null;
}

// --- Yousign (8 déc. 2026, Jules : « que ça n'envoie rien ») ----------------------------------------------------------
// La demande vient d'une page de Klocka (relais.js). Le fond prend la lettre avec la session du navigateur, ouvre Yousign et
// garde la tâche pour CET onglet, dix minutes : le temps de se connecter s'il le faut. yousign.js la joue une seule fois.
const YOUSIGN = "https://yousign.app/auth/workspace/requests";
const DUREE_TACHE = 10 * 60 * 1000;
async function preparerYousign(msg, de) {
  const origine = (() => { try { return new URL(de?.tab?.url || de?.url || "").origin; } catch { return ""; } })();
  if (!/^https:\/\/([\w-]+\.)*klocka\.immo$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origine)) return { error: "Demande refusée." };
  const { prenom, nom, email } = msg.signataire || {};
  if (!/^[\w-]{6,80}$/.test(msg.loi_id || "") || !prenom || !nom || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "")) return { error: "Il manque le nom ou le mail de l'acquéreur." };
  if (api.permissions?.contains && !(await api.permissions.contains({ origins: ["https://yousign.app/*"] }).catch(() => true))) {
    return { error: "L'extension n'a pas encore accès à Yousign : dans les extensions du navigateur, Klocka, Permissions, autorise yousign.app, puis recommence." };
  }
  // Yousign s'ouvre tout de suite ; la lettre se prépare pendant ce temps et rejoint la tâche.
  const onglet = await api.tabs.create({ url: "about:blank", active: true });
  const cle = `yousign:${onglet.id}`;
  const tache = { le: Date.now(), signataire: { prenom, nom, email } };
  await etats.set({ [cle]: tache });
  await api.tabs.update(onglet.id, { url: YOUSIGN });
  (async () => {
    let suite;
    try {
      const r = await fetch(`${origine}/api/offres/${encodeURIComponent(msg.loi_id)}/a-signer`, { credentials: "include" });
      const lettre = await r.json().catch(() => ({}));
      suite = r.ok && lettre.pdf ? { lettre } : { erreur: lettre.error || "La lettre n'a pas pu être préparée." };
    } catch { suite = { erreur: "Klocka ne répond pas." }; }
    // L'onglet fermé entre-temps a emporté sa tâche : rien ne revient.
    if ((await etats.get(cle))[cle]) await etats.set({ [cle]: { ...tache, ...suite } });
  })();
  return { ok: true };
}
/** La tâche de cet onglet ; `prendre` la retire, pour qu'un rechargement ne crée pas un second brouillon. */
async function tacheYousign(tabId, prendre) {
  const cle = `yousign:${tabId}`;
  const { [cle]: t } = await etats.get(cle);
  if (!t) return null;
  const perimee = Date.now() - t.le > DUREE_TACHE;
  const prete = !!(t.lettre || t.erreur);
  if (perimee || (prendre && prete)) await etats.remove(cle);
  return perimee ? null : prendre && prete ? t : { attend: true };
}

// Les étapes d'une mission arrivent vite : une à la fois, dans l'ordre.
const files = new Map();
const suite = (tabId, faire) => files.set(tabId, (files.get(tabId) || Promise.resolve()).then(faire).catch((e) => console.warn("[mission]", e?.message || e)));

api.runtime.onMessage.addListener((msg, de, rendre) => {
  // Les demandes reçues sur WhatsApp (demandes.js, 19 déc. 2026) : seulement depuis WhatsApp Web, extension allumée et
  // conversation activée. « permis » ne coûte rien ; « traiter » appelle Klocka (un appel d'IA, au clic de « Oui »).
  // Firefox endort le fond après 30 s sans événement, même au milieu d'un appel à Klocka (« Could not establish connection.
  // Receiving end does not exist », 20 déc. 2026) : la carte fait signe toutes les 10 s tant que le travail dure.
  if (msg?.quoi === "demande:ping") { rendre({ ok: true }); return false; }
  if (msg?.quoi === "demande:permis" || msg?.quoi === "demande:traiter" || msg?.quoi === "demande:appliquer") {
    if (!String(de?.url || "").startsWith("https://web.whatsapp.com/")) { rendre({ error: "Refusé." }); return false; }
    reglages().then(async ({ active, lieux }) => {
      if (!active || !msg.cle || !lieux[msg.cle]) return msg.quoi === "demande:permis" ? { ok: false, active: !!active } : { error: "Active d'abord l'extension pour cette conversation." };
      if (msg.quoi === "demande:permis") return { ok: true, active: true };
      if (msg.quoi === "demande:appliquer") return klocka("/api/extension/demande/appliquer", { methode: "POST", corps: { actions_id: msg.actions_id } });
      return klocka("/api/extension/demande", { methode: "POST", corps: msg.corps || {} });
    }).then(rendre, (e) => rendre({ error: e?.message || String(e) }));
    return true;
  }
  if (typeof msg?.quoi === "string" && msg.quoi.startsWith("drive:")) { pourDrive(msg, de?.tab?.id).then(rendre, (e) => rendre({ error: e?.message || String(e) })); return true; }
  if (["mission:etape", "mission:fin"].includes(msg?.quoi)) { if (de?.tab?.id != null) suite(de.tab.id, () => pourMission(msg, de.tab.id)); return undefined; }
  if (typeof msg?.quoi === "string" && msg.quoi.startsWith("annonces:")) {
    if (de?.url && !de.url.startsWith(api.runtime.getURL(""))) { rendre({ error: "Refusé." }); return false; }
    pourAnnonces(msg).then(rendre, (e) => rendre({ error: e?.message || String(e) }));
    return true;
  }
  if (typeof msg?.quoi === "string" && msg.quoi.startsWith("mandataires:")) {
    if (de?.url && !de.url.startsWith(api.runtime.getURL(""))) { rendre({ error: "Refusé." }); return false; }
    pourMandataires(msg).then(rendre, (e) => rendre({ error: e?.message || String(e) }));
    return true;
  }
  if (typeof msg?.quoi === "string" && msg.quoi.startsWith("prospection:")) {
    if (de?.url && !de.url.startsWith(api.runtime.getURL(""))) { rendre({ error: "Refusé." }); return false; }
    pourProspection(msg).then(rendre, (e) => rendre({ error: e?.message || String(e) }));
    return true;
  }
  if (msg?.quoi === "annonce:arreter") { enCours.get(de?.tab?.id)?.abort(); return undefined; }
  if (msg?.quoi === "annonces:arreter") { tourneeArretee = true; return undefined; }
  // La carte des fiches de Gmail (9 déc. 2026, gmail-fiche.js) : seulement depuis Gmail, pour une boîte que l'extension lit.
  if (typeof msg?.quoi === "string" && msg.quoi.startsWith("fiche-mail:")) {
    if (!/^https:\/\/mail\.google\.com\//.test(de?.url || "")) { rendre({ error: "Refusé." }); return false; }
    pourFicheMail(msg, de?.tab?.id ?? null).then(rendre, (e) => rendre({ error: e?.message || String(e) }));
    return true;
  }
  if (msg?.quoi === "annonce:une-fois") { uneAnnonce().then((montrer) => rendre({ montrer }), () => rendre({ montrer: true })); return true; }
  if (msg?.quoi === "yousign:preparer") { preparerYousign(msg, de).then(rendre, (e) => rendre({ error: e?.message || String(e) })); return true; }
  if (msg?.quoi === "yousign:tache") { tacheYousign(de?.tab?.id, msg.prendre === true).then(rendre, () => rendre(null)); return true; }
  if (msg?.quoi === "visio:api") { visioApi(msg).then(rendre); return true; }
  // La voix dans les pages (16 déc. 2026, voix.js) : l'adresse de Klocka et les dossiers et projets à reconnaître.
  if (msg?.quoi === "voix:cibles") { ciblesVoix().then(rendre, (e) => rendre({ error: e?.message || String(e) })); return true; }
  if (msg?.quoi === "voix:journal") { klocka("/api/voix/journal", { methode: "POST", corps: msg.corps || {} }).then(() => rendre({ ok: true }), () => rendre({ ok: false })); return true; }
  // « Mets les documents dans le Drive », dit à la voix (16 déc. 2026) : comme écrit dans le panneau, mode Assistant.
  if (msg?.quoi === "voix:assistant") {
    if (de?.tab?.id == null || de.url?.startsWith(api.runtime.getURL(""))) { rendre({ error: "Refusé." }); return false; }
    reglages().then((r) => {
      if (!r.active) return { error: "L'extension Klocka est en pause." };
      dire(de.tab.id, "libre", String(msg.texte || "").slice(0, 2000)).catch((e) => console.warn("[voix]", e?.message || e));
      return { ok: true };
    }).then(rendre, (e) => rendre({ error: e?.message || String(e) }));
    return true;
  }
  // Le mode essai de la visio (30 nov. 2026) : la page d'essai de Klocka, dans un nouvel onglet.
  if (msg?.quoi === "visio:essai") { reglages().then(({ base }) => api.tabs.create({ url: `${base.replace(/\/+$/, "")}/VisioEssai${msg.joue ? `?joue=${encodeURIComponent(msg.joue)}` : ""}` })).then(() => rendre({ ok: true }), (e) => rendre({ error: e?.message || String(e) })); return true; }
  // Le micro de la fenêtre (2 déc. 2026) : la page d'appel de Klocka dans une grande fenêtre à part, centrée.
  if (msg?.quoi === "mail:appeler") {
    if (de?.url && !de.url.startsWith(api.runtime.getURL(""))) { rendre({ error: "Refusé." }); return false; }
    appelerDuMail(msg).then(rendre, (e) => rendre({ error: e?.message || String(e) }));
    return true;
  }
  if (msg?.quoi === "appel:ouvrir") {
    if (de?.url && !de.url.startsWith(api.runtime.getURL(""))) { rendre({ error: "Refusé." }); return false; }
    const n = (x, d) => (Number.isFinite(Number(x)) ? Math.round(Number(x)) : d);
    reglages().then(({ base }) => api.windows.create({ url: `${base.replace(/\/+$/, "")}/AppelFenetre?le=${Date.now()}`, type: "popup", width: n(msg.largeur, 1200), height: n(msg.hauteur, 860), ...(msg.gauche != null && msg.haut != null ? { left: n(msg.gauche, 0), top: n(msg.haut, 0) } : {}) }))
      .then(() => rendre({ ok: true }), (e) => rendre({ error: e?.message || String(e) }));
    return true;
  }
  if (typeof msg?.quoi === "string" && msg.quoi.startsWith("onglet:")) {
    // Seulement depuis une page de l'extension (la fenêtre dans son cadre), jamais depuis un script posé dans une page.
    if (de?.url && !de.url.startsWith(api.runtime.getURL(""))) { rendre({ erreur: "Refusé." }); return false; }
    ongletPour(msg).then((valeur) => rendre({ valeur }), (e) => rendre({ erreur: e?.message || String(e) }));
    return true;
  }
  const { tabId, lieu } = msg || {};
  if (msg?.quoi === "ouvrir") { ouvrir(de?.tab).catch(() => {}); return undefined; }
  // La flèche du panneau visio : la fenêtre s'ouvre sur l'accueil et ses quatre modes (29 nov. 2026).
  // Le panneau la montre dans la page, à sa place (29 nov. 2026, Jules : « pas dans une fenêtre à part : dans la page même,
  // comme si on avait cliqué sur l'extension ») ; il lui faut le numéro de son onglet.
  if (msg?.quoi === "accueil") { const id = de?.tab?.id; if (!id) { rendre?.({ error: "Onglet inconnu." }); return false; } etats.set({ [`mode:${id}`]: "accueil" }).then(() => rendre({ tabId: id })).catch(() => rendre({ tabId: id })); return true; }
  if (msg?.quoi === "envoye") { envoye(msg); return undefined; }
  // Chaque échange fini, le chat est gardé dans Klocka pour le Suivi (garderDiscussion).
  const puisGarder = (travailFait) => Promise.resolve(travailFait).finally(() => garderDiscussion(cleChat(tabId, lieu), lieu).catch(() => {}));
  if (msg?.quoi === "repondre") puisGarder(repondre(tabId, lieu, msg.libelle));
  else if (msg?.quoi === "modele") puisGarder(poserModele(tabId, lieu, msg.cle));
  else if (msg?.quoi === "ranger") puisGarder(ranger(tabId, lieu));
  else if (msg?.quoi === "dire") puisGarder(dire(tabId, lieu, String(msg.texte || "").slice(0, 20000), Array.isArray(msg.liens) ? msg.liens.filter((l) => l?.cle).slice(0, 8) : [], msg.lirePage === true));
  // Une nouvelle conversation de l'assistant : l'ancienne reste dans l'Historique de la page Assistant.
  else if (msg?.quoi === "effacer") etats.remove(cleChat(tabId, lieu));
  else if (msg?.quoi === "valider") puisGarder(valider(tabId, lieu, msg.id, msg.garde, msg.reponses));
  else if (msg?.quoi === "laisser") laisser(tabId, lieu, msg.id);
  else if (msg?.quoi === "avis") puisGarder(noterAvis(tabId, lieu, msg.id, typeof msg.note === "number" && msg.note >= 0.5 && msg.note <= 5 && Number.isInteger(msg.note * 2) ? msg.note : null));
  return undefined;
});

// Un clic sur l'icône (ou Option + K) ouvre le panneau à droite de la page (7 déc. 2026, Jules, capture de Claude dans Chrome :
// « je veux que ce soit comme ça lorsqu'on ouvre l'extension »). Chrome et Firefox ont chacun le leur ; un navigateur sans
// panneau (Safari) garde la petite fenêtre sous l'icône. L'appel part dans le clic même, sans attente : sinon il est refusé.
if (api.sidePanel?.open || api.sidebarAction?.toggle) {
  api.action.onClicked.addListener((onglet) => {
    const ouvert = api.sidePanel?.open ? api.sidePanel.open({ windowId: onglet.windowId }) : api.sidebarAction.toggle();
    Promise.resolve(ouvert).catch(() => ouvrir(onglet));
  });
} else api.action?.setPopup?.({ popup: "fenetre.html" });

// Cmd + K, entendu par la page (raccourci.js) : le panneau là où le navigateur la laisse ouvrir sans clic
// (Chrome) ; sinon, et toujours dans Firefox qui la refuse, la fenêtre à part, posée sur l'onglet, à sa place gardée.
// Déjà ouverte pour cet onglet : elle revient devant.
async function ouvrir(onglet) {
  if (!onglet?.id) return;
  if (api.sidePanel?.open) {
    try { await api.sidePanel.open({ windowId: onglet.windowId }); return; } catch { /* la fenêtre à part */ }
  }
  const cle = `seule:${onglet.id}`;
  const { [cle]: id } = await etats.get(cle);
  if (id) {
    try { await api.windows.update(id, { focused: true }); return; } catch { /* fermée entre-temps */ }
  }
  const { fenetre_place: p } = await api.storage.local.get("fenetre_place");
  const w = await api.windows.create({ url: api.runtime.getURL(`fenetre.html?onglet=${onglet.id}&seule=1`), type: "popup", width: p?.w || 440, height: p?.h || 680, ...(p ? { left: p.x, top: p.y } : {}) });
  await etats.set({ [cle]: w.id });
}

// Un onglet fermé : ses chats partent avec lui.
api.tabs.onRemoved.addListener(async (tabId) => {
  enCours.get(tabId)?.abort();
  await missionFermee(tabId).catch(() => {});
  const tout = await etats.get(null);
  const cles = Object.keys(tout || {}).filter((k) => k.startsWith(`chat:${tabId}:`) || k === `seule:${tabId}` || k === `yousign:${tabId}` || k === `drive:${tabId}`);
  if (cles.length) await etats.remove(cles);
});


// En ligne par défaut (29 nov. 2026, Jules : « mets de base en ligne ») : à la mise à jour 1.6.4, une adresse locale posée
// avant (le bouton « Utiliser ma Klocka locale », retiré) est oubliée une fois ; ensuite, seule la roue la change.
api.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== "update") return;
  const { adresse_remise } = await api.storage.local.get("adresse_remise");
  if (adresse_remise) return;
  await api.storage.local.remove("base");
  await api.storage.local.set({ adresse_remise: true });
});

// La voix sur tous les sites (16 déc. 2026, Jules : « qu'on puisse aller sur Maps etc. aussi ») : seulement si l'accès aux
// sites a été donné (le même que pour lire une page) ; sans lui, la voix reste aux sites du manifeste. Klocka a sa propre voix.
const VOIX_PARTOUT = "voix-partout";
async function voixPartout() {
  if (!api.scripting?.registerContentScripts) return;
  const { voix_partout: veut } = await api.storage.local.get("voix_partout");
  const permis = veut !== false && (await api.permissions?.contains?.({ origins: ["https://*/*"] }).catch(() => false));
  const http = permis && (await api.permissions?.contains?.({ origins: ["http://*/*"] }).catch(() => false));
  const deja = (await api.scripting.getRegisteredContentScripts({ ids: [VOIX_PARTOUT] }).catch(() => [])).length > 0;
  // Refait à chaque fois : l'accès aux sites http a pu s'ajouter, ou « Non » être choisi.
  if (deja) await api.scripting.unregisterContentScripts({ ids: [VOIX_PARTOUT] }).catch(() => {});
  if (permis) {
    await api.scripting.registerContentScripts([{ id: VOIX_PARTOUT, matches: http ? ["https://*/*", "http://*/*"] : ["https://*/*"], excludeMatches: ["http://localhost/*", "http://127.0.0.1/*", "https://klocka.immo/*", "https://*.klocka.immo/*", "https://*.onrender.com/*", "https://kpartners.immo/*", "https://*.kpartners.immo/*", "https://web.whatsapp.com/*", "https://mail.google.com/*", "https://chat.google.com/*", "https://drive.google.com/*", "https://yousign.app/*"], js: ["apparence.js", "voix.js"], runAt: "document_idle" }]).catch((e) => console.warn("[voix]", e?.message || e));
  }
}
voixPartout();
api.permissions?.onAdded?.addListener(() => voixPartout());
api.permissions?.onRemoved?.addListener(() => voixPartout());
api.storage.onChanged.addListener((c) => { if (c.voix_partout) voixPartout(); });

// Au démarrage du navigateur, les chats et les modes des onglets d'avant s'oublient (comme la mémoire de session le faisait).
api.runtime.onStartup?.addListener(async () => {
  const tout = await etats.get(null);
  const cles = Object.keys(tout || {}).filter((k) => /^(chat|mode|notes|seule|yousign|drive|mission):/.test(k));
  if (cles.length) await etats.remove(cles);
});

// L'icône, remise à celle du manifeste à chaque démarrage (29 nov. 2026) : quelques versions ont posé une autre image par
// action.setIcon, et Firefox la gardait même après le rechargement. Sans chemin, Firefox revient au manifeste, et donc à
// l'étoile ; Chrome refuse un appel sans chemin, sans conséquence.
try { api.action?.setIcon?.({})?.catch?.(() => {}); } catch { /* Chrome */ }
