import { gestesBarre } from "@/lib/barre-dossier-etat";

// La tâche « dataroom » du pilote (8 déc. 2026, Jules : « ça continue de prendre le contrôle pour mettre les documents dans la
// Data Room »). Les pièces viennent du Drive qu'on vient de remplir (server/extension-drive.js), déjà classées ; le pilote
// ouvre la Data Room, montre l'import et l'ajoute. Il ne touche qu'à un import venu d'un mail, lancé par la même personne.

export async function verserDataRoom(plan, { gestes, dire, requete, relire }) {
  const base = `/api/preanalyse/dossiers/${encodeURIComponent(plan.deal_id)}/analyse-pieces/import-drive`;
  const lire = async () => (await requete("GET", base))?.import || null;
  const { attendre, cliquer, viser, pause } = gestes;
  const depart = await lire();
  if (!depart || depart.origine !== "mail") throw new Error("Aucune pièce n'attend ici.");
  relire(["import-drive", plan.deal_id]);

  dire("J'ouvre la Data Room");
  const bouton = '[data-pilote="import-drive"]';
  if (!(await attendre(bouton, 4000))) {
    const partie = await attendre('[data-partie="data_room"]', 1500);
    if (partie) await cliquer(partie); else gestesBarre.onPartie?.("data_room");
  }
  // Le bouton ne montre l'import que lorsqu'il le connaît ; avant, il ouvrirait le sélecteur de Google.
  const b = await attendre(() => [...document.querySelectorAll(`${bouton}[data-import="lecture"], ${bouton}[data-import="pret"]`)].find((e) => e.getBoundingClientRect().width > 1), 12000);
  if (!b) throw new Error("L'import ne s'affiche pas.");
  await cliquer(b);

  dire("Je reprends les pièces du Drive");
  const ajouter = '[data-pilote="valider-import"]:not([disabled])';
  let pret = null;
  for (let i = 0; i < 60 && !pret; i += 1) {
    pret = await attendre(ajouter, 2500);
    const etat = pret ? null : await lire();
    if (!pret && (!etat || ["erreur", "interrompu"].includes(etat.statut))) throw new Error(etat?.erreur || "L'import s'est arrêté.");
    if (!pret && etat.statut === "pret" && !etat.prets) throw new Error("Ces pièces sont déjà dans la Data Room, ou n'ont pas pu être reprises.");
  }
  if (!pret) throw new Error("Les pièces mettent trop de temps à arriver.");
  const n = (await lire())?.prets || 0;
  dire(`${n} pièce${n > 1 ? "s" : ""}, chacune dans sa case`);
  await viser(pret);
  await pause(900);
  dire("Je les ajoute");
  await cliquer(pret);
  for (let i = 0; i < 60; i += 1) { await pause(400); if (!(await lire())) return `C'est rangé : ${n} pièce${n > 1 ? "s" : ""} dans la Data Room.`; }
  throw new Error("La Data Room n'a pas confirmé.");
}

/** La page n'a pas suivi : rien n'est perdu, l'import attend sur son bouton. */
export async function laisserEnAttente(plan, { relire }) { relire(["import-drive", plan.deal_id]); }
