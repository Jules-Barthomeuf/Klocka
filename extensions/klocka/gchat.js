// Google Chat (28 nov. 2026, Jules : « il faut aussi que cette extension marche pour Google Chat, c'est un de nos moyens
// de communication entre nous ») : la conversation ouverte sur chat.google.com, message privé ou espace. Rien n'est lu tant
// que la fenêtre de l'extension ne le demande, et le fond ne le demande que pour une conversation activée.
// Sélecteurs relevés sur une page enregistrée par Jules le 28 nov. 2026 : si la lecture casse, c'est ici.
// Firefox et Safari parlent `browser`, Chrome `chrome` : le même code pour les trois.
const api = globalThis.browser ?? globalThis.chrome;

// Les noms se comparent sans les espaces en trop (« Alexis , Maxime » dans la liste, « Alexis, Maxime » ailleurs).
const net = (t) => String(t || "").replace(/\s+/g, " ").replace(/\s+,/g, ",").trim();

// La zone de la conversation ouverte porte son nom.
const zone = () => document.querySelector('[role="main"][data-group-id]') || document.querySelector('[role="main"]');
const titre = () => net(zone()?.getAttribute("aria-label")) || null;

// « [15:25, 25/11/2026] » : la forme des lignes de WhatsApp, que Klocka lit déjà (« Vous » compris).
const deux = (n) => String(n).padStart(2, "0");
function quand(ms) {
  const d = new Date(Number(ms));
  if (!ms || Number.isNaN(d.getTime())) return "";
  return `[${deux(d.getHours())}:${deux(d.getMinutes())}, ${deux(d.getDate())}/${deux(d.getMonth() + 1)}/${d.getFullYear()}]`;
}

// Chaque message : son groupe (data-id), son en-tête (le nom complet dans data-name, « Vous » à l'écran pour soi), son
// heure (data-absolute-timestamp) et son texte. Un message de soi s'affiche sous un autre nom que data-name.
function messages() {
  const z = zone();
  if (!z) return [];
  const vus = new Set();
  const liste = [];
  // Les messages qui suivent un message du même auteur n'ont pas d'en-tête (ni nom, ni « Vous ») : ils sont du même
  // auteur que celui du dessus (29 nov. 2026, Jules : « pourquoi ça dit que ? a écrit » ; c'était le « ? » par défaut).
  let precedent = null;
  for (const corps of z.querySelectorAll('[jsname="bgckF"]')) {
    const g = corps.closest('[role="group"][data-id]');
    const id = g?.getAttribute("data-id");
    if (!g || vus.has(id)) continue;
    vus.add(id);
    const tete = g.querySelector(`[role="heading"][data-message-id="${CSS.escape(id)}"]`) || g.querySelector('[role="heading"][data-name]');
    const lu = net(tete?.getAttribute("data-name"));
    const affiche = net(tete?.querySelector('[translate="no"]')?.textContent);
    const nom = lu || precedent?.nom || null;
    const soi = lu ? !!affiche && affiche !== lu : !!precedent?.soi;
    const texte = corps.innerText.trim();
    if (!texte) continue;
    const m = { nom, soi, quand: quand(g.querySelector("[data-absolute-timestamp]")?.getAttribute("data-absolute-timestamp")), texte };
    liste.push(m);
    precedent = m;
  }
  return liste;
}

function lire() {
  const liste = messages();
  const noms = new Set(liste.filter((m) => !m.soi && m.nom).map((m) => m.nom));
  const fil = liste.map((m) => `${m.quand} ${m.soi ? "Vous" : m.nom || "Quelqu'un"}: ${m.texte}`.trim()).join("\n");
  return { titre: titre(), fil, participants: [...noms], messages: liste.length };
}

// Qui a écrit en dernier de l'autre côté (l'auteur, jamais le nom de l'espace), et si c'est le tout dernier message.
function dernier() {
  const liste = messages();
  const recus = liste.filter((m) => !m.soi && m.nom);
  const d = recus[recus.length - 1] || null;
  return { nom: d?.nom || null, aToi: !!d && liste[liste.length - 1] === d };
}

