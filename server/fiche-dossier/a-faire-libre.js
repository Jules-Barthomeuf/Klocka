// Mettre une chose dans « À faire », telle qu'on l'écrit (2 déc. 2026, Jules : « un truc pour sélectionner Rappel : on
// écrit ce qu'on veut, car actuellement on dit "mets-moi un rappel" avant d'écrire notre message. Rajoute-moi une task pour
// analyser la promesse de vente sur le bien 1 avenue Mirabeau à Nice » ; puis « on met nos notes et ça va dans À faire :
// je le mets en rappel pour que vous n'oubliiez pas ? Oui Non »). Sans modèle : la formule d'ouverture est retirée, la
// date lue si elle est dite (sinon aucune), le dossier reconnu dans le texte s'il l'est sûrement ; l'action revient à
// la personne qui l'écrit.

import { lireEcheance } from '../rappels.js';
import { poserProchaineAction } from './modele.js';
import { suggererPourLier } from './chercher.js';

/** Pure : ce qu'il y a à faire, sans « rajoute-moi une task pour », « mets-moi un rappel de », « rappelle-moi de ». */
export function titreLibre(texte) {
  return String(texte || '')
    .replace(/^\s*(?:(?:peux|pourrais)[- ]tu\s+)?(?:rajoute|ajoute|mets?|pose|cr[eé]e|note)(?:[- ]?moi)?\s+(?:une?\s+)?(?:t[aâ]che|task|rappel|todo|to[- ]do|chose)\s*(?:pour|de|d'|:)?\s*/i, '')
    .replace(/^\s*rappelle[- ]moi\s+(?:de\s+|d')?/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Le jour d'un instant, à Paris (AAAA-MM-JJ). */
const jourParis = (d) => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

// `echeance` : le jour choisi à la main dans « Ajouter un rappel » de À faire (3 déc. 2026, Jules : « pouvoir changer
// manuellement les rappels et en rajouter manuellement ») ; AAAA-MM-JJ, ou null pour un rappel sans date. Absente, la
// date se lit dans le texte comme avant.
export async function ajouterAFaire(texte, user, { suggerer = suggererPourLier, echeance } = {}) {
  const titre = titreLibre(texte);
  if (!titre) return { ok: false, error: 'Rien à mettre dans À faire.' };
  const manuelle = echeance !== undefined;
  const quand = manuelle ? null : lireEcheance(texte);
  const jour = manuelle ? (/^\d{4}-\d{2}-\d{2}$/.test(String(echeance || '')) ? String(echeance) : null) : quand ? jourParis(quand) : null;
  // `suggererPourLier` rend { surs, choix } : seuls les biens sûrs se rattachent (4 déc. 2026, Jules : « Demander des
  // documents pour Suez lundi » renvoyait « (proposes || []).find is not a function »).
  const r = await suggerer({ texte }, user).catch(() => null);
  const proposes = Array.isArray(r) ? r : r?.surs || [];
  const bien = proposes.find((x) => x.genre === 'bien' && /^(deal|projet):/.test(x.cle || ''));
  const [genre, id] = bien ? bien.cle.split(':') : [null, null];
  return poserProchaineAction({ dealId: genre === 'deal' ? id : null, projetId: genre === 'projet' ? id : null, quoi: titre, echeance: jour, user });
}
