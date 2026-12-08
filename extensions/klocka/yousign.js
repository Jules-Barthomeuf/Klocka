// Yousign préparé sous les yeux de la personne (8 déc. 2026, Jules : « mettre le bon signataire, la bonne case au bon
// endroit, et qu'on ait juste à dire ok » ; « vraiment, que ça n'envoie rien »). Trois gestes : la lettre déposée, l'acquéreur
// ajouté, sa case posée dans le cadre. Puis il s'arrête. Il ne clique JAMAIS sur « Suivant » ni sur un bouton d'envoi : les
// seuls clics permis sont dans CLICS, tout autre est refusé par `cliquer`. Il ne lit ni ne change aucune autre demande.
(() => {
  if (globalThis.klockaYousign) return;
  globalThis.klockaYousign = true;
  const api = globalThis.browser ?? globalThis.chrome;

  const CLICS = {
    nouvelle: /^nouvelle invitation$/i,
    signataire: /^ajouter un signataire$/i,
    creer: /^créer un nouveau signataire$/i,
  };

  let arrete = false;
  class Arret extends Error {}
  const dodo = async (ms) => { const fin = Date.now() + ms; while (Date.now() < fin) { if (arrete) throw new Arret(); await new Promise((r) => setTimeout(r, Math.min(60, Math.max(1, fin - Date.now())))); } if (arrete) throw new Arret(); };
  const texte = (el) => (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const attendre = async (trouver, quoi, delai = 15000) => {
    const fin = Date.now() + delai;
    for (;;) {
      const el = trouver();
      if (el) return el;
      if (Date.now() > fin) throw new Error(`Je ne trouve pas ${quoi} : la page de Yousign a peut-être changé.`);
      await dodo(120);
    }
  };
  const bouton = (motif, ou = document) => [...ou.querySelectorAll("button, [role=button], a")].filter((b) => visible(b) && motif.test(texte(b)));

  // --- Le calque (calque.js) ------------------------------------------------------------------------------------------
  let C = null;
  const bouger = (x, y) => C.bouger(x, y);
  async function viser(el) {
    el.scrollIntoView({ block: "nearest" });
    await dodo(120);
    const r = el.getBoundingClientRect();
    Object.assign(C.cadre.style, { left: `${r.left - 4}px`, top: `${r.top - 4}px`, width: `${r.width + 8}px`, height: `${r.height + 8}px` });
    C.cadre.hidden = false;
    bouger(r.left + Math.min(r.width / 2, 120), r.top + r.height / 2);
    await dodo(650);
  }
  async function cliquer(quoi, el) {
    if (!CLICS[quoi]?.test(texte(el))) throw new Error("Geste refusé : ce bouton n'est pas dans la liste permise.");
    await viser(el);
    el.click();
    C.cadre.hidden = true;
    await dodo(200);
  }
  async function ecrire(el, valeur) {
    await viser(el);
    el.focus();
    const pas = Math.max(1, Math.ceil(valeur.length / 30));
    for (let i = pas; i < valeur.length + pas; i += pas) {
      // Posée d'ici, la valeur échappe au suivi de React, qui la voit donc comme une frappe.
      el.value = valeur.slice(0, i);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      await dodo(28);
    }
    el.dispatchEvent(new Event("change", { bubbles: true }));
    if (el.value !== valeur) throw new Error("Un champ du signataire ne garde pas ce que j'écris.");
    C.cadre.hidden = true;
  }

  // --- Les trois gestes -------------------------------------------------------------------------------------------------
  const pages = () => [...document.querySelectorAll(".page-drop-target")];
  const caseSignature = () => [...document.querySelectorAll('[data-monitoring="draggable-field-signature"]')].filter(visible);

  async function deposer(lettre) {
    const champ = await attendre(() => document.querySelector('input[type=file][data-testid="dropzone"]'), "l'endroit où déposer la lettre");
    const brut = atob(lettre.pdf);
    const octets = new Uint8Array(brut.length);
    for (let i = 0; i < brut.length; i += 1) octets[i] = brut.charCodeAt(i);
    const dt = new DataTransfer();
    dt.items.add(new File([octets], lettre.nom, { type: "application/pdf" }));
    champ.files = dt.files;
    champ.dispatchEvent(new Event("change", { bubbles: true }));
    await attendre(() => pages().length > 0, "la lettre affichée", 40000);
    await dodo(800);
  }

  async function ajouterSignataire(s) {
    await cliquer("signataire", await attendre(() => bouton(CLICS.signataire).pop(), "« Ajouter un signataire »"));
    const lien = await attendre(() => [...document.querySelectorAll("[role=dialog] *, [role=listbox] *, [data-radix-popper-content-wrapper] *, button, a, span")]
      .filter((e) => visible(e) && !e.childElementCount && CLICS.creer.test(texte(e)))[0], "« Créer un nouveau signataire »");
    await cliquer("creer", lien);
    const prenom = await attendre(() => [...document.querySelectorAll("input[name=firstName]")].find(visible), "le formulaire du signataire");
    const form = prenom.closest("[role=dialog]") || prenom.closest("form");
    const c = (n) => { const e = form.querySelector(`input[name=${n}]`); if (!e) throw new Error("Le formulaire du signataire a changé."); return e; };
    await ecrire(prenom, s.prenom);
    await ecrire(c("lastName"), s.nom);
    await ecrire(c("email"), s.email);
    const valider = bouton(CLICS.signataire, form).find((b) => b.type === "submit");
    if (!valider) throw new Error("Le bouton du formulaire a changé.");
    await cliquer("signataire", valider);
    await attendre(() => caseSignature().length === 1 && !document.querySelector("[role=dialog] input[name=email]"), "le signataire ajouté : Yousign a pu refuser le mail", 12000);
    await dodo(500);
  }

  async function poserCase({ place, page }) {
    const source = caseSignature()[0];
    const feuille = pages()[place.page - 1];
    if (!source || !feuille) return false;
    const milieu = () => { const g = feuille.getBoundingClientRect(); const k = g.width / page.largeur; return { x: g.left + (place.x + place.largeur / 2) * k, y: g.top + (place.y + place.hauteur / 2) * k }; };
    // Le cadre au milieu de l'écran : près d'un bord, la page de Yousign défile pendant le glissé.
    const defile = document.querySelector('[data-testid="viewer-scroll-element"]');
    const zone = defile?.getBoundingClientRect();
    if (defile) defile.scrollBy(0, milieu().y - (zone.top + zone.height / 2));
    await dodo(600);
    await viser(source);
    C.cadre.hidden = true;
    const s = source.getBoundingClientRect();
    const de = { x: s.left + 20, y: s.top + s.height / 2 };
    const ev = (type, cible, q, boutons = 1) => cible.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, button: 0, buttons: boutons, clientX: q.x, clientY: q.y }));
    // Le mouvement part de l'élément sous la souris, sans le calque de Klocka, comme un vrai geste.
    const dessous = (q) => document.elementsFromPoint(q.x, q.y).find((e) => e !== C.hote) || document.documentElement;
    const glisser = (q) => { bouger(q.x, q.y); ev("mousemove", dessous(q), q); };
    C.curseur.style.transition = "none";
    ev("mousedown", source, de);
    try {
      await dodo(80);
      for (let i = 1; i <= 26; i += 1) {
        const v = milieu();
        const q = { x: de.x + ((v.x - de.x) * i) / 26, y: de.y + ((v.y - de.y) * i) / 26 };
        glisser(q);
        await dodo(26);
      }
      await dodo(250);
      glisser(milieu());
      await dodo(150);
      const la = milieu();
      ev("mouseup", dessous(la), la, 0);
    } catch (e) {
      // Arrêté en plein geste : la case est lâchée là d'où elle vient, rien n'est posé.
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
      throw e;
    } finally { C.curseur.style.transition = ""; }
    // Posée, et au bon endroit : sa place à l'écran est comparée à celle du cadre.
    const fin = Date.now() + 7000;
    while (Date.now() < fin) {
      const posee = feuille.querySelector("[data-position]");
      if (posee) {
        const r = posee.getBoundingClientRect();
        const v = milieu();
        if (Math.hypot(r.left + r.width / 2 - v.x, r.top + r.height / 2 - v.y) < 25) return true;
      }
      await dodo(150);
    }
    return false;
  }

  async function jouer() {
    // Les pages de Yousign se suivent sans se recharger : on attend la liste des invitations (après la connexion, s'il le faut).
    const attente = await api.runtime.sendMessage({ quoi: "yousign:tache" }).catch(() => null);
    if (!attente?.attend) return;
    let depart = null;
    for (let i = 0; i < 400 && !depart; i += 1) {
      if (/\/workspace\/requests\/?$/.test(location.pathname)) depart = bouton(CLICS.nouvelle).filter((b) => b.tagName === "BUTTON")[0] || null;
      if (!depart) await new Promise((r) => setTimeout(r, 300));
    }
    if (!depart) return;
    C = await globalThis.klockaCalque.poser({ surArret: () => { arrete = true; } });
    const dire = C.dire;
    const demander = () => api.runtime.sendMessage({ quoi: "yousign:tache", prendre: true }).catch(() => null);
    let cree = false;
    try {
      dire("Je m'en occupe");
      await C.annoncer(dodo);
      // La lettre se prépare depuis le clic ; une fois prise, un rechargement ne crée pas un second brouillon.
      let t = await demander();
      if (t?.attend) dire("Je prépare la lettre");
      for (const fin = Date.now() + 90000; t?.attend && Date.now() < fin;) { await dodo(400); t = await demander(); }
      if (t?.erreur) throw new Arret(t.erreur);
      if (!t?.lettre) throw new Arret("La lettre n'est pas arrivée : recommence depuis Klocka.");
      dire("J'ouvre une nouvelle demande");
      await dodo(300);
      cree = true;
      await cliquer("nouvelle", depart.isConnected ? depart : await attendre(() => bouton(CLICS.nouvelle).find((b) => b.tagName === "BUTTON"), "« Nouvelle invitation »"));
      await attendre(() => /\/wizard\/requests\/[\w-]+\/prepare/.test(location.pathname), "la nouvelle demande", 20000);
      dire("Je dépose la lettre");
      await deposer(t.lettre);
      dire(`J'ajoute ${t.signataire.prenom} ${t.signataire.nom}`);
      await ajouterSignataire(t.signataire);
      if (!t.lettre.place) { dire("La lettre et le signataire sont là. Pose toi-même la case « Signature » : je n'ai pas trouvé sa place. Rien n'est envoyé.", { fini: true }); return; }
      dire("Je pose sa signature");
      if (!(await poserCase(t.lettre))) { dire("La lettre et le signataire sont là, mais la case « Signature » n'est pas au bon endroit : pose-la dans le cadre de l'acquéreur. Rien n'est envoyé.", { fini: true }); return; }
      // C'est bon : qui signe, à relire, et le dernier clic laissé à la personne.
      C.carte({ fini: true, titre: "C'est bon, à toi", boutons: [["J'ai compris", () => C.fermer()]], lignes: [
        ["qui", `${t.signataire.prenom} ${t.signataire.nom} · ${t.signataire.email}`],
        ["", "Relis la lettre, le nom et le mail. Si tout est juste, « Suivant », puis envoie."], ["gris", "Rien n'est encore envoyé."]] });
      // L'onglet le dit aussi, si on est parti ailleurs entre-temps.
      document.title = `Prêt à relire · ${document.title}`;
    } catch (e) {
      // Arrêté par la personne pendant l'attente, la tâche s'oublie d'elle-même : elle est liée à cet onglet.
      dire(`${e.message || "Arrêté."} ${cree ? "Le brouillon reste dans Yousign, rien n'est envoyé." : "Rien n'a été créé dans Yousign."}`, { fini: true });
    }
  }
  jouer();
})();
