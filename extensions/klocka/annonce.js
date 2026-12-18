// Sur une annonce ou le site d'une agence (8 déc. 2026, Jules : « ça regarde, ça va dans le CRM, puis ça retourne sur la page et ça
// dit on a ça, ça, qui peut être intéressé »). Posé par le fond quand la personne le demande, jamais d'avance : l'annonce « Klocka
// prend le contrôle », le curseur qui passe sur le prix, la surface, le lieu et l'agence pendant que l'assistant lit, puis, au
// retour de Klocka, la réponse sur la page. Ce script ne clique nulle part et n'écrit rien dans la page.
(() => {
  if (globalThis.klockaAnnonce) return;
  globalThis.klockaAnnonce = true;
  const api = globalThis.browser ?? globalThis.chrome;
  const dodo = (ms) => new Promise((r) => setTimeout(r, ms));
  let C = null;
  let marche = false;

  const REPERES = [
    ["Je lis le prix", /\d[\d\s  .]{3,}\s*€(?!\s*\/)/],
    ["La surface", /\b\d+(?:[.,]\d+)?\s*m(?:²|2)\b/],
    ["Le loyer", /\b(loyer|rendement|rentabilit)/i],
    ["Où il se trouve", /\b\d{5}\b|\b(rue|avenue|boulevard|place|quai)\s+[a-zà-ÿ]/i],
    ["Qui le vend", /(?:\+33|0)\s?[1-9](?:[\s.]?\d{2}){4}|\b(agence|immobilier|contacter)\b/i],
  ];
  const visible = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 8 && r.height > 8 && r.width < innerWidth * 0.95 && s.visibility !== "hidden" && s.opacity !== "0"; };
  /** Le plus petit bloc qui porte ce repère, hors menus ; le prix le plus gros d'abord. */
  function trouver(re) {
    const vus = [];
    const marcheur = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = marcheur.nextNode(), i = 0; n && i < 6000; n = marcheur.nextNode(), i += 1) {
      const t = n.nodeValue.trim();
      if (t.length < 2 || t.length > 400 || !re.test(t)) continue;
      const e = n.parentElement;
      if (!e || e.closest("script, style, nav, footer, [aria-hidden='true']") || !visible(e)) continue;
      vus.push({ e, taille: parseFloat(getComputedStyle(e).fontSize) || 0 });
      if (vus.length > 12) break;
    }
    return vus.sort((a, b) => b.taille - a.taille)[0]?.e || null;
  }
  async function viser(e) {
    const r0 = e.getBoundingClientRect();
    if (r0.top < 80 || r0.bottom > innerHeight - 120) { e.scrollIntoView({ block: "center", behavior: "smooth" }); await dodo(650); }
    if (!C) return;
    const r = e.getBoundingClientRect();
    Object.assign(C.cadre.style, { left: `${r.left - 5}px`, top: `${r.top - 4}px`, width: `${r.width + 10}px`, height: `${r.height + 8}px` });
    C.cadre.hidden = false;
    C.bouger(r.left + Math.min(r.width / 2, 120), r.top + r.height / 2);
    await dodo(1100);
  }

  async function lire() {
    fermer();
    marche = true;
    C = await globalThis.klockaCalque.poser({ surArret: () => { marche = false; api.runtime.sendMessage({ quoi: "annonce:arreter" }).catch(() => {}); fermer(); } });
    C.dire("Je lis la page");
    await C.annoncer(dodo);
    for (const [mot, re] of REPERES) {
      if (!marche || !C) return;
      const e = trouver(re);
      if (!e) continue;
      C.dire(mot);
      await viser(e);
    }
    if (marche && C) { C.cadre.hidden = true; C.dire("Je cherche dans Klocka"); }
  }
  /** Une recherche du numéro d'un agent : l'annonce, puis les résultats qui portent son nom ou un numéro. */
  async function chercher(qui) {
    fermer();
    marche = true;
    C = await globalThis.klockaCalque.poser({ surArret: () => { marche = false; fermer(); } });
    C.dire(`Je cherche le numéro de ${qui}`);
    await C.annoncer(dodo);
    const nom = String(qui || "").split(/\s+/).at(-1);
    for (const re of [nom && nom.length > 2 ? new RegExp(nom.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") : null, REPERES[4][1]].filter(Boolean)) {
      if (!marche || !C) return;
      const e = trouver(re);
      if (!e) continue;
      C.dire(re === REPERES[4][1] ? "Je lis les numéros" : `Je lis ce qui parle de ${qui}`);
      await viser(e);
    }
  }
  /**
   * La tournée des annonces (17 déc. 2026, Jules : « que ça prenne le contrôle, que ça aille sur chaque annonce ») : dans la
   * fenêtre à part, sur chaque fiche, « Annonce 3 sur 20 », le prix puis qui la publie. La page est déjà lue quand ceci passe.
   */
  async function visiter({ n = 1, total = 1 }) {
    fermer();
    marche = true;
    C = await globalThis.klockaCalque.poser({ surArret: () => { marche = false; api.runtime.sendMessage({ quoi: "annonces:arreter" }).catch(() => {}); fermer(); } });
    C.dire(`Annonce ${n} sur ${total}`);
    if (n === 1) await C.annoncer(dodo);
    for (const [mot, re] of [REPERES[0], ["Qui la publie", REPERES[4][1]]]) {
      if (!marche || !C) return;
      const e = trouver(re);
      if (!e) continue;
      C.dire(`Annonce ${n} sur ${total} · ${mot.toLowerCase()}`);
      await viser(e);
    }
  }
  function fermer() { marche = false; if (C) { C.fermer(); C = null; } }

  async function finir({ texte = "", erreur = false, tache = null }) {
    fermer();
    C = await globalThis.klockaCalque.poser();
    const l = String(texte).split("\n").filter((x) => x.trim());
    const puces = l.filter((x) => x.startsWith("- "));
    const liste = C.el("ul", "liste");
    for (const p of puces) { const li = C.el("li"); const [nom, ...reste] = p.slice(2).split(" : "); const t = C.el("span", "nom", nom); t.style.whiteSpace = "normal"; li.append(t); if (reste.length) { const s = C.el("span", "sous", reste.join(" : ")); s.style.width = "58%"; li.append(s); } liste.append(li); }
    const phrases = l.filter((x) => !x.startsWith("- "));
    const titre = erreur ? "Je n'ai pas pu finir" : phrases.shift() || "C'est fait";
    const long = titre.length > 70;
    C.carte({ fini: true, titre: long ? (tache === "annonce" ? "Voilà ce que j'ai trouvé" : "C'est fait") : titre, lignes: [...(long ? [["", titre]] : []), ...phrases.map((p) => ["", p]), ...(puces.length ? [liste] : [])], boutons: [["Fermer", () => fermer()]] });
  }

  api.runtime.onMessage.addListener((msg, _de, repondre) => {
    if (msg?.quoi === "annonce:lire") { lire().catch(() => fermer()); repondre({ ok: true }); }
    else if (msg?.quoi === "annonce:chercher") { chercher(msg.qui).catch(() => fermer()); repondre({ ok: true }); }
    else if (msg?.quoi === "annonce:visiter") { visiter(msg).catch(() => fermer()); repondre({ ok: true }); }
    else if (msg?.quoi === "annonce:fermer") { fermer(); repondre({ ok: true }); }
    else if (msg?.quoi === "annonce:fin") { finir(msg).catch(() => {}); repondre({ ok: true }); }
    return false;
  });
})();
