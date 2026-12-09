// La carte de Gmail (9 déc. 2026, Jules : « lorsqu'on ouvre un mail d'une fiche commerciale, une notification de
// l'extension : je rentre cette fiche dans l'application ? oui, non ; puis si oui : je préanalyse ? oui, non ; zéro
// friction »). Un mail ouvert qui porte une fiche (les règles de la veille des boîtes, server/deal/fiches-auto.js, sans IA)
// fait monter une carte en bas à droite ; rien ne part à Klocka avant « Oui ». Seulement dans une boîte que l'extension a
// le droit de lire, et une fois par fil : une réponse donnée, la question ne revient pas. Lit `gmailIds`, `objet` et
// `compte` de gmail.js.
(() => {
  const api = globalThis.browser ?? globalThis.chrome;
  const FICHE = /\.(pdf|docx?|pptx|xlsx|xlsm|odt|ods|odp|rtf|zip)$/i;
  const PARASITES = /^(image\d+|logo|signature|banniere|banner|icon|unnamed|outlook-)/i;
  const NOM_DE_FICHE = /\bfiche|teaser|plaquette|pr[ée]sentation|annonce|descriptif|opportunit|\bdossier de (vente|pr[ée]sentation|commercialisation)/i;
  const PAS_UNE_FICHE = /\bcv\b|curriculum|\bdevis\b|\bfacture|honoraires|bar[èe]me|\btarifs?\b|\bcgv\b|conditions g[ée]n[ée]rales|attestation|assurance|\bcontrat\b|relev[ée]|\brib\b|invitation|newsletter|carte de visite|organigramme|comptes? (annuels?|de r[ée]sultat)|grand livre|inventaire|[ée]tat des lieux|convocation|ordre du jour|appel de fonds|avis d.(imposition|[ée]ch[ée]ance)|\bstatuts\b|lettre d.intention|\bloi\b|offre d.achat|proposition d.achat|mandat\b|pr[ée]sentation (de |d.)?(l.|notre |votre )?agence|nos services/i;
  const PIECE_DE_DOSSIER = /\bbail\b|\bpv\b|proc[eè]s.verbal|quittance|taxe fonci|diagnostic|\bdiag\b|\bdpe\b|r[eè]glement de copro|\bkbis\b|\bacte\b|avenant/i;
  const BIEN_A_VENDRE = /\bmurs?\b|local (commercial|d.activit[ée])|\blocaux\b|\bcommerce|boutique|[àa] vendre|en vente|mise en vente|cession|investissement|investisseur|rendement|rentabilit|\bloyer|bail commercial|net vendeur|\bfai\b|\blou[ée]\b|occup[ée]|locataire|off.?market|opportunit|\bm²|\bm2\b|pied d.immeuble|emplacement/i;
  const COMPLEMENT = /compl[ée]ment|doc(ument)?s?\s+compl|pi[èe]ces?\s+(compl|suppl)|suite\s+(à|a)\s+(notre|votre)|comme\s+convenu|ci-joint\s+(le|les)\s+(bail|pv|diag)/i;
  const lisible = (n) => String(n || "").replace(/[_\-.()]+/g, " ");
  const estUneFiche = (n) => FICHE.test(n) && !PARASITES.test(n) && !PAS_UNE_FICHE.test(lisible(n)) && (NOM_DE_FICHE.test(lisible(n)) || !PIECE_DE_DOSSIER.test(lisible(n)));

  /** Pure : le fil ouvert porte-t-il une fiche ? Le nom d'une pièce qui la dit, ou un PDF muet dans un mail qui parle d'un bien. */
  function porteUneFiche({ objet = "", texte = "", pieces = [] }) {
    if (COMPLEMENT.test(`${objet} ${texte.slice(0, 400)}`)) return false;
    const fiches = pieces.filter(estUneFiche);
    if (!fiches.length) return false;
    return fiches.some((p) => NOM_DE_FICHE.test(lisible(p))) || BIEN_A_VENDRE.test(`${objet} ${texte.slice(0, 1500)}`);
  }
  globalThis.klockaPorteUneFiche = porteUneFiche;

  const texteDuMail = () => [...document.querySelectorAll("div.adn div.a3s")].map((x) => x.innerText || "").join("\n").slice(0, 3000);
  const demander = (quoi, plus = {}) => api.runtime.sendMessage({ quoi: `fiche-mail:${quoi}`, ...plus }).catch((e) => ({ ok: false, error: e?.message || String(e) }));

  // --- La carte ----------------------------------------------------------------------------------------------------
  let hote = null; let ombre = null; let filVu = null;
  const el = (tag, classe = "", texte = null) => { const e = document.createElement(tag); if (classe) e.className = classe; if (texte != null) e.textContent = texte; return e; };
  function fermer() { hote?.remove(); hote = null; ombre = null; }
  function carte({ titre, lignes = [], boutons = [], lien = null, attente = false }) {
    if (!hote) {
      hote = el("div");
      ombre = hote.attachShadow({ mode: "closed" });
      const st = el("style");
      st.textContent = `
        :host { all: initial; position: fixed; right: 24px; bottom: 24px; z-index: 2147483646; font: 14px/1.45 Inter, system-ui, -apple-system, sans-serif; }
        .carte { box-sizing: border-box; width: min(380px, calc(100vw - 48px)); padding: 20px 20px 18px; border-radius: 22px; background: #161815; color: #f2f2f0; box-shadow: 0 0 0 1px #2a2c27, 0 24px 60px rgb(0 0 0 / .35); animation: monte .3s ease-out both; }
        .tete { display: flex; align-items: center; gap: 10px; margin-bottom: 8px; }
        .tete svg { width: 18px; height: 18px; border-radius: 5px; background: #0c0c0c; flex: none; }
        .tete span { color: #9a9c99; font-size: 12.5px; }
        .croix { margin-left: auto; width: 26px; height: 26px; border: 0; border-radius: 50%; background: transparent; color: #9a9c99; cursor: pointer; font-size: 16px; line-height: 1; }
        .croix:hover { color: #f2f2f0; background: rgb(255 255 255 / .08); }
        b { display: block; font-size: 17px; font-weight: 500; margin-bottom: 6px; }
        p { margin: 0 0 6px; color: #c9cbc7; overflow-wrap: anywhere; }
        .gris { color: #9a9c99; font-size: 13px; }
        .gestes { display: flex; gap: 8px; margin-top: 12px; align-items: center; }
        button.g { height: 36px; padding: 0 16px; border: 0; border-radius: 18px; font: inherit; cursor: pointer; background: rgb(255 255 255 / .1); color: #f2f2f0; }
        button.g.plein { background: #f2f2f0; color: #050703; }
        button.g:hover { filter: brightness(1.08); }
        a { color: #f2f2f0; font-size: 13.5px; margin-left: auto; }
        .point { display: inline-block; width: 7px; height: 7px; margin-right: 8px; border-radius: 50%; background: rgb(166 200 122); animation: souffle 1.3s ease-in-out infinite; }
        @keyframes monte { from { opacity: 0; transform: translateY(8px); } }
        @keyframes souffle { 50% { opacity: .4; } }
        @media (prefers-reduced-motion: reduce) { .carte, .point { animation: none; } }`;
      ombre.append(st);
      document.documentElement.append(hote);
    }
    [...ombre.children].filter((x) => x.tagName !== "STYLE").forEach((x) => x.remove());
    const c = el("div", "carte");
    c.setAttribute("role", "dialog");
    c.setAttribute("aria-label", titre);
    const x = el("button", "croix", "×"); x.type = "button"; x.setAttribute("aria-label", "Fermer"); x.addEventListener("click", fermer);
    const tete = el("div", "tete");
    // L'étoile de Klocka (public/icones/etoile.svg), dessinée ici : une image de l'extension ne se charge pas dans Gmail.
    const etoile = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    etoile.setAttribute("viewBox", "200 200 624 624");
    const branches = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
    branches.setAttribute("points", "512,228 530,468.6 618.1,405.9 555.4,494 796,512 555.4,530 618.1,618.1 530,555.4 512,796 494,555.4 405.9,618.1 468.6,530 228,512 468.6,494 405.9,405.9 494,468.6");
    branches.setAttribute("fill", "#fff");
    etoile.append(branches);
    tete.append(etoile, el("span", "", "Klocka"), x);
    const t = el("b", "", "");
    if (attente) t.append(el("span", "point"));
    t.append(titre);
    c.append(tete, t, ...lignes.map((l) => (Array.isArray(l) ? el("p", l[0], l[1]) : el("p", "", l))));
    if (boutons.length || lien) {
      const g = el("div", "gestes");
      for (const [mot, faire, plein] of boutons) { const b = el("button", `g${plein ? " plein" : ""}`, mot); b.type = "button"; b.addEventListener("click", faire); g.append(b); }
      if (lien) { const a = el("a", "", lien.mot); a.href = lien.url; a.target = "_blank"; a.rel = "noreferrer"; g.append(a); }
      c.append(g);
    }
    ombre.append(c);
  }
  const retenir = (fil) => api.storage.local.set({ [`fiche-mail:${fil}`]: Date.now() });

  // --- Le déroulé : rentrer, puis pré-analyser ----------------------------------------------------------------------
  async function proposer(ids, pieces) {
    const fiches = pieces.filter(estUneFiche);
    const fil = ids.fil_id;
    carte({
      titre: "Je rentre cette fiche dans Klocka ?",
      lignes: [fiches.slice(0, 3).join(", "), ["gris", "Un dossier se crée avec la fiche dans sa Data Room. Rien n'est lu par l'IA à cette étape."]],
      boutons: [["Oui", () => rentrer(ids), true], ["Non", () => { retenir(fil); fermer(); }]],
    });
  }
  async function rentrer(ids) {
    retenir(ids.fil_id);
    carte({ titre: "Je rentre la fiche…", attente: true });
    const r = await demander("rentrer", { corps: { ...ids, titre: globalThis.klockaObjetGmail?.() || null } });
    if (r?.error || !r) { carte({ titre: "Je n'ai pas pu la rentrer", lignes: [r?.error || "Klocka n'a pas répondu."], boutons: [["Fermer", fermer]] }); return; }
    if (r.deja) { carte({ titre: "Déjà dans Klocka", lignes: [`« ${r.deja.titre} » a déjà cette fiche : je n'ai rien créé.`], lien: { mot: "Ouvrir le dossier", url: `${r.base}/Dossiers?deal_id=${encodeURIComponent(r.deja.deal_id)}` } }); return; }
    const d = r.dossiers || [];
    const noms = d.map((x) => `« ${x.titre} »`).join(", ");
    carte({
      titre: "Je pré-analyse ?",
      lignes: [`C'est dans Klocka : ${noms}.`, ["gris", "La pré-analyse lit la fiche : adresse, surface, loyer, prix, puis un premier verdict."]],
      boutons: [["Oui", () => preanalyser(d, r.base), true], ["Non", fermer]],
      lien: d.length === 1 ? { mot: "Ouvrir le dossier", url: `${r.base}/Dossiers?deal_id=${encodeURIComponent(d[0].deal_id)}` } : null,
    });
  }
  async function preanalyser(dossiers, base) {
    const ids = dossiers.map((x) => x.deal_id);
    carte({ titre: "Je pré-analyse la fiche…", attente: true, lignes: [["gris", "Une minute environ. Tu peux continuer dans Gmail."]] });
    const r = await demander("preanalyser", { corps: { ids } });
    if (r?.error) { carte({ titre: "Je n'ai pas pu la pré-analyser", lignes: [r.error], boutons: [["Fermer", fermer]] }); return; }
    for (let i = 0; i < 80; i += 1) {
      await new Promise((ok) => setTimeout(ok, 3000));
      if (!hote) return;
      const e = await demander("etat", { corps: { ids } });
      const liste = e?.dossiers || [];
      if (liste.length && liste.every((x) => x.etat !== "en_cours")) {
        const rates = liste.filter((x) => x.etat === "erreur");
        const faits = liste.filter((x) => x.etat === "fait");
        carte({
          titre: faits.length ? "Pré-analysé" : "La pré-analyse n'a pas abouti",
          lignes: [...faits.map((x) => `« ${x.titre} »${x.resume ? ` · ${x.resume}` : ""}`), ...rates.map((x) => ["gris", `« ${x.titre} » : ${x.erreur || "erreur"}`])],
          lien: liste.length === 1 ? { mot: "Voir la pré-analyse", url: `${base}/Dossiers?deal_id=${encodeURIComponent(liste[0].deal_id)}` } : { mot: "Voir les dossiers", url: `${base}/Dossiers` },
        });
        return;
      }
    }
    carte({ titre: "La pré-analyse est encore en cours", lignes: ["Elle continue dans Klocka : le dossier se remplit tout seul."], lien: { mot: "Ouvrir le dossier", url: `${base}/Dossiers?deal_id=${encodeURIComponent(ids[0])}` } });
  }

  // --- Les documents d'un dossier (9 déc. 2026, Jules : « rentrer ces documents dans la plateforme ? oui ; ça prend le contrôle
  // de l'écran, ça revient au mail : je le mets aussi dans le Drive ? oui ; ça reprend le contrôle ») -------------------------
  function proposerDocuments(ids, d) {
    carte({
      titre: `Je rentre ces documents dans « ${d.deal.titre} » ?`,
      lignes: [d.pieces.slice(0, 4).join(", ") + (d.pieces.length > 4 ? `, et ${d.pieces.length - 4} autre${d.pieces.length > 5 ? "s" : ""}` : ""), ["gris", "Klocka prend l'écran et les range dans la Data Room, chacun dans sa case."]],
      boutons: [["Oui", () => verser(ids, d), true], ["Non", () => { retenir(ids.fil_id); fermer(); }]],
    });
  }
  async function verser(ids, d) {
    retenir(ids.fil_id);
    carte({ titre: "J'ouvre Klocka…", attente: true });
    const r = await demander("verser", { corps: { ...ids, titre: globalThis.klockaObjetGmail?.() || null, deal_id: d.deal.deal_id, titre_dossier: d.deal.titre } });
    if (r?.error || !r?.ok) carte({ titre: "Je n'ai pas pu les ranger", lignes: [r?.error || "Klocka n'a pas répondu."], boutons: [["Fermer", fermer]] });
    else fermer();
  }
  api.runtime.onMessage.addListener((msg) => {
    if (msg?.quoi === "fiche-mail:apres-data-room") {
      if (!msg.ok) { carte({ titre: "La Data Room n'a pas tout pris", lignes: [msg.texte || ""], boutons: [["Fermer", fermer]] }); return; }
      const ids = msg.ids || {};
      carte({
        titre: "Je les mets aussi dans le Drive ?",
        lignes: [`C'est dans la Data Room de « ${msg.titre || "ce dossier"} ».`, ["gris", "Klocka ouvre le Drive et range chaque pièce dans le dossier du bien."]],
        boutons: [["Oui", async () => {
          carte({ titre: "J'ouvre le Drive…", attente: true });
          const r = await demander("drive", { corps: { ...ids, deal_id: msg.deal_id } });
          if (r?.error || !r?.ok) carte({ titre: "Le Drive ne s'ouvre pas", lignes: [r?.error || "Klocka n'a pas répondu."], boutons: [["Fermer", fermer]] });
          else fermer();
        }, true], ["Non", fermer]],
      });
    } else if (msg?.quoi === "fiche-mail:tout-range") {
      carte({ titre: "Tout est rangé", lignes: ["Dans la Data Room et dans le Drive.", ...(msg.texte ? [["gris", msg.texte]] : [])], boutons: [["Fermer", fermer]] });
    }
  });

  // --- Le mail ouvert --------------------------------------------------------------------------------------------------
  let attenteVerif = null;
  async function verifier() {
    const ids = globalThis.klockaGmailIds?.() || null;
    const fil = ids?.fil_id || null;
    if (fil === filVu) return;
    filVu = fil;
    if (hote && !ombre?.querySelector(".point")) fermer();
    if (!fil || !ids.compte || !ids.pieces.length) return;
    if ((await api.storage.local.get(`fiche-mail:${fil}`))[`fiche-mail:${fil}`]) return;
    const sujet = globalThis.klockaObjetGmail?.() || "";
    const fiche = porteUneFiche({ objet: sujet, texte: texteDuMail(), pieces: ids.pieces });
    const p = await demander("peut", { cle: `gmail:${ids.compte}`, corps: ids });
    if (!p?.ok || filVu !== fil) return;
    if (fiche) { if (!p.deja) proposer(ids, ids.pieces); return; }
    // Pas une fiche : des pièces pour un dossier qu'on connaît ? (le fil, lu par Klocka sans IA, dit lequel)
    const lu = globalThis.klockaLireGmail?.() || {};
    const d = await demander("documents", { corps: { ...ids, titre: sujet, fil: lu.fil || "", participants: lu.participants || [] } });
    if (d?.deal && filVu === fil) proposerDocuments(ids, d);
  }
  new MutationObserver(() => { clearTimeout(attenteVerif); attenteVerif = setTimeout(() => verifier().catch(() => {}), 700); })
    .observe(document.body, { childList: true, subtree: true });
  setTimeout(() => verifier().catch(() => {}), 900);
})();
