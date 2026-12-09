// « Qu'est-ce qui manque ? » (8 déc. 2026, Jules : « ça va dans la data room, voir les documents, peut-être dans l'analyse, voir
// les tableaux »). Lu dans ce que l'écran montre déjà : les cases de la Data Room et le nombre de pièces attendu dans chacune,
// puis les lignes des tableaux que les pièces ne disent pas. Sans IA.

import { TYPES, lireAnalyse, lireDepots, suggestion } from './analyse-pieces.js';

const ONGLETS = { bail: 'Bail', quittances: 'Quittances', copropriete: 'Copropriété', diagnostics: 'Diagnostics' };
const n = (x, mot) => `${x} ${mot}${x > 1 ? 's' : ''}`;

/**
 * Pure : ce qui manque, d'après les cases (`emplacements`), les tableaux (`grilles`) et les pièces du mail ouvert.
 * `piecesMail` : leurs noms ; une pièce du mail qui irait dans une case incomplète est signalée, pas rangée.
 */
export function bilan({ emplacements = [], grilles = [], piecesMail = [] }) {
  const attendues = emplacements.filter((e) => e.attendus > 0).map((e) => ({ id: e.id, titre: e.titre, recues: e.documents.length, attendues: e.attendus }));
  const manquantes = attendues.filter((e) => e.recues < e.attendues);
  const dejaLa = new Set(emplacements.flatMap((e) => e.documents.map((d) => String(d.nom || '').toLowerCase())));
  const dansLeMail = piecesMail.filter((nom) => !dejaLa.has(String(nom).toLowerCase()))
    .map((nom) => ({ nom, type: suggestion({ nom }) })).filter((p) => manquantes.some((m) => m.id === p.type));
  const nonLues = emplacements.filter((e) => e.lue).flatMap((e) => e.documents).filter((d) => !d.lecture || d.lecture === 'erreur').length;
  // Une ligne « introuvable » n'a de sens que si sa pièce est là : sans pièce, c'est la pièce qu'il faut.
  const lignes = grilles.filter((g) => ONGLETS[g.onglet]).flatMap((g) => g.lignes.filter((l) => l.statut === 'introuvable' && !l.perso).map((l) => ({ onglet: g.onglet, grille: g.titre, id: l.id, libelle: l.libelle })));
  return { recues: attendues.filter((e) => e.recues >= e.attendues), manquantes, dansLeMail, nonLues, lignes };
}

/** Pure : « PV d'AG (1 sur 3) », « Règlement de copropriété ». */
export const motPiece = (m) => (m.recues && m.attendues > 1 ? `${m.titre} (${m.recues} sur ${m.attendues})` : m.titre);

/** Pure : la réponse, telle qu'elle se lit dans l'extension. */
export function phrase(titre, b) {
  const l = [];
  if (b.manquantes.length) l.push(`Il manque ${n(b.manquantes.length, 'pièce')} sur ${titre} :`, ...b.manquantes.map((m) => `- ${motPiece(m)}`));
  else l.push(`Toutes les pièces attendues sont là sur ${titre}.`);
  if (b.recues.length) l.push('', `Déjà là : ${b.recues.map((r) => r.titre).join(', ')}.`);
  if (b.dansLeMail.length) l.push('', `Dans ce mail : ${b.dansLeMail.map((p) => p.nom).join(', ')}. Dis « mets ça dans le Drive » pour les ranger.`);
  if (b.nonLues) l.push('', `${n(b.nonLues, 'pièce')} pas encore lue${b.nonLues > 1 ? 's' : ''} par l'analyse.`);
  if (b.lignes.length) {
    const vues = b.lignes.slice(0, 8).map((x) => `${x.libelle} (${ONGLETS[x.onglet]})`);
    l.push('', `Pas trouvé dans les pièces : ${vues.join(', ')}${b.lignes.length > 8 ? `, et ${b.lignes.length - 8} autres` : ''}.`);
  }
  return l.join('\n');
}

/** Le bilan d'un dossier ; null s'il n'existe pas. */
export function ceQuiManque(dealId, { piecesMail = [] } = {}) {
  const depots = lireDepots(dealId);
  if (!depots) return null;
  return bilan({ emplacements: depots.emplacements.filter((e) => TYPES.some((t) => t.id === e.id) || e.perso), grilles: lireAnalyse(dealId)?.grilles || [], piecesMail });
}
