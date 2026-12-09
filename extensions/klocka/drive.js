// Le Drive qui se remplit sous les yeux de la personne (8 déc. 2026, Jules : « ça crée ou cherche le bon dossier et met les
// documents dedans ; puis : je les mets dans la plateforme aussi ? » ; « on doit voir à gauche le Drive qui s'ouvre, avec Klocka
// prend le contrôle »). C'est le serveur de Klocka qui range, par l'accès Google de l'équipe ; ici on le montre, en deux temps :
//   1. « Klocka Projets », dès la demande : les pièces lues une à une, puis le curseur va sur le dossier du bien ;
//   2. le dossier du bien : chaque pièce à mesure qu'elle arrive, puis la question.
// Ce script ne clique nulle part dans Google Drive : il y cherche seulement, pour les montrer, le dossier et les sous-dossiers
// que Klocka remplit. Il recharge la page une fois si Google tarde à les afficher.
(() => {
  if (globalThis.klockaDrive) return;
  globalThis.klockaDrive = true;
  const api = globalThis.browser ?? globalThis.chrome;
  const demander = (quoi, plus = {}) => api.runtime.sendMessage({ quoi, ...plus }).catch((e) => ({ error: e?.message || "L'extension ne répond plus." }));
  const dodo = (ms) => new Promise((r) => setTimeout(r, ms));
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < innerHeight; };
  const parId = (id) => [...document.querySelectorAll(`[data-id="${CSS.escape(id)}"]`)].find(visible) || null;
  const parNom = (nom) => [...document.querySelectorAll("[data-id]")].find((e) => visible(e) && (e.innerText || "").trim().startsWith(nom)) || null;

  async function jouer() {
    let e = await demander("drive:etat");
    if (!e?.suivi) return;
    let arret = false;
    const C = await globalThis.klockaCalque.poser({ surArret: () => { arret = true; } });
    const { el } = C;
    C.dire(e.annonce ? "J'ouvre le dossier" : "J'ouvre le Drive");
    if (!e.annonce) { await demander("drive:annonce"); await C.annoncer(dodo); }

    const viser = async (cible) => {
      const r = cible.getBoundingClientRect();
      Object.assign(C.cadre.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
      C.cadre.hidden = false;
      C.bouger(r.left + Math.min(r.width / 2, 110), r.top + r.height / 2);
      await dodo(700);
    };
    const liste = el("ul", "liste");
    const vues = new Map();
    const montrer = (pieces) => {
      for (const p of pieces) {
        let l = vues.get(p.id);
        // Une ligne n'apparaît en fondu qu'une fois : la carte refaite ne la rejoue pas.
        if (l) l.style.animation = "none";
        if (!l) { l = el("li"); l.append(el("span", "sous", p.sous), el("span", "nom", p.nom), el("span", "ok", "")); l.title = p.nom; vues.set(p.id, l); liste.append(l); }
        l.lastChild.textContent = p.etat === "posee" || p.etat === "deja" ? "✓" : p.etat === "erreur" ? "!" : "";
      }
    };
    const faites = (t) => t.pieces.filter((p) => ["posee", "deja"].includes(p.etat));
    const chez = (t) => !!t.dossier && location.pathname.includes(t.dossier.id);
    const pointes = new Set();
    let silences = 0;
    let montree = null;
    for (;;) {
      if (arret) {
        arret = false;
        const r = await demander("drive:arreter");
        if (!r?.arrete) { C.dire("Les pièces partent déjà dans le Drive : je finis de les ranger.", { fini: true }); await demander("drive:fini", { masque: true }); return; }
        C.dire("J'arrête");
      }
      e = await demander("drive:etat");
      const t = e?.tache;
      if (!t) { silences += 1; if (silences > 15) { C.dire(e?.error || "Je ne vois plus où en est le rangement : regarde le Drive.", { fini: true }); return; } await dodo(1000); continue; }
      silences = 0;
      if (t.etat === "erreur") { C.dire(t.erreur, { fini: true }); await demander("drive:fini", {}); return; }
      montrer(t.pieces);
      // La carte ne se refait que si quelque chose a bougé.
      const vu = `${t.dossier?.id}${t.cree}${t.pieces.map((p) => p.etat).join()}`;
      if (vu !== montree) {
        C.carte({ titre: t.dossier?.nom || "Je lis les pièces", lignes: [["gris", t.dossier ? `${t.cree ? "Dossier créé" : "Dossier trouvé"} · ${faites(t).length} / ${t.total} rangées` : `${t.pieces.length} / ${t.total} lues`], liste] });
        liste.scrollTop = liste.scrollHeight;
      }
      montree = vu;
      // Le dossier du bien est connu : le curseur va dessus s'il s'affiche, puis l'onglet y entre.
      if (t.dossier && !chez(t)) {
        C.dire(t.cree ? `Je crée « ${t.dossier.nom} »` : `J'ai trouvé « ${t.dossier.nom} »`);
        let la = null;
        for (let i = 0; i < 12 && !la; i += 1) { la = parId(t.dossier.id); if (!la) await dodo(200); }
        if (la) await viser(la);
        if ((await demander("drive:aller"))?.ok) return;
      }
      if (t.etat === "fini") break;
      const enCours = t.pieces.filter((p) => p.etat === "lue")[0];
      C.dire(!t.dossier ? (t.pieces.length < t.total ? `Je lis les pièces, ${t.pieces.length} / ${t.total}` : "Je cherche le dossier du bien") : enCours ? `Je mets « ${enCours.nom} » dans ${enCours.sous}` : "Je range les pièces");
      const neuf = t.dossier ? faites(t).map((p) => p.sous).find((x) => !pointes.has(x) && parNom(x)) : null;
      if (neuf) { pointes.add(neuf); await viser(parNom(neuf)); } else await dodo(600);
    }

    const t = e.tache;
    C.cadre.hidden = true;
    // Google Drive se met à jour tout seul, parfois avec du retard : une fois, la page est rechargée pour montrer les sous-dossiers.
    const sous = [...new Set(faites(t).map((p) => p.sous))];
    await dodo(1500);
    if (!e.recharge && sous.length && !sous.some((x) => (document.body?.innerText || "").includes(x))) {
      const r = await demander("drive:recharge");
      if (r?.ok) { location.reload(); return; }
    }
    const deja = t.pieces.filter((p) => p.etat === "deja").length;
    const ratees = t.pieces.filter((p) => p.etat === "erreur");
    const bilan = [`${faites(t).length} pièce${faites(t).length > 1 ? "s" : ""} dans le Drive`, deja ? `dont ${deja} déjà là` : null].filter(Boolean).join(", ");
    const lignes = [["gris", `${t.dossier.nom} · ${bilan}`], liste, ...(ratees.length ? [["", `Pas rangées : ${ratees.map((p) => p.nom).join(", ")}.`]] : [])];
    await demander("drive:fini", {});
    if (!faites(t).length) { C.carte({ fini: true, titre: "Rien n'a pu être rangé", lignes, boutons: [["Fermer", () => C.fermer()]] }); return; }
    // Venu de la carte de Gmail, les pièces sont déjà dans la Data Room (9 déc. 2026) : pas de question, retour au mail.
    if (e.plateforme_faite) {
      C.carte({ fini: true, titre: "C'est rangé dans le Drive", lignes });
      await dodo(2200);
      C.fermer();
      demander("drive:retour", { texte: `${t.dossier.nom} · ${bilan}` });
      return;
    }
    const question = t.dossier_klocka ? `Je les mets dans la Data Room de « ${t.dossier_klocka} ».` : "Ce bien n'a pas de dossier dans Klocka : je le crée, et j'y mets les pièces.";
    const poser = (erreur = null) => C.carte({ fini: true, titre: "Aussi dans la plateforme ?", lignes: [...lignes, ["", question], ...(erreur ? [["", erreur]] : [])], boutons: [
      ["Oui", async () => {
        C.carte({ titre: "J'ouvre Klocka", lignes });
        const r = await demander("drive:plateforme");
        if (r?.ok) C.fermer(); else poser(r?.error || "Klocka n'a pas répondu.");
      }, true],
      ["Non", () => { demander("drive:non"); C.fermer(); }],
    ] });
    poser();
  }
  jouer();
})();
