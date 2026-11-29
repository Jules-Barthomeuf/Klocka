// Ce que notre analyse des pièces dit d'un dossier, en lignes courtes (28 nov. 2026, Jules : « ce client a des questions
// sur le bail, peux-tu l'éclaircir ? ça va chercher dans le dossier le bon document, lire notre analyse et lui faire un
// retour dans le WhatsApp »). Lu par l'assistant quand il rédige un message (server/fiche-dossier/ranger.js) et quand il
// lit l'état d'un dossier (etat_dossier) : chaque ligne lue des tableaux Bail, Quittances, PV d'AG, Règlement,
// Diagnostics, avec sa pièce et sa page, vérifiée ou lue par l'IA, et la note de l'équipe. Sans appel au modèle.

import { lireAnalyse } from './analyse-pieces.js';

const court = (t, n) => { const s = String(t ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };

/** Pure : les lignes d'une analyse lue (lireAnalyse), en texte ; vide si rien n'a été lu. */
export function analyseEnLignes(analyse, { max = 8000 } = {}) {
  const out = [];
  for (const g of analyse?.grilles || []) {
    const lignes = (g.lignes || []).filter((l) => String(l.valeur ?? '').trim());
    if (!lignes.length) continue;
    out.push(`${g.titre || g.id} :`);
    for (const l of lignes) {
      const s = (l.sources || []).find((x) => x.document_id === l.retenue) || (l.sources || [])[0] || null;
      const ou = s ? ` (${court(s.document_titre || s.document_nom || 'pièce', 60)}${s.page ? `, p. ${s.page}` : ''})` : '';
      const etat = l.statut === 'verifie' ? 'vérifié' : 'lu par l\'IA, à confirmer';
      const cite = s?.citation ? ` « ${court(s.citation, 220)} »` : '';
      const note = l.note ? ` Note de l'équipe : ${court(l.note, 200)}` : '';
      // Une alerte est un objet { statut, motif } (warnings d'analyse-pieces.js) : son motif, pas « [object Object] ».
      const motif = typeof l.alerte === 'string' ? l.alerte : l.alerte?.motif || l.alerte?.texte || '';
      const alerte = motif ? ` Point d'attention : ${court(motif, 160)}` : '';
      out.push(`- ${l.libelle} : ${court(l.valeur, 260)}${ou} [${etat}]${cite}${alerte}${note}`);
    }
  }
  const texte = out.join('\n');
  return texte.length > max ? `${texte.slice(0, max - 1)}…` : texte;
}

/** L'analyse d'un dossier en lignes, ou '' (pas de dossier, rien de lu). */
export function analyseEnClair(dealId, opts = {}) {
  try { return analyseEnLignes(lireAnalyse(dealId), opts); } catch { return ''; }
}