// Aller sur une autre conversation activée : sa ligne dans la liste de gauche, puis revenir.
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const attendre = async (trouver, ms = 5000) => {
  const fin = Date.now() + ms;
  for (;;) { const x = trouver(); if (x || Date.now() > fin) return x; await pause(150); }
};
function nomDeLigne(li) {
  const n = li.querySelector('[jsname="dfY7oc"]');
  if (!n) return "";
  const copie = n.cloneNode(true);
  // « Espace », « Conversation » : du texte pour les lecteurs d'écran, caché à l'œil.
  copie.querySelectorAll(".cPjwNc").forEach((x) => x.remove());
  return net(copie.textContent);
}
const ligneDe = (nom) => [...document.querySelectorAll('[role="listitem"][data-group-id]')].find((li) => nomDeLigne(li) === net(nom)) || null;
function cliquer(li) {
  const cible = li.querySelector('[role="link"]') || li;
  for (const t of ["mousedown", "mouseup", "click"]) cible.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window }));
}
async function ouvrirConversation(nom) {
  if (titre() === net(nom)) return true;
  const ligne = ligneDe(nom);
  if (!ligne) return false;
  cliquer(ligne);
  const ok = await attendre(() => titre() === net(nom), 5000);
  // Les messages arrivent un instant après le nom.
  await attendre(() => zone()?.querySelector('[jsname="bgckF"]'), 3000);
  await pause(400);
  return !!ok;
}
async function lireAutre(nom) {
  const depart = titre();
  if (!(await ouvrirConversation(nom))) return { ok: false, error: `Je ne trouve pas « ${nom} » dans la liste des conversations de Google Chat.` };
  const lu = lire();
  const retour = depart ? await ouvrirConversation(depart) : true;
  return { ok: true, conversation: nom, fil: lu.fil, messages: lu.messages, revenu: retour };
}

// La case de réponse de la conversation, pas celle d'un fil de réponses ouvert à côté.
const caseReponse = () => document.querySelector('[data-is-room-compose-postbar="true"] [role="textbox"][contenteditable="true"]')
  || zone()?.querySelector('[role="textbox"][contenteditable="true"]')
  || document.querySelector('[role="textbox"][contenteditable="true"]');

// Écrire dans une conversation nommée, demandé depuis un autre onglet (1er déc. 2026, Maxime depuis Gmail : « mets dans
// Google Chat » ; l'assistant répondait qu'il ne pouvait pas). La ligne de la liste de gauche dont le nom correspond :
// le nom exact, sinon celui qui commence par le nom donné, sinon qui le contient ; deux possibles, on demande lequel.
// La conversation reste ouverte : la personne relit et envoie elle-même. Activer une conversation ne vaut que pour la
// lire ; écrire, c'est la personne qui le demande.
const plat = (t) => net(t).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function lignesPour(nom) {
  const v = plat(nom);
  if (!v) return [];
  const lignes = [...document.querySelectorAll('[role="listitem"][data-group-id]')].map((li) => ({ li, n: nomDeLigne(li) })).filter((x) => x.n);
  for (const test of [(n) => plat(n) === v, (n) => plat(n).startsWith(v), (n) => plat(n).split(/[\s,]+/).includes(v), (n) => plat(n).includes(v)]) {
    const trouve = lignes.filter((x) => test(x.n));
    if (trouve.length) return trouve;
  }
  return [];
}
async function ecrireDans(nom, texte) {
  const trouve = lignesPour(nom);
  if (!trouve.length) return { ok: false, error: `Je ne trouve pas « ${nom} » dans la liste des conversations de Google Chat.` };
  if (trouve.length > 1) return { ok: false, error: `Plusieurs conversations Google Chat répondent à « ${nom} » : ${trouve.slice(0, 5).map((x) => `« ${x.n} »`).join(", ")}. Laquelle ?` };
  if (!(await ouvrirConversation(trouve[0].n))) return { ok: false, error: `Je n'ai pas pu ouvrir « ${trouve[0].n} » dans Google Chat.` };
  const champ = await attendre(caseReponse, 3000);
  if (!champ) return { ok: false, error: "La case de message de Google Chat est introuvable." };
  return { ok: await globalThis.klockaPoser(champ, texte), conversation: trouve[0].n };
}

api.runtime.onMessage.addListener((msg, _de, repondre) => {
  if (msg?.quoi === "ou") {
    const t = titre();
    const d = t ? dernier() : null;
    repondre(t ? { site: "gchat", cle: `gchat:${t}`, libelle: t, dernier: d.nom, aToi: d.aToi, peutRanger: true } : { site: "gchat", cle: null, libelle: null });
  } else if (msg?.quoi === "lire") {
    repondre(lire());
  } else if (msg?.quoi === "lireAutre") {
    lireAutre(String(msg.nom || "")).then(repondre);
    return true;
  } else if (msg?.quoi === "ecrireDans") {
    ecrireDans(String(msg.nom || ""), String(msg.texte || "")).then(repondre);
    return true;
  } else if (msg?.quoi === "ecrire") {
    const champ = caseReponse();
    if (!champ) { repondre({ ok: false }); return false; }
    const ici = titre();
    globalThis.klockaPoser(champ, msg.texte).then((ok) => {
      // Posé : on guette le message que la personne enverra, pour apprendre de sa version.
      if (ok && ici) {
        globalThis.klockaGuetter({
          envoyes: () => messages().filter((m) => m.soi).map((m) => m.texte),
          memeLieu: () => titre() === ici, brouillon: msg.texte, canal: "chat", pour: dernier().nom || ici, cle: `gchat:${ici}`,
        });
      }
      repondre({ ok });
    });
    return true;
  }
  return false;
});
