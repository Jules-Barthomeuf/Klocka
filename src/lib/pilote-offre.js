import { gestesBarre } from "@/lib/barre-dossier-etat";
import { trouver } from "@/lib/pilote-gestes";

// La tâche « offre » du pilote (7 déc. 2026, Jules) : ouvrir le dossier, aller à l'étape Offre, remplir la lettre sous les
// yeux de la personne. La lettre existe déjà en base avec ce que le dossier sait (server/ak/agent.js, rediger_loi) ; le
// pilote y écrit ce qui a été dit dans le chat, et s'arrête avant l'envoi : Yousign reste le geste de la personne.

// Ce qui se dit pendant l'écriture, et dans quel paragraphe s'ouvre le champ quand il n'est pas à même la lettre.
// L'ordre est celui de la lettre, de haut en bas.
export const CHAMPS = [
  ["acquereur_nom", "J'écris le nom de l'acquéreur"],
  ["acquereur_societe", "Sa société"],
  ["acquereur_adresse", "Son adresse"],
  ["attention_nom", "À l'attention de"],
  ["attention_representant", "Son représentant"],
  ["attention_adresse", "L'adresse du destinataire"],
  ["lieu", "Le lieu de signature", "date"],
  ["adresse_bien", "L'adresse du bien", "objet"],
  ["surface_m2", "La surface", "offre-liste"],
  ["locataire", "Le locataire", "offre-liste"],
  ["fin_bail", "La fin du bail", "offre-liste"],
  ["prix", "Je pose le prix", "offre-liste"],
  ["apport", "L'apport", "financement"],
  ["duree_ans", "La durée du crédit", "financement"],
  ["taux", "Le taux", "financement"],
  ["fin_exclusivite", "La fin de l'exclusivité", "exclusivite"],
  ["limite_documents", "La remise des documents", "exclusivite"],
  ["validite", "La validité de l'offre", "validite"],
  ["vendeur_societe", "Le vendeur, sous sa signature"],
];

/** Pure : les champs à écrire, dans l'ordre de la lettre, sans les vides. */
export function champsAEcrire(champs = {}) {
  return CHAMPS.filter(([k]) => champs[k] != null && champs[k] !== "").map(([cle, dire, bloc = null]) => ({ cle, dire, bloc, valeur: champs[cle] }));
}

/** Pure : la valeur gardée est bien celle qu'on a écrite (« 200000 » et 200000, une date avec ou sans heure). */
export function memeValeur(a, b) {
  const p = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
  if (p(a) === p(b)) return true;
  const date = /^\d{4}-\d{2}-\d{2}/;
  return date.test(p(a)) && date.test(p(b)) && p(a).slice(0, 10) === p(b).slice(0, 10);
}

// Dans une liste à tirets, la ligne qui parle du champ : c'est elle que le curseur vise.
const LIGNE = { prix: /prix de vente/i, locataire: /loué/i, fin_bail: /échéance|bail/i, surface_m2: /surface/i };

const echapper = (v) => CSS.escape(String(v));

