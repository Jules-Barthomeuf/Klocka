import { gestesBarre } from "@/lib/barre-dossier-etat";

// Se déplacer dans les dossiers comme une personne (8 déc. 2026) : la liste, la recherche, la carte, puis l'étape et la partie de
// l'Analyse. Commun à toutes les tâches du pilote.

const echapper = (v) => CSS.escape(String(v));
export const dansLeDossier = (dealId) => /^\/Dossiers$/i.test(window.location.pathname) && new URLSearchParams(window.location.search).get("deal_id") === dealId;

/** Ouvre la liste des dossiers par le menu. */
export async function ouvrirListe({ gestes: { attendre, cliquer }, dire, aller }) {
  dire("J'ouvre les dossiers");
  const lien = await attendre('a[href="/Dossiers"]', 3000);
  if (lien) await cliquer(lien); else aller("/Dossiers");
}

/** Ouvre un dossier : la liste, sa carte, la recherche si elle n'y est pas, son adresse en dernier recours. */
export async function ouvrirDossier(dealId, titre, outils) {
  const { gestes: { attendre, cliquer, ecrire, pause }, dire, aller } = outils;
  if (dansLeDossier(dealId)) return;
  await ouvrirListe(outils);
  dire(titre ? `Je cherche ${titre}` : "Je cherche le dossier");
  const carte = `[data-deal="${echapper(dealId)}"]`;
  let trouve = await attendre(carte, 2500);
  if (!trouve && titre) {
    const recherche = await attendre('input[aria-label="Rechercher un dossier"]', 1500);
    if (recherche) { await ecrire(recherche, titre, { sortir: false }); trouve = await attendre(carte, 3500); }
  }
  if (trouve) await cliquer(trouve);
  const ailleurs = () => /^\/Projets$/i.test(window.location.pathname);
  for (let i = 0; i < 15 && !dansLeDossier(dealId) && !ailleurs(); i += 1) await pause(100);
  if (!dansLeDossier(dealId) && !ailleurs()) aller(`/Dossiers?deal_id=${encodeURIComponent(dealId)}`);
}

/** Passe à une étape du dossier (« projet », « offre »…) ; `signe` : ce qui dit qu'on y est. */
export async function allerEtape(etape, { gestes: { attendre, cliquer } }, signe = null, delai = 9000) {
  if (signe && (await attendre(signe, 800))) return true;
  const bouton = await attendre(`[data-etape="${etape}"]`, 6000);
  if (bouton) await cliquer(bouton); else gestesBarre.onAller?.(etape);
  return signe ? !!(await attendre(signe, delai)) : true;
}

/** Ouvre une partie de l'Analyse (« data_room », « bail »…). */
export async function allerPartie(cle, { gestes: { attendre, cliquer, pause } }) {
  let bouton = await attendre(`[data-partie="${echapper(cle)}"]`, 1200);
  if (!bouton) { await allerEtape("analyse", { gestes: { attendre, cliquer } }); bouton = await attendre(`[data-partie="${echapper(cle)}"]`, 3000); }
  if (bouton) await cliquer(bouton); else gestesBarre.onPartie?.(cle);
  await pause(350);
}
