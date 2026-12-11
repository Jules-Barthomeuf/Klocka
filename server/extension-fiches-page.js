// Les fiches d'une page du web, pré-analysées depuis l'extension (11 déc. 2026, Jules : « pouvoir préanalyser plusieurs deals
// jusqu'à 10 avec l'extension, juste envoie ces fiches en préanalyse et ça le fait ; là j'avais juste les prix et un bouton voir
// plus, chaque bouton permettait de voir chaque fiche complète »). L'extension ouvre chaque fiche et la lit (fond.js) ; ici, chaque
// page lue devient un dossier par la pré-analyse habituelle (analyserFiche), plusieurs à la fois.

import { texteDePage } from './ak/extension.js';
import { parPaquets } from './par-paquets.js';

export const MAX_FICHES_PAGE = 10;
const EN_MEME_TEMPS = 4;
const propre = (t, n = 200) => String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// « Préanalyse ces fiches », « rentre-les en pré-analyse », « pré-analyse tous les biens » : plusieurs. « Ce bien », « ça » : une.
const PREANALYSE = /pr[ée]\s*-?\s*ana[a-z]*|\banaly[sz]e|\brentre|\bm[ée]moire\b/i;
const PLUSIEURS = /\b(ces|les|tous|toutes|chaque|chacune?|plusieurs)\b|\b(fiches|biens|annonces|deals|dossiers|lots)\b|-les\b|\bles\s+\d+\b/i;

/** Pure : ce que la phrase demande sur la page ouverte : null, une fiche (la page), ou plusieurs (ses fiches). */
export function demandeDeFiches(texte) {
  const t = String(texte || '').trim();
  if (!t || t.length > 300 || !PREANALYSE.test(t)) return null;
  // Pas une question sur un dossier qui existe (« l'analyse du dossier X dit quoi ? »).
  if (/\?\s*$/.test(t) && !/\b(peux|pourrais|tu)\b/i.test(t)) return null;
  return PLUSIEURS.test(t) ? 'plusieurs' : 'une';
}

/** Pure : les pages lues qui ont assez de texte pour être une fiche, une fois chacune, au plus dix. */
export function pagesAAnalyser(pages = []) {
  const vues = new Set();
  return (Array.isArray(pages) ? pages : []).filter((p) => {
    const cle = String(p?.url || '').split('#')[0];
    if (!p || String(p.texte || '').length < 200 || (cle && vues.has(cle))) return false;
    if (cle) vues.add(cle);
    return true;
  }).slice(0, MAX_FICHES_PAGE);
}

/**
 * Lance la pré-analyse de chaque page, en fond. Rend tout de suite ce qui part ; chaque dossier apparaît dans Dossiers quand sa
 * pré-analyse est finie (une à deux minutes). `analyser` remplace analyserFiche dans les tests.
 */
export function preanalyserPages(pagesBrutes, user, { analyser = null, attendre = false } = {}) {
  const pages = pagesAAnalyser(pagesBrutes);
  if (!pages.length) return { ok: false, error: "Je n'ai lu aucune fiche complète sur cette page : ouvre une fiche, ou colle son texte." };
  const travail = parPaquets(pages, EN_MEME_TEMPS, async (p) => {
    const faire = analyser || (await import('./deal/index.js')).analyserFiche;
    const d = await faire({ texte: `Annonce lue sur ${propre(p.url, 400)}\n${texteDePage(p)}`.replace(/<<<PAGE|PAGE>>>/g, '') }, { user });
    return { deal_id: d?.deal_id || null };
  }).then((r) => {
    const ratees = r.filter((x) => x?.erreur);
    if (ratees.length) console.warn(`[extension] fiches de la page : ${ratees.length} pré-analyse(s) ratée(s) : ${ratees.map((x) => x.erreur).join(' | ').slice(0, 300)}`);
    return r;
  });
  const reponse = {
    ok: true, lancees: pages.length, titres: pages.map((p) => propre(p.titre, 90)),
    a_dire: `${pages.length > 1 ? `Les ${pages.length} fiches partent` : 'La fiche part'} en pré-analyse : ${pages.length > 1 ? 'chaque dossier arrive' : 'le dossier arrive'} dans Dossiers d'ici une à deux minutes. Dis-le en une ligne, sans rien ajouter.`,
  };
  return attendre ? travail.then((dossiers) => ({ ...reponse, dossiers })) : reponse;
}