export async function ecrireOffre(plan, { gestes, dire, aller, requete, relire }) {
  const { deal_id: dealId, loi_id: loiId, titre, champs } = plan;
  const { attendre, cliquer, ecrire, viser, pause } = gestes;
  const feuille = `[data-loi="${echapper(loiId)}"]`;
  const lettre = `${feuille} [data-cible="champ:acquereur_nom"]`;
  const dansLeDossier = () => /^\/Dossiers$/i.test(window.location.pathname) && new URLSearchParams(window.location.search).get("deal_id") === dealId;
  relire(["offres"]);

  const venuDAilleurs = dealId ? !dansLeDossier() : !trouver(lettre);
  // Un projet sans dossier : sa lettre s'ouvre dans la page Offres.
  if (!dealId && venuDAilleurs) {
    dire("J'ouvre l'offre");
    aller(`/Offres?loi=${encodeURIComponent(loiId)}`);
    if (!(await attendre(lettre, 10000))) throw new Error("La lettre ne s'ouvre pas.");
  }
  if (dealId && venuDAilleurs) {
    dire("J'ouvre les dossiers");
    const lien = await attendre('a[href="/Dossiers"]', 3000);
    if (lien) await cliquer(lien); else aller("/Dossiers");
    dire(titre ? `Je cherche ${titre}` : "Je cherche le dossier");
    const carte = `[data-deal="${echapper(dealId)}"]`;
    let trouve = await attendre(carte, 2500);
    if (!trouve && titre) {
      const recherche = await attendre('input[aria-label="Rechercher un dossier"]', 1500);
      if (recherche) { await ecrire(recherche, titre, { sortir: false }); trouve = await attendre(carte, 3500); }
    }
    if (trouve) await cliquer(trouve);
    // Ni dans la liste ni par la recherche (un dossier écarté, une autre page) : on l'ouvre par son adresse.
    for (let i = 0; i < 15 && !dansLeDossier() && !/^\/Projets$/i.test(window.location.pathname); i += 1) await pause(100);
    if (!dansLeDossier() && !/^\/Projets$/i.test(window.location.pathname)) aller(`/Dossiers?deal_id=${encodeURIComponent(dealId)}`);
  }

  if (dealId && !(await attendre(lettre, 1500))) {
    dire("Je passe à l'étape Offre");
    const etape = await attendre('[data-etape="offre"]', 5000);
    if (etape) await cliquer(etape); else gestesBarre.onAller?.("offre");
    if (!(await attendre(lettre, 9000))) throw new Error("L'étape Offre de ce dossier ne s'ouvre pas.");
  }

  // La conversation suit la personne : elle reprend à gauche de la lettre, pour la corriger en parlant.
  // Demandée depuis l'extension, la conversation est restée dans son panneau : le chat dit seulement où l'on en est.
  if (dealId && venuDAilleurs) {
    window.dispatchEvent(new CustomEvent("klocka:suivre-conversation", { detail: { id: plan.conversation_id || null, deal_id: dealId,
      messages: [{ role: "assistant", reprise: true, ouverture: true, contenu: "Je remplis la lettre, à droite. Dis-moi ensuite ce que tu veux y changer." }] } }));
  }

  const gardee = async () => (await requete("GET", `/api/offres/${loiId}`))?.lettre?.champs || {};
  for (const { cle, dire: mot, bloc, valeur } of champsAEcrire(champs)) {
    dire(mot);
    let ecrit = false;
    if (bloc) {
      const saisie = `${feuille} input[data-champ="${cle}"]`;
      let champ = await attendre(saisie, 100);
      if (!champ) {
        const lignes = `${feuille} [data-cible="bloc:${bloc}"]`;
        const premiere = await attendre(lignes, 2500);
        const p = (LIGNE[cle] && [...document.querySelectorAll(lignes)].find((el) => LIGNE[cle].test(el.textContent))) || premiere;
        if (p) { await viser(p); p.focus({ preventScroll: true }); p.click(); champ = await attendre(saisie, 1500); }
      }
      if (champ) { await ecrire(champ, valeur); ecrit = true; }
    } else {
      const champ = await attendre(`${feuille} [data-cible="champ:${cle}"]`, 2500);
      if (champ) { await ecrire(champ, valeur); ecrit = true; }
    }
    // Ce qui est écrit doit être gardé : on relit la lettre ; sinon le champ s'enregistre directement.
    let bon = false;
    for (let i = 0; i < (ecrit ? 8 : 1) && !bon; i += 1) { await pause(ecrit ? 220 : 0); bon = memeValeur((await gardee())[cle], valeur); }
    if (!bon) {
      await requete("PATCH", `/api/offres/${loiId}`, { body: { champs: { [cle]: valeur } } });
      relire(["offre", loiId]);
      await pause(500);
    }
  }

  dire("Je relis la lettre");
  // Le champ est juste, la phrase doit l'être aussi : un paragraphe figé par mégarde reprend le texte du modèle. Ceux que
  // le chat a réécrits exprès (plan.textes) ne bougent pas.
  const blocsEcrits = new Set(champsAEcrire(champs).map((c) => c.bloc).filter(Boolean));
  const figes = ((await requete("GET", `/api/offres/${loiId}`))?.blocs || []).filter((b) => b.retouche && blocsEcrits.has(b.cle) && !(plan.textes || []).includes(b.cle));
  if (figes.length) { await requete("PATCH", `/api/offres/${loiId}`, { body: { textes: Object.fromEntries(figes.map((b) => [b.cle, ""])) } }); relire(["offre", loiId]); await pause(400); }
  // Les réglages du dernier champ se referment : on finit sur la lettre seule.
  trouver(`${feuille} aside button[aria-label="Fermer"]`)?.click();
  const tete = await attendre(lettre, 1500);
  if (tete) await viser(tete);
  relire(["offres"]);
  const manque = (await requete("GET", `/api/offres/${loiId}`))?.manquants || [];
  const envoi = await attendre("[data-pilote='yousign']", 800);
  if (envoi) await viser(envoi);
  return manque.length
    ? `L'offre est écrite. Il manque ${manque.map((m) => m.question).join(", ")}.`
    : "L'offre est écrite. Relis-la, puis envoie-la à Yousign.";
}

/** La page n'a pas suivi : ce qui a été dit dans le chat est tout de même enregistré dans la lettre. */
export async function finirSansEcran(plan, { requete, relire }) {
  const champs = Object.fromEntries(champsAEcrire(plan.champs).map(({ cle, valeur }) => [cle, valeur]));
  await requete("PATCH", `/api/offres/${plan.loi_id}`, { body: { champs } });
  relire(["offres"]);
  relire(["offre", plan.loi_id]);
}
